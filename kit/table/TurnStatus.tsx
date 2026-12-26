// Centre of the control row: turn text, coloured by player. The active label's thread does the rest.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

interface Props {
  /** Thread colour of whoever it's about. */
  tone: number | null
  text: string
}

export function TurnStatus({ tone, text }: Props) {
  const reduce = useReducedMotion() ?? false
  const colour = tone === null ? 'is-none' : `is-p${tone}`

  return (
    <div className="status" role="status" aria-live="polite">
      <span className="status-text-wrap">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={text}
            className={`status-text ${colour}`}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
          >
            {text}
          </motion.span>
        </AnimatePresence>
      </span>
    </div>
  )
}
