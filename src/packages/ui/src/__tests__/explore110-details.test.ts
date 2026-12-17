import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DestinationCityDetail } from '../types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = resolve(__dirname, '..', '..', '..', '..');
const DETAILS_PATH = resolve(SRC_ROOT, 'apps', 'web', 'src', 'lib', 'explore110-details.json');
const MANIFEST_PATH = resolve(SRC_ROOT, 'apps', 'web', 'public', 'images', 'cache', 'manifest.json');

test('explore110-details.json satisfies enriched DestinationCityDetail contract and manifest integrity', () => {
  assert.equal(existsSync(DETAILS_PATH), true, 'explore110-details.json must exist');
  const details = JSON.parse(readFileSync(DETAILS_PATH, 'utf8')) as Record<string, DestinationCityDetail>;
  const cities = Object.values(details);
  assert.equal(cities.length, 110);

  let citiesWithAnchor = 0;
  let citiesWithHoodPhoto = 0;
  let citiesWithNonhotel = 0;
  let hotelsWithCoords = 0;
  let hotelsWithPhoto = 0;
  let excWithCoords = 0;
  let excTraps = 0;

  for (const city of cities) {
    if (city.anchor) {
      citiesWithAnchor++;
      assert.equal(typeof city.anchor.lat, 'number');
      assert.equal(typeof city.anchor.lng, 'number');
      assert.ok(city.anchor.lat >= -90 && city.anchor.lat <= 90);
      assert.ok(city.anchor.lng >= -180 && city.anchor.lng <= 180);
    }
    if (typeof city.nonhotelDailyUsd === 'number') {
      citiesWithNonhotel++;
      assert.ok(city.nonhotelDailyUsd > 0);
    }
    if (city.hoodPhoto) {
      citiesWithHoodPhoto++;
      assert.equal(city.hoodPhoto.actual, false);
      assert.equal(city.hoodPhoto.label, 'Neighborhood view');
    }

    for (const sample of city.samples) {
      for (const hotel of sample.hotels) {
        if (hotel.lat !== null && hotel.lat !== undefined && hotel.lng !== null && hotel.lng !== undefined) {
          hotelsWithCoords++;
          assert.ok(typeof hotel.coordSource === 'string' && hotel.coordSource.length > 0);
        }
        if (hotel.photo) {
          hotelsWithPhoto++;
          assert.equal(hotel.photo.actual, true);
          assert.equal(hotel.photo.label, 'Hotel photo');
        }
      }
    }

    const usedExcPhotoKeys = new Set<string>();
    for (const exc of city.excursions) {
      if (exc.isTrap) {
        excTraps++;
        assert.equal(exc.defaultIncluded, false);
      }
      if (exc.photo) {
        assert.equal(
          exc.photo.actual,
          true,
          `Excursion photo for ${city.id}/${exc.id} must be actual (no illustrative hood/food/show fallback)`
        );
        const key = `${exc.photo.spriteUrl}#${exc.photo.pos}`;
        assert.equal(
          usedExcPhotoKeys.has(key),
          false,
          `Duplicate excursion photo ${key} in ${city.id} (${exc.name})`
        );
        usedExcPhotoKeys.add(key);
      }
      if (exc.lat !== null && exc.lat !== undefined && exc.lng !== null && exc.lng !== undefined) {
        excWithCoords++;
        assert.ok(typeof exc.coordSource === 'string' && exc.coordSource.startsWith('Wikidata '));
      }
    }
  }

  // Regression: Doubtful Sound must not share Milford Sound's sprite slot in Queenstown
  const queenstownExcs = details['queenstown']?.excursions ?? [];
  const milford = queenstownExcs.find((e) => /milford sound/i.test(e.name));
  const doubtful = queenstownExcs.find((e) => /doubtful sound/i.test(e.name));
  assert.ok(milford?.photo, 'Milford Sound should have an actual photo');
  assert.equal(doubtful?.photo ?? null, null, 'Doubtful Sound must not reuse Milford Sound photo');
  const aucklandExcs = details['auckland']?.excursions ?? [];
  assert.ok(aucklandExcs.length > 0);
  // Regression (ISSUE-003): Waiheke Island must not display quarantined ducks-crossing road sign
  const waiheke = aucklandExcs.find((e) => /waiheke/i.test(e.name));
  assert.ok(waiheke, 'Auckland should include Waiheke Island excursion');
  assert.equal(
    waiheke?.photo ?? null,
    null,
    'Waiheke Island must not show quarantined off-topic ducks road sign'
  );

  assert.equal(citiesWithAnchor, 110);
  assert.equal(citiesWithNonhotel, 110);
  assert.equal(citiesWithHoodPhoto, 108);
  assert.ok(hotelsWithCoords > 0);
  assert.ok(hotelsWithPhoto > 0);
  assert.ok(excWithCoords > 0);
  assert.ok(excTraps > 0);

  // Verify Jaipur's GODL-India hood photo and Doha's FAL hotel photo were quarantined
  assert.equal(details['jaipur']?.hoodPhoto, null);
  assert.equal(details['vancouver']?.hoodPhoto, null);

  // Verify 120/120 photo manifest stays intact
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
    summary: { totalEntities: number; uniqueHashes: number; citiesCached: number; excursionsCached: number; hotelsCached: number };
  };
  assert.equal(manifest.summary.totalEntities, 120);
  assert.equal(manifest.summary.uniqueHashes, 120);
  assert.equal(manifest.summary.citiesCached, 110);
  assert.equal(manifest.summary.excursionsCached, 4);
  assert.equal(manifest.summary.hotelsCached, 6);

  // Verify corrected Explore 110 region distribution & Seychelles country normalization
  const regionCounts = new Map<string, number>();
  for (const city of cities) {
    assert.notEqual(city.country, 'SEYCHELLES', 'Country casing must be normalized');
    regionCounts.set(city.region, (regionCounts.get(city.region) ?? 0) + 1);
  }
  assert.equal(regionCounts.get('Middle East & Africa'), 15);
  assert.equal(regionCounts.get('Oceania'), 8);
  assert.equal(regionCounts.get('Europe'), 35);
  assert.equal(regionCounts.get('Americas'), 29);
  assert.equal(regionCounts.get('Asia'), 23);
  assert.equal(details['seychelles']?.region, 'Middle East & Africa');
  assert.equal(details['seychelles']?.country, 'Seychelles');
  assert.equal(details['dubai']?.region, 'Middle East & Africa');
});
