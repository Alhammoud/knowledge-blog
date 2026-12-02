# دفتر المعرفة · The Knowledge Notebook · Das Wissensheft

An Arabic-first, independent personal knowledge blog for Zohir Alhammoud. Built with **Astro 7, TypeScript, Content Collections, Markdown, and MDX**, with static output suitable for GitHub Pages or any static host.

Arabic `/ar/` is the primary edition; English `/en/` and German `/de/` have complete interfaces. At the configured GitHub project URL these routes are prefixed with `/knowledge-blog`.

## Start locally

Requires Node.js 24 and npm. No API keys, database, paid CMS, or backend.

```sh
npm ci
npm run dev
```

Open `http://localhost:4321/knowledge-blog/ar/`.

Four **unapproved sample drafts** are included. They do not appear in production. To review their layouts locally:

```sh
npm run dev:drafts
```

The local preview has a draft banner and `noindex`. Public search and RSS still exclude drafts. Production builds reject `PREVIEW_DRAFTS=1`.

## Features

- Arabic RTL and English/German LTR; self-hosted Amiri, Noto Sans Arabic, Source Serif 4, and Inter.
- Editorial homepage, article archive, categories, localized tags, author, and about pages.
- Article contents, approximate reading time, references, related reading, linked or independent translations.
- Client-side full-text search with Arabic diacritic normalization and language/category isolation.
- Persistent light/dark theme, responsive layouts, keyboard navigation, print styles, reduced-motion support.
- Language-specific RSS, canonical URLs, hreflang, JSON-LD, social cards, sitemap, robots, sharing.
- Draft-by-default publishing, exact-content approval records, future-date exclusion, and GitHub Actions validation/deployment.

## Publish from ChatGPT

Use **جهّز المقال** to check sources and prepare a Markdown draft with a permanent review link. **انشر** authorizes that reviewed commit through the connected GitHub account. The owner can approve all writing. A registered self-publishing guest can independently publish their own articles from a fork. The public GitHub draft is visible before the website is updated.

The [Arabic guide and project instructions](docs/PUBLISHING.ar.md) and [English publishing guide](docs/PUBLISHING.md) cover both commands, read-only connections, and author onboarding. For first-time activation, follow the [publisher setup](docs/DEPLOYMENT.md#editorial-publisher).

## Validation

```sh
npm run format:check
npm run validate              # types, schema, approval checks, unit tests, build, static-output checks
npx playwright install chromium
npm run test:e2e              # desktop/mobile, all locales, themes, accessibility, search errors
npm run test:integration      # isolated published fixtures; never mutates real source drafts
```

On systems with an existing Chromium installation, set `PLAYWRIGHT_EXECUTABLE_PATH` to its executable path. CI installs the matching Playwright browser automatically.

## Customize and migrate

- Identity, UI copy, categories: `src/lib/site.ts`.
- Visual design: `src/styles/global.css`.
- Articles: `src/content/articles/{ar,en,de}/`.
- Approval records: `editorial/approvals.json`.
- Site origin/base: `astro.config.mjs`, overridden with `SITE_URL` and `BASE_PATH`.
- For a custom domain, use `SITE_URL=https://your-domain.example` and `BASE_PATH=/`, configure DNS/Pages, and add your domain to `public/CNAME` if needed. Set matching repository Actions variables.
- `npm run build` produces `dist/`; upload that folder to any static web host. No vendor-specific runtime is required.

See [architecture](docs/ARCHITECTURE.md), [deployment](docs/DEPLOYMENT.md), and [validation report](docs/VALIDATION.md).

## License

Site code and included sample writing: [MIT](LICENSE). Font packages retain their SIL Open Font License terms; notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Future original articles remain the author's copyright unless explicitly licensed otherwise. No analytics, advertisements, cookie banner, or paid service is bundled.
