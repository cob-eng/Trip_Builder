#!/usr/bin/env node
/**
 * Idempotent Tier 1 US Multi-City Catalog Seeder (Migration 005).
 * Populates: destinations, airports, destination_airports, corridor_edges (<= 1,200 km), and catalog_collections.
 * Safe to run repeatedly; exits 0 gracefully if DATABASE_URL_UNPOOLED / DATABASE_URL is unset.
 */
import { createMigrationPool, closePool } from '@tripbuilder/db';

const RAIL_CORRIDOR_CITY_SETS = [
  // Northeast Corridor + Empire
  new Set([
    'boston', 'providence', 'new-haven', 'new-york', 'philadelphia',
    'baltimore', 'washington-dc', 'richmond', 'albany',
  ]),
  // Brightline South-Central Florida
  new Set(['miami', 'fort-lauderdale', 'west-palm-beach', 'orlando']),
  // Pacific Surfliner + California rail
  new Set(['san-diego', 'los-angeles', 'santa-barbara', 'san-francisco', 'oakland', 'sacramento', 'san-jose']),
  // Amtrak Cascades
  new Set(['eugene', 'portland', 'seattle']),
  // Midwest Chicago hub
  new Set(['chicago', 'milwaukee', 'st-louis', 'indianapolis', 'detroit', 'ann-arbor', 'madison']),
  // Front Range / Texas / Piedmont
  new Set(['charlotte', 'raleigh', 'durham', 'greensboro']),
];

