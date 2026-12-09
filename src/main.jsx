import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import './index.css'
import App from './App.jsx'

const root = document.getElementById('root')
const app = (
  <StrictMode>
    <App page={root.dataset.page} />
  </StrictMode>
)

if (root.firstElementChild) {
  // A built page: the HTML already holds the page (vite.config.js), and React takes it over.
  hydrateRoot(root, app)
} else {
  // The dev server sends #root empty: draw the page at once, before the browser looks for the
  // address's #fragment, so that a link such as /work/#amazon lands on its row.
  flushSync(() => {
    createRoot(root).render(app)
  })
}
