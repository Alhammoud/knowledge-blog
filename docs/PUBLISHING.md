# Publishing guide

## Editorial workflow

1. Create a branch, e.g. `article/your-slug`.
2. Create Markdown with `npm run new:article -- ar your-slug "Title"` or save a ChatGPT draft in the matching language folder.
3. Keep `status: draft` throughout writing. Use `npm run dev:drafts` to review locally; never expose that development server publicly.
4. Review the argument, wording, primary sources, quotation permissions, and any sensitive claims. Each translation needs its own review.
5. Format the final file explicitly, for example `npx prettier --write --ignore-path .gitignore src/content/articles/ar/your-slug.md`. The general formatter intentionally excludes articles to protect existing approvals.
6. After the owner explicitly approves the exact final text, set `status: published`, add `publishedAt`, and format that file again. Record approval:

   ```sh
   npm run approve -- src/content/articles/ar/your-slug.md --editor Alhammoud --confirm
   ```

7. Run `npm run validate`. Commit the article **and** `editorial/approvals.json` in the same PR.
8. Review the PR diff, wait for **Validate site**, and merge into `main`. GitHub Actions deploys automatically when Pages is enabled.

The approval CLI is an explicit human-review acknowledgement, not an authentication service. Anyone with sufficient repository write access could edit the ledger or code. Enforce the trust boundary with repository permissions and protected branches. For a solo owner, use the deliberate approval command and manual PR merge; do not require a self-review GitHub cannot accept. When collaborators contribute, require owner code review, dismiss stale reviews, and restrict bypass permissions. An environment reviewer is an optional additional deployment approval.

Edits to approved text, metadata, or references change its hash and **block the build** until reviewed again. To intentionally unpublish an article, change its status to draft and merge that reviewed change; its URL disappears from the next build. Remove its old ledger record for clarity. This cannot remove cached copies or Git history.

## Frontmatter

```yaml
---
title: 'A precise title'
description: 'An accurate summary between 20 and 320 characters.'
lang: en
urlSlug: a-precise-title
status: draft
category: philosophy
tags: [knowledge, questions]
translationKey: shared-essay-key
featured: false
references:
  - id: source-one
    title: 'Exact source title'
    authors: 'Author names'
    year: 2026
    url: https://example.org/original-source
    note: 'Study design, limitations, or why this source matters.'
---
```

The example source URL is a placeholder for documentation; replace it with a verified primary source. Optional fields: `translationKey`, `featured`, `references`, `publishedAt`, `updatedAt`. `status` defaults to draft. `publishedAt` is required for published articles. Dates should use `YYYY-MM-DD` (midnight UTC) or a full ISO timestamp with an explicit timezone. `updatedAt` cannot precede publication.

Slugs contain Unicode letters/numbers separated by hyphens; keep them stable after publication. The CLI creates simple ASCII filenames for portability. Do not use the Astro-reserved `slug` frontmatter property; this project uses `urlSlug`. The language must match the directory. Duplicate URLs and duplicate language entries in a translation group fail validation.

Categories: `philosophy`, `science`, `psychology`, `evolution`, `critical-thinking`, `human-behavior`, `reflections`. Display names are translated centrally. Tags may be Arabic, English, or German, and are local to each edition.

## Remote editorial workflow (ChatGPT or another GitHub client)

A client without a local Node.js runtime can create a draft branch and PR through GitHub. After the owner explicitly approves the exact article text, verify the reviewed revision, set publication metadata, and record the SHA-256 of the final UTF-8 bytes with CRLF normalized to LF, as in `fingerprint`. Commit the article and ledger atomically. Use GitHub Actions to validate the actual repository; do not claim to have run a local formatter or approval CLI when unavailable. Editorial changes require renewed approval.

For unattended merging of an explicitly approved PR, enable Allow auto-merge in repository settings and require the Validate site check and a pull request on `main`, without bypassing the required check. A solo owner should not require a self-review GitHub cannot accept. Enable auto-merge only for the specific approved PR; otherwise merge after confirming all checks passed. Check the Pages deployment run and the public URL before reporting successful publication.

Repository administration may require the GitHub settings UI once. No personal access token or extra server is necessary.

## Translation linking

Give corresponding articles the same `translationKey`, but their own title, body, `lang`, `urlSlug`, and approval. Paths can differ, e.g. `/en/articles/learning-to-question/` and `/de/articles/fragen-lernen/`.

Only published, approved translations receive article-level links and hreflang entries. An independent article omits `translationKey`. Missing translations take the header language switcher to that language's homepage; they are never falsely represented as translated articles. Tags are not automatically treated as translations.

## Markdown, MDX, and sources

Use `##` and `###` headings; the template already supplies `h1`. The contents list is generated from headings. Scientific references render from frontmatter. Cite one in the body with `[1](#ref-source-one)` where `source-one` is its reference ID. Reading time is an estimate (180 Arabic words/minute, 220 English/German words/minute), not a measured personal reading speed.

Prefer `.md`. Use `.mdx` only for trusted components. The Arabic sample demonstrates `Callout`. MDX executes code during the build; never accept arbitrary untrusted imports or scripts. Approval hashes cover the article file, not the transitive code or media it imports; component changes require code review. If media or an imported component changes the meaning of an article, review its affected articles again.

Images can use relative imports in MDX or base-aware links. For static public images, use an explicit `${BASE_PATH}`-aware path in an Astro component; do not hardcode root paths that break project Pages. Do not place confidential or unapproved assets in `public/`, since every file there is copied verbatim to production.

A future `publishedAt` keeps an approved article out of pages, feeds, search, tags, and related articles until a build at or after that time. There is intentionally no scheduled auto-publisher. Trigger the deployment workflow on `main` when you want the new date to take effect.

## ChatGPT prompt

> Work in Alhammoud/knowledge-blog. Read AGENTS.md and docs/PUBLISHING.md. Write an Arabic article about [TOPIC] in src/content/articles/ar/[SLUG].md, following the Content Collection schema. Verify primary sources, distinguish evidence from interpretation, and avoid invented citations. Keep status: draft. Run validation and open a draft PR. Do not set published status, create an approval record, merge, or deploy this article until I explicitly approve its final text. If editing a previously published article, present the revised text for renewed editorial approval.

After reviewing the final text, an explicit follow-up can authorize publishing that named article version. A generic request to build or improve the website is not approval of its drafts.

## Maintenance

For content-only work, use the preview and `npm run validate`; CI also exercises published fixtures in an isolated temporary copy. Check new translation links and references on mobile. Review Dependabot PRs and rerun checks before merging. Keep a Git clone as a portable backup.
