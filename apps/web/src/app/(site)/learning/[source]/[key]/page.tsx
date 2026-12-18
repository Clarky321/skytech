import type { LibraryCard, LibraryDetail } from '@skytech/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LibraryManagement } from '@/components/site/library-management';
import { ArticleBody } from '@/components/site/article-body';
import { LibraryTree } from '@/components/site/library-tree';
import { RememberLesson } from '@/components/site/library-controls';
import { Bookmark, PrintButton } from '@/components/site/library-controls';
import { adminApi, adminApiOrNull } from '@/lib/api/server';
import {
  collections,
  kinds,
  readerPath,
  inBranch,
  collectionPath,
  newLibraryPath,
  branchLabel,
  branchDocument,
} from '@/lib/library';
export default async function Reader({
  params,
  searchParams,
}: {
  searchParams: Promise<{ part?: string }>;
  params: Promise<{ source: string; key: string }>;
}) {
  const { source, key } = await params;
  const { part } = await searchParams;
  if (!Object.hasOwn(collections, source) || !/^[a-z0-9-]{1,180}$/.test(key)) notFound();
  const [item, catalog] = await Promise.all([
    adminApiOrNull<LibraryDetail>(
      '/admin/library/read/' +
        source +
        '/' +
        key +
        (part ? '?part=' + encodeURIComponent(part) : ''),
    ),
    adminApi<LibraryCard[]>('/admin/library/catalog'),
  ]);
  if (!item) notFound();
  const { meta } = item;
  const group = catalog.filter((c) => c.meta.source === source);
  const parents = meta.path.map((_, i) => branchDocument(group, meta.path.slice(0, i + 1)));
  const descendants = group.filter(
    (c) =>
      c.meta.path.length === meta.path.length + 1 &&
      inBranch(c, [...meta.path, meta.sourceTitle ?? item.title]),
  );
  const peers = group.filter(
    (c) => c.meta.path.length === meta.path.length && inBranch(c, meta.path),
  );
  const idx = peers.findIndex((c) => c.id === item.id);
  const prev = peers[idx - 1],
    next = peers[idx + 1];
  return (
    <main className="library-reader">
      <nav aria-label="Хлебные крошки" className="reader-crumbs">
        <Link href="/learning">Обучение</Link>
        {' / '}
        <Link href={collectionPath(source)}>{collections[meta.source]}</Link>
        {meta.path.map((name, i) => (
          <span key={i}>
            {' '}
            /{' '}
            <Link href={collectionPath(source, meta.path.slice(0, i + 1))}>
              {parents[i]?.title ?? name}
            </Link>
          </span>
        ))}
      </nav>
      <RememberLesson id={item.id} />
      <div className="reader-columns">
        <nav className="reader-directory" aria-label="Дерево разделов">
          <details>
            <summary>Дерево разделов</summary>
            <LibraryTree cards={group} current={item} />
          </details>
        </nav>
        <article>
          <header className="library-heading">
            <p>
              {kinds[meta.kind]} · {item.minutes} мин {meta.difficulty && ' · ' + meta.difficulty}
            </p>
            <h1>{item.title}</h1>
            {item.excerpt && <div>{item.excerpt}</div>}
          </header>
          <div className="reader-actions">
            <Bookmark id={item.id} />
            <PrintButton />
            <Link href={'/admin/content/' + item.id}>Редактировать</Link>
            <Link href={newLibraryPath(meta.source, [...meta.path, branchLabel(item)], 'page')}>
              Добавить подраздел
            </Link>
          </div>
          {item.parts.length > 0 && (
            <nav className="library-tabs" aria-label="Части урока">
              {['', ...item.parts].map((label) => (
                <Link
                  aria-current={(part ?? '') === label ? 'page' : undefined}
                  href={readerPath(item) + (label ? '?part=' + encodeURIComponent(label) : '')}
                  key={label}
                >
                  {label || 'Весь урок'}
                </Link>
              ))}
            </nav>
          )}
          <ArticleBody html={item.html} />
          <LibraryManagement
            id={item.id}
            version={item.version}
            path={meta.path}
            order={meta.order}
          />
          {meta.files.length > 0 && (
            <section>
              <h2>Файлы</h2>
              {meta.files.map((f) => (
                <a
                  key={f.digest + f.name}
                  className="library-row"
                  href={'/api/admin/library/files/' + f.digest + '/download'}
                >
                  {f.name}
                </a>
              ))}
            </section>
          )}
          {descendants.length > 0 && (
            <section>
              <h2>В разделе</h2>
              <Link
                className="reader-action"
                href={collectionPath(source, [...meta.path, branchLabel(item)])}
              >
                Все темы раздела →
              </Link>
              {descendants.map((c) => (
                <Link className="library-row" key={c.id} href={readerPath(c)}>
                  {c.title}
                </Link>
              ))}
              <Link href={'/learning/print?parent=' + item.id}>Напечатать раздел</Link>
            </section>
          )}
          <nav aria-label="Соседние материалы" className="collection-bar">
            {prev && <Link href={readerPath(prev)}>← {prev.title}</Link>}
            {next && <Link href={readerPath(next)}>{next.title} →</Link>}
          </nav>
        </article>
        <aside>
          <div>
            <h2>Содержание</h2>
            {item.toc.map((h) => (
              <a href={'#' + h.id} key={h.id}>
                {h.text}
              </a>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
