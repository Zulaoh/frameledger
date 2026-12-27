# FrameLedger

**A local visual comparison studio for interface screenshots.**

Compare a baseline and revision with a split slider, side-by-side view or pixel heatmap. Inspect the percentage of changed pixels and export the current view as PNG. Images are processed in the browser.

[Live demo](https://zulaoh.github.io/frameledger/) · [Roadmap](ROADMAP.md)

## Run

Requires Node.js 20 or newer. No dependencies to install.

```sh
npm start
```

Open http://127.0.0.1:4173. The workspace starts with an original illustrative demo pair. Select or drop PNG, JPEG or WebP images into the input cards. Both images must have identical dimensions and be at most 4 million pixels each.

## Features

- Split, side-by-side and heatmap views
- Adjustable per-channel difference tolerance
- Changed-pixel count and percentage
- PNG export of the current view
- Light and dark themes, keyboard-operable controls and responsive layout
- Local image processing without uploads

The metric counts pixels whose largest RGBA channel difference exceeds the tolerance. It is a simple pixel comparison, so antialiasing and image compression can affect results.

## Development

```sh
npm test
```

`compare.mjs` contains the pure comparison logic, `app.mjs` handles the workspace, and `server.mjs` serves the local application. No build step is required.

## Roadmap

See [ROADMAP.md](ROADMAP.md). Feedback and feature requests can be submitted through GitHub Issues.

## License

MIT. The demo artwork and interface are original to this project.
