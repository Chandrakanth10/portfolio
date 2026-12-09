import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'

const revalidate = 'public, max-age=0, must-revalidate'
const yearLong = 'public, max-age=31536000, immutable'
const hsts = 'max-age=31536000; includeSubDomains'
const etag = '"abc123"'

// Stands in for the Worker's environment: ASSETS answers like Cloudflare's static assets, with
// their default cache header and an ETag, at the status asked for; launch time is in the past.
function makeEnv(status, launchAt = '2026-11-24T05:05:00-08:00') {
  return {
    LAUNCH_AT: launchAt,
    ASSETS: {
      fetch: async () =>
        new Response(status === 304 ? null : 'asset body', {
          status,
          headers: { 'cache-control': revalidate, etag, 'content-type': 'text/javascript' },
        }),
    },
  }
}

const get = (url, env) => worker.fetch(new Request(url), env)

for (const status of [200, 304]) {
  test(`a hashed file under /assets/ with status ${status} is kept for a year`, async () => {
    const response = await get('https://theckp.com/assets/main-abc123.js', makeEnv(status))
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), yearLong)
    assert.equal(response.headers.get('etag'), etag)
    assert.equal(response.headers.get('strict-transport-security'), hsts)
    assert.equal(await response.text(), status === 304 ? '' : 'asset body')
  })
}

test('a missing file under /assets/ keeps the asset cache header', async () => {
  const response = await get('https://theckp.com/assets/missing.js', makeEnv(404))
  assert.equal(response.status, 404)
  assert.equal(response.headers.get('cache-control'), revalidate)
  assert.equal(response.headers.get('strict-transport-security'), hsts)
})

for (const path of ['/', '/work/', '/favicon.svg', '/og.png', '/assetsx/a.js']) {
  test(`${path} keeps the asset cache header`, async () => {
    const response = await get(`https://theckp.com${path}`, makeEnv(200))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), revalidate)
    assert.equal(response.headers.get('etag'), etag)
    assert.equal(response.headers.get('strict-transport-security'), hsts)
  })
}

test('plain HTTP under /assets/ is still sent to HTTPS', async () => {
  const response = await get('http://theckp.com/assets/a.js', makeEnv(200))
  assert.equal(response.status, 301)
  assert.equal(response.headers.get('location'), 'https://theckp.com/assets/a.js')
})

test('before launch, /assets/ still gets the holding page', async () => {
  const response = await get('https://theckp.com/assets/a.js', makeEnv(200, ''))
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('strict-transport-security'), hsts)
  assert.match(await response.text(), /Opening soon\./)
})
