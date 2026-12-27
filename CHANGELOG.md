# Changelog

This project follows [semantic versioning](https://semver.org/).

## 2.2.0

### Added
- A GitHub Action. It lists what changed in failed Playwright screenshots in one pull request comment, updates it on every push, and uploads an HTML report for each screenshot. Setup is in the [Playwright guide](https://github.com/Zulaoh/frameledger/blob/main/docs/PLAYWRIGHT.md#comment-on-pull-requests).
- The studio is now tested in Firefox and WebKit as well as Chromium, with automated accessibility checks in both themes.

Existing commands work as before.

## 2.1.0

### Added
- Ignored areas. Drag over a date or an avatar in the studio, or use `--ignore x,y,w,h`. `review` saves them in `frameledger.json`, and they follow their rows when the page moves.
- Next and previous difference, with <kbd>N</kbd> and <kbd>P</kbd>.
- Each entry opens an enlarged before and after.
- A strip beside the scrollbar shows where the differences are on the whole page.
- A [Playwright guide](https://github.com/Zulaoh/frameledger/blob/main/docs/PLAYWRIGHT.md), including how to review CI failures on another operating system.
- `npm run bench` times the engine.

### Changed
- Tall pages are split at rows that occur once in each image. A 7,000-pixel pair takes 365 ms instead of 2,416 ms on the test machine, and pages of 12,000 pixels and more are now aligned.
- `--json` includes the ignored areas.

### Fixed
- The browser test prints the first failure instead of a cleanup error.

Saved comparisons and existing commands work as before.

## 2.0.0

### Added
- Row alignment, so inserted or removed content no longer marks everything below it as changed.
- A numbered list of changes: added, removed, moved, recolored, edited and resized.
- `frameledger review` for failed Playwright screenshots or two folders, with accept, reject and undo per image.
- `frameledger diff` with exit codes, `--json` and `--report`.
- Aligned, Wipe and Marks views, keyboard shortcuts, a phone layout and Markdown export.
- Images of different sizes can be compared.

### Changed
- New interface. The theme follows the system until you choose one.
- `capture` and `compare` still take the same arguments. The report now lists each change.
- The headline number counts changed rows instead of changed pixels.
- Node.js 22 or newer is required.

Comparisons saved with version 1 still open.

## 1.1.0
- Add standalone HTML reports and local comparison history.
- Add Playwright screenshot capture and comparison CLI.
- Add a reproducible animated README demonstration.

## 1.0.0
- Initial visual comparison workspace with split, side-by-side and heatmap modes.
- Added tolerance controls, pixel statistics, PNG export and theme selection.
