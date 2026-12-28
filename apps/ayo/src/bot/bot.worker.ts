import { serveBot } from '@kit/table/bot'
import type { Action, View } from '../../shared/game'
import { bestSow } from './search'

serveBot<View, Action>((v, level) => bestSow(v, level))
