import Link from 'next/link';
import { cx } from './cx';

/** Navigation tabs rendered as plain links, so the selected tab lives in the URL and the server renders it. */
export function Tabs({ items }: { items: { label: string; href: string; active: boolean }[] }) {
  return (
    <nav className="tabs" aria-label="Sections">
      {items.map((item) => (
        <Link key={item.href} href={item.href} className={cx('tab', item.active && 'tab-active')} aria-current={item.active ? 'page' : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
