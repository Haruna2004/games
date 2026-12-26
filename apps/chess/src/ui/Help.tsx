export function Help() {
  return (
    <ul className="rules">
      <li>Trap the other king so it can't escape. That's checkmate, and you win.</li>
      <li>Tap a piece to see where it can go. Tap or drag to move.</li>
      <li>Castle by moving the king two squares towards a rook.</li>
      <li>A pawn that reaches the far side becomes a queen, or any piece you like.</li>
      <li>It's a draw if there are no legal moves, the same position comes up three times, or neither side can win.</li>
      <li>Online you get three minutes a move. Run out and you lose.</li>
      <li>White starts. You swap sides every game.</li>
    </ul>
  )
}
