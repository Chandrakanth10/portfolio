import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pageOf, intercepts, entrance } from '../src/lib/route.js'
import { titles } from '../src/content/pages.js'

const names = ['home', 'work', 'research', 'reviews', 'media']
const files = { home: 'index.html', work: 'work/index.html', research: 'research/index.html', reviews: 'reviews/index.html', media: 'media/index.html' }

// A navigate event as the browser fires it for a link to `url`, with `change` on top.
const navigate = (url, change = {}) => ({
  canIntercept: true,
  hashChange: false,
  downloadRequest: null,
  formData: null,
  navigationType: 'push',
  destination: { url: new URL(url, 'https://theckp.com').href },
  ...change,
})

test('pageOf names each page under the base /', () => {
  assert.equal(pageOf('/', '/'), 'home')
  for (const name of names.slice(1)) assert.equal(pageOf(`/${name}/`, '/'), name)
})

test('pageOf names each page under the base /portfolio/', () => {
  assert.equal(pageOf('/portfolio/', '/portfolio/'), 'home')
  assert.equal(pageOf('/portfolio/work/', '/portfolio/'), 'work')
  for (const name of names.slice(1)) assert.equal(pageOf(`/portfolio/${name}/`, '/portfolio/'), name)
})

test('pageOf is null for an address that is not a page', () => {
  for (const path of ['/work', '/work/x/', '/nope/', '/og.png', '/assets/a.js', '/portfolio', '/home/', '/toString/', '/constructor/', '/hasOwnProperty/']) {
    assert.equal(pageOf(path, '/'), null, path)
  }
  for (const path of ['/', '/work/', '/portfolio', '/portfolio/home/', '/portfolio/work']) {
    assert.equal(pageOf(path, '/portfolio/'), null, path)
  }
})

test('intercepts swaps a push, a replace and a traverse to a page', () => {
  for (const navigationType of ['push', 'replace', 'traverse']) {
    assert.equal(intercepts(navigate('/work/', { navigationType }), '/', '/'), 'work', navigationType)
    assert.equal(intercepts(navigate('/', { navigationType }), '/', '/work/'), 'home', navigationType)
  }
  assert.equal(intercepts(navigate('/work/#amazon'), '/', '/'), 'work')
  assert.equal(intercepts(navigate('/portfolio/media/'), '/portfolio/', '/portfolio/work/'), 'media')
})

test('intercepts swaps a page in a browser whose navigate event has no downloadRequest', () => {
  const event = navigate('/work/')
  delete event.downloadRequest
  assert.equal(intercepts(event, '/', '/'), 'work')
})

test('intercepts leaves to the browser what it cannot or should not swap', () => {
  const cases = {
    'cannot intercept': navigate('/work/', { canIntercept: false }),
    'hash change': navigate('/work/#education', { hashChange: true }),
    download: navigate('/work/', { downloadRequest: 'work.html' }),
    'download with no name': navigate('/work/', { downloadRequest: '' }),
    form: navigate('/work/', { formData: {} }),
    reload: navigate('/work/', { navigationType: 'reload' }),
    'not a page': navigate('/og.png'),
    'another base': navigate('/work/'),
  }
  for (const [name, event] of Object.entries(cases)) {
    const base = name === 'another base' ? '/portfolio/' : '/'
    assert.equal(intercepts(event, base, base), null, name)
  }
})

test('intercepts leaves to the browser a navigation away from an address that is not a page', () => {
  for (const navigationType of ['push', 'replace', 'traverse']) {
    for (const from of ['/work/index.html', '/index.html', '/WORK/', '/work//']) {
      assert.equal(intercepts(navigate('/media/', { navigationType }), '/', from), null, `${navigationType} from ${from}`)
    }
    for (const from of ['/portfolio/work/index.html', '/portfolio/index.html', '/work/']) {
      assert.equal(intercepts(navigate('/portfolio/media/', { navigationType }), '/portfolio/', from), null, `${navigationType} from ${from}`)
    }
  }
})

test('entrance is short on a tab click and none on Back, Forward or a row', () => {
  assert.equal(entrance('push', ''), 'tab')
  assert.equal(entrance('replace', ''), 'tab')
  assert.equal(entrance('traverse', ''), 'none')
  for (const type of ['push', 'replace', 'traverse']) assert.equal(entrance(type, '#amazon'), 'none', type)
})

test("titles names the five pages, in the order of the tabs, each with the <title> of its HTML file", () => {
  assert.deepEqual(Object.keys(titles), names)
  for (const name of names) {
    const html = readFileSync(new URL(`../${files[name]}`, import.meta.url), 'utf8')
    const title = html.match(/<title>([^<]*)<\/title>/)[1]
    assert.equal(titles[name], title, name)
  }
})

test('route.js, pages.js and swap.js load with no window, document, location or navigation', async () => {
  for (const name of ['window', 'document', 'location', 'navigation']) {
    assert.equal(typeof globalThis[name], 'undefined', `${name} is defined in this Node`)
  }
  // Fresh copies, so their top-level code runs again here, with none of them defined.
  await import('../src/lib/route.js?bare')
  await import('../src/content/pages.js?bare')
  await import('../src/lib/swap.js?bare')
})
