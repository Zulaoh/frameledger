# Roadmap

Order reflects current thinking, not a promise. Open an issue if something here matters to you.

## Next
- Publish to npm, so `npx frameledger review` works without installing first.

## 2.6: less noise
- Recognize antialiasing instead of relying on tolerance alone.
- Group the one-row shifts that come from fractional heights.

## 2.7: leftover baselines
- List baseline files that no test uses. Playwright decided not to build this ([issue 16582](https://github.com/microsoft/playwright/issues/16582)), because one run sees only some projects and platforms. The list has to say which runs it is based on.

## 2.8: partly the same
- Approve one change wherever it appears, including screenshots that have others. A baseline would be written once all of its changes are approved.

## Later
- Recognize a block that moved and also changed.

## Done
- 2.5: a redesigned studio with zoom, search and a history of decisions, and blocks that moved sideways.
- 2.4: one decision for screenshots with the same change, and WebP baselines.
- 2.3: a report in one interactive file, and new and removed screenshots.
- 2.2: a GitHub Action that posts the list of changes on the pull request.
- 2.1: ignored areas saved in a project file, and faster alignment of very tall pages.
