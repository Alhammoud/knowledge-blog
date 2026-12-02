# Deployment and operations

The deployment workflow builds only `main`. Pull requests validate without publishing. `npm ci` uses the lockfile. Type/schema/editorial/unit/static checks and browser tests must pass before the production artifact is uploaded. The build job has read-only Pages access so `configure-pages` can retrieve site metadata. Only the deploy job receives `pages: write` and `id-token: write`. Actions are pinned by commit; Dependabot proposes updates.

## GitHub Pages

1. Enable GitHub Actions as the publishing source in repository Settings → Pages.
2. Protect `main` with PRs and the `Validate site` status check. Review `AGENTS.md` and `CODEOWNERS` before accepting AI-generated content.
3. Restrict the `github-pages` environment to `main`. A required deployment reviewer is optional.
4. Merge reviewed changes to `main`, or run **Deploy GitHub Pages** manually on `main`.
5. Check the workflow's deployment URL. The default expected Arabic URL is `https://alhammoud.github.io/knowledge-blog/ar/`.

Workflow files cannot themselves enable Pages or configure branch/environment protection. Those are repository administration settings. If Pages has not been enabled, `configure-pages` or deployment will fail; configure it and rerun the workflow. GitHub app access may permit source/PR writes but not workflow files or administration, depending on installation permissions.

## Editorial publisher

Configure a separate public test repository first. Set its Pages source to GitHub Actions, set SITE_URL to its Pages origin and BASE_PATH to its repository path. Use generated fixtures there. Register its owner in place of the production owner's numeric ID and add the test writer to the registry. Confirm publication and the public receipt from that writer's fork before enabling production.

1. In GitHub developer settings create a private GitHub App, disable webhooks, and install it only on the intended repositories. Grant repository Contents and Pull requests read/write, Actions and Checks read. Keep administration and branch bypass outside its permissions. Enable squash merges. Keep writers on forks without repository write access.
2. Create the Actions environment **editorial-publisher** restricted to the main branch. Store the App client ID as the environment variable **PUBLISHER_CLIENT_ID** and the PEM as its environment secret **PUBLISHER_PRIVATE_KEY**. Generate the private key in the App settings and upload it directly to the GitHub secret. Keep it out of chats, commits and logs.
3. Apply the repository's `.github/main-ruleset.json` through Settings → Rules → Rulesets → Import, or create it once using `gh api --method POST repos/OWNER/REPO/rulesets --input .github/main-ruleset.json`. This requires a PR, a branch up to date with main and the **Validate site** check from GitHub Actions. Keep the bypass list empty. Keep the owner and publisher App as the only actors with repository write access. The workflow rechecks these required rules before merging.
4. In a separate owner-reviewed change to `editorial/authors.json`, add a stable lowercase id, the numeric ID returned by `gh api users/LOGIN --jq .id`, a name for ar/en/de, and selfPublish. Set selfPublish to false to revoke publishing while preserving the byline. Only share the project instructions with writers, never the App key.
5. In staging, try a stale SHA, a revoked delegation, attribution to another author, and concurrent requests for different articles. Confirm that only the reviewed article is deployed and that retrying returns the existing publication. Then install/configure the same workflow on production. To pause automation disable **Publish reviewed article** in Actions.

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
