# FrameLedger

**A text diff for screenshots.** Add one banner to a page and a pixel diff turns everything below it red. FrameLedger lines the rows up first, then tells you what was added, removed, moved or recolored.

![FrameLedger comparing two checkout screenshots: a position-by-position diff, the aligned diff, and accepting the change](docs/demo.gif)

[**Try it in your browser**](https://zulaoh.github.io/frameledger/) with the sample screenshots or your own, or open [a report it exported](https://zulaoh.github.io/frameledger/docs/report.html). Images stay on your computer.

## The problem

Playwright, and most screenshot tests, compare pixels position by position. That has three costs:

- **Small insertions look like total rewrites.** A 64-pixel notice moves the rest of the page, and the diff image can no longer show you the button that also changed color.
- **Updating is all or nothing.** `--update-snapshots` rewrites every baseline in the run. There is no built-in step for accepting one image and rejecting the next.
- **One edit fails many tests.** A new line in a shared header fails every page that shows it. Looking at 40 images to find the one with a second change is how that second change gets accepted.

FrameLedger gives you a list of real changes, puts screenshots with the same change together, and opens a local page to decide on them.

## Review failed Playwright screenshots

Requires Node.js 22 or newer.

```sh
npm install --save-dev https://github.com/Zulaoh/frameledger/archive/refs/tags/v2.5.0.tar.gz
npx playwright test
npx frameledger review --open
```

For each failed screenshot, press <kbd>A</kbd> to accept it and overwrite its baseline, or <kbd>R</kbd> to leave the baseline alone. **Undo decision** puts the old file back while the process is running, and **History** lists every decision of the session so you can undo any of them.

A baseline is only written when it can be identified with certainty: FrameLedger looks for the one project file whose bytes match the expected image. If several match, or the file changed since the run, it says so and writes nothing.

PNG and WebP baselines both work.

### One decision for the same change

![Three pages of a shop got the same notice and are listed as one change, with a button that accepts all three](docs/same-change.png)

Screenshots that changed in exactly the same way are listed together. Look at one, press <kbd>G</kbd> to include the others, then <kbd>A</kbd> to accept them all. **Undo decision** works for the whole group too.

A screenshot joins a group only if the same pixels went and the same pixels came, at the same distance from the top or the bottom of the page. In the picture, the checkout page got the same notice, but its button also changed color. It stays apart, so nobody accepts that by accident.

New here? [`examples/playwright`](examples/playwright) is a small project with a change to review.

**Failed in CI?** Download the results and review them on your own computer, whatever system CI runs. The [Playwright guide](docs/PLAYWRIGHT.md) has the workflow file.

## Share a report

```sh
npx frameledger report
```

This writes `frameledger-report.html`: every failed screenshot in one file, with the same aligned view, wipe, marks and list of changes as the studio. It needs no server, no install and no network, so you can attach it to an issue or send it to a designer. [See one](https://zulaoh.github.io/frameledger/docs/report.html).

The studio exports the same file under **Export**, including what you accepted and rejected.

## On pull requests

The GitHub Action writes the list of changes as a comment when screenshots fail, and updates that comment on every push. Screenshots with the same change share one entry. The comment links to the interactive report, which opens in the browser.

[![The comment: one failed screenshot, with rows added, moved and recolored](docs/pull-request.png)](https://github.com/Zulaoh/frameledger/pull/2)

```yaml
permissions:
  contents: read
  pull-requests: write

steps:
  # checkout, setup-node and the installation of your project go here
  - run: npx playwright test
  - uses: Zulaoh/frameledger@v2.5.0
    if: ${{ !cancelled() }}
```

Nothing is sent to another service. See the [guide](docs/PLAYWRIGHT.md#comment-on-pull-requests) for matrix jobs, forks and options.

## Other screenshot tools

Point it at two folders with matching file names:

```sh
npx frameledger review baseline/ current/
```

A file in only one folder is listed as new or removed. Accepting a new one creates its baseline, and accepting a removed one deletes it.

## Compare two files in the terminal

```console
$ npx frameledger diff checkout-before.png checkout-after.png

checkout-after.png   880 x 640 -> 880 x 704

  No.  Kind       x, y         Detail
    1  added      40, 80       64 rows added
    2  moved      40, 144      560 rows moved down 64 px
    3  recolored  40, 508      #2456c7 became #0b6e4f

  114 of 704 rows changed; a position-by-position diff would flag 457
```

The exit code is 0 when the images match, 1 when they differ and 2 on errors. Add `--json` for scripts or `--report out.html` for the report of one pair. The pair above is in [`examples/`](examples).

## In the studio

![Aligned view of a ferry timetable with one sailing removed](docs/aligned-light.png)

- **Aligned** joins matching rows with ribbons, so you can see where each block went.
- **Wipe** puts one image over the other with a draggable divider.
- **Marks** paints the differences. Switch off *Follow moved rows* to see what a plain pixel diff would show.
- **Zoom** from 10% to 800%, with the buttons, <kbd>+</kbd> and <kbd>-</kbd>, or Ctrl and the mouse wheel. It stays as you set it for the next screenshot.
- **Find and filter** with <kbd>/</kbd>: by name, or only what is still to decide. <kbd>J</kbd> and <kbd>K</kbd> then walk through what is listed.
- **Every entry opens enlarged**, before and after, with its coordinates and size, because a 9-pixel edit cannot be judged at page scale. <kbd>N</kbd> and <kbd>P</kbd> walk through them, and a strip beside the scrollbar maps the whole page.
- **Same change** groups the screenshots that need only one decision.
- **Ignored areas** hide dates and avatars. Drag over one, and it keeps following its rows when the page moves. They are saved in `frameledger.json`.
- **Point at an entry** to light up its place on the page, or at the page to find its entry.
- **Drop or paste images** anywhere to compare your own.
- **Export** produces an HTML report, a marked PNG, or a Markdown table for a pull request.
- **Saved** keeps comparisons in this browser.

It follows your system theme, works from the keyboard (<kbd>?</kbd> lists the keys), and respects reduced motion.

<details>
<summary>Dark theme and phone layout</summary>

![Dark theme with a fixed sidebar and a shifted main column](docs/aligned-dark.png)

<img src="docs/phone.png" alt="Phone layout" width="300">

</details>

## How it works

1. Columns that never differ, such as a fixed sidebar, are set aside.
2. Every remaining pixel row gets a hash and a 16-step color profile.
3. On tall pages, streaks of rows that occur once in each image split the problem into small ones (the idea behind patience diff).
4. A sequence alignment with affine gap costs (Gotoh) pairs the remaining rows. One long gap is cheaper than many short ones, so an inserted block stays one entry.
5. Paired rows are compared pixel by pixel, and nearby differences are grouped into regions.
6. A region whose pixels turn up unchanged in another place is reported once, as a block that moved.

To find the same change in other screenshots, each entry becomes a key made of its kind, place and pixels. Moved rows are left out, because the rows added or removed above them explain the move. Equal keys mean equal changes.

If alignment barely explains more than positions do, FrameLedger falls back to comparing by position.

Median time for one 1280-pixel-wide pair, with a 64-row insertion and one edit, on a 2019 Core i3-9100F with Node.js 26. Run `npm run bench` for your own numbers.

| Height | 2.4 | 2.5 |
| ---: | ---: | ---: |
| 1,000 px | 97 ms | 63 ms |
| 3,000 px | 164 ms | 83 ms |
| 7,000 px | 373 ms | 165 ms |
| 12,000 px | 667 ms | 285 ms |
| 15,000 px | 782 ms | 385 ms |

The worst case is two pages without a single row in common: 3 seconds at 7,000 px and 6 seconds at 9,900 px on the same computer. The studio does this in the background.

| File | Role |
| --- | --- |
| `align.mjs`, `compare.mjs` | The engine. Pure functions, shared by browser and CLI |
| `viewer.mjs`, `stage.mjs`, `session.mjs` | What the studio and the report share: lists, views, keyboard, filter and decisions |
| `app.mjs`, `worker.mjs` | The studio: decisions, ignored areas, files, background comparison |
| `report.mjs`, `report-page.mjs` | The standalone report |
| `cli.mjs`, `review.mjs`, `config.mjs`, `server.mjs` | Commands, baseline lookup, ignored areas, local server |
| `action.yml`, `action.mjs` | The GitHub Action |
| `diff-files.mjs`, `history.mjs`, `samples.mjs` | PNG files, saved comparisons, sample screens |

There is no build step. The CLI has two runtime dependencies: [pngjs](https://github.com/pngjs/pngjs) (MIT) and [@jsquash/webp](https://github.com/jamsinclair/jSquash) (Apache-2.0), which decode images. The studio uses neither.

## Limits

- A block that moves sideways is recognized when it stands on a plain background and its pixels did not change. If it also changed, or sits on a picture, it shows up as edited.
- The CLI reads PNG and WebP. The studio also reads JPEG, up to 20 million pixels.
- Grouping is strict. If the same header is rendered with one different pixel, or in windows of different widths, those screenshots stay in separate groups.
- To group screenshots, the studio compares every pair in the background. In a long run the groups appear after a moment.
- When more than about 10,000 rows in a stretch have nothing in common, comparison falls back to positions and says so.
- Browsers round fractional heights, so a long page can show one-row shifts between blocks. They are listed as they are.
- Text rendered on different operating systems differs in antialiasing. Raise the tolerance, or capture baselines on the machine that runs the tests.

## Related tools

[happo/lcs-image-diff](https://github.com/happo/lcs-image-diff) and [pixelhog](https://pypi.org/project/pixelhog/) also align rows, as libraries that output a diff image. [odiff](https://github.com/dmtrKovalenko/odiff) and [pixelmatch](https://github.com/mapbox/pixelmatch) are fast position-based comparers. [rebaseline](https://github.com/theghost1980/rebaseline) downloads the report of a GitHub Actions run and accepts its PNG screenshots one by one; choose it if fetching from CI is your main problem. Hosted services such as Argos and Percy add team approval, and Percy also groups matching changes. FrameLedger is for reviewing on your own machine, with a readable list of changes.

## Development

```sh
npm install
npm start                              # studio at http://127.0.0.1:4173
npm test                               # engine, CLI, server, report and action
npx playwright install
npm run test:browser                   # studio in Chromium, Firefox and WebKit, plus a real Playwright project
npm run bench                          # time the engine
npm run docs:media                     # record the images and the report on this page
```

Something looks wrong or is missing? [Open an issue](https://github.com/Zulaoh/frameledger/issues/new/choose). A pair of screenshots that FrameLedger describes badly is the most useful report.

See [CONTRIBUTING.md](CONTRIBUTING.md), [ROADMAP.md](ROADMAP.md) and [CHANGELOG.md](CHANGELOG.md). The reasons behind the interface are in [DESIGN.md](DESIGN.md), and the sources in [docs/REFERENCES.md](docs/REFERENCES.md).

## License

[MIT](LICENSE). The interface, logo and sample screens are original to this project. The shops, ferries and companies in the samples are fictional.
