import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpToLine, Binary, ChevronDown, ChevronUp, CircleQuestionMark,
  createElement, Dices, Download, Grid2x2, Hand, Link2, Link2Off, Maximize, Minimize,
  Minus, Mouse, MousePointer2, MoveHorizontal, MoveVertical, Play, Plus, RotateCcw, Scan,
  SlidersHorizontal, X,
} from 'lucide'
import { parseStart, Sequence, type Acceleration } from './sequence.ts'
import { View, clamp, layoutRows } from './view.ts'
import { exportPath, paint } from './plot.ts'
import { enableGestures } from './pointer.ts'

const icons = {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpToLine, Binary, ChevronDown, ChevronUp, CircleQuestionMark,
  Dices, Download, Grid2x2, Hand, Link2, Maximize, Minus, Mouse, MousePointer2,
  MoveHorizontal, MoveVertical, Play, Plus, RotateCcw, Scan, SlidersHorizontal, X,
}
for (const slot of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  slot.replaceWith(createElement(icons[slot.dataset.icon as keyof typeof icons], { 'aria-hidden': 'true' }))
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const input = byId<HTMLInputElement>('start')
const plot = byId<HTMLCanvasElement>('plot')
const grid = byId<HTMLInputElement>('grid')
const values = byId<HTMLInputElement>('values')
const error = byId('error')
const guide = byId<HTMLDialogElement>('guide')
const link = byId('link')
const sliders = [byId<HTMLInputElement>('zoom-x'), byId<HTMLInputElement>('zoom-y')]
const shifts = ['shift-odd', 'shift-even'].map(id => {
  const field = byId<HTMLInputElement>(id)
  const left = field.previousElementSibling as HTMLButtonElement
  const right = field.nextElementSibling as HTMLButtonElement
  return { field, left, right }
})
const clearShifts = byId<HTMLButtonElement>('clear-shifts')
const oddRule = { off: '3n + 1', once: '(3n + 1) / 2', odd: '3n + 1, then halve until odd' }
const view = new View()
let path: Sequence
let selected: number | null = null
let frame = 0

function draw() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    paint(plot, path, view, grid.checked, selected)
    const { first, last, rows } = view
    byId('position').textContent = first === last ? 'Step ' + first : 'Steps ' + first + '–' + last + ' of ' + (rows - 1)
    byId<HTMLButtonElement>('first').disabled = view.y >= 0 && view.onesVisible(0)
    byId<HTMLButtonElement>('last').disabled = view.y + view.dy * rows <= view.height && view.onesVisible(rows - 1)
    syncSliders()
  })
}

function visibleSelection() {
  return selected !== null && selected >= view.first && selected <= view.last ? selected : null
}

function resize() {
  // Keep a visible selection in view on rotation, but respect a deliberate pan away.
  const anchor = visibleSelection()
  view.resize(plot.clientWidth, plot.clientHeight)
  if (anchor !== null) view.reveal(anchor, path.rows[anchor].toString(2).length)
  if (!byId('shade').hidden && !byId('controls').offsetWidth) showControls(false)
  draw()
}

function inspect(index: number | null) {
  selected = index !== null && index >= 0 && index < view.rows ? index : null
  byId('inspector').hidden = selected === null
  if (selected !== null) {
    const n = path.rows[selected]
    byId('inspect-step').textContent = 'Step ' + selected
    byId('operation').textContent = n === 1n ? 'End of path' : n % 2n ? 'Odd · ' + oddRule[path.acceleration] : 'Even · n / 2'
    byId('decimal').textContent = n.toString()
    const bits = n.toString(2)
    byId('binary').textContent = bits
    byId<HTMLButtonElement>('previous').disabled = selected === 0
    byId<HTMLButtonElement>('next').disabled = selected === view.rows - 1
    resize()
    view.reveal(selected, bits.length)
  }
  draw()
}

function moveSelection(by: number) {
  inspect(selected === null ? view.first : clamp(selected + by, 0, view.rows - 1))
}

function shiftValue(field: HTMLInputElement) {
  return clamp(Math.trunc(field.valueAsNumber || 0), Number(field.min), Number(field.max))
}

