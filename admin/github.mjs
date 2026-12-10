import { TextDecoder } from 'node:util';

export const repo = 'Alhammoud/knowledge-blog';
export const github = 'https://github.com/' + repo;
export const fullSha = /^[a-f0-9]{40}$/;
export const articlePath =
  /^src\/content\/articles\/(ar|en|de)\/[\p{L}\p{M}\p{N} _.()-]+\.mdx?$/u;
export const encodePath = (path) =>
  path.split('/').map(encodeURIComponent).join('/');

export function createGitHub({ token, fetch }) {
  const root = 'https://api.github.com/repos/' + repo + '/';
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token && { Authorization: 'Bearer ' + token }),
  };

  async function get(path, optional = false) {
    const response = await fetch(root + path, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (optional && response.status === 404) return null;
    if (!response.ok) throw new Error('GitHub read failed');
    return response.json();
  }

  async function pages(path, maxPages = 10) {
    for (let page = 1, items = []; page <= maxPages; page++) {
      const separator = path.includes('?') ? '&' : '?';
      const batch = await get(`${path}${separator}per_page=100&page=${page}`);
      if (!Array.isArray(batch)) throw new Error('Expected GitHub list');
      items.push(...batch);
      if (batch.length < 100) return items;
    }
    throw new Error('GitHub list exceeded dashboard limit');
  }

  const trees = new Map();
  function tree(sha) {
    if (!fullSha.test(sha)) throw new Error('Invalid snapshot');
    if (!trees.has(sha)) {
      trees.set(
        sha,
        get('git/trees/' + sha + '?recursive=1').then((result) => {
          if (result.truncated || !Array.isArray(result.tree))
            throw new Error('Incomplete Git tree');
          return result.tree;
        }),
      );
    }
    return trees.get(sha);
  }

  async function file(sha, path) {
    const entry = (await tree(sha)).find(
      (candidate) => candidate.path === path,
    );
    if (
      !entry ||
      entry.type !== 'blob' ||
      !['100644', '100755'].includes(entry.mode)
    )
      return null;
    if (!fullSha.test(entry.sha) || !(entry.size <= 1024 * 1024))
      throw new Error('Unsupported blob');
    const blob = await get('git/blobs/' + entry.sha);
    if (blob.encoding !== 'base64' || blob.size !== entry.size)
      throw new Error('Unsupported encoding');
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Buffer.from(blob.content, 'base64'),
    );
  }

  async function lastChange(sha, path) {
    const query = new URLSearchParams({ sha, path, per_page: '1' });
    const [change] = await get('commits?' + query);
    return fullSha.test(change?.sha ?? '') ? change : null;
  }

  const runs = new Map();
  function deployments(sha) {
    if (!fullSha.test(sha)) return [];
    if (!runs.has(sha)) {
      runs.set(
        sha,
        get(
          'actions/workflows/deploy.yml/runs?branch=main&head_sha=' + sha,
        ).then((result) =>
          result.workflow_runs.filter(
            (run) =>
              run.head_sha === sha &&
              run.head_branch === 'main' &&
              Number.isSafeInteger(run.id),
          ),
        ),
      );
    }
    return runs.get(sha);
  }

  return { get, pages, tree, file, lastChange, deployments };
}
