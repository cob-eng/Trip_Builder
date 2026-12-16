'use client';

import Link from 'next/link';
import React from 'react';

interface ErrorPageProps {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}

const RECOVERY_LINKS = [
  { href: '/', label: 'Dream Builder' },
  { href: '/explore', label: 'Explore 110' },
  { href: '/trips/lisbon-athens-summer-2027', label: 'Sample Trip Report' },
] as const;

export default function GlobalRouteError({
  reset,
}: ErrorPageProps): React.JSX.Element {
  return (
    <main id="main-content" className="fc-shell">
      <div className="fc-wrap">
        <header className="fc-hero">
          <p className="fc-kicker">500 · Unexpected Error</p>
          <h1>Something went wrong while rendering this view</h1>
          <p className="fc-lede">
            An unexpected application error occurred. No trip data was altered
            and no provider calls were triggered.
          </p>
        </header>

        <hr className="motif" aria-hidden="true" />

        <section
          className="fc-truth-note"
          role="alert"
          aria-label="Error recovery options"
          style={{
            maxWidth: 680,
            margin: '24px auto',
            textAlign: 'center',
          }}
        >
          <p style={{ margin: '0 0 18px', color: 'var(--mut)' }}>
            You can retry rendering this page or return to one of the verified
            application routes below.
          </p>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              justifyContent: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => reset()}
              className="fc-btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
              }}
            >
              Try again
            </button>

            {RECOVERY_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 44,
                  padding: '10px 18px',
                  borderRadius: 999,
                  border: '1.5px solid var(--control-border)',
                  background: 'var(--bg)',
                  color: 'var(--ink)',
                  fontSize: 15,
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
