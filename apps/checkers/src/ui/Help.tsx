export function Help() {
  return (
    <ul className="rules">
      <li>Take all of the other side's pieces, or leave them with no move.</li>
      <li>Pieces move diagonally forward, one square.</li>
      <li>Jump over a piece to take it. If you can jump, you must. The ones that can are lit up.</li>
      <li>Keep jumping with the same piece for as long as you can.</li>
      <li>Reach the far side and your piece becomes a king. That ends your turn. Kings go backwards too.</li>
      <li>It's a draw after 40 turns each with no jump and no ordinary piece moving, or if the same position comes up three times.</li>
      <li>Online you get 90 seconds a move. Run out and you lose.</li>
      <li>Red starts. You swap sides every game.</li>
    </ul>
  )
}
