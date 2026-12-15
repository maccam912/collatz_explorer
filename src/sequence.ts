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

export function nextValue(value: bigint, acceleration: Acceleration = 'off'): bigint {
  if ((value & 1n) === 0n) return value >> 1n
  const next = 3n * value + 1n
  if (acceleration === 'off') return next
  if (acceleration === 'once') return next >> 1n
  // The lowest set bit is the largest power of two dividing next.
  return next / (next & -next)
}

export class Sequence {
  readonly rows: bigint[] = []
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
      const value = previous === undefined ? oldPeak : nextValue(previous, this.acceleration)
      this.rows.push(value)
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
