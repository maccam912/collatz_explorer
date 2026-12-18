import {
  AlignHorizontalSpaceAround, ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, ArrowUpToLine,
  Binary, ChevronDown, ChevronUp, CircleQuestionMark, Columns2, createElement, Dices, Download, Grid2x2,
  Hand, Link2, Link2Off, Maximize, Minimize, Minus, Mouse, MousePointer2, Move, MoveHorizontal, MoveVertical,
  Play, Plus, SlidersHorizontal, X,
} from 'lucide'
import { firstCommonRow, multiplyBranch, type Rule, parseStart, Sequence, type Acceleration } from './sequence.ts'
import { View, clamp, layoutRows, matchOffset, placeTracks, type Base, type Track } from './view.ts'
import { exportPath, paint, palettes } from './plot.ts'
import { enableGestures } from './pointer.ts'
import { setupRewriteView } from './rewrite-ui.ts'

const icons = {
  AlignHorizontalSpaceAround, ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, ArrowUpToLine,
  Binary, ChevronDown, ChevronUp, CircleQuestionMark, Columns2, Dices, Download, Grid2x2,
  Hand, Link2, Maximize, Minus, Mouse, MousePointer2, Move, MoveHorizontal, MoveVertical,
  Play, Plus, SlidersHorizontal, X,
}
for (const slot of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  slot.replaceWith(createElement(icons[slot.dataset.icon as keyof typeof icons], { 'aria-hidden': 'true' }))
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const input = byId<HTMLInputElement>('start')
const inputB = byId<HTMLInputElement>('start-b')
const compare = byId('compare')
const alignMatch = byId<HTMLButtonElement>('align-match')
const plot = byId<HTMLCanvasElement>('plot')
const plotB = byId<HTMLCanvasElement>('plot-b')
const grid = byId<HTMLInputElement>('grid')
const values = byId<HTMLInputElement>('values')
const error = byId('error')
const guide = byId<HTMLDialogElement>('guide')
const link = byId('link')
const rotation = byId<HTMLInputElement>('rotation')
const angle = byId<HTMLInputElement>('angle')
const includeSkipped = byId<HTMLInputElement>('include-skipped')
const sliders = [byId<HTMLInputElement>('zoom-x'), byId<HTMLInputElement>('zoom-y')]
const clearShifts = byId<HTMLButtonElement>('clear-shifts')
const resetOffset = byId<HTMLButtonElement>('reset-offset')
const oddRule = { off: '3n + 1', once: '(3n + 1) / 2', odd: '3n + 1, then halve until odd' }
const view = new View()
let rule: Rule | undefined
let base: Base = 2
let a: Track
let b: Track | undefined
let match: ReturnType<typeof firstCommonRow> = null
let followMatch = false
let selected: number | null = null
let preferB = false
let frame = 0

function range(track: Track, first: number, last: number) {
  const low = Math.max(0, first - track.row)
  const high = Math.min(track.layout.rows - 1, last - track.row)
  return low > high ? '—' : low === high ? String(low) : low + '–' + high
}

function draw() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    paint(plot, a, view, grid.checked, selected)
    if (b) paint(plotB, b, view, grid.checked, selected, '#7cdbff')
    const { first, last } = view.visibleRows
    byId('position').textContent = b ? 'A ' + range(a, first, last) + ' · B ' + range(b, first, last)
      : first > last ? 'Path out of view'
      : first === last ? 'Step ' + first : 'Steps ' + first + '–' + last + ' of ' + (view.rows - 1)
    byId<HTMLButtonElement>('first').disabled = view.onesVisible(0)
    byId<HTMLButtonElement>('last').disabled = view.onesVisible(view.rows - 1)
    syncSliders()
  })
}

function visibleSelection() {
  return selected !== null && view.rowVisible(selected) ? selected : null
}

function resize() {
  if (document.body.classList.contains('rewriting')) return
  // Keep a visible selection in view on rotation, but respect a deliberate pan away.
  const anchor = visibleSelection()
  view.resize(plot.clientWidth, plot.clientHeight)
  if (anchor !== null) view.reveal(anchor, false, preferB ? b : a)
  if (!byId('shade').hidden && !byId('controls').offsetWidth) showControls(false)
  draw()
}

