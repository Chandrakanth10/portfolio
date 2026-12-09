import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { titles } from '../src/content/pages.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const tmp = mkdtempSync(path.join(tmpdir(), 'portfolio-build-'))

// The site's two real builds: the base the live site uses, and the GitHub Pages copy's.
const builds = [
  { base: '/', dir: path.join(tmp, 'a'), args: [] },
  { base: '/portfolio/', dir: path.join(tmp, 'b'), args: ['--base=/portfolio/'] },
]

const pages = ['index.html', 'work/index.html', 'research/index.html', 'reviews/index.html', 'media/index.html']
const fontNames = [/^ibm-plex-mono-latin-400-normal-[\w-]+\.woff2$/, /^ibm-plex-mono-latin-500-normal-[\w-]+\.woff2$/]

// Each page's file, the h1 it is prerendered with, and the five tabs as [label, path under the base].
const pageFiles = { home: 'index.html', work: 'work/index.html', research: 'research/index.html', reviews: 'reviews/index.html', media: 'media/index.html' }
const headings = { home: 'Chandrakanth Puligundla', work: 'Work', research: 'Research', reviews: 'Reviews', media: 'Media' }
const tabs = [['Home', ''], ['Work', 'work/'], ['Research', 'research/'], ['Reviews', 'reviews/'], ['Media', 'media/']]
const publicFiles = ['favicon.svg', 'og.png', 'ibm-plex-mono-license.txt']
const privateFile = path.join(root, 'src/content/review-titles.private.js')
// The inline script found after #root in each page of both builds; one, if all are the same.
const inlineScripts = new Set()

// One build; resolves with its exit code. Its output is never printed: a failed build's message
// can quote the files it read.
const run = (build) => new Promise((resolve) => {
  const child = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', ...build.args, '--outDir', build.dir, '--emptyOutDir'],
    { cwd: root, stdio: 'ignore' },
  )
  child.on('error', () => resolve(1))
  child.on('close', (code, signal) => resolve(code ?? signal))
})

// Both at once, as two builds can run side by side (the owner's and a deploy, say).
before(async () => {
  await Promise.all(builds.map(async (build) => { build.status = await run(build) }))
})

after(() => rmSync(tmp, { recursive: true, force: true }))

const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))

const assetFonts = (dir) => readdirSync(path.join(dir, 'assets')).filter((name) => /\.(woff2?|ttf|otf|eot)$/.test(name))

// What a page's #root holds: from its opening tag to the </div> that closes it, or null.
const rootOf = (html, page) => {
  const open = `<div id="root" data-page="${page}">`
  const start = html.indexOf(open)
  if (start < 0) return null
  const tags = /<\/?div\b[^>]*>/g
  tags.lastIndex = start + open.length
  let depth = 1
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[0].startsWith('</') ? -1 : 1
    if (!depth) return html.slice(start + open.length, tag.index)
  }
  return null
}

// The inline script written right after a page's #root (vite.config.js), or null.
const scriptAfterRoot = (html, page) => {
  const inner = rootOf(html, page)
  if (inner === null) return null
  const open = `<div id="root" data-page="${page}">`
  const rest = html.slice(html.indexOf(open) + open.length + inner.length + '</div>'.length)
  return rest.match(/^<script>([\s\S]*?)<\/script>/)?.[1] ?? null
}

// The <section> whose h2 has id="reviews", or null.
const reviewsSection = (html) => {
  const part = html.split('<section').find((piece) => /^[^>]*>\s*<h2\b[^>]*\bid="reviews"/.test(piece))
  return part === undefined ? null : part.split('</section>')[0]
}

