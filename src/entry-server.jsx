import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import App from './App.jsx'

// A page as HTML, for the build to write into its #root (vite.config.js); main.jsx then
// takes it over. No CSS here: the page's stylesheet comes with its HTML.
export const render = (page) => renderToString(<StrictMode><App page={page} /></StrictMode>)
