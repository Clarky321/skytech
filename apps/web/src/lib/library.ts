import type { LibraryCard } from '@skytech/contracts';
export const collections = {
  academy: 'Академия инфраструктуры',
  practicum: 'Яндекс Практикум',
  workspace: 'Материалы редакции',
};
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
