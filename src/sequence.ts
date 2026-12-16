export function parseStart(text: string): bigint {
  const digits = text.trim()
  if (!/^[0-9]+$/.test(digits)) {
    throw new Error('Enter a positive whole number using digits 0–9.')
  }
  const value = BigInt(digits)
  if (value === 0n) throw new RangeError('The starting number must be greater than zero.')
  return value
}

export type Acceleration = 'off' | 'once' | 'odd'

function nextStep(value: bigint, acceleration: Acceleration) {
  if ((value & 1n) === 0n) return { value: value >> 1n, halvings: 1 }
  const next = 3n * value + 1n
  if (acceleration === 'off') return { value: next, halvings: 0 }
  if (acceleration === 'once') return { value: next >> 1n, halvings: 1 }
  // The lowest set bit is 2^k, where k is the number of halvings.
  const divisor = next & -next
  return { value: next / divisor, halvings: divisor.toString(2).length - 1 }
}

export function nextValue(value: bigint, acceleration: Acceleration = 'off'): bigint {
  return nextStep(value, acceleration).value
}

/** Earliest row of a also displayed in b, even if either path is paused. */
export function firstCommonRow(a: readonly bigint[], b: readonly bigint[]) {
  // Wide powers of two collide as BigInt map keys in V8. Hex keeps every bit
  // and lets us index a long run of halvings without quadratic lookups.
  const positions = new Map<string, number>()
  for (let j = b.length - 1; j >= 0; j--) positions.set(b[j].toString(16), j)
  for (let i = 0; i < a.length; i++) {
    const j = positions.get(a[i].toString(16))
    if (j !== undefined) return { a: i, b: j }
  }
  return null
}

export class Sequence {
  readonly rows: bigint[] = []
  /** Divisions by two taken to reach each row, including those folded into an odd step. */
  readonly halvings: number[] = []
  readonly acceleration: Acceleration
  peak: bigint
  maxBits: number
  done = false

  constructor(start: bigint, acceleration: Acceleration = 'off') {
    if (start < 1n) throw new RangeError('The starting number must be greater than zero.')
    this.acceleration = acceleration
    this.peak = start
    this.maxBits = start.toString(2).length
  }

  /** The starting number and the final 1 each count as one row. */
  append(limit: number): void {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('Row count must be a nonnegative safe integer.')
    }
    if (this.done || limit === 0) return

    const oldPeak = this.peak
    let previous = this.rows.at(-1)
    for (let i = 0; i < limit; i++) {
      const { value, halvings } = previous === undefined
        ? { value: oldPeak, halvings: 0 }
        : nextStep(previous, this.acceleration)
      this.rows.push(value)
      this.halvings.push(halvings)
      if (value > this.peak) this.peak = value
      if (value === 1n) {
        this.done = true
        break
      }
      previous = value
    }
    // Only displayed values count toward peak and maximum bit width.
    if (this.peak !== oldPeak) this.maxBits = this.peak.toString(2).length
  }
}
