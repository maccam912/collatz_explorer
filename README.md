# Collatz Explorer

[Open Collatz Explorer on GitHub Pages](https://maccam912.github.io/collatz_explorer/)

A static Vite and TypeScript app for exploring Collatz paths in binary or ternary. All computation and rendering happen in the browser.

## Run locally

Use Node 22.22 or Node 24 and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Enter a positive decimal integer and press Enter or choose **Run**.

## Custom rules

Open **Sequence rule** under **Controls** on mobile or in the desktop sidebar. Choose whether divisibility by `d` or its opposite triggers `a × n + b`. The other branch divides by `c`, rounding down to keep every row integral. Use positive integers for `c` and `d` and signed integers for `a` and `b`.

**Apply rule** recomputes the loaded paths and sets the rule for subsequent runs. With the initial custom settings, 4 → 13 → 6 → 3 → 1 → 0 → 1. Custom paths include the first repeated row, stop before negative results, and pause in batches during long runs. **Use classic** restores the usual stop at 1 and odd-step acceleration controls.

## Compare two paths

Choose **Compare**. The current start becomes A and the second field starts at 31. Enter any two positive whole numbers and choose **Run**. Both fields accept integers beyond JavaScript’s safe integer range.

- Drag the left plot to pan both paths. Drag the right plot to move B by whole rows and columns. **Move path B** has arrows and number fields for precise offsets. On phones, open **Controls** to find them.
- Choose **Align match** to line up and inspect the first value shown in both paths. With acceleration off, 27 reaches 31 at step 5, so B moves down five rows when comparing 27 with 31. Alignment accounts for cumulative row shifts as well. If there is no match in the computed rows yet, choose **Continue sequence** to extend the unfinished paths.
- Select either plot to inspect both values at that position. A dash means the path has no row there. Zoom and rotation apply to both paths. **Fit both** shows the entire comparison and **Export PNG** saves it side by side.
- **Reset offsets** lines up the starting rows and their ones places. Choose **Compare** again to return to A alone.

## Rewrite view

Choose **Rewrite** to open the live rewrite playground. The start field accepts a positive decimal integer or a rewrite string using `a`, `b`, `c`, `d`, `e`, `f` and `g`; `◁` and `▷` are accepted as the beginning and end markers. Decimal starts use **Base 2**, **Base 3**, or the shorter exact encoding in **Mixed** mode.

Rules use one `left -> right` pair per line and apply at the rightmost match. Editing the start, rules, grouping option, or step limit recomputes the trace automatically after a short pause; **Run now** recomputes immediately. Each vertical row shows the rewrite, resulting string, and exact decimal value. Binary digits use two dot stacks and ternary digits use three; the white dot indicates the digit value. Rows align to maximize matching digits, with green highlights and a before/after panel identifying the changed symbols. **Rule activity** counts applications and jumps to a rule’s first use. **Combine repeated rule applications** folds consecutive uses of the same rule into one displayed step. Use **Play**, the navigation buttons, or arrow keys to move through the trace. The original **Sequence** view remains available through the view switch.

## Reading the grid

Choose **Base 2** (default) or **Base 3** above the plot. The switch changes the digits, colors, width statistics, inspector and PNG for both paths. Starting numbers and row values stay in decimal.

The first row holds your input at step 0. By default, each following row takes one ordinary Collatz step, dividing an even number by 2 or applying `3n + 1` to an odd number. The path stops at the first 1. For example, 6 gives 9 rows in 8 steps.

```text
Decimal  Base 2  Base 3
      6     110      20
      3      11      10
     10    1010     101
      5     101      12
     16   10000     121
      8    1000      22
      4     100      11
      2      10       2
      1       1       1
```

- **Base 2** uses black for 0 and white for 1. A final 1 means the number is odd.
- **Base 3** uses red for 0, green for 1 and blue for 2. A number is odd if the row has an odd number of green squares.

Gray space is empty. The top ruler marks position 0 at the first row’s ones place. The left ruler counts steps from the top.

### Accelerate odd steps

Changing the mode recomputes the current path. An even input still halves once in every mode. Step count, peak value and maximum digit count reflect the displayed rows.

| Mode | Rule for odd n | Path from 6 |
| --- | --- | --- |
| Off (default) | `3n + 1` | 6 → 3 → 10 → 5 → 16 → 8 → 4 → 2 → 1 |
| Halve once | `(3n + 1) / 2` | 6 → 3 → 5 → 8 → 4 → 2 → 1 |
| Until odd | Halve `3n + 1` until odd | 6 → 3 → 5 → 1 |

### Row shifts

Use the arrows or enter a whole number of cells from −999 to 999 for odd and even steps separately. Negative moves left, positive moves right, and zero keeps the alignment. **Clear** returns both to zero.

Shifts accumulate across rows. By default, an accelerated odd step adds only the odd shift. Check **Include skipped halvings** to also add the even shift for each division by 2 within that step. For example, **Until odd** takes 13 to 5 via 40 → 20 → 10 → 5. With odd set to 0 and even set to +1, the row for 5 stays in place by default and moves three cells right with the box checked. **Halve once** folds just the first halving into the odd step.

In base 2, set **Even steps** to −1 to keep the surviving bits in the same columns as each halving drops a trailing zero. In base 3, try **Odd steps** at +1 with acceleration off. Each `3n + 1` appends a green 1, and the shift keeps all previous digits in their columns. Shifts leave the numbers unchanged and carry through to **Fit path** and **Export PNG**.

### Navigation and export

- Drag to pan. Use the mouse wheel, a pinch, or the + and − buttons to zoom.
- Choose **Align path** to rotate and fit a diagonal in one click. It lines up the first and last ones places horizontally on a wide plot or vertically on a tall one. Zoom in from there to follow a section.
- Drag **Rotate** or enter an angle from −180° to 180°. Positive angles turn clockwise. **Fit path** keeps the angle and fits the occupied rows. **Reset** restores the original zoom, position and angle.
- Click **Linked** to adjust X and Y separately. **Fit path** keeps square cells when linked. When unlinked it fills both dimensions at right angles and preserves the cell proportions at other angles.
- Click a row or the peak value to inspect the exact decimal value and its digits in the selected base. Use ↑ and ↓ to step through the sequence. Home and End jump to the first and last computed rows.
- On a phone, tap a row to inspect it. Open **Controls** for stats, zoom sliders, and display options. In landscape, scroll the sidebar beside the plot to reach these settings.
- **Export PNG** saves the entire computed grid at the current angle without rulers or selection. Export reduces cell sizes to fit 16,000 pixels per side and 16 megapixels total. Paths that exceed these limits at one pixel per digit cannot be exported as a single image.

The starting number and every step use JavaScript `BigInt`. The app keeps the generated rows in memory and pauses after up to 10,000 rows per batch, with smaller batches for very wide inputs. Select **Continue sequence** to extend the path. At subpixel zoom, multiple cells can map to one screen pixel. Zoom in or use the inspector to resolve individual digits.

## Checks and production build

```sh
npm test
npx playwright install chromium webkit
npm run test:browser
npm run test:browser -- --browser webkit
npm run build
npm run preview
```

The build writes static files to `dist/`. Relative asset paths allow hosting at a site root or a repository subpath.

## GitHub Pages

In the GitHub repository, choose **Settings → Pages → Build and deployment → Source → GitHub Actions**. The [Pages workflow](.github/workflows/pages.yml) runs the unit tests, builds the app and deploys `dist/` on pushes to `main`. You can also run it manually from the Actions tab.

Geist, Geist Mono and Lucide are bundled locally. Their [license notices](public/licenses/) ship with the build.
