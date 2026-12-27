// A voice note above someone's name: a line of stitches that runs along while it plays. Tap to play or stop.
import { motion, useReducedMotion } from 'motion/react'
import { PlayIcon, StopIcon } from './icons'
import './Voice.css'

const HEIGHTS = [5, 11, 7, 15, 9, 13, 6, 10, 5]

export function VoiceBubble({ seconds, playing, onTap }: { seconds: number; playing: boolean; onTap: () => void }) {
  const reduce = useReducedMotion() ?? false
  return (
    <motion.button
      type="button"
      className={`bubble voice-bubble${playing ? ' is-playing' : ''}`}
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.85, y: -6 }}
      transition={{ type: 'spring', stiffness: 560, damping: 22 }}
      onClick={onTap}
      aria-label={playing ? 'Stop the voice note' : `Play the voice note, ${seconds} seconds`}
      data-silent
    >
      {playing ? <StopIcon /> : <PlayIcon />}
      <span className="voice-bars" aria-hidden>
        {HEIGHTS.map((h, i) => (
          <i key={i} style={{ height: h, animationDelay: `${i * -0.13}s` }} />
        ))}
      </span>
      {seconds}s
    </motion.button>
  )
}
