export function parseStart(text: string): bigint {
  const digits = text.trim()
  if (!/^[0-9]+$/.test(digits)) {
    throw new Error('Enter a positive whole number using digits 0–9.')
  }
  const value = BigInt(digits)
  if (value === 0n) throw new RangeError('The starting number must be greater than zero.')
  return value
}

export function nextValue(value: bigint): bigint {
  return (value & 1n) === 0n ? value >> 1n : 3n * value + 1n
}

export class Sequence {
  readonly rows: bigint[] = []
  peak: bigint
  maxBits: number
  done = false

  constructor(start: bigint) {
    if (start < 1n) throw new RangeError('The starting number must be greater than zero.')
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
      const value = previous === undefined ? oldPeak : nextValue(previous)
      this.rows.push(value)
      if (value > this.peak) this.peak = value
      if (value === 1n) {
        this.done = true
        break
      }
      previous = value
    }
    // Only the largest value determines the width of the binary grid.
    if (this.peak !== oldPeak) this.maxBits = this.peak.toString(2).length
  }
}
