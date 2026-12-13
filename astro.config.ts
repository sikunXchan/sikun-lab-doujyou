import { defineConfig } from 'astro/config';
import type { AstroIntegration } from 'astro';
import mdx from '@astrojs/mdx';
import preact from '@astrojs/preact';
import { fileURLToPath } from 'node:url';
import { validateAll } from './src/lib/validate.ts';

// 問題データをファイルをまたいで検証する。build では誤りがあれば止め，dev では警告を出す。
function contentCheck(): AstroIntegration {
  return {
    name: 'content-check',
    hooks: {
      'astro:config:setup': ({ command, logger }) => {
        const dir = fileURLToPath(new URL('./content/series', import.meta.url));
        const { errors, warnings } = validateAll(dir);
        for (const w of warnings) logger.warn(w);
        if (errors.length) {
          const msg = `問題データに誤りがあります（${errors.length}件）\n- ${errors.join('\n- ')}`;
          if (command === 'build') throw new Error(msg);
          logger.error(msg);
        } else {
          logger.info('問題データの検証：OK');
        }
      },
    },
  };
}

// GitHub Pages のプロジェクトページに置くときは BASE_PATH=/リポジトリ名/ を渡す
const base = process.env.BASE_PATH ?? '/';

// 共有したリンクのプレビュー（OGP）の画像は絶対URLが要る。SITE_URL を渡すか，Vercel ではその本番URLを使う
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = process.env.SITE_URL ?? (vercel ? `https://${vercel}` : undefined);

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  integrations: [contentCheck(), mdx(), preact()],
  markdown: {
    syntaxHighlight: false,
  },
  build: {
    format: 'directory',
  },
});
