import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAirlineLabel,
  formatStartingAirportLabel,
  GLOBAL_AIRPORT_COUNT,
  resolveAirlineName,
  resolveStartingAirport,
  searchStartingAirports,
  STARTING_AIRPORT_CATALOG,
} from '../index.js';

test('resolveStartingAirport resolves IATA codes, city names, aliases, global airports, and synthetic fallback', () => {
  assert.equal(resolveStartingAirport(undefined), null);
  assert.equal(resolveStartingAirport(''), null);
  assert.equal(resolveStartingAirport('   '), null);
  assert.equal(resolveStartingAirport('zzzzz'), null);

  const iad = resolveStartingAirport('IAD');
  assert.ok(iad);
  assert.equal(iad.iata, 'IAD');
  assert.equal(iad.label, 'Washington Dulles (IAD)');

  const ordLower = resolveStartingAirport('ord');
  assert.ok(ordLower);
  assert.equal(ordLower.iata, 'ORD');
  assert.equal(ordLower.label, 'Chicago (ORD)');

  const custom = resolveStartingAirport('rdu');
  assert.ok(custom);
  assert.equal(custom.iata, 'RDU');
  assert.equal(custom.label, 'Raleigh-Durham (RDU)');

  // Now resolves from Travelpayouts global airport catalog!
  const abq = resolveStartingAirport('abq');
  assert.ok(abq);
  assert.equal(abq.iata, 'ABQ');
  assert.equal(abq.label, 'Albuquerque (ABQ)');

  const abqCity = resolveStartingAirport('Albuquerque');
  assert.ok(abqCity);
  assert.equal(abqCity.iata, 'ABQ');

  const faro = resolveStartingAirport('Faro');
  assert.ok(faro);
  assert.equal(faro.iata, 'FAO');

  const pit = resolveStartingAirport('Pittsburgh');
  assert.ok(pit);
  assert.equal(pit.iata, 'PIT');

  // Non-existent synthetic 3-letter IATA still falls back to bare uppercase code
  const unknownIata = resolveStartingAirport('qqq');
  assert.ok(unknownIata);
  assert.equal(unknownIata.iata, 'QQQ');
  assert.equal(unknownIata.label, 'QQQ');

  const chicagoCity = resolveStartingAirport('Chicago');
  assert.ok(chicagoCity);
  assert.equal(chicagoCity.iata, 'ORD');

  const laCity = resolveStartingAirport('Los Angeles');
  assert.ok(laCity);
  assert.equal(laCity.iata, 'LAX');

  const dcAlias = resolveStartingAirport('Washington DC');
  assert.ok(dcAlias);
  assert.equal(dcAlias.iata, 'IAD');

  const nycCity = resolveStartingAirport('New York');
  assert.ok(nycCity);
  assert.equal(nycCity.iata, 'JFK');

  const londonCity = resolveStartingAirport('London');
  assert.ok(londonCity);
  assert.equal(londonCity.iata, 'LHR');

  const parenLabel = resolveStartingAirport("Chicago O'Hare (ORD)");
  assert.ok(parenLabel);
  assert.equal(parenLabel.iata, 'ORD');
  assert.equal(parenLabel.label, 'Chicago (ORD)');

  const partial = resolveStartingAirport('seattl');
  assert.ok(partial);
  assert.equal(partial.iata, 'SEA');
});

test('searchStartingAirports covers global airports while prioritizing curated hubs', () => {
  assert.ok(STARTING_AIRPORT_CATALOG.length >= 60);
  assert.ok(GLOBAL_AIRPORT_COUNT >= 3000);

  const popular = searchStartingAirports('');
  assert.equal(popular.length, 6);
  assert.equal(popular[0]?.iata, 'IAD');

  const ordResults = searchStartingAirports('ord');
  assert.equal(ordResults[0]?.iata, 'ORD');

  const chiResults = searchStartingAirports('Chicago');
  assert.ok(chiResults.some((c) => c.iata === 'ORD'));
  assert.ok(chiResults.some((c) => c.iata === 'MDW'));

  const ancResults = searchStartingAirports('Anchorage');
  assert.ok(ancResults.some((c) => c.iata === 'ANC'));
});

test('formatStartingAirportLabel formats known global and unknown IATAs cleanly', () => {
  assert.equal(formatStartingAirportLabel('lax'), 'Los Angeles (LAX)');
  assert.equal(formatStartingAirportLabel('Chicago'), 'Chicago (ORD)');
  assert.equal(formatStartingAirportLabel('ABQ'), 'Albuquerque (ABQ)');
  assert.equal(formatStartingAirportLabel('QQQ'), 'QQQ');
  assert.equal(formatStartingAirportLabel(''), null);
});

test('resolveAirlineName and formatAirlineLabel decode Travelpayouts IATA airline codes', () => {
  assert.equal(resolveAirlineName('ei'), 'Aer Lingus');
  assert.equal(resolveAirlineName('TP'), 'TAP Air Portugal');
  assert.equal(resolveAirlineName('B6'), 'jetBlue');
  assert.equal(resolveAirlineName('S4'), 'Azores Airlines');
  assert.equal(resolveAirlineName('TP/DL'), 'TAP Air Portugal / Delta');
  assert.equal(resolveAirlineName(''), null);

  assert.equal(formatAirlineLabel('EI'), 'Aer Lingus (EI)');
  assert.equal(formatAirlineLabel('tp'), 'TAP Air Portugal (TP)');
  assert.equal(formatAirlineLabel('TP/DL'), 'TAP Air Portugal / Delta');
  assert.equal(formatAirlineLabel('X0'), 'X0');
});
