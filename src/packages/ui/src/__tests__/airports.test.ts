import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStartingAirportLabel,
  resolveStartingAirport,
  searchStartingAirports,
  STARTING_AIRPORT_CATALOG,
} from '../airports.js';

test('resolveStartingAirport resolves IATA codes, city names, aliases, labels, and custom IATAs', () => {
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

  const trulyCustom = resolveStartingAirport('abq');
  assert.ok(trulyCustom);
  assert.equal(trulyCustom.iata, 'ABQ');
  assert.equal(trulyCustom.label, 'ABQ');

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

test('searchStartingAirports prioritizes exact IATA and returns popular hubs when empty', () => {
  assert.ok(STARTING_AIRPORT_CATALOG.length >= 60);

  const popular = searchStartingAirports('');
  assert.equal(popular.length, 6);
  assert.equal(popular[0]?.iata, 'IAD');

  const ordResults = searchStartingAirports('ord');
  assert.equal(ordResults[0]?.iata, 'ORD');

  const chiResults = searchStartingAirports('Chicago');
  assert.ok(chiResults.some((c) => c.iata === 'ORD'));
  assert.ok(chiResults.some((c) => c.iata === 'MDW'));
});

test('formatStartingAirportLabel formats known and custom IATAs cleanly', () => {
  assert.equal(formatStartingAirportLabel('lax'), 'Los Angeles (LAX)');
  assert.equal(formatStartingAirportLabel('Chicago'), 'Chicago (ORD)');
  assert.equal(formatStartingAirportLabel('ABQ'), 'ABQ');
  assert.equal(formatStartingAirportLabel(''), null);
});
