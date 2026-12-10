#!/usr/bin/env python3
"""
Zero-dependency offline renderer for FreeCam 4D Perspective Illusion Studio.
Uses local Chrome/Edge (via pure-Python CDP WebSocket) + GPU renderMany jitter/motion-blur + FFmpeg.

Examples:
  python render_video.py --preset full_loop --style ink --time day --stills 0.2,1.2,2.5,5.5,7.8
  python render_video.py --preset full_loop --style ink --time day --preview -o outputs/preview_day.mp4
  python render_video.py --preset full_loop --style ink --time night --preview -o outputs/preview_night.mp4
  python render_video.py --preset full_loop --style ink --time day -o outputs/final_1080p.mp4
"""

import argparse
import base64
import hashlib
import http.server
import json
import math
import os
import shutil
import socket
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent


# ---------------------------------------------------------------------------
# Pure-Python RFC 6455 WebSocket Client for Chrome DevTools Protocol (CDP)
# ---------------------------------------------------------------------------
class SimpleCDP:
    def __init__(self, ws_url: str):
        assert ws_url.startswith('ws://')
        rest = ws_url[5:]
        host_port, path = rest.split('/', 1)
        path = '/' + path
        if ':' in host_port:
            host, port_s = host_port.split(':', 1)
            port = int(port_s)
        else:
            host, port = host_port, 80

        self.sock = socket.create_connection((host, port), timeout=120)
        key = base64.b64encode(os.urandom(16)).decode('ascii')
        req = (
            f'GET {path} HTTP/1.1\r\n'
            f'Host: {host}:{port}\r\n'
            f'Upgrade: websocket\r\n'
            f'Connection: Upgrade\r\n'
            f'Sec-WebSocket-Key: {key}\r\n'
            f'Sec-WebSocket-Version: 13\r\n\r\n'
        )
        self.sock.sendall(req.encode('ascii'))

        header = b''
        while b'\r\n\r\n' not in header:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError('WebSocket handshake closed unexpectedly')
            header += chunk
        status_line = header.split(b'\r\n', 1)[0].decode('ascii', errors='replace')
        if '101' not in status_line:
            raise RuntimeError(f'WebSocket handshake failed: {status_line}')

        # Keep any buffered bytes after HTTP header
        self._buf = header.split(b'\r\n\r\n', 1)[1]
        self._next_id = 1

    def _recv_exact(self, n: int) -> bytes:
        while len(self._buf) < n:
            chunk = self.sock.recv(max(65536, n - len(self._buf)))
            if not chunk:
                raise RuntimeError('WebSocket connection closed')
            self._buf += chunk
        out = self._buf[:n]
        self._buf = self._buf[n:]
        return out

    def _send_frame(self, payload: bytes, opcode: int = 0x1):
        mask = os.urandom(4)
        length = len(payload)
        head = bytearray([0x80 | opcode])
        if length < 126:
            head.append(0x80 | length)
        elif length < 65536:
            head.append(0x80 | 126)
            head.extend(struct.pack('!H', length))
        else:
            head.append(0x80 | 127)
            head.extend(struct.pack('!Q', length))
        head.extend(mask)
        masked = bytes(b ^ mask[i & 3] for i, b in enumerate(payload))
        self.sock.sendall(bytes(head) + masked)

    def _recv_message(self) -> str:
        fragments = []
        while True:
            b0, b1 = self._recv_exact(2)
            fin = (b0 & 0x80) != 0
            opcode = b0 & 0x0F
            masked = (b1 & 0x80) != 0
            length = b1 & 0x7F
            if length == 126:
                length = struct.unpack('!H', self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack('!Q', self._recv_exact(8))[0]
            mask_key = self._recv_exact(4) if masked else None
            payload = self._recv_exact(length)
            if mask_key:
                payload = bytes(b ^ mask_key[i & 3] for i, b in enumerate(payload))

            if opcode == 0x9:  # ping -> pong
                self._send_frame(payload, opcode=0xA)
                continue
            if opcode == 0x8:  # close
                raise RuntimeError('WebSocket closed by browser')
            if opcode in (0x1, 0x2, 0x0):
                fragments.append(payload)
                if fin:
                    return b''.join(fragments).decode('utf-8')

    def call(self, method: str, params: dict | None = None) -> dict:
        cid = self._next_id
        self._next_id += 1
        msg = {'id': cid, 'method': method}
        if params is not None:
            msg['params'] = params
        self._send_frame(json.dumps(msg).encode('utf-8'))

        while True:
            raw = self._recv_message()
            data = json.loads(raw)
            if data.get('id') == cid:
                if 'error' in data:
                    raise RuntimeError(f'CDP {method} error: {data["error"]}')
                return data.get('result', {})

    def eval_js(self, expr: str, await_promise: bool = False):
        res = self.call('Runtime.evaluate', {
            'expression': expr,
            'returnByValue': True,
            'awaitPromise': await_promise,
        })
        if 'exceptionDetails' in res:
            raise RuntimeError(f'JS exception: {res["exceptionDetails"]}')
        return res.get('result', {}).get('value')

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass


# ---------------------------------------------------------------------------
# Helpers: Local HTTP Server, Browser Discovery, Halton Jitter
# ---------------------------------------------------------------------------
def start_static_server(root: Path):
    class Handler(http.server.SimpleHTTPRequestHandler):
        extensions_map = {
            **http.server.SimpleHTTPRequestHandler.extensions_map,
            '.js': 'application/javascript; charset=utf-8',
            '.mjs': 'application/javascript; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
        }

        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root), **kwargs)

        def log_message(self, format, *args):
            pass

    server = socketserver.TCPServer(('127.0.0.1', 0), Handler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server, port


def find_browser() -> str:
    candidates = [
        os.environ.get('CHROME_BIN', ''),
        r'C:\Program Files\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
        r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
        shutil.which('chrome') or '',
        shutil.which('google-chrome') or '',
        shutil.which('chromium') or '',
        shutil.which('msedge') or '',
    ]
    for c in candidates:
        if c and os.path.exists(c):
            return c
    raise FileNotFoundError('Could not find Chrome or Edge. Set CHROME_BIN to your browser executable.')


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def halton(idx: int, base: int) -> float:
    f = 1.0
    r = 0.0
    i = idx
    while i > 0:
        f /= base
        r += f * (i % base)
        i //= base
    return r


def launch_browser_and_connect(browser_bin: str, width: int, height: int):
    debug_port = find_free_port()
    user_dir = tempfile.mkdtemp(prefix='freecam_cdp_')
    cmd = [
        browser_bin,
        '--headless=new',
        f'--remote-debugging-port={debug_port}',
        f'--user-data-dir={user_dir}',
        f'--window-size={width},{height}',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--no-first-run',
        '--no-default-browser-check',
        '--use-gl=angle',
        '--use-angle=d3d11',
        '--ignore-gpu-blocklist',
        'about:blank',
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    ws_url = None
    deadline = time.time() + 20.0
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{debug_port}/json/list', timeout=2) as resp:
                targets = json.loads(resp.read().decode('utf-8'))
            for t in targets:
                if t.get('type') == 'page' and t.get('webSocketDebuggerUrl'):
                    ws_url = t['webSocketDebuggerUrl']
                    break
            if ws_url:
                break
        except Exception:
            time.sleep(0.2)

    if not ws_url:
        proc.terminate()
        raise RuntimeError('Failed to connect to headless browser DevTools endpoint.')

    cdp = SimpleCDP(ws_url)
    return proc, cdp, user_dir


def main():
    ap = argparse.ArgumentParser(description='Render high-quality stills or MP4 video from FreeCam 4D Studio.')
    ap.add_argument('--env', default='harvard_yard',
                    choices=['harvard_yard', 'harvard_square', 'charles_bridges', 'boston_charles'],
                    help='Environment scene')
    ap.add_argument('--region', default=None,
                    help='Optional region inside environment (e.g. statue, trex_pair, widener, memchurch, weeks_bridge, anderson_bridge)')
    ap.add_argument('--preset', default='full_loop',
                    choices=['full_loop', 'dolly_zoom', 'depth_swap', 'corner_reveal', 'bullet_time', 'trex_illusion'],
                    help='Illusion camera preset to render')
    ap.add_argument('--style', default='ink', choices=['ink', 'realistic'], help='Visual rendering style')
    ap.add_argument('--time', default='day', choices=['day', 'night'], help='Street atmosphere (day or rainy night)')
    ap.add_argument('--sky', type=int, default=None, help='Day sky palette (0=Vermilion, 1=Anime Blue, 2=Golden)')
    ap.add_argument('--width', type=int, default=1920, help='Base width (default: 1920)')
    ap.add_argument('--height', type=int, default=1080, help='Base height (default: 1080)')
    ap.add_argument('--fps', type=int, default=None, help='Output framerate (default: 30 preview, 60 final)')
    ap.add_argument('--preview', action='store_true', help='Fast half-size 30fps preview render')
    ap.add_argument('--samples', type=int, default=None, help='Override max GPU AA/motion-blur samples per frame')
    ap.add_argument('--stills', type=str, default=None,
                    help='Comma-separated timestamps in seconds to save as PNG stills (skips video)')
    ap.add_argument('--bev', action='store_true', help='Render in Full-Asset Bird\'s-Eye View (BEV) mode')
    ap.add_argument('--bev-tilt', type=float, default=None, help='Optional BEV tilt angle in degrees (default 88.5 top-down, e.g. 54 aerial)')
    ap.add_argument('--loops', type=int, default=1, help='Number of seamless loops to encode into MP4')
    ap.add_argument('-o', '--output', type=str, default=None, help='Output MP4 path (or stills dir)')
    args = ap.parse_args()

    scale = 0.5 if args.preview else 1.0
    out_w = int(round(args.width * scale))
    out_h = int(round(args.height * scale))
    fps = args.fps or (30 if args.preview else 60)
    sky = args.sky if args.sky is not None else (1 if args.style == 'realistic' else 0)

    ffmpeg = os.environ.get('FFMPEG') or shutil.which('ffmpeg')
    if not args.stills and not ffmpeg:
        raise FileNotFoundError('ffmpeg not found on PATH (or set FFMPEG env var).')

    browser_bin = find_browser()
    httpd, http_port = start_static_server(ROOT)
    proc, cdp, user_dir = launch_browser_and_connect(browser_bin, out_w, out_h)

    try:
        cdp.call('Page.enable')
        cdp.call('Runtime.enable')
        cdp.call('Emulation.setDeviceMetricsOverride', {
            'width': out_w,
            'height': out_h,
            'deviceScaleFactor': 1,
            'mobile': False,
        })

        region_q = f'&region={args.region}' if args.region else ''
        bev_q = '&bev=1' if args.bev else ''
        if args.bev and args.bev_tilt is not None:
            bev_q += f'&bevtilt={args.bev_tilt}'
        url = (
            f'http://127.0.0.1:{http_port}/index.html'
            f'?render=1&env={args.env}{region_q}{bev_q}&preset={args.preset}&style={args.style}&time={args.time}&sky={sky}'
            f'&w={args.width}&h={args.height}&scale={scale}'
        )
        print(f'Loading scene ({out_w}x{out_h}, env={args.env}, region={args.region or "default"}, preset={args.preset}, style={args.style}, time={args.time})...')
        cdp.call('Page.navigate', {'url': url})

        # Wait until window.READY exists and resolves
        t0 = time.time()
        while time.time() - t0 < 25.0:
            has_ready = cdp.eval_js('typeof window.READY !== "undefined"')
            if has_ready:
                break
            time.sleep(0.15)
        cdp.eval_js('window.READY', await_promise=True)
        info = cdp.eval_js('window.__info()')
        loop_ms = float(info['loopMs'])
        print(f'Scene ready: {info["calls"]} draw calls, {info["triangles"]:,} tris, '
              f'{info["walkers"]} walkers, loop={loop_ms / 1000:.2f}s')

        # ----- STILLS MODE -----
        if args.stills:
            out_dir = Path(args.output) if args.output else (ROOT / 'outputs' / 'stills')
            out_dir.mkdir(parents=True, exist_ok=True)
            stamps = [float(s.strip()) for s in args.stills.split(',') if s.strip()]
            # 4x Halton jitter AA for razor-sharp stills!
            aa_jit = [[0.0, halton(k + 1, 2) - 0.5, halton(k + 1, 3) - 0.5] for k in range(4)]
            for sec in stamps:
                ms = sec * 1000.0
                samples = [[ms, jx, jy] for _, jx, jy in aa_jit]
                cdp.eval_js(f'window.renderMany({json.dumps(samples)})')
                shot = cdp.call('Page.captureScreenshot', {
                    'format': 'png',
                    'clip': {'x': 0, 'y': 0, 'width': out_w, 'height': out_h, 'scale': 1},
                })
                rtag = f'_{args.region}' if args.region else ''
                btag = '_bev' if args.bev else ''
                fname = out_dir / f'{args.env}{rtag}{btag}_{args.preset}_{args.style}_{args.time}_t{sec:05.2f}s.png'
                fname.write_bytes(base64.b64decode(shot['data']))
                print(f'  Saved still -> {fname}')
            return

        # ----- VIDEO RENDER MODE -----
        out_path = Path(args.output) if args.output else (
            ROOT / 'outputs' / f'freecam_{args.env}_{args.time}_{args.style}.mp4'
        )
        out_path.parent.mkdir(parents=True, exist_ok=True)

        total_frames_one_loop = int(round((loop_ms / 1000.0) * fps))
        dt_ms = loop_ms / total_frames_one_loop
        img_fmt = 'jpeg' if args.preview else 'png'
        min_samples = 1 if args.preview else 4
        max_samples = args.samples if args.samples is not None else (2 if args.preview else 20)

        # Precompute probe screen motion per frame to adaptively size motion-blur samples!
        print(f'Analyzing camera velocity across {total_frames_one_loop} frames ({fps} fps)...')
        probes = cdp.eval_js(
            f'(() => {{ const out = []; for (let i = 0; i < {total_frames_one_loop}; i++) '
            f'out.push(window.probe(i * {dt_ms})); return out; }})()'
        )

        frame_samples = []
        for i in range(total_frames_one_loop):
            p0 = probes[i]
            p1 = probes[(i + 1) % total_frames_one_loop]
            max_px = 0.0
            for a, b in zip(p0, p1):
                if -1.0 <= a[2] <= 1.0 and -1.0 <= b[2] <= 1.0:
                    d = math.hypot(b[0] - a[0], b[1] - a[1])
                    if d > max_px:
                        max_px = d
            n_samp = max(min_samples, min(max_samples, int(math.ceil(max_px * 0.45))))
            frame_samples.append(n_samp)

        # Launch FFmpeg stdin pipe
        ff_cmd = [
            ffmpeg, '-y',
            '-f', 'image2pipe',
            '-vcodec', 'mjpeg' if img_fmt == 'jpeg' else 'png',
            '-framerate', str(fps),
            '-i', '-',
            '-c:v', 'libx264',
            '-preset', 'medium' if args.preview else 'slow',
            '-crf', '20' if args.preview else '16',
            '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
            str(out_path),
        ]
        ff = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

        t_start = time.time()
        cap_params = {
            'format': img_fmt,
            'clip': {'x': 0, 'y': 0, 'width': out_w, 'height': out_h, 'scale': 1},
        }
        if img_fmt == 'jpeg':
            cap_params['quality'] = 92

        cached_loop_frames = []
        shutter = 0.55 # 198-degree cinema shutter for organic, seamless motion blur

        for i in range(total_frames_one_loop):
            base_ms = i * dt_ms
            n_s = frame_samples[i]
            if n_s <= 1:
                cdp.eval_js(f'window.render({base_ms:.4f})')
            else:
                # Spread samples symmetrically across shutter window with Halton sub-pixel jitter
                s_list = []
                for k in range(n_s):
                    frac = ((k + 0.5) / n_s - 0.5) * shutter
                    ms = base_ms + frac * dt_ms
                    jx = halton(k + 1, 2) - 0.5
                    jy = halton(k + 1, 3) - 0.5
                    s_list.append([round(ms, 4), round(jx, 4), round(jy, 4)])
                cdp.eval_js(f'window.renderMany({json.dumps(s_list)})')

            shot = cdp.call('Page.captureScreenshot', cap_params)
            frame_bytes = base64.b64decode(shot['data'])
            ff.stdin.write(frame_bytes)
            if args.loops > 1:
                cached_loop_frames.append(frame_bytes)

            if (i + 1) % max(1, fps // 2) == 0 or (i + 1) == total_frames_one_loop:
                elapsed = time.time() - t_start
                pct = 100.0 * (i + 1) / total_frames_one_loop
                eta = (elapsed / (i + 1)) * (total_frames_one_loop - i - 1)
                print(f'  [{pct:5.1f}%] frame {i + 1}/{total_frames_one_loop} '
                      f'(samples={n_s:2d}) | {elapsed:.1f}s elapsed, ~{eta:.1f}s left')

        # Repeat clean loop frames if --loops > 1
        for _ in range(1, args.loops):
            for fb in cached_loop_frames:
                ff.stdin.write(fb)

        ff.stdin.close()
        stderr = ff.stderr.read().decode('utf-8', errors='replace')
        rc = ff.wait()
        if rc != 0:
            raise RuntimeError(f'FFmpeg failed (exit {rc}):\n{stderr}')

        total_sec = time.time() - t_start
        size_mb = out_path.stat().st_size / (1024 * 1024)
        print(f'\nDone! Rendered {out_path} ({size_mb:.2f} MB) in {total_sec:.1f}s')

    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        httpd.shutdown()
        shutil.rmtree(user_dir, ignore_errors=True)


if __name__ == '__main__':
    main()
