import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRightIcon, ChevronRightIcon } from 'lucide-react';
import type { CatalogEntry } from '@/lib/library';
import { collectionPath, kinds, readerPath, learningTitle } from '@/lib/library';
import { plural } from '@/lib/utils';

type Cover =
  | 'servers'
  | 'topology'
  | 'terminal'
  | 'storage'
  | 'hardware'
  | 'networks'
  | 'security'
  | 'monitoring'
  | 'reference';

function coverFor(title: string): Cover {
  if (/безопас|security|защит|firewall/i.test(title)) return 'security';
  if (/мониторинг|диагностик|zabbix|monitor/i.test(title)) return 'monitoring';
  if (/хранени|базы данных|backup|резерв|raid|storage|sql/i.test(title)) return 'storage';
  if (/сет[иеь]|network|tcp|dns|dhcp|маршрут|vlan|ethernet/i.test(title)) return 'networks';
  if (/архитектур|инфраструктур|active directory|домен|architecture/i.test(title))
    return 'topology';
  if (/linux|powershell|bash|команд|автоматизац|git|devops|скрипт|docker|terminal/i.test(title))
    return 'terminal';
  if (/computer science|компьютер|желез|hardware|лаборатор/i.test(title)) return 'hardware';
  if (/server|сервер|виртуализац|windows/i.test(title)) return 'servers';
  return 'reference';
}

interface CardProps {
  href: string;
  title: string;
  description?: string;
  detail?: string;
  cover?: Cover;
}

export function LearningCard({ href, title, description, detail, cover }: CardProps) {
  return (
    <Link href={href} prefetch={false} className="learning-card">
      <div className="learning-card-cover">
        <Image
          src={'/learning-covers/' + (cover ?? coverFor(title)) + '.webp'}
          alt=""
          width={553}
          height={309}
          unoptimized
        />
      </div>
      <div className="learning-card-body">
        <h3>{learningTitle(title)}</h3>
        {description && <p>{description}</p>}
        <div className="learning-card-meta">
          <span>{detail}</span>
          <ArrowUpRightIcon aria-hidden />
        </div>
      </div>
    </Link>
  );
}

export function materialLabel(count: number) {
  return String(count) + ' ' + plural(count, ['материал', 'материала', 'материалов']);
}

export function CatalogEntries({
  entries,
  view,
  cards,
}: {
  entries: CatalogEntry[];
  view: string;
  cards: boolean;
}) {
  const links = entries.flatMap((entry) => {
    const href = entry.path
      ? collectionPath(view, entry.path)
      : entry.card
        ? readerPath(entry.card)
        : null;
    return href ? [{ entry, href }] : [];
  });
  if (!links.length)
    return <p className="learning-empty">Здесь пока нет материалов. Добавьте первый материал.</p>;
  if (cards)
    return (
      <div className="learning-grid">
        {links.map(({ entry, href }) => (
          <LearningCard
            key={entry.key}
            href={href}
            title={entry.title}
            description={entry.card?.excerpt}
            detail={
              entry.path ? materialLabel(entry.count) : entry.card && kinds[entry.card.meta.kind]
            }
          />
        ))}
      </div>
    );
  return (
    <ol className="learning-topic-list">
      {links.map(({ entry, href }, index) => {
        const numbered = /^(\d+(?:\.\d+)*\.)\s*(.+)$/u.exec(entry.title);
        return (
          <li key={entry.key}>
            <Link href={href} prefetch={false}>
              <span className="learning-topic-index">
                {numbered?.[1] ?? String(index + 1) + '.'}
              </span>
              <span className="learning-topic-name">
                <strong>{numbered?.[2] ?? entry.title}</strong>
                <small>
                  {entry.path
                    ? materialLabel(entry.count)
                    : entry.card && kinds[entry.card.meta.kind]}
                </small>
              </span>
              <ChevronRightIcon aria-hidden />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
