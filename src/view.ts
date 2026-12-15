export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Canvas coordinates are in CSS pixels. The left edge includes the empty leading cells. */
export class View {
  width = 1
  height = 1
  columns = 1
  rows = 1
  base = 1
  x = 0
  y = 0
  dx = 1
  dy = 1
  values = false
  linked = true
  mode: 'default' | 'fit' | 'custom' = 'default'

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
    // For wide integers start with the low bits visible.
    this.x = Math.round(this.left + Math.min(extra / 2, extra))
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
    const leftEdge = this.x + this.dx * (this.columns - bits)
    if (leftEdge >= this.width - this.right) this.pan(-this.columns * this.dx, 0)
    const y = this.y + row * this.dy
    if (y < 0) this.pan(0, this.top - y)
    else if (y + this.dy > this.height) this.pan(0, this.height - y - this.dy - 20)
  }
}
