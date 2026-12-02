import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import authors from '../editorial/authors.json';
import { z } from 'astro/zod';
const slug = z.string().regex(/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u);
const httpUrl = z
  .url()
  .refine((value) => /^https?:\/\//.test(value), 'Use an HTTP(S) URL.');
const articles = defineCollection({
  loader: glob({
    pattern: '**/*.{md,mdx}',
    base: './src/content/articles',
    generateId: ({ entry }) => entry.replace(/\.(md|mdx)$/, ''),
  }),
  schema: z
    .object({
      authorId: z
        .string()
        .refine(
          (id) => authors.some((author) => author.id === id),
          'Unknown authorId',
        )
        .optional(),
      title: z.string().min(3).max(180),
      description: z.string().min(20).max(320),
      lang: z.enum(['ar', 'en', 'de']),
      urlSlug: slug,
      status: z.enum(['draft', 'published']).default('draft'),
      publishedAt: z.coerce.date().optional(),
      updatedAt: z.coerce.date().optional(),
      category: z.enum([
        'philosophy',
        'science',
        'psychology',
        'evolution',
        'critical-thinking',
        'human-behavior',
        'reflections',
      ]),
      tags: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(50)
            .regex(/^[\p{L}\p{N}][\p{L}\p{N}\p{M} -]*$/u),
        )
        .max(12)
        .default([]),
      translationKey: z
        .string()
        .regex(/^[a-z0-9-]+$/)
        .optional(),
      featured: z.boolean().default(false),
      references: z
        .array(
          z.object({
            id: slug,
            title: z.string().min(3),
            authors: z.string().optional(),
            year: z.number().int().min(1000).max(2200).optional(),
            url: httpUrl,
            note: z.string().optional(),
          }),
        )
        .default([]),
    })
    .superRefine((data, ctx) => {
      if (data.status === 'published' && !data.publishedAt)
        ctx.addIssue({
          code: 'custom',
          message: 'Published articles need publishedAt.',
        });
      if (
        data.updatedAt &&
        data.publishedAt &&
        data.updatedAt < data.publishedAt
      )
        ctx.addIssue({
          code: 'custom',
          message: 'updatedAt must not precede publishedAt.',
        });
      if (
        new Set(data.references.map((r) => r.id)).size !==
        data.references.length
      )
        ctx.addIssue({
          code: 'custom',
          message: 'Reference IDs must be unique.',
        });
    }),
});
export const collections = { articles };
