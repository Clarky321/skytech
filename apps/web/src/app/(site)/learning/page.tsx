import type { LibraryCard } from '@skytech/contracts';
import { BookOpenIcon, PlusIcon, PrinterIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookmarkedList, ResumeReading } from '@/components/site/bookmarked-list';
import { CatalogEntries, LearningCard, materialLabel } from '@/components/site/learning-catalog';
import {
  collections,
  collectionViews,
  collectionPath,
  filterLibrary,
  inBranch,
  catalogEntries,
  branchDocument,
  readLibraryPath,
  samePath,
  newLibraryPath,
  readerPath,
  learningTitle,
  type CollectionView,
} from '@/lib/library';
import { adminApi } from '@/lib/api/server';

const collectionInfo = [
  {
    view: 'academy',
    description: 'Системное администрирование, инфраструктура и практические уроки.',
    cover: 'servers',
  },
  {
    view: 'practicum',
    description: 'Программа курса, учебные темы и технические материалы.',
    cover: 'topology',
  },
  {
    view: 'workspace',
    description: 'Собственные курсы, инструкции и заметки редакции.',
    cover: 'reference',
  },
] as const;
const utilityInfo = [
  { view: 'labs', description: 'Практические работы и задания.', cover: 'hardware' },
  { view: 'commands', description: 'Команды, параметры и примеры.', cover: 'terminal' },
] as const;

function CatalogNav({ view }: { view: CollectionView }) {
  return (
    <nav className="library-tabs" aria-label="Учебные коллекции">
      <Link href="/learning">Все направления</Link>
      {Object.entries(collectionViews).map(([v, label]) => (
        <Link key={v} href={collectionPath(v)} aria-current={view === v ? 'page' : undefined}>
          {label}
        </Link>
      ))}
      <Link href="/tools">Инструменты</Link>
    </nav>
  );
}

function Overview({ cards }: { cards: LibraryCard[] }) {
  return (
    <>
      <header className="learning-header">
        <div>
          <h1>Обучение</h1>
          <p>Учебные программы и практические материалы для IT-специалистов.</p>
        </div>
        <Link className="learning-primary" href={newLibraryPath('workspace', [], 'module')}>
          <PlusIcon aria-hidden /> Добавить курс
        </Link>
      </header>
      <nav className="learning-quick-links" aria-label="Мои материалы">
        <Link href={collectionPath('favorites')}>Избранное</Link>
        <Link href={collectionPath('resume')}>Продолжить чтение</Link>
      </nav>
      <section className="learning-section" aria-labelledby="directions">
        <h2 id="directions">Учебные направления</h2>
        <div className="learning-grid">
          {collectionInfo.map((item) => (
            <LearningCard
              key={item.view}
              href={collectionPath(item.view)}
              title={collections[item.view]}
              cover={item.cover}
              description={item.description}
              detail={materialLabel(filterLibrary(cards, item.view).length)}
            />
          ))}
        </div>
      </section>
      <section className="learning-section" aria-labelledby="practice">
        <h2 id="practice">Практика и справочники</h2>
        <div className="learning-grid">
          {utilityInfo.map((item) => (
            <LearningCard
              key={item.view}
              href={collectionPath(item.view)}
              title={collectionViews[item.view]}
              cover={item.cover}
              description={item.description}
              detail={materialLabel(filterLibrary(cards, item.view).length)}
            />
          ))}
          <LearningCard
            href="/tools"
            title="Инструменты"
            description="Интерактивные расчёты и модели."
            cover="monitoring"
            detail="Открыть инструменты"
          />
        </div>
      </section>
    </>
  );
}

