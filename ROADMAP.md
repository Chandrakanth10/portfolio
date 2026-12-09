# Roadmap

Work planned for the site, not yet started. Newest entries first.

## Open the site to crawlers and AI agents

Added 2026-12-08. The aim: every search engine, bot and AI agent may read the whole site, and each can find all of it.

- **`robots.txt` that allows everything.** Ship our own file (`public/robots.txt`) with `User-agent: *` and `Allow: /`, naming no bot to keep out, and a `Sitemap:` line. Today the repository has none: theckp.com answers with Cloudflare's managed file, which holds only its content-signals preamble and no rules. Check the Cloudflare zone as well, because its bot settings (blocking AI bots, the managed `robots.txt`, content signals) can turn crawlers away whatever our file says.
- **`sitemap.xml`.** List the five pages (Home, Work, Research, Reviews, Media) with their theckp.com addresses, written at build time so it cannot fall behind the pages. Today `/sitemap.xml` is a 404.
- **`llms.txt`.** A short plain-text guide for language models: who the site is about, what each page holds and its address. Today `/llms.txt` is a 404.

To settle when this is built:

- Whether the GitHub Pages copy under `/portfolio/` gets the same three files or points to theckp.com as the one canonical site.
- Whether the inner pages get a canonical link of their own (only the home has one now).
