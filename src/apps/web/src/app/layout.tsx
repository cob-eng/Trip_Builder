import type { Metadata } from 'next';
import React from 'react';
import '@tripbuilder/ui/tokens/five-cities.css';
import '@tripbuilder/ui/tokens/robbie.css';
import { PrimaryNav } from '@/components/PrimaryNav';

export const metadata: Metadata = {
  title: 'TripBuilderPort — Whole-Trip Optimizer',
  description:
    'Auditable multi-city trip optimizer with truth-labeled observations, Pareto frontiers, and offline HTML snapshots.',
  openGraph: {
    title: 'TripBuilderPort — Whole-Trip Optimizer',
    description:
      'Auditable multi-city trip optimizer with truth-labeled observations, Pareto frontiers, and offline HTML snapshots.',
    type: 'website',
    siteName: 'TripBuilderPort',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary',
    title: 'TripBuilderPort — Whole-Trip Optimizer',
    description:
      'Auditable multi-city trip optimizer with truth-labeled observations, Pareto frontiers, and offline HTML snapshots.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
      </head>
      <body style={{ margin: 0 }}>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <PrimaryNav />
        {children}
      </body>
    </html>
  );
}