function showRow(track: Track, row: number, suffix: string, prefix: string) {
  const step = row - track.row
  const n = track.path.rows[step]
  byId('inspect-step' + suffix).textContent = prefix + (n === undefined ? '—' : 'Step ' + step)
  byId('decimal' + suffix).textContent = n?.toString() ?? '—'
  byId('binary' + suffix).textContent = n?.toString(track.base) ?? '—'
  return n
}

function updateInspector() {
  byId('inspector').hidden = selected === null
  if (selected === null) return
  const n = showRow(a, selected, '', b ? 'A · ' : '')
  if (b) {
    const other = showRow(b, selected, '-b', 'B · ')
    byId('operation').textContent = other === n ? 'Same value' : ''
  } else if (rule) {
    const { a: factor, b: add, c } = rule
    byId('operation').textContent = a.path.done && selected === a.path.rows.length - 1
      ? a.path.stop
      : multiplyBranch(n, rule)
        ? factor + ' × n ' + (add < 0n ? '− ' + -add : '+ ' + add)
        : '⌊n / ' + c + '⌋'
  } else {
    byId('operation').textContent = n === 1n ? 'End of path' : n % 2n ? 'Odd · ' + oddRule[a.path.acceleration] : 'Even · n / 2'
  }
  byId<HTMLButtonElement>('previous').disabled = selected === 0
  byId<HTMLButtonElement>('next').disabled = selected === view.rows - 1
}

function inspect(index: number | null, onB = preferB, jump = false) {
  selected = index !== null && index >= 0 && index < view.rows ? index : null
  preferB = selected !== null && onB
  updateInspector()
  if (selected !== null) {
    resize()
    view.reveal(selected, jump, preferB ? b : a)
  }
  draw()
}

function moveSelection(by: number) {
  inspect(selected === null ? Math.min(view.visibleRows.first, view.rows - 1) : clamp(selected + by, 0, view.rows - 1))
}

function stepper(id: string, change: () => void) {
  const field = byId<HTMLInputElement>(id)
  const less = field.previousElementSibling as HTMLButtonElement
  const more = field.nextElementSibling as HTMLButtonElement
  function set(value: number) {
    field.value = String(clamp(value, Number(field.min), Number(field.max)))
  }
  function read() {
    const n = clamp(Math.trunc(field.valueAsNumber || 0), Number(field.min), Number(field.max))
    less.classList.toggle('active', n < 0)
    more.classList.toggle('active', n > 0)
    less.disabled = n === Number(field.min)
    more.disabled = n === Number(field.max)
    return n
  }
  less.onclick = () => { field.stepDown(); change() }
  more.onclick = () => { field.stepUp(); change() }
  field.oninput = () => { if (field.validity.valid) change() }
  field.onblur = () => {
    if (!field.value || !field.validity.valid) {
      field.value = String(read())
      change()
    }
  }
  field.onkeydown = event => { if (event.key === 'Enter') field.blur() }
  return { field, read, set }
}

const odd = stepper('shift-odd', applyShifts)
const even = stepper('shift-even', applyShifts)
const vertical = stepper('offset', moveB)
const horizontal = stepper('offset-x', moveB)

function setOffsets(rows: number, columns: number) {
  vertical.set(rows)
  horizontal.set(columns)
}

function place() {
  if (!b) {
    view.layout = a.layout
    return
  }
  const rows = vertical.read(), columns = horizontal.read()
  view.layout = placeTracks(a, b, rows, columns)
  resetOffset.disabled = !rows && !columns
  const target = match && matchOffset(a.layout, b.layout, match)
  const aligned = target?.rows === rows && target.columns === columns
  alignMatch.classList.toggle('aligned', aligned)
  byId('match-label').textContent = match
    ? (aligned ? 'Aligned at ' : 'Align match · ') + shortNumber(a.path.rows[match.a])
    : 'No match yet'
}

function moveB() {
  if (!b) return
  followMatch = false
  const { row, col } = a
  const bRow = b.row
  place()
  // Keep the same step of A selected, or B when the selection was outside A.
  if (selected !== null) {
    selected += selected >= row && selected < row + a.layout.rows ? a.row - row : b.row - bRow
    updateInspector()
  }
  if (view.mode === 'fit') view.fit()
  else {
    const origin = view.screen((col - a.col) * view.dx, (row - a.row) * view.dy)
    view.pan(origin.x - view.x, origin.y - view.y)
  }
  draw()
}

