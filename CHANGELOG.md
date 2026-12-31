# Changelog

This project follows [semantic versioning](https://semver.org/).

## 2.5.0

### Added
- A redesigned studio, and the same design in the report. The images get more room, both panels fold away with <kbd>[</kbd> and <kbd>]</kbd>, and marks are outlines, so they no longer tint the screenshot. The reasons are written down in [DESIGN.md](https://github.com/Zulaoh/frameledger/blob/main/DESIGN.md).
- Zoom from 10% to 800%, at the pointer with Ctrl and the mouse wheel. It replaces the "Actual size" checkbox.
- Search and a filter for the list of screenshots, in the studio and in the report.
- **History**: every decision of the session, each with its own undo.
- Blocks that moved. A block on a plain background that turns up unchanged in another place is one entry, "40 × 16 px block moved right 12 px", instead of one or two edits.
- A comparison without entries says so when pixels do differ below the tolerance, and by how much.
- Position and size of each entry, a list of keyboard shortcuts under <kbd>?</kbd>, and the number of differences beside each screenshot.
- `review --open` opens the page in your browser.
- The pull request comment starts with a summary of the kinds of change when there are several.

### Changed
- Comparing is about twice as fast on tall pages: 165 ms instead of 373 ms for a 7,000-pixel pair on the test machine.
- Pages with up to about 10,000 rows and nothing in common are aligned. The limit was 7,000.
- `review` and `report` explain what to do when there is no results folder or no failed screenshot. A folder that does not exist is an error.
- Fitting an image to the window no longer enlarges it.

### Fixed
- A report exported while the studio was still looking for repeated changes could list them without their group.
- Dropping `before.png` and `after.png`, or `expected` and `actual`, together put them on the wrong sides.

### Compatibility
- `diff --json` can contain a new `kind`, `shifted`, with `ax`, `ay`, `dx` and `dy`. Scripts that handle every kind by name need a case for it. Such a block was `changed`, `added` or `removed` before.
- Commands, `frameledger.json` and saved comparisons work as before.

## 2.4.0

### Added
- One decision for the same change. Screenshots that changed in exactly the same way are listed together, and <kbd>G</kbd> applies the next accept, reject or undo to all of them. A screenshot with any other new change stays apart.
- `report`, exported reports and the pull request comment group screenshots the same way, and say how many different changes there are.
- WebP baselines, which Playwright writes for names ending in `.webp`. `review`, `report`, `diff` and the GitHub Action read them.
- Three more sample pages, so the studio shows a group on first load.

### Fixed
- `review` answered "No screenshots to review" when tests with WebP baselines had failed.

Existing commands, `frameledger.json` and saved comparisons work as before. The CLI has one new dependency, [@jsquash/webp](https://github.com/jamsinclair/jSquash), to decode WebP.

## 2.3.0

### Added
- An interactive report. `frameledger report` writes every failed screenshot to one HTML file with the aligned view, wipe, marks and list of changes inside. It works offline and needs nothing installed. [See one](https://zulaoh.github.io/frameledger/docs/report.html).
- New and removed screenshots. `review` with two folders lists files that exist in only one of them, and accepting creates or deletes the baseline. New Playwright screenshots are listed too.
- Drop or paste images anywhere on the studio to compare them, and swap the two sides.
- Pointing at an entry lights up its place on the page, and the other way round.
- The address names the open screenshot, so a link can point at one.
- **Next screenshot** after each decision, a progress strip, and a count at the end.
- A Playwright project to try it on, in [`examples/playwright`](https://github.com/Zulaoh/frameledger/tree/main/examples/playwright).

### Changed
- The GitHub Action uploads one report that opens in the browser, instead of a zip file with a page for each screenshot.
- `diff --report` and `compare` write the interactive report.
- When you change the view, both images move to their new place instead of jumping.
- **Marks** opens in less than half the time: 1.5 s instead of 3.6 s for a 7,000-pixel page with the processor slowed down four times.

### Fixed
- A decision is not possible while the next screenshot is still loading.

Existing commands, `frameledger.json` and saved comparisons work as before.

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
