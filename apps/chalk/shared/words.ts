// Things you can draw. A dash is a space. 14 letters at most.
export const WORDS = `
ant apple axe baby ball balloon banana basket bat beach bear bed bee bell belt bench bicycle bird boat book bottle bowl bread bride bridge broom brush
bucket bus butterfly button cactus cake calendar camel camera candle car carpet carrot castle cat chain chair cheese cherry chicken church circle clock
cloud clown coconut comb computer cow crab crocodile crown cup curtain desert dice dinosaur doctor dog dolphin donkey door dragon dress drum duck eagle
ear egg elephant envelope eye farmer feather fence fire fish flag flower flute football fork fountain fox frog garden ghost giraffe glasses glove goat
grapes grass guitar hammer hand hat headphones heart helicopter helmet horse hospital house ice iron island jacket jug kettle key king kite knife
ladder lamp laptop leaf lemon lighthouse lightning lion lips lizard lobster map mask matches medal mermaid microphone mirror money monkey moon mosque
mosquito mountain mouse mouth mushroom necklace needle nest net nose octopus onion orange owl paint palm panda parachute parrot peacock pencil penguin
piano pig pillow pilot pineapple pirate pizza plane plate potato pumpkin queen rabbit radio rain rainbow ring river robot rocket rope rose ruler
sandals saw scarf school scissors scorpion shark sheep shell ship shirt shoe shower skeleton skirt smile snail snake snowman soap socks spider spoon
square stairs star starfish stool strawberry sun sunglasses swing sword table teacher teapot telephone television tent tiger toilet tomato tooth
toothbrush torch towel tractor train tree triangle trophy trousers trumpet turtle umbrella vase violin volcano waiter wallet watch waterfall watermelon
wedding whale wheel whistle window witch zebra zip agbada akara ayo beads cassava danfo eko-bridge fan fila gele generator jollof-rice kola-nut maize
market mortar okada palm-tree pepper plantain pounded-yam puff-puff suya talking-drum tuk-tuk wheelbarrow yam ice-cream hot-dog traffic-light bus-stop
fried-egg birthday-cake shopping-bag fishing-rod swimming-pool football-boots tennis-racket magic-wand treasure-chest washing-line high-heels bunk-bed
paper-plane sand-castle water-gun
`
  .trim()
  .split(/\s+/)
  .map((w) => w.replace('-', ' '))
