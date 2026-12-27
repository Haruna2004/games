import { serveBot } from '@kit/table/bot'
import type { Action, View } from '../../shared/game'
import { loadWords } from '../words'
import { chooseMove } from './search'

serveBot<View, Action>(async (v, level) => chooseMove(await loadWords(), v, level))
