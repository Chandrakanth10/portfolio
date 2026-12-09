import { test } from 'node:test'
import assert from 'node:assert/strict'
import { navigateListener } from '../src/lib/swap.js'
import { titles } from '../src/content/pages.js'

// A link in the fake page, the `place`th in it: `visible` says whether it matches :focus-visible.
const link = (log, href, place, visible = true) => ({
  getAttribute: (name) => (name === 'href' ? href : null),
  matches: (selector) => selector.startsWith('a[href]') && (!selector.includes(':focus-visible') || visible),
  focus: (options) => log.push(`focus ${href} at ${place} ${JSON.stringify(options)}`),
})

// A tag in the fake head, matched by its own selector only.
const tag = (log, tags, selector) => {
  const element = { selector, remove: () => (tags.splice(tags.indexOf(element), 1), log.push(`remove ${selector}`)) }
  return element
}

// A window with the page `page` loaded at `path`, which records in `log`, in order, what the
// swap does: attributes set (+) and removed (-), data-nav, the page drawn, the title, scrolls,
// focus. `links` are the page's links, each an href or [href, visible]; `setLinks` draws new
// ones. `fade` gives it view transitions that wait for `transitions[i].run()`.
function world({ page = 'work', path = page === 'home' ? '/' : `/${page}/`, head = [], links = [], fade = false } = {}) {
  const log = []
  const attributes = new Set()
  const frames = []
  const transitions = []
  const listeners = { pointermove: [], pointerdown: [], load: [] }
  const tags = []
  for (const selector of head) tags.push(tag(log, tags, selector))
  let anchors = []
  const setLinks = (list) => {
    anchors = list.map((item, place) => {
      const [href, visible] = [item].flat()
      return link(log, href, place, visible)
    })
  }
  setLinks(links)
  const root = {
    dataset: {
      set nav(value) {
        log.push(`nav ${value}`)
      },
    },
    setAttribute: (name) => (attributes.add(name), log.push(`+${name}`)),
    removeAttribute: (name) => (attributes.delete(name), log.push(`-${name}`)),
    hasAttribute: (name) => attributes.has(name),
    scrollTop: 0,
  }
  const doc = {
    documentElement: root,
    readyState: 'complete',
    activeElement: null,
    head: {
      querySelectorAll: (selector) => tags.filter((element) => selector.split(',').map((part) => part.trim()).includes(element.selector)),
    },
    querySelectorAll: (selector) => (selector === 'a[href]' ? anchors : []),
    set title(value) {
      log.push(`title ${value}`)
    },
  }
  if (fade) {
    doc.startViewTransition = (update) => {
      let done
      const transition = {
        ready: Promise.resolve(),
        updateCallbackDone: new Promise((resolve) => (done = resolve)),
        run: () => (update(), done()),
      }
      transition.finished = transition.updateCallbackDone
      transitions.push(transition)
      return transition
    }
  }
  const win = {
    document: doc,
    location: { pathname: path },
    navigation: { currentEntry: { id: 'loaded' } },
    scrollY: 0,
    getComputedStyle: () => ({ scrollBehavior: 'auto' }),
    matchMedia: () => ({ matches: true }),
    requestAnimationFrame: (callback) => frames.push(callback),
    addEventListener: (type, callback) => listeners[type].push(callback),
    removeEventListener: (type, callback) => {
      const at = listeners[type].indexOf(callback)
      if (at >= 0) listeners[type].splice(at, 1)
    },
    scrollTo: ({ top }) => {
      log.push(`scrollTo ${top}`)
      win.scrollY = top
    },
  }
  const shown = { current: page }
  const swaps = { current: 0 }
  const draw = (next) => log.push(`draw ${next}`)
  const onNavigate = navigateListener({ win, base: '/', shown, swaps, draw })

  // A navigate event for a link to `url` (or Back or Forward to the entry `id`), with `change`
  // on top. `go()` fires it; when it is intercepted, commits its address and entry as the
  // browser does, and returns the handler's promise.
  let ids = 0
  const navigate = (url, change = {}) => {
    const controller = new AbortController()
    const event = {
      canIntercept: true,
      hashChange: false,
      downloadRequest: null,
      formData: null,
      navigationType: 'push',
      hasUAVisualTransition: false,
      destination: { url: new URL(url, 'https://theckp.com').href, id: change.id ?? `entry${++ids}` },
      signal: controller.signal,
      abort: () => controller.abort(),
      options: null,
      intercept: (options) => (event.options = options),
      scroll: () => log.push('scroll'),
      ...change,
    }
    event.go = () => {
      onNavigate(event)
      if (!event.options) return null
      win.location.pathname = new URL(event.destination.url).pathname
      win.navigation.currentEntry = { id: event.destination.id }
      return event.options.handler()
    }
    return event
  }
  // Runs the frames asked for so far (not those they ask for in turn).
  const frame = () => frames.splice(0).forEach((callback) => callback())
  const allFrames = () => {
    while (frames.length) frame()
  }
  return { log, win, doc, root, shown, listeners, tags, transitions, navigate, frame, allFrames, anchors: () => anchors, setLinks }
}

