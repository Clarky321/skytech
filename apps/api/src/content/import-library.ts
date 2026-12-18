import '../load-env.js';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { DOCUMENT_SCHEMA_VERSION, libraryEntrySchema, type LibraryEntry } from '@skytech/contracts';
import { renderDocument } from '@skytech/content-render';
import { content, contentRevisions, auditLog } from '../db/schema/index.js';
import { loadConfig } from '../platform/config.js';
import { createDb, createPool, type Db } from '../platform/db.js';
import { privateStore, ensurePrivate, storeBlob } from '../media/private-storage.js';

async function apply(db: Db, entry: LibraryEntry, dry: boolean) {
  const key = entry.meta.source + ':' + entry.meta.key;
  const digest = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${entry.meta.source},1))`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`);
    const [old] = await tx.select().from(content).where(eq(content.sourceKey, key)).for('update');
    if (old?.importHash === digest) return 'UNCHANGED';
    if (old && old.importedRevisionId !== old.draftRevisionId) return 'CONFLICT';
    if (dry) return old ? 'WOULD_UPDATE' : 'WOULD_CREATE';
    const slug = old?.slug ?? 'lib-' + createHash('sha256').update(key).digest('hex').slice(0, 32);
    const [row] = old
      ? [old]
      : await tx
          .insert(content)
          .values({
            type: 'page',
            slug,
            sourceKey: key,
            library: { ...entry.meta, sourceTitle: entry.title },
          })
          .returning();
    if (!row) throw Error('Missing content row');
    const rendered = renderDocument(entry.body, { resolveMedia: () => undefined });
    const [rev] = await tx
      .insert(contentRevisions)
      .values({
        ...rendered,
        contentId: row.id,
        title: entry.title,
        excerpt: entry.excerpt,
        slug,
        body: entry.body,
        bodySchemaVersion: DOCUMENT_SCHEMA_VERSION,
        note: 'Импорт ' + entry.meta.source,
      })
      .returning({ id: contentRevisions.id });
    if (!rev) throw Error('Missing revision');
    await tx
      .update(content)
      .set({
        library: { ...entry.meta, sourceTitle: entry.title },
        draftRevisionId: rev.id,
        importedRevisionId: rev.id,
        importHash: digest,
        version: old ? old.version + 1 : 1,
        updatedAt: new Date(),
      })
      .where(eq(content.id, row.id));
    await tx.insert(auditLog).values({
      action: 'library.import',
      entityType: 'content',
      entityId: row.id,
      diff: { revisionId: rev.id, source: entry.meta.source },
    });
    return old ? 'UPDATED' : 'MIGRATED';
  });
}

async function main() {
  const { values } = parseArgs({
    options: { folder: { type: 'string' }, apply: { type: 'boolean' }, key: { type: 'string' } },
  });
  if (!values.folder) throw Error('--folder is required. Preview by default, --apply to import.');
  const dir = resolve(values.folder);
  const parsed = z
    .array(libraryEntrySchema)
    .safeParse(JSON.parse(await readFile(join(dir, 'entries.json'), 'utf8')));
  if (!parsed.success)
    throw Error(
      JSON.stringify(parsed.error.issues.map((i) => ({ path: i.path, code: i.code })).slice(0, 15)),
    );
  const entries = parsed.data.filter(
    (e) => !values.key || values.key === e.meta.source + ':' + e.meta.key,
  );
  const keys = entries.map((e) => e.meta.source + ':' + e.meta.key);
  if (!entries.length || new Set(keys).size !== keys.length)
    throw Error('Empty selection or duplicate source keys');
  const config = loadConfig();
  const pool = createPool(config.DATABASE_URL);
  const storage = privateStore(config);
  const report: Record<string, string> = {};
  try {
    if (values.apply) {
      await ensurePrivate(storage);
      const files = new Set(entries.flatMap((e) => e.meta.files.map((f) => f.digest)));
      for (const sha of files) await storeBlob(storage, dir, sha);
    }
    const db = createDb(pool);
    for (const entry of entries) {
      const key = entry.meta.source + ':' + entry.meta.key;
      try {
        report[key] = await apply(db, entry, !values.apply);
      } catch (err) {
        report[key] = 'FAILED';
        throw err;
      }
    }
  } finally {
    await pool.end();
    storage.client.destroy();
    await writeFile(
      join(dir, values.apply ? 'import-report.json' : 'dry-run.json'),
      JSON.stringify(report, null, 2),
    );
    const counts: Record<string, number> = {};
    for (const result of Object.values(report)) counts[result] = (counts[result] ?? 0) + 1;
    process.stdout.write(JSON.stringify(counts) + '\n');
    await writeFile(
      join(dir, 'run-' + new Date().toISOString().replaceAll(':', '-') + '.json'),
      JSON.stringify({ apply: !!values.apply, counts, report }, null, 2),
    );
    if (counts.CONFLICT) process.exitCode = 2;
  }
}
main().catch((err: unknown) => {
  process.stderr.write(
    (err instanceof Error && !err.message.startsWith('Failed query')
      ? err.message
      : 'Import failed; see local report') + '\n',
  );
  process.exitCode = 1;
});
