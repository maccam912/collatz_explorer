import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.locator('#start').fill('27')
  await page.locator('#run').click()
  await page.locator('#compare').click()
})

// With grid gaps off, the fitted path's height gives the actual row pitch at any zoom.
async function extent(page: Page, selector: string) {
  return page.locator(selector).evaluate(async (canvas: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame)
    const { width, height } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    function bit(pixel: number) {
      const i = pixel * 4
      const level = data[i]
      return (level === 0 || level === 255) && data[i + 1] === level && data[i + 2] === level && data[i + 3] === 255
    }
    let first = 0, end = width * height
    while (first < end && !bit(first)) first++
    while (end > first && !bit(end - 1)) end--
    if (first === end) throw new Error('No binary cells drawn')
    let right = first
    while (bit(right)) right++
    const rect = canvas.getBoundingClientRect()
    return {
      x: rect.x + (first % width + (right - first) / 2) * rect.width / width,
      top: rect.y + Math.floor(first / width) * rect.height / height,
      bottom: rect.y + Math.ceil(end / width) * rect.height / height,
    }
  })
}

test('27 reaches 31 at step 5 and the aligned paths share the remaining rows', async ({ page }) => {
  await expect(page.locator('#compare')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#start-b')).toHaveValue('31')
  await expect(page.locator('#steps')).toHaveText('111')
  await expect(page.locator('#steps-b')).toHaveText('106')
  await expect(page.locator('#offset')).toHaveValue('0')
  await page.locator('#align-match').click()
  await expect(page.locator('#offset')).toHaveValue('5')

  await page.locator('#grid').uncheck()
  await page.locator('#fit').click()
  const a = await extent(page, '#plot')
  const b = await extent(page, '#plot-b')
  const dy = (a.bottom - a.top) / 112
  expect(Math.abs(b.top - a.top - 5 * dy)).toBeLessThanOrEqual(1)
  expect(Math.abs(b.bottom - a.bottom)).toBeLessThanOrEqual(1)
  await page.mouse.click(b.x, b.top + dy / 2)
  await expect(page.locator('#decimal')).toHaveText('31')
  await expect(page.locator('#decimal-b')).toHaveText('31')
  await page.locator('#next').click()
  await expect(page.locator('#decimal')).toHaveText('94')
  await expect(page.locator('#decimal-b')).toHaveText('94')
})

test('invalid B keeps both paths intact, and reversing the inputs reverses the offset', async ({ page }) => {
  await page.locator('#start').fill('31')
  const second = page.locator('#start-b')
  await second.fill('0')
  await page.locator('#run').click()
  await expect(second).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#error')).toBeVisible()
  await expect(page.locator('#steps')).toHaveText('111')
  await expect(page.locator('#steps-b')).toHaveText('106')

  await second.fill('27')
  await second.press('Enter')
  await expect(page.locator('#error')).toBeHidden()
  await page.locator('#align-match').click()
  await expect(page.locator('#offset')).toHaveValue('-5')
  await page.locator('#reset-offset').click()
  await page.getByRole('radio', { name: 'Until odd' }).check()
  await expect(page.locator('#steps')).toHaveText('39')
  await expect(page.locator('#steps-b')).toHaveText('41')
  await page.locator('#align-match').click()
  await expect(page.locator('#offset')).toHaveValue('-2')
  await page.locator('#peak-b').click()
  await expect(page.locator('#decimal')).toHaveText('3077')
  await expect(page.locator('#decimal-b')).toHaveText('3077')

  await page.locator('#compare').click()
  await expect(page.locator('#compare')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#plot-b')).toBeHidden()
  await expect(page.locator('#start-b')).toBeHidden()
  await expect(page.locator('#steps')).toHaveText('39')
})

test('dragging B snaps to rows and panning A preserves the alignment', async ({ page }) => {
  await page.locator('#grid').uncheck()
  await page.locator('#fit').click()
  const a = await extent(page, '#plot')
  const b = await extent(page, '#plot-b')
  const dy = (a.bottom - a.top) / 112
  await page.mouse.move(b.x, b.top + dy / 2)
  await page.mouse.down()
  await page.mouse.move(b.x, b.top + 5.5 * dy, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('#offset')).toHaveValue('5')
  const moved = await extent(page, '#plot-b')
  expect(Math.abs(moved.top - b.top - 5 * dy)).toBeLessThanOrEqual(1)
  for (let i = 0; i < 4; i++) await page.locator('#plus').click()
  const plot = (await page.locator('#plot').boundingBox())!
  const position = page.locator('#position')
  const before = await position.innerText()
  await page.mouse.move(plot.x + plot.width / 2, plot.y + plot.height * .7)
  await page.mouse.down()
  await page.mouse.move(plot.x + plot.width / 2, plot.y + plot.height * .4, { steps: 5 })
  await page.mouse.up()
  await expect(position).not.toHaveText(before)
  await expect(page.locator('#offset')).toHaveValue('5')
  await page.locator('#plot').click()
  await expect(page.locator('#decimal')).toHaveText(/^\d+$/)
  await expect(page.locator('#decimal-b')).toHaveText(await page.locator('#decimal').innerText())
})

test.describe('phone comparison', () => {
  test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 3, viewport: { width: 390, height: 844 } })

  test('both paths fit side by side and touch controls can fine-tune the match', async ({ page }) => {
    const a = (await page.locator('#plot').boundingBox())!
    const b = (await page.locator('#plot-b').boundingBox())!
    expect(a.x + a.width).toBeLessThanOrEqual(b.x)
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await page.locator('#align-match').tap()
    await page.locator('#controls').tap()
    const offset = page.locator('#offset')
    await expect(offset).toHaveValue('5')
    await page.locator('#offset-up').tap()
    await expect(offset).toHaveValue('4')
    await page.locator('#offset-down').tap()
    await expect(offset).toHaveValue('5')
    await page.locator('#reset-offset').tap()
    await expect(offset).toHaveValue('0')
  })
})

