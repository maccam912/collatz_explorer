import { View, type Track } from './view.ts'

export const palettes = {
  2: ['#000', '#fff'],
  3: ['#f43f47', '#32e479', '#245bfa'],
}

// Retain only the ternary rows drawn on the last frame of each track.
const drawnRows = new WeakMap<Track, Map<number, string>>()

function background(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#888'
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}

function localRows(track: Track, view: View) {
  return {
    first: Math.max(0, view.first - track.row),
    last: Math.min(track.layout.rows - 1, view.last - track.row),
  }
}

/** Snap axis-aligned cells to device pixels. Rounding before a tilt would distort the slope. */
function cells(ctx: CanvasRenderingContext2D, track: Track, view: View, grid: boolean, ratio: number) {
  const { dx, dy, columns, visible } = view
  const colors = palettes[track.base]
  const previous = drawnRows.get(track)
  const current = track.base === 3 ? new Map<number, string>() : null
  const { first, last } = localRows(track, view)
  const w = dx * ratio, h = dy * ratio
  const snap = view.angle % 90 && w >= 1 && h >= 1 ? (n: number) => n : Math.round
  const gapX = grid && dx >= 5 ? Math.max(1, Math.round(ratio)) : 0
  const gapY = grid && dy >= 5 ? Math.max(1, Math.round(ratio)) : 0
  const left = Math.max(0, Math.floor(visible.left / dx))
  const right = Math.min(columns, Math.ceil(visible.right / dx))
  ctx.save()
  ctx.translate(snap(view.x * ratio), snap(view.y * ratio))
  ctx.rotate(view.angle * Math.PI / 180)

  for (let i = first; i <= last; i++) {
    // Round in the shared grid so matching rows stay identical at fractional zoom.
    const row = track.row + i
    const top = snap(row * h)
    const height = snap((row + 1) * h) - top - gapY
    if (height <= 0) continue
    const end = track.col + track.layout.ends[i]
    const start = end - track.layout.widths[i]
    if (end <= left || start >= right || (view.angle && !view.rowVisible(row))) continue
    const digits = previous?.get(i) ?? track.path.rows[i].toString(track.base)
    current?.set(i, digits)
    for (let col = Math.max(left, start); col < Math.min(right, end); col++) {
      const px = snap(col * w)
      const width = snap((col + 1) * w) - px - gapX
      if (width <= 0) continue
      ctx.fillStyle = colors[Number(digits[col - start])]
      ctx.fillRect(px, top, width, height)
    }
  }
  if (current) drawnRows.set(track, current)
  ctx.restore()
}

function spacing(size: number, target: number) {
  const unit = 10 ** Math.floor(Math.log10(target / size))
  const step = [1, 2, 5, 10].find(n => n * unit * size >= target) ?? 10
  return Math.max(1, Math.round(step * unit))
}

