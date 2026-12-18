import {
  DEFAULT_REWRITE_RULES, parseRewriteRules, parseRewriteStart, rewriteTrace,
  type RewriteBase, type RewriteTrace,
} from './rewrite.ts'
import { renderRewriteRows } from './rewrite-view.ts'

export function setupRewriteView() {
  const panel = document.getElementById('rewrite-view') as HTMLElement
  const form = document.getElementById('rewrite-form') as HTMLFormElement
  const start = document.getElementById('rewrite-start') as HTMLInputElement
  const rules = document.getElementById('rewrite-rules') as HTMLTextAreaElement
  const group = document.getElementById('group-rules') as HTMLInputElement
  const rowsElement = document.getElementById('rewrite-rows') as HTMLElement
  const error = document.getElementById('rewrite-error') as HTMLElement
  const state = document.getElementById('rewrite-state') as HTMLElement
  const position = document.getElementById('rewrite-position') as HTMLElement
  const currentString = document.getElementById('rewrite-current-string') as HTMLElement
  const currentValue = document.getElementById('rewrite-current-value') as HTMLElement
  const previous = document.getElementById('rewrite-previous') as HTMLButtonElement
  const next = document.getElementById('rewrite-next') as HTMLButtonElement
  const baseOptions = [...document.querySelectorAll<HTMLInputElement>('input[name=rewrite-base]')]
  let trace: RewriteTrace | undefined
  let selected = 0

  function selectedBase(): RewriteBase {
    const option = baseOptions.find(candidate => candidate.checked)
    return option?.value === '3' ? 3 : option?.value === 'mixed' ? 'mixed' : 2
  }

  function render() {
    if (!trace) return
    selected = Math.max(0, Math.min(selected, trace.rows.length - 1))
    renderRewriteRows(rowsElement, trace.rows, selected)
    const row = trace.rows[selected]
    position.textContent = `Step ${selected} of ${trace.rows.length - 1}`
    currentString.textContent = row.string
    currentValue.textContent = row.value.toString()
    state.textContent = `${trace.rows.length - 1} displayed ${trace.rows.length === 2 ? 'rewrite' : 'rewrites'} · ${trace.stop}`
    previous.disabled = selected === 0
    next.disabled = selected === trace.rows.length - 1
    rowsElement.querySelector<HTMLElement>(`[data-row="${selected}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function run() {
    try {
      const parsedRules = parseRewriteRules(rules.value)
      const initial = parseRewriteStart(start.value, selectedBase())
      trace = rewriteTrace(initial, parsedRules, { group: group.checked })
      selected = 0
      error.hidden = true
      render()
    } catch (cause) {
      trace = undefined
      rowsElement.replaceChildren()
      error.textContent = (cause as Error).message
      error.hidden = false
      state.textContent = 'Check the start and rules'
      position.textContent = ''
      currentString.textContent = ''
      currentValue.textContent = ''
      previous.disabled = next.disabled = true
    }
  }

  function select(index: number) {
    if (!trace) return
    selected = Math.max(0, Math.min(index, trace.rows.length - 1))
    render()
  }

  function setView(mode: 'sequence' | 'rewrite') {
    const rewriting = mode === 'rewrite'
    document.body.classList.toggle('rewriting', rewriting)
    panel.hidden = !rewriting
    if (rewriting && !trace) run()
    // Let the sequence controller restore its canvas dimensions when returning.
    window.dispatchEvent(new Event('resize'))
  }

  form.onsubmit = event => {
    event.preventDefault()
    run()
  }
  for (const option of baseOptions) option.onchange = () => { if (option.checked) run() }
  group.onchange = run
  document.getElementById('rewrite-reset')!.addEventListener('click', () => {
    rules.value = DEFAULT_REWRITE_RULES
    run()
  })
  previous.onclick = () => select(selected - 1)
  next.onclick = () => select(selected + 1)
  rowsElement.onclick = event => {
    const row = (event.target as Element).closest<HTMLElement>('.rewrite-row')
    if (row && rowsElement.contains(row)) select(Number(row.dataset.row))
  }
  rowsElement.onkeydown = event => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const row = (event.target as Element).closest<HTMLElement>('.rewrite-row')
    if (!row) return
    event.preventDefault()
    select(Number(row.dataset.row))
  }
  panel.onkeydown = event => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
    if (event.key === 'ArrowDown') select(selected + 1)
    else if (event.key === 'ArrowUp') select(selected - 1)
    else if (event.key === 'Home') select(0)
    else if (event.key === 'End') select(trace?.rows.length ?? 1)
    else return
    event.preventDefault()
  }
  for (const option of document.querySelectorAll<HTMLInputElement>('input[name=view]')) {
    option.onchange = () => { if (option.checked) setView(option.value as 'sequence' | 'rewrite') }
  }
  if (document.querySelector<HTMLInputElement>('input[name=view]:checked')?.value === 'rewrite') setView('rewrite')
}
