// The swap in place behind App.jsx: its `navigate` listener and what that draws. The window and
// React's part come in as arguments, so that it runs in Node with fakes (test/swap.test.js).
import { titles } from '../content/pages.js'
import { entrance, intercepts, pageOf } from './route.js'

// Runs `then` after `count` animation frames.
const afterFrames = (win, count, then) =>
  count ? win.requestAnimationFrame(() => afterFrames(win, count - 1, then)) : then()

// Only the home's HTML has these, and they name the home's address: they go when the first
// swap shows another page, and are not put back.
const homeTags = 'link[rel=canonical], meta[property="og:url"]'

// The links with the same href as one, in the order of the page.
const namesakes = (doc, href) => [...doc.querySelectorAll('a[href]')].filter((a) => a.getAttribute('href') === href)

// `win` is the window; `base` the site's base path; `shown` and `swaps` refs to the page on
// screen, set as it is drawn (the address already names the next page while an earlier swap
// waits to draw), and to the count of swaps begun; `draw(page)` renders `page` at once.
export function navigateListener({ win, base, shown, swaps, draw }) {
  const doc = win.document
  const root = doc.documentElement

  // html[data-still] holds hover styles off (index.css) until the pointer moves or presses, so
  // that the row a swap brings under a resting pointer is not lit as if pointed at.
  const moved = () => {
    root.removeAttribute('data-still')
    win.removeEventListener('pointermove', moved)
    win.removeEventListener('pointerdown', moved)
  }

  const show = (page, nav) => {
    root.dataset.nav = nav
    draw(page)
    shown.current = page
    doc.title = titles[page]
    for (const tag of doc.head.querySelectorAll(homeTags)) tag.remove()
    if (!root.hasAttribute('data-still')) {
      root.setAttribute('data-still', '')
      win.addEventListener('pointermove', moved)
      win.addEventListener('pointerdown', moved)
    }
  }

  // For each history entry left by a swap, by its id: the link that had keyboard focus (its
  // href and its place among the links with that href), so that Back or Forward to the entry
  // puts the keyboard there again. Only this document swaps back to its entries, so the
  // record lives as long as it does.
  const focusOf = new Map()
  const remember = () => {
    const link = doc.activeElement
    const focus = link?.matches('a[href]:focus-visible')
      ? { href: link.getAttribute('href'), index: namesakes(doc, link.getAttribute('href')).indexOf(link) }
      : null
    focusOf.set(win.navigation.currentEntry.id, focus)
  }

  const handle = async (event, next) => {
    const mine = ++swaps.current
    const same = shown.current === next
    const { hash } = new URL(event.destination.url)

    const swap = () => {
      if (event.signal.aborted) {
        // Cut short (by a stop, or a jump within the page) once its address was committed:
        // unless a later swap is on its way, show the page of the address, as it stands.
        const page = pageOf(win.location.pathname, base)
        if (swaps.current === mine && page && page !== shown.current) show(page, 'none')
        return
      }
      // html[data-swap] turns smooth scrolling off (index.css); reading the style applies it
      // before anything scrolls, so every scroll below is a jump.
      root.setAttribute('data-swap', '')
      void win.getComputedStyle(root).scrollBehavior
      if (!same) show(next, entrance(event.navigationType, hash))
      // To the top, to the #row (which becomes :target), or back where the page stood.
      // Reading the layout makes Chrome scroll there and then.
      event.scroll()
      void root.scrollTop
      if (event.navigationType === 'traverse') {
        const focus = focusOf.get(event.destination.id)
        if (focus) namesakes(doc, focus.href)[focus.index]?.focus({ preventScroll: true })
      } else {
        // A glide still under way (a link within the page) can add one more step after the
        // jump: the next two frames put the page back where the jump left it.
        const top = win.scrollY
        const keep = () => {
          if (Math.abs(win.scrollY - top) >= 1) win.scrollTo({ top, behavior: 'instant' })
        }
        afterFrames(win, 1, keep)
        afterFrames(win, 2, keep)
      }
    }

    // Chrome applies a Back or Forward restore up to two frames late, and only once the
    // page has loaded: the attribute stays three frames, and only the latest swap removes it.
    const release = () => {
      const off = () => afterFrames(win, 3, () => {
        if (swaps.current === mine) root.removeAttribute('data-swap')
      })
      if (doc.readyState === 'complete') off()
      else win.addEventListener('load', off, { once: true })
    }

    let transition
    try {
      const fade =
        !same &&
        doc.startViewTransition &&
        win.matchMedia('(prefers-reduced-motion: no-preference)').matches &&
        !event.hasUAVisualTransition
      if (fade) {
        transition = doc.startViewTransition(swap)
        // A later click skips this transition; its update still runs, and does nothing.
        transition.ready.catch(() => {})
        await transition.updateCallbackDone
      } else {
        swap()
      }
    } finally {
      if (transition) transition.finished.catch(() => {}).then(release)
      else release()
    }
  }

  return (event) => {
    const next = intercepts(event, base, win.location.pathname)
    if (!next) return
    remember()
    // At a #row the browser's own focus reset would put the keyboard back at the top of the
    // page: event.scroll() puts it at the row instead, as a page loaded at the row does.
    const row = new URL(event.destination.url).hash && event.navigationType !== 'traverse'
    event.intercept({ focusReset: row ? 'manual' : 'after-transition', handler: () => handle(event, next) })
  }
}
