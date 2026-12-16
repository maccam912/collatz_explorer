import assert from 'node:assert/strict'
import test from 'node:test'
import { View, layoutRows } from '../src/view.ts'
import { Sequence } from '../src/sequence.ts'

function example(columns = 29, rows = 178) {
  const view = new View()
  view.layout = { columns, rows, ends: [], widths: [] }
  view.resize(1000, 720)
  return view
}

test('skipped halvings affect shifts only when enabled, including across a batch boundary', () => {
  const path = new Sequence(6n, 'odd')
  path.append(2)
  assert.deepEqual(layoutRows(path, -2, 1), { rows: 2, columns: 4, ends: [3, 4], widths: [3, 2] })
  path.append(2)
  // 6 → 3 → 5 → 1 includes one, one and four halvings respectively.
  assert.deepEqual(layoutRows(path, -2, 1), { rows: 4, columns: 5, ends: [4, 5, 3, 1], widths: [3, 2, 3, 1] })
  assert.deepEqual(layoutRows(path, -2, 1, true), { rows: 4, columns: 5, ends: [3, 4, 3, 5], widths: [3, 2, 3, 1] })
  assert.equal(path.maxBits, 3)
})

test('13 → 40 → 20 → 10 → 5 counts visible halvings by default and all three when enabled', () => {
  const visible = { off: 3, once: 2, odd: 0 }
  for (const mode of ['off', 'once', 'odd'] as const) {
    const path = new Sequence(13n, mode)
    path.append(10)
    const row = path.rows.indexOf(5n)
    for (const even of [1, -2, 0]) {
      const { ends } = layoutRows(path, 2, even)
      assert.equal(ends[row] - ends[0], 2 + visible[mode] * even)
      const all = layoutRows(path, 2, even, true).ends
      assert.equal(all[row] - all[0], 2 + 3 * even)
    }
  }
})

test('until odd counts halvings beyond the range of floating point numbers', () => {
  const path = new Sequence(((1n << 4096n) - 1n) / 3n, 'odd')
  path.append(2)
  assert.deepEqual(layoutRows(path, 0, -1, true), { rows: 2, columns: 4097, ends: [4097, 1], widths: [4095, 1] })
})

test('both ends of a wide shifted path are reachable', () => {
  const path = new Sequence(1n << 100n)
  path.append(101)
  const view = new View()
  for (const even of [-20, 20]) {
    view.layout = layoutRows(path, 0, even)
    view.resize(400, 450)
    view.reset()
    for (const [index, row] of [0, 100, 50, 0].entries()) {
      if (index > 0) view.reveal(row)
      const edge = view.x + view.rowEnd(row) * view.dx
      assert.ok(edge <= view.width - view.right && edge > view.left)
      assert.ok(row >= view.first && row <= view.last)
    }
  }
})

test('the default view starts with square cells and the first row visible', () => {
  const view = example()
  assert.equal(view.first, 0)
  assert.equal(view.dx, view.dy)
  assert.ok(view.y > 0)
  assert.equal(view.rowAt(view.x, view.y - 1), -1)
  assert.equal(view.rowAt(view.x, view.y), 0)
  assert.equal(view.rowAt(view.x, view.y + view.dy), 1)
})

test('linked fit preserves squares and unlinked fit uses the available space', () => {
  const view = example()
  view.fit()
  assert.equal(view.first, 0)
  assert.equal(view.last, 177)
  assert.equal(view.dx, view.dy)
  view.linked = false
  view.fit()
  assert.ok(view.dx > view.dy)
  assert.equal(view.columns * view.dx, view.availableWidth)
  assert.equal(view.rows * view.dy, view.availableHeight)
  view.resize(375, 600)
  assert.equal(view.last, 177)
})

test('zoom keeps an interior point fixed when there is room to pan', () => {
  const view = example()
  view.pan(0, -500)
  const x = (480 - view.x) / view.dx
  const y = (300 - view.y) / view.dy
  view.zoom(2 * view.dx, 3 * view.dy, 480, 300)
  assert.equal(view.x + x * view.dx, 480)
  assert.equal(view.y + y * view.dy, 300)
})

test('align fits the occupied diagonal to the long axis and keeps labels upright', () => {
  const path = new Sequence(27n)
  path.append(200)
  for (const shift of [-1, 1]) {
    const view = new View()
    view.layout = layoutRows(path, shift, shift)
    view.resize(1200, 400)
    view.align()
    assert.equal(view.angle, -45 * shift)
    const box = view.bounds()
    assert.ok(Math.abs(box.right - box.left - view.availableWidth) < 1e-6)
    assert.ok(box.bottom - box.top < view.availableHeight)

    view.resize(390, 720)
    view.align()
    assert.equal(view.angle, 45 * shift)
    const portrait = view.bounds()
    assert.ok(Math.abs(portrait.bottom - portrait.top - view.availableHeight) < 1e-6)
    for (let i = 0; i < view.rows; i++) {
      const cell = view.screen((view.rowEnd(i) - .5) * view.dx, (i + .5) * view.dy)
      assert.equal(view.rowAt(cell.x, cell.y), i)
      assert.ok(view.rowVisible(i))
    }
  }
})

test('manual rotation keeps custom zoom and unlinked zoom stays anchored under the pointer', () => {
  const view = example(300, 300)
  view.zoom(6, 6)
  view.pan(-420, -580)
  view.rotate(32.5)
  assert.equal(view.dx, 6)
  assert.equal(view.dy, 6)
  const point = view.local(480, 300)
  view.zoom(12, 18, 480, 300)
  const after = view.screen(point.u * 2, point.v * 3)
  assert.ok(Math.abs(after.x - 480) < 1e-6)
  assert.ok(Math.abs(after.y - 300) < 1e-6)
})

test('navigation reveals the actual tilted row even when it is longer than the screen', () => {
  const path = new Sequence(123456789n, 'odd')
  path.append(100)
  const view = new View()
  view.layout = layoutRows(path, -1, -1, true)
  view.resize(1000, 650)
  view.rotate(35)
  view.fit()
  view.zoom(view.dx * 10, view.dy * 10)
  for (const row of [0, 58, 25, 4, 51, 10, 11, 15, 1, 42, 0]) {
    view.reveal(row)
    assert.ok(view.rowVisible(row))
    assert.ok(row >= view.visibleRows.first && row <= view.visibleRows.last)
  }
})

test('after panning to the high bits, the final 1 can still be revealed', () => {
  const view = example(4097, 4097)
  view.pan(10000, 0)
  view.reveal(4096, true)
  assert.equal(view.last, 4096)
  assert.equal(view.x + view.columns * view.dx, view.width - view.right)
  view.reset()
  assert.equal(view.first, 0)
})
