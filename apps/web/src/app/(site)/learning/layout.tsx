import type { ReactNode } from 'react';
export const dynamic = 'force-dynamic';
export const metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export default function LearningLayout({ children }: { children: ReactNode }) {
  return <div className="learning-shell">{children}</div>;
}
