import assert from 'node:assert/strict'
import test from 'node:test'
import { View } from '../src/view.ts'

function example(columns = 29, rows = 178) {
  const view = new View()
  view.columns = columns
  view.rows = rows
  view.resize(1000, 720)
  return view
}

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