function updateLayout(first: Sequence, second?: Sequence) {
  const anchor = visibleSelection() ?? Math.floor((view.first + view.last) / 2)
  const end = view.rowEnd(anchor)
  const x = odd.read(), y = even.read()
  clearShifts.disabled = !x && !y
  function track(path: Sequence): Track {
    return { path, base, layout: layoutRows(path, x, y, includeSkipped.checked, base), row: 0, col: 0 }
  }
  a = track(first)
  b = second && track(second)
  if (b) {
    // Keep at least one pair of rows and one pair of columns comparable.
    const zero = a.layout.ends[0] - b.layout.ends[0]
    vertical.field.min = String(1 - b.layout.rows)
    vertical.field.max = String(a.layout.rows - 1)
    horizontal.field.min = String(1 - b.layout.columns - zero)
    horizontal.field.max = String(a.layout.columns - 1 - zero)
    if (followMatch && match) {
      const target = matchOffset(a.layout, b.layout, match)
      setOffsets(target.rows, target.columns)
    } else setOffsets(vertical.read(), horizontal.read())
  }
  place()
  // Keep the row being viewed in place across layout changes and batch boundaries.
  if (view.mode === 'custom') {
    const origin = view.screen((end - view.rowEnd(anchor)) * view.dx, 0)
    view.x = origin.x
    view.y = origin.y
  }
}

function shortNumber(n: bigint, digits = 6) {
  const text = n.toString()
  return text.length > 2 * digits ? text.slice(0, digits) + '…' + text.slice(-digits) : n.toLocaleString('en-US')
}

function statistics(track: Track, suffix: string) {
  const { path } = track
  byId('steps' + suffix).textContent = (path.rows.length - 1).toLocaleString('en-US')
  byId('bits' + suffix).textContent = String(path.peak.toString(track.base).length)
  const peak = byId('peak' + suffix)
  peak.textContent = shortNumber(path.peak, b ? 3 : 6)
  peak.title = 'Inspect peak · ' + path.peak
}

function refresh(first: Sequence, second?: Sequence, reset = true) {
  match = second ? firstCommonRow(first.rows, second.rows) : null
  updateLayout(first, second)
  document.body.classList.toggle('comparing', !!b)
  compare.setAttribute('aria-pressed', String(!!b))
  compare.title = b ? 'Exit comparison' : 'Compare two starting numbers'
  byId('fit').textContent = b ? 'Fit both' : 'Fit path'
  statistics(a, '')
  if (b) {
    statistics(b, '-b')
    byId('name-a').textContent = a.path.rows[0].toString()
    byId('name-b').textContent = b.path.rows[0].toString()
    alignMatch.disabled = !match
    alignMatch.title = match ? 'First shared value at A step ' + match.a + ' and B step ' + match.b
      : 'Continue the sequences to look for a shared value'
  }
  const done = a.path.done && (!b || b.path.done)
  byId('state').textContent = !done ? 'Paused' : !b ? first.stop : rule ? 'Both stopped' : 'Both reached 1'
  const outcomes = byId('outcomes')
  outcomes.hidden = !rule || !second
  if (rule && second) outcomes.textContent = 'A · ' + (first.stop || 'Paused') + ' / B · ' + (second.stop || 'Paused')
  byId('state').classList.toggle('paused', !done)
  byId('controls').classList.toggle('paused', !done)
  byId('more').hidden = done
  if (reset) {
    inspect(null)
    const degrees = view.angle
    view.reset()
    if (degrees) {
      view.angle = degrees
      view.fit()
    }
  } else updateInspector()
  resize()
}

function appendBatch(path: Sequence) {
  // Keep one request bounded even for an unusually wide or non-terminating path.
  path.append(clamp(Math.floor(64_000_000 / path.maxBits), 1, 10_000))
}

function newPath(start: bigint) {
  const path = new Sequence(start, rule ?? acceleration())
  appendBatch(path)
  return path
}

function clearError() {
  input.removeAttribute('aria-invalid')
  inputB.removeAttribute('aria-invalid')
  error.hidden = true
}

function acceleration() {
  return document.querySelector<HTMLInputElement>('input[name=acceleration]:checked')!.value as Acceleration
}

function readStart(field: HTMLInputElement, text: string) {
  try {
    return parseStart(text)
  } catch (e) {
    field.setAttribute('aria-invalid', 'true')
    error.textContent = (field === inputB ? 'B · ' : '') + (e as Error).message
    error.hidden = false
    field.focus()
  }
}

