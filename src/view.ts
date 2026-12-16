import type { Sequence } from './sequence.ts'

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Each row's exclusive right edge, measured in cells from the leftmost occupied column. */
export function layoutRows({ rows, halvings, maxBits }: Sequence, odd = 0, even = 0) {
  const ends: number[] = []
  if (!odd && !even) return { rows: rows.length, columns: maxBits, ends }

  // Accumulate relative to the ones place of step 0, then translate the whole path.
  let left = 0, right = 0, offset = 0, bits = 0
  for (let i = 0; i < rows.length; i++) {
    const fromOdd = i > 0 && (rows[i - 1] & 1n) !== 0n
    offset += (fromOdd ? odd : 0) + halvings[i] * even
    // Halving an even number always removes one bit, even for very wide inputs.
    bits = i === 0 || fromOdd ? rows[i].toString(2).length : bits - 1
    ends.push(offset)
    left = Math.min(left, offset - bits)
    right = Math.max(right, offset)
  }
  for (let i = 0; i < ends.length; i++) ends[i] -= left
  return { rows: rows.length, columns: right - left, ends }
}

/** Canvas coordinates are in CSS pixels. */
export class View {
  width = 1
  height = 1
  layout: ReturnType<typeof layoutRows> = { columns: 1, rows: 1, ends: [] }
  base = 1
  x = 0
  y = 0
  dx = 1
  dy = 1
  values = false
  linked = true
  mode: 'default' | 'fit' | 'custom' = 'default'

  get columns() { return this.layout.columns }
  get rows() { return this.layout.rows }
  rowEnd(row: number) { return this.layout.ends[row] ?? this.columns }
  edgeX(row: number) { return this.x + this.dx * this.rowEnd(row) }
  onesVisible(row: number) {
    const edge = this.edgeX(row)
    return edge > this.left - .5 && edge <= this.width - this.right + .5
  }

  get top() { return this.width < 600 ? 42 : 53 }
  // Leave room for step numbers, ticks and the floating buttons on narrow screens.
  get left() { return this.width < 600 ? 22 + 8 * String(this.rows - 1).length : 70 }
  get right() { return this.values ? Math.min(175, Math.ceil(this.width * .4)) : this.width < 600 ? 60 : 70 }
  get availableWidth() { return Math.max(10, this.width - this.left - this.right) }
  get availableHeight() { return Math.max(10, this.height - this.top - 26) }
  get minScale() { return Math.min(this.base / 16, this.availableWidth / this.columns, this.availableHeight / this.rows) }
  get maxScale() { return Math.max(64, this.base * 8) }

  resize(width: number, height: number) {
    if (this.mode === 'custom') this.x += (width - this.width) / 2
    this.width = width
    this.height = height
    if (this.mode === 'default') this.reset()
    else if (this.mode === 'fit') this.fit()
    else this.constrain()
  }

  reset() {
    this.mode = 'default'
    const span = Math.min(this.availableWidth, this.width * (this.width < 700 ? .85 : .7))
    this.base = clamp(Math.floor(span / this.columns), 1, 36)
    this.dx = this.dy = this.base
    this.center()
  }

  fit() {
    this.mode = 'fit'
    this.dx = Math.min(this.availableWidth / this.columns, this.maxScale)
    this.dy = Math.min(this.availableHeight / this.rows, this.maxScale)
    if (this.linked) this.dx = this.dy = Math.min(this.dx, this.dy)
    this.center()
  }

  private center() {
    const extra = this.availableWidth - this.columns * this.dx
    // For wide paths start with the low bits of the first row visible.
    const start = Math.min(0, this.availableWidth - this.rowEnd(0) * this.dx)
    this.x = Math.round(this.left + (extra < 0 ? start : extra / 2))
    this.y = this.top
  }

  private constrain() {
    const lastX = this.width - this.right - this.dx * this.columns
    this.x = clamp(this.x, Math.min(lastX, this.left), Math.max(lastX, this.left))
    this.y = clamp(this.y, Math.min(this.top, this.height - 26 - this.rows * this.dy), this.top)
  }

  pan(x: number, y: number) {
    this.mode = 'custom'
    this.x += x
    this.y += y
    this.constrain()
  }

  zoom(dx: number, dy: number, x = this.left + this.availableWidth / 2, y = this.height / 2) {
    this.mode = 'custom'
    dx = clamp(dx, this.minScale, this.maxScale)
    dy = clamp(dy, this.minScale, this.maxScale)
    this.x = x - (x - this.x) * dx / this.dx
    this.y = y - (y - this.y) * dy / this.dy
    this.dx = dx
    this.dy = dy
    this.constrain()
  }

  rowAt(y: number) { return Math.floor((y - this.y) / this.dy) }
  get first() { return Math.max(0, this.rowAt(0)) }
  get last() { return Math.min(this.rows - 1, Math.ceil((this.height - this.y) / this.dy) - 1) }

  reveal(row: number, bits: number) {
    const edge = this.edgeX(row)
    const span = bits * this.dx
    const right = this.width - this.right
    if (span <= this.availableWidth) {
      const shift = clamp(edge, this.left + span, right) - edge
      if (Math.abs(shift) > .5) this.pan(shift, 0)
    } else if (edge <= this.left || edge - span >= right) {
      this.pan(right - edge, 0)
    }
    const y = this.y + row * this.dy
    if (y < 0) this.pan(0, this.top - y)
    else if (y + this.dy > this.height) this.pan(0, this.height - y - this.dy - 20)
  }
}
