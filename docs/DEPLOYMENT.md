# Deployment and operations

The deployment workflow builds only `main`. Pull requests validate without publishing. `npm ci` uses the lockfile. Type/schema/editorial/unit/static checks and browser tests must pass before the production artifact is uploaded. The build job has read-only Pages access so `configure-pages` can retrieve site metadata. Only the deploy job receives `pages: write` and `id-token: write`. Actions are pinned by commit; Dependabot proposes updates.

## GitHub Pages

1. Enable GitHub Actions as the publishing source in repository Settings → Pages.
2. Protect `main` with PRs and the `Validate site` status check. Review `AGENTS.md` and `CODEOWNERS` before accepting AI-generated content.
3. Restrict the `github-pages` environment to `main`. A required deployment reviewer is optional.
4. Merge reviewed changes to `main`, or run **Deploy GitHub Pages** manually on `main`.
5. Check the workflow's deployment URL. The default expected Arabic URL is `https://alhammoud.github.io/knowledge-blog/ar/`.

Workflow files cannot themselves enable Pages or configure branch/environment protection. Those are repository administration settings. If Pages has not been enabled, `configure-pages` or deployment will fail; configure it and rerun the workflow. GitHub app access may permit source/PR writes but not workflow files or administration, depending on installation permissions.

## Custom domain or another static host

Set `SITE_URL` to the origin (`https://blog.example.com`) and `BASE_PATH=/`. On GitHub, use repository Actions variables. Configure the domain and DNS in Pages; a custom domain is optional and its registration is not included. Use `/`, rather than an empty Actions variable, to override the default project base.

For other hosting:

```sh
SITE_URL=https://blog.example.com BASE_PATH=/ npm run validate
```

Upload `dist/`. Keep trailing-slash directory URLs enabled. Serve `404.html` as the error page. Set appropriate caching/security headers at the host if supported; GitHub Pages does not accept a generic `_headers` file. No runtime secrets are required.

`robots.txt` is generated under the base. For a project site, crawlers fetch robots at the origin root, which is controlled by the account-level Pages site. Submit the full sitemap URL to search engines if desired, or add its location to the account-level root robots file. The article canonicals and sitemap already use the full project URL.

## Recovery

Revert the offending merged commit with a new PR; do not force-push shared history. A successful build deploys the resulting eligible content. An editorial mismatch should be resolved through review or by deliberately reverting the article to draft, never by bypassing validation.

Future publication dates become eligible only during a subsequent build. The workflow has no timer; a manual run after the intended date publishes already-approved content. Removing a URL does not erase cached copies or Git history.
