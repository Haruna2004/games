// Online, the thumb's corner is for chatting; the room sits top left as a small tag.
import { ChatIcon } from './icons'
import './ChatButton.css'

export function ChatButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn chat-btn" disabled={disabled} onClick={onClick} aria-label="Chat">
      <ChatIcon size={26} />
    </button>
  )
}

/** Opens the game mode sheet, like the chip does offline. */
export function RoomTag({ code, onClick }: { code: string | null; onClick: () => void }) {
  return (
    <button type="button" className="room-tag" onClick={onClick} aria-label={`${code ? `Room ${code}` : 'Matched online'}. Change game mode`}>
      <small>{code ? 'Room' : 'Online'}</small>
      <span>{code ?? 'Matched'}</span>
    </button>
  )
}
