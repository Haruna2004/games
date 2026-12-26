import type { SquareBoard } from '@kit/render/board'
import { drawCheckered } from '@kit/render/checkered'
import type { Theme } from '@kit/render/palette'
import type { Ctx } from '@kit/render/thread'

export const drawCheckersBoard = (ctx: Ctx, l: SquareBoard, theme: Theme) => drawCheckered(ctx, l, theme, theme === 'light' ? [122, 142, 158] : [88, 106, 120], null)
