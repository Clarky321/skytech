import Link from 'next/link';
export const metadata = { robots: { index: false, follow: false } };
export default function LearningAccess() {
  return (
    <main className="library-index">
      <header className="library-heading">
        <h1>Доступ к библиотеке</h1>
        <p>
          Учебные коллекции доступны редакторам и администраторам. Для изменения роли обратитесь к
          администратору SkyTech.
        </p>
      </header>
      <Link href="/articles">Открыть доступные статьи →</Link>
    </main>
  );
}
