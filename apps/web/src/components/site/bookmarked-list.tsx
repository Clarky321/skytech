'use client';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import type { LibraryCard } from '@skytech/contracts';
import { readerPath } from '@/lib/library';
import { useBookmarks } from './library-controls';
const subscribe = () => () => {};
function lastRead() {
  try {
    return localStorage.getItem('skytech:last-read');
  } catch {
    return null;
  }
}
export function ResumeReading({ cards }: { cards: LibraryCard[] }) {
  const last = useSyncExternalStore(subscribe, lastRead, () => null);
  const item = cards.find((c) => c.id === last);
  return item ? (
    <Link className="library-row" href={readerPath(item)}>
      {item.title} →
    </Link>
  ) : (
    <p>Откройте любой материал библиотеки. Здесь появится ссылка для продолжения чтения.</p>
  );
}
export function BookmarkedList({ cards }: { cards: LibraryCard[] }) {
  const ids = useBookmarks();
  const list = cards.filter((c) => ids.includes(c.id));
  return list.length ? (
    list.map((c) => (
      <Link className="library-row" key={c.id} href={readerPath(c)}>
        {c.title}
      </Link>
    ))
  ) : (
    <p>Откройте материал и нажмите «В избранное». Закладки сохраняются в этом браузере.</p>
  );
}
