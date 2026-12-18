'use client';
import { useEffect, useState } from 'react';
import { BookmarkIcon, PrinterIcon, CheckIcon } from 'lucide-react';

const key = 'skytech:bookmarks:v1';
function saved(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export function useBookmarks() {
  const [ids, set] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => {
      set(saved());
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener(key, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(key, sync);
    };
  }, []);
  return ids;
}
export function Bookmark({ id }: { id: string }) {
  const active = useBookmarks().includes(id);
  return (
    <button
      className="reader-action"
      aria-pressed={active}
      onClick={() => {
        const ids = saved();
        localStorage.setItem(
          key,
          JSON.stringify(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]),
        );
        window.dispatchEvent(new Event(key));
      }}
    >
      {active ? <CheckIcon /> : <BookmarkIcon />}
      {active ? 'В избранном' : 'В избранное'}
    </button>
  );
}
export function RememberLesson({ id }: { id: string }) {
  useEffect(() => {
    try {
      localStorage.setItem('skytech:last-read', id);
    } catch {
      /* Browser storage can be disabled. */
    }
  }, [id]);
  return null;
}
export function PrintButton() {
  return (
    <button
      className="reader-action"
      onClick={() => {
        window.print();
      }}
    >
      <PrinterIcon />
      Печать / PDF
    </button>
  );
}
