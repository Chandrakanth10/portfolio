import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Shell from './components/Shell.jsx'
import Home from './pages/Home.jsx'
import Work from './pages/Work.jsx'
import Research from './pages/Research.jsx'
import Reviews from './pages/Reviews.jsx'
import Media from './pages/Media.jsx'
import { navigateListener } from './lib/swap.js'

const pages = { home: Home, work: Work, research: Research, reviews: Reviews, media: Media }

const App = ({ page: first }) => {
  const [page, setPage] = useState(first)
  // The page on screen, set as it is drawn: the address already names the next page while
  // an earlier swap waits to draw, and this effect's own `page` is the first one.
  const shown = useRef(first)
  const swaps = useRef(0)

  // In a browser with the Navigation API a tab or an in-site link swaps the page under the
  // bar in place (lib/swap.js); elsewhere every link loads its page as before.
  useEffect(() => {
    const navigation = window.navigation
    if (!navigation) return
    const onNavigate = navigateListener({
      win: window,
      base: import.meta.env.BASE_URL,
      shown,
      swaps,
      draw: (next) => flushSync(() => setPage(next)),
    })
    navigation.addEventListener('navigate', onNavigate)
    return () => navigation.removeEventListener('navigate', onNavigate)
  }, [])

  const Page = pages[page] ?? Home
  return (
    <Shell page={page} narrow={page === 'work'}>
      <Page />
    </Shell>
  )
}

export default App
