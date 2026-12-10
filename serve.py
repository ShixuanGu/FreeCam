#!/usr/bin/env python3
"""Simple zero-dependency local server for FreeCam 4D Perspective Illusion Studio."""

import argparse
import http.server
import os
import socketserver
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    ap = argparse.ArgumentParser(description='Serve FreeCam 4D Studio locally.')
    ap.add_argument('--port', type=int, default=8080, help='Port to bind (default: 8080)')
    ap.add_argument('--no-open', action='store_true', help='Do not auto-open browser')
    args = ap.parse_args()

    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(('127.0.0.1', args.port), QuietHandler) as httpd:
        url = f'http://127.0.0.1:{args.port}/index.html'
        print(f'FreeCam 4D Studio running at {url}')
        print('Press Ctrl+C to stop.')
        if not args.no_open:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\nStopped.')


if __name__ == '__main__':
    main()
