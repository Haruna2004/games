import type { ReactNode } from 'react'
import { SCENES, SCENE_IDS, type SceneId } from './scenes'
import './Chooser.css'

/** Every picture there is. `note` says how far you got with one; `head` goes on top. */
export function Chooser({ disabled, onPick, note, head, thumb }: { disabled?: boolean; onPick: (id: SceneId) => void; note?: (id: SceneId) => string | null; head?: ReactNode; thumb?: (id: SceneId) => ReactNode }) {
  return (
    <div className="chooser">
      {head}
      <div className="chooser-grid">
        {SCENE_IDS.map((id) => (
          <button key={id} type="button" className="chooser-pic" disabled={disabled} data-pic={id} onClick={() => onPick(id)}>
            {thumb?.(id) ?? <img src={`/pictures/${id}-small.webp`} alt="" draggable={false} />}
            <span>{SCENES[id].name}</span>
            {note?.(id) && <small>{note(id)}</small>}
          </button>
        ))}
      </div>
    </div>
  )
}
