import { kept } from '@kit/lib/kept'
import type { PatternId } from '../shared/patterns'

/** Fewest slips on each shape. */
export const prefs = kept('needle', { best: {} as Partial<Record<PatternId, number>> })
