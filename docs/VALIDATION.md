# Validation report

Implementation checked on 2026-12-01 with Node.js 24.22.3 and Astro 7.4.13.

| Check                                             | Result                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Astro / TypeScript diagnostics                    | 0 errors, 0 warnings, 0 hints                                                                                          |
| Content schema and editorial integrity            | 4 drafts valid; no production approvals recorded                                                                       |
| Unit tests                                        | 8 passed (approval and search semantics)                                                                               |
| Production build                                  | 44 HTML pages; all example article routes excluded                                                                     |
| Static-output validation                          | Internal links/assets/anchors, structured data, locale feeds/search, sitemap, and unpublished-content exclusion passed |
| Browser tests against production output           | 12 passed; 2 fixture-only tests intentionally skipped                                                                  |
| Browser tests against isolated published fixtures | 14 passed; desktop and mobile Chromium                                                                                 |
| Fixture production build                          | 58 HTML pages; MD and MDX, translated and independent articles, tags, references, related reading                      |
| Publication safety                                | Missing/stale approvals, future dates, and production draft-preview rejection exercised                                |
| Accessibility                                     | Automated axe WCAG A/AA checks passed for tested home/search/article flows in desktop/mobile layouts and both themes   |
| Production dependencies                           | `npm audit --omit=dev` reported 0 vulnerabilities                                                                      |

Browser-download restrictions prevented Playwright's matching browser download in this execution environment. Tests instead used a separately installed local Chromium executable; that testing binary is not a project dependency or repository artifact. GitHub Actions installs the matching Playwright browser normally. Automated accessibility checks do not replace a full assistive-technology audit.

Real sample articles remain drafts. Synthetic approvals exist only in the integration test's disposable copy and are deleted after the run. The public homepage intentionally shows a polished empty state until the owner approves real writing.

## GitHub-hosted verification

The full **Validate site** workflow passed both on the implementation PR and on the merged `main` commit (`72e8dec`). This included matching Playwright Chromium, production browser checks, and all isolated published-fixture tests.

The first deployment passed every build and browser check, then stopped at `configure-pages` with “Get Pages site failed” / “Not Found”. The workflow now explicitly grants the build job `pages: read`; the repository still needs Pages activated with GitHub Actions as its source. No article approval was added.

## External setup boundaries

GitHub Pages activation, protected branch/ruleset configuration, and environment reviewers require repository administration settings. Source and workflow configuration do not imply those settings have been enabled. No paid services, runtime API keys, or backend are required.

After enabling Pages and deploying, check the Actions deployment URL and confirm all three editions at the public host. A domain, analytics, and search-engine registration are optional and have not been added.
