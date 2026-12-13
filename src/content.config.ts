import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'zod';
import { metaSchema, questionSetSchema, roundSchema, seriesSchema } from './lib/schema.ts';

// content/series/scenario/01/q1/meta.yaml → id "scenario/01/q1"
const dirId = ({ entry }: { entry: string }) => entry.split('/').slice(0, -1).join('/');
const base = './content/series';

export const collections = {
  series: defineCollection({ loader: glob({ pattern: '*/series.yaml', base, generateId: dirId }), schema: seriesSchema }),
  rounds: defineCollection({ loader: glob({ pattern: '*/*/round.yaml', base, generateId: dirId }), schema: roundSchema }),
  metas: defineCollection({ loader: glob({ pattern: '*/*/*/meta.yaml', base, generateId: dirId }), schema: metaSchema }),
  questionSets: defineCollection({
    loader: glob({ pattern: '*/*/*/questions.yaml', base, generateId: dirId }),
    schema: questionSetSchema,
  }),
  bodies: defineCollection({ loader: glob({ pattern: '*/*/*/body.mdx', base, generateId: dirId }) }),
  commentaries: defineCollection({ loader: glob({ pattern: '*/*/*/commentary.mdx', base, generateId: dirId }) }),
  // サイト全体のページ（content/pages/scoring.mdx → /scoring/）
  pages: defineCollection({
    loader: glob({ pattern: '*.mdx', base: './content/pages' }),
    schema: z.object({ title: z.string(), updatedAt: z.coerce.date().optional() }),
  }),
};