// [iata, name, hubClass, lat, lng, tz]
const US_AIRPORTS = [
  ['ATL', 'Hartsfield-Jackson Atlanta Intl', 'large', 33.6407, -84.4277, 'America/New_York'],
  ['DFW', 'Dallas/Fort Worth Intl', 'large', 32.8998, -97.0403, 'America/Chicago'],
  ['DEN', 'Denver Intl', 'large', 39.8561, -104.6737, 'America/Denver'],
  ['ORD', "Chicago O'Hare Intl", 'large', 41.9742, -87.9073, 'America/Chicago'],
  ['LAX', 'Los Angeles Intl', 'large', 33.9416, -118.4085, 'America/Los_Angeles'],
  ['JFK', 'John F. Kennedy Intl', 'large', 40.6413, -73.7781, 'America/New_York'],
  ['LAS', 'Harry Reid Intl', 'large', 36.0840, -115.1537, 'America/Los_Angeles'],
  ['MCO', 'Orlando Intl', 'large', 28.4312, -81.3081, 'America/New_York'],
  ['MIA', 'Miami Intl', 'large', 25.7959, -80.2870, 'America/New_York'],
  ['CLT', 'Charlotte Douglas Intl', 'large', 35.2144, -80.9473, 'America/New_York'],
  ['SEA', 'Seattle-Tacoma Intl', 'large', 47.4502, -122.3088, 'America/Los_Angeles'],
  ['PHX', 'Phoenix Sky Harbor Intl', 'large', 33.4342, -112.0116, 'America/Phoenix'],
  ['EWR', 'Newark Liberty Intl', 'large', 40.6895, -74.1745, 'America/New_York'],
  ['SFO', 'San Francisco Intl', 'large', 37.6213, -122.3790, 'America/Los_Angeles'],
  ['IAH', 'George Bush Intercontinental', 'large', 29.9902, -95.3368, 'America/Chicago'],
  ['BOS', 'Boston Logan Intl', 'large', 42.3656, -71.0096, 'America/New_York'],
  ['FLL', 'Fort Lauderdale-Hollywood Intl', 'large', 26.0742, -80.1506, 'America/New_York'],
  ['MSP', 'Minneapolis-Saint Paul Intl', 'large', 44.8848, -93.2223, 'America/Chicago'],
  ['LGA', 'LaGuardia', 'large', 40.7769, -73.8740, 'America/New_York'],
  ['DTW', 'Detroit Metropolitan Wayne County', 'large', 42.2162, -83.3554, 'America/Detroit'],
  ['PHL', 'Philadelphia Intl', 'large', 39.8744, -75.2424, 'America/New_York'],
  ['SLC', 'Salt Lake City Intl', 'large', 40.7899, -111.9791, 'America/Denver'],
  ['BWI', 'Baltimore/Washington Intl', 'large', 39.1774, -76.6684, 'America/New_York'],
  ['DCA', 'Ronald Reagan Washington National', 'large', 38.8512, -77.0402, 'America/New_York'],
  ['IAD', 'Washington Dulles Intl', 'large', 38.9531, -77.4565, 'America/New_York'],
  ['SAN', 'San Diego Intl', 'large', 32.7338, -117.1933, 'America/Los_Angeles'],
  ['TPA', 'Tampa Intl', 'large', 27.9755, -82.5332, 'America/New_York'],
  ['BNA', 'Nashville Intl', 'large', 36.1263, -86.6774, 'America/Chicago'],
  ['AUS', 'Austin-Bergstrom Intl', 'large', 30.1975, -97.6664, 'America/Chicago'],
  ['MDW', 'Chicago Midway Intl', 'large', 41.7868, -87.7522, 'America/Chicago'],
  ['HNL', 'Daniel K. Inouye Intl', 'large', 21.3187, -157.9225, 'Pacific/Honolulu'],
  ['DAL', 'Dallas Love Field', 'medium', 32.8481, -96.8512, 'America/Chicago'],
  ['PDX', 'Portland Intl', 'medium', 45.5898, -122.5951, 'America/Los_Angeles'],
  ['STL', 'St. Louis Lambert Intl', 'medium', 38.7487, -90.3700, 'America/Chicago'],
  ['RDU', 'Raleigh-Durham Intl', 'medium', 35.8801, -78.7880, 'America/New_York'],
  ['HOU', 'William P. Hobby', 'medium', 29.6454, -95.2789, 'America/Chicago'],
  ['SMF', 'Sacramento Intl', 'medium', 38.6951, -121.5908, 'America/Los_Angeles'],
  ['MSY', 'Louis Armstrong New Orleans Intl', 'medium', 29.9934, -90.2580, 'America/Chicago'],
  ['SJC', 'Norman Y. Mineta San Jose Intl', 'medium', 37.3639, -121.9289, 'America/Los_Angeles'],
  ['MCI', 'Kansas City Intl', 'medium', 39.2976, -94.7139, 'America/Chicago'],
  ['OAK', 'Oakland Intl', 'medium', 37.7126, -122.2197, 'America/Los_Angeles'],
  ['SNA', 'John Wayne (Orange County)', 'medium', 33.6757, -117.8682, 'America/Los_Angeles'],
  ['RSW', 'Southwest Florida Intl', 'medium', 26.5362, -81.7552, 'America/New_York'],
  ['SAT', 'San Antonio Intl', 'medium', 29.5337, -98.4698, 'America/Chicago'],
  ['PIT', 'Pittsburgh Intl', 'medium', 40.4915, -80.2329, 'America/New_York'],
  ['IND', 'Indianapolis Intl', 'medium', 39.7173, -86.2944, 'America/Indiana/Indianapolis'],
  ['CVG', 'Cincinnati/Northern Kentucky Intl', 'medium', 39.0488, -84.6678, 'America/New_York'],
  ['CLE', 'Cleveland Hopkins Intl', 'medium', 41.4117, -81.8498, 'America/New_York'],
  ['CMH', 'John Glenn Columbus Intl', 'medium', 39.9980, -82.8919, 'America/New_York'],
  ['PBI', 'Palm Beach Intl', 'medium', 26.6832, -80.0956, 'America/New_York'],
  ['OGG', 'Kahului', 'medium', 20.8986, -156.4305, 'Pacific/Honolulu'],
  ['JAX', 'Jacksonville Intl', 'medium', 30.4941, -81.6879, 'America/New_York'],
  ['ONT', 'Ontario Intl', 'medium', 34.0560, -117.6012, 'America/Los_Angeles'],
  ['BUR', 'Hollywood Burbank', 'medium', 34.2007, -118.3585, 'America/Los_Angeles'],
  ['CHS', 'Charleston Intl', 'medium', 32.8986, -80.0405, 'America/New_York'],
  ['MKE', 'Milwaukee Mitchell Intl', 'medium', 42.9472, -87.8966, 'America/Chicago'],
  ['ABQ', 'Albuquerque International Sunport', 'medium', 35.0402, -106.6092, 'America/Denver'],
  ['RIC', 'Richmond Intl', 'medium', 37.5052, -77.3197, 'America/New_York'],
  ['SAV', 'Savannah/Hilton Head Intl', 'medium', 32.1276, -81.2021, 'America/New_York'],
  ['PVD', 'Rhode Island T.F. Green Intl', 'medium', 41.7240, -71.4282, 'America/New_York'],
  ['ANC', 'Ted Stevens Anchorage Intl', 'medium', 61.1743, -149.9985, 'America/Anchorage'],
  ['BUF', 'Buffalo Niagara Intl', 'medium', 42.9405, -78.7322, 'America/New_York'],
  ['BOI', 'Boise', 'medium', 43.5644, -116.2228, 'America/Boise'],
  ['OMA', 'Eppley Airfield (Omaha)', 'medium', 41.3032, -95.8941, 'America/Chicago'],
  ['MEM', 'Memphis Intl', 'medium', 35.0424, -89.9767, 'America/Chicago'],
  ['SDF', 'Louisville Muhammad Ali Intl', 'medium', 38.1744, -85.7360, 'America/Kentucky/Louisville'],
  ['TUS', 'Tucson Intl', 'medium', 32.1161, -110.9410, 'America/Phoenix'],
  ['OKC', 'Will Rogers World', 'medium', 35.3931, -97.6007, 'America/Chicago'],
  ['ELP', 'El Paso Intl', 'medium', 31.8072, -106.3776, 'America/Denver'],
  ['LIH', 'Lihue (Kauai)', 'small', 21.9760, -159.3390, 'Pacific/Honolulu'],
  ['KOA', 'Ellison Onizuka Kona Intl', 'small', 19.7388, -156.0456, 'Pacific/Honolulu'],
  ['PSP', 'Palm Springs Intl', 'small', 33.8297, -116.5067, 'America/Los_Angeles'],
  ['BZN', 'Bozeman Yellowstone Intl', 'small', 45.7772, -111.1520, 'America/Denver'],
  ['JAC', 'Jackson Hole', 'small', 43.6073, -110.7377, 'America/Denver'],
  ['EYW', 'Key West Intl', 'small', 24.5561, -81.7596, 'America/New_York'],
  ['BTV', 'Patrick Leahy Burlington Intl', 'small', 44.4719, -73.1533, 'America/New_York'],
  ['PWM', 'Portland International Jetport (ME)', 'small', 43.6462, -70.3093, 'America/New_York'],
  ['AVL', 'Asheville Regional', 'small', 35.4362, -82.5418, 'America/New_York'],
  ['STS', 'Charles M. Schulz–Sonoma County', 'small', 38.5089, -122.8128, 'America/Los_Angeles'],
  ['SBA', 'Santa Barbara Municipal', 'small', 34.4262, -119.8404, 'America/Los_Angeles'],
  ['MRY', 'Monterey Regional', 'small', 36.5870, -121.8430, 'America/Los_Angeles'],
  ['FLG', 'Flagstaff Pulliam', 'small', 35.1385, -111.6712, 'America/Phoenix'],
  ['SAF', 'Santa Fe Regional', 'small', 35.6171, -106.0894, 'America/Denver'],
  ['SRQ', 'Sarasota-Bradenton Intl', 'small', 27.3954, -82.5544, 'America/New_York'],
  ['ALB', 'Albany Intl', 'small', 42.7483, -73.8017, 'America/New_York'],
  ['BDL', 'Bradley Intl (Hartford)', 'medium', 41.9389, -72.6832, 'America/New_York'],
  ['MHT', 'Manchester-Boston Regional', 'small', 42.9326, -71.4357, 'America/New_York'],
  ['GSP', 'Greenville-Spartanburg Intl', 'small', 34.8957, -82.2189, 'America/New_York'],
  ['TYS', 'McGhee Tyson (Knoxville)', 'small', 35.8110, -83.9940, 'America/New_York'],
  ['MSN', 'Dane County Regional (Madison)', 'small', 43.1399, -89.3375, 'America/Chicago'],
  ['EUG', 'Eugene Airport', 'small', 44.1246, -123.2119, 'America/Los_Angeles'],
  ['FCA', 'Glacier Park Intl', 'small', 48.3105, -114.2560, 'America/Denver'],
  ['MSO', 'Missoula Montana', 'small', 46.9163, -114.0906, 'America/Denver'],
  ['ASE', 'Aspen/Pitkin County', 'small', 39.2232, -106.8688, 'America/Denver'],
  ['SUN', 'Friedman Memorial (Sun Valley)', 'small', 43.5044, -114.2962, 'America/Boise'],
  ['RNO', 'Reno-Tahoe Intl', 'medium', 39.4991, -119.7681, 'America/Los_Angeles'],
  ['GEG', 'Spokane Intl', 'medium', 47.6199, -117.5338, 'America/Los_Angeles'],
  ['ORF', 'Norfolk Intl', 'medium', 36.8946, -76.2012, 'America/New_York'],
  ['SYR', 'Syracuse Hancock Intl', 'small', 43.1112, -76.1063, 'America/New_York'],
  ['ROC', 'Frederick Douglass Greater Rochester', 'small', 43.1189, -77.6724, 'America/New_York'],
];