const at = (log, entry) => {
  const index = log.indexOf(entry)
  assert.ok(index >= 0, `${entry} is not in ${JSON.stringify(log)}`)
  return index
}

test('a swap sets data-swap, then draws the page, then names it, then scrolls', async () => {
  const w = world({ page: 'work' })
  await w.navigate('/research/').go()
  const order = ['+data-swap', 'draw research', `title ${titles.research}`, 'scroll'].map((entry) => at(w.log, entry))
  assert.deepEqual(order, [...order].sort((a, b) => a - b), JSON.stringify(w.log))
  assert.equal(w.shown.current, 'research')
  w.allFrames()
  assert.equal(w.root.hasAttribute('data-swap'), false)
})

test('a swap to the page already shown draws nothing and still scrolls', async () => {
  const w = world({ page: 'work' })
  await w.navigate('/work/').go()
  assert.equal(w.log.filter((entry) => entry.startsWith('draw') || entry.startsWith('title')).length, 0, JSON.stringify(w.log))
  assert.ok(w.log.includes('scroll'))
  assert.equal(w.root.hasAttribute('data-still'), false)
})

test('a page loaded at an address that is not a page is left to the browser', () => {
  const w = world({ page: 'work', path: '/work/index.html' })
  assert.equal(w.navigate('/media/').go(), null)
  assert.deepEqual(w.log, [])
})

test('a swap cut short after its address was committed shows that page, as it stands', async () => {
  const w = world({ page: 'work', fade: true })
  const event = w.navigate('/research/')
  const handled = event.go()
  event.abort()
  w.transitions[0].run()
  await handled
  assert.deepEqual(w.log.filter((entry) => !entry.startsWith('remove')), ['nav none', 'draw research', `title ${titles.research}`, '+data-still'])
  assert.equal(w.shown.current, 'research')
})

test('a swap cut short draws nothing when the address is the page shown', async () => {
  const w = world({ page: 'work', fade: true })
  const event = w.navigate('/research/')
  const handled = event.go()
  event.abort()
  w.win.location.pathname = '/work/'
  w.transitions[0].run()
  await handled
  assert.deepEqual(w.log, [])
})

test('a swap cut short by a later swap leaves the drawing to that one', async () => {
  const w = world({ page: 'work', fade: true })
  const first = w.navigate('/research/')
  const firstDone = first.go()
  first.abort()
  const second = w.navigate('/media/')
  const secondDone = second.go()
  w.transitions[0].run()
  w.transitions[1].run()
  await Promise.all([firstDone, secondDone])
  assert.deepEqual(w.log.filter((entry) => entry.startsWith('draw')), ['draw media'])
})

test('of two overlapping swaps only the later removes data-swap, three frames after it', async () => {
  const w = world({ page: 'work' })
  await w.navigate('/research/').go()
  w.frame()
  await w.navigate('/media/').go()
  w.frame()
  w.frame()
  assert.equal(w.root.hasAttribute('data-swap'), true, 'the first swap removed it')
  w.frame()
  assert.equal(w.root.hasAttribute('data-swap'), false)
  assert.equal(w.log.filter((entry) => entry === '-data-swap').length, 1)
})

test("a swap away from the page loaded removes the home's canonical address and og:url, for good", async () => {
  const head = ['link[rel=canonical]', 'meta[property="og:url"]', 'meta[name="description"]']
  const w = world({ page: 'home', head })
  await w.navigate('/').go()
  assert.equal(w.tags.length, 3, 'a swap to the page loaded removed a tag')
  await w.navigate('/work/').go()
  assert.deepEqual(w.tags.map((element) => element.selector), ['meta[name="description"]'])
  await w.navigate('/').go()
  assert.deepEqual(w.tags.map((element) => element.selector), ['meta[name="description"]'])
})