function updateLayout() {
  const [odd, even] = shifts.map(({ field, left, right }) => {
    const n = shiftValue(field)
    left.classList.toggle('active', n < 0)
    right.classList.toggle('active', n > 0)
    left.disabled = n === Number(field.min)
    right.disabled = n === Number(field.max)
    return n
  })
  clearShifts.disabled = !odd && !even
  // Keep the row being viewed in place when the path changes width.
  const anchor = visibleSelection() ?? Math.floor((view.first + view.last) / 2)
  const end = view.rowEnd(anchor)
  view.layout = layoutRows(path, odd, even)
  if (view.mode === 'custom') view.x += (end - view.rowEnd(anchor)) * view.dx
}

function compute(reset: boolean) {
  // Keep one request bounded even for an unusually wide or non-terminating path.
  const batch = clamp(Math.floor(64_000_000 / path.maxBits), 1, 10_000)
  path.append(batch)
  updateLayout()
  byId('steps').textContent = (view.rows - 1).toLocaleString('en-US')
  byId('bits').textContent = String(path.maxBits)
  const peak = path.peak.toString()
  byId('peak').textContent = peak.length > 12 ? peak.slice(0, 6) + '…' + peak.slice(-6) : path.peak.toLocaleString('en-US')
  byId('state').textContent = path.done ? 'Reached 1' : 'Paused'
  byId('state').classList.toggle('paused', !path.done)
  byId('controls').classList.toggle('paused', !path.done)
  byId('more').hidden = path.done
  if (reset) {
    inspect(null)
    view.reset()
  } else if (selected !== null) inspect(selected)
  resize()
}

function clearError() {
  input.removeAttribute('aria-invalid')
  error.hidden = true
}

function acceleration() {
  return document.querySelector<HTMLInputElement>('input[name=acceleration]:checked')!.value as Acceleration
}

function run(text: string) {
  try {
    path = new Sequence(parseStart(text), acceleration())
  } catch (e) {
    input.setAttribute('aria-invalid', 'true')
    error.textContent = (e as Error).message
    error.hidden = false
    input.focus()
    return
  }
  clearError()
  input.value = path.peak.toString()
  input.blur()
  input.scrollLeft = 0
  compute(true)
}

byId('start-form').onsubmit = event => {
  event.preventDefault()
  run(input.value)
}
input.oninput = clearError
byId('more').onclick = () => compute(false)
byId('peak').onclick = () => {
  showControls(false)
  inspect(path.rows.indexOf(path.peak))
  plot.focus()
}
byId('random').onclick = () => run(String(1 + Math.floor(Math.random() * 999_999_999)))
for (const example of document.querySelectorAll<HTMLButtonElement>('.examples button')) {
  example.onclick = () => run(example.textContent!)
}

for (const option of document.querySelectorAll<HTMLInputElement>('input[name=acceleration]')) {
  option.onchange = () => {
    // Recompute the displayed sequence without submitting an unfinished edit to the start field.
    const fit = view.mode === 'fit'
    path = new Sequence(path.rows[0], acceleration())
    compute(true)
    if (fit) view.fit()
  }
}

function applyShifts() {
  updateLayout()
  resize()
}

for (const { field, left, right } of shifts) {
  left.onclick = () => { field.stepDown(); applyShifts() }
  right.onclick = () => { field.stepUp(); applyShifts() }
  field.oninput = () => { if (field.validity.valid) applyShifts() }
  field.onblur = () => {
    if (!field.value || !field.validity.valid) {
      field.value = String(shiftValue(field))
      applyShifts()
    }
  }
  field.onkeydown = event => { if (event.key === 'Enter') field.blur() }
}
clearShifts.onclick = () => {
  for (const { field } of shifts) field.value = '0'
  applyShifts()
}

// Use octaves for the sliders so each equal distance doubles the magnification.
function syncSliders() {
  const min = Math.log2(view.minScale / view.base)
  const max = Math.log2(view.maxScale / view.base)
  sliders.forEach((slider, axis) => {
    const ratio = (axis === 0 ? view.dx : view.dy) / view.base
    const scale = Math.log2(ratio)
    const percent = Number((ratio * 100).toPrecision(3)) + '%'
    slider.min = String(min)
    slider.max = String(max)
    slider.value = String(Number(scale.toFixed(8)))
    slider.setAttribute('aria-valuetext', percent)
    slider.style.setProperty('--percent', 100 * (scale - min) / (max - min) + '%')
    byId(axis === 0 ? 'percent-x' : 'percent-y').textContent = percent
  })
}

