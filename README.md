# G00SE Photography — Harvard & Boston 4D Perspective Studio

Interactive 4D architectural camera & optical illusion studio running **100% client-side in WebGL** (Three.js r170, zero backend required).

**Live Website (GitHub Pages):** https://shixuangu.github.io/FreeCam/

## Featured Harvard & Boston Maps
- **Harvard Yard (Featured Default):** Full OpenStreetMap Harvard Yard campus (Old Yard, Tercentenary Theatre, University Hall, Widener Library, Memorial Church, Johnston Gate, Sever Hall), sculpted **John Harvard Bronze Statue** with golden left shoe, fixed colorful Yard chairs, living campus life, always-moving obstacle-steering crowd, and a **Giant Concave vs. Moving-Convex Folded-Paper T-Rex Optical Illusion Pair** flanking the statue!
- **Harvard Square:** Real-world Mass Ave, Harvard MBTA Kiosk, The Coop, and Brattle Street intersection.
- **Harvard Bridges:** John W. Weeks Footbridge, Anderson Memorial Bridge, and Weld Boathouse along the Charles River.
- **Boston Charles River:** Esplanade waterfront & Back Bay skyline.

## Optical Illusion Presets & Features
- **T-Rex Concave ↔ Convex:** Glides across the front sweet spot where both 5.5 m Giant T-Rexes look pixel-identical and track you synchronously, then orbits sideways to expose the static hollow paper concave shell beside the physically rotating 3D convex head.
- **Full Illusion Loop / Vertigo Dolly Zoom / Telephoto ↔ 3D Reveal / Corner Flat → 3D / 4D Bullet-Time Vertigo**
- **Camera Motion Visualizer (`V`):** Split-screen 3D Observer Camera showing the live moving camera frustum, trajectory, and parameter curves alongside the real-time rendered camera view.
- **Full-Asset Bird's-Eye View (`B`):** Top-down and 54° aerial map inspection across every campus district.
- **Ink Illustration & Realistic 3D** styles with Daytime (Vermilion, Anime Blue, Golden) and Rainy Night SSR atmospheres.

## Controls
- `Drag`: Orbit yaw/elevation · `Shift+Drag`: Pan · `Wheel`: Zoom width `W` · `Alt+Wheel`: Dolly Zoom (`FOV`)
- `Space`: Play/Pause · `F`: Freeze 4D crowd · `B`: Full BEV · `V`: Camera Motion Visualizer · `Tab`: Toggle Inspector

## Optional Local Server
```bash
python serve.py
```

## Credits & Acknowledgements
- **Camera Motion & Visual Inspiration:** Inspired by [SimCraft](https://github.com/dotslashsimran/simcraft) (`dotslashsimran/simcraft`) — architectural level dolly-zoom choreography, vertical lens-shift camera motion, and graphic ink illustration pipeline.
- **T-Rex Hollow-Face Illusion:** Folded-paper T-Rex optical illusion geometry inspired by Brusspup's classic paper dinosaur illusion, extended with real-time `SO(3)` concave vs. moving-convex head tracking.
- **Map Data:** Real-world Harvard Yard, Harvard Square, and Charles River Bridges layouts built from OpenStreetMap footprints.
