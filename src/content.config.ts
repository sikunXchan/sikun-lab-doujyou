import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { metaSchema, questionSetSchema, roundSchema } from './lib/schema.ts';

// content/rounds/01/q1/meta.yaml → id "01/q1"
const dirId = ({ entry }: { entry: string }) => entry.split('/').slice(0, -1).join('/');
const base = './content/rounds';

export const collections = {
  rounds: defineCollection({ loader: glob({ pattern: '*/round.yaml', base, generateId: dirId }), schema: roundSchema }),
  metas: defineCollection({ loader: glob({ pattern: '*/*/meta.yaml', base, generateId: dirId }), schema: metaSchema }),
  questionSets: defineCollection({
    loader: glob({ pattern: '*/*/questions.yaml', base, generateId: dirId }),
    schema: questionSetSchema,
  }),
  bodies: defineCollection({ loader: glob({ pattern: '*/*/body.mdx', base, generateId: dirId }) }),
};
