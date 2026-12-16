'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useState } from 'react';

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

type ThemeMode = 'light' | 'dark';

export function PrimaryNav(): React.JSX.Element {
  const pathname = usePathname() ?? '/';
  const [theme, setTheme] = useState<ThemeMode>('light');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('tbp-theme');
      const resolved: ThemeMode =
        saved === 'dark' || saved === 'light'
          ? saved
          : window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
      setTheme(resolved);
      document.documentElement.dataset.theme = resolved;
    } catch {
      // Ignore storage/matchMedia errors in restricted environments
    }
  }, []);

  const toggleTheme = (): void => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem('tbp-theme', next);
    } catch {
      // Ignore storage errors
    }
  };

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
          <button
            type="button"
            className="tbp-nav-link tbp-theme-toggle"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark slate mode'}
          >
            {theme === 'dark' ? '☀ Light' : '☾ Dark'}
          </button>
        </div>
      </nav>
    </header>
  );
}
