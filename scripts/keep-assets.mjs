// Run between build and deploy: brings the live site's files along with the new ones.
// Every build names its files afresh, and a deploy drops whatever isn't in it. A phone still
// holding the last page would then ask for files that are gone, and show a bare white page.
// Files stay for 30 days after the last build that used them. assets/files.json is the record.
import { readdirSync, writeFileSync } from 'node:fs'

const LIVE = process.env.LIVE ?? 'https://fabricgames.live'
const DIR = process.env.DIR ?? 'dist/client/assets'
const KEEP_DAYS = 30
const now = Date.now()

const files = Object.fromEntries(readdirSync(DIR).filter((f) => f !== 'files.json').map((f) => [f, now]))
const fresh = Object.keys(files).length

/** @type {Record<string, number>} */
let live
if (process.env.FIRST) {
  // nothing up yet to keep
  writeFileSync(`${DIR}/files.json`, JSON.stringify(files))
  process.exit(0)
}
const r = await fetch(`${LIVE}/assets/files.json`)
if (r.ok) live = await r.json()
else if (r.status === 404) {
  // no record yet: the offline copy's list has nearly everything
  const sw = await (await fetch(`${LIVE}/sw.js`)).text()
  live = Object.fromEntries([...sw.matchAll(/url:"assets\/([^"]+)"/g)].map((m) => [m[1], now]))
} else throw new Error(`Couldn't read the live file list (${r.status}). Not deploying, or old pages would break.`)

const old = Object.entries(live).filter(([f, at]) => /^[\w.-]+$/.test(f) && !files[f] && now - at < KEEP_DAYS * 86_400_000)
for (let i = 0; i < old.length; i += 8)
  await Promise.all(
    old.slice(i, i + 8).map(async ([f, at]) => {
      const res = await fetch(`${LIVE}/assets/${f}`)
      if (res.status === 404) return console.warn(`gone already: ${f}`)
      if (!res.ok) throw new Error(`${f}: ${res.status}`)
      writeFileSync(`${DIR}/${f}`, new Uint8Array(await res.arrayBuffer()))
      files[f] = at
    }),
  )
writeFileSync(`${DIR}/files.json`, JSON.stringify(files))
console.log(`Kept ${Object.keys(files).length - fresh} older files beside ${fresh} new ones`)
