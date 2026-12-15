import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

async function run(page: Page, start: string) {
  await page.locator('#start').fill(start)
  await page.locator('#run').click()
}

test('the initial sequence loads without a click', async ({ page }) => {
  await expect(page.locator('#start')).toHaveValue('123456789')
  await expect(page.locator('#steps')).toHaveText('177')
  await expect(page.locator('#bits')).toContainText('29')
  await expect(page.locator('#plot')).toBeVisible()
})

test('6 draws nine right-aligned binary rows with empty gray leading cells', async ({ page }) => {
  await run(page, '6')
  await expect(page.locator('#steps')).toHaveText('8')
  await expect(page.locator('#peak')).toHaveText('16')
  await page.locator('#fit').click()

  // Locate the drawn rectangle to sample cell centers independently of zoom or padding.
  const readCells = () => page.locator('#plot').evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    function color(x: number, y: number) {
      const i = (y * width + x) * 4
      const level = data[i]
      if (data[i + 1] !== level || data[i + 2] !== level || data[i + 3] !== 255) return '?'
      return level === 255 ? '1' : level === 0 ? '0' : level === 136 ? '.' : '?'
    }

    let left = width, right = -1, top = height, bottom = -1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = color(x, y)
        if (cell !== '1' && cell !== '0') continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    const dx = (right - left + 1) / 5
    const dy = (bottom - top + 1) / 9
    return Array.from({ length: 9 }, (_, row) =>
      Array.from({ length: 5 }, (_, col) =>
        color(Math.floor(left + (col + 0.5) * dx), Math.floor(top + (row + 0.5) * dy))
      ).join('')
    )
  })
  await expect.poll(readCells).toEqual([
    '..110', '...11', '.1010', '..101', '10000', '.1000', '..100', '...10', '....1',
  ])
})

test('the row inspector preserves odd inputs beyond the safe integer range', async ({ page }) => {
  const start = 9007199254740993n
  await run(page, start.toString())
  await expect(page.locator('#steps')).toHaveText('410')
  const plot = page.locator('#plot')
  await plot.focus()
  for (const [step, value] of [start, 3n * start + 1n].entries()) {
    await plot.press('ArrowDown')
    await expect(page.locator('#inspect-step')).toContainText(String(step))
    await expect(page.locator('#binary')).toHaveText(value.toString(2))
    const decimal = await page.locator('#decimal').innerText()
    expect(decimal.replace(/[,\s]/g, '')).toBe(value.toString())
  }
})

test('zero shows a validation error and the form recovers', async ({ page }) => {
  await run(page, '0')
  await expect(page.locator('#error')).toBeVisible()
  await run(page, '1')
  await expect(page.locator('#error')).toBeHidden()
  await expect(page.locator('#steps')).toHaveText('0')
})

test('linked sliders move together and can be adjusted independently', async ({ page }) => {
  const link = page.locator('#link')
  const x = page.locator('#zoom-x')
  const y = page.locator('#zoom-y')
  await expect(link).toHaveAttribute('aria-pressed', 'true')
  await x.press('ArrowRight')
  const linked = await x.inputValue()
  expect(Number(linked)).toBeGreaterThan(0)
  await expect(y).toHaveValue(linked)
  await link.click()
  await expect(link).toHaveAttribute('aria-pressed', 'false')
  await y.press('ArrowRight')
  expect(Number(await y.inputValue())).toBeGreaterThan(Number(linked))
  await expect(x).toHaveValue(linked)
})

