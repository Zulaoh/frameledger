# Using FrameLedger with Playwright

FrameLedger does not replace `toHaveScreenshot`. Playwright still takes the screenshots and decides whether a test passes. FrameLedger is the step after a failure.

## On your machine

```sh
npx playwright test             # writes x-expected.png and x-actual.png to test-results/
npx frameledger review --open   # a local page with every failed pair
npx playwright test             # passes for the ones you accepted
```

If your config sets another `outputDir`, name it: `npx frameledger review path/to/results`.

Run the review before the next test run. Playwright clears the results folder each time.

You do not need to change `playwright.config`. If you have none yet, this is enough to start:

```js
import { defineConfig } from '@playwright/test';

export default defineConfig({
  use: { viewport: { width: 1280, height: 720 } },
  expect: { toHaveScreenshot: { animations: 'disabled' } },
});
```

```js
import { test, expect } from '@playwright/test';

test('checkout', async ({ page }) => {
  await page.goto('http://localhost:3000/checkout');
  await expect(page).toHaveScreenshot('checkout.png', { fullPage: true });
});
```

`fullPage: true` is where aligned rows help most: a change at the top moves everything below it.

### When nothing is listed

| Message | What to do |
| --- | --- |
| There is no test-results folder here | Start the command in the folder with `package.json`, or name the folder: `npx frameledger review path/to/results` |
| No failed screenshots found | Every screenshot passed, or the tests ran again since. Run them once more and review before the next run |

When one edit fails many tests, the screenshots with exactly the same change are listed together. Press <kbd>G</kbd> to decide for all of them at once. Those that changed in any other way stay apart.

Baselines can be PNG or WebP, the format Playwright uses for names ending in `.webp`.

The first run of a new test has no baseline: Playwright writes one and fails the test. That screenshot is listed as **new**, so you can look at it before you commit it.

[`examples/playwright`](../examples/playwright) is a small project to try this on.

## Screenshots that failed in CI

Text looks slightly different on each operating system, so baselines are often recorded on the CI machine. You can still review them on a laptop, because accepting copies the image CI took.

1. Keep the results when the job fails:

   ```yaml
   - run: npx playwright test
   - uses: actions/upload-artifact@v4
     if: failure()
     with:
       name: test-results
       path: test-results/
   ```

2. On the same branch, download them with the [GitHub CLI](https://cli.github.com) and review:

   ```sh
   gh run download --name test-results --dir test-results
   npx frameledger review
   ```

3. Commit the baselines that changed.

FrameLedger finds each baseline by comparing file contents, so `home-chromium-linux.png` is updated correctly from a Mac or a Windows computer.

## Show it to someone else

```sh
npx frameledger report                       # frameledger-report.html
npx frameledger report --out checkout.html   # or a name of your own
```

The report is one HTML file with the screenshots and the viewer inside. It opens without a server and makes no requests. Add `#` and the name of a screenshot to its address to open it there. It contains the full images, so share it as you would share the screenshots.

## Comment on pull requests

```yaml
name: Screenshots
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  screenshots:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npx playwright test
      - uses: Zulaoh/frameledger@v2.5.0
        if: ${{ !cancelled() }}
```

`!cancelled()` runs the action after a failure and also after a pass, so an old comment is replaced once the screenshots are right. A pull request that never fails gets no comment. The action does not change the result of the job: Playwright decides that.

| Input | Default | Meaning |
| --- | --- | --- |
| `results` | `test-results` | Playwright's `outputDir`, relative to `working-directory` |
| `working-directory` | `.` | Folder with the `package.json` of the Playwright project, and `frameledger.json` |
| `tolerance` | `16` | Channel difference that still counts as equal, 0 to 255 |
| `name` | `frameledger` | Name of the report file and of the comment |

- **"test-results does not exist"** means `working-directory` is not where Playwright wrote its results. By default that is next to the nearest `package.json`, even when `playwright.config` is in a subfolder.
- **Matrix jobs and shards** need a different `name` each, such as `frameledger-${{ matrix.shard }}`. Otherwise they replace each other's comment.
- **Pull requests from forks** get a read-only token from GitHub, so no comment is possible. The same list is in the job summary.
- The job needs Node.js 22 or newer.
- The `failed` output holds the number of failed screenshots, and `report-url` the address of the report.
- The report is uploaded without a zip file, so GitHub opens it in the browser. You must be signed in.
- It contains the screenshots. In a public repository, anyone signed in to GitHub can open it.

## Ignore areas that always change

Dates, avatars and random content cause failures that nobody needs to read. In the review page, press <kbd>I</kbd> and drag over the area, or select an entry and choose **Always ignore this area**. The choice is written to `frameledger.json` in the folder where you started the command:

```json
{
  "ignore": {
    "tests/home.spec.ts-snapshots/home-chromium-linux.png": [[640, 24, 180, 32]],
    "tests/dashboard.spec.ts-snapshots/*": [[0, 0, 1280, 48]]
  }
}
```

- Each area is `[x, y, width, height]` in pixels of the baseline.
- `*` matches any text, including slashes. The review page edits exact names and leaves patterns to you.
- An area follows its rows. If a new banner pushes the date down by 60 pixels, the date is still ignored.
- `diff` and `compare` read the same file, matching the baseline's path or its file name. `--ignore 640,24,180,32` adds an area for one run.

This changes what FrameLedger lists. It does not change whether the Playwright test passes. To make the test itself skip an element, use Playwright's [`mask` option](https://playwright.dev/docs/api/class-pageassertions#page-assertions-to-have-screenshot-1).

## In a script

`frameledger diff` works without Playwright. It exits with 0 when images match, 1 when they differ and 2 on errors:

```sh
npx frameledger diff baseline.png current.png --json --report diff.html
```
