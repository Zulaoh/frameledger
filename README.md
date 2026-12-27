# FrameLedger

**A local visual comparison studio for interface screenshots.**

![FrameLedger visual demonstration](docs/demo.gif)

[Live demo](https://zulaoh.github.io/frameledger/)

Compare a baseline and revision with a split slider, side-by-side view or pixel heatmap. Inspect the percentage of changed pixels and export the current view as PNG. Images are processed in the browser.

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
- Standalone HTML reports with embedded baseline, revision and heatmap
- Local version history saved explicitly in browser storage
- Playwright CLI for automatic screenshot capture and comparison
- Light and dark themes, keyboard-operable controls and responsive layout
- Local image processing without uploads

The metric counts pixels whose largest RGBA channel difference exceeds the tolerance. It is a simple pixel comparison, so antialiasing and image compression can affect results.

## Development

```sh
npm test
```

`compare.mjs` contains the pure comparison logic, `app.mjs` handles the workspace, and `server.mjs` serves the local application. No build step is required.

## Automated screenshots

Install development dependencies and the Playwright browser first.

```sh
npm ci
npx playwright install chromium
node cli.mjs capture http://127.0.0.1:3000 baseline.png
node cli.mjs compare http://127.0.0.1:3000 baseline.png report.html
```

Capture a baseline with the app in its original state. Run the comparison after changing the app. The CLI uses a 1280 × 720 viewport and exports a self-contained HTML file. Pages must be reachable from the machine running the command.

To regenerate the animated README demo from the actual interface, run `npm run demo:gif` after installing Chromium.

## Roadmap

See [ROADMAP.md](ROADMAP.md). Feedback and feature requests can be submitted through GitHub Issues.

## License

MIT. The demo artwork and interface are original to this project.