test.describe('phone', () => {
  test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 3, viewport: { width: 390, height: 844 } })

  test('tapping controls changes settings and rotating dismisses the sheet', async ({ page }) => {
    await page.locator('#start').fill('27')
    await page.locator('#run').tap()
    const controls = page.locator('#controls')
    await controls.tap()
    await expect(page.locator('#steps')).toHaveText('111')
    const grid = page.locator('#grid')
    await expect(grid).toBeChecked()
    await grid.tap()
    await page.locator('#close-options').tap()
    await expect(controls).toHaveAttribute('aria-expanded', 'false')
    await controls.tap()
    await expect(grid).not.toBeChecked()

    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator('#shade')).toBeHidden()
    await expect(controls).toHaveAttribute('aria-expanded', 'false')
    await page.locator('#peak').tap()
    await expect(page.locator('#decimal')).toHaveText('9232')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator('#options')).toBeHidden()
    await expect(page.locator('#decimal')).toHaveText('9232')
  })

  test('a selected row stays visible after rotation, including in expanded view', async ({ page }) => {
    await page.locator('#plot').tap({ position: { x: 180, y: 60 } })
    await page.locator('#last').tap()
    await expect(page.locator('#inspect-step')).toHaveText('Step 177')
    const position = page.locator('#position')
    await expect(position).toHaveText(/–177 of 177$/)
    const portraitRange = await position.innerText()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(position).not.toHaveText(portraitRange)
    await expect(position).toHaveText(/–177 of 177$/)
    await page.locator('#previous').tap()
    await expect(page.locator('#decimal')).toHaveText('2')
    await page.locator('#expand').tap()
    await expect(page.locator('#expand')).toHaveAccessibleName('Exit expanded view')
    await expect(position).toHaveText(/–177 of 177$/)
  })

  test('short landscape screens leave room to inspect, zoom and expand', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 })
    await page.locator('#plot').tap({ position: { x: 150, y: 50 } })
    await expect(page.locator('#inspector')).toBeVisible()
    await page.setViewportSize({ width: 568, height: 260 })
    await page.locator('#plus').tap()
    await expect(page.locator('#percent-y')).toHaveText('125%')
    await page.locator('#minus').tap()
    await expect(page.locator('#percent-y')).toHaveText('100%')
    await page.locator('#expand').tap()
    await expect(page.locator('#expand')).toHaveAccessibleName('Exit expanded view')
    await page.locator('#expand').tap()
    await expect(page.locator('#start')).toBeVisible()
    await page.locator('#close-inspector').tap()
    await expect(page.locator('#inspector')).toBeHidden()
  })
})

test('clicking a cell selects its row and dragging pans without changing selection', async ({ page }) => {
  const plot = page.locator('#plot')
  const box = (await plot.boundingBox())!
  await plot.click({ position: { x: box.width / 2, y: 60 } })
  await expect(page.locator('#decimal')).toHaveText('123456789')
  await page.mouse.move(box.x + box.width / 2, box.y + 280)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + 80, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('#position')).not.toHaveText(/^Steps 0–/)
  await expect(page.locator('#decimal')).toHaveText('123456789')
  await page.locator('#last').click()
  await expect(page.locator('#decimal')).toHaveText('1')
  await page.locator('#first').click()
  await expect(page.locator('#decimal')).toHaveText('123456789')
  await plot.hover()
  await page.mouse.wheel(0, -300)
  await expect(page.locator('#percent-y')).not.toHaveText('100%')
  await page.locator('#reset').click()
  await expect(page.locator('#percent-y')).toHaveText('100%')
})

test('large paths resume without duplicates and give exact digits for the peak', async ({ page }) => {
  const n = 1n << 10000n
  await run(page, String(n))
  await expect(page.locator('#state')).toHaveText('Paused')
  await page.locator('#more').click()
  await expect(page.locator('#steps')).toHaveText('10,000')
  await expect(page.locator('#state')).toHaveText('Reached 1')
  await page.locator('#peak').click()
  await expect(page.locator('#decimal')).toHaveText(String(n))
  await page.locator('#last').click()
  await expect(page.locator('#inspect-step')).toHaveText('Step 10000')
  await expect(page.locator('#binary')).toHaveText('1')
})

test('export contains the full path beyond the visible viewport', async ({ page }) => {
  const event = page.waitForEvent('download')
  await page.locator('#export').click()
  const download = await event
  expect(download.suggestedFilename()).toBe('collatz-123456789.png')
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  // Square cells, 29 bits across and 178 rows down.
  expect(png.readUInt32BE(16) / 29).toBe(png.readUInt32BE(20) / 178)
})
