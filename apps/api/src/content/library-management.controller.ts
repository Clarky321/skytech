import { createHash } from 'node:crypto';
import {
  Body,
  Controller,
  Inject,
  Put,
  Post,
  Param,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MEDIA_MAX_BYTES, libraryPlacementSchema, type LibraryPlacement } from '@skytech/contracts';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser, ClientIp, RequirePermission, type AuthUser } from '../auth/decorators.js';
import { content, contentRevisions } from '../db/schema/index.js';
import { detectImageMime } from '../media/image-processing.js';
import type { UploadedFile as FileData } from '../media/media.service.js';
import { privateStore, ensurePrivate, putPrivateBytes } from '../media/private-storage.js';
import { DB, type Db } from '../platform/db.js';
import { APP_CONFIG, type AppConfig } from '../platform/config.js';
import { conflict, notFound, unprocessable } from '../platform/problem.js';
import { ZodPipe } from '../platform/zod.pipe.js';
const idPipe = new ZodPipe(z.uuid());

@Controller('admin/library')
@RequirePermission('content.edit_any')
export class LibraryManagementController {
  private readonly storage: ReturnType<typeof privateStore>;
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly audit: AuditService,
  ) {
    this.storage = privateStore(config);
  }
  onModuleDestroy() {
    this.storage.client.destroy();
  }
  @Post(':id/files')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MEDIA_MAX_BYTES, files: 1, fields: 1 } }),
  )
  async attach(
    @Param('id', idPipe) id: string,
    @UploadedFile() file: FileData | undefined,
    @CurrentUser() user: AuthUser,
    @ClientIp() ip: string | null,
  ) {
    if (!file?.buffer.length) throw unprocessable('Выберите файл');
    const image = !!(await detectImageMime(file.buffer));
    const name = Array.from(file.originalname.normalize(), (ch) =>
      ch.charCodeAt(0) < 32 || ch === '/' || ch === '\\' ? '_' : ch,
    )
      .join('')
      .slice(0, 200);
    if (!image && !name.toLowerCase().endsWith('.txt'))
      throw unprocessable('Разрешены изображения и текстовые файлы UTF-8');
    if (!image) {
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
      } catch {
        throw unprocessable('Файл должен иметь кодировку UTF-8');
      }
    }
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(content).where(eq(content.id, id)).for('update');
      if (!row?.library || row.status === 'archived') throw notFound();
      await ensurePrivate(this.storage);
      await putPrivateBytes(this.storage, file.buffer, digest);
      if (!row.library.files.some((f) => f.digest === digest && f.name === name)) {
        await tx
          .update(content)
          .set({
            library: { ...row.library, files: [...row.library.files, { name, digest }] },
            version: row.version + 1,
            importedRevisionId: null,
            updatedAt: new Date(),
          })
          .where(eq(content.id, id));
        await this.audit.record(tx, {
          actorUserId: user.id,
          entityId: id,
          entityType: 'content',
          action: 'library.attach',
          ip,
          diff: { digest },
        });
      }
      return { name, digest, image };
    });
  }
  @Put(':id/location')
  async place(
    @Param('id', idPipe) id: string,
    @Body(new ZodPipe(libraryPlacementSchema)) input: LibraryPlacement,
    @CurrentUser() user: AuthUser,
    @ClientIp() ip: string | null,
  ) {
    await this.db.transaction(async (tx) => {
      const [seed] = await tx
        .select({ meta: content.library })
        .from(content)
        .where(eq(content.id, id));
      if (!seed?.meta) throw notFound();
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${seed.meta.source},1))`);
      const rows = await tx
        .select({ row: content, title: contentRevisions.title })
        .from(content)
        .innerJoin(contentRevisions, eq(content.draftRevisionId, contentRevisions.id))
        .where(sql`${content.library}->>'source'=${seed.meta.source}`)
        .orderBy(content.id)
        .for('update', { of: content });
      const entry = rows.find((x) => x.row.id === id);
      if (!entry?.row.library || entry.row.status === 'archived') throw notFound();
      if (entry.row.version !== input.version)
        throw conflict('Материал изменился, обновите страницу');
      const label = entry.row.library.sourceTitle ?? entry.title;
      const prefix = [...entry.row.library.path, label];
      const inside = (path: string[]) => prefix.every((v, i) => v === path[i]);
      if (inside(input.path)) throw unprocessable('Нельзя переместить раздел внутрь себя');
      const moved = JSON.stringify(input.path) !== JSON.stringify(entry.row.library.path);
      if (
        moved &&
        rows.some(
          (x) =>
            x.row.id !== id &&
            JSON.stringify(x.row.library?.path) === JSON.stringify(input.path) &&
            (x.row.library?.sourceTitle ?? x.title) === label,
        )
      )
        throw conflict('В этом разделе уже есть материал с таким названием');
      for (const { row, title } of rows) {
        const meta = row.library;
        if (!meta || (row.id !== id && !(moved && inside(meta.path)))) continue;
        const path =
          row.id === id ? input.path : [...input.path, label, ...meta.path.slice(prefix.length)];
        const order = row.id === id ? input.order : meta.order;
        await tx
          .update(content)
          .set({
            library: { ...meta, sourceTitle: meta.sourceTitle ?? title, path, order },
            updatedAt: new Date(),
            version: row.version + 1,
            importedRevisionId: null,
          })
          .where(eq(content.id, row.id));
        await this.audit.record(tx, {
          actorUserId: user.id,
          entityId: row.id,
          entityType: 'content',
          action: 'library.move',
          ip,
          diff: { from: meta.path, to: path, order },
        });
      }
    });
    return { id };
  }
}
