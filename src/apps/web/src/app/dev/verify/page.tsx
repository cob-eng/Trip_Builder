import React from 'react';
import { notFound } from 'next/navigation';
import { isDevVerifyEnabled } from '@/lib/runtime-guard';
import {
  PROVIDER_COOLDOWN_STATUS,
  SUMMER_2027_110_DESTINATIONS,
  listSnapshotIds,
} from '@/lib/sample-data';

export const dynamic = 'force-dynamic';

/**
 * Strictly gated developer-only verification route.
 * Returns HTTP 404 whenever ENABLE_DEV_VERIFY_ROUTES !== 'true'.
 * Never linked from public navigation or exported into static snapshots.
 */
export default function DevVerifyPage(): React.JSX.Element {
  if (!isDevVerifyEnabled()) {
    notFound();
  }

  const alignedCount = SUMMER_2027_110_DESTINATIONS.filter(
    (d) => d.alignedHeadlineUsd !== null
  ).length;

  return (
    <main className="fc-wrap">
      <h1>Developer Verification Diagnostics</h1>
      <hr className="motif" aria-hidden="true" />
      <p className="fc-truth-note">
        <strong>Gate status:</strong> ENABLE_DEV_VERIFY_ROUTES=true (local dev
        only). This page returns HTTP 404 in production and is blocked from all
        shareable routes and offline HTML exports.
      </p>

      <section className="fc-truth-note">
        <h2 style={{ fontSize: 20 }}>Catalog &amp; Snapshot Counts</h2>
        <ul>
          <li>
            Destinations loaded: {SUMMER_2027_110_DESTINATIONS.length} (aligned
            headline totals: {alignedCount}/
            {SUMMER_2027_110_DESTINATIONS.length})
          </li>
          <li>Immutable snapshots available: {listSnapshotIds().join(', ')}</li>
        </ul>
      </section>

      <section className="fc-truth-note">
        <h2 style={{ fontSize: 20 }}>Read-Only Provider Cooldown Status</h2>
        <table className="fc-ledger">
          <thead>
            <tr>
              <th>Provider</th>
              <th>Status</th>
              <th>Cache Age</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {PROVIDER_COOLDOWN_STATUS.map((p) => (
              <tr key={p.provider}>
                <td>{p.provider}</td>
                <td>{p.status}</td>
                <td>{p.cacheAgeMinutes}m</td>
                <td>{p.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