sliders.forEach((slider, axis) => {
  slider.oninput = () => {
    const size = view.base * 2 ** slider.valueAsNumber
    view.zoom(view.linked || axis === 0 ? size : view.dx, view.linked || axis === 1 ? size : view.dy,
      undefined, view.first === 0 ? view.y : undefined)
    draw()
  }
})

link.onclick = () => {
  view.linked = !view.linked
  link.setAttribute('aria-pressed', String(view.linked))
  link.replaceChildren(createElement(view.linked ? Link2 : Link2Off), view.linked ? 'Linked' : 'Unlinked')
  if (view.linked && view.mode === 'fit') view.fit()
  else if (view.linked) view.zoom(view.dx, view.dx, undefined, view.first === 0 ? view.y : undefined)
  else if (view.mode === 'fit') view.mode = 'custom'
  draw()
}

function zoom(factor: number) {
  view.zoom(view.dx * factor, view.dy * factor, undefined, view.first === 0 ? view.y : undefined)
  draw()
}
byId('plus').onclick = () => zoom(1.25)
byId('minus').onclick = () => zoom(.8)
byId('fit').onclick = () => { view.fit(); draw() }
byId('reset').onclick = () => { view.reset(); draw() }
grid.onchange = draw
values.onchange = () => { view.values = values.checked; resize() }

function jump(last: boolean) {
  const row = last ? view.rows - 1 : 0
  const dx = view.onesVisible(row) ? 0 : view.width - view.right - view.edgeX(row)
  view.pan(dx, last ? -view.dy * view.rows : view.dy * view.rows)
  view.reveal(row, path.rows[row].toString(2).length)
  if (selected !== null) inspect(row)
  draw()
}
byId('first').onclick = () => jump(false)
byId('last').onclick = () => jump(true)
byId('previous').onclick = () => moveSelection(-1)
byId('next').onclick = () => moveSelection(1)
byId('close-inspector').onclick = () => inspect(null)
enableGestures(plot, view, draw, inspect)

function expand() {
  const active = document.body.classList.toggle('expanded')
  const button = byId('expand')
  button.title = active ? 'Exit expanded view' : 'Expand view'
  button.setAttribute('aria-label', button.title)
  button.replaceChildren(createElement(active ? Minimize : Maximize))
  resize()
}
byId('expand').onclick = expand

function showControls(open: boolean) {
  document.body.classList.toggle('open', open)
  byId('shade').hidden = !open
  byId('controls').setAttribute('aria-expanded', String(open))
  if (open) byId('close-options').focus()
}
byId('controls').onclick = () => showControls(true)
byId('close-options').onclick = byId('shade').onclick = () => showControls(false)
byId('help').onclick = () => guide.showModal()
byId('close-guide').onclick = () => guide.close()

let noticeTimer = 0
byId('export').onclick = () => {
  try {
    exportPath(path, view, grid.checked)
  } catch (e) {
    byId('notice').textContent = (e as Error).message
    byId('notice').hidden = false
    clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => { byId('notice').hidden = true }, 4000)
  }
}

document.addEventListener('keydown', event => {
  if (guide.open || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === 'Escape') {
    if (document.body.classList.contains('open')) showControls(false)
    else if (selected !== null) inspect(null)
    else if (document.body.classList.contains('expanded')) expand()
    return
  }
  if (event.target instanceof HTMLInputElement) return
  switch (event.key) {
    case '=': case '+': zoom(1.25); break
    case '-': zoom(.8); break
    case 'Home': jump(false); break
    case 'End': jump(true); break
    case 'ArrowUp': moveSelection(-1); break
    case 'ArrowDown': moveSelection(1); break
    case 'ArrowRight': view.pan(-view.dx * 3, 0); draw(); break
    case 'ArrowLeft': view.pan(view.dx * 3, 0); draw(); break
    default: return
  }
  event.preventDefault()
})

run(input.value)
new ResizeObserver(resize).observe(plot)
window.addEventListener('resize', resize)
document.fonts.ready.then(draw)
