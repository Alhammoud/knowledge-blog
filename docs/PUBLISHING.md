# Publishing guide

## Publish from a conversation

1. Paste the project instructions below into ChatGPT Project Settings. Each writer connects their own GitHub account. Use Codex or a connection with GitHub write actions to create a branch in the writer's fork and a submission PR against main.
2. **جهّز المقال** prepares one Markdown draft. Preserve the writer's voice. Open original sources and check each number, quotation and material factual claim against the relevant passage. Add one reference per source and link it beside the supported clause. Resolve unsupported claims before the final review. Source validity is an editorial judgment. CI checks the citations and anchors.
3. Set authorId to the registered author and status to draft. Keep an existing article's path, language and URL stable. Format the draft before showing it. Link to the Markdown file at the full head commit, include the PR and summarize changes. A public fork exposes the draft immediately. For private review, keep the text in the conversation until the writer authorizes upload.
4. **انشر** by the owner, or a delegated writer for their own article, authorizes the displayed version. Post a new comment consisting of `/publish FULL_HEAD_SHA` to the submission PR using that person's connection. If the file changed or the selected article is ambiguous, present the current version first. With a read-only connector, provide a single Markdown file for Codex, or post the command from the approver's GitHub account.
5. The publisher builds a separate PR containing the reviewed article and its approval. It validates, checks delegation and the source head again, merges and verifies the deployed page and byline. Return the URL in the receipt on the submission PR. If a run fails, link its failed step. Retry the same revision after a transient fault. Update and review the draft if main already changed the target article.

The owner maintains the author registry and controls repository write access. Contributors use forks. For manual owner-only publishing, format and review the draft, set publication dates/status and run `npm run approve -- ARTICLE --editor Alhammoud --confirm` only after explicit approval. Commit the file and ledger together, validate and merge the reviewed PR. Each translation needs separate approval. To unpublish, revert the article to draft through a reviewed change.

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

The example source URL is a placeholder for documentation; replace it with a verified primary source. Optional fields include authorId (registered ID, defaults to the owner), `translationKey`, `featured`, `references`, `publishedAt`, `updatedAt`. `status` defaults to draft. `publishedAt` is required for published articles. Dates should use `YYYY-MM-DD` (midnight UTC) or a full ISO timestamp with an explicit timezone. `updatedAt` cannot precede publication.

Slugs contain Unicode letters/numbers separated by hyphens; keep them stable after publication. The CLI creates simple ASCII filenames for portability. Do not use the Astro-reserved `slug` frontmatter property; this project uses `urlSlug`. The language must match the directory. Duplicate URLs and duplicate language entries in a translation group fail validation.

Categories: `philosophy`, `science`, `psychology`, `evolution`, `critical-thinking`, `human-behavior`, `reflections`. Display names are translated centrally. Tags may be Arabic, English, or German, and are local to each edition.

## Translation linking

Give corresponding articles the same `translationKey`, but their own title, body, `lang`, `urlSlug`, and approval. Paths can differ, e.g. `/en/articles/learning-to-question/` and `/de/articles/fragen-lernen/`.

Only published, approved translations receive article-level links and hreflang entries. An independent article omits `translationKey`. Missing translations take the header language switcher to that language's homepage; they are never falsely represented as translated articles. Tags are not automatically treated as translations.

## Markdown, MDX, and sources

Use `##` and `###` headings; the template already supplies `h1`. The contents list is generated from headings. Scientific references render from frontmatter. Cite one in the body with `[1](#ref-source-one)` where `source-one` is its reference ID. Reading time is an estimate (180 Arabic words/minute, 220 English/German words/minute), not a measured personal reading speed.

Prefer `.md`. Use `.mdx` only for trusted components. The Arabic sample demonstrates `Callout`. MDX executes code during the build; never accept arbitrary untrusted imports or scripts. Approval hashes cover the article file, not the transitive code or media it imports; component changes require code review. If media or an imported component changes the meaning of an article, review its affected articles again.

Images can use relative imports in MDX or base-aware links. For static public images, use an explicit `${BASE_PATH}`-aware path in an Astro component; do not hardcode root paths that break project Pages. Do not place confidential or unapproved assets in `public/`, since every file there is copied verbatim to production.

A future `publishedAt` keeps an approved article out of pages, feeds, search, tags, and related articles until a build at or after that time. There is intentionally no scheduled auto-publisher. Trigger the deployment workflow on `main` when you want the new date to take effect.

## ChatGPT project instructions

> Work in Alhammoud/knowledge-blog and follow AGENTS.md. **جهّز المقال** prepares the selected Markdown article as a draft. Preserve the writer's voice, verify factual claims against original sources, add inline citations and references, and resolve unsupported claims before review. Return the commit-pinned file link, submission PR and a short diff. Keep private review in chat when requested. **انشر** authorizes one displayed version. Use the approving person's GitHub account to comment /publish followed by its full commit SHA. The owner may approve all articles, a delegated writer their own. If the version changed, show the diff. Follow the run until the verified public URL or a failure. With read-only access, hand off one Markdown file to Codex.

## Maintenance

For content-only work, use the preview and `npm run validate`; CI also exercises published fixtures in an isolated temporary copy. Check new translation links and references on mobile. Review Dependabot PRs and rerun checks before merging. Keep a Git clone as a portable backup.
