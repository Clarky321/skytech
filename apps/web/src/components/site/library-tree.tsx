import type { LibraryCard } from '@skytech/contracts';
import Link from 'next/link';
import { kinds, readerPath } from '@/lib/library';

interface Branch {
  items: LibraryCard[];
  children: Map<string, Branch>;
}
function branch(): Branch {
  return { items: [], children: new Map() };
}
export function LibraryTree({ cards, current }: { cards: LibraryCard[]; current?: LibraryCard }) {
  const root = branch();
  for (const card of cards) {
    let current = root;
    for (const name of card.meta.path) {
      let next = current.children.get(name);
      if (!next) {
        next = branch();
        current.children.set(name, next);
      }
      current = next;
    }
    current.items.push(card);
  }
  return (
    <div className="library-tree">
      <BranchList node={root} depth={0} current={current} />
    </div>
  );
}
function BranchList({
  node,
  depth,
  current,
}: {
  node: Branch;
  depth: number;
  current: LibraryCard | undefined;
}) {
  const children = new Map(node.children);
  return (
    <>
      {node.items.map((item) => {
        const child = children.get(item.meta.sourceTitle ?? item.title);
        children.delete(item.meta.sourceTitle ?? item.title);
        return (
          <div key={item.id}>
            <Link
              className="library-row"
              aria-current={current?.id === item.id ? 'page' : undefined}
              href={readerPath(item)}
              prefetch={false}
            >
              <strong>{item.title}</strong>
              <small>{kinds[item.meta.kind]}</small>
            </Link>
            {child && (
              <details
                className="library-group"
                open={current?.meta.path[depth] === (item.meta.sourceTitle ?? item.title)}
              >
                <summary>В этом разделе</summary>
                <BranchList node={child} depth={depth + 1} current={current} />
              </details>
            )}
          </div>
        );
      })}
      {Array.from(children, ([name, child]) => (
        <details
          open={current ? current.meta.path[depth] === name : depth === 0}
          key={name}
          className="library-group"
        >
          <summary>{name}</summary>
          <BranchList node={child} depth={depth + 1} current={current} />
        </details>
      ))}
    </>
  );
}
