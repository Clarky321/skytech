import type { DocBlock, SkyDocument } from '@skytech/contracts';
/** Section boundaries in the Academy source. Subheadings inherit the enclosing section. */
const boundaries: Record<string, string> = {
  'Перед началом': 'Теория',
  'Цель и термины': 'Теория',
  Подготовка: 'Практика',
  Приёмка: 'Практика',
  'Диагностика и восстановление': 'Справочник',
  Итоги: 'Шпаргалка',
  'Проверка знаний': 'Проверка знаний',
  Источники: 'Полезные ссылки',
  'Связанные уроки': 'Полезные ссылки',
};
export function lessonParts(doc: SkyDocument) {
  const sections = new Map<string, DocBlock[]>();
  let active = 'Теория';
  for (const block of doc.content) {
    if (block.type === 'heading') {
      const title =
        block.content
          ?.map((n) => (n.type === 'text' ? n.text : ''))
          .join('')
          .trim() ?? '';
      active = boundaries[title] ?? active;
    }
    if (block.type === 'taskList') active = 'Практика';
    const items = sections.get(active) ?? [];
    items.push(block);
    sections.set(active, items);
  }
  const commands = doc.content.filter((b) => b.type === 'codeBlock');
  if (commands.length) sections.set('Команды', commands);
  return sections;
}
