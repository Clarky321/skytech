import { Controller, Get, Inject, Param, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { and, eq, ne, sql } from 'drizzle-orm';
import { renderDocument, lessonParts } from '@skytech/content-render';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { RequirePermission } from '../auth/decorators.js';
import { content, contentRevisions } from '../db/schema/index.js';
import { readPrivate, privateStore } from '../media/private-storage.js';
import { APP_CONFIG, type AppConfig } from '../platform/config.js';
import { DB, type Db } from '../platform/db.js';
import { notFound } from '../platform/problem.js';
import { ZodPipe } from '../platform/zod.pipe.js';
import { SearchService, queryPipe, filterPipe } from './search.service.js';

const fields = {
  id: content.id,
  title: contentRevisions.title,
  excerpt: contentRevisions.excerpt,
  meta: content.library,
};
@Controller('admin/library')
@RequirePermission('content.edit_any')
export class LibraryController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly searchService: SearchService,
    private readonly audit: AuditService,
  ) {
    this.storage = privateStore(config);
  }
  private readonly storage: ReturnType<typeof privateStore>;
  onModuleDestroy() {
    this.storage.client.destroy();
  }
  @Get('imports')
  @RequirePermission('audit.read')
  imports() {
    return this.audit.recentImports();
  }
  @Get('catalog')
  async catalog() {
    return this.db
      .select(fields)
      .from(content)
      .innerJoin(contentRevisions, eq(contentRevisions.id, content.draftRevisionId))
      .where(and(sql`${content.sourceKey} is not null`, ne(content.status, 'archived')))
      .orderBy(
        sql`${content.library}->>'source', (${content.library}->>'order')::int`,
        contentRevisions.title,
      );
  }
  @Get('read/:source/:key')
  async read(
    @Param('source', new ZodPipe(z.enum(['academy', 'practicum', 'workspace']))) source: string,
    @Param('key', new ZodPipe(z.string().regex(/^[a-z0-9-]{1,180}$/))) key: string,
    @Query('part', new ZodPipe(z.string().max(80).optional())) part?: string,
  ) {
    const [item] = await this.db
      .select({
        ...fields,
        version: content.version,
        body: contentRevisions.body,
        html: contentRevisions.html,
        toc: contentRevisions.toc,
        minutes: contentRevisions.readingTimeMinutes,
      })
      .from(content)
      .innerJoin(contentRevisions, eq(contentRevisions.id, content.draftRevisionId))
      .where(and(eq(content.sourceKey, source + ':' + key), ne(content.status, 'archived')));
    if (!item) throw notFound('Материал не найден');
    const { body, ...detail } = item;
    const sections =
      item.meta?.kind === 'lesson' ? lessonParts(body) : new Map<string, typeof body.content>();
    const blocks = part ? sections.get(part) : undefined;
    if (part && !blocks) throw notFound('Раздел не найден');
    const rendered = blocks
      ? renderDocument({ type: 'doc', content: blocks }, { resolveMedia: () => undefined })
      : detail;
    return { ...detail, html: rendered.html, toc: rendered.toc, parts: [...sections.keys()] };
  }
  @Get('search')
  search(
    @Query('q', queryPipe) q: string,
    @Query('section', filterPipe) section?: string,
    @Query('kind', filterPipe) kind?: string,
  ) {
    return this.searchService.find(q, true, section, kind);
  }
  @Get('files/:digest/:mode')
  async file(
    @Param('digest', new ZodPipe(z.string().regex(/^[a-f0-9]{64}$/))) digest: string,
    @Param('mode', new ZodPipe(z.enum(['image', 'download']))) mode: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const [row] = await this.db
      .select({ meta: content.library })
      .from(content)
      .where(
        and(
          ne(content.status, 'archived'),
          sql`${content.library}->'files' @> ${JSON.stringify([{ digest }])}::jsonb`,
        ),
      )
      .limit(1);
    const file = row?.meta?.files.find((f) => f.digest === digest);
    if (!file) throw notFound('Файл не найден');
    const inline = mode === 'image';
    const obj = await readPrivate(this.storage, digest, inline);
    if (!obj.Body || !('pipe' in obj.Body)) throw notFound('Файл недоступен');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    return new StreamableFile(obj.Body, {
      type: inline ? 'image/webp' : 'application/octet-stream',
      disposition: inline
        ? 'inline'
        : "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/'/g, '%27'),
    });
  }
}
