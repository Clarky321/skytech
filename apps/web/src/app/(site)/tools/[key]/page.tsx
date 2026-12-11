import { notFound } from 'next/navigation';
import Link from 'next/link';
import { TrainingToolView } from '@/components/site/training-tool';
import { trainingTools, type TrainingTool } from '@/lib/training-tools';
export default async function ToolPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!Object.hasOwn(trainingTools, key)) notFound();
  const tool = key as TrainingTool;
  return (
    <main className="library-index">
      <Link href="/tools">← Инструменты</Link>
      <header className="library-heading">
        <h1>{trainingTools[tool]}</h1>
      </header>
      <TrainingToolView key={tool} tool={tool} />
    </main>
  );
}
