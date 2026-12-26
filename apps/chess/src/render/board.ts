import type { SquareBoard } from '@kit/render/board'
import { drawCheckered } from '@kit/render/checkered'
import { PALETTE, type Theme } from '@kit/render/palette'
import type { Ctx } from '@kit/render/thread'

export const drawChessBoard = (ctx: Ctx, l: SquareBoard, theme: Theme, flipped: boolean) => drawCheckered(ctx, l, theme, PALETTE[theme].square, flipped ? 'flipped' : 'normal')