// [slug, displayName, state, regionCluster, lat, lng, tz, tier, context, airports:[iata, transferMin, isPrimary][]]
const US_CITIES = [
  ['new-york', 'New York City', 'NY', 'Northeast', 40.7128, -74.006, 'America/New_York', 1, 'urban_culinary', [['LGA', 30, true], ['JFK', 45, false], ['EWR', 40, false]]],
  ['chicago', 'Chicago', 'IL', 'Midwest', 41.8781, -87.6298, 'America/Chicago', 1, 'urban_culinary', [['ORD', 38, true], ['MDW', 28, false]]],
  ['new-orleans', 'New Orleans', 'LA', 'South', 29.9511, -90.0715, 'America/Chicago', 1, 'urban_culinary', [['MSY', 24, true]]],
  ['san-francisco', 'San Francisco', 'CA', 'West Coast', 37.7749, -122.4194, 'America/Los_Angeles', 1, 'urban_culinary', [['SFO', 28, true], ['OAK', 35, false], ['SJC', 55, false]]],
  ['los-angeles', 'Los Angeles', 'CA', 'West Coast', 34.0522, -118.2437, 'America/Los_Angeles', 1, 'urban_culinary', [['LAX', 35, true], ['BUR', 25, false], ['ONT', 55, false], ['SNA', 50, false]]],
  ['washington-dc', 'Washington, D.C.', 'DC', 'Mid-Atlantic', 38.9072, -77.0369, 'America/New_York', 1, 'cultural', [['DCA', 16, true], ['IAD', 38, false], ['BWI', 45, false]]],
  ['boston', 'Boston', 'MA', 'Northeast', 42.3601, -71.0589, 'America/New_York', 1, 'cultural', [['BOS', 18, true], ['PVD', 65, false], ['MHT', 65, false]]],
  ['austin', 'Austin', 'TX', 'South', 30.2672, -97.7431, 'America/Chicago', 1, 'urban_culinary', [['AUS', 18, true]]],
  ['nashville', 'Nashville', 'TN', 'South', 36.1627, -86.7816, 'America/Chicago', 1, 'urban_culinary', [['BNA', 18, true]]],
  ['las-vegas', 'Las Vegas', 'NV', 'Southwest', 36.1699, -115.1398, 'America/Los_Angeles', 1, 'urban_culinary', [['LAS', 14, true]]],
  ['miami', 'Miami', 'FL', 'Southeast', 25.7617, -80.1918, 'America/New_York', 1, 'resort', [['MIA', 20, true], ['FLL', 38, false]]],
  ['seattle', 'Seattle', 'WA', 'Pacific Northwest', 47.6062, -122.3321, 'America/Los_Angeles', 1, 'urban_culinary', [['SEA', 26, true]]],
  ['portland', 'Portland', 'OR', 'Pacific Northwest', 45.5152, -122.6784, 'America/Los_Angeles', 1, 'urban_culinary', [['PDX', 22, true]]],
  ['san-diego', 'San Diego', 'CA', 'West Coast', 32.7157, -117.1611, 'America/Los_Angeles', 1, 'resort', [['SAN', 12, true]]],
  ['denver', 'Denver', 'CO', 'Mountain West', 39.7392, -104.9903, 'America/Denver', 1, 'nature', [['DEN', 32, true]]],
  ['charleston', 'Charleston', 'SC', 'Southeast', 32.7765, -79.9311, 'America/New_York', 1, 'urban_culinary', [['CHS', 22, true]]],
  ['savannah', 'Savannah', 'GA', 'Southeast', 32.0809, -81.0912, 'America/New_York', 1, 'cultural', [['SAV', 22, true]]],
  ['philadelphia', 'Philadelphia', 'PA', 'Northeast', 39.9526, -75.1652, 'America/New_York', 1, 'urban_culinary', [['PHL', 22, true]]],
  ['honolulu', 'Honolulu', 'HI', 'Hawaii', 21.3099, -157.8581, 'Pacific/Honolulu', 1, 'resort', [['HNL', 18, true]]],
  ['maui', 'Maui (Wailea / Lahaina)', 'HI', 'Hawaii', 20.7984, -156.3319, 'Pacific/Honolulu', 1, 'resort', [['OGG', 28, true]]],
  ['kauai', 'Kauai', 'HI', 'Hawaii', 22.0964, -159.5261, 'Pacific/Honolulu', 1, 'nature', [['LIH', 20, true]]],
  ['big-island', 'Hawaii Island (Kona)', 'HI', 'Hawaii', 19.64, -155.9969, 'Pacific/Honolulu', 1, 'nature', [['KOA', 18, true]]],
  ['napa', 'Napa Valley', 'CA', 'West Coast', 38.2975, -122.2869, 'America/Los_Angeles', 1, 'urban_culinary', [['OAK', 62, true], ['SFO', 72, false], ['STS', 45, false], ['SMF', 68, false]]],
  ['sedona', 'Sedona', 'AZ', 'Southwest', 34.8697, -111.761, 'America/Phoenix', 1, 'nature', [['FLG', 45, true], ['PHX', 120, false]]],
  ['jackson-hole', 'Jackson Hole', 'WY', 'Mountain West', 43.4799, -110.7624, 'America/Denver', 1, 'nature', [['JAC', 18, true]]],
  ['key-west', 'Key West', 'FL', 'Southeast', 24.5551, -81.78, 'America/New_York', 1, 'resort', [['EYW', 12, true], ['MIA', 210, false]]],
  ['santa-fe', 'Santa Fe', 'NM', 'Southwest', 35.687, -105.9378, 'America/Denver', 1, 'cultural', [['SAF', 20, true], ['ABQ', 65, false]]],
  ['asheville', 'Asheville', 'NC', 'Southeast', 35.5951, -82.5515, 'America/New_York', 1, 'nature', [['AVL', 22, true], ['GSP', 65, false]]],
  ['santa-barbara', 'Santa Barbara', 'CA', 'West Coast', 34.4208, -119.6982, 'America/Los_Angeles', 1, 'resort', [['SBA', 15, true], ['LAX', 110, false]]],
  ['palm-springs', 'Palm Springs', 'CA', 'West Coast', 33.8303, -116.5453, 'America/Los_Angeles', 1, 'resort', [['PSP', 10, true], ['ONT', 75, false]]],
  ['monterey-carmel', 'Monterey & Carmel', 'CA', 'West Coast', 36.6002, -121.8947, 'America/Los_Angeles', 1, 'nature', [['MRY', 12, true], ['SJC', 75, false]]],
  ['atlanta', 'Atlanta', 'GA', 'Southeast', 33.749, -84.388, 'America/New_York', 1, 'urban_culinary', [['ATL', 22, true]]],
  ['dallas', 'Dallas', 'TX', 'South', 32.7767, -96.797, 'America/Chicago', 1, 'urban_culinary', [['DAL', 16, true], ['DFW', 28, false]]],
  ['houston', 'Houston', 'TX', 'South', 29.7604, -95.3698, 'America/Chicago', 1, 'urban_culinary', [['HOU', 22, true], ['IAH', 30, false]]],
  ['san-antonio', 'San Antonio', 'TX', 'South', 29.4241, -98.4936, 'America/Chicago', 1, 'cultural', [['SAT', 16, true]]],
  ['phoenix-scottsdale', 'Phoenix & Scottsdale', 'AZ', 'Southwest', 33.4942, -111.9261, 'America/Phoenix', 1, 'resort', [['PHX', 18, true]]],
  ['tucson', 'Tucson', 'AZ', 'Southwest', 32.2226, -110.9747, 'America/Phoenix', 2, 'nature', [['TUS', 18, true]]],
  ['orlando', 'Orlando', 'FL', 'Southeast', 28.5383, -81.3792, 'America/New_York', 1, 'resort', [['MCO', 22, true]]],
  ['tampa', 'Tampa Bay', 'FL', 'Southeast', 27.9506, -82.4572, 'America/New_York', 1, 'resort', [['TPA', 18, true], ['SRQ', 65, false]]],
  ['fort-lauderdale', 'Fort Lauderdale', 'FL', 'Southeast', 26.1224, -80.1373, 'America/New_York', 2, 'resort', [['FLL', 15, true], ['MIA', 40, false]]],
  ['west-palm-beach', 'Palm Beach', 'FL', 'Southeast', 26.7153, -80.0534, 'America/New_York', 2, 'resort', [['PBI', 14, true], ['FLL', 55, false]]],
  ['naples-fl', 'Naples & Marco Island', 'FL', 'Southeast', 26.142, -81.7948, 'America/New_York', 2, 'resort', [['RSW', 42, true]]],
  ['salt-lake-city', 'Salt Lake City', 'UT', 'Mountain West', 40.7608, -111.891, 'America/Denver', 1, 'nature', [['SLC', 15, true]]],
  ['bozeman', 'Bozeman & Yellowstone', 'MT', 'Mountain West', 45.677, -111.0429, 'America/Denver', 1, 'nature', [['BZN', 18, true]]],
  ['glacier-whitefish', 'Whitefish & Glacier NP', 'MT', 'Mountain West', 48.4111, -114.3353, 'America/Denver', 2, 'nature', [['FCA', 20, true]]],
  ['aspen', 'Aspen', 'CO', 'Mountain West', 39.1911, -106.8175, 'America/Denver', 2, 'nature', [['ASE', 12, true], ['DEN', 210, false]]],
  ['minneapolis', 'Minneapolis & St. Paul', 'MN', 'Midwest', 44.9778, -93.265, 'America/Chicago', 1, 'cultural', [['MSP', 22, true]]],
  ['detroit', 'Detroit', 'MI', 'Midwest', 42.3314, -83.0458, 'America/Detroit', 1, 'cultural', [['DTW', 26, true]]],
  ['st-louis', 'St. Louis', 'MO', 'Midwest', 38.627, -90.1994, 'America/Chicago', 1, 'cultural', [['STL', 22, true]]],
  ['kansas-city', 'Kansas City', 'MO', 'Midwest', 39.0997, -94.5786, 'America/Chicago', 1, 'urban_culinary', [['MCI', 24, true]]],
  ['indianapolis', 'Indianapolis', 'IN', 'Midwest', 39.7684, -86.1581, 'America/Indiana/Indianapolis', 2, 'cultural', [['IND', 20, true]]],
  ['cincinnati', 'Cincinnati', 'OH', 'Midwest', 39.1031, -84.512, 'America/New_York', 2, 'urban_culinary', [['CVG', 22, true]]],
  ['cleveland', 'Cleveland', 'OH', 'Midwest', 41.4993, -81.6944, 'America/New_York', 2, 'cultural', [['CLE', 20, true]]],
  ['columbus', 'Columbus', 'OH', 'Midwest', 39.9612, -82.9988, 'America/New_York', 2, 'urban_culinary', [['CMH', 16, true]]],
  ['milwaukee', 'Milwaukee', 'WI', 'Midwest', 43.0389, -87.9065, 'America/Chicago', 2, 'urban_culinary', [['MKE', 16, true], ['ORD', 85, false]]],
  ['madison', 'Madison', 'WI', 'Midwest', 43.0731, -89.4012, 'America/Chicago', 2, 'urban_culinary', [['MSN', 15, true]]],
  ['pittsburgh', 'Pittsburgh', 'PA', 'Mid-Atlantic', 40.4406, -79.9959, 'America/New_York', 1, 'urban_culinary', [['PIT', 26, true]]],
  ['baltimore', 'Baltimore', 'MD', 'Mid-Atlantic', 39.2904, -76.6122, 'America/New_York', 2, 'urban_culinary', [['BWI', 20, true], ['DCA', 60, false]]],
  ['richmond', 'Richmond', 'VA', 'Mid-Atlantic', 37.5407, -77.436, 'America/New_York', 2, 'urban_culinary', [['RIC', 18, true]]],
  ['charlotte', 'Charlotte', 'NC', 'Southeast', 35.2271, -80.8431, 'America/New_York', 1, 'urban_culinary', [['CLT', 18, true]]],
  ['raleigh-durham', 'Raleigh & Durham', 'NC', 'Southeast', 35.7796, -78.6382, 'America/New_York', 1, 'urban_culinary', [['RDU', 20, true]]],
  ['louisville', 'Louisville', 'KY', 'South', 38.2527, -85.7585, 'America/Kentucky/Louisville', 1, 'urban_culinary', [['SDF', 14, true]]],
  ['memphis', 'Memphis', 'TN', 'South', 35.1495, -90.049, 'America/Chicago', 1, 'cultural', [['MEM', 18, true]]],
  ['providence', 'Providence', 'RI', 'Northeast', 41.824, -71.4128, 'America/New_York', 2, 'urban_culinary', [['PVD', 16, true], ['BOS', 65, false]]],
  ['portland-me', 'Portland, Maine', 'ME', 'Northeast', 43.6591, -70.2568, 'America/New_York', 1, 'urban_culinary', [['PWM', 12, true], ['BOS', 110, false]]],
  ['burlington', 'Burlington', 'VT', 'Northeast', 44.4759, -73.2121, 'America/New_York', 2, 'nature', [['BTV', 12, true]]],
  ['buffalo', 'Buffalo & Niagara', 'NY', 'Northeast', 42.8864, -78.8784, 'America/New_York', 2, 'nature', [['BUF', 18, true]]],
  ['anchorage', 'Anchorage', 'AK', 'Alaska', 61.2181, -149.9003, 'America/Anchorage', 1, 'nature', [['ANC', 16, true]]],
  ['albuquerque', 'Albuquerque', 'NM', 'Southwest', 35.0844, -106.6504, 'America/Denver', 2, 'cultural', [['ABQ', 12, true]]],
  ['sacramento', 'Sacramento', 'CA', 'West Coast', 38.5816, -121.4944, 'America/Los_Angeles', 2, 'urban_culinary', [['SMF', 20, true]]],
  ['san-jose', 'San Jose & Silicon Valley', 'CA', 'West Coast', 37.3382, -121.8863, 'America/Los_Angeles', 2, 'urban_culinary', [['SJC', 12, true], ['SFO', 40, false]]],
  ['oakland', 'Oakland & East Bay', 'CA', 'West Coast', 37.8044, -122.2712, 'America/Los_Angeles', 2, 'urban_culinary', [['OAK', 16, true], ['SFO', 35, false]]],
  ['tahoe-reno', 'Lake Tahoe & Reno', 'NV', 'West Coast', 39.5296, -119.8138, 'America/Los_Angeles', 1, 'nature', [['RNO', 15, true], ['SMF', 120, false]]],
  ['boise', 'Boise', 'ID', 'Mountain West', 43.615, -116.2023, 'America/Boise', 2, 'nature', [['BOI', 14, true]]],
  ['omaha', 'Omaha', 'NE', 'Midwest', 41.2565, -95.9345, 'America/Chicago', 2, 'urban_culinary', [['OMA', 12, true]]],
  ['oklahoma-city', 'Oklahoma City', 'OK', 'South', 35.4676, -97.5164, 'America/Chicago', 2, 'cultural', [['OKC', 16, true]]],
  ['jacksonville', 'Jacksonville & St. Augustine', 'FL', 'Southeast', 30.3322, -81.6557, 'America/New_York', 2, 'resort', [['JAX', 22, true]]],
  ['albany', 'Albany & Hudson Valley', 'NY', 'Northeast', 42.6526, -73.7562, 'America/New_York', 2, 'cultural', [['ALB', 18, true]]],
  ['knoxville', 'Knoxville & Great Smoky Mtns', 'TN', 'Southeast', 35.9606, -83.9207, 'America/New_York', 2, 'nature', [['TYS', 20, true]]],
  ['eugene', 'Eugene & Willamette Valley', 'OR', 'Pacific Northwest', 44.0521, -123.0868, 'America/Los_Angeles', 2, 'urban_culinary', [['EUG', 18, true], ['PDX', 110, false]]],
];

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function hasRailBetween(slugA, slugB, distKm) {
  if (distKm > 950) return false;
  return RAIL_CORRIDOR_CITY_SETS.some((set) => set.has(slugA) && set.has(slugB));
}

