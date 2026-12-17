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

async function expectGrid(page: Page, expected: string[]) {
  // Locate the drawn rectangle to sample cell centers independently of zoom or padding.
  const readCells = () => page.locator('#plot').evaluate((canvas: HTMLCanvasElement, { columns, rows }) => {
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
    const dx = (right - left + 1) / columns
    const dy = (bottom - top + 1) / rows
    return Array.from({ length: rows }, (_, row) =>
      Array.from({ length: columns }, (_, col) =>
        color(Math.floor(left + (col + 0.5) * dx), Math.floor(top + (row + 0.5) * dy))
      ).join('')
    )
  }, { columns: expected[0].length, rows: expected.length })
  await expect.poll(readCells).toEqual(expected)
}

test('6 draws nine right-aligned binary rows with empty gray leading cells', async ({ page }) => {
  await run(page, '6')
  await expect(page.locator('#steps')).toHaveText('8')
  await expect(page.locator('#peak')).toHaveText('16')
  await page.locator('#fit').click()
  await expectGrid(page, [
    '..110', '...11', '.1010', '..101', '10000', '.1000', '..100', '...10', '....1',
  ])
})

test('odd and even shifts accumulate from the previous row and widen the export', async ({ page }) => {
  await run(page, '6')
  await page.locator('#shift-odd').fill('-2')
  await page.locator('#shift-even').fill('1')
  await page.locator('#fit').click()
  await expect(page.locator('#bits')).toHaveText('5')
  await expectGrid(page, [
    '....110..', '......11.', '..1010...', '....101..', '10000....',
    '..1000...', '....100..', '......10.', '........1',
  ])
  // The shifted path spans nine columns and nine rows of square cells.
  const png = await exportPng(page, '6')
  expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20))
})

test('shifting for skipped halvings is opt-in and reversible across acceleration modes', async ({ page }) => {
  await run(page, '13')
  const includeSkipped = page.locator('#include-skipped')
  await expect(includeSkipped).not.toBeChecked()
  await page.locator('#shift-even').fill('-1')
  await page.getByRole('radio', { name: 'Halve once' }).check()
  await expectGrid(page, [
    '..1101', '.10100', '.1010.', '.101..',
    '1000..', '100...', '10....', '1.....',
  ])
  await includeSkipped.check()
  await expectGrid(page, [
    '....1101', '..10100.', '..1010..', '..101...',
    '1000....', '100.....', '10......', '1.......',
  ])

  // 40 → 20 → 10 → 5 removes three bits, and 16 → 8 → 4 → 2 → 1 removes four.
  await page.getByRole('radio', { name: 'Until odd' }).check()
  await expectGrid(page, ['....1101', '..101...', '1.......'])
  await includeSkipped.uncheck()
  await expectGrid(page, ['1101', '.101', '...1'])
})

test('changing acceleration recomputes the displayed rows, stats and inspector', async ({ page }) => {
  const off = page.getByRole('radio', { name: 'Off' })
  await expect(off).toBeChecked()
  await run(page, '6')
  await page.locator('#start').fill('42')
  await page.getByRole('radio', { name: 'Halve once' }).check()
  await expect(page.locator('#start')).toHaveValue('42')
  await expect(page.locator('#steps')).toHaveText('6')
  await expect(page.locator('#peak')).toHaveText('8')
  await expect(page.locator('#bits')).toHaveText('4')
  await page.locator('#peak').click()
  await page.locator('#previous').click()
  await expect(page.locator('#decimal')).toHaveText('5')
  await expect(page.locator('#operation')).toContainText('(3n + 1) / 2')

  await page.getByRole('radio', { name: 'Until odd' }).check()
  await expect(page.locator('#steps')).toHaveText('3')
  await expect(page.locator('#peak')).toHaveText('6')
  await expect(page.locator('#bits')).toHaveText('3')
  await expectGrid(page, ['110', '.11', '101', '..1'])
  await off.check()
  await expect(page.locator('#steps')).toHaveText('8')
})

test('first and last can navigate a path wider than the viewport with all rows on screen', async ({ page }) => {
  await run(page, '6')
  await page.locator('#shift-even').fill('300')
  await expect(page.locator('#first')).toBeDisabled()
  await page.locator('#last').click()
  await expect(page.locator('#last')).toBeDisabled()
  await page.locator('#first').click()
  await expect(page.locator('#first')).toBeDisabled()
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

  test('touch controls combine odd shifts with every halving and clear both shifts', async ({ page }) => {
    await run(page, '6')
    await page.locator('#controls').tap()
    await page.getByRole('radio', { name: 'Until odd' }).tap()
    await page.locator('#include-skipped').tap()
    const left = page.getByRole('button', { name: 'Shift odd steps left' })
    await left.tap()
    await left.tap()
    await page.getByRole('button', { name: 'Shift even steps right' }).tap()
    await expect(page.locator('#shift-odd')).toHaveValue('-2')
    await expect(page.locator('#shift-even')).toHaveValue('1')
    await page.locator('#close-options').tap()
    await expectGrid(page, ['110..', '..11.', '101..', '....1'])
    await page.locator('#controls').tap()
    await page.locator('#clear-shifts').tap()
    await expect(page.locator('#shift-odd')).toHaveValue('0')
    await expect(page.locator('#shift-even')).toHaveValue('0')
    await page.locator('#close-options').tap()
    await expectGrid(page, ['110', '.11', '101', '..1'])
  })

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

async function exportPng(page: Page, start: string) {
  const event = page.waitForEvent('download')
  await page.locator('#export').click()
  const download = await event
  expect(download.suggestedFilename()).toBe(`collatz-${start}.png`)
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const png = Buffer.concat(chunks)
  expect(png.toString('ascii', 1, 4)).toBe('PNG')
  return png
}

test('export contains the full path beyond the visible viewport', async ({ page }) => {
  const png = await exportPng(page, '123456789')
  // Square cells, 29 bits across and 178 rows down.
  expect(png.readUInt32BE(16) / 29).toBe(png.readUInt32BE(20) / 178)
})

test('custom rules apply to both paths and can be reset', async ({ page }) => {
  await run(page, '4')
  await page.locator('#rules summary').click()
  await page.getByRole('button', { name: 'Apply rule' }).click()
  await expect(page.locator('#state')).toHaveText('Cycle of 2')
  await expect(page.locator('#steps')).toHaveText('6')
  await expectGrid(page, ['.100', '1101', '.110', '..11', '...1', '...0', '...1'])
  await page.locator('#peak').click()
  await expect(page.locator('#operation')).toHaveText('⌊n / 2⌋')
  await page.locator('#compare').click()
  await page.locator('#start-b').fill('8')
  await page.locator('#run').click()
  await page.locator('#rule-a').fill('5')
  await page.locator('#rule-b').fill('-1')
  await page.locator('#rule-c').fill('0')
  await page.getByRole('button', { name: 'Apply rule' }).click()
  await expect(page.locator('#peak')).toHaveText('13')
  await page.locator('#rule-c').fill('3')
  await page.getByRole('button', { name: 'Apply rule' }).click()
  await expect(page.locator('#peak')).toHaveText('19')
  await expect(page.locator('#peak-b')).toHaveText('39')
  await page.locator('#classic').click()
  await expect(page.locator('#state')).toHaveText('Both reached 1')
})