function rulers(ctx: CanvasRenderingContext2D, view: View, track: Track) {
  const { dx, dy, width, visible } = view
  const { layout, col, row } = track
  const { first, last } = localRows(track, view)
  const right = dx * (col + layout.columns)
  const top = row * dy
  const compact = width < 300
  const labelEvery = spacing(dy, 60)
  const stepEvery = dy < 7 ? labelEvery : 1
  const digitEvery = dx >= 12 ? 4 : spacing(dx, 45)
  ctx.font = compact ? '500 11px "Geist Mono", monospace' : '500 12px "Geist Mono", monospace'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#202122'

  // Only put scales in the gray margins, never over the digits themselves.
  if (view.angle || view.x + col * dx >= view.left - .5) {
    ctx.textAlign = 'right'
    for (let i = Math.ceil(first / stepEvery) * stepEvery; i <= last; i += stepEvery) {
      const left = (col + (view.angle ? layout.ends[i] - layout.widths[i] : 0)) * dx
      const py = Math.floor((row + i + .5) * dy)
      const major = i % labelEvery === 0
      const tick = (major ? 9 : 5) - (compact ? 3 : 0)
      ctx.fillStyle = major ? '#202122' : '#525252'
      ctx.fillRect(left - tick - (compact ? 2 : 4), py, tick, 1)
      if (major) ctx.fillText(String(i), left - (compact ? 11 : 19), py)
    }
  }
  if (visible.top < top - 30) {
    const step = dx < 7 ? digitEvery : 1
    ctx.textAlign = 'center'
    // Position zero stays over the starting number's ones place, even when later rows move right.
    const origin = layout.ends[0]
    const zero = (col + origin) * dx
    const min = Math.max(view.angle ? 0 : origin - layout.columns, Math.floor((zero - visible.right) / dx))
    const max = Math.min((view.angle ? layout.widths[0] : origin) - 1, Math.ceil((zero - visible.left) / dx))
    for (let digit = Math.ceil(min / step) * step; digit <= max; digit += step) {
      const px = Math.floor(zero - (digit + .5) * dx)
      const major = digit % digitEvery === 0
      ctx.fillStyle = major ? '#202122' : '#525252'
      ctx.fillRect(px, top - (major ? 13 : 9), 1, major ? 9 : 5)
      if (major) ctx.fillText(String(digit), px, top - 24)
    }
  }
  const tools = compact ? 0 : width < 600 ? 54 : 64
  const space = view.angle ? view.right : width - view.x - right - tools
  const gap = compact ? 6 : 14
  if (view.values && space > gap + 21) {
    ctx.fillStyle = '#141516'
    ctx.textAlign = 'left'
    const step = spacing(dy, 16)
    const charWidth = compact ? 6.6 : 7.2
    const maxChars = Math.max(3, Math.floor((space - gap) / charWidth))
    for (let i = Math.ceil(first / step) * step; i <= last; i += step) {
      const py = Math.floor((row + i + .5) * dy)
      const value = track.path.rows[i].toString()
      const label = value.length > maxChars ? value.slice(0, maxChars - 1) + '…' : value
      const edge = view.angle ? (col + layout.ends[i]) * dx : right
      ctx.fillText(label, edge + gap, py)
    }
  }
}

export function paint(canvas: HTMLCanvasElement, track: Track, view: View, grid: boolean,
  selected: number | null, accent = '#b5f569') {
  const ratio = window.devicePixelRatio || 1
  const width = Math.round(view.width * ratio)
  const height = Math.round(view.height * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d', { alpha: false })!
  background(ctx)
  cells(ctx, track, view, grid, ratio)
  ctx.save()
  ctx.scale(ratio, ratio)
  ctx.translate(view.x, view.y)
  ctx.rotate(view.angle * Math.PI / 180)
  rulers(ctx, view, track)
  const i = selected === null ? -1 : selected - track.row
  if (selected !== null && i >= 0 && i < track.layout.rows && selected >= view.first && selected <= view.last) {
    const y = view.dy * selected
    const edge = (track.col + track.layout.ends[i]) * view.dx
    const w = track.layout.widths[i] * view.dx
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.strokeRect(edge - w - 1, y - 1, w + 1, view.dy + 1)
  }
  ctx.restore()
}

export function exportPath(a: Track, view: View, grid: boolean, b?: Track) {
  const tracks = b ? [a, b] : [a]
  const gap = b ? 8 : 0
  const box = view.bounds()
  const width = (box.right - box.left) * tracks.length, height = box.bottom - box.top
  // Leave room for the gutter and for rounding each pane's dimensions up.
  const area = 16_000_000 - (gap + tracks.length + 1) * 16000
  const limit = Math.min((16000 - gap) / width, 16000 / height, Math.sqrt(area / (width * height)))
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
  const totalWidth = output.width * tracks.length + gap
  if (totalWidth > 16000 || output.height > 16000 || totalWidth * output.height > 16_000_000) {
    throw new Error('This sequence is too large for a single PNG.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = totalWidth
  canvas.height = output.height
  const ctx = canvas.getContext('2d')!
  background(ctx)
  for (const track of tracks) {
    // Keep antialiasing around tilted cells out of the gap between panes.
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, output.width, output.height)
    ctx.clip()
    cells(ctx, track, output, grid, 1)
    ctx.restore()
    ctx.translate(output.width + gap, 0)
  }
  const link = document.createElement('a')
  const starts = tracks.map(t => t.path.rows[0].toString().slice(0, 45))
  link.download = 'collatz-' + starts.join('-vs-') + (a.base === 3 ? '-base3' : '') + '.png'
  link.href = canvas.toDataURL('image/png')
  link.click()
}
