import { notFound } from 'next/navigation';
import type { LibraryCard, LibraryDetail } from '@skytech/contracts';
import { ArticleBody } from '@/components/site/article-body';
import { PrintButton } from '@/components/site/library-controls';
import {
  filterLibrary,
  inBranch,
  collections,
  branchDocument,
  readLibraryPath,
} from '@/lib/library';
import { adminApi } from '@/lib/api/server';
export default async function PrintCollection({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; parent?: string; path?: string | string[] }>;
}) {
  const { view = 'academy', parent, path: requestedPath } = await searchParams;
  const cards = await adminApi<LibraryCard[]>('/admin/library/catalog');
  const path = readLibraryPath(requestedPath);
  const viewCards = filterLibrary(cards, view);
  const root = parent ? cards.find((c) => c.id === parent) : branchDocument(viewCards, path);
  if (parent && !root) notFound();
  const selected =
    parent && root
      ? cards.filter(
          (c) =>
            c.id === root.id ||
            (c.meta.source === root.meta.source &&
              inBranch(c, [...root.meta.path, root.meta.sourceTitle ?? root.title])),
        )
      : viewCards.filter((c) => c.id === root?.id || inBranch(c, path));
  if (!selected.length) notFound();
  selected.sort(
    (a, b) =>
      a.meta.path.join('/').localeCompare(b.meta.path.join('/'), 'ru') ||
      a.meta.order - b.meta.order,
  );
  const papers: LibraryDetail[] = [];
  for (let i = 0; i < selected.length; i += 8) {
    papers.push(
      ...(await Promise.all(
        selected
          .slice(i, i + 8)
          .map((c) =>
            adminApi<LibraryDetail>('/admin/library/read/' + c.meta.source + '/' + c.meta.key),
          ),
      )),
    );
  }
  return (
    <main className="print-reader">
      <header className="library-heading">
        <h1>
          {root?.title ??
            path[path.length - 1] ??
            (Object.hasOwn(collections, view)
              ? collections[view as keyof typeof collections]
              : 'Учебная подборка')}
        </h1>
        <PrintButton />
      </header>
      <ol>
        {papers.map((p) => (
          <li key={p.id}>
            <a href={'#p-' + p.id}>{p.title}</a>
          </li>
        ))}
      </ol>
      {papers.map((p) => (
        <article key={p.id} id={'p-' + p.id}>
          <h2>{p.title}</h2>
          <ArticleBody html={p.html} />
        </article>
      ))}
    </main>
  );
}
