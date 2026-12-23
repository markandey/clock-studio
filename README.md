# Clock Studio — Offline Clock PWA

An offline-first clock with **13 distinct faces**, simultaneous **12-hour and 24-hour** display, and a built-in **time-position tester**. No build step, no external CDNs, fonts or images — everything is bundled and precached by a service worker.

**Live:** https://markandey.github.io/clock-studio/

## Faces
1. Swiss Railway — high-contrast dial, bold batons, red lollipop second hand
2. Bauhaus Minimal — geometric dial with primary-colour markers
3. Pilot Chronograph — dark aviation dial, luminous hands, 24-hour subdial
4. Flip Clock — split-flap cards with flip animation
5. Nixie Tube — glowing amber digits inside glass tubes
6. Retro LED — 7-segment display with ghost segments
7. Editorial Big Type — ultra-bold type filling the viewport width
8. Word Clock — illuminated letter grid with minute corner dots
9. Radial Rings — concentric arcs for hours, minutes, seconds
10. Binary BCD — binary-coded decimal dots with toggleable guides
11. Solar Orbital — 24-hour day/night ring with sun and moon
12. Neon Cyber — HUD digital clock with seconds progress bar
13. Real Time Glass — animated figure behind frosted glass wiping and hand-drawing the minute hand with a marker

## Controls
- Switch faces: picker button, ‹ › buttons, swipe left/right, ← → keys, number keys
- Format: **Both** (default) · **12H** · **24H** (remembered)
- **Test Time**: Live/Test switch, H/M/S sliders, HH:MM:SS input, nudges, presets (including 09:15:00), play/pause and 1x/10x/60x/600x speed
- Fullscreen, Clean/Zen mode (tap the clock)

## Files
Static files served from the repository root on GitHub Pages (`main` branch, `/`), with `.nojekyll`.
Run `python3 tools/build_precache.py` after changing any asset to regenerate `sw.js`; `python3 tools/make_icons.py` regenerates icons.

## Fonts
Inter, Anton, Archivo Black, Orbitron, Nixie One and JetBrains Mono are subset and bundled under the SIL Open Font License 1.1.
