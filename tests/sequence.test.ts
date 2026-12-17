import assert from 'node:assert/strict'
import test from 'node:test'
import { firstCommonRow, nextValue, parseStart, Sequence } from '../src/sequence.ts'

test('accepts a positive decimal integer without rounding', () => {
  assert.equal(parseStart('  0009007199254740993\n'), 9007199254740993n)
  assert.equal(parseStart('9,007,199,254,740,993'), 9007199254740993n)
  assert.equal(parseStart('1' + '0'.repeat(1000)), 10n ** 1000n)
  for (const text of ['', ' ', ',', '0,000', '0', '000', '-5', '+5', '2.0', '1e3', '1 2', '0x9', '0b10']) {
    assert.throws(() => parseStart(text), /positive whole number|greater than zero/)
  }
  assert.throws(() => new Sequence(-1n), RangeError)
})

test('invalid row limits cannot start an unbounded computation', () => {
  const path = new Sequence(7n)
  for (const invalid of [-1, 1.5, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => path.append(invalid), RangeError)
  }
  assert.deepEqual(path.rows, [])
})

test('each append continues the path one ordinary step per row', () => {
  const path = new Sequence(6n)
  assert.equal(path.acceleration, 'off')
  path.append(0)
  assert.deepEqual(path.rows, [])
  path.append(1)
  assert.deepEqual(path.rows, [6n])
  assert.equal(path.maxBits, 3)
  path.append(2)
  assert.deepEqual(path.rows, [6n, 3n, 10n])
  assert.equal(path.peak, 10n)
  assert.equal(path.maxBits, 4)
  assert.equal(path.done, false)
  path.append(6)
  path.append(100)
  assert.deepEqual(path.rows, [6n, 3n, 10n, 5n, 16n, 8n, 4n, 2n, 1n])
  assert.equal(path.peak, 16n)
  assert.equal(path.maxBits, 5)
  assert.equal(path.done, true)
})

test('halving once skips the intermediate even value across batches', () => {
  const path = new Sequence(6n, 'once')
  path.append(3)
  assert.deepEqual(path.rows, [6n, 3n, 5n])
  assert.equal(path.peak, 6n)
  path.append(10)
  assert.deepEqual(path.rows, [6n, 3n, 5n, 8n, 4n, 2n, 1n])
  assert.equal(path.peak, 8n)
  assert.equal(path.maxBits, 4)
  assert.equal(path.done, true)
})

test('halving until odd still takes one step per initial even input', () => {
  const path = new Sequence(12n, 'odd')
  path.append(4)
  assert.deepEqual(path.rows, [12n, 6n, 3n, 5n])
  assert.equal(path.done, false)
  path.append(1)
  assert.deepEqual(path.rows, [12n, 6n, 3n, 5n, 1n])
  assert.equal(path.peak, 12n)
  assert.equal(path.maxBits, 4)
  assert.equal(path.done, true)
})

test('a starting value of 1 yields just one row', () => {
  const path = new Sequence(1n)
  path.append(10)
  assert.deepEqual(path.rows, [1n])
  assert.equal(path.done, true)
  assert.equal(path.maxBits, 1)
})

test('the path from 27 has 111 steps and reaches 9232', () => {
  const path = new Sequence(27n)
  path.append(111)
  assert.equal(path.done, false)
  assert.equal(path.rows.at(-1), 2n)
  path.append(10)
  assert.equal(path.rows.length, 112)
  assert.equal(path.done, true)
  assert.equal(path.peak, 9232n)
  assert.equal(path.maxBits, 14)
})

test('27 and 31 meet at the first displayed 31 in each acceleration mode', () => {
  for (const [mode, step] of [['off', 5], ['once', 3], ['odd', 2]] as const) {
    const a = new Sequence(27n, mode)
    const b = new Sequence(31n, mode)
    a.append(200)
    b.append(200)
    assert.deepEqual(firstCommonRow(a.rows, b.rows), { a: step, b: 0 })
    assert.deepEqual(firstCommonRow(b.rows, a.rows), { a: 0, b: step })
    assert.deepEqual(firstCommonRow(a.rows, a.rows), { a: 0, b: 0 })
  }
})

test('partial sequences only match after both have computed the shared row', () => {
  const a = new Sequence(6n)
  const b = new Sequence(20n)
  b.append(3)
  assert.equal(firstCommonRow(a.rows, b.rows), null)
  a.append(2)
  assert.equal(firstCommonRow(a.rows, b.rows), null)
  a.append(1)
  assert.deepEqual(firstCommonRow(a.rows, b.rows), { a: 2, b: 1 })
  a.append(20)
  b.append(20)
  assert.deepEqual(firstCommonRow(a.rows, b.rows), { a: 2, b: 1 })
})

test('matching distinguishes adjacent wide values and includes the final 1', () => {
  const wide = 1n << 4096n
  assert.equal(firstCommonRow([wide], [wide + 1n]), null)
  assert.deepEqual(firstCommonRow([2n * wide, wide], [wide]), { a: 1, b: 0 })
  assert.deepEqual(firstCommonRow([1n], [2n, 1n]), { a: 0, b: 1 })
})

test('very wide values preserve parity and all bits', () => {
  const power = 1n << 4096n
  assert.equal(nextValue(power + 1n), 3n * power + 4n)
  const odd = (power - 1n) / 3n
  assert.equal(nextValue(odd, 'once'), power >> 1n)
  assert.equal(nextValue(odd, 'odd'), 1n)
  const path = new Sequence(power)
  path.append(5000)
  assert.equal(path.rows.length, 4097)
  assert.equal(path.maxBits, 4097)
  assert.equal(path.rows[4000], 1n << 96n)
  assert.equal(path.rows.at(-1), 1n)
})

test('custom paths detect repeats across batches, including zero', () => {
  const rule = { d: 4n, a: 3n, b: 1n, c: 2n, invert: false }
  const path = new Sequence(4n, rule)
  path.append(5)
  assert.equal(path.done, false)
  path.append(10)
  assert.deepEqual(path.rows, [4n, 13n, 6n, 3n, 1n, 0n, 1n])
  assert.equal(path.stop, 'Cycle of 2')
  assert.throws(() => new Sequence(4n, { ...rule, d: 0n }), RangeError)
  const inverted = new Sequence(8n, { ...rule, invert: true, a: -1n })
  inverted.append(10)
  assert.deepEqual(inverted.rows, [8n, 4n, 2n])
  assert.equal(inverted.stop, 'Next value negative')
})
