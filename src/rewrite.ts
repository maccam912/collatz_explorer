import { parseStart } from './sequence.ts'

export const DEFAULT_REWRITE_RULES = `ad -> d
bd -> gd
ae -> ea
af -> eb
ag -> fa
be -> fb
bf -> ga
bg -> gb
ce -> cb
cf -> caa
cg -> cab`

export type RewriteBase = 2 | 3 | 'mixed'
export type RewriteRule = Readonly<{ from: string, to: string }>
export type RewriteRow = {
  string: string
  value: bigint
  rule?: RewriteRule
  /** Number of applications folded into this row when grouping is enabled. */
  applications: number
  /** String before the first application folded into this row. */
  firstString: string
  /** Position of the rule in the parsed rule list. */
  ruleIndex?: number
  /** Offset of the rightmost match in the string before this application. */
  matchIndex?: number
}
export type RewriteTrace = Readonly<{ rows: RewriteRow[], initial: string, stop: string }>

const symbols = 'abcefgcd'

function normalizeMarkers(text: string) {
  return text.replaceAll('◁', 'c').replaceAll('▷', 'd')
}

/** Interpret a string from left to right. c is the leading binary 1; d is the end marker. */
export function rewriteValue(text: string): bigint {
  let value = 0n
  for (const symbol of normalizeMarkers(text)) {
    switch (symbol) {
      case 'c': value = 1n; break
      case 'd': break
      case 'a': value *= 2n; break
      case 'b': value = 2n * value + 1n; break
      case 'e': value *= 3n; break
      case 'f': value = 3n * value + 1n; break
      case 'g': value = 3n * value + 2n; break
      default: throw new Error(`Unknown rewrite symbol “${symbol}”.`)
    }
  }
  return value
}

function binaryEncoding(value: bigint) {
  const bits = value.toString(2)
  return 'c' + bits.slice(1).replaceAll('0', 'a').replaceAll('1', 'b') + 'd'
}

/**
 * Use ternary digits whenever they leave a positive prefix. A leading ternary 2
 * needs the binary prefix for 2 because c itself is the leading binary 1.
 */
function ternaryEncoding(value: bigint) {
  const reverse: string[] = []
  let current = value
  while (current !== 1n) {
    const remainder = current % 3n
    const previous = (current - remainder) / 3n
    if (previous >= 1n) {
      reverse.push('efg'[Number(remainder)])
      current = previous
    } else {
      // The only positive value with a zero ternary predecessor here is 2.
      if ((current & 1n) === 0n) {
        reverse.push('a')
        current /= 2n
      } else {
        reverse.push('b')
        current = (current - 1n) / 2n
      }
    }
  }
  return 'c' + reverse.reverse().join('') + 'd'
}

/** Encode a positive integer without losing its value in any display mode. */
export function encodeRewrite(value: bigint, base: RewriteBase = 2): string {
  if (value < 1n) throw new RangeError('The starting number must be greater than zero.')
  if (base === 2) return binaryEncoding(value)
  const ternary = ternaryEncoding(value)
  if (base === 3) return ternary
  const binary = binaryEncoding(value)
  return ternary.length <= binary.length ? ternary : binary
}

/** Accept either a decimal integer or an ASCII rewrite string. */
export function parseRewriteStart(text: string, base: RewriteBase = 2): string {
  const compact = text.trim().replace(/\s+/g, '')
  if (/^[0-9][0-9,]*$/.test(compact)) return encodeRewrite(parseStart(compact), base)
  const normalized = normalizeMarkers(compact)
  if (!normalized || !/^[abcefgcd]+$/.test(normalized)) {
    throw new Error('Enter a positive decimal integer or a rewrite string using a, b, c, d, e, f and g.')
  }
  return normalized
}

/** Parse one `left -> right` rule per line; blank lines and # comments are ignored. */
export function parseRewriteRules(text: string): RewriteRule[] {
  const rules: RewriteRule[] = []
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const source = line.trim()
    if (!source || source.startsWith('#')) continue
    const match = /^(\S+)\s*->\s*(\S*)$/.exec(normalizeMarkers(source))
    if (!match) throw new Error(`Rule ${index + 1} must have the form “left -> right”.`)
    const [, from, to] = match
    if (!from || ![...from, ...to].every(symbol => symbols.includes(symbol))) {
      throw new Error(`Rule ${index + 1} uses symbols outside a, b, c, d, e, f and g.`)
    }
    rules.push({ from, to })
  }
  if (!rules.length) throw new Error('Enter at least one rewrite rule.')
  return rules
}

/** Apply the rightmost matching rule; rule order breaks ties at the same position. */
export function nextRewrite(text: string, rules: readonly RewriteRule[]) {
  let best: { index: number, rule: RewriteRule } | undefined
  for (const rule of rules) {
    const index = text.lastIndexOf(rule.from)
    if (index >= 0 && (!best || index > best.index)) best = { index, rule }
  }
  if (!best) return null
  return {
    string: text.slice(0, best.index) + best.rule.to + text.slice(best.index + best.rule.from.length),
    rule: best.rule,
    index: best.index,
  }
}

export type RewriteOptions = Readonly<{ group?: boolean, maxSteps?: number }>

/** Compute a bounded rewrite trace, optionally folding consecutive uses of one rule. */
export function rewriteTrace(initial: string, rules: readonly RewriteRule[], options: RewriteOptions = {}): RewriteTrace {
  const maxSteps = options.maxSteps ?? 2_000
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw new RangeError('Step limit must be a positive safe integer.')
  // Validate pasted strings before doing any rewriting.
  const initialValue = rewriteValue(initial)
  const rows: RewriteRow[] = [{ string: initial, value: initialValue, applications: 0, firstString: initial }]
  const seen = new Map<string, number>([[initial, 0]])
  const ruleIndexes = new Map(rules.map((rule, index) => [rule, index] as const))
  let current = initial
  let stop = ''

  for (let step = 1; step <= maxSteps; step++) {
    const next = nextRewrite(current, rules)
    if (!next) {
      stop = rewriteValue(current) === 1n ? 'Reached 1' : 'No rule applies'
      break
    }
    const previous = rows.at(-1)!
    const ruleIndex = ruleIndexes.get(next.rule)
    const grouped = options.group && previous.rule
      && previous.rule.from === next.rule.from && previous.rule.to === next.rule.to
    if (grouped) {
      previous.string = next.string
      previous.value = rewriteValue(next.string)
      previous.applications++
      previous.ruleIndex = ruleIndex
      previous.matchIndex = next.index
    } else {
      rows.push({
        string: next.string,
        value: rewriteValue(next.string),
        rule: next.rule,
        applications: 1,
        firstString: current,
        ruleIndex,
        matchIndex: next.index,
      })
    }
    const prior = seen.get(next.string)
    if (prior !== undefined) {
      stop = `Cycle of ${step - prior}`
      break
    }
    seen.set(next.string, step)
    current = next.string
  }
  if (!stop) stop = `Step limit of ${maxSteps} reached`
  return { rows, initial, stop }
}