// Every href and src value in a file, and those that point into the site (not a #fragment,
// a data: URI, another scheme or another host).
const references = (html) => [...html.matchAll(/(?<![\w-])(?:href|src)\s*=\s*"([^"]*)"/g)].map(([, value]) => value)
const inSite = (value) => !/^(#|data:|[a-z][a-z\d+.-]*:|\/\/)/i.test(value)

// Every string in the private titles module (venue → groups → titles), or null without it. A
// failed import names only its code or name: the error's message can quote the file.
const strings = (value) => (typeof value === 'string' ? [value] : Object.values(value ?? {}).flatMap(strings))
const privateTitles = async () => {
  if (!existsSync(privateFile)) return null
  try {
    return strings((await import(pathToFileURL(privateFile).href)).default)
  } catch (error) {
    assert.fail(`the private titles file did not load: ${error?.code ?? error?.name}`)
  }
}
// A title as it could be written in HTML or inside a JS string.
const forms = (title) => [
  title,
  title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#x27;'),
  JSON.stringify(title).slice(1, -1),
]

// The attributes of one tag, as an object; an attribute with no value is ''.
const attributes = (tag) => Object.fromEntries(
  [...tag.replace(/^<\w+|\/?>$/g, '').matchAll(/([\w-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)]
    .map(([, name, value = '']) => [name.toLowerCase(), value.replace(/^["']|["']$/g, '')]),
)

for (const build of builds) {
  const { base, dir } = build

  test(`base ${base}: the build exits 0`, () => {
    assert.equal(build.status, 0, `the build failed; run \`npm run build${build.args.map((arg) => ` -- ${arg}`).join('')}\` to see why`)
  })

  test(`base ${base}: no file names Google Fonts`, () => {
    for (const file of filesIn(dir)) {
      const content = readFileSync(path.join(dir, file))
      for (const host of ['fonts.googleapis.com', 'fonts.gstatic.com']) {
        assert.ok(!content.includes(host), `${file} names ${host}`)
      }
    }
  })

  test(`base ${base}: assets/ holds the two Plex woff2 files and no other font file`, () => {
    const fonts = assetFonts(dir).sort()
    assert.equal(fonts.length, 2, `font files in assets/: ${fonts.join(', ') || 'none'}`)
    fontNames.forEach((name, i) => assert.match(fonts[i], name))
  })

  test(`base ${base}: the stylesheet names both font files with the base in front`, () => {
    const sheets = readdirSync(path.join(dir, 'assets')).filter((name) => name.endsWith('.css'))
    assert.ok(sheets.length > 0, 'no stylesheet in assets/')
    const css = sheets.map((name) => readFileSync(path.join(dir, 'assets', name), 'utf8')).join('\n')
    for (const font of assetFonts(dir)) {
      assert.ok(css.includes(`url(${base}assets/${font})`) || css.includes(`url("${base}assets/${font}")`),
        `the stylesheet does not name ${base}assets/${font}`)
    }
  })

  for (const page of pages) {
    test(`base ${base}: ${page} preloads both font files`, () => {
      const html = readFileSync(path.join(dir, page), 'utf8')
      const preloads = (html.match(/<link\b[^>]*>/gi) ?? [])
        .map(attributes)
        .filter((link) => link.rel === 'preload' && link.as === 'font')
      assert.equal(preloads.length, 2, `${page} has ${preloads.length} font preloads`)
      for (const link of preloads) {
        assert.equal(link.type, 'font/woff2', `${page}: a font preload's type`)
        assert.ok('crossorigin' in link, `${page}: a font preload has no crossorigin`)
      }
      const expected = assetFonts(dir).map((font) => `${base}assets/${font}`).sort()
      assert.deepEqual(preloads.map((link) => link.href).sort(), expected)
    })
  }

  test(`base ${base}: the font's licence is in the top folder`, () => {
    const licence = path.join(dir, 'ibm-plex-mono-license.txt')
    assert.ok(existsSync(licence), 'ibm-plex-mono-license.txt is missing')
    const text = readFileSync(licence, 'utf8')
    assert.ok(text.startsWith('Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"\n'), 'the licence does not open with IBM\'s copyright line')
    assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/)
  })

  test(`base ${base}: each page's #root holds its h1 and the five tabs`, () => {
    for (const [page, file] of Object.entries(pageFiles)) {
      const inner = rootOf(readFileSync(path.join(dir, file), 'utf8'), page)
      assert.ok(inner !== null, `${file}: no #root with data-page="${page}"`)
      const heading = new RegExp(`<h1\\b[^>]*>${headings[page]}</h1>`).test(inner)
      assert.ok(heading, `${file}: #root has no h1 reading ${headings[page]}`)
      const links = [...inner.matchAll(/(<a\b[^>]*>)([^<]*)<\/a>/g)].map(([, tag, text]) => [text, attributes(tag).href])
      for (const [label, to] of tabs) {
        const found = links.some(([text, href]) => text === label && href === base + to)
        assert.ok(found, `${file}: #root has no ${label} tab to ${base + to}`)
      }
    }
  })

  test(`base ${base}: every address into the site starts with the base, and each asset named is there`, () => {
    for (const file of pages) {
      const values = references(readFileSync(path.join(dir, file), 'utf8')).filter(inSite)
      assert.deepEqual(values.filter((value) => !value.startsWith(base)), [], `${file}: addresses without ${base}`)
      const missing = values
        .filter((value) => value.startsWith(`${base}assets/`))
        .map((value) => value.slice(base.length).split(/[?#]/)[0])
        .filter((asset) => !existsSync(path.join(dir, asset)))
      assert.deepEqual(missing, [], `${file}: names files under assets/ that the build does not hold`)
    }
  })

  test(`base ${base}: each page's <title> is its title`, () => {
    for (const [page, file] of Object.entries(pageFiles)) {
      const title = readFileSync(path.join(dir, file), 'utf8').match(/<title>([^<]*)<\/title>/)?.[1]
      assert.equal(title, titles[page], `${file}: <title>`)
    }
  })

  // A link to a row, on this page or another, lands on it: the prerendered #root holds its id.
  test(`base ${base}: every link to a #row in the site has that row in its page's #root`, () => {
    const roots = Object.fromEntries(Object.entries(pageFiles)
      .map(([page, file]) => [file, rootOf(readFileSync(path.join(dir, file), 'utf8'), page)]))
    const links = pages.flatMap((file) => (readFileSync(path.join(dir, file), 'utf8').match(/<a\b[^>]*>/g) ?? [])
      .map((tag) => attributes(tag).href)
      .filter((href) => href?.includes('#') && (href.startsWith('#') || inSite(href)))
      .map((href) => [file, href]))
    assert.ok(links.length > 0, 'no page links to a #row')
    const missing = links.filter(([file, href]) => {
      const [where, id] = href.split('#')
      const target = where === '' ? file : where.startsWith(base) && `${where.slice(base.length)}index.html`
      return !roots[target]?.includes(` id="${id}"`)
    })
    assert.deepEqual(missing.map(([file, href]) => `${file}: ${href}`), [], 'links to a #row that its page\'s #root does not hold')
  })

  test(`base ${base}: each page has an inline script right after its #root`, () => {
    for (const [page, file] of Object.entries(pageFiles)) {
      const script = scriptAfterRoot(readFileSync(path.join(dir, file), 'utf8'), page)
      assert.ok(script !== null, `${file}: no <script> right after #root`)
      inlineScripts.add(script)
    }
  })

  // The Worker serves /assets/ with a year-long immutable cache: a name must change with its file.
  test(`base ${base}: every file under assets/ has a hashed name`, () => {
    const plain = filesIn(dir).map((file) => file.split(path.sep).join('/'))
      .filter((file) => file.startsWith('assets/') && !/^assets\/[^/]+-[\w-]{8}\.\w+$/.test(file))
    assert.deepEqual(plain, [], 'files under assets/ with no hash in their name')
  })

  // Counts only: a failed assertion prints its operands, and this markup must never be printed.
  test(`base ${base}: the reviews section lists no paper titles`, () => {
    const section = reviewsSection(readFileSync(path.join(dir, 'reviews/index.html'), 'utf8'))
    const found = section !== null
    assert.ok(found, 'reviews/index.html has no section whose h2 has id="reviews"')
    const items = (section.match(/<li\b/g) ?? []).length
    assert.equal(items, 0, 'paper-title list items in the reviews section')
  })

  test(
    `base ${base}: no private review title is in any output file`,
    { skip: !existsSync(privateFile) && 'src/content/review-titles.private.js is not on this machine' },
    async () => {
      const list = (await privateTitles()).filter((title) => title.trim() !== '')
      const known = list.length > 0
      assert.ok(known, 'the private titles file holds no titles to look for')
      const contents = filesIn(dir).map((file) => readFileSync(path.join(dir, file), 'utf8'))
      const found = list.filter((title) => forms(title).some((form) => contents.some((content) => content.includes(form)))).length
      assert.equal(found, 0, 'a private review title is in the build')
    },
  )

  test(`base ${base}: the output is the pages, assets/ and the public files, with no server bundle`, () => {
    const files = filesIn(dir).map((file) => file.split(path.sep).join('/'))
    const stray = files.filter((file) => !pages.includes(file) && !file.startsWith('assets/') && !publicFiles.includes(file))
    assert.deepEqual(stray, [], 'files besides the five pages, assets/ and the public files')
    for (const file of [...pages, ...publicFiles]) assert.ok(files.includes(file), `${file} is missing`)
    const named = new Set(pages.flatMap((file) => references(readFileSync(path.join(dir, file), 'utf8'))
      .filter((value) => value.startsWith(`${base}assets/`) && value.endsWith('.js'))
      .map((value) => value.slice(base.length))))
    const scripts = files.filter((file) => file.startsWith('assets/') && file.endsWith('.js'))
    assert.deepEqual(scripts.sort(), [...named].sort(), 'the .js files under assets/ are not exactly those the pages name')
  })
}

test('the inline script after #root is the same in every page under both bases', () => {
  assert.equal(inlineScripts.size, 1, `${inlineScripts.size} different inline scripts after #root`)
  const [script] = inlineScripts
  assert.match(script, /'--bar-height'/)
  assert.match(script, /\.scrollIntoView\(/)
})

test('the builds leave no dist-ssr in the project', () => {
  assert.ok(!existsSync(path.join(root, 'dist-ssr')), 'dist-ssr is left in the project folder')
})
