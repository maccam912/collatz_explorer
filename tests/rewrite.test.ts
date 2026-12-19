import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_REWRITE_RULES, encodeRewrite, nextRewrite, parseRewriteRules, parseRewriteStart,
  rewriteTrace, rewriteValue,
} from '../src/rewrite.ts'

test('mixed radix values use the base of each digit and exact BigInt arithmetic', () => {
  assert.equal(rewriteValue('cd'), 1n)
  assert.equal(rewriteValue('cbad'), 6n)
  assert.equal(rewriteValue('caed'), 6n)
  assert.equal(rewriteValue('cbaad'), 12n)
  assert.equal(rewriteValue('cfed'), 12n)
  assert.equal(rewriteValue('c' + 'b'.repeat(1000) + 'd'), (1n << 1001n) - 1n)
})

test('base encodings preserve values and mixed mode chooses the shorter representation', () => {
  for (const base of [2, 3, 'mixed'] as const) {
    for (const value of [1n, 2n, 3n, 6n, 12n, 27n, 123456789n]) {
      assert.equal(rewriteValue(encodeRewrite(value, base)), value)
    }
  }
  assert.equal(encodeRewrite(6n, 2), 'cbad')
  assert.equal(encodeRewrite(6n, 3), 'caed')
  assert.equal(encodeRewrite(12n, 2), 'cbaad')
  assert.equal(encodeRewrite(12n, 3), 'cfed')
  assert.equal(encodeRewrite(12n, 'mixed'), 'cfed')
})

test('decimal and pasted marker strings are accepted as starts', () => {
  assert.equal(parseRewriteStart('6', 2), 'cbad')
  assert.equal(parseRewriteStart('6', 3), 'caed')
  assert.equal(parseRewriteStart('◁ba▷'), 'cbad')
  assert.throws(() => parseRewriteStart('0'), /greater than zero/)
  assert.throws(() => parseRewriteStart('c x d'), /rewrite string/)
})

test('rules parse, reject invalid symbols, and apply at the rightmost match', () => {
  const rules = parseRewriteRules(DEFAULT_REWRITE_RULES)
  assert.equal(rules.length, 11)
  assert.deepEqual(rules[0], { from: 'ad', to: 'd' })
  assert.deepEqual(nextRewrite('caaad', [{ from: 'aa', to: 'b' }]), {
    string: 'cabd', rule: { from: 'aa', to: 'b' }, index: 2,
  })
  assert.throws(() => parseRewriteRules('ad = d'), /left -> right/)
  assert.throws(() => parseRewriteRules('a x -> d'), /left -> right/)
  assert.throws(() => parseRewriteRules('# no rules'), /at least one/)
})

test('the default rules trace 6 through the accelerated Collatz path', () => {
  const trace = rewriteTrace('cbad', parseRewriteRules(DEFAULT_REWRITE_RULES))
  assert.deepEqual(trace.rows.map(row => row.value), [6n, 3n, 5n, 5n, 8n, 8n, 4n, 4n, 2n, 1n])
  assert.equal(trace.rows[1].ruleIndex, 0)
  assert.equal(trace.rows[1].matchIndex, 2)
  assert.equal(trace.stop, 'Reached 1')
})

test('grouping folds consecutive applications of the same rule', () => {
  const rules = parseRewriteRules('ad -> d')
  const separate = rewriteTrace('caaad', rules)
  assert.deepEqual(separate.rows.map(row => row.string), ['caaad', 'caad', 'cad', 'cd'])
  const grouped = rewriteTrace('caaad', rules, { group: true })
  assert.equal(grouped.rows.length, 2)
  assert.equal(grouped.rows[1].string, 'cd')
  assert.equal(grouped.rows[1].applications, 3)
  assert.equal(grouped.rows[1].firstString, 'caaad')
  assert.equal(grouped.rows[1].value, 1n)
})

test('cycles and step limits stop without unbounded computation', () => {
  const cycle = rewriteTrace('cad', parseRewriteRules('ad -> ad'), { maxSteps: 10 })
  assert.equal(cycle.stop, 'Cycle of 1')
  const growing = rewriteTrace('cad', parseRewriteRules('a -> aa'), { maxSteps: 3 })
  assert.equal(growing.rows.length, 4)
  assert.equal(growing.stop, 'Step limit of 3 reached')
  assert.throws(() => rewriteTrace('cad', parseRewriteRules('ad -> d'), { maxSteps: 0 }), RangeError)
})
