import type { LibraryImportLog } from '@skytech/contracts';
import Link from 'next/link';
import { AdminPageHeader } from '@/components/admin/admin-shell';
import { adminApi } from '@/lib/api/server';
import { formatDateTime } from '@/lib/utils';
export default async function Imports() {
  const rows = await adminApi<LibraryImportLog[]>('/admin/library/imports');
  return (
    <>
      <AdminPageHeader
        title="Журнал импорта"
        description="Последние 200 ревизий, записанных импортёром."
      />
      {rows.length ? (
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th>Время</th>
              <th>Источник</th>
              <th>Материал</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="py-2">{formatDateTime(row.at)}</td>
                <td>{row.source === 'academy' ? 'Академия' : 'Яндекс Практикум'}</td>
                <td>
                  {row.entityId && (
                    <Link className="text-primary" href={'/admin/content/' + row.entityId}>
                      Открыть в редакторе
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>Записей пока нет.</p>
      )}
    </>
  );
}
