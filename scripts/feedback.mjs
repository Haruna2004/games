// Prints players' notes, newest first. Run: bun run feedback [how many]   (needs Cloudflare access, like deploying)
import { execFileSync } from 'node:child_process'

const n = Math.max(1, Math.min(500, Number(process.argv[2]) || 50))
const out = execFileSync('bunx', ['wrangler', 'd1', 'execute', 'games-feedback', ...(process.argv.includes('--local') ? ['--local', '--persist-to', 'apps/.wrangler/state'] : ['--remote']), '--json', '--command', `SELECT at, kind, page, text FROM feedback ORDER BY id DESC LIMIT ${n}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const notes = JSON.parse(out)[0].results
const kinds = { game: 'Asked for a game', idea: 'Idea', problem: 'Problem' }
// strangers wrote these: keep anything that could steer the terminal out
const plain = (s) => s.replace(/[^\P{C}\n]/gu, '')
for (const f of notes) console.log(`${f.at.slice(0, 16)}  ${kinds[f.kind] ?? f.kind}${f.page ? ` · from ${f.page}` : ''}\n  ${plain(f.text).replaceAll('\n', '\n  ')}\n`)
console.log(notes.length ? `${notes.length} note${notes.length > 1 ? 's' : ''}` : 'No notes yet')
