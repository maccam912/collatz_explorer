import type { Sequence } from './sequence.ts'

export type Base = 2 | 3

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Each row's width and exclusive right edge in cells from the leftmost occupied column. */
export function layoutRows({ rows, halvings, rule }: Sequence, odd = 0, even = 0, includeSkipped = false, base: Base = 2) {
  const ends: number[] = []
  const widths: number[] = []

  // Accumulate relative to the ones place of step 0, then translate the whole path.
  let left = 0, right = 0, offset = 0, width = 0
  let place = 1n
  for (let i = 0; i < rows.length; i++) {
    const fromOdd = i > 0 && (rows[i - 1] & 1n) !== 0n
    if (fromOdd) offset += odd
    if (!rule && (!fromOdd || includeSkipped)) offset += halvings[i] * even
    if (rule) {
      if (i > 0 && !fromOdd) offset += even
      width = rows[i].toString(base).length
    } else if (base === 2) {
      width = i === 0 || fromOdd ? rows[i].toString(2).length : width - 1
    } else if (i === 0 || halvings[i] > 1) {
      // Track the leading power of 3 so wide offscreen rows need no digit string.
      // Only a step with multiple halvings can cross more than one power.
      width = rows[i].toString(3).length
      place = 3n ** BigInt(width - 1)
    } else if (rows[i] < place) {
      width--
      place /= 3n
    } else if (fromOdd && rows[i] >= 3n * place) {
      width++
      place *= 3n
    }
    widths.push(width)
    ends.push(offset)
    left = Math.min(left, offset - width)
    right = Math.max(right, offset)
  }
  for (let i = 0; i < ends.length; i++) ends[i] -= left
  return { rows: rows.length, columns: right - left, ends, widths }
}

type Layout = ReturnType<typeof layoutRows>
export type Track = { path: Sequence, base: Base, layout: Layout, row: number, col: number }

/** Offset B's step zero and ones place relative to A, keeping both in one coordinate system. */
export function placeTracks(a: Track, b: Track, rows: number, columns: number): Layout {
  const left = a.layout.ends[0] - b.layout.ends[0] + columns
  a.col = Math.max(0, -left)
  b.col = Math.max(0, left)
  a.row = Math.max(0, -rows)
  b.row = Math.max(0, rows)

  // The union of each pair of rows lets fit, rotation and navigation use the existing View.
  const height = Math.max(a.row + a.layout.rows, b.row + b.layout.rows)
  const width = Math.max(a.col + a.layout.columns, b.col + b.layout.columns)
  const ends = Array<number>(height).fill(0)
  const widths = Array<number>(height).fill(0)
  for (const track of [a, b]) {
    const { layout, row, col } = track
    for (let i = 0; i < layout.rows; i++) {
      const j = i + row
      const end = layout.ends[i] + col
      const start = end - layout.widths[i]
      const first = widths[j] ? Math.min(ends[j] - widths[j], start) : start
      ends[j] = Math.max(ends[j], end)
      widths[j] = ends[j] - first
    }
  }
  return { columns: width, rows: height, ends, widths }
}

/** Account for any parity shifts leading up to the two rows as well as their step numbers. */
export function matchOffset(a: Layout, b: Layout, match: { a: number, b: number }) {
  return {
    rows: match.a - match.b,
    columns: (a.ends[match.a] - a.ends[0]) - (b.ends[match.b] - b.ends[0]),
  }
}

// Project an axis-aligned rectangle onto the screen axes after rotation about (0, 0).
function rotatedBox(x: number, y: number, width: number, height: number, cos: number, sin: number) {
  const cx = (x + width / 2) * cos - (y + height / 2) * sin
  const cy = (x + width / 2) * sin + (y + height / 2) * cos
  const rx = (width * Math.abs(cos) + height * Math.abs(sin)) / 2
  const ry = (width * Math.abs(sin) + height * Math.abs(cos)) / 2
  return { left: cx - rx, right: cx + rx, top: cy - ry, bottom: cy + ry }
}

/** x and y are the screen position of the grid origin. Local distances are CSS pixels. */
export class View {
  width = 1
  height = 1
  layout: Layout = { columns: 1, rows: 1, ends: [], widths: [] }
  base = 1
  x = 0
  y = 0
  dx = 1
  dy = 1
  values = false
  linked = true
  mode: 'default' | 'fit' | 'custom' = 'default'
  private degrees = 0
  private cos = 1
  private sin = 0

  get angle() { return this.degrees }
  set angle(degrees: number) {
    this.degrees = degrees
    const radians = degrees * Math.PI / 180
    // Keep quarter turns exact, even when projecting very large grids.
    this.cos = Math.abs(degrees) === 90 ? 0 : Math.cos(radians)
    this.sin = Math.abs(degrees) === 180 ? 0 : Math.sin(radians)
  }

