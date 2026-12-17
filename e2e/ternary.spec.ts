import { expect, test, type Page } from '@playwright/test'

// Read the nine rows for 6 directly from the plot or from the downloaded PNG.
function readGrid(page: Page, png?: string) {
  return page.locator('#plot').evaluate(async (plot: HTMLCanvasElement, png) => {
    let canvas = plot
    if (png) {
      const image = new Image()
      image.src = 'data:image/png;base64,' + png
      await image.decode()
      canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d')!.drawImage(image, 0, 0)
    }
    const { width, height } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    function digit(x: number, y: number) {
      const i = (y * width + x) * 4
      const r = data[i], g = data[i + 1], b = data[i + 2]
      if (r > Math.max(g, b) + 40) return '0'
      if (g > Math.max(r, b) + 40) return '1'
      if (b > Math.max(r, g) + 40) return '2'
      return r === 136 && g === 136 && b === 136 ? '.' : '?'
    }

    // Find the colored cells independently of zoom and the plot's margins.
    let left = width, right = 0, top = height, bottom = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!'012'.includes(digit(x, y))) continue
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y + 1)
      }
    }
    const dx = (right - left) / 3, dy = (bottom - top) / 9
    return Array.from({ length: 9 }, (_, row) =>
      Array.from({ length: 3 }, (_, col) =>
        digit(Math.floor(left + (col + .5) * dx), Math.floor(top + (row + .5) * dy))
      ).join('')
    )
  }, png)
}

test('base 3 draws red 0, green 1 and blue 2 on screen and in the export', async ({ page }) => {
  await page.goto('/')
  await page.locator('#start').fill('6')
  await page.locator('#run').click()
  await page.getByRole('radio', { name: 'Base 3' }).check()
  await expect(page.locator('#bits')).toHaveText('3')
  await expect(page.locator('header .legend span')).toHaveText(['0', '1', '2', 'Empty'])
  const rows = ['.20', '.10', '101', '.12', '121', '.22', '.11', '..2', '..1']
  await expect.poll(() => readGrid(page)).toEqual(rows)

  const event = page.waitForEvent('download')
  await page.locator('#export').click()
  const download = await event
  expect(download.suggestedFilename()).toBe('collatz-6-base3.png')
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  expect(png.readUInt32BE(16) * 3).toBe(png.readUInt32BE(20))
  expect(await readGrid(page, png.toString('base64'))).toEqual(rows)
})

test('switching bases keeps the selected match and updates both inspectors', async ({ page }) => {
  await page.goto('/')
  await page.locator('#start').fill('27')
  await page.locator('#compare').click()
  await page.locator('#shift-even').fill('-1')
  await page.locator('#align-match').click()
  for (const base of [3, 2]) {
    await page.getByRole('radio', { name: 'Base ' + base }).check()
    await expect(page.locator('#offset')).toHaveValue('5')
    await expect(page.locator('#offset-x')).toHaveValue('-3')
    for (const suffix of ['', '-b']) {
      await expect(page.locator('#decimal' + suffix)).toHaveText('31')
      await expect(page.locator('#binary' + suffix)).toHaveText((31).toString(base))
      await expect(page.locator('#bits' + suffix)).toHaveText(String((9232).toString(base).length))
    }
  }
})

test.describe('phone', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 } })

  test('the base switch works across rotation and leaves unfinished edits alone', async ({ page }) => {
    await page.goto('/')
    const binary = page.getByRole('radio', { name: 'Base 2' })
    await expect(binary).toBeChecked()
    await page.getByRole('radio', { name: 'Base 3' }).tap()
    await page.locator('#start').fill('5')
    await page.locator('#run').tap()
    await page.locator('#plot').tap({ position: { x: 140, y: 55 } })
    await expect(page.locator('#digits-label')).toHaveText('Ternary')
    await expect(page.locator('#binary')).toHaveText('12')
    await page.setViewportSize({ width: 568, height: 320 })
    await page.locator('#start').fill('42')
    await binary.tap()
    await expect(page.locator('#digits-label')).toHaveText('Binary')
    await expect(page.locator('#binary')).toHaveText('101')
    await expect(page.locator('#start')).toHaveValue('42')
  })
})
