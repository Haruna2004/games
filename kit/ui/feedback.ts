// "Ask for a game" and feedback. Plain DOM, so the hub, the React games and Fabricman all open the same box.
import { h } from '../lib/dom'
import { FEEDBACK_MAX, cleanFeedback, type Feedback, type FeedbackKind } from '../shared/feedback'
import type { GameId } from '../shared/games'
import './feedback.css'

const KINDS: Record<FeedbackKind, { label: string; ask: string }> = {
  game: { label: 'Ask for a game', ask: 'Which game should I make next?' },
  idea: { label: 'Idea', ask: 'What would make it better?' },
  problem: { label: 'Problem', ask: 'What went wrong?' },
}

let draft = '' // closing by accident doesn't lose your words

export function openFeedback(from: GameId | null, kind: FeedbackKind = from ? 'idea' : 'game') {
  if (document.querySelector('.feedback')) return
  const text = h('textarea', { className: 'feedback-text', rows: 4, maxLength: FEEDBACK_MAX, value: draft, oninput: () => ((draft = text.value), refresh()) })
  const note = h('p', { className: 'feedback-note', role: 'status' })
  const tabs = (Object.keys(KINDS) as FeedbackKind[]).map((k) => {
    const b = h('button', { type: 'button', role: 'radio', className: 'feedback-kind', onclick: () => ((kind = k), refresh()) }, KINDS[k].label)
    return [k, b] as const
  })
  const send = h('button', { type: 'submit', className: 'feedback-btn is-main' }, 'Send')
  const cancel = h('button', { type: 'button', className: 'feedback-btn', onclick: () => box.close() }, 'Close')
  const title = h('h2', { id: 'feedback-title' }, 'Send a note')
  const kinds = h('div', { className: 'feedback-kinds', role: 'radiogroup' }, ...tabs.map(([, b]) => b))
  kinds.setAttribute('aria-label', 'What kind')
  const form = h('form', { onsubmit: submit }, title, kinds, text, note, h('div', { className: 'feedback-row' }, cancel, send))
  const box = h('dialog', { className: 'feedback linen-panel', onclose: () => box.remove(), onclick: (e: MouseEvent) => void (e.target === box && box.close()) }, form)
  box.setAttribute('aria-labelledby', 'feedback-title')
  // the game behind has its own keys (undo, arrows, space): typing isn't for it
  for (const type of ['keydown', 'keyup']) box.addEventListener(type, (e) => e.stopPropagation())

  function refresh(busy = false) {
    for (const [k, b] of tabs) b.setAttribute('aria-checked', String(k === kind))
    text.placeholder = KINDS[kind].ask
    text.setAttribute('aria-label', KINDS[kind].ask)
    send.disabled = busy || cleanFeedback(text.value).length < 2
    send.textContent = busy ? 'Sending…' : 'Send'
    if (!busy) note.textContent = 'No name goes with it.'
  }

  async function submit(e: Event) {
    e.preventDefault()
    if (send.disabled) return
    refresh(true)
    let status = 0
    try {
      const body: Feedback = { kind, text: cleanFeedback(text.value), from }
      status = (await fetch('/api/feedback', { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(12_000) })).status
    } catch {
      // offline or too slow
    }
    refresh()
    if (status === 204) {
      draft = ''
      form.replaceChildren(h('h2', { id: 'feedback-title' }, 'Got it. Thank you!'), h('p', { className: 'feedback-note', role: 'status' }, kind === 'game' ? "It's on the list." : 'It helps.'), h('button', { type: 'button', className: 'feedback-btn is-main', onclick: () => box.close() }, 'Done'))
      form.querySelector('button')!.focus()
    } else note.textContent = status === 429 ? "That's a lot of notes. Try again in a minute." : navigator.onLine ? "That didn't send. Try again." : "You're offline. Your words are kept for when you're back."
  }

  refresh()
  document.body.append(box)
  box.showModal()
  text.focus()
}