  get columns() { return this.layout.columns }
  get rows() { return this.layout.rows }
  rowEnd(row: number) { return this.layout.ends[row] ?? this.columns }
  rowWidth(row: number) { return this.layout.widths[row] ?? this.columns }

  get top() { return this.width < 600 ? 42 : 53 }
  // Leave room for step numbers, ticks and the floating buttons on narrow screens.
  get left() {
    const digits = String(this.rows - 1).length
    if (this.width < 300) return 13 + 7 * digits
    return this.width < 600 ? 22 + 8 * digits : 70
  }
  get right() {
    if (this.width < 300) return this.values ? Math.ceil(this.width * .28) : 16
    return this.values ? Math.min(175, Math.ceil(this.width * .4)) : this.width < 600 ? 60 : 70
  }
  get availableWidth() { return Math.max(10, this.width - this.left - this.right) }
  get availableHeight() { return Math.max(10, this.height - this.top - 26) }
  get minScale() { return Math.min(this.base / 16, this.availableWidth / this.columns, this.availableHeight / this.rows) }
  get maxScale() { return Math.max(64, this.base * 8) }

  screen(u: number, v: number) {
    return { x: this.x + u * this.cos - v * this.sin, y: this.y + u * this.sin + v * this.cos }
  }

  local(x: number, y: number) {
    return {
      u: (x - this.x) * this.cos + (y - this.y) * this.sin,
      v: (y - this.y) * this.cos - (x - this.x) * this.sin,
    }
  }

  // Inverse projection for drawing only the part of the grid that can be visible.
  get visible() { return rotatedBox(-this.x, -this.y, this.width, this.height, this.cos, -this.sin) }
  rowAt(x: number, y: number) { return Math.floor(this.local(x, y).v / this.dy) }
  get first() { return clamp(Math.floor(this.visible.top / this.dy), 0, this.rows - 1) }
  get last() { return clamp(Math.ceil(this.visible.bottom / this.dy) - 1, 0, this.rows - 1) }

  private rowBox(row: number, width: number, dx = this.dx, dy = this.dy, end = this.rowEnd(row)) {
    return rotatedBox((end - width) * dx, row * dy, width * dx, dy, this.cos, this.sin)
  }

  // A rotated viewport's projected corners can span rows whose digits are entirely off screen.
  rowVisible(row: number) {
    const visible = this.visible
    const end = this.rowEnd(row) * this.dx
    if (end <= visible.left || end - this.rowWidth(row) * this.dx >= visible.right
      || row * this.dy >= visible.bottom || (row + 1) * this.dy <= visible.top) return false
    const box = this.rowBox(row, this.rowWidth(row))
    return this.x + box.right > 0 && this.x + box.left < this.width
      && this.y + box.bottom > 0 && this.y + box.top < this.height
  }

  get visibleRows() {
    let { first, last } = this
    if (this.angle) {
      while (first <= last && !this.rowVisible(first)) first++
      while (last >= first && !this.rowVisible(last)) last--
    }
    return { first, last }
  }

  // Empty corners of a shifted path can dwarf the data after a diagonal is straightened.
  bounds(dx = this.dx, dy = this.dy) {
    if (!this.sin || !this.cos) return rotatedBox(0, 0, this.columns * dx, this.rows * dy, this.cos, this.sin)
    const box = this.rowBox(0, this.rowWidth(0), dx, dy)
    for (let i = 1; i < this.rows; i++) {
      const row = this.rowBox(i, this.rowWidth(i), dx, dy)
      box.left = Math.min(box.left, row.left)
      box.top = Math.min(box.top, row.top)
      box.right = Math.max(box.right, row.right)
      box.bottom = Math.max(box.bottom, row.bottom)
    }
    return box
  }

  resize(width: number, height: number) {
    if (this.mode === 'custom') {
      this.x += (width - this.width) / 2
      if (this.angle) this.y += (height - this.height) / 2
    }
    this.width = width
    this.height = height
    if (this.mode === 'default') this.reset()
    else if (this.mode === 'fit') this.fit()
    else this.constrain()
  }

  reset() {
    this.mode = 'default'
    this.angle = 0
    const span = Math.min(this.availableWidth, this.width * (this.width < 700 ? .85 : .7))
    this.base = clamp(Math.floor(span / this.columns), 1, 36)
    this.dx = this.dy = this.base
    const extra = this.availableWidth - this.columns * this.dx
    // For wide paths start with the low digits of the first row visible.
    const start = Math.min(0, this.availableWidth - this.rowEnd(0) * this.dx)
    this.x = Math.round(this.left + (extra < 0 ? start : extra / 2))
    this.y = this.top
  }

