import { View, clamp } from './view.ts'

type Point = { x: number, y: number }
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
function midpoint(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function enableGestures(canvas: HTMLCanvasElement, view: View, draw: () => void, pick: (row: number) => void) {
  const pointers = new Map<number, Point>()
  let start: Point | null = null
  function point(event: MouseEvent) {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  canvas.addEventListener('wheel', event => {
    event.preventDefault()
    const { x, y } = point(event)
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1)
    const factor = Math.exp(-clamp(delta * (event.ctrlKey ? .01 : .002), -.7, .7))
    view.zoom(view.dx * factor, view.dy * factor, x, y)
    draw()
  }, { passive: false })

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return
    canvas.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, point(event))
    start = pointers.size === 1 ? point(event) : null
  })

  canvas.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    const current = point(event)
    if (start && distance(start, current) < 4) return
    start = null
    pointers.set(event.pointerId, current)
    const other = [...pointers.values()].find(p => p !== current)
    if (other) {
      const before = midpoint(previous, other)
      const after = midpoint(current, other)
      const factor = Math.max(1, distance(current, other)) / Math.max(1, distance(previous, other))
      view.zoom(view.dx * factor, view.dy * factor, before.x, before.y)
      view.pan(after.x - before.x, after.y - before.y)
    } else {
      view.pan(current.x - previous.x, current.y - previous.y)
    }
    draw()
  })

  canvas.addEventListener('pointerup', event => {
    if (pointers.delete(event.pointerId) && start) pick(view.rowAt(start.x, start.y))
    start = null
  })
  canvas.addEventListener('lostpointercapture', event => {
    pointers.delete(event.pointerId)
    start = null
  })
}
