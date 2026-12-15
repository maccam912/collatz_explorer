import type { Sequence } from './sequence.ts'
import { View } from './view.ts'

const GRAY = '#888'
const ACCENT = '#b5f569'

/** Snap both cell edges to device pixels so adjacent squares never blur together. */
function cells(ctx: CanvasRenderingContext2D, rows: bigint[], view: View, grid: boolean, ratio: number) {
  const { x, y, dx, dy, columns, first, last } = view
  const w = dx * ratio, h = dy * ratio
  const gapX = grid && dx >= 5 ? Math.max(1, Math.round(ratio)) : 0
  const gapY = grid && dy >= 5 ? Math.max(1, Math.round(ratio)) : 0
  const left = Math.max(0, Math.floor(-x / dx))
  const right = Math.min(columns, Math.ceil((view.width - x) / dx))
  ctx.fillStyle = GRAY
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  for (let row = first; row <= last; row++) {
    const top = Math.round(y * ratio + row * h)
    const height = Math.round(y * ratio + (row + 1) * h) - top - gapY
    if (height <= 0) continue
    const end = view.rowEnd(row)
    if (end <= left) continue
    const bits = rows[row].toString(2)
    const start = end - bits.length
    for (let col = Math.max(left, start); col < Math.min(right, end); col++) {
      const px = Math.round(x * ratio + col * w)
      const width = Math.round(x * ratio + (col + 1) * w) - px - gapX
      if (width <= 0) continue
      ctx.fillStyle = bits[col - start] === '1' ? '#fff' : '#000'
      ctx.fillRect(px, top, width, height)
    }
  }
}

function spacing(size: number, target: number) {
  const unit = 10 ** Math.floor(Math.log10(target / size))
  const step = [1, 2, 5, 10].find(n => n * unit * size >= target) ?? 10
  return Math.max(1, Math.round(step * unit))
}

function rulers(ctx: CanvasRenderingContext2D, view: View, rows: bigint[]) {
  const { dx, dy, x, y, first, last, width, columns } = view
  const right = x + dx * columns
  const left = Math.max(x, view.left)
  const labelEvery = spacing(dy, 60)
  const stepEvery = dy < 7 ? labelEvery : 1
  const bitEvery = dx >= 12 ? 4 : spacing(dx, 45)
  ctx.font = '500 12px "Geist Mono", monospace'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#202122'

  // Only put scales in the gray margins, never over the digits themselves.
  if (x >= view.left - .5) {
    ctx.textAlign = 'right'
    for (let i = Math.ceil(first / stepEvery) * stepEvery; i <= last; i += stepEvery) {
      const py = Math.floor(y + (i + .5) * dy)
      const major = i % labelEvery === 0
      ctx.fillStyle = major ? '#202122' : '#525252'
      ctx.fillRect(left - (major ? 13 : 9), py, major ? 9 : 5, 1)
      if (major) ctx.fillText(String(i), left - 19, py)
    }
  }
  if (y > 30) {
    const step = dx < 7 ? bitEvery : 1
    ctx.textAlign = 'center'
    // Bit zero stays over the starting number's ones place, even when later rows move right.
    const origin = view.rowEnd(0)
    const zero = x + origin * dx
    const min = Math.max(origin - columns, Math.floor((zero - width) / dx))
    const max = Math.min(origin - 1, Math.ceil(zero / dx))
    for (let bit = Math.ceil(min / step) * step; bit <= max; bit += step) {
      const px = Math.floor(zero - (bit + .5) * dx)
      const major = bit % bitEvery === 0
      ctx.fillStyle = major ? '#202122' : '#525252'
      ctx.fillRect(px, y - (major ? 13 : 9), 1, major ? 9 : 5)
      if (major) ctx.fillText(String(bit), px, y - 24)
    }
  }
  const tools = width < 600 ? 54 : 64
  if (view.values && right < width - tools - 36) {
    ctx.fillStyle = '#141516'
    ctx.textAlign = 'left'
    const step = spacing(dy, 16)
    const maxChars = Math.max(3, Math.floor((width - right - 14 - tools) / 7.2))
    for (let i = Math.ceil(first / step) * step; i <= last; i += step) {
      const value = rows[i].toString()
      const label = value.length > maxChars ? value.slice(0, maxChars - 1) + '…' : value
      ctx.fillText(label, right + 14, Math.floor(y + (i + .5) * dy))
    }
  }
}

export function paint(canvas: HTMLCanvasElement, path: Sequence, view: View, grid: boolean, selected: number | null) {
  const ratio = window.devicePixelRatio || 1
  const width = Math.round(view.width * ratio)
  const height = Math.round(view.height * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d', { alpha: false })!
  cells(ctx, path.rows, view, grid, ratio)
  ctx.save()
  ctx.scale(ratio, ratio)
  rulers(ctx, view, path.rows)
  if (selected !== null && selected >= view.first && selected <= view.last) {
    const y = view.y + view.dy * selected
    const edge = view.edgeX(selected)
    const w = path.rows[selected].toString(2).length * view.dx
    ctx.strokeStyle = ACCENT
    ctx.lineWidth = 2
    ctx.strokeRect(edge - w - 1, y - 1, w + 1, view.dy + 1)
  }
  ctx.restore()
}

export function exportPath(path: Sequence, view: View, grid: boolean) {
  const { rows } = path
  const { columns } = view
  const scale = Math.min(1, 16000 / (columns * view.dx), 16000 / (rows.length * view.dy),
    Math.sqrt(16_000_000 / (columns * rows.length * view.dx * view.dy)))
  const output = new View()
  output.layout = view.layout
  output.dx = Math.max(1, Math.floor(view.dx * scale))
  output.dy = Math.max(1, Math.floor(view.dy * scale))
  output.width = output.dx * columns
  output.height = output.dy * rows.length
  if (output.width > 16000 || output.height > 16000 || output.width * output.height > 16_000_000) {
    throw new Error('This sequence is too large for a single PNG.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = output.width
  canvas.height = output.height
  cells(canvas.getContext('2d')!, rows, output, grid, 1)
  const link = document.createElement('a')
  link.download = 'collatz-' + rows[0].toString().slice(0, 45) + '.png'
  link.href = canvas.toDataURL('image/png')
  link.click()
}
