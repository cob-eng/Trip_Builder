import type { CityArchetype, CityNode, CityProfileV3 } from '@tripbuilder/solver';
import type { DestinationCityDetail } from '@tripbuilder/ui';
import explore110DetailsRaw from './explore110-details.json';

const DETAILS_BY_ID = explore110DetailsRaw as unknown as Readonly<
  Record<string, DestinationCityDetail>
>;

const FOOD_SIGNAL_RE =
  /\b(food|market|tapas|ramen|izakaya|wine|winery|tasting|taverna|pasteis|patisserie|bakery|noodle|dim sum|bistro|cafe|coffee|culinary|sushi|omakase|bbq|brisket|taco|mezcal|trattoria|gelato|seafood|oyster|pintxos|paella|curries|street[- ]food)\b/i;

const SIGHTS_SIGNAL_RE =
  /\b(museum|castle|palace|cathedral|basilica|temple|shrine|acropolis|forum|ruins|monastery|gallery|old town|historic|tower|mosque|abbey|citadel|fortress|memorial|amphitheatre|theater|archaeolog|sanctuary|catacombs)\b/i;

const BEACH_SIGNAL_RE =
  /\b(beach|swim|snork|reef|lagoon|surf|cove|caldera|catamaran|bay|sail|snorkel|coastal|sunbathe)\b/i;

const NATURE_SIGNAL_RE =
  /\b(hike|summit|trail|glacier|fjord|volcano|waterfall|canyon|national park|gorge|kayak|alpine|mountain|wildlife|safari|trek|lake|sound|rainforest)\b/i;

const COUNTRY_CUISINE_FAMILY: Readonly<Record<string, string>> = {
  japan: 'japanese',
  italy: 'italian',
  spain: 'iberian',
  portugal: 'iberian',
  greece: 'mediterranean',
  turkey: 'mediterranean',
  croatia: 'mediterranean',
  morocco: 'north_african',
  egypt: 'middle_eastern',
  jordan: 'middle_eastern',
  uae: 'middle_eastern',
  oman: 'middle_eastern',
  france: 'french',
  thailand: 'southeast_asian',
  vietnam: 'southeast_asian',
  indonesia: 'southeast_asian',
  malaysia: 'southeast_asian',
  singapore: 'southeast_asian',
  philippines: 'southeast_asian',
  china: 'chinese',
  taiwan: 'chinese',
  'hong kong': 'chinese',
  'south korea': 'korean',
  india: 'indian',
  'sri lanka': 'south_asian',
  mexico: 'mexican',
  peru: 'andean',
  argentina: 'south_american',
  brazil: 'south_american',
  colombia: 'south_american',
  chile: 'south_american',
  'united states': 'north_american',
  usa: 'north_american',
  canada: 'north_american',
  'new zealand': 'oceania',
  australia: 'oceania',
  'united kingdom': 'british_irish',
  ireland: 'british_irish',
};

function clampScore(value: number, min = 0, max = 10): number {
  return Number(Math.min(max, Math.max(min, value)).toFixed(2));
}

export function resolveCuisineFamily(country: string): string {
  const key = country.trim().toLowerCase();
  return COUNTRY_CUISINE_FAMILY[key] ?? (key || 'international');
}

/**
 * Builds an empirical Utility v3 CityProfileV3 using real Explore 110 excursion metadata,
 * sensory notes, island/coastal signals, and country culinary family.
 */
export function buildExploreCityProfileV3(city: CityNode): CityProfileV3 {
  if (city.v3Profile !== undefined) {
    return city.v3Profile;
  }

  const detail = DETAILS_BY_ID[city.id];
  const baseQ = Math.min(10, Math.max(3, city.qualityA));
  const excs = detail?.excursions ?? [];

  let foodHits = 0;
  let sightsHits = 0;
  let beachHits = 0;
  let natureHits = 0;

  for (const exc of excs) {
    const text = `${exc.name} ${exc.verdict ?? ''} ${exc.sensory ?? ''}`;
    if (FOOD_SIGNAL_RE.test(text)) foodHits += 1;
    if (SIGHTS_SIGNAL_RE.test(text)) sightsHits += 1;
    if (BEACH_SIGNAL_RE.test(text)) beachHits += 1;
    if (NATURE_SIGNAL_RE.test(text)) natureHits += 1;
  }

  const countryNorm = city.country.trim().toLowerCase();
  const strongCulinaryCountry =
    countryNorm === 'japan' ||
    countryNorm === 'italy' ||
    countryNorm === 'france' ||
    countryNorm === 'spain' ||
    countryNorm === 'portugal' ||
    countryNorm === 'thailand' ||
    countryNorm === 'mexico' ||
    countryNorm === 'china' ||
    countryNorm === 'turkey' ||
    countryNorm === 'greece';

  const isCoastalResort =
    city.isIsland === true ||
    beachHits >= 2 ||
    (beachHits >= 1 && sightsHits <= 2);

  const isNatureFocus = !isCoastalResort && natureHits >= 2;

  const foodScore = clampScore(
    baseQ * 0.88 + Math.min(1.6, foodHits * 0.45) + (strongCulinaryCountry ? 0.65 : 0),
    3.5,
    10
  );
  const sightsScore = clampScore(
    baseQ * 0.86 + Math.min(1.8, sightsHits * 0.42) + (excs.length >= 6 ? 0.35 : 0),
    3.5,
    10
  );
  const beachScore =
    beachHits > 0 || city.isIsland === true
      ? clampScore(
          (city.isIsland === true ? 6.8 : 4.2) +
            Math.min(2.8, beachHits * 1.1) +
            Math.min(1.2, natureHits * 0.4),
          0,
          10
        )
      : isNatureFocus
        ? clampScore(3.5 + Math.min(5.0, natureHits * 1.25), 0, 9.2)
        : 0;

  let archetype: CityArchetype = 'urban_culinary';
  if (isCoastalResort) {
    archetype = 'resort';
  } else if (isNatureFocus && foodHits <= 1) {
    archetype = 'nature';
  } else if (sightsHits > foodHits + 1) {
    archetype = 'cultural';
  }

  return {
    cityId: city.id,
    foodScore,
    sightsScore,
    beachScore,
    baseTau: city.tau,
    cuisineFamily: resolveCuisineFamily(city.country),
    archetype,
    tzOffsetHours: Math.round(city.lon / 15),
  };
}
