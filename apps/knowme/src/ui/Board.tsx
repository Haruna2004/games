import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { haptic } from '@kit/lib/sound'
import type { BoardProps } from '@kit/table/def'
import { TableLayout } from '@kit/table/TableLayout'
import { ROUNDS, knew, type Action, type Round, type View } from '../../shared/game'
import { QUESTIONS } from '../../shared/questions'
import './Board.css'

type Props = BoardProps<Action, View>

export function Board(p: Props) {
  return (
    <TableLayout opponents={p.opponents} over={p.over || p.cover}>
      {() => <Talk key={p.gameKey} {...p} />}
    </TableLayout>
  )
}

function Talk(p: Props) {
  const { view, nameOf, canAct, act } = p
  const reduce = useReducedMotion() ?? false
  // the answer stays up until you've seen it
  const [read, setRead] = useState(view.log.length)
  const last = view.log.at(-1)
  const reveal = last && view.log.length > read ? last : null
  const mine = view.about === view.seat
  const who = nameOf(view.about)
  const { q, a } = QUESTIONS[view.q]
  const note = view.phase === 'answer'
    ? mine ? 'What would you say?' : `${who} is answering. You guess next.`
    : mine ? `${nameOf(1 - view.about)} is guessing what you said.` : `What did ${who} say?`
  const move = { initial: reduce ? { opacity: 0 } : { opacity: 0, y: 18, rotate: 1 }, animate: { opacity: 1, y: 0, rotate: 0 }, exit: { opacity: 0, transition: { duration: 0.12 } }, transition: { type: 'spring', stiffness: 420, damping: 32 } } as const
  return (
    <div className={`know${p.cover ? ' is-covered' : ''}`}>
      <Progress log={view.log} />
      <AnimatePresence mode="wait" initial={false}>
        {reveal ? (
          <Reveal key={`r${view.log.length}`} round={reveal} {...p} move={move} onNext={view.result ? null : () => setRead(view.log.length)} />
        ) : (
          <motion.section key={`q${view.q}`} className={`know-card linen-panel is-seat-${view.about}`} {...move}>
            <p className="know-about">{mine ? 'About you' : `About ${who}`}</p>
            <h2 className="know-q">{q}</h2>
            <div className="know-options">
              {a.map((text, n) => (
                <button key={n} type="button" className={`know-option${view.said === n ? ' is-said' : ''}`} disabled={!canAct} data-n={n} onClick={() => (haptic(10), act({ t: 'pick', n }))}>
                  {text}
                </button>
              ))}
            </div>
            <p className="know-note" aria-live="polite">{note}</p>
            {mine && view.phase === 'answer' && canAct && view.skips[view.about] > 0 && (
              <button type="button" className="link-btn" onClick={() => act({ t: 'skip' })}>
                Ask me something else ({view.skips[view.about]} left)
              </button>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  )
}

function Reveal({ round, view, nameOf, onNext, move }: Props & { round: Round; onNext: (() => void) | null; move: object }) {
  const { q, a } = QUESTIONS[round.q]
  const [subject, guesser] = [round.about, 1 - round.about]
  const right = knew(round)
  const isMe = (s: number) => nameOf(s) === 'You'
  const them = (s: number) => (isMe(s) ? 'you' : nameOf(s))
  const title = round.said === null ? 'Too slow' : right ? (isMe(guesser) ? 'You know them!' : `${nameOf(guesser)} knows ${them(subject)}!`) : round.guess === null ? 'No guess in time' : 'Not this time'
  return (
    <motion.section className={`know-card linen-panel is-seat-${subject}${right ? ' is-right' : ''}`} {...move} role="status">
      <p className="know-about">{title}</p>
      <h2 className="know-q">{q}</h2>
      <div className="know-options">
        {a.map((text, n) => {
          const marks = [n === round.said && `${nameOf(subject)} said this`, n === round.guess && !right && `${nameOf(guesser)} guessed this`, n === round.guess && right && `${nameOf(guesser)} got it`].filter(Boolean)
          return (
            <div key={n} className={`know-option${n === round.said ? ' is-said' : n === round.guess ? ' is-wrong' : ' is-faded'}`}>
              {text}
              {marks.length > 0 && <small>{marks.join(', ')}</small>}
            </div>
          )
        })}
      </div>
      {onNext && (
        <button type="button" className="btn is-primary know-next" onClick={onNext}>
          {view.turn === view.seat ? 'My turn to answer' : 'Next'}
        </button>
      )}
    </motion.section>
  )
}

/** One stitch a question: green when they knew. */
function Progress({ log }: { log: Round[] }) {
  return (
    <ol className="know-steps" aria-label={`Question ${Math.min(log.length + 1, ROUNDS)} of ${ROUNDS}`}>
      {Array.from({ length: ROUNDS }, (_, i) => (
        <li key={i} className={log[i] ? (knew(log[i]) ? 'is-right' : 'is-wrong') : i === log.length ? 'is-now' : undefined} />
      ))}
    </ol>
  )
}
