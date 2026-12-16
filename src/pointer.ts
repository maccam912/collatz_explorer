import { View, clamp } from './view.ts'

type Point = { x: number, y: number }
function midpoint(a: Point, b: Point) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function enableGestures(stage: HTMLElement, movable: HTMLCanvasElement, view: View, draw: () => void,
  pick: (row: number, onB: boolean) => void, move: (rows: number, columns: number) => void) {
  // The distance between fingers spans both canvases, but the zoom anchor is pane-local.
  function point(event: MouseEvent, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, clientX: event.clientX }
  }
  type Contact = ReturnType<typeof point>
  const distance = (a: Contact, b: Contact) => Math.hypot(b.clientX - a.clientX, b.y - a.y)
  const pointers = new Map<number, Contact>()
  let start: Contact | null = null
  let drag: Point | null = null

  stage.addEventListener('wheel', event => {
    if (!(event.target instanceof HTMLCanvasElement)) return
    event.preventDefault()
    const { x, y } = point(event, event.target)
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1)
    const factor = Math.exp(-clamp(delta * (event.ctrlKey ? .01 : .002), -.7, .7))
    view.zoom(view.dx * factor, view.dy * factor, x, y)
    draw()
  }, { passive: false })

  stage.addEventListener('pointerdown', event => {
    const canvas = event.target
    if (!(canvas instanceof HTMLCanvasElement) || event.button !== 0 || pointers.size >= 2) return
    canvas.setPointerCapture(event.pointerId)
    const current = point(event, canvas)
    pointers.set(event.pointerId, current)
    start = pointers.size === 1 ? current : null
    drag = canvas === movable ? start : null
  })

  stage.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId)
    if (!previous || !(event.target instanceof HTMLCanvasElement)) return
    const current = point(event, event.target)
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
    } else if (drag) {
      // Move by whole cells even after rotation. Carry sub-cell motion to the next event.
      const from = view.local(drag.x, drag.y)
      const to = view.local(current.x, current.y)
      const rows = Math.round((to.v - from.v) / view.dy)
      const columns = Math.round((to.u - from.u) / view.dx)
      if (!rows && !columns) return
      drag = view.screen(from.u + columns * view.dx, from.v + rows * view.dy)
      move(rows, columns)
    } else {
      view.pan(current.x - previous.x, current.y - previous.y)
    }
    draw()
  })

  stage.addEventListener('pointerup', event => {
    if (pointers.delete(event.pointerId) && start) pick(view.rowAt(start.x, start.y), event.target === movable)
    start = null
  })
  stage.addEventListener('lostpointercapture', event => {
    pointers.delete(event.pointerId)
    start = null
  })
}
