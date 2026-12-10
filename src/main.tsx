import { createRoot } from 'react-dom/client'
import '@fontsource/cairo/arabic-400.css'
import '@fontsource/cairo/latin-400.css'
import './style.css'
import { App } from './ui/App'

createRoot(document.getElementById('root')!).render(<App />)
