import { describe, expect, it } from 'vitest';
import type { LibraryCard } from '@skytech/contracts';
import { branchDocument, catalogEntries, collectionPath, readLibraryPath } from './library';

function card(
  key: string,
  title: string,
  path: string[],
  kind: LibraryCard['meta']['kind'] = 'page',
  order = 0,
): LibraryCard {
  return {
    id: key,
    title,
    excerpt: '',
    meta: {
      key,
      source: 'workspace',
      path,
      kind,
      order,
      files: [],
      difficulty: '',
      sourceVersion: '1',
    },
  };
}

describe('learning catalog', () => {
  it('joins real parent documents with nested topics and retains virtual folders and direct materials', () => {
    const root = card('course', 'Курс', [], 'module', 2);
    const first = card('first', 'Тема', ['Курс']);
    const second = card('second', 'Материал', ['Курс', 'Тема']);
    const direct = card('direct', 'Заметка', [], 'page', 1);
    const virtual = card('virtual', 'Справка', ['Документы'], 'reference', 3);
    const items = [root, first, second, direct, virtual];
    expect(
      catalogEntries(items, []).map((entry) => [entry.title, entry.count, entry.path]),
    ).toEqual([
      ['Заметка', 1, undefined],
      ['Курс', 3, ['Курс']],
      ['Документы', 1, ['Документы']],
    ]);
    expect(catalogEntries(items, ['Курс'])[0]).toMatchObject({
      card: first,
      path: ['Курс', 'Тема'],
      count: 2,
    });
    expect(catalogEntries(items, ['Курс', 'Тема'])[0]).toMatchObject({ card: second });
    expect(branchDocument(items, ['Курс', 'Тема'])).toEqual(first);
  });
  it('preserves a course link before it has children and uses the original path after renaming', () => {
    const course = card('empty', 'Новое название', [], 'module');
    course.meta.sourceTitle = 'Первоначальное название';
    const entry = catalogEntries([course], [])[0];
    expect(entry?.path).toEqual(['Первоначальное название']);
    expect(branchDocument([course], ['Первоначальное название'])).toEqual(course);
    const path = ['Сети / DNS', 'IP & VLAN'];
    const query = new URL(collectionPath('workspace', path), 'http://localhost').searchParams;
    expect(readLibraryPath(query.getAll('path'))).toEqual(path);
  });
});
