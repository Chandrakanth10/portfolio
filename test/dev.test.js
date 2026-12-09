import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'http://127.0.0.1:4312'
const privateFile = path.join(root, 'src/content/review-titles.private.js')
// The dev server's pre-bundled dependencies go to a folder of the test's own, not the project's.
const cache = mkdtempSync(path.join(tmpdir(), 'portfolio-dev-'))
let server

before(async () => {
  server = await createServer({
    root,
    cacheDir: cache,
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 4312, strictPort: true },
    // No test runs the page's modules in a browser, so there is nothing to pre-bundle.
    optimizeDeps: { noDiscovery: true },
  })
  await server.listen()
})

after(async () => {
  await server?.close()
  rmSync(cache, { recursive: true, force: true, maxRetries: 5 })
})

// The <section> whose h2 has id="reviews", or null.
const reviewsSection = (html) => {
  const part = html.split('<section').find((piece) => /^[^>]*>\s*<h2\b[^>]*\bid="reviews"/.test(piece))
  return part === undefined ? null : part.split('</section>')[0]
}

// A page drawn with the dev server's modules, the private titles among them when that file is
// there. A failure names only the error's code or name: Vite's error quotes the source it failed
// on, which can be the private titles file, and the test log must never hold it.
const render = async (page) => {
  try {
    const entry = await server.ssrLoadModule('/src/entry-server.jsx')
    return entry.render(page)
  } catch (error) {
    assert.fail(`render failed: ${error?.code ?? error?.name}`)
  }
}

// Nothing between the two: the build writes its inline script after a prerendered #root only.
test('the dev server serves a page with an empty #root and then the source script', async () => {
  const response = await fetch(`${origin}/reviews/`)
  assert.equal(response.status, 200)
  const html = await response.text()
  const page = /<div id="root" data-page="reviews"><\/div>\s*<script type="module" src="\/src\/main\.jsx"><\/script>/.test(html)
  assert.ok(page, 'the page is not an empty #root followed by the /src/main.jsx script')
})

test('the dev server serves the source script', async () => {
  const response = await fetch(`${origin}/src/main.jsx`)
  await response.arrayBuffer()
  assert.equal(response.status, 200)
})

test('an unknown path is a 404 on the dev server', async () => {
  const response = await fetch(`${origin}/nope/`)
  await response.arrayBuffer()
  assert.equal(response.status, 404)
})

// Counts and booleans only: this markup holds the private titles and must never be printed.
test('the server entry renders the Reviews page', async () => {
  const heading = /<h1\b[^>]*>Reviews<\/h1>/.test(await render('reviews'))
  assert.ok(heading, 'the render has no h1 reading Reviews')
})

test(
  'the dev server\'s render lists the private review titles',
  { skip: !existsSync(privateFile) && 'src/content/review-titles.private.js is not on this machine' },
  async () => {
    const section = reviewsSection(await render('reviews'))
    const found = section !== null
    assert.ok(found, 'the render has no section whose h2 has id="reviews"')
    const items = (section.match(/<li\b/g) ?? []).length
    assert.ok(items > 0, `${items} paper-title list items in the reviews section`)
  },
)
