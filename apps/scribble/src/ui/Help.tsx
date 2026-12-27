export function Help() {
  return (
    <ul className="rules">
      <li>Make words on the cloth, crossword style. Most points wins.</li>
      <li>Tap a square, then tap your letters in order. Tap the square again to go down instead of across. You can drag letters too. Tap a placed letter to take it back.</li>
      <li>The first word covers the centre. After that, join onto what's there.</li>
      <li>2L and 3L multiply a letter, 2W and 3W the whole word. They count once, when you first cover them.</li>
      <li>Use all seven letters at once for 50 extra points.</li>
      <li>A blank can be any letter, but scores nothing.</li>
      <li>Only words in the word list go down, so a wrong guess never costs you a turn.</li>
      <li>It ends when the bag is empty and someone runs out, or everyone passes twice. Letters you still hold come off your score.</li>
    </ul>
  )
}
