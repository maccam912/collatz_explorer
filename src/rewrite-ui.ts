import {
  DEFAULT_REWRITE_RULES, parseRewriteRules, parseRewriteStart, rewriteTrace,
  type RewriteBase, type RewriteRule, type RewriteTrace,
} from './rewrite.ts'
import { renderRewriteRows, rewriteChangeRange } from './rewrite-view.ts'

const LIVE_DELAY = 120
const MAX_STEPS = 2_000

export function setupRewriteView() {
  const panel = document.getElementById('rewrite-view') as HTMLElement
  const form = document.getElementById('rewrite-form') as HTMLFormElement
  const start = document.getElementById('rewrite-start') as HTMLInputElement
  const rules = document.getElementById('rewrite-rules') as HTMLTextAreaElement
  const group = document.getElementById('group-rules') as HTMLInputElement
  const limit = document.getElementById('rewrite-limit') as HTMLInputElement
  const rowsElement = document.getElementById('rewrite-rows') as HTMLElement
  const error = document.getElementById('rewrite-error') as HTMLElement
  const state = document.getElementById('rewrite-state') as HTMLElement
  const position = document.getElementById('rewrite-position') as HTMLElement
  const currentString = document.getElementById('rewrite-current-string') as HTMLElement
  const currentValue = document.getElementById('rewrite-current-value') as HTMLElement
  const previous = document.getElementById('rewrite-previous') as HTMLButtonElement
  const next = document.getElementById('rewrite-next') as HTMLButtonElement
  const first = document.getElementById('rewrite-first') as HTMLButtonElement
  const last = document.getElementById('rewrite-last') as HTMLButtonElement
  const play = document.getElementById('rewrite-play') as HTMLButtonElement
  const speed = document.getElementById('rewrite-speed') as HTMLSelectElement
  const live = document.getElementById('rewrite-live') as HTMLElement
  const ruleList = document.getElementById('rewrite-rule-list') as HTMLElement
  const ruleCount = document.getElementById('rewrite-rule-count') as HTMLElement
  const detailStep = document.getElementById('rewrite-detail-step') as HTMLElement
  const detailRule = document.getElementById('rewrite-detail-rule') as HTMLElement
  const beforeElement = document.getElementById('rewrite-before') as HTMLElement
  const afterElement = document.getElementById('rewrite-after') as HTMLElement
  const matchElement = document.getElementById('rewrite-match') as HTMLElement
  const baseOptions = [...document.querySelectorAll<HTMLInputElement>('input[name=rewrite-base]')]
  let trace: RewriteTrace | undefined
  let parsedRules: RewriteRule[] = []
  let selected = 0
  let scheduled: number | undefined
  let playback: number | undefined
  let playing = false

  function selectedBase(): RewriteBase {
    const option = baseOptions.find(candidate => candidate.checked)
    return option?.value === '3' ? 3 : option?.value === 'mixed' ? 'mixed' : 2
  }

  function formatRule(rule: RewriteRule) {
    return `${rule.from} → ${rule.to || '∅'}`
  }

  function setLive(mode: 'live' | 'pending' | 'error') {
    live.classList.toggle('pending', mode === 'pending')
    live.classList.toggle('error', mode === 'error')
    live.querySelector('span')!.textContent = mode === 'live' ? 'Live' : mode === 'pending' ? 'Updating' : 'Check input'
  }

  function updatePlayButton() {
    play.textContent = playing ? 'Pause' : 'Play'
    play.setAttribute('aria-pressed', String(playing))
    play.setAttribute('aria-label', playing ? 'Pause rewrite playback' : 'Play rewrite trace')
  }

  function stopPlayback() {
    if (playback !== undefined) window.clearInterval(playback)
    playback = undefined
    playing = false
    updatePlayButton()
  }

  function cancelScheduled() {
    if (scheduled !== undefined) window.clearTimeout(scheduled)
    scheduled = undefined
  }

  function renderDiffSide(element: HTMLElement, text: string, startIndex: number, endIndex: number) {
    const fragment = document.createDocumentFragment()
    if (startIndex > 0) fragment.append(document.createTextNode(text.slice(0, startIndex)))
    if (endIndex > startIndex) {
      const changed = document.createElement('span')
      changed.className = 'diff-changed'
      changed.textContent = text.slice(startIndex, endIndex)
      fragment.append(changed)
    }
    if (endIndex < text.length) fragment.append(document.createTextNode(text.slice(endIndex)))
    element.replaceChildren(fragment)
  }

  function renderDetail() {
    const row = trace?.rows[selected]
    if (!row) {
      detailStep.textContent = 'No trace'
      detailRule.textContent = ''
      beforeElement.replaceChildren()
      afterElement.replaceChildren()
      matchElement.textContent = ''
      return
    }
    detailStep.textContent = `Step ${selected}`
    if (!row.rule) {
      detailRule.textContent = 'Starting string'
      renderDiffSide(beforeElement, '—', 0, 0)
      renderDiffSide(afterElement, row.string, 0, 0)
      matchElement.textContent = 'Initial string'
      return
    }
    const change = rewriteChangeRange(row.firstString, row.string)
    detailRule.textContent = `${formatRule(row.rule)}${row.applications > 1 ? ` × ${row.applications}` : ''}`
    renderDiffSide(beforeElement, row.firstString, change?.start ?? 0, change?.beforeEnd ?? 0)
    renderDiffSide(afterElement, row.string, change?.start ?? 0, change?.end ?? 0)
    const match = row.matchIndex === undefined ? '' : `${row.applications > 1 ? 'Last' : 'Rightmost'} match at symbol ${row.matchIndex + 1}`
    const size = change ? ` · −${change.beforeEnd - change.start} +${change.end - change.start} symbols` : ''
    matchElement.textContent = `${match}${size}`
  }

  function renderActivity() {
    const counts = new Map<number, number>()
    if (trace) {
      for (const row of trace.rows) {
        if (row.ruleIndex === undefined) continue
        counts.set(row.ruleIndex, (counts.get(row.ruleIndex) ?? 0) + row.applications)
      }
    }
    ruleCount.textContent = parsedRules.length ? `${counts.size} / ${parsedRules.length} used` : ''
    const fragment = document.createDocumentFragment()
    parsedRules.forEach((rule, index) => {
      const count = counts.get(index) ?? 0
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'rewrite-rule-activity'
      button.dataset.rule = String(index)
      button.disabled = count === 0
      button.setAttribute('aria-label', `${formatRule(rule)}, ${count} applications`)
      button.title = count ? 'Jump to the first application of this rule' : 'This rule is not used in the current trace'
      const label = document.createElement('code')
      label.textContent = formatRule(rule)
      const uses = document.createElement('span')
      uses.textContent = count ? `${count}×` : '—'
      button.append(label, uses)
      fragment.append(button)
    })
    ruleList.replaceChildren(fragment)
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
    previous.disabled = first.disabled = selected === 0
    next.disabled = last.disabled = selected === trace.rows.length - 1
    play.disabled = trace.rows.length < 2
    renderDetail()
    rowsElement.querySelector<HTMLElement>(`[data-row="${selected}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function showError(cause: unknown, field: HTMLElement) {
    field.setAttribute('aria-invalid', 'true')
    trace = undefined
    parsedRules = []
    selected = 0
    rowsElement.replaceChildren()
    error.textContent = (cause as Error).message
    error.hidden = false
    state.textContent = 'Check the start and rules'
    position.textContent = ''
    currentString.textContent = ''
    currentValue.textContent = ''
    previous.disabled = next.disabled = first.disabled = last.disabled = play.disabled = true
    renderActivity()
    renderDetail()
    setLive('error')
  }

  function run(resetSelection = false) {
    cancelScheduled()
    stopPlayback()
    start.removeAttribute('aria-invalid')
    rules.removeAttribute('aria-invalid')
    limit.removeAttribute('aria-invalid')
    let nextRules: RewriteRule[]
    try {
      nextRules = parseRewriteRules(rules.value)
    } catch (cause) {
      showError(cause, rules)
      return
    }
    let initial: string
    try {
      initial = parseRewriteStart(start.value, selectedBase())
    } catch (cause) {
      showError(cause, start)
      return
    }
    const maxSteps = limit.valueAsNumber
    if (!Number.isSafeInteger(maxSteps) || maxSteps < 1 || maxSteps > MAX_STEPS) {
      showError(new RangeError(`Step limit must be a whole number from 1 to ${MAX_STEPS}.`), limit)
      return
    }
    try {
      trace = rewriteTrace(initial, nextRules, { group: group.checked, maxSteps })
      parsedRules = nextRules
      if (resetSelection) selected = 0
      error.hidden = true
      setLive('live')
      renderActivity()
      render()
    } catch (cause) {
      showError(cause, start)
    }
  }

  function scheduleRun() {
    stopPlayback()
    cancelScheduled()
    setLive('pending')
    scheduled = window.setTimeout(() => {
      scheduled = undefined
      run()
    }, LIVE_DELAY)
  }

  function select(index: number) {
    if (!trace) return
    selected = Math.max(0, Math.min(index, trace.rows.length - 1))
    if (playing && selected === trace.rows.length - 1) stopPlayback()
    render()
  }

  function playbackTick() {
    if (!trace || selected >= trace.rows.length - 1) {
      stopPlayback()
      render()
      return
    }
    select(selected + 1)
  }

  function restartPlaybackTimer() {
    if (playback !== undefined) window.clearInterval(playback)
    playback = window.setInterval(playbackTick, Number(speed.value))
  }

  function startPlayback() {
    if (!trace || trace.rows.length < 2) return
    if (selected === trace.rows.length - 1) selected = 0
    playing = true
    updatePlayButton()
    render()
    restartPlaybackTimer()
  }

  function setView(mode: 'sequence' | 'rewrite') {
    const rewriting = mode === 'rewrite'
    document.body.classList.toggle('rewriting', rewriting)
    panel.hidden = !rewriting
    if (!rewriting) {
      cancelScheduled()
      stopPlayback()
    } else if (!trace) run(true)
    // Let the sequence controller restore its canvas dimensions when returning.
    window.dispatchEvent(new Event('resize'))
  }

  form.onsubmit = event => {
    event.preventDefault()
    run(true)
  }
  start.oninput = scheduleRun
  rules.oninput = scheduleRun
  limit.oninput = scheduleRun
  for (const option of baseOptions) option.onchange = () => { if (option.checked) run(true) }
  group.onchange = () => run()
  speed.onchange = () => { if (playing) restartPlaybackTimer() }
  document.getElementById('rewrite-reset')!.addEventListener('click', () => {
    rules.value = DEFAULT_REWRITE_RULES
    run(true)
  })
  first.onclick = () => select(0)
  previous.onclick = () => select(selected - 1)
  next.onclick = () => select(selected + 1)
  last.onclick = () => select(trace?.rows.length ?? 1)
  play.onclick = () => {
    if (playing) {
      stopPlayback()
      render()
    } else startPlayback()
  }
  ruleList.onclick = event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-rule]')
    if (!button || !ruleList.contains(button) || !trace) return
    const ruleIndex = Number(button.dataset.rule)
    const row = trace.rows.findIndex(candidate => candidate.ruleIndex === ruleIndex)
    if (row >= 0) select(row)
  }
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
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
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
  updatePlayButton()
  if (document.querySelector<HTMLInputElement>('input[name=view]:checked')?.value === 'rewrite') setView('rewrite')
}