test('both inputs accept exact integers beyond the safe range, including unsaved edits', async ({ page }) => {
  const n = 9007199254740993n
  await page.locator('#start').fill(String(2n * n))
  await page.locator('#start-b').fill(String(n))
  await page.locator('#run').click()
  await page.locator('#align-match').click()
  await expect(page.locator('#offset')).toHaveValue('1')
  await expect(page.locator('#decimal')).toHaveText(String(n))
  await expect(page.locator('#decimal-b')).toHaveText(String(n))
  await page.locator('#start').fill('11')
  await page.locator('#start-b').fill('19')
  await page.getByRole('radio', { name: 'Halve once' }).check()
  await expect(page.locator('#name-a')).toHaveText(String(2n * n))
  await expect(page.locator('#name-b')).toHaveText(String(n))
  await expect(page.locator('#start-b')).toHaveValue('19')
  await page.locator('#start').press('Enter')
  await page.locator('#plot').press('ArrowDown')
  await expect(page.locator('#decimal')).toHaveText('11')
  await expect(page.locator('#decimal-b')).toHaveText('19')
})

test('match follows shifts and skipped halvings, and both paths are exported together', async ({ page }) => {
  await page.locator('#align-match').click()
  await page.locator('#shift-even').fill('-1')
  await expect(page.locator('#offset-x')).toHaveValue('-3')
  await page.getByRole('radio', { name: 'Until odd' }).check()
  await expect(page.locator('#offset')).toHaveValue('2')
  await expect(page.locator('#offset-x')).toHaveValue('0')
  await page.locator('#include-skipped').check()
  await expect(page.locator('#offset-x')).toHaveValue('-3')
  await page.locator('#clear-shifts').click()
  await page.getByRole('radio', { name: 'Off' }).check()
  await page.locator('#fit').click()
  const event = page.waitForEvent('download')
  await page.locator('#export').click()
  const download = await event
  expect(download.suggestedFilename()).toBe('collatz-27-vs-31.png')
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  // Both aligned paths span 14 bits and share 112 rows. The middle gutter is 8px.
  expect((png.readUInt32BE(16) - 8) / 28).toBe(png.readUInt32BE(20) / 112)
})

test('one completed path can wait for the other to reach their first shared value', async ({ page }) => {
  await page.locator('#start').fill('1')
  await page.locator('#start-b').fill(String(1n << 10000n))
  await page.locator('#run').click()
  await expect(page.locator('#align-match')).toBeDisabled()
  await expect(page.locator('#state')).toHaveText('Paused')
  await page.locator('#more').click()
  await expect(page.locator('#steps')).toHaveText('0')
  await expect(page.locator('#steps-b')).toHaveText('10,000')
  await page.locator('#align-match').click()
  await expect(page.locator('#offset')).toHaveValue('-10000')
  await expect(page.locator('#decimal')).toHaveText('1')
  await expect(page.locator('#decimal-b')).toHaveText('1')
})

test('a peak jump shows the chosen path when the paired row is far offscreen', async ({ page }) => {
  await page.locator('#shift-odd').fill('-900')
  await page.locator('#reset').click()
  for (const suffix of ['-b', '']) {
    await page.locator('#peak' + suffix).click()
    await expect(page.locator('#decimal' + suffix)).toHaveText('9232')
    // Only the selection outline has saturated color on the canvas.
    await expect.poll(() => page.locator('#plot' + suffix).evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 1] - data[i] > 20) return true
      }
      return false
    })).toBe(true)
  }
})

test.describe('multi-touch comparison', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })

  test('a pinch spanning both panes zooms without disturbing the match', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Multi-touch input requires a Chromium CDP session')
    await page.locator('#align-match').tap()
    const cdp = await page.context().newCDPSession(page)
    const points = (spread: number) => [
      { id: 1, x: 127 - spread, y: 400 - spread },
      { id: 2, x: 253 + spread, y: 500 + spread },
    ]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(0) })
    for (let i = 10; i <= 60; i += 10) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(i) })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('#offset')).toHaveValue('5')
    await expect(page.locator('#offset-x')).toHaveValue('0')
    await expect.poll(async () => parseFloat((await page.locator('#percent-x').textContent())!)).toBeGreaterThan(100)
  })
})
