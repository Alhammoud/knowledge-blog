# Architecture

## Data and rendering

`src/content.config.ts` defines a typed Astro Content Collection loaded from local Markdown/MDX. Content remains portable plain text. Static routes are generated at build time with no server adapter. Public `getArticles()` is the common source for article pages, archives, topics, tags, author pages, related articles, translations, JSON search indexes, and RSS. Sitemap uses the generated route set.

Eligibility requires all of:

1. `status: published`.
2. A valid `publishedAt` at or before build time.
3. An editorial ledger record for the exact normalized file bytes.
4. A nonempty editor and valid nonfuture approval timestamp.

A missing or stale approval for a published article fails validation and the build. Drafts are excluded by default. Local development may deliberately include them with `PREVIEW_DRAFTS=1`; production refuses this flag, and RSS/search always remain public-only.

Approvals establish a repeatable editorial process, not cryptographic editor identity. Repository permissions and required reviews enforce who may change source and approvals. Imported MDX components and assets are outside the article hash and require separate code/editorial review.

## Delegated article publication

The owner controls the author registry on main. A numeric GitHub user ID binds a delegation to an account. Missing authorId resolves to the owner for legacy articles. Guest profiles are generated per language from eligible articles. A publish comment on the submission PR identifies the reviewed commit. The publisher reads a single regular Markdown blob as data and compares the main-branch author and previous bytes before proposing an atomic article and ledger commit. The private App opens a validation PR without a branch bypass. A newer main revision causes a rebuild against its ledger; a changed target requires fresh review. The ledger binds the transformed file to the reviewed SHA and the original approval comment. Credentials are scoped to this repository. Preflight checks token grants, effective branch rules, required CI and the configured Pages URL. The deployed page carries its build commit and approved source hash. The receipt is attached to the original PR only after the public page and a corresponding successful deployment are verified. The read-only recovery workflow prepares an owner-reviewed patch and verifies public output after a separately reviewed merge. See [Publisher operations](PUBLISHER-OPERATIONS.md).

## Routes

| Route under the configured base                         | Purpose                                               |
| ------------------------------------------------------- | ----------------------------------------------------- |
| `/`                                                     | Static redirect and fallback language links to Arabic |
| `/{lang}/`                                              | Editorial homepage                                    |
| `/{lang}/articles/`                                     | Archive                                               |
| `/{lang}/articles/{urlSlug}/`                           | Approved article                                      |
| `/{lang}/categories/`, `/{lang}/categories/{category}/` | Stable localized topics                               |
| `/{lang}/tags/`, `/{lang}/tags/{tag}/`                  | Language-specific tags                                |
| `/{lang}/search/`, `/{lang}/search.json`                | Search UI and public full-text data                   |
| `/{lang}/author/`, `/{lang}/about/`                     | Author and publication                                |
| `/{lang}/rss.xml`                                       | Language-specific summaries feed                      |
| `/404.html`, `/robots.txt`, `/sitemap-index.xml`        | Static hosting and discovery                          |

## Language and SEO

Locale prefixes are explicit; the root chooses Arabic without browser sniffing. `lang` and `dir` are set at document level. CSS logical properties preserve direction. UI copy, category labels, identity, dates, and URL helpers are centralized in `src/lib/site.ts`. RTL code blocks remain LTR. Sources use automatic text direction.

Translation groups require at most one article per language. Hreflang alternates identify only eligible equivalents, including a self-reference. Arabic equivalents receive `x-default`; missing translations are not invented. Language switching from an untranslated article takes the reader to the chosen language homepage. Canonical and sharing URLs include the configured base path. Search and draft previews are noindex. Article metadata includes BlogPosting JSON-LD and publication/update timestamps.

## Search and interactivity

Each locale ships one JSON index of public article titles, descriptions, tags, and plain full text. It loads only when the user searches. Search supports normalized Arabic and German text, all-term matching, weighted title/metadata/body ranking, and category filtering. Rendering uses DOM `textContent` rather than interpolated HTML. No search terms leave the static site. Search state is reflected in the URL.

Theme choice uses localStorage with a graceful fallback when unavailable. The initial theme script runs before rendering to avoid a flash. Navigation, archives, articles, and feeds work without client JavaScript. JS powers theme controls, search, and copy-link only. No UI framework or hydration runtime is required.

## Testing and portability

Unit tests exercise gate edge cases and search semantics. Static-output checks traverse internal links, assets, anchors, JSON-LD, feeds, and draft exclusion. Playwright runs mobile/desktop navigation, themes, search failures, clipboard, and axe accessibility checks. The integration runner builds synthetic approved content in a temporary project and deletes it afterwards. It never writes approvals to the real repository.

Environment variables control site/base. No required cloud account beyond the optional GitHub Pages host. `dist/` can be served by any static server. Fonts are self-hosted and licensed; no cookies, analytics, network CMS, or database are needed. Full-text JSON search is appropriate for a personal publication; for a very large archive, replace it with a build-time static index without introducing a backend.
