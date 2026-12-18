import Link from 'next/link';
import { trainingTools } from '@/lib/training-tools';
export default function Tools() {
  return (
    <main className="library-index">
      <header className="library-heading">
        <h1>Инструменты</h1>
        <p>Расчёты и учебные модели работают в браузере.</p>
      </header>
      {Object.entries(trainingTools).map(([key, title]) => (
        <Link className="library-row" key={key} href={'/tools/' + key}>
          {title}
        </Link>
      ))}
    </main>
  );
}