function run(text: string, paired = !!b) {
  clearError()
  const first = readStart(input, text)
  if (!first) return
  const second = paired ? readStart(inputB, inputB.value) : undefined
  if (paired && !second) return
  input.value = first.toString()
  if (second) inputB.value = second.toString()
  for (const field of [input, inputB]) {
    field.blur()
    field.scrollLeft = 0
  }
  followMatch = false
  setOffsets(0, 0)
  // Preserve already computed batches when adding a second path.
  const keep = paired && !b && a.path.rows[0] === first
  refresh(keep ? a.path : newPath(first), second ? newPath(second) : undefined)
}

byId('start-form').onsubmit = event => {
  event.preventDefault()
  run(input.value)
}
input.oninput = inputB.oninput = clearError
compare.onclick = () => {
  if (b) {
    clearError()
    inputB.value = b.path.rows[0].toString()
    refresh(a.path)
  } else {
    run(input.value, true)
    if (b) inputB.select()
  }
}

byId('more').onclick = () => {
  appendBatch(a.path)
  if (b) appendBatch(b.path)
  refresh(a.path, b?.path, false)
}
function inspectPeak(track: Track, canvas: HTMLCanvasElement) {
  showControls(false)
  inspect(track.row + track.path.rows.indexOf(track.path.peak), track === b, true)
  canvas.focus()
}
byId('peak').onclick = () => inspectPeak(a, plot)
byId('peak-b').onclick = () => { if (b) inspectPeak(b, plotB) }
byId('random').onclick = () => run(String(1 + Math.floor(Math.random() * 999_999_999)))
for (const example of document.querySelectorAll<HTMLButtonElement>('.examples button')) {
  example.onclick = () => run(example.textContent!)
}

function updateBaseLabels() {
  const name = base === 2 ? 'Binary' : 'Ternary'
  byId('digits-label').textContent = name
  byId('width-label').textContent = base === 2 ? 'Max bit width' : 'Max digits'
  plot.setAttribute('aria-label', name + ' Collatz path, starting at step zero.')
  plotB.setAttribute('aria-label', name + ' Collatz path B.')
  byId('parity-hint').textContent = base === 2
    ? 'In binary, a black 0 at the end means even. A white 1 means odd.'
    : 'In ternary, count the green 1s in a row. An odd count means the number is odd.'

  const names = base === 2 ? ['Black', 'White'] : ['Red', 'Green', 'Blue']
  for (const legend of document.querySelectorAll('.legend')) {
    const items = [...palettes[base], 'var(--gray)'].map((color, i) => {
      const swatch = document.createElement('i')
      swatch.style.backgroundColor = color
      if (base === 2 && i === 0) swatch.className = 'zero'
      swatch.setAttribute('role', 'img')
      swatch.setAttribute('aria-label', names[i] ?? 'Gray')
      const item = document.createElement('span')
      item.append(swatch, i === base ? 'Empty' : String(i))
      return item
    })
    legend.replaceChildren(...items)
  }
}

for (const option of document.querySelectorAll<HTMLInputElement>('input[name=base]')) {
  const value = option.value === '3' ? 3 : 2
  if (option.checked) base = value
  option.onchange = () => {
    base = value
    updateBaseLabels()
    // Change the representation of the loaded rows, including any continued batches.
    updateLayout(a.path, b?.path)
    statistics(a, '')
    if (b) statistics(b, '-b')
    updateInspector()
    resize()
  }
}

function applyRule(next?: Rule) {
  rule = next
  byId('active-rule').textContent = rule ? 'Custom' : 'Classic'
  document.querySelector<HTMLElement>('.acceleration')!.hidden = !!rule
  document.querySelector<HTMLElement>('.skipped')!.hidden = !!rule
  const fit = view.mode === 'fit'
  followMatch = false
  setOffsets(0, 0)
  refresh(newPath(a.path.rows[0]), b && newPath(b.path.rows[0]))
  if (fit) view.fit()
}

byId('rule-form').onsubmit = event => {
  event.preventDefault()
  const read = (name: string) => BigInt(byId<HTMLInputElement>('rule-' + name).value)
  applyRule({
    d: read('d'), a: read('a'), b: read('b'), c: read('c'),
    invert: byId<HTMLSelectElement>('condition').value === 'no',
  })
}
byId('classic').onclick = () => applyRule()

