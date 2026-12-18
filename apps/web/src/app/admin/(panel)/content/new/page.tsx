import type { Metadata } from 'next';
import { libraryCreateSchema } from '@skytech/contracts';
import { readLibraryPath } from '@/lib/library';
import { AdminPageHeader } from '@/components/admin/admin-shell';
import { NewContentForm } from './new-content-form';

export const metadata: Metadata = { title: 'Новый материал' };

export default async function NewContentPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    library?: string;
    kind?: string;
    path?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const type = params.type === 'page' ? 'page' : 'article';
  const placement = libraryCreateSchema.safeParse({
    source: params.library,
    kind: params.kind ?? 'page',
    path: readLibraryPath(params.path),
  });
  return (
    <div className="mx-auto max-w-2xl">
      <AdminPageHeader
        title={
          placement.success
            ? 'Новый учебный материал'
            : type === 'page'
              ? 'Новая страница'
              : 'Новая статья'
        }
        description="Задайте название — дальше откроется редактор. Черновик видите только вы и редакторы."
      />
      <NewContentForm type={type} initialLibrary={placement.success ? placement.data : undefined} />
    </div>
  );
}
