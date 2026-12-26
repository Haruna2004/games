import { boot } from '@kit/boot'
import App from './App'
import { getSettings } from './lib/settings'

boot('stitchfour', App, getSettings().mode)
