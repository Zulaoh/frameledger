# Contributing

Bug reports are the most useful contribution, above all a pair of screenshots that FrameLedger describes badly. Remove private information from images before attaching them.

## Set up

You need Node.js 22 or newer.

```sh
npm install
npm test
npx playwright install
npm run test:browser
```

`npm start` serves the studio. There is no build step: edit a file and reload.

## Making a change

- Engine changes in `align.mjs` or `compare.mjs` need a test in `test/compare.test.mjs`. The `page()` helper there builds synthetic screenshots in one line.
- If a change touches `align.mjs`, compare `npm run bench` before and after, and mention the numbers.
- Code that writes files belongs in `review.mjs` or `config.mjs`. It must never overwrite a baseline it cannot identify with certainty.
- `viewer.mjs`, `stage.mjs`, `session.mjs` and the engine also run inside the exported report, where they share one scope. Two of them cannot declare the same top-level name; a test checks this.
- Read [DESIGN.md](DESIGN.md) before changing the interface. If a change breaks one of its rules on purpose, update the rule in the same pull request.
- Interface changes should work from the keyboard, in both themes and at 360 px wide.
- Please open an issue before adding a dependency.

Images in `docs/` and `examples/` are recorded from the real app by `npm run docs:media`. Continuous integration refreshes them on `main`.
