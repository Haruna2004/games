// Prints players' notes, newest first. Run: bun run feedback [how many]   (needs Cloudflare access, like deploying)
import { execFileSync } from 'node:child_process'

const n = Math.max(1, Math.min(500, Number(process.argv[2]) || 50))
const query = (sql) => JSON.parse(execFileSync('bunx', ['wrangler', 'd1', 'execute', 'games-feedback', ...(process.argv.includes('--local') ? ['--local', '--persist-to', 'apps/.wrangler/state'] : ['--remote']), '--json', '--command', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }))[0].results
const notes = query(`SELECT at, kind, page, text FROM feedback ORDER BY id DESC LIMIT ${n}`)
const kinds = { game: 'Asked for a game', idea: 'Idea', problem: 'Problem' }
// strangers wrote these: keep anything that could steer the terminal out
const plain = (s) => s.replace(/[^\P{C}\n]/gu, '')
for (const f of notes) console.log(`${f.at.slice(0, 16)}  ${kinds[f.kind] ?? f.kind}${f.page ? ` · from ${f.page}` : ''}\n  ${plain(f.text).replaceAll('\n', '\n  ')}\n`)
const reports = query('SELECT at, game, name, why, said FROM player_reports ORDER BY id DESC LIMIT ' + n)
for (const r of reports) console.log(`${r.at.slice(0, 16)}  Reported in ${r.game}: ${plain(r.name)} (${r.why})\n  ${plain(r.said).replaceAll('\n', '\n  ')}\n`)
console.log(notes.length ? `${notes.length} note${notes.length > 1 ? 's' : ''}` : 'No notes yet')
