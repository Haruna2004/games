// Who's in the group, their wins across every game, and what else they could play.
import { GAMES, ONLINE_GAMES, seatsLabel, type OnlineGameId } from '../shared/games'
import type { GroupLink } from '../net/useGroup'
import './GroupPanel.css'

export function GroupPanel({ link, game, onPick }: { link: GroupLink; game: OnlineGameId; onPick: (g: OnlineGameId) => void }) {
  const { group, you } = link
  const here = group.members.filter((m) => m.at).length
  return (
    <>
      {group.title && <h3 className="group-title">{group.title}</h3>}
      <ul className="group-people" aria-label="Your group">
        {group.members.map((m) => (
          <li key={m.id} className={m.at ? undefined : 'is-away'}>
            <span className="group-name">
              {m.name}
              {m.id === you && ' (you)'}
            </span>
            <span className="group-note">{!m.at ? 'Away' : m.at === 'hub' ? 'Picking a game' : ''}</span>
            <strong>{m.wins === 1 ? '1 win' : `${m.wins} wins`}</strong>
          </li>
        ))}
      </ul>
      <div className="divider" aria-hidden>
        <span>play something else together</span>
      </div>
      {group.playing && <p className="group-wait">Finish this round first.</p>}
      <div className="group-games">
        {ONLINE_GAMES.filter((g) => g !== game).map((g) => {
          const tooMany = here > GAMES[g].seats.max
          return (
            <button key={g} type="button" className="choice group-game" disabled={group.playing || tooMany} onClick={() => onPick(g)}>
              <img src={`/${g}/icon.svg`} width={38} height={38} alt="" />
              <span className="choice-text">
                <span className="choice-label">{GAMES[g].name}</span>
                {tooMany && <span className="choice-blurb">Only {seatsLabel(g)}</span>}
              </span>
            </button>
          )
        })}
      </div>
      {!group.playing && <p className="group-wait">Everyone moves with you.</p>}
    </>
  )
}
