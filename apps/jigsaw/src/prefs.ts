import { kept } from '@kit/lib/kept'

/** `done`: pictures finished, with their size: "cat6". */
export const prefs = kept('jigsaw', { size: 4, done: [] as string[] })