export default async function Learning({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; path?: string | string[] }>;
}) {
  const { view: requested, path: requestedPath } = await searchParams;
  const cards = await adminApi<LibraryCard[]>('/admin/library/catalog');
  if (!requested)
    return (
      <div className="learning-catalog">
        <Overview cards={cards} />
      </div>
    );
  if (!Object.hasOwn(collectionViews, requested)) notFound();
  const view = requested as CollectionView;
  const selected = filterLibrary(cards, view);
  const path = readLibraryPath(requestedPath);
  const root = catalogEntries(selected, []);
  const primary =
    view === 'academy' && root.some((entry) => entry.path?.[0] === 'Учебные модули')
      ? ['Учебные модули']
      : view === 'practicum' &&
          root.length === 1 &&
          root[0]?.card?.meta.kind === 'page' &&
          root[0].path
        ? root[0].path
        : [];
  const currentPath = path.length ? path : primary;
  const isPersonal = view === 'favorites' || view === 'resume';
  const overview = !path.length || samePath(currentPath, primary);
  const owner = branchDocument(selected, currentPath);
  const entries = catalogEntries(selected, currentPath);
  if (path.length && !owner && !entries.length) notFound();
  const other =
    !path.length && primary.length
      ? root.filter((entry) => !entry.path || !samePath(entry.path, primary))
      : [];
  const source = Object.hasOwn(collections, view)
    ? (view as LibraryCard['meta']['source'])
    : 'workspace';
  const addKind =
    view === 'labs' ? 'lab' : view === 'commands' ? 'command' : overview ? 'module' : 'page';
  const branchCount =
    selected.filter((card) => inBranch(card, currentPath)).length + (owner ? 1 : 0);
  const printQuery = new URLSearchParams({ view });
  for (const segment of path) printQuery.append('path', segment);
  return (
    <div className="learning-catalog">
      <nav className="learning-crumbs" aria-label="Путь обучения">
        <Link href="/learning">Обучение</Link>
        {path.length ? (
          <Link href={collectionPath(view)}>{collectionViews[view]}</Link>
        ) : (
          <span>{collectionViews[view]}</span>
        )}
        {path.map((name, index) => {
          const prefix = path.slice(0, index + 1);
          if (samePath(prefix, primary) && index < path.length - 1) return null;
          const label = learningTitle(branchDocument(selected, prefix)?.title ?? name);
          return index === path.length - 1 ? (
            <span key={index} aria-current="page">
              {label}
            </span>
          ) : (
            <Link key={index} href={collectionPath(view, prefix)}>
              {label}
            </Link>
          );
        })}
      </nav>
      <header className={overview ? 'learning-header' : 'learning-header learning-header-branch'}>
        <div>
          <h1>
            {learningTitle(
              path.length
                ? (owner?.title ?? path[path.length - 1] ?? collectionViews[view])
                : collectionViews[view],
            )}
          </h1>
          {!isPersonal && (
            <p>
              {materialLabel(path.length ? branchCount : selected.length)}
              {owner?.excerpt && ' · ' + owner.excerpt}
            </p>
          )}
        </div>
        {!isPersonal && (
          <Link className="learning-primary" href={newLibraryPath(source, currentPath, addKind)}>
            <PlusIcon aria-hidden />{' '}
            {overview && addKind === 'module' ? 'Добавить курс' : 'Добавить материал'}
          </Link>
        )}
      </header>
      <CatalogNav view={view} />
      {view === 'resume' ? (
        <ResumeReading cards={cards} />
      ) : view === 'favorites' ? (
        <BookmarkedList cards={cards} />
      ) : (
        <>
          <section className="learning-section" aria-labelledby="program">
            <div className="learning-section-header">
              <h2 id="program">{overview ? 'Программа и материалы' : 'Темы раздела'}</h2>
              {branchCount > 0 && (
                <Link className="reader-action" href={'/learning/print?' + printQuery.toString()}>
                  <PrinterIcon aria-hidden /> Версия для печати
                </Link>
              )}
            </div>
            {owner && (
              <div className="learning-owner">
                <Link href={readerPath(owner)}>
                  <BookOpenIcon aria-hidden /> Открыть материал раздела
                </Link>
                <Link href={'/admin/content/' + owner.id}>Редактировать</Link>
                <Link href={readerPath(owner) + '#library-settings'}>Расположение и файлы</Link>
              </div>
            )}
            <CatalogEntries entries={entries} view={view} cards={overview} />
          </section>
          {other.length > 0 && (
            <section className="learning-section" aria-labelledby="additional">
              <h2 id="additional">Другие материалы</h2>
              <CatalogEntries entries={other} view={view} cards />
            </section>
          )}
        </>
      )}
    </div>
  );
}
