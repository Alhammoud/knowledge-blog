# Knowledge Blog editing instructions

This is an Arabic-first Astro/TypeScript static publication with English and German editions.

## Publishing boundary

- All newly generated articles and translations MUST start as `status: draft`.
- Never mark an article published, create an approval record, or run `npm run approve` without the owner's explicit editorial approval of that exact article version.
- Approval of infrastructure changes is not approval of example articles.
- Every edit to a published article invalidates its SHA-256 approval. Ask for editorial approval after presenting the revised text; do not silently regenerate its approval.
- Do not weaken the gate in `scripts/editorial-core.mjs`, the public collection filter, or CI to get a draft published.
- MDX is executable code. Only trusted, reviewed components/imports may be used. Prefer Markdown for ChatGPT-generated articles.
- Never put drafts, private source documents, or unpublished media in `public/`; that directory is copied verbatim to the website.
- The repository is public. Draft exclusion from the website does not make repository files private.

## Implementation

- Use Astro Content Collections and static routes. Do not introduce paid dependencies, databases, tracking, or external font requests.
- Use helpers from `src/lib/site.ts` for all internal URLs; preserve the `/knowledge-blog` base path.
- Use CSS logical properties and test Arabic RTL and German/English LTR on mobile.
- Link translations only through matching `translationKey`; an independent article must not claim unrelated hreflang alternates.
- Keep all public discovery surfaces (pages, feeds, sitemap, search, taxonomy, related articles) filtered through the publication gate.
- Run `npm run format`, `npm run validate`, and relevant browser tests. `npm run test:integration` uses a disposable copy and must never approve real source articles.
- Never commit `dist`, `.astro`, local previews, tokens, or test output.

Read `docs/PUBLISHING.md` and `docs/ARCHITECTURE.md` before changing the workflow.
