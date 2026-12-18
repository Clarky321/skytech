import type { TocItem } from './content.js';
import { z } from 'zod';
import { documentInputSchema } from './document.js';

export const sourceFileSchema = z.object({
  name: z.string().min(1).max(255),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
export const libraryMetaSchema = z.object({
  source: z.enum(['academy', 'practicum', 'workspace']),
  key: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(180),
  path: z.array(z.string().min(1)).max(100),
  sourceTitle: z.string().optional(),
  order: z.number().int().nonnegative(),
  kind: z.enum(['lesson', 'reference', 'command', 'page', 'module', 'lab']),
  difficulty: z.string().default(''),
  sourceVersion: z.string(),
  files: z.array(sourceFileSchema),
});
export type LibraryMeta = z.infer<typeof libraryMetaSchema>;
export const libraryEntrySchema = z.object({
  meta: libraryMetaSchema.extend({ source: z.enum(['academy', 'practicum']) }),
  title: z.string().min(1).max(200),
  excerpt: z.string().max(500),
  body: documentInputSchema,
});
export type LibraryEntry = z.infer<typeof libraryEntrySchema>;
export interface LibraryImportLog {
  id: number;
  entityId: string | null;
  at: string;
  source: string;
}
export interface LibraryCard {
  id: string;
  title: string;
  excerpt: string;
  meta: LibraryMeta;
}
export interface LibraryDetail extends LibraryCard {
  html: string;
  toc: TocItem[];
  minutes: number;
  parts: string[];
  version: number;
}
export interface SearchHit {
  title: string;
  path: string;
  section: string;
  snippet: string;
  category: string | null;
}
export const libraryPlacementSchema = z.object({
  version: z.number().int().positive(),
  path: z.array(z.string().trim().min(1).max(200)).max(100),
  order: z.number().int().min(0).max(100000),
});
export type LibraryPlacement = z.infer<typeof libraryPlacementSchema>;

export const libraryCreateSchema = libraryPlacementSchema.omit({ version: true }).extend({
  source: libraryMetaSchema.shape.source,
  kind: libraryMetaSchema.shape.kind,
  order: libraryPlacementSchema.shape.order.optional(),
});
export type LibraryCreateInput = z.infer<typeof libraryCreateSchema>;
