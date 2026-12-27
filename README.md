# FrameLedger

**A text diff for screenshots.** Add one banner to a page and a pixel diff turns everything below it red. FrameLedger lines the rows up first, then tells you what was added, removed, moved or recolored.

![FrameLedger comparing two checkout screenshots: a position-by-position diff, the aligned diff, and accepting the change](docs/demo.gif)

[**Try it in your browser**](https://zulaoh.github.io/frameledger/) with the sample screenshots or your own. Images stay on your computer.

## The problem

Playwright, and most screenshot tests, compare pixels position by position. That has two costs:

- **Small insertions look like total rewrites.** A 64-pixel notice moves the rest of the page, and the diff image can no longer show you the button that also changed color.
- **Updating is all or nothing.** `--update-snapshots` rewrites every baseline in the run. There is no built-in step for accepting one image and rejecting the next.

FrameLedger gives you a list of real changes and a local page to decide on each screenshot.

## Review failed Playwright screenshots

Requires Node.js 22 or newer.

```sh
npm install --save-dev https://github.com/Zulaoh/frameledger/archive/refs/tags/v2.0.0.tar.gz
npx playwright test
npx frameledger review
```

Open the printed address. For each failed screenshot, press <kbd>A</kbd> to accept it and overwrite its baseline, or <kbd>R</kbd> to leave the baseline alone. **Undo decision** puts the old file back while the process is running.

A baseline is only written when it can be identified with certainty: FrameLedger looks for the one project file whose bytes match the expected image. If several match, or the file changed since the run, it says so and writes nothing.

Using another tool? Point it at two folders with matching file names:

```sh
npx frameledger review baseline/ current/
```

## Compare two files in the terminal

```console
$ npx frameledger diff checkout-before.png checkout-after.png

checkout-after.png   880 x 640 -> 880 x 704

  No.  Kind       x, y         Detail
    1  added      40, 80       64 rows added
    2  moved      40, 144      560 rows moved down 64 px
    3  recolored  40, 508      #2456c7 became #0b6e4f

  114 of 704 rows changed; a position-by-position diff would flag 458
```

The exit code is 0 when the images match, 1 when they differ and 2 on errors. Add `--json` for scripts or `--report out.html` for a single file with the images embedded. The pair above is in [`examples/`](examples).

## In the studio

![Aligned view of a ferry timetable with one sailing removed](docs/aligned-light.png)

- **Aligned** joins matching rows with ribbons, so you can see where each block went.
- **Wipe** puts one image over the other with a draggable divider.
- **Marks** paints the differences. Switch off *Follow moved rows* to see what a plain pixel diff would show.
- **Export** produces an HTML report, a marked PNG, or a Markdown table for a pull request.
- **Saved** keeps comparisons in this browser.

It follows your system theme, works from the keyboard, and respects reduced motion.

<details>
<summary>Dark theme and phone layout</summary>

![Dark theme with a fixed sidebar and a shifted main column](docs/aligned-dark.png)

<img src="docs/phone.png" alt="Phone layout" width="300">

</details>

## How it works

1. Columns that never differ, such as a fixed sidebar, are set aside.
2. Every remaining pixel row gets a hash and a 16-step color profile.
3. A sequence alignment with affine gap costs (Gotoh) pairs the rows. One long gap is cheaper than many short ones, so an inserted block stays one entry.
4. Paired rows are compared pixel by pixel, and nearby differences are grouped into regions.

If alignment barely explains more than positions do, FrameLedger falls back to comparing by position.

| File | Role |
| --- | --- |
| `align.mjs`, `compare.mjs` | The engine. Pure functions, shared by browser and CLI |
| `app.mjs`, `stage.mjs`, `worker.mjs` | The studio: state, views, background comparison |
| `cli.mjs`, `review.mjs`, `server.mjs` | Commands, baseline lookup, local server |
| `report.mjs`, `history.mjs`, `samples.mjs` | HTML report, saved comparisons, sample screens |

There is no build step. The only runtime dependency is [pngjs](https://github.com/pngjs/pngjs), used by the CLI.

## Limits

- Only vertical movement is detected. A block that moves sideways shows up as edited.
- The CLI reads PNG. The studio also reads JPEG and WebP, up to 20 million pixels.
- Very tall pages with many changes can take a few seconds. Past roughly 7,000 differing rows, comparison falls back to positions and says so.
- Text rendered on different operating systems differs in antialiasing. Raise the tolerance, or capture baselines on the machine that runs the tests.

## Related tools

[happo/lcs-image-diff](https://github.com/happo/lcs-image-diff) and [pixelhog](https://pypi.org/project/pixelhog/) also align rows, as libraries that output a diff image. [odiff](https://github.com/dmtrKovalenko/odiff) and [pixelmatch](https://github.com/mapbox/pixelmatch) are fast position-based comparers. Hosted services such as Argos and Percy add team approval. FrameLedger is for reviewing on your own machine, with a readable list of changes.

## Development

```sh
npm install
npm start                              # studio at http://127.0.0.1:4173
npm test                               # engine, CLI, server and report
npx playwright install chromium
npm run test:browser                   # studio plus a real Playwright project
npm run docs:media                     # record the images on this page
```

See [CONTRIBUTING.md](CONTRIBUTING.md), [ROADMAP.md](ROADMAP.md) and [CHANGELOG.md](CHANGELOG.md). Design references are listed in [docs/REFERENCES.md](docs/REFERENCES.md).

## License

[MIT](LICENSE). The interface, logo and sample screens are original to this project. The shops, ferries and companies in the samples are fictional.