  fit() {
    this.mode = 'fit'
    if (!this.linked && (!this.cos || !this.sin)) {
      this.dx = Math.min((this.cos ? this.availableWidth : this.availableHeight) / this.columns, this.maxScale)
      this.dy = Math.min((this.cos ? this.availableHeight : this.availableWidth) / this.rows, this.maxScale)
    } else {
      // Keep the current aspect ratio for oblique, unlinked cells so the path keeps its slope.
      const aspect = this.linked ? 1 : this.dx / this.dy
      const box = this.bounds(aspect, 1)
      this.dy = Math.min(this.availableWidth / (box.right - box.left),
        this.availableHeight / (box.bottom - box.top), this.maxScale, this.maxScale / aspect)
      this.dx = this.dy * aspect
    }
    const box = this.bounds()
    this.x = this.left + (this.availableWidth - box.left - box.right) / 2
    this.y = this.top + (this.availableHeight - box.top - box.bottom) / 2
  }

  align() {
    const x = (this.rowEnd(this.rows - 1) - this.rowEnd(0)) * this.dx
    const y = (this.rows - 1) * this.dy
    // Rotate the line through the first and last ones places by at most a quarter turn.
    const horizontal = this.availableWidth >= this.availableHeight
    const target = horizontal ? (x < 0 ? 180 : 0) : 90
    this.angle = this.rows < 2 ? 0 : target - Math.atan2(y, x) * 180 / Math.PI
    this.fit()
  }

  rotate(degrees: number) {
    if (this.mode === 'fit') {
      this.angle = degrees
      this.fit()
      return
    }
    // Pivot around the visible portion of the path, even if the viewport center is empty.
    const { u, v } = this.local(this.width / 2, this.height / 2)
    const row = clamp(Math.floor(v / this.dy), 0, this.rows - 1)
    const edge = this.rowEnd(row) * this.dx
    const px = clamp(u, edge - this.rowWidth(row) * this.dx, edge)
    const py = clamp(v, 0, this.rows * this.dy)
    const before = this.screen(px, py)
    this.angle = degrees
    const after = this.screen(px, py)
    this.pan(before.x - after.x, before.y - after.y)
  }

  private constrain() {
    const box = this.bounds()
    const x1 = this.left - box.left, x2 = this.width - this.right - box.right
    const y1 = this.top - box.top, y2 = this.height - 26 - box.bottom
    this.x = clamp(this.x, Math.min(x1, x2), Math.max(x1, x2))
    this.y = clamp(this.y, Math.min(y1, y2), Math.max(y1, y2))
  }

  pan(x: number, y: number) {
    this.mode = 'custom'
    this.x += x
    this.y += y
    this.constrain()
  }

  zoom(dx: number, dy: number, x = this.left + this.availableWidth / 2,
    y = !this.angle && this.y === this.top ? this.top : this.height / 2) {
    const { u, v } = this.local(x, y)
    const scaleX = clamp(dx, this.minScale, this.maxScale) / this.dx
    const scaleY = clamp(dy, this.minScale, this.maxScale) / this.dy
    this.dx *= scaleX
    this.dy *= scaleY
    const after = this.screen(u * scaleX, v * scaleY)
    this.pan(x - after.x, y - after.y)
  }

  onesVisible(row: number) {
    const box = this.rowBox(row, 1)
    return this.x + box.left >= this.left - .5 && this.x + box.right <= this.width - this.right + .5
      && this.y + box.top >= -.5 && this.y + box.bottom <= this.height + .5
  }

  reveal(row: number, jump = false, preferred?: Track) {
    let box = this.rowBox(row, this.rowWidth(row))
    let end = this.rowEnd(row)
    // When the pair cannot fit together, prioritize the row the user chose.
    if (preferred && (box.right - box.left > this.availableWidth || box.bottom - box.top > this.availableHeight)) {
      const i = row - preferred.row
      if (i >= 0 && i < preferred.layout.rows) {
        end = preferred.col + preferred.layout.ends[i]
        box = this.rowBox(row, preferred.layout.widths[i], this.dx, this.dy, end)
      }
    }
    const one = this.rowBox(row, 1, this.dx, this.dy, end)
    // A long, tilted row can miss the viewport even when its bounding box overlaps it.
    const focusOne = jump || !this.rowVisible(row)
    function shift(start: number, end: number, target: number, low: number, high: number) {
      if (end - start <= high - low) return clamp(start, low, high - (end - start)) - start
      if (focusOne || end <= low || start >= high) return (low + high) / 2 - target
      return 0
    }
    const x = shift(box.left + this.x, box.right + this.x, this.x + (one.left + one.right) / 2,
      this.left, this.width - this.right)
    const y = shift(box.top + this.y, box.bottom + this.y, this.y + (one.top + one.bottom) / 2,
      this.top, this.height - 26)
    if (Math.abs(x) > .5 || Math.abs(y) > .5) this.pan(x, y)
  }
}
