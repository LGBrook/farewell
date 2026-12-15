# Farewell

A semi-cooperative worker-placement game about an animal crew keeping a space station alive. This repository holds the web prototype.

- Play: the site in `docs/` (GitHub Pages). Create an online game, share the link, and each device takes one or more seats. Pass-and-play on one device works too.
- Source: `src/` (rules engine, board rendering, UI, online sync), `net/` (Firebase bundle entry, config, Firestore security rules), `test/` (bot sims, replay).
- Build: `npm install`, then `python3 build.py` (it reads the design sources from the project folder path set as ART in build.py) and copy `dist/index.html` and `dist/fb.js` to `docs/`.