for (const option of document.querySelectorAll<HTMLInputElement>('input[name=acceleration]')) {
  option.onchange = () => {
    // Recompute the displayed paths without submitting unfinished edits.
    const fit = view.mode === 'fit'
    if (!followMatch) setOffsets(0, 0)
    refresh(newPath(a.path.rows[0]), b && newPath(b.path.rows[0]))
    if (fit) view.fit()
  }
}

function applyShifts() {
  updateLayout(a.path, b?.path)
  resize()
}

includeSkipped.onchange = applyShifts
clearShifts.onclick = () => {
  odd.field.value = even.field.value = '0'
  applyShifts()
}
resetOffset.onclick = () => {
  setOffsets(0, 0)
  moveB()
  inspect(null)
  view.reveal(0, true)
}
alignMatch.onclick = () => {
  if (!b || !match) return
  const target = matchOffset(a.layout, b.layout, match)
  setOffsets(target.rows, target.columns)
  moveB()
  followMatch = true
  inspect(a.row + match.a, false, true)
}

// Use octaves for the sliders so each equal distance doubles the magnification.
function syncSliders() {
  const degrees = String(Number(view.angle.toFixed(2)))
  rotation.value = degrees
  rotation.style.setProperty('--percent', (view.angle + 180) / 3.6 + '%')
  rotation.setAttribute('aria-valuetext', degrees + '°')
  if (document.activeElement !== angle) angle.value = degrees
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
    view.zoom(view.linked || axis === 0 ? size : view.dx, view.linked || axis === 1 ? size : view.dy)
    draw()
  }
})

link.onclick = () => {
  view.linked = !view.linked
  link.setAttribute('aria-pressed', String(view.linked))
  link.replaceChildren(createElement(view.linked ? Link2 : Link2Off), view.linked ? 'Linked' : 'Unlinked')
  if (view.linked && view.mode === 'fit') view.fit()
  else if (view.linked) view.zoom(view.dx, view.dx)
  else if (view.mode === 'fit') view.mode = 'custom'
  draw()
}

function zoom(factor: number) {
  view.zoom(view.dx * factor, view.dy * factor)
  draw()
}
byId('plus').onclick = () => zoom(1.25)
byId('minus').onclick = () => zoom(.8)
function rotate(degrees: number) {
  const anchor = visibleSelection()
  view.rotate(degrees)
  if (anchor !== null) view.reveal(anchor, false, preferB ? b : a)
  draw()
}
rotation.oninput = () => rotate(rotation.valueAsNumber)
angle.oninput = () => {
  if (angle.value && angle.validity.valid) rotate(angle.valueAsNumber)
}
angle.onblur = () => {
  if (!angle.value || !angle.validity.valid) rotate(clamp(angle.valueAsNumber || 0, -180, 180))
  else draw()
}
angle.onkeydown = event => { if (event.key === 'Enter') angle.blur() }
byId('align').onclick = () => { view.align(); draw() }
byId('fit').onclick = () => { view.fit(); draw() }
byId('reset').onclick = () => { view.reset(); draw() }
grid.onchange = draw
values.onchange = () => { view.values = values.checked; resize() }

function jump(last: boolean) {
  const row = last ? view.rows - 1 : 0
  view.reveal(row, true)
  if (selected !== null) inspect(row)
  draw()
}
byId('first').onclick = () => jump(false)
byId('last').onclick = () => jump(true)
byId('previous').onclick = () => moveSelection(-1)
byId('next').onclick = () => moveSelection(1)
byId('close-inspector').onclick = () => inspect(null)
enableGestures(byId('stage'), plotB, view, draw, inspect, (rows, columns) => {
  setOffsets(vertical.read() + rows, horizontal.read() + columns)
  moveB()
})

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
    exportPath(a, view, grid.checked, b)
  } catch (e) {
    byId('notice').textContent = (e as Error).message
    byId('notice').hidden = false
    clearTimeout(noticeTimer)
    noticeTimer = window.setTimeout(() => { byId('notice').hidden = true }, 4000)
  }
}

document.addEventListener('keydown', event => {
  if (guide.open || event.metaKey || event.ctrlKey || event.altKey) return
  if (document.body.classList.contains('rewriting')) return
  if (event.key === 'Escape') {
    if (document.body.classList.contains('open')) showControls(false)
    else if (selected !== null) inspect(null)
    else if (document.body.classList.contains('expanded')) expand()
    return
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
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

setupRewriteView()
updateBaseLabels()
run(input.value)
new ResizeObserver(resize).observe(plot)
window.addEventListener('resize', resize)
document.fonts.ready.then(draw)
