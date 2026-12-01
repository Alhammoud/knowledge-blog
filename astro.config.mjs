import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

const site = process.env.SITE_URL || 'https://alhammoud.github.io';
const base = process.env.BASE_PATH ?? '/knowledge-blog';
if (process.env.PREVIEW_DRAFTS === '1' && process.argv.includes('build')) {
  throw new Error(
    'Draft preview is local-development only. Unset PREVIEW_DRAFTS before building.',
  );
}
export default defineConfig({
  site,
  base,
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    mdx(),
    sitemap({
      filter: (url) =>
        !/\/(?:404(?:\.html)?|search)\/?$/.test(new URL(url).pathname),
    }),
  ],
  build: { format: 'directory' },
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
  devToolbar: { enabled: false },
});
