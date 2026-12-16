import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.locator('#start').fill('6')
  await page.locator('#run').click()
})

test('turning a shifted diagonal horizontal fits the screen and keeps rows selectable', async ({ page }) => {
  await page.locator('#shift-odd').fill('1')
  await page.locator('#shift-even').fill('1')
  await page.locator('#rotation').fill('-45')
  await expect(page.locator('#angle')).toHaveValue('-45')
  await page.locator('#fit').click()

  const plot = page.locator('#plot')
  const bounds = await plot.evaluate(async (canvas: HTMLCanvasElement) => {
    await new Promise(requestAnimationFrame)
    const { width, height } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    let left = width, right = 0, top = height, bottom = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4] !== 255) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    const scale = canvas.clientWidth / width
    return { span: (right - left) / width, right: right * scale, top: top * scale, height: (bottom - top) * scale }
  })
  expect(bounds.span).toBeGreaterThan(.75)
  // The five-bit peak spans six half-diagonals vertically. The rightmost diamond is the final 1.
  const radius = bounds.height / 6
  await plot.click({ position: { x: bounds.right - radius, y: bounds.top + radius } })
  await expect(page.locator('#inspect-step')).toHaveText('Step 8')
  await expect(page.locator('#decimal')).toHaveText('1')
  await page.locator('#reset').click()
  await expect(page.locator('#rotation')).toHaveValue('0')
  await expect(page.locator('#percent-x')).toHaveText('100%')
})

test('typing a quarter turn swaps the exported width and height', async ({ page }) => {
  await page.locator('#angle').fill('90')
  await page.locator('#angle').press('Enter')
  await expect(page.locator('#rotation')).toHaveValue('90')
  const event = page.waitForEvent('download')
  await page.locator('#export').click()
  const download = await event
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  // Nine rows now run across the image and five bits run down it.
  expect(png.readUInt32BE(16) / 9).toBeCloseTo(png.readUInt32BE(20) / 5, 0)
})

test('Align path follows the longer screen dimension and allows fine adjustment', async ({ page }) => {
  await page.locator('#shift-odd').fill('-1')
  await page.locator('#shift-even').fill('-1')
  await page.getByRole('button', { name: 'Align path' }).click()
  await expect(page.locator('#angle')).toHaveValue('45')
  const fitted = await page.locator('#percent-x').innerText()
  await page.locator('#plus').click()
  await expect(page.locator('#percent-x')).not.toHaveText(fitted)
  const zoom = await page.locator('#percent-x').innerText()
  await page.locator('#angle').fill('38.5')
  await page.locator('#angle').press('Enter')
  await expect(page.locator('#rotation')).toHaveAttribute('aria-valuetext', '38.5°')
  await expect(page.locator('#percent-x')).toHaveText(zoom)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#controls').click()
  await page.locator('#align').click()
  await expect(page.locator('#angle')).toHaveValue('-45')
  await page.locator('#close-options').click()
  await expect(page.locator('#position')).toHaveText('Steps 0–8 of 8')
})
