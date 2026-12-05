import { render } from 'preact'
import '@/src/ui/tokens.css'
import '@/src/ui/components/components.css'
import './popup.css'
import { App } from './App'

render(<App />, document.querySelector('#app')!)
