import type { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';
import '@tripbuilder/ui/tokens/five-cities.css';
import '@tripbuilder/ui/tokens/robbie.css';

export const metadata: Metadata = {
  title: 'TripBuilderPort — Whole-Trip Optimizer',
  description:
    'Auditable multi-city trip optimizer with truth-labeled observations, Pareto frontiers, and offline HTML snapshots.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <html lang="en">
      <head>
        <meta name="color-scheme" content="light dark" />
      </head>
      <body style={{ margin: 0 }}>
        <header
          style={{
            borderBottom: '1px solid var(--line)',
            background: 'var(--card)',
            padding: '10px 16px',
          }}
        >
          <nav
            aria-label="Primary navigation"
            style={{
              maxWidth: 1120,
              margin: '0 auto',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Link
              href="/"
              style={{
                fontWeight: 700,
                textDecoration: 'none',
                color: 'var(--ink)',
                minHeight: 44,
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              TripBuilderPort
            </Link>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link
                href="/"
                style={{
                  minHeight: 44,
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                Dream Builder
              </Link>
              <Link
                href="/explore"
                style={{
                  minHeight: 44,
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                Explore 110
              </Link>
              <Link
                href="/trips/lisbon-athens-summer-2027"
                style={{
                  minHeight: 44,
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  fontWeight: 600,
                }}
              >
                Sample Trip Report
              </Link>
            </div>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
