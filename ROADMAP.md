# Roadmap

Work planned for the site, not yet started. Newest entries first.

## Open the site to crawlers and AI agents

Added 2026-12-08. The aim: every search engine, bot and AI agent may read the whole site, and each can find all of it.

- **`robots.txt` that allows everything.** Ship our own file (`public/robots.txt`) with `User-agent: *` and `Allow: /`, naming no bot to keep out, and a `Sitemap:` line. Today the repository has none: theckp.com answers with Cloudflare's managed file, which holds only its content-signals preamble and no rules. Check the Cloudflare zone as well, because its bot settings (blocking AI bots, the managed `robots.txt`, content signals) can turn crawlers away whatever our file says.
- **`sitemap.xml`.** List the five pages (Home, Work, Research, Reviews, Media) with their theckp.com addresses, written at build time so it cannot fall behind the pages. Today `/sitemap.xml` is a 404.
- **`llms.txt`.** A short plain-text guide for language models: who the site is about, what each page holds and its address. Today `/llms.txt` is a 404.

To settle when this is built:

- Whether the GitHub Pages copy under `/portfolio/` gets the same three files or points to theckp.com as the one canonical site.
- Whether the inner pages get a canonical link, `og:url` and `og:image` of their own (only the home has them now).

## From the site audit of 2026-12-08

An outside-in audit of theckp.com found no broken link or asset and good lab performance (no layout shift, no long task, content on screen in about 0.3s). These are what it left to do, most useful first. None is started.

- **A real 404 page.** A wrong address (`/nope/`, `/Work/`) answers 404 with an empty body. Add `public/404.html` and set `"not_found_handling": "404-page"` under `assets` in `wrangler.jsonc`.
- **One host.** `www.theckp.com` and the `workers.dev` address serve full copies of the site. Redirect every other host to the same path on `https://theckp.com` in `worker/index.js`, so search engines index one copy.
- **Logos as files.** Thirteen logos (31 KB) are embedded in the script and again in the Work and Media pages, so a first visit downloads them twice. Serve them as hashed files (a lower `assetsInlineLimit` in Vite): the script drops from about 109 KB to about 81 KB compressed.
- **Validators on the pages.** The HTML carries no `ETag` or `Last-Modified`, so a returning visitor downloads each page in full. Find where it is lost (the files under `/assets/` have one).
- **Security headers.** Add `X-Content-Type-Options`, `Referrer-Policy`, frame protection and a content security policy in the Worker, next to HSTS.
- **Small things.** Folder redirects (`/work` to `/work/`) are temporary (307); the PYMNTS link redirects to a newer address and the LinkedIn link to its `www` form; there is no `favicon.ico` or `apple-touch-icon.png`, only the SVG icon.

Left as it is, by choice: the entrance animation ends about a second after the content is drawn, and the "largest contentful paint" figure is recorded when it ends (0.9s to 1.6s in the lab). Shorten the entrance only if that figure starts to matter.

Not yet looked at: Cloudflare's own history (status codes over time, Worker errors, real visitors' web vitals), which needs the Cloudflare API server signed in.
