import Link from 'next/link';
import React from 'react';

const RECOVERY_LINKS = [
  { href: '/', label: 'Open Dream Builder', primary: true },
  { href: '/explore', label: 'Explore 110 Destinations', primary: false },
  {
    href: '/trips/lisbon-athens-summer-2027',
    label: 'View Sample Trip Report',
    primary: false,
  },
] as const;

export default function NotFoundPage(): React.JSX.Element {
  return (
    <main id="main-content" className="fc-shell">
      <div className="fc-wrap">
        <header className="fc-hero">
          <p className="fc-kicker">404 · Route Not Found</p>
          <h1>That itinerary route does not exist</h1>
          <p className="fc-lede">
            The page or trip snapshot you requested could not be found. Choose a
            verified destination view below to continue.
          </p>
        </header>

        <hr className="motif" aria-hidden="true" />

        <section
          className="fc-truth-note"
          aria-label="Recovery navigation"
          style={{
            maxWidth: 680,
            margin: '24px auto',
            textAlign: 'center',
          }}
        >
          <p style={{ margin: '0 0 18px', color: 'var(--mut)' }}>
            All catalog totals, Pareto frontiers, and offline snapshots remain
            available from the main routes.
          </p>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              justifyContent: 'center',
            }}
          >
            {RECOVERY_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={item.primary ? 'fc-btn-primary' : undefined}
                style={
                  item.primary
                    ? {
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: 44,
                        textDecoration: 'none',
                      }
                    : {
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
                      }
                }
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
