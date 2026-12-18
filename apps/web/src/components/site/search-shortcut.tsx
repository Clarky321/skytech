'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { SearchIcon } from 'lucide-react';
export function SearchShortcut() {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.push('/search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [router]);
  return (
    <Link className="reader-action" href="/search" aria-label="Поиск (Ctrl+K)">
      <SearchIcon />
      <kbd className="hidden sm:inline">Ctrl K</kbd>
    </Link>
  );
}