test('a swap from a page without those tags leaves the head as it is', async () => {
  const w = world({ page: 'work', head: ['meta[name="description"]'] })
  await w.navigate('/media/').go()
  assert.equal(w.tags.length, 1)
  assert.equal(w.log.filter((entry) => entry.startsWith('remove')).length, 0)
})

test('a swap to another page sets data-still until the pointer first moves or presses', async () => {
  for (const type of ['pointermove', 'pointerdown']) {
    const w = world({ page: 'home' })
    await w.navigate('/research/#istas-2025').go()
    assert.equal(w.root.hasAttribute('data-still'), true)
    for (let i = 0; i < 20; i++) await w.navigate(i % 2 ? '/work/' : '/media/').go()
    assert.equal(w.listeners.pointermove.length, 1, 'pointermove listeners after 21 swaps')
    assert.equal(w.listeners.pointerdown.length, 1, 'pointerdown listeners after 21 swaps')
    w.listeners[type][0]()
    assert.equal(w.root.hasAttribute('data-still'), false, type)
    assert.deepEqual([w.listeners.pointermove.length, w.listeners.pointerdown.length], [0, 0], type)
  }
})

test("a link to a row keeps the keyboard's place (focusReset manual); a tab, Back or Forward resets it", () => {
  const w = world({ page: 'home' })
  const cases = [
    ['/media/#cio', {}, 'manual'],
    ['/media/', {}, 'after-transition'],
    ['/media/#cio', { navigationType: 'traverse' }, 'after-transition'],
  ]
  for (const [url, change, focusReset] of cases) {
    const event = w.navigate(url, change)
    event.go()
    assert.equal(event.options.focusReset, focusReset, `${change.navigationType ?? 'push'} ${url}`)
  }
})

test('Back to a page left with the keyboard on a link puts focus back on that link', async () => {
  const links = ['/', '/media/#cio', '/media/#cio', '/media/#pymnts']
  const w = world({ page: 'home', links })
  w.doc.activeElement = w.anchors()[2]
  await w.navigate('/media/#cio').go()
  w.setLinks(links)
  await w.navigate('/', { navigationType: 'traverse', id: 'loaded' }).go()
  const focus = 'focus /media/#cio at 2 {"preventScroll":true}'
  assert.deepEqual(w.log.filter((entry) => entry.startsWith('focus')), [focus])
  assert.ok(at(w.log, focus) > at(w.log, 'draw home'), 'focus comes before the page is drawn')
})

test('Back puts no focus back after a link clicked with the mouse, or one that is gone', async () => {
  const w = world({ page: 'home', links: ['/', ['/media/#cio', false]] })
  w.doc.activeElement = w.anchors()[1]
  await w.navigate('/media/#cio').go()
  w.setLinks(['/', ['/media/#cio', false]])
  await w.navigate('/', { navigationType: 'traverse', id: 'loaded' }).go()
  assert.deepEqual(w.log.filter((entry) => entry.startsWith('focus')), [], 'mouse')

  const v = world({ page: 'home', links: ['/', '/media/#cio'] })
  v.doc.activeElement = v.anchors()[1]
  await v.navigate('/media/#cio').go()
  v.setLinks(['/'])
  await v.navigate('/', { navigationType: 'traverse', id: 'loaded' }).go()
  assert.deepEqual(v.log.filter((entry) => entry.startsWith('focus')), [], 'gone')
})

test('a swap that is not Back or Forward holds its scroll for two frames against a glide', async () => {
  const w = world({ page: 'work' })
  await w.navigate('/research/').go()
  w.win.scrollY = 117
  w.frame()
  assert.equal(w.win.scrollY, 0)
  w.win.scrollY = 40
  w.frame()
  assert.equal(w.win.scrollY, 0)

  const v = world({ page: 'work' })
  await v.navigate('/research/', { navigationType: 'traverse' }).go()
  v.win.scrollY = 300
  v.allFrames()
  assert.equal(v.win.scrollY, 300, 'Back or Forward restores the place on its own')
})
