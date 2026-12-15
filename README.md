# Collatz Explorer

[Open Collatz Explorer on GitHub Pages](https://maccam912.github.io/collatz_explorer/)

A static Vite and TypeScript app for exploring Collatz paths in binary. All computation and rendering happen in the browser.

## Run locally

Use Node 22.22 or Node 24 and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Enter a positive decimal integer and press Enter or choose **Run sequence**.

## Reading the grid

The first row holds your input at step 0. Each following row takes one ordinary Collatz step, dividing an even number by 2 or applying `3n + 1` to an odd number. The path stops at the first 1. For example, 6 gives 9 rows in 8 steps.

```text
 6    110
 3     11
10   1010
 5    101
16  10000
 8   1000
 4    100
 2     10
 1      1
```

White squares are ones and black squares are zeros. The ones place stays on the right, with gray space where leading zeros would go. The top ruler counts bit positions from the right and the left ruler counts steps from the top.

- Drag to pan. Use the mouse wheel, a pinch, or the + and − buttons to zoom.
- Click **Linked** to adjust X and Y separately. **Fit path** keeps square cells when linked and uses both available dimensions when unlinked. **Reset** returns to the starting view.
- Click a row or the peak value to inspect the exact decimal and binary digits. Use ↑ and ↓ to step through the sequence. Home and End jump to the first and last computed rows.
- On a phone, tap a row to inspect it. Open **Controls** for stats, zoom sliders, and display options. In landscape, scroll the sidebar beside the plot to reach these settings.
- **Export PNG** saves the entire computed grid without rulers or selection. Export reduces cell sizes to fit 16,000 pixels per side and 16 megapixels total. Paths that exceed these limits at one pixel per bit cannot be exported as a single image.

The starting number and every step use JavaScript `BigInt`. The app keeps the generated rows in memory and pauses after up to 10,000 rows per batch, with smaller batches for very wide inputs. Select **Continue sequence** to extend the path. At subpixel zoom, multiple cells can map to one screen pixel. Zoom in or use the inspector to resolve individual bits.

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
