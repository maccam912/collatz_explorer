import assert from 'node:assert/strict'
import test from 'node:test'
import { alignmentOffsets, rewriteChangeRange } from '../src/rewrite-view.ts'

test('row offsets preserve prefix matches when a rewrite shortens the string', () => {
  const rows = [{ string: 'caaad' }, { string: 'caad' }, { string: 'cad' }, { string: 'cd' }]
  const offsets = alignmentOffsets(rows)
  assert.deepEqual(offsets.slice(1).map((offset, i) => offset - offsets[i]), [0, 0, 0])
})

test('row offsets choose the alignment with the most matching digits', () => {
  const offsets = alignmentOffsets([{ string: 'caad' }, { string: 'aad' }])
  assert.equal(offsets[1] - offsets[0], -1)
})

test('empty input has no alignment', () => {
  assert.deepEqual(alignmentOffsets([]), [])
})

test('change ranges distinguish insertions, deletions, and no-op rewrites', () => {
  assert.deepEqual(rewriteChangeRange('cbad', 'cbd'), { start: 2, beforeEnd: 3, end: 2 })
  assert.deepEqual(rewriteChangeRange('cad', 'caad'), { start: 2, beforeEnd: 2, end: 3 })
  assert.equal(rewriteChangeRange('cad', 'cad'), undefined)
})
