export function Help() {
  return (
    <ul className="rules">
      <li>The bottom row of pockets is yours. Tap one to pick up all its seeds.</li>
      <li>They go one by one into the next pockets, round to the right and back along the top.</li>
      <li>If your last seed makes 2 or 3 in one of their pockets, you take them. If the pocket before it has 2 or 3 as well, you take those too, and so on.</li>
      <li>You can't take every seed they have. If a move would, nothing is taken.</li>
      <li>If their side is empty, you must play a move that gives them seeds, if you can.</li>
      <li>First to 25 seeds wins. 24 each is a draw.</li>
    </ul>
  )
}
