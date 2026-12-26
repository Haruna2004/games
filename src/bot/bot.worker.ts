// Web Worker entry: runs the bot search off the main thread.

import type { Action, View } from '../../shared/game'
import { chooseMove } from './search'
import type { Level } from './search'

export interface BotRequest {
  id: number
  view: View
  level: Level
}

export interface BotReply {
  id: number
  action?: Action
  error?: string
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<BotRequest>) => void) | null
  postMessage: (msg: BotReply) => void
}

ctx.onmessage = (e) => {
  const { id, view, level } = e.data
  try {
    ctx.postMessage({ id, action: chooseMove(view, level) })
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
