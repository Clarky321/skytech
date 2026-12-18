'use client';

import type { AdminContentDetail, ContentType, LibraryCreateInput } from '@skytech/contracts';
import { libraryCreateSchema, templates } from '@skytech/contracts';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { useAdmin } from '@/components/admin/admin-context';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api/client';
import { collections, kinds } from '@/lib/library';

export function NewContentForm({
  type,
  initialLibrary,
}: {
  type: ContentType;
  initialLibrary?: LibraryCreateInput;
}) {
  const router = useRouter();
  const { can } = useAdmin();
  const [title, setTitle] = useState('');
  const [staffOnly, setStaffOnly] = useState(!!initialLibrary && can('content.edit_any'));
  const [source, setSource] = useState<LibraryCreateInput['source']>(
    initialLibrary?.source ?? 'workspace',
  );
  const [kind, setKind] = useState<LibraryCreateInput['kind']>(initialLibrary?.kind ?? 'page');
  const [path, setPath] = useState(initialLibrary?.path.join('\n') ?? '');
  const [order, setOrder] = useState('');
  const [template, setTemplate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const library = staffOnly
        ? libraryCreateSchema.parse({
            source,
            kind,
            path: path
              .split('\n')
              .map((part) => part.trim())
              .filter(Boolean),
            order: order === '' ? undefined : Number(order),
          })
        : undefined;
      const created = await api<AdminContentDetail>('/admin/content', {
        method: 'POST',
        body: { type, title, staffOnly, library, template: template || undefined },
      });
      router.replace(`/admin/content/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать материал');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-4 rounded-xl border bg-card p-6">
      <Field
        label="Название"
        htmlFor="new-title"
        error={error ?? undefined}
        hint="Адрес страницы (slug) будет создан автоматически."
      >
        <Input
          id="new-title"
          required={staffOnly}
          autoFocus
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
          }}
          placeholder={type === 'page' ? 'О проекте' : 'Настройка DNS в Windows Server 2022'}
          maxLength={200}
        />
      </Field>
      {can('content.edit_any') && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={staffOnly}
            onChange={(e) => {
              setStaffOnly(e.target.checked);
            }}
          />
          Закрытый материал библиотеки (для редакции)
        </label>
      )}
      {staffOnly && (
        <fieldset className="grid gap-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">Место в учебной библиотеке</legend>
          <Field label="Коллекция" htmlFor="library-source">
            <select
              id="library-source"
              className="rounded-md border bg-background p-2"
              value={source}
              onChange={(e) => {
                setSource(e.target.value as LibraryCreateInput['source']);
                setPath('');
              }}
            >
              {Object.entries(collections).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Тип материала" htmlFor="library-kind">
            <select
              id="library-kind"
              className="rounded-md border bg-background p-2"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as LibraryCreateInput['kind']);
              }}
            >
              {Object.entries(kinds).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Путь раздела"
            htmlFor="library-path"
            hint="Один уровень на строку. Новый путь создаёт новую группу."
          >
            <textarea
              id="library-path"
              className="min-h-20 rounded-md border bg-background p-2 text-sm"
              value={path}
              onChange={(e) => {
                setPath(e.target.value);
              }}
            />
          </Field>
          <Field
            label="Порядок"
            htmlFor="library-order"
            hint="Оставьте пустым, чтобы добавить в конец раздела."
          >
            <Input
              id="library-order"
              type="number"
              min={0}
              max={100000}
              value={order}
              onChange={(e) => {
                setOrder(e.target.value);
              }}
            />
          </Field>
        </fieldset>
      )}
      <Field label="Шаблон" htmlFor="template">
        <select
          className="rounded-md border bg-background p-2"
          id="template"
          value={template}
          onChange={(e) => {
            setTemplate(e.target.value);
          }}
        >
          <option value="">Пустой документ</option>
          {Object.keys(templates).map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </Field>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : null} Создать и открыть редактор
        </Button>
      </div>
    </form>
  );
}
