import { rules as chess, type Action as ChessAction, type State as ChessState, type View as ChessView } from '../../apps/chess/shared/game'
import { rules as ludo, type Action as LudoAction, type State as LudoState, type View as LudoView } from '../../apps/ludo/shared/game'
import { hasWords, rules as scribble, setWords, type Action as WordAction, type State as WordState, type View as WordView } from '../../apps/scribble/shared/game'
import { WORDS_URL, readWords } from '../../apps/scribble/shared/words'
import { rules as checkers, type Action as CheckersAction, type State as CheckersState, type View as CheckersView } from '../../apps/checkers/shared/game'
import { rules as snakes, type Action as SnakesAction, type State as SnakesState, type View as SnakesView } from '../../apps/snakes/shared/game'
import { rules as tictactoe, type Action as TictactoeAction, type State as TictactoeState, type View as TictactoeView } from '../../apps/tictactoe/shared/game'
import { rules as dots, type Action as DotsAction, type State as DotsState, type View as DotsView } from '../../apps/dots/shared/game'
import { rules as ayo, type Action as AyoAction, type State as AyoState, type View as AyoView } from '../../apps/ayo/shared/game'
import { rules as knowme, type Action as KnowmeAction, type State as KnowmeState, type View as KnowmeView } from '../../apps/knowme/shared/game'
import { rules as memory, type Action as MemoryAction, type State as MemoryState, type View as MemoryView } from '../../apps/memory/shared/game'
import { rules as jigsaw, type Action as JigsawAction, type State as JigsawState, type View as JigsawView } from '../../apps/jigsaw/shared/game'
import { rules as chalk, type Action as ChalkAction, type State as ChalkState, type View as ChalkView } from '../../apps/chalk/shared/game'
import { rules as needle, type Action as NeedleAction, type State as NeedleState, type View as NeedleView } from '../../apps/needle/shared/game'
import { TableRoom } from './room'

export class LudoRoom extends TableRoom<LudoState, LudoAction, LudoView> {
  rules = ludo
  game = 'ludo' as const
}

export class ChessRoom extends TableRoom<ChessState, ChessAction, ChessView> {
  rules = chess
  game = 'chess' as const
}

export class ScribbleRoom extends TableRoom<WordState, WordAction, WordView> {
  rules = scribble
  game = 'scribble' as const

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

export class DotsRoom extends TableRoom<DotsState, DotsAction, DotsView> {
  rules = dots
  game = 'dots' as const
}

export class AyoRoom extends TableRoom<AyoState, AyoAction, AyoView> {
  rules = ayo
  game = 'ayo' as const
}

export class KnowmeRoom extends TableRoom<KnowmeState, KnowmeAction, KnowmeView> {
  rules = knowme
  game = 'knowme' as const
}

export class MemoryRoom extends TableRoom<MemoryState, MemoryAction, MemoryView> {
  rules = memory
  game = 'memory' as const
}

export class JigsawRoom extends TableRoom<JigsawState, JigsawAction, JigsawView> {
  rules = jigsaw
  game = 'jigsaw' as const
}

export class ChalkRoom extends TableRoom<ChalkState, ChalkAction, ChalkView> {
  rules = chalk
  game = 'chalk' as const
}

export class NeedleRoom extends TableRoom<NeedleState, NeedleAction, NeedleView> {
  rules = needle
  game = 'needle' as const
}