export async function runSeedUsCatalog() {
  const conn =
    process.env['DATABASE_URL_UNPOOLED']?.trim() ||
    process.env['DATABASE_URL']?.trim();
  if (!conn) {
    console.log('[db:seed-us-catalog] Skipping: DATABASE_URL_UNPOOLED / DATABASE_URL not set.');
    return { skipped: true };
  }

  const pool = createMigrationPool({
    connectionString: conn,
    max: 1,
    connectionTimeoutMillis: 10_000,
    queryTimeoutMs: 60_000,
    applicationName: 'tripbuilder-seed-us-catalog',
  });

  try {
    return await pool.withClient(async (client) => {
      await client.query('BEGIN');
      try {
        for (const [iata, name, hubClass, lat, lng, tz] of US_AIRPORTS) {
          await client.query(
            `INSERT INTO airports (iata_code, name, faa_hub_class, lat, lng, timezone_iana)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (iata_code) DO UPDATE SET
               name = EXCLUDED.name,
               faa_hub_class = EXCLUDED.faa_hub_class,
               lat = EXCLUDED.lat,
               lng = EXCLUDED.lng,
               timezone_iana = EXCLUDED.timezone_iana`,
            [iata, name, hubClass, lat, lng, tz],
          );
        }

        for (let idx = 0; idx < US_CITIES.length; idx += 1) {
          const [slug, name, state, cluster, lat, lng, tz, tier, ctx, airports] = US_CITIES[idx];
          await client.query(
            `INSERT INTO destinations (
               city_slug, display_name, country_code, admin1_code, region_cluster,
               lat, lng, timezone_iana, catalog_tier, context
             ) VALUES ($1, $2, 'US', $3, $4, $5, $6, $7, $8, $9)
             ON CONFLICT (city_slug) DO UPDATE SET
               display_name = EXCLUDED.display_name,
               admin1_code = EXCLUDED.admin1_code,
               region_cluster = EXCLUDED.region_cluster,
               lat = EXCLUDED.lat,
               lng = EXCLUDED.lng,
               timezone_iana = EXCLUDED.timezone_iana,
               catalog_tier = EXCLUDED.catalog_tier,
               context = EXCLUDED.context,
               updated_at = NOW()`,
            [slug, name, state, cluster, lat, lng, tz, tier, ctx],
          );

          await client.query(
            `INSERT INTO catalog_collections (collection_slug, city_slug, display_order)
             VALUES ('us-tier1-cities', $1, $2)
             ON CONFLICT (collection_slug, city_slug) DO UPDATE SET
               display_order = EXCLUDED.display_order`,
            [slug, idx + 1],
          );

          for (const [iata, transferMin, isPrimary] of airports) {
            await client.query(
              `INSERT INTO destination_airports (city_slug, iata_code, transfer_minutes, is_primary)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (city_slug, iata_code) DO UPDATE SET
                 transfer_minutes = EXCLUDED.transfer_minutes,
                 is_primary = EXCLUDED.is_primary`,
              [slug, iata, transferMin, isPrimary],
            );
          }
        }

        let corridorCount = 0;
        for (let i = 0; i < US_CITIES.length; i += 1) {
          const a = US_CITIES[i];
          for (let j = i + 1; j < US_CITIES.length; j += 1) {
            const b = US_CITIES[j];
            const distKm = haversineKm(a[4], a[5], b[4], b[5]);
            if (distKm <= 0 || distKm > 1200) continue;
            const rail = hasRailBetween(a[0], b[0], distKm);
            const driveMin = Math.max(25, Math.round((distKm / 88) * 60));
            const railMin = rail ? Math.max(20, Math.round((distKm / 115) * 60)) : null;

            for (const [fromSlug, toSlug] of [
              [a[0], b[0]],
              [b[0], a[0]],
            ]) {
              await client.query(
                `INSERT INTO corridor_edges (
                   from_city_slug, to_city_slug, distance_km, rail_available, est_rail_minutes, est_drive_minutes
                 ) VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (from_city_slug, to_city_slug) DO UPDATE SET
                   distance_km = EXCLUDED.distance_km,
                   rail_available = EXCLUDED.rail_available,
                   est_rail_minutes = EXCLUDED.est_rail_minutes,
                   est_drive_minutes = EXCLUDED.est_drive_minutes`,
                [fromSlug, toSlug, distKm, rail, railMin, driveMin],
              );
              corridorCount += 1;
            }
          }
        }

        await client.query('COMMIT');
        const summary = {
          ok: true,
          citiesSeeded: US_CITIES.length,
          airportsSeeded: US_AIRPORTS.length,
          corridorEdgesUpserted: corridorCount,
        };
        console.log('[db:seed-us-catalog]', JSON.stringify(summary));
        return summary;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    });
  } finally {
    await pool.close();
    await closePool();
  }
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() ?? '');

if (isMain) {
  runSeedUsCatalog().catch((err) => {
    console.error('[db:seed-us-catalog] FAILED:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
