import { rules as chess, type Action as ChessAction, type State as ChessState, type View as ChessView } from '../../apps/chess/shared/game'
import { rules as ludo, type Action as LudoAction, type State as LudoState, type View as LudoView } from '../../apps/ludo/shared/game'
import { hasWords, rules as patchwords, setWords, type Action as WordAction, type State as WordState, type View as WordView } from '../../apps/patchwords/shared/game'
import { WORDS_URL, readWords } from '../../apps/patchwords/shared/words'
import { rules as checkers, type Action as CheckersAction, type State as CheckersState, type View as CheckersView } from '../../apps/checkers/shared/game'
import { rules as snakes, type Action as SnakesAction, type State as SnakesState, type View as SnakesView } from '../../apps/snakes/shared/game'
import { rules as tictactoe, type Action as TictactoeAction, type State as TictactoeState, type View as TictactoeView } from '../../apps/tictactoe/shared/game'
import { TableRoom } from './room'

export class LudoRoom extends TableRoom<LudoState, LudoAction, LudoView> {
  rules = ludo
  game = 'ludo' as const
}

export class ChessRoom extends TableRoom<ChessState, ChessAction, ChessView> {
  rules = chess
  game = 'chess' as const
}

export class PatchwordsRoom extends TableRoom<WordState, WordAction, WordView> {
  rules = patchwords
  game = 'patchwords' as const

  /** The dictionary is the same file the browser uses. Loaded once per isolate. */
  async prepare() {
    if (hasWords()) return
    const res = await this.env.ASSETS.fetch(new URL(WORDS_URL, 'https://games'))
    if (!res.ok) throw new Error(`No dictionary: ${res.status}`)
    setWords(readWords(await res.arrayBuffer()))
  }
}

export class CheckersRoom extends TableRoom<CheckersState, CheckersAction, CheckersView> {
  rules = checkers
  game = 'checkers' as const
}

export class SnakesRoom extends TableRoom<SnakesState, SnakesAction, SnakesView> {
  rules = snakes
  game = 'snakes' as const
}

export class TictactoeRoom extends TableRoom<TictactoeState, TictactoeAction, TictactoeView> {
  rules = tictactoe
  game = 'tictactoe' as const
}
