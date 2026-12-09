import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { rm, rmdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const entry = (file) => fileURLToPath(new URL(file, import.meta.url))

const privateTitles = entry('./src/content/review-titles.private.js')

// Written right after each prerendered #root, to run before the page is first drawn: the bar's
// height, as Shell sets it, and on a fresh load at a row, a jump there (a reload or Back keeps
// the browser's own place).
const afterRoot = `<script>(() => {
  const bar = document.querySelector('#root header')
  const height = bar.offsetHeight
  document.documentElement.style.setProperty('--bar-height', height <= innerHeight / 4 ? \`\${height}px\` : '0px')
  const row = location.hash && document.getElementById(location.hash.slice(1))
  if (row && performance.getEntriesByType('navigation')[0]?.type === 'navigate') row.scrollIntoView({ block: 'start', behavior: 'instant' })
})()</script>`

// In `vite build`, each page is drawn into its HTML file's #root, so that the bar and the text
// are there before the script runs; main.jsx then takes that HTML over. The pages are built for
// the browser, then src/entry-server.jsx for Node into a folder of this build's own under
// dist-ssr (inside the project, where Node finds react; two builds can run at once), which
// renders them and is then removed, with dist-ssr once no other build is using it.
const prerender = () => ({
  name: 'prerender',
  apply: 'build',
  config: () => ({
    builder: {},
    environments: {
      ssr: {
        build: {
          ssr: 'src/entry-server.jsx',
          outDir: `dist-ssr/${process.pid}-${randomBytes(4).toString('hex')}`,
          copyPublicDir: false,
        },
      },
    },
  }),
  async buildApp(builder) {
    const { client, ssr } = builder.environments
    const root = builder.config.root
    const site = await builder.build(client)
    const serverDir = path.resolve(root, ssr.config.build.outDir)
    try {
      const server = await builder.build(ssr)
      const serverEntry = server.output.find((file) => file.type === 'chunk' && file.isEntry)
      const { render } = await import(pathToFileURL(path.join(serverDir, serverEntry.fileName)).href)
      const outDir = path.resolve(root, client.config.build.outDir)
      for (const file of site.output) {
        if (file.type !== 'asset' || !file.fileName.endsWith('.html')) continue
        const before = String(file.source)
        // A function, so that a `$` in the markup is kept as it is.
        const html = before.replace(/(<div id="root" data-page="(\w+)">)(<\/div>)/, (_, open, page, close) => open + render(page) + close + afterRoot)
        if (html === before) throw new Error(`prerender: ${file.fileName} has no empty #root`)
        await writeFile(path.join(outDir, file.fileName), html)
      }
    } finally {
      await rm(serverDir, { recursive: true, force: true })
      await rmdir(path.dirname(serverDir)).catch((error) => {
        if (error.code !== 'ENOTEMPTY' && error.code !== 'ENOENT') throw error
      })
    }
  },
})

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), prerender()],
  resolve: {
    alias: {
      // The titles of the papers reviewed are private. The dev server reads them from a
      // git-ignored file when it is there; a build never does, so none reach the live site.
      'review-titles': command === 'serve' && existsSync(privateTitles)
        ? privateTitles
        : entry('./src/content/review-titles.empty.js'),
    },
  },
  base: "/",
  // Each page is its own HTML entry, so an unknown path is a 404 and not the home.
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        home: entry('./index.html'),
        work: entry('./work/index.html'),
        research: entry('./research/index.html'),
        reviews: entry('./reviews/index.html'),
        media: entry('./media/index.html'),
      },
    },
  },
}))
