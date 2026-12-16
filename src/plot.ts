import type { Sequence } from './sequence.ts'
import { View } from './view.ts'

const GRAY = '#888'
const ACCENT = '#b5f569'

/** Snap axis-aligned cells to device pixels. Rounding before a tilt would distort the slope. */
function cells(ctx: CanvasRenderingContext2D, rows: bigint[], view: View, grid: boolean, ratio: number) {
  const { dx, dy, columns, first, last, visible } = view
  const w = dx * ratio, h = dy * ratio
  const snap = view.angle % 90 && w >= 1 && h >= 1 ? (n: number) => n : Math.round
  const gapX = grid && dx >= 5 ? Math.max(1, Math.round(ratio)) : 0
  const gapY = grid && dy >= 5 ? Math.max(1, Math.round(ratio)) : 0
  const left = Math.max(0, Math.floor(visible.left / dx))
  const right = Math.min(columns, Math.ceil(visible.right / dx))
  ctx.fillStyle = GRAY
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.save()
  ctx.translate(snap(view.x * ratio), snap(view.y * ratio))
  ctx.rotate(view.angle * Math.PI / 180)

  for (let row = first; row <= last; row++) {
    const top = snap(row * h)
    const height = snap((row + 1) * h) - top - gapY
    if (height <= 0) continue
    const end = view.rowEnd(row)
    const start = end - view.rowWidth(row)
    if (end <= left || start >= right || (view.angle && !view.rowVisible(row))) continue
    const bits = rows[row].toString(2)
    for (let col = Math.max(left, start); col < Math.min(right, end); col++) {
      const px = snap(col * w)
      const width = snap((col + 1) * w) - px - gapX
      if (width <= 0) continue
      ctx.fillStyle = bits[col - start] === '1' ? '#fff' : '#000'
      ctx.fillRect(px, top, width, height)
    }
  }
  ctx.restore()
}

function spacing(size: number, target: number) {
  const unit = 10 ** Math.floor(Math.log10(target / size))
  const step = [1, 2, 5, 10].find(n => n * unit * size >= target) ?? 10
  return Math.max(1, Math.round(step * unit))
}

function rulers(ctx: CanvasRenderingContext2D, view: View, rows: bigint[]) {
  const { dx, dy, first, last, width, columns, visible } = view
  const right = dx * columns
  const labelEvery = spacing(dy, 60)
  const stepEvery = dy < 7 ? labelEvery : 1
  const bitEvery = dx >= 12 ? 4 : spacing(dx, 45)
  ctx.font = '500 12px "Geist Mono", monospace'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#202122'

  // Only put scales in the gray margins, never over the digits themselves.
  if (view.angle || view.x >= view.left - .5) {
    ctx.textAlign = 'right'
    for (let i = Math.ceil(first / stepEvery) * stepEvery; i <= last; i += stepEvery) {
      const left = view.angle ? (view.rowEnd(i) - view.rowWidth(i)) * dx : 0
      const py = Math.floor((i + .5) * dy)
      const major = i % labelEvery === 0
      ctx.fillStyle = major ? '#202122' : '#525252'
      ctx.fillRect(left - (major ? 13 : 9), py, major ? 9 : 5, 1)
      if (major) ctx.fillText(String(i), left - 19, py)
    }
  }
  if (visible.top < -30) {
    const step = dx < 7 ? bitEvery : 1
    ctx.textAlign = 'center'
    // Bit zero stays over the starting number's ones place, even when later rows move right.
    const origin = view.rowEnd(0)
    const zero = origin * dx
    const min = Math.max(view.angle ? 0 : origin - columns, Math.floor((zero - visible.right) / dx))
    const max = Math.min((view.angle ? view.rowWidth(0) : origin) - 1, Math.ceil((zero - visible.left) / dx))
    for (let bit = Math.ceil(min / step) * step; bit <= max; bit += step) {
      const px = Math.floor(zero - (bit + .5) * dx)
      const major = bit % bitEvery === 0
      ctx.fillStyle = major ? '#202122' : '#525252'
      ctx.fillRect(px, major ? -13 : -9, 1, major ? 9 : 5)
      if (major) ctx.fillText(String(bit), px, -24)
    }
  }
  const tools = width < 600 ? 54 : 64
  if (view.values && (view.angle || view.x + right < width - tools - 36)) {
    ctx.fillStyle = '#141516'
    ctx.textAlign = 'left'
    const step = spacing(dy, 16)
    const space = view.angle ? view.right : width - view.x - right - tools
    const maxChars = Math.max(3, Math.floor((space - 14) / 7.2))
    for (let i = Math.ceil(first / step) * step; i <= last; i += step) {
      const value = rows[i].toString()
      const label = value.length > maxChars ? value.slice(0, maxChars - 1) + '…' : value
      const edge = view.angle ? view.rowEnd(i) * dx : right
      ctx.fillText(label, edge + 14, Math.floor((i + .5) * dy))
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
  ctx.translate(view.x, view.y)
  ctx.rotate(view.angle * Math.PI / 180)
  rulers(ctx, view, path.rows)
  if (selected !== null && selected >= view.first && selected <= view.last) {
    const y = view.dy * selected
    const edge = view.rowEnd(selected) * view.dx
    const w = view.rowWidth(selected) * view.dx
    ctx.strokeStyle = ACCENT
    ctx.lineWidth = 2
    ctx.strokeRect(edge - w - 1, y - 1, w + 1, view.dy + 1)
  }
  ctx.restore()
}

export function exportPath(path: Sequence, view: View, grid: boolean) {
  const { rows } = path
  const box = view.bounds()
  const width = box.right - box.left, height = box.bottom - box.top
  // Leave room to round each canvas dimension up by one pixel.
  const limit = Math.min(16000 / width, 16000 / height, Math.sqrt((16_000_000 - 2 * 16000) / (width * height)))
  const tilted = view.angle % 90 !== 0
  const scale = Math.min(limit, tilted ? Math.max(1, 1 / view.dx, 1 / view.dy) : 1)
  const output = new View()
  output.layout = view.layout
  output.angle = view.angle
  // Keep the X/Y ratio on a tilted grid so an aligned path stays aligned in the image.
  const size = (n: number) => Math.max(1, tilted ? n * scale : Math.floor(n * scale))
  output.dx = size(view.dx)
  output.dy = size(view.dy)
  const bounds = output.bounds()
  output.x = -bounds.left
  output.y = -bounds.top
  output.width = Math.ceil(bounds.right - bounds.left)
  output.height = Math.ceil(bounds.bottom - bounds.top)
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
