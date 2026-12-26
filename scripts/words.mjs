// Packs the word list into public/patchwords/words-1.bin. Run: node scripts/words.mjs
// Words come from the `word-list` package (MIT), which cleans up atebits/Words (public domain, CC0).
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'word-list'

const words = readFileSync(path, 'utf8').split('\n').filter((w) => /^[a-z]{2,15}$/.test(w)).map((w) => w.toUpperCase()).sort()

// smallest graph: build a trie from sorted words, merging identical endings as each branch closes
const root = { kids: [], end: false }
const seen = new Map()
const id = (n) => (n.id ??= seen.size + 1e6)
const close = (n) => {
  const last = n.kids.at(-1)
  if (!last) return
  close(last.node)
  const key = `${last.node.end}|${last.node.kids.map((k) => `${k.c}${id(k.node)}`).join()}`
  const same = seen.get(key)
  if (same) last.node = same
  else id(last.node), seen.set(key, last.node)
}
let prev = ''
for (const w of words) {
  let i = 0
  while (i < prev.length && prev[i] === w[i]) i++
  let n = root
  for (let k = 0; k < i; k++) n = n.kids.at(-1).node
  close(n)
  for (; i < w.length; i++) {
    const node = { kids: [], end: false }
    n.kids.push({ c: w.charCodeAt(i) - 65, node })
    n = node
  }
  n.end = true
  prev = w
}
close(root)

const out = [0]
const place = (n) => {
  if (n.at !== undefined || !n.kids.length) return
  n.at = out.length
  n.kids.forEach(() => out.push(0))
}
const queue = [root]
place(root)
for (const n of queue)
  n.kids.forEach(({ c, node }, i) => {
    const fresh = node.at === undefined && node.kids.length
    place(node)
    if (fresh) queue.push(node)
    out[n.at + i] = (c | (i === n.kids.length - 1 ? 32 : 0) | (node.end ? 64 : 0) | ((node.at ?? 0) << 7)) >>> 0
  })
out[0] = out.length
writeFileSync(new URL('../public/patchwords/words-1.bin', import.meta.url), new Uint8Array(Uint32Array.from(out).buffer))
console.log(`${words.length} words, ${(out.length * 4 / 1024).toFixed(0)} KB`)
