# Changelog

This project follows [semantic versioning](https://semver.org/).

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
