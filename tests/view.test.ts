import assert from 'node:assert/strict'
import test from 'node:test'
import { View, layoutRows } from '../src/view.ts'
import { Sequence } from '../src/sequence.ts'

function example(columns = 29, rows = 178) {
  const view = new View()
  view.layout = { columns, rows, ends: [] }
  view.resize(1000, 720)
  return view
}

test('accelerated shifts include each halving across a batch boundary', () => {
  const path = new Sequence(6n, 'odd')
  path.append(2)
  assert.deepEqual(layoutRows(path, -2, 1), { rows: 2, columns: 4, ends: [3, 4] })
  path.append(2)
  // 6 → 3 → 5 → 1 includes one, one and four halvings respectively.
  assert.deepEqual(layoutRows(path, -2, 1), { rows: 4, columns: 5, ends: [3, 4, 3, 5] })
  assert.equal(path.maxBits, 3)
})

test('13 → 40 → 20 → 10 → 5 shifts by three even steps in every mode', () => {
  for (const mode of ['off', 'once', 'odd'] as const) {
    const path = new Sequence(13n, mode)
    path.append(10)
    for (const even of [1, -2, 0]) {
      const { ends } = layoutRows(path, 2, even)
      assert.equal(ends[path.rows.indexOf(5n)] - ends[0], 2 + 3 * even)
    }
  }
})

test('until odd counts halvings beyond the range of floating point numbers', () => {
  const path = new Sequence(((1n << 4096n) - 1n) / 3n, 'odd')
  path.append(2)
  assert.deepEqual(layoutRows(path, 0, -1), { rows: 2, columns: 4097, ends: [4097, 1] })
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
      if (index > 0) view.reveal(row, 101 - row)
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
  assert.equal(view.rowAt(view.y - 1), -1)
  assert.equal(view.rowAt(view.y), 0)
  assert.equal(view.rowAt(view.y + view.dy), 1)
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

test('after panning to the high bits, the final 1 can still be revealed', () => {
  const view = example(4097, 4097)
  view.pan(10000, 0)
  view.reveal(4096, 1)
  assert.equal(view.last, 4096)
  assert.equal(view.x + view.columns * view.dx, view.width - view.right)
  view.reset()
  assert.equal(view.first, 0)
})
