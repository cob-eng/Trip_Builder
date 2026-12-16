import rawManifest from '../../public/images/cache/manifest.json';

export interface CachedPhotoManifestEntry {
  entityType: 'city' | 'excursion' | 'hotel';
  entityId: string;
  entityName: string;
  status: 'cached' | 'gap';
  localPath: string | null;
  sourceUrl: string | null;
  source: string;
  license: string | null;
  attribution: string | null;
  fetchedAt: string;
  sha256: string | null;
  width: number | null;
  height: number | null;
  bytes: number;
  alt: string;
  caption: string;
  gapReason: string | null;
}

export interface CachedPhotoManifest {
  schemaVersion: number;
  generatedAt: string;
  summary: {
    totalEntities: number;
    citiesTotal: number;
    citiesCached: number;
    citiesGaps: number;
    excursionsTotal: number;
    excursionsCached: number;
    excursionsGaps: number;
    uniqueHashes: number;
    totalBytes: number;
  };
  entries: CachedPhotoManifestEntry[];
}

const manifest = rawManifest as unknown as CachedPhotoManifest;

const CITY_MAP = new Map<string, CachedPhotoManifestEntry>();
const EXCURSION_MAP = new Map<string, CachedPhotoManifestEntry>();
const HOTEL_MAP = new Map<string, CachedPhotoManifestEntry>();

for (const entry of manifest.entries) {
  if (entry.entityType === 'city') {
    CITY_MAP.set(entry.entityId, entry);
  } else if (entry.entityType === 'excursion') {
    EXCURSION_MAP.set(entry.entityId, entry);
  } else if (entry.entityType === 'hotel') {
    HOTEL_MAP.set(entry.entityId, entry);
  }
}

export function getCachedCityPhoto(cityId: string): CachedPhotoManifestEntry | undefined {
  return CITY_MAP.get(cityId);
}

export function getCachedExcursionPhoto(excursionId: string): CachedPhotoManifestEntry | undefined {
  return EXCURSION_MAP.get(excursionId);
}

export function getCachedHotelPhoto(hotelId: string): CachedPhotoManifestEntry | undefined {
  return HOTEL_MAP.get(hotelId);
}

export function getPhotoManifestSummary(): CachedPhotoManifest['summary'] {
  return manifest.summary;
}
