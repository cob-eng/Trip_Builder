'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React from 'react';

const NAV_ITEMS = [
  { href: '/', label: 'Dream Builder', match: (p: string) => p === '/' },
  {
    href: '/explore',
    label: 'Explore 110',
    match: (p: string) => p === '/explore' || p.startsWith('/explore/'),
  },
  {
    href: '/trips/lisbon-athens-summer-2027',
    label: 'Sample Trip Report',
    match: (p: string) => p.startsWith('/trips/'),
  },
] as const;

export function PrimaryNav(): React.JSX.Element {
  const pathname = usePathname() ?? '/';

  return (
    <header className="tbp-header">
      <nav aria-label="Primary navigation" className="tbp-nav">
        <Link href="/" className="tbp-brand">
          TripBuilderPort
        </Link>
        <div className="tbp-nav-links">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="tbp-nav-link"
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
