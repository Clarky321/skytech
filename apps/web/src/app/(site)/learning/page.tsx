import type { LibraryCard } from '@skytech/contracts';
import Link from 'next/link';
import { BookmarkedList, ResumeReading } from '@/components/site/bookmarked-list';
import { LibraryTree } from '@/components/site/library-tree';
import { collections, filterLibrary } from '@/lib/library';
import { adminApi } from '@/lib/api/server';

const tabs = {
  ...collections,
  labs: 'Лаборатории',
  commands: 'Команды',
  favorites: 'Избранное',
  resume: 'Продолжить чтение',
};
export default async function Learning({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const requested = (await searchParams).view ?? 'academy';
  const view = Object.hasOwn(tabs, requested) ? (requested as keyof typeof tabs) : 'academy';
  const cards = await adminApi<LibraryCard[]>('/admin/library/catalog');
  const selected = filterLibrary(cards, view);
  return (
    <main className="library-index">
      <header className="library-heading">
        <p>Учебная библиотека</p>
        <h1>{tabs[view]}</h1>
      </header>
      <nav className="library-tabs" aria-label="Учебные коллекции">
        {Object.entries(tabs).map(([v, label]) => (
          <Link key={v} href={'/learning?view=' + v} aria-current={view === v ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {view === 'resume' ? (
        <ResumeReading cards={cards} />
      ) : view === 'favorites' ? (
        <BookmarkedList cards={cards} />
      ) : (
        <>
          <div className="collection-bar">
            <span>Материалов · {selected.length}</span>
            {selected.length > 0 && (
              <Link href={'/learning/print?view=' + view}>Версия для печати</Link>
            )}
          </div>
          <LibraryTree cards={selected} />
        </>
      )}
    </main>
  );
}
