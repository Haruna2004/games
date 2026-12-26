// Prints the three-day report so far, or an earlier one. Run: bun run stats [how many periods back]   (needs Cloudflare access)
import { execFileSync } from 'node:child_process'
import { periodOf } from '../kit/shared/events.ts'
import { formatReport, reportSql } from '../server/report.ts'

const period = periodOf(Date.now()) - Math.max(0, Math.floor(Number(process.argv[2]) || 0))
const where = process.argv.includes('--local') ? ['--local', '--persist-to', 'apps/.wrangler/state'] : ['--remote']
const out = execFileSync('bunx', ['wrangler', 'd1', 'execute', 'games-feedback', ...where, '--json', '--command', reportSql(period)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
console.log(formatReport(JSON.parse(out)[0].results, period).join('\n\n').replace(/<\/?b>/g, ''))
