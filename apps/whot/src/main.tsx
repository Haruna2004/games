import { boot } from '@kit/boot'
import App from './App'
import { getSettings } from './lib/settings'
import { loadCardFont } from './render/cards'

await loadCardFont() // the card faces are drawn with it
boot('whot', App, getSettings().mode)
