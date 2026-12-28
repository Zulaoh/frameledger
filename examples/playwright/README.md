# Playwright example

A page, one screenshot test, and a change to review. It takes about five minutes, most of it downloading a browser.

```sh
npm install
npx playwright install chromium
npm test            # fails once: there is no baseline yet, so Playwright writes one
npm test            # passes
```

Now open `orders.html` and remove the comment around the notice. You can also change the color of the button.

```sh
npm test            # fails: everything below the notice moved
npm run review      # lists the notice, the rows it moved and the button
```

Press <kbd>A</kbd> to accept the screenshot, stop the command with Ctrl+C, and run `npm test` again. It passes.

To show the change to someone who does not have the project, write it to one file instead:

```sh
npm run report      # frameledger-report.html
```
