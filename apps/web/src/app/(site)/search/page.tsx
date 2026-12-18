import type { SearchHit } from '@skytech/contracts';
import { kinds } from '@/lib/library';
import Link from 'next/link';
import { searchApi } from '@/lib/api/server';
const labels: Record<string, string> = {
  academy: 'Академия',
  workspace: 'Материалы редакции',
  practicum: 'Яндекс Практикум',
  article: 'Статьи',
  page: 'Страницы',
};
export const metadata = { title: 'Поиск', robots: { index: false, follow: false } };
function highlight(text: string, q: string) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  return i === -1 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; section?: string; kind?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? '').trim().slice(0, 160);
  const hits = q
    ? await searchApi(
        q,
        Object.hasOwn(labels, params.section ?? '') ? (params.section ?? '') : '',
        Object.hasOwn(kinds, params.kind ?? '') ? (params.kind ?? '') : '',
      )
    : [];
  return (
    <main className="library-index">
      <header className="library-heading">
        <h1>Поиск по SkyTech</h1>
      </header>
      <form className="knowledge-search" action="/search">
        <input
          type="search"
          aria-label="Запрос"
          name="q"
          maxLength={160}
          defaultValue={q}
          placeholder="Команда, термин или код ошибки"
        />
        <select aria-label="Раздел" name="section" defaultValue={params.section ?? ''}>
          <option value="">Все разделы</option>
          {Object.entries(labels).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <select aria-label="Тип материала" name="kind" defaultValue={params.kind ?? ''}>
          <option value="">Все типы</option>
          {Object.entries(kinds).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <button>Найти</button>
      </form>
      {q && (
        <p className="collection-bar">
          {hits.length
            ? 'Найдено: ' + String(hits.length)
            : 'Совпадений нет. Попробуйте другое слово.'}
        </p>
      )}
      {hits.map((h: SearchHit) => (
        <article className="search-result" key={h.path}>
          <small>{[labels[h.section], h.category].filter(Boolean).join(' · ')}</small>
          <h2>
            <Link href={h.path}>{highlight(h.title, q)}</Link>
          </h2>
          <p>{highlight(h.snippet, q)}</p>
        </article>
      ))}
    </main>
  );
}
