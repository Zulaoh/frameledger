# References

Pages read while planning each version, and what each one changed. No assets or code were copied from them.

| Source | What it informed |
| --- | --- |
| [Playwright: visual comparisons](https://playwright.dev/docs/test-snapshots) | Baseline file naming, and the lack of a documented per-image approval step |
| [happo/lcs-image-diff](https://github.com/happo/lcs-image-diff) | Confirmed that row alignment is an established idea, so the focus moved to review |
| [snapdrift issue 178](https://github.com/ranacseruet/snapdrift/issues/178) | Why a plain Myers diff splits one shift into many edits, and the case for affine gaps |
| [odiff](https://github.com/dmtrKovalenko/odiff) | What fast position-based comparers already cover |
| [Argos: visual testing tools](https://argos-ci.com/blog/best-visual-regression-testing-tools) | The current field of hosted and open source tools |
| [Kaleidoscope](https://kaleidoscope.app) | Offering several ways to look at one pair |
| [Vercel interface guidelines](https://vercel.com/design/guidelines) | Keyboard access and visible focus everywhere |
| [Raycast](https://raycast.com) | Single-key actions for repeated decisions |
| [Git: patience diff](https://git-scm.com/docs/diff-options) | Splitting tall pages at rows that occur once in each image |
| [Playwright: `mask`](https://playwright.dev/docs/api/class-pageassertions) | Keeping ignored areas separate from what makes a test pass |
| [Playwright trace viewer](https://playwright.dev/docs/trace-viewer) and [reg-suit](https://github.com/reg-viz/reg-suit) | A report that others can open without the project |
| [upload-artifact](https://github.com/actions/upload-artifact#upload-an-individual-file-unzipped) | One unzipped file, so the report opens from the pull request |
| [Playwright issue 24310](https://github.com/microsoft/playwright/issues/24310) and [issue 14883](https://github.com/microsoft/playwright/issues/14883) | Years of requests for an accept step, closed as not planned in May 2026. One comment warns that people who are annoyed by failures start to confirm blindly |
| [Percy: matching diffs](https://www.browserstack.com/docs/percy/visual-testing-workflows/view-percy-build-results/snapshot-grouping-with-matching-diffs) | Grouping only identical changes. Here a group can also be split: one screenshot can be decided on its own |
| [rebaseline](https://github.com/theghost1980/rebaseline) | Already covers fetching a run from CI, so 2.4 worked on something else |
| [Playwright release notes](https://playwright.dev/docs/release-notes) | WebP baselines |
| [FLIP technique](https://aerotwist.com/blog/flip-your-animations/) | Moving both images between views with transforms only |
| [React Bits](https://www.reactbits.dev), [21st.dev](https://21st.dev) and [Uiverse](https://uiverse.io) | Looked at for interaction ideas. The studio stays without a framework, so nothing was taken |
| [UI Skills](https://www.ui-skills.com), with [improve-animations](https://github.com/emilkowalski/skills) by Emil Kowalski (MIT) and better-ui by Jakub Krehel | Read, not installed. No motion for repeated keyboard actions, short durations with a strong ease-out, hover only where a device can hover, and a neutral outline on images |
| [DialKit](https://dialkit.dev) | Considered for tuning motion. It would have been a development dependency for a handful of values, so the browser's own tools were used |
| [Vanta](https://vanta.supply), [Bencho](https://bencho.dev) and [Refero Styles](https://styles.refero.design) | Looked at for density and for how a design is written down as rules. No components, layouts or assets were taken |
| [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion) | Removing motion on request |
