import { serveBot } from '@kit/table/bot'
import type { Action, View } from '../../shared/game'
import { chooseLine } from './choose'

serveBot<View, Action>((v, level) => chooseLine(v, level))
