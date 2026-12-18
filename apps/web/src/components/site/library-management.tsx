'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import type { LibraryDetail } from '@skytech/contracts';
type Props = Pick<LibraryDetail, 'id' | 'version'> & { path: string[]; order: number };
export function LibraryManagement({ id, version, path, order }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  async function submit(form: FormData, attachment: boolean) {
    setBusy(true);
    setMessage('');
    try {
      if (attachment) {
        await api('/admin/library/' + id + '/files', { method: 'POST', form });
      } else {
        const pathValue = form.get('path');
        if (typeof pathValue !== 'string') throw new Error('Проверьте путь');
        await api('/admin/library/' + id + '/location', {
          method: 'PUT',
          body: {
            version,
            path: pathValue
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
            order: Number(form.get('order')),
          },
        });
      }
      setMessage('Сохранено');
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="library-settings">
      <summary>Файлы и расположение</summary>
      <form id="library-settings" className="scroll-mt-24" action={(data) => submit(data, false)}>
        <label>
          Путь раздела, по одному уровню на строку
          <textarea name="path" defaultValue={path.join('\n')} />
        </label>
        <label>
          Порядок в разделе
          <input type="number" min="0" max="100000" required defaultValue={order} name="order" />
        </label>
        <button disabled={busy}>Сохранить расположение</button>
      </form>
      <form action={(data) => submit(data, true)}>
        <label>
          Защищённое вложение
          <input
            required
            type="file"
            name="file"
            accept=".txt,image/jpeg,image/png,image/webp,image/gif"
          />
        </label>
        <button disabled={busy}>Добавить файл</button>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
