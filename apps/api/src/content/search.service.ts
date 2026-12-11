import { Controller, Get, Inject, Injectable, Query } from '@nestjs/common';
import { type SearchHit, urls } from '@skytech/contracts';
import { and, desc, eq, ne, or, sql, inArray, arrayOverlaps } from 'drizzle-orm';
import { escapeLike } from '../media/media.service.js';
import { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { content as c, contentRevisions as r } from '../db/schema/index.js';
import { DB, type Db } from '../platform/db.js';
import { TaxonomyService } from '../taxonomy/taxonomy.service.js';
import { ZodPipe } from '../platform/zod.pipe.js';
export const filterPipe = new ZodPipe(
  z
    .string()
    .regex(/^[a-z]{0,20}$/)
    .optional(),
);
export const queryPipe = new ZodPipe(z.string().trim().min(1).max(160));

@Injectable()
export class SearchService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly taxonomy: TaxonomyService,
  ) {}
  async find(
    q: string,
    privateAccess: boolean,
    section?: string,
    kind?: string,
  ): Promise<SearchHit[]> {
    const published = and(eq(c.status, 'published'), eq(c.publishedRevisionId, r.id));
    const visible = privateAccess
      ? or(
          published,
          and(
            sql`${c.sourceKey} is not null`,
            ne(c.status, 'archived'),
            eq(c.draftRevisionId, r.id),
          ),
        )
      : published;
    const matched = await this.taxonomy.searchIds(q);
    const body = sql`${r.title} || ' ' || ${r.excerpt} || ' ' || ${r.plainText}`;
    const literal = '%' + escapeLike(q.toLowerCase()) + '%';
    const vector = sql`to_tsvector('russian',${body})`;
    const query = sql`plainto_tsquery('russian',${q})`;
    const rows = await this.db
      .select({
        title: r.title,
        slug: r.slug,
        type: c.type,
        meta: c.library,
        plain: r.plainText,
        categoryId: r.categoryId,
      })
      .from(c)
      .innerJoin(r, and(eq(c.id, r.contentId), visible))
      .where(
        and(
          section ? sql`coalesce(${c.library}->>'source',${c.type}::text)=${section}` : undefined,
          kind ? sql`coalesce(${c.library}->>'kind',${c.type}::text)=${kind}` : undefined,
          or(
            sql`${vector} @@ ${query}`,
            sql`lower(${body}) like ${literal}`,
            sql`strpos(lower(${c.library}->>'path'),lower(${q}))>0`,
            inArray(r.categoryId, matched.categories),
            matched.tags.length ? arrayOverlaps(r.tagIds, matched.tags) : undefined,
          ),
        ),
      )
      .orderBy(
        desc(sql`strpos(lower(${r.title}),lower(${q})) > 0`),
        desc(sql`ts_rank(${vector},${query})`),
        r.title,
      )
      .limit(80);
    const categories = await this.taxonomy.categoriesByIds(
      rows.flatMap((r) => (r.categoryId ? [r.categoryId] : [])),
    );
    return rows.map(({ title, slug, type, meta, plain, categoryId }) => {
      const start = Math.max(0, plain.toLowerCase().indexOf(q.toLowerCase()) - 64);
      return {
        title,
        section: meta?.source ?? type,
        category:
          meta?.path.join(' / ') || (categoryId ? categories.get(categoryId)?.name : null) || null,
        path: meta
          ? '/learning/' + meta.source + '/' + meta.key
          : type === 'article'
            ? urls.article(slug)
            : urls.page(slug),
        snippet: (start ? '…' : '') + plain.slice(start, start + 230),
      };
    });
  }
}
@Controller('v1/search')
@Public()
export class SearchController {
  constructor(private readonly service: SearchService) {}
  @Get()
  search(
    @Query('q', queryPipe) q: string,
    @Query('section', filterPipe) section?: string,
    @Query('kind', filterPipe) kind?: string,
  ) {
    return this.service.find(q, false, section, kind);
  }
}
