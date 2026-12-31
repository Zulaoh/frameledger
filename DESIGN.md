# Design

FrameLedger is a proofing table with a ledger beside it. People come to judge someone else's pixels, many times in a row, and should leave certain about what they accepted. When two rules conflict, the one nearer the top of this list wins:

1. **Never change what the image shows.** No tint, blur or fill over a screenshot in the views meant for judging it.
2. **Never make the reader wait.** A key press takes effect at once.
3. **Give the space to the images.** Panels fold away, and controls sit at the edges.
4. **Say it in words and numbers.** Color supports a statement and never carries it alone.

The tokens live at the top of [`styles.css`](styles.css). This file holds the reasons.

## Color

| Role | Light | Dark | Why |
| --- | --- | --- | --- |
| Chrome, raised, desk | `#fcfcfc` `#ffffff` `#dedede` | `#1b1b1b` `#252525` `#0f0f0f` | No hue. A tinted surround shifts how the eye reads the colors next to it |
| Ink, soft ink | `#1b1a20` `#5e5d64` | `#ededed` `#a6a6a6` | At least 4.5:1 on every surface where they carry text |
| Carbon | `#3a34a0` | `#b0abff` | The violet of the logo. Main action, selection, focus and movement |
| Added, removed, changed | `#0d6b42` `#b32a14` `#8a5200` | `#58cf98` `#ff8d78` `#f1b452` | One color per kind, always next to a sign and a sentence |

Marks drawn over a screenshot use a second, fixed set (`--on-image-*`), because the image does not follow the theme.

## Type

The system interface font. A report has to open offline as one file, and a bundled font would add weight to each of them. Sizes: 11.5 for captions, 12.5 for secondary text, 13.5 for everything else, 16 for messages, 26 for the one number that sums up a comparison. Numbers that are compared or change in place are tabular. No tracked capitals.

## Space, borders and depth

- Steps of 4 px. List rows are at least 36 px high, controls 32 px, and 44 px on a phone. The density is that of a tool used all day, not of a landing page.
- One-pixel rules separate regions. Only things that float, such as menus and dialogs, have a shadow.
- Radius 4 for small parts, 6 for controls, 10 for floating surfaces. Screenshots keep square corners: a rounded corner would hide pixels.

## Layout

| Width | Arrangement |
| --- | --- |
| Above 1560 px | Screenshots, images, changes |
| 821 to 1560 px | Screenshots and changes stacked on one side, images on the other |
| Up to 820 px | Images, changes, screenshots in one column. The decision stays at the bottom, within reach of a thumb |

<kbd>[</kbd> and <kbd>]</kbd> hide the panels. On a phone the studio starts in Marks, because two images side by side are too small to read there.

## Components

- **Ribbons** join the same rows in both images. They are the signature of the product: the one picture that explains why a page is not "all changed". Neutral for rows that stayed, violet for rows that moved, solid where rows came or went.
- **Marks** are numbered outlines just outside the changed pixels. The number is the row in the ledger.
- **The ledger** has numbers in a ruled column, a sign for the kind, one sentence, and a position. The open entry shows both sides enlarged, with coordinates and size.
- **The progress strip** has one cell for each screenshot, inked when it is decided.
- **Zoom** starts at fit, which never enlarges. From 200% on, pixels stay sharp squares.
- **Icons** are drawn for this project on a 20 px grid. A control has a visible word unless its icon is a convention (plus, minus, arrows, panels). Icon-only controls have a name for screen readers and a tooltip.

## States

| State | Treatment |
| --- | --- |
| Hover | Slightly darker surface, only on devices that can hover |
| Focus | 2 px violet outline, at once |
| Pressed | Scale to 97% |
| Selected | Tinted row with a violet edge, and heavier text |
| Working | A line at the top of the desk, after 120 ms, so quick work does not flash |
| Empty | A sentence that says what would be there |
| Error | What happened and what to do, in place. Nothing disappears by itself |

## Motion

Motion is used only where it explains a relation:

- Changing the view moves both images from their old place to the new one (240 ms).
- Ribbons connect when a screenshot opens (280 ms), and a selected outline closes in on its place (200 ms).
- A decision is stamped (180 ms) and its cell fills in.
- Menus and dialogs grow from 97% (130 to 160 ms).

Rules: nothing over 300 ms, one strong ease-out curve, and changes of place use transforms. A change of view, a scroll or a set of ribbons started from the keyboard does not animate, because someone who decides on forty screenshots with one key would see it forty times. `prefers-reduced-motion` turns all of it off. No library: CSS and the Web Animations API are enough.

## Accessibility

Everything works from the keyboard, and <kbd>?</kbd> lists the keys. The browser tests run axe with the WCAG 2.2 A and AA rules in both themes. That covers what a machine can check; it is not an audit. The page does not scroll sideways at 360 px.

## Words

Say what happened and what the reader can do. "3 baseline files updated", not "Success!". A count is always the real count, and a difference below the tolerance is mentioned, not hidden.

## Tuning

There are no tuning panels in the product. Values were adjusted in the browser's own tools and then written down here and in the tokens.
