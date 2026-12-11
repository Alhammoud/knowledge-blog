# Knowledge Blog editing instructions

This is an Arabic-first Astro/TypeScript static publication with English and German editions.

## Publishing boundary

- All newly generated articles and translations MUST start as `status: draft`.
- The owner may approve any exact version. A writer listed in editorial/authors.json with selfPublish enabled may approve their own exact Markdown article through the publication workflow. Use their authenticated numeric GitHub ID. Changes to the registry and reassignment of an existing article belong to the owner.
- “جهّز المقال” prepares the selected article and sources as a draft. Return a commit-pinned review link and a short diff. “انشر” is explicit approval only when one final reviewed version is identified. Post /publish followed by that full commit SHA from the approving person's connected account. A read-only connection hands off one Markdown file.
- Recheck material claims against the actual primary sources. Cite the supported clause, add used sources once in references, and resolve unsupported claims with the writer before review. Keep private review in chat until authorized to upload.
- Every change to a published article or its references requires renewed review. Infrastructure work does not approve any article.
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

## WhatsApp channel

- «جهّز نبذة واتساب» selects one published article. From the owner's connected account post `جهّز نبذة واتساب | LANG/URLSLUG` on its GitHub issue or PR. Return the workflow's exact text, public link and destination suffix for review. Resolve an ambiguous article first.
- «انشر النبذة على قناتي» approves only that displayed preview. Post its full approval command from the owner's authenticated account on the same thread. Follow the workflow receipt. A changed destination or version needs a new review. See [the channel test and recovery guide](docs/WHATSAPP.ar.md).
