import type { RewriteRow } from './rewrite.ts'

export const REWRITE_CELL_WIDTH = 28
const digitSymbols = new Set('abcefg')

/** Return the changed middle of two strings, including both string endpoints. */
export function rewriteChangeRange(before: string, after: string) {
  if (before === after) return undefined
  let start = 0
  while (start < before.length && start < after.length && before[start] === after[start]) start++
  let beforeEnd = before.length
  let afterEnd = after.length
  while (beforeEnd > start && afterEnd > start && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd--
    afterEnd--
  }
  return { start, beforeEnd, end: afterEnd }
}

/**
 * Choose each row's horizontal offset by maximizing exact digit matches with
 * the preceding row. Marker matches and then the smallest shift break ties.
 */
export function alignmentOffsets(rows: readonly Pick<RewriteRow, 'string'>[]): number[] {
  if (!rows.length) return []
  const offsets = [0]
  for (let i = 1; i < rows.length; i++) {
    const previous = rows[i - 1].string
    const current = rows[i].string
    let bestOffset = 0
    let bestDigits = -1
    let bestMarkers = -1
    for (let offset = -previous.length + 1; offset < current.length; offset++) {
      let digitMatches = 0
      let markerMatches = 0
      const first = Math.max(0, -offset)
      const last = Math.min(previous.length, current.length - offset)
      for (let p = first; p < last; p++) {
        const a = previous[p]
        if (a !== current[p + offset]) continue
        if (digitSymbols.has(a)) digitMatches++
        else markerMatches++
      }
      const closer = Math.abs(offset) < Math.abs(bestOffset)
        || Math.abs(offset) === Math.abs(bestOffset) && offset < bestOffset
      if (digitMatches > bestDigits
        || digitMatches === bestDigits && (markerMatches > bestMarkers
          || markerMatches === bestMarkers && closer)) {
        bestOffset = offset
        bestDigits = digitMatches
        bestMarkers = markerMatches
      }
    }
    offsets.push(offsets[i - 1] + bestOffset)
  }
  const left = Math.min(...offsets)
  const right = Math.max(...offsets.map((offset, i) => offset + rows[i].string.length))
  const shift = -Math.floor((left + right) / 2)
  return offsets.map(offset => offset + shift)
}

/** Render one vertical list of strings; every digit is a vertical dot stack. */
export function renderRewriteRows(container: HTMLElement, rows: readonly RewriteRow[], selected: number) {
  const offsets = alignmentOffsets(rows)
  if (!offsets.length) {
    container.replaceChildren()
    return
  }
  const left = Math.min(...offsets)
  const right = Math.max(...offsets.map((offset, i) => offset + rows[i].string.length))
  const width = Math.max(1, right - left) * REWRITE_CELL_WIDTH
  const document = container.ownerDocument
  const fragment = document.createDocumentFragment()

  rows.forEach((row, index) => {
    const element = document.createElement('div')
    const change = row.rule ? rewriteChangeRange(row.firstString, row.string) : undefined
    element.className = 'rewrite-row' + (index === selected ? ' selected' : '')
    element.dataset.row = String(index)
    element.dataset.string = row.string
    element.dataset.value = row.value.toString()
    element.dataset.applications = String(row.applications)
    if (row.ruleIndex !== undefined) element.dataset.ruleIndex = String(row.ruleIndex)
    if (change) {
      element.dataset.changeStart = String(change.start)
      element.dataset.changeEnd = String(change.end)
    }
    element.tabIndex = 0
    element.setAttribute('role', 'button')
    element.setAttribute('aria-label', `Step ${index}, value ${row.value}, ${row.string}`)
    if (index === selected) element.setAttribute('aria-current', 'step')

    const meta = document.createElement('div')
    meta.className = 'rewrite-row-meta'
    const step = document.createElement('span')
    step.className = 'rewrite-step'
    step.textContent = `Step ${index}`
    const rule = document.createElement('span')
    rule.className = 'rewrite-rule'
    rule.textContent = row.rule
      ? `${row.rule.from} → ${row.rule.to}${row.applications > 1 ? ` × ${row.applications}` : ''}`
      : 'Start'
    const value = document.createElement('output')
    value.className = 'rewrite-value'
    value.textContent = row.value.toString()
    value.setAttribute('aria-label', `Decimal value ${row.value}`)
    meta.append(step, rule, value)

    const stringElement = document.createElement('div')
    stringElement.className = 'rewrite-string'
    stringElement.style.width = `${width}px`
    stringElement.setAttribute('aria-label', row.string)
    for (const [column, symbol] of [...row.string].entries()) {
      const x = (offsets[index] - left + column) * REWRITE_CELL_WIDTH
      const changed = change && (column >= change.start && column < change.end
        || change.start === change.end && column === Math.min(change.start, row.string.length - 1))
      if (symbol === 'c' || symbol === 'd') {
        const marker = document.createElement('span')
        marker.className = 'rewrite-marker' + (changed ? ' changed' : '')
        marker.dataset.symbol = symbol
        marker.style.left = `${x}px`
        marker.textContent = symbol === 'c' ? '◁' : '▷'
        marker.setAttribute('aria-label', symbol === 'c' ? 'Beginning marker' : 'End marker')
        stringElement.append(marker)
        continue
      }

      const base = 'efg'.includes(symbol) ? 3 : 2
      const digit = base === 2 ? (symbol === 'a' ? 0 : 1) : 'efg'.indexOf(symbol)
      const digitElement = document.createElement('span')
      digitElement.className = 'rewrite-digit' + (changed ? ' changed' : '')
      digitElement.dataset.base = String(base)
      digitElement.dataset.digit = String(digit)
      digitElement.style.left = `${x + 8}px`
      digitElement.setAttribute('aria-label', `${base === 2 ? 'Binary' : 'Ternary'} ${digit}`)
      const positions = base === 2 ? ['upper', 'lower'] : ['top', 'middle', 'bottom']
      const lit = base === 2 ? (digit === 0 ? 'lower' : 'upper') : positions[2 - digit]
      for (const position of positions) {
        const dot = document.createElement('i')
        dot.className = `rewrite-dot ${position}${position === lit ? ' lit' : ''}`
        dot.setAttribute('aria-hidden', 'true')
        digitElement.append(dot)
      }
      stringElement.append(digitElement)
    }
    if (change && change.start === change.end) {
      const deletion = document.createElement('span')
      deletion.className = 'rewrite-deletion'
      deletion.style.left = `${(offsets[index] - left + change.start) * REWRITE_CELL_WIDTH + 8}px`
      deletion.textContent = '−'
      deletion.setAttribute('aria-label', 'Deleted rewrite symbols')
      stringElement.append(deletion)
    }
    element.append(meta, stringElement)
    fragment.append(element)
  })
  container.replaceChildren(fragment)
}
