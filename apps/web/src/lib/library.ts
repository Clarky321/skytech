import type { LibraryCard } from '@skytech/contracts';
export const collections = {
  academy: 'Академия инфраструктуры',
  practicum: 'Яндекс Практикум',
  workspace: 'Материалы редакции',
};
export const collectionViews = {
  ...collections,
  labs: 'Лаборатории',
  commands: 'Команды',
  favorites: 'Избранное',
  resume: 'Продолжить чтение',
};
export type CollectionView = keyof typeof collectionViews;
export function collectionPath(view: string, path: readonly string[] = []) {
  const query = new URLSearchParams({ view });
  for (const segment of path) query.append('path', segment);
  return '/learning?' + query.toString();
}
export function readLibraryPath(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}
export function branchLabel(card: LibraryCard) {
  return card.meta.sourceTitle ?? card.title;
}
export function learningTitle(title: string) {
  return title.replace(/^(\d+(?:\.\d+)*\.)(?=\p{L})/u, '$1 ');
}
export function samePath(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}
export interface CatalogEntry {
  title: string;
  path?: string[];
  card?: LibraryCard;
  count: number;
  order: number;
  key: string;
}
/** A folder can have its own document or exist solely as a parent of other documents. */
export function catalogEntries(cards: LibraryCard[], path: readonly string[]): CatalogEntry[] {
  const direct = cards.filter((c) => samePath(c.meta.path, path));
  const children = new Map<string, LibraryCard[]>();
  for (const card of cards) {
    if (!inBranch(card, path) || card.meta.path.length <= path.length) continue;
    const label = card.meta.path[path.length];
    if (label === undefined) continue;
    const items = children.get(label) ?? [];
    items.push(card);
    children.set(label, items);
  }
  const paired = new Set<string>();
  const entries: CatalogEntry[] = [];
  for (const [label, items] of children) {
    const card = direct.find(
      (c) => branchLabel(c) === label && items.some((item) => item.meta.source === c.meta.source),
    );
    if (card) paired.add(card.id);
    entries.push({
      key: 'folder:' + label,
      title: card?.title ?? label,
      path: [...path, label],
      card,
      count: items.length + (card ? 1 : 0),
      order: card?.meta.order ?? Math.min(...items.map((item) => item.meta.order)),
    });
  }
  for (const card of direct) {
    if (!paired.has(card.id))
      entries.push({
        key: card.id,
        title: card.title,
        card,
        count: 1,
        order: card.meta.order,
        ...(card.meta.kind === 'module' ? { path: [...path, branchLabel(card)] } : {}),
      });
  }
  return entries.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'ru'));
}

export function branchDocument(cards: LibraryCard[], path: readonly string[]) {
  if (!path.length) return undefined;
  return cards.find(
    (card) =>
      samePath(card.meta.path, path.slice(0, -1)) && branchLabel(card) === path[path.length - 1],
  );
}

export function newLibraryPath(
  source: LibraryCard['meta']['source'],
  path: readonly string[],
  kind: LibraryCard['meta']['kind'] = 'page',
) {
  const query = new URLSearchParams({ type: 'page', library: source, kind });
  for (const segment of path) query.append('path', segment);
  return '/admin/content/new?' + query.toString();
}
export const kinds = {
  lesson: 'Урок',
  module: 'Модуль',
  reference: 'Справочник',
  command: 'Команда',
  lab: 'Лаборатория',
  page: 'Материал',
};
export function readerPath(card: LibraryCard) {
  return '/learning/' + card.meta.source + '/' + card.meta.key;
}
export function inBranch(card: LibraryCard, path: readonly string[]) {
  return path.every((name, index) => card.meta.path[index] === name);
}
export function filterLibrary(cards: LibraryCard[], view: string) {
  if (view === 'commands') return cards.filter((c) => c.meta.kind === 'command');
  if (view === 'labs') return cards.filter((c) => ['lesson', 'lab'].includes(c.meta.kind));
  return cards.filter((c) => c.meta.source === view);
}
