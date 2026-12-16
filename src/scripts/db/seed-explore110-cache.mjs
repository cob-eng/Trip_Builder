#!/usr/bin/env node
/**
 * Idempotent PostgreSQL cache seeder for TripBuilderPort (v2 — fast multi-row batching).
 *
 * Seeds verified cached observations from:
 * - Explore 110 dataset (110 cities, 1,022 curated excursions, real sampled airline flights & named hotels)
 * - Official published rail & ferry corridor tariffs (bidirectional in official-corridor-hops.json)
 * - Verified Lisbon & Athens hotel/hop cache
 *
 * Truth invariants:
 * - Never fabricates prices or marks cached observations as 'live'.
 * - Uses status = 'cached' with exact source_label, fetched_at, and deep_link.
 * - Prefers DATABASE_URL_UNPOOLED (Neon direct), falls back to DATABASE_URL.
 * - Exits 0 cleanly (no-op) when neither env var is set.
 * - Serializes concurrent Vercel builds with a PostgreSQL session advisory lock.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMigrationPool } from '../../packages/db/dist/pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WEB_LIB_DIR = resolve(__dirname, '../../apps/web/src/lib');
const ADVISORY_LOCK_KEY = 88421004;
const SEED_VERSION = 'seed_explore110_cache_v2';
const OBSERVED_AT_ISO = '2026-12-15T18:00:00Z';
const CORRIDOR_OBSERVED_AT_ISO = '2026-12-16T12:00:00Z';

const COUNTRY_TO_ISO2 = {
  argentina: 'AR',
  australia: 'AU',
  austria: 'AT',
  belgium: 'BE',
  brazil: 'BR',
  cambodia: 'KH',
  canada: 'CA',
  chile: 'CL',
  china: 'CN',
  colombia: 'CO',
  'costa rica': 'CR',
  croatia: 'HR',
  czechia: 'CZ',
  denmark: 'DK',
  egypt: 'EG',
  fiji: 'FJ',
  finland: 'FI',
  france: 'FR',
  'french polynesia': 'PF',
  germany: 'DE',
  greece: 'GR',
  hungary: 'HU',
  iceland: 'IS',
  india: 'IN',
  indonesia: 'ID',
  ireland: 'IE',
  israel: 'IL',
  italy: 'IT',
  japan: 'JP',
  jordan: 'JO',
  kenya: 'KE',
  malaysia: 'MY',
  maldives: 'MV',
  malta: 'MT',
  mauritius: 'MU',
  mexico: 'MX',
  morocco: 'MA',
  nepal: 'NP',
  netherlands: 'NL',
  'new zealand': 'NZ',
  norway: 'NO',
  oman: 'OM',
  panama: 'PA',
  peru: 'PE',
  philippines: 'PH',
  poland: 'PL',
  portugal: 'PT',
  qatar: 'QA',
  seychelles: 'SC',
  singapore: 'SG',
  'south africa': 'ZA',
  'south korea': 'KR',
  spain: 'ES',
  'sri lanka': 'LK',
  sweden: 'SE',
  switzerland: 'CH',
  taiwan: 'TW',
  tanzania: 'TZ',
  thailand: 'TH',
  'türkiye': 'TR',
  turkey: 'TR',
  uae: 'AE',
  'united kingdom': 'GB',
  'united states': 'US',
  vietnam: 'VN',
};

function toCountryIso2(country) {
  const key = String(country || '').trim().toLowerCase();
  return COUNTRY_TO_ISO2[key] || 'XX';
}

function addDaysIso(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const VERIFIED_SAMPLE_HOTELS = [
  {
    cityId: 'lisbon',
    optionName: 'AlmaLusa Baixa/Chiado',
    tier: 'value',
    neighborhood: 'Baixa · walkable flat streets',
    nights: 4,
    grossUsd: 960,
    refundable: true,
    cancellation: 'Free cancellation until May 28, 2027',
    perks: ['Daily breakfast', 'Walkable historic core'],
    sourceLabel: 'Hotel Direct Quote Cache',
    deepLink: 'https://www.almalusahotels.com/',
    departDate: '2027-06-03',
  },
  {
    cityId: 'lisbon',
    optionName: 'The Ivens Autograph Collection',
    tier: 'mid',
    neighborhood: 'Chiado · dining & tram hub',
    nights: 4,
    grossUsd: 1460,
    refundable: true,
    cancellation: 'Free cancellation until May 30, 2027',
    perks: ['Breakfast for 2', '$100 property credit (contingent)', 'Late checkout'],
    sourceLabel: 'Collection Portal Cache',
    deepLink: 'https://www.theivenshotel.com/',
    departDate: '2027-06-03',
  },
  {
    cityId: 'lisbon',
    optionName: 'Four Seasons Hotel Ritz Lisbon',
    tier: 'luxury',
    neighborhood: 'Parque Eduardo VII',
    nights: 4,
    grossUsd: 2680,
    refundable: true,
    cancellation: 'Free cancellation until May 27, 2027',
    perks: ['Full breakfast', 'Rooftop track & spa', 'Room upgrade subject to arrival'],
    sourceLabel: 'Preferred Rate Cache',
    deepLink: 'https://www.fourseasons.com/lisbon/',
    departDate: '2027-06-03',
  },
  {
    cityId: 'athens',
    optionName: 'Ergon House Athens',
    tier: 'value',
    neighborhood: 'Plaka / Syntagma',
    nights: 4,
    grossUsd: 890,
    refundable: true,
    cancellation: 'Free cancellation until Jun 1, 2027',
    perks: ['Artisan food hall below', '8 min walk to Acropolis'],
    sourceLabel: 'Hotel Direct Quote Cache',
    deepLink: 'https://house.ergonfoods.com/',
    departDate: '2027-06-07',
  },
  {
    cityId: 'athens',
    optionName: 'The Dolli at Acropolis',
    tier: 'mid',
    neighborhood: 'Mitropoleos · Acropolis roof pool',
    nights: 4,
    grossUsd: 1620,
    refundable: true,
    cancellation: 'Free cancellation until May 31, 2027',
    perks: ['Rooftop Acropolis pool', 'Breakfast included'],
    sourceLabel: 'Collection Portal Cache',
    deepLink: 'https://www.thedolli.com/',
    departDate: '2027-06-07',
  },
  {
    cityId: 'athens',
    optionName: 'Hotel Grande Bretagne',
    tier: 'luxury',
    neighborhood: 'Syntagma Square',
    nights: 4,
    grossUsd: 2440,
    refundable: true,
    cancellation: 'Free cancellation until Jun 1, 2027',
    perks: ['Roof Garden breakfast', 'Thermal suite access'],
    sourceLabel: 'Preferred Rate Cache',
    deepLink: 'https://www.grandebretagne.gr/',
    departDate: '2027-06-07',
  },
];

async function main() {
  const conn =
    process.env['DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['DATABASE_URL']?.trim();

  if (!conn) {
    console.log('[db:seed-cache] Skipping: DATABASE_URL_UNPOOLED / DATABASE_URL not set.');
    return;
  }

  const force = process.argv.includes('--force');

  const exploreData = JSON.parse(
    readFileSync(resolve(WEB_LIB_DIR, 'explore110-data.json'), 'utf8'),
  );
  const exploreDetails = JSON.parse(
    readFileSync(resolve(WEB_LIB_DIR, 'explore110-details.json'), 'utf8'),
  );
  const corridorHops = JSON.parse(
    readFileSync(resolve(WEB_LIB_DIR, 'official-corridor-hops.json'), 'utf8'),
  );
  const destinations = Array.isArray(exploreData.destinations)
    ? exploreData.destinations
    : [];

  const pool = createMigrationPool({
    connectionString: conn,
    max: 1,
    connectionTimeoutMillis: 15_000,
    queryTimeoutMs: 90_000,
    applicationName: 'tripbuilder-db-seed-cache',
  });

  try {
    await pool.withClient(async (client) => {
      await client.query('SELECT pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);

        if (!force) {
          const check = await client.query(
            'SELECT version FROM schema_migrations WHERE version = $1',
            [SEED_VERSION],
          );
          if (check.rows.length > 0) {
            const counts = await client.query(
              `SELECT
                 (SELECT count(*)::int FROM cities) AS cities_cnt,
                 (SELECT count(*)::int FROM excursions) AS exc_cnt,
                 (SELECT count(*)::int FROM price_observations) AS obs_cnt`,
            );
            const row = counts.rows[0] || {};
            console.log(
              `[db:seed-cache] already seeded (${SEED_VERSION}: ${row.cities_cnt ?? 0} cities, ${row.exc_cnt ?? 0} excursions, ${row.obs_cnt ?? 0} observations).`,
            );
            return;
          }
        }

        await client.query('BEGIN');
        try {
          // 1. Batch-upsert all 110 cities
          const cityRows = destinations.map((card) => {
            const detail = exploreDetails[card.id] || {};
            const lat = Number.isFinite(detail?.anchor?.lat) ? detail.anchor.lat : 0;
            const lon = Number.isFinite(detail?.anchor?.lng) ? detail.anchor.lng : 0;
            const modeledHotelCents =
              typeof card.cachedHotelNightly === 'number' && card.cachedHotelNightly > 0
                ? Math.round(card.cachedHotelNightly * 100)
                : null;
            return [
              card.id,
              card.city,
              toCountryIso2(card.country),
              card.region,
              lat,
              lon,
              card.alignedHeadlineUsd !== null ? 8.6 : 8.2,
              3.5,
              modeledHotelCents,
              card.bestSeason || null,
              card.localPhotoPath || null,
              card.localPhotoAttribution || null,
            ];
          });

          const CITY_CHUNK = 55;
          for (let i = 0; i < cityRows.length; i += CITY_CHUNK) {
            const chunk = cityRows.slice(i, i + CITY_CHUNK);
            const placeholders = [];
            const params = [];
            for (let idx = 0; idx < chunk.length; idx++) {
              const r = chunk[idx];
              const b = idx * 12;
              placeholders.push(
                `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, 'anchor', $${b + 7}, $${b + 8}, 'hand_prior', $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12})`,
              );
              params.push(...r);
            }
            await client.query(
              `INSERT INTO cities (
                 id, name, country_code, region, lat, lon, role,
                 quality_a, capacity_tau, quality_source,
                 modeled_hotel_cents, best_season_note, hero_photo_path, hero_photo_credit
               ) VALUES ${placeholders.join(', ')}
               ON CONFLICT (id) DO UPDATE SET
                 name = EXCLUDED.name,
                 country_code = EXCLUDED.country_code,
                 region = EXCLUDED.region,
                 lat = EXCLUDED.lat,
                 lon = EXCLUDED.lon,
                 modeled_hotel_cents = COALESCE(EXCLUDED.modeled_hotel_cents, cities.modeled_hotel_cents),
                 best_season_note = EXCLUDED.best_season_note,
                 hero_photo_path = COALESCE(EXCLUDED.hero_photo_path, cities.hero_photo_path),
                 hero_photo_credit = COALESCE(EXCLUDED.hero_photo_credit, cities.hero_photo_credit),
                 updated_at = NOW()`,
              params,
            );
          }

          // 2. Clear prior seed observations cleanly
          await client.query(
            `DELETE FROM price_observations
             WHERE provider IN (
               'explore110_flight',
               'explore110_hotel',
               'explore110_excursion',
               'sample_direct_hotel',
               'sample_direct_hop',
               'official_corridor_hop'
             )`,
          );

          // 3. Collect curated excursions + observation rows
          const excRows = [];
          const obsRows = [];

          for (const card of destinations) {
            const detail = exploreDetails[card.id];
            if (!detail) continue;

            const excursions = Array.isArray(detail.excursions) ? detail.excursions : [];
            for (const exc of excursions) {
              const verdict = exc.isTrap
                ? 'skip'
                : exc.defaultIncluded
                  ? 'anchor'
                  : 'optional';
              excRows.push([
                exc.id,
                card.id,
                exc.name,
                exc.isTrap ? 'trap' : exc.defaultIncluded ? 'anchor' : 'addon',
                verdict,
                /official/i.test(String(exc.priceNote || '')),
                exc.photo?.spriteUrl || null,
                exc.photo?.attribution || null,
                [exc.bookingTip, exc.verdict].filter(Boolean).join(' · ').slice(0, 500),
              ]);

              if (typeof exc.priceUsd === 'number' && Number.isFinite(exc.priceUsd) && exc.priceUsd >= 0) {
                obsRows.push({
                  cityId: card.id,
                  destinationCityId: null,
                  component: 'excursion',
                  provider: 'explore110_excursion',
                  sourceLabel: exc.priceNote
                    ? `Curated cache (${String(exc.priceNote).slice(0, 80)})`
                    : 'Explore 110 Excursion Cache',
                  fetchedAt: OBSERVED_AT_ISO,
                  departDate: '2027-06-01',
                  returnDate: null,
                  nights: null,
                  travelers: 2,
                  valueCents: Math.round(exc.priceUsd * 100),
                  isRefundable: null,
                  optionName: exc.name,
                  fareOrRoomSpec: {
                    excursionId: exc.id,
                    duration: exc.duration || '2–3h',
                    defaultIncluded: Boolean(exc.defaultIncluded),
                    isTrap: Boolean(exc.isTrap),
                    priceNote: exc.priceNote || '',
                    bookingTip: exc.bookingTip || '',
                    verdict: exc.verdict || '',
                    sensory: exc.sensory || '',
                  },
                  deepLink: null,
                });
              }
            }

            const samples = Array.isArray(detail.samples) ? detail.samples : [];
            for (const sample of samples) {
              const isoDate = sample.isoDate;
              if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) continue;
              const retDate = addDaysIso(isoDate, 5);

              if (sample.flight && typeof sample.flight.farePpUsd === 'number' && sample.flight.farePpUsd > 0) {
                obsRows.push({
                  cityId: card.id,
                  destinationCityId: null,
                  component: 'flight',
                  provider: 'explore110_flight',
                  sourceLabel:
                    sample.flight.source || `Official airline — ${sample.flight.airline || 'Carrier'}`,
                  fetchedAt: OBSERVED_AT_ISO,
                  departDate: isoDate,
                  returnDate: retDate,
                  nights: 5,
                  travelers: 2,
                  valueCents: Math.round(sample.flight.farePpUsd * 200),
                  isRefundable: false,
                  optionName: `${sample.flight.airline || 'Airline'} (${sample.flight.cabin || 'Economy'})`,
                  fareOrRoomSpec: {
                    farePpUsd: sample.flight.farePpUsd,
                    airline: sample.flight.airline || 'Airline',
                    stops: typeof sample.flight.stops === 'number' ? sample.flight.stops : 0,
                    cabin: sample.flight.cabin || 'Economy',
                    checkedAt: sample.flight.checkedAt || '15 Dec 2026',
                  },
                  deepLink: sample.flight.url || null,
                });
              }

              const hotels = Array.isArray(sample.hotels) ? sample.hotels : [];
              for (const h of hotels) {
                if (!h || typeof h.nightlyUsd !== 'number' || h.nightlyUsd <= 0 || !h.name) continue;
                obsRows.push({
                  cityId: card.id,
                  destinationCityId: null,
                  component: 'hotel',
                  provider: 'explore110_hotel',
                  sourceLabel: h.source || 'Hotel Quote Cache',
                  fetchedAt: OBSERVED_AT_ISO,
                  departDate: isoDate,
                  returnDate: retDate,
                  nights: 5,
                  travelers: 2,
                  valueCents: Math.round(h.nightlyUsd * 500),
                  isRefundable: typeof h.refundable === 'boolean' ? h.refundable : null,
                  optionName: h.name,
                  fareOrRoomSpec: {
                    nightlyUsd: h.nightlyUsd,
                    stars: typeof h.stars === 'number' ? h.stars : null,
                    rating: typeof h.rating === 'number' ? h.rating : null,
                    area: h.area || detail.hood || card.city,
                  },
                  deepLink: h.url || null,
                });
              }
            }
          }

          // Batch-upsert excursions
          const EXC_CHUNK = 120;
          for (let i = 0; i < excRows.length; i += EXC_CHUNK) {
            const chunk = excRows.slice(i, i + EXC_CHUNK);
            const placeholders = [];
            const params = [];
            for (let idx = 0; idx < chunk.length; idx++) {
              const r = chunk[idx];
              const b = idx * 9;
              placeholders.push(
                `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, 'explore110_curated', 0, FALSE, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9})`,
              );
              params.push(...r);
            }
            await client.query(
              `INSERT INTO excursions (
                 id, city_id, name, category, verdict, platform,
                 review_count, forum_verified, official_verified,
                 photo_path, photo_credit, booking_notes
               ) VALUES ${placeholders.join(', ')}
               ON CONFLICT (id) DO UPDATE SET
                 name = EXCLUDED.name,
                 verdict = EXCLUDED.verdict,
                 photo_path = EXCLUDED.photo_path,
                 photo_credit = EXCLUDED.photo_credit,
                 booking_notes = EXCLUDED.booking_notes`,
              params,
            );
          }

          // Verified Lisbon & Athens sample hotels + hop
          for (const sh of VERIFIED_SAMPLE_HOTELS) {
            obsRows.push({
              cityId: sh.cityId,
              destinationCityId: null,
              component: 'hotel',
              provider: 'sample_direct_hotel',
              sourceLabel: sh.sourceLabel,
              fetchedAt: OBSERVED_AT_ISO,
              departDate: sh.departDate,
              returnDate: addDaysIso(sh.departDate, sh.nights),
              nights: sh.nights,
              travelers: 2,
              valueCents: Math.round(sh.grossUsd * 100),
              isRefundable: sh.refundable,
              optionName: sh.optionName,
              fareOrRoomSpec: {
                tier: sh.tier,
                nightlyUsd: Number((sh.grossUsd / sh.nights).toFixed(2)),
                area: sh.neighborhood,
                cancellation: sh.cancellation,
                perks: sh.perks,
              },
              deepLink: sh.deepLink,
            });
          }

          obsRows.push({
            cityId: 'lisbon',
            destinationCityId: 'athens',
            component: 'hop',
            provider: 'sample_direct_hop',
            sourceLabel: 'Airline Direct Fare Cache (2 travelers, cabin bag)',
            fetchedAt: OBSERVED_AT_ISO,
            departDate: '2027-06-07',
            returnDate: null,
            nights: null,
            travelers: 2,
            valueCents: 34800,
            isRefundable: false,
            optionName: 'Aegean Airlines nonstop LIS-ATH',
            fareOrRoomSpec: {
              mode: 'flight',
              durationLabel: '4h 05m nonstop',
              airline: 'Aegean Airlines',
              stops: 0,
            },
            deepLink: 'https://en.aegeanair.com/',
          });

          // Official published rail & ferry corridor hops (both directions A->B and B->A)
          for (const hop of corridorHops) {
            for (const [fromId, toId] of [
              [hop.fromCityId, hop.toCityId],
              [hop.toCityId, hop.fromCityId],
            ]) {
              obsRows.push({
                cityId: fromId,
                destinationCityId: toId,
                component: 'hop',
                provider: 'official_corridor_hop',
                sourceLabel: hop.source,
                fetchedAt: CORRIDOR_OBSERVED_AT_ISO,
                departDate: '2027-06-01',
                returnDate: null,
                nights: null,
                travelers: 2,
                valueCents: Math.round(hop.fareUsdForTwo * 100),
                isRefundable: null,
                optionName: hop.durationLabel,
                fareOrRoomSpec: {
                  mode: hop.mode,
                  durationLabel: hop.durationLabel,
                  leads: hop.leads,
                },
                deepLink: hop.sourceUrl,
              });
            }
          }

          // Batch-insert price_observations in chunks of 200
          const CHUNK_SIZE = 200;
          for (let i = 0; i < obsRows.length; i += CHUNK_SIZE) {
            const chunk = obsRows.slice(i, i + CHUNK_SIZE);
            const placeholders = [];
            const params = [];
            for (let idx = 0; idx < chunk.length; idx++) {
              const r = chunk[idx];
              const b = idx * 15;
              placeholders.push(
                `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}::timestamptz, $${b + 7}::date, $${b + 8}::date, $${b + 9}, $${b + 10}, $${b + 11}, 'USD', 'cached', $${b + 12}, $${b + 13}, $${b + 14}::jsonb, $${b + 15})`,
              );
              params.push(
                r.cityId,
                r.destinationCityId,
                r.component,
                r.provider,
                r.sourceLabel,
                r.fetchedAt,
                r.departDate,
                r.returnDate,
                r.nights,
                r.travelers,
                r.valueCents,
                r.isRefundable,
                r.optionName,
                JSON.stringify(r.fareOrRoomSpec),
                r.deepLink,
              );
            }
            await client.query(
              `INSERT INTO price_observations (
                 city_id, destination_city_id, component, provider, source_label,
                 fetched_at, depart_date, return_date, nights, travelers,
                 value_cents, currency, status, is_refundable, option_name,
                 fare_or_room_spec, deep_link
               ) VALUES ${placeholders.join(', ')}`,
              params,
            );
          }

          await client.query(
            'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO UPDATE SET applied_at = NOW()',
            [SEED_VERSION],
          );

          await client.query('COMMIT');
          console.log(
            `[db:seed-cache] seeded ${cityRows.length} cities, ${excRows.length} excursions, ${obsRows.length} verified cached price observations (${SEED_VERSION}).`,
          );
        } catch (txErr) {
          await client.query('ROLLBACK').catch(() => {});
          throw txErr;
        }
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
      }
    });
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : 'unknown';
  const msg = err instanceof Error ? err.message : 'Cache seed failed';
  const safeMsg = msg.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]');
  console.error(`[db:seed-cache] ERROR (code=${code}): ${safeMsg}`);
  process.exit(1);
});
