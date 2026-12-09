// Which navigations the page swaps in place (App.jsx). Plain functions of their arguments,
// so that they run in Node as well as in the browser.
import { titles } from '../content/pages.js'

// The page at an address: `base` itself is the home, `base` + name + '/' each other page.
export function pageOf(pathname, base) {
  if (pathname === base) return 'home'
  if (!pathname.startsWith(base) || !pathname.endsWith('/')) return null
  const name = pathname.slice(base.length, -1)
  return name !== 'home' && Object.hasOwn(titles, name) ? name : null
}

// The page to swap in for a navigate event, or null to leave the navigation to the browser:
// one it cannot intercept (another origin, a new document on Back), a jump within the page,
// a download, a form, a reload, or an address that is not one of the pages. `from` is the
// address being left: when it is not a page's (such as /work/index.html) the browser loads
// the next page, so that no entry of this document has an address that cannot be swapped back.
export function intercepts(event, base, from) {
  if (!event.canIntercept || event.hashChange || event.downloadRequest != null || event.formData) return null
  if (event.navigationType === 'reload' || !pageOf(from, base)) return null
  return pageOf(new URL(event.destination.url).pathname, base)
}

// How a page swapped in arrives: Back, Forward and a link to a row show it as it stands;
// a tab or a link to a page's top plays the short entrance (index.css).
export const entrance = (navigationType, hash) => (navigationType === 'traverse' || hash ? 'none' : 'tab')
