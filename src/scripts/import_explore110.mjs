/**
 * Deterministic Explore 110 Backend Importer
 * Parses data/explore110/100-destinations-2027/index.html (DATA, SUMMER, RAW)
 * and copies curated licensed WebP city photos into src/apps/web/public/images/cache/explore110/.
 *
 * Outputs:
 *  - src/apps/web/src/lib/explore110-data.json (real 110 cities / 94 priced / 1,526 rows / 17 aligned)
 *  - src/apps/web/public/images/cache/explore110/*.webp (110 curated real WebP photos)
 *  - Updates src/apps/web/public/images/cache/manifest.json (110 explore110 cities + 4 excursions)
 *
 * Zero LLM wholesale reads; zero AI imagery; zero personal data; REFRESH_PAUSED respected.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const SRC_DIR = join(ROOT, 'data', 'explore110', '100-destinations-2027');
const INDEX_HTML = join(SRC_DIR, 'index.html');
const PUBLIC_DIR = join(ROOT, 'src', 'apps', 'web', 'public');
const CACHE_ROOT = join(PUBLIC_DIR, 'images', 'cache');
const EXPLORE_IMG_DIR = join(CACHE_ROOT, 'explore110');
const EXPLORE_SPRITES_DIR = join(CACHE_ROOT, 'explore110-sprites');
const MANIFEST_PATH = join(CACHE_ROOT, 'manifest.json');
const OUT_JSON = join(ROOT, 'src', 'apps', 'web', 'src', 'lib', 'explore110-data.json');
const OUT_DETAILS_JSON = join(ROOT, 'src', 'apps', 'web', 'src', 'lib', 'explore110-details.json');

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function extractJsonVar(script, name) {
  const rx = new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*`);
  const m = rx.exec(script);
  if (!m) throw new Error(`Could not find ${name}`);
  let i = m.index + m[0].length;
  const open = script[i];
  const close = open === '[' ? ']' : '}';
  let depth = 0, inStr = false, q = '', esc = false;
  const start = i;
  for (; i < script.length; i++) {
    const ch = script[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === q) inStr = false;
      continue;
    }
    if (ch === '"' || ch === "'") { inStr = true; q = ch; continue; }
    if (ch === open) depth++;
    else if (ch === close) { depth--; if (depth === 0) return JSON.parse(script.slice(start, i + 1)); }
  }
  throw new Error(`Unterminated ${name}`);
}

function extractRawTemplate(script) {
  const m = /const\s+RAW\s*=\s*`([\s\S]*?)`(?:\.trim\(\)|;)/.exec(script);
  if (!m) throw new Error('Could not find RAW template string');
  return m[1].trim().split(/\r?\n/).filter(Boolean);
}

function slugifyAscii(name) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const OCEANIA_COUNTRIES = new Set([
  'australia',
  'new zealand',
  'fiji',
  'french polynesia',
]);

function normalizeCountryName(rawCountry) {
  const c = String(rawCountry || '').trim();
  if (!c) return '';
  if (c.toUpperCase() === 'SEYCHELLES') return 'Seychelles';
  return c;
}

function mapRegion(rawRegion, country = '') {
  const r = rawRegion.trim().toLowerCase();
  const c = normalizeCountryName(country).toLowerCase();
  if (r.includes('europe')) return 'Europe';
  if (r.includes('asia')) return 'Asia';
  if (r.includes('america') || r.includes('caribbean')) return 'Americas';
  if (c && OCEANIA_COUNTRIES.has(c)) return 'Oceania';
  if (r.includes('middle east') || r.includes('africa')) return 'Middle East & Africa';
  if (r.includes('oceania') || r.includes('pacific') || r.includes('australia')) return 'Oceania';
  return 'Middle East & Africa';
}

function formatIsoDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTH_NAMES[(m || 1) - 1]} ${d}, ${y}`;
}

function formatBestSeason(peakCsv) {
  const nums = peakCsv.split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n >= 0 && n <= 11);
  if (nums.length === 0) return 'Year-round';
  return nums.slice(0, 4).map((n) => MONTH_NAMES[n]).join(' / ');
}

function sanitizeAttribution(rawLicense) {
  // Never emit Wikipedia photo-page URLs; preserve clean creator + license attribution
  return String(rawLicense || 'Open-license photograph (cached locally)')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function main() {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error('No <script> found in explore110 index.html');

  const DATA = extractJsonVar(script, 'DATA');
  const SUMMER = extractJsonVar(script, 'SUMMER');
  const EXC = extractJsonVar(script, 'EXC');
  const PH = extractJsonVar(script, 'PH');
  const EXC_EXTRA = extractJsonVar(script, 'EXC_EXTRA');
  const ATLAS_FILES = extractJsonVar(script, 'ATLAS_FILES');
  const DEST_GEO = extractJsonVar(script, 'DEST_GEO');
  const GEOCODED = extractJsonVar(script, 'GEOCODED');
  const MAP_PINS = extractJsonVar(script, 'MAP_PINS');
  const rawLines = extractRawTemplate(script);

  // Extract PHOTO_BLOCK quarantined tiles (withheld wrong-place / non-photo tiles)
  const PHOTO_BLOCK = new Set();
  const pbMatch = /const\s+PHOTO_BLOCK\s*=\s*new\s+Set\(\[([\s\S]*?)\]\);/.exec(script);
  if (pbMatch) {
    const strRx = /"([^"]+)"/g;
    let sm;
    while ((sm = strRx.exec(pbMatch[1])) !== null) {
      PHOTO_BLOCK.add(sm[1]);
    }
  }
  const LOCAL_PHOTO_QUARANTINE = [
    // ISSUE-003: off-topic Wikimedia ducks-crossing road sign (DSCN1439_Waiheke_Island_Ducks_Sign.jpg)
    'thumb:d096-s0.webp',
  ];
  for (const ref of LOCAL_PHOTO_QUARANTINE) {
    PHOTO_BLOCK.add(ref);
  }

  // Extract EXC_DEMOTE rules (items demoted from defaultIncluded=true to addon)
  const EXC_DEMOTE = new Set();
  const edMatch = /const\s+EXC_DEMOTE\s*=\s*new\s+Set\(\[([\s\S]*?)\]\);/.exec(script);
  if (edMatch) {
    const strRx = /"([^"]+)"/g;
    let sm;
    while ((sm = strRx.exec(edMatch[1])) !== null) {
      EXC_DEMOTE.add(sm[1]);
    }
  }

  // Extract LICENSE_OK allowlist regex from Muse
  const licMatch = /const\s+LICENSE_OK\s*=\s*\/(.+?)\/([gimsuy]*);/.exec(script);
  const LICENSE_OK = licMatch
    ? new RegExp(licMatch[1], licMatch[2])
    : /^(CC0|Public domain|No restrictions|CC BY(-SA)? [0-9.]+( [a-z]{2})?)$/i;
  const licenseOk = (lic) => LICENSE_OK.test(String(lic || '').split(' — ')[0].trim());

  // Build THUMB_POS map matching Muse sprite strip layout
  const THUMB_POS = new Map();
  const thumbCounts = {};
  for (const nm of ATLAS_FILES) {
    const d = nm.slice(0, 4);
    const pos = thumbCounts[d] || 0;
    thumbCounts[d] = pos + 1;
    THUMB_POS.set(nm, { d, pos, count: 0 });
  }
  for (const nm of ATLAS_FILES) {
    THUMB_POS.get(nm).count = thumbCounts[nm.slice(0, 4)];
  }

  // Copy 110 thumbs + 110 exc sprite strips locally
  rmSync(EXPLORE_SPRITES_DIR, { recursive: true, force: true });
  for (const sub of ['thumbs', 'exc']) {
    const srcSub = join(SRC_DIR, 'assets', sub);
    const dstSub = join(EXPLORE_SPRITES_DIR, sub);
    mkdirSync(dstSub, { recursive: true });
    for (const f of readdirSync(srcSub)) {
      if (f.endsWith('.webp')) {
        copyFileSync(join(srcSub, f), join(dstSub, f));
      }
    }
  }

  const PHOTO_STOP = new Set([
    'city', 'town', 'tour', 'walk', 'trip', 'view', 'area', 'half', 'full', 'day',
    'night', 'hour', 'from', 'with', 'near', 'into', 'over', 'free', 'best', 'good',
    'old', 'new', 'the', 'and', 'for', 'south', 'north', 'east', 'west', 'center',
    'centre', 'central', 'street', 'district', 'quarter', 'neighborhood', 'neighbourhood',
  ]);
  const photoTokens = (t) =>
    String(t || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !PHOTO_STOP.has(w));
  const normName = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  // Index GEOCODED by city for name-based fallback when hotel URL lacks pid
  const geocodedByCity = new Map();
  for (const [key, val] of Object.entries(GEOCODED || {})) {
    const pipeIdx = key.indexOf('|');
    if (pipeIdx === -1 || !Array.isArray(val)) continue;
    const city = key.slice(0, pipeIdx);
    if (!geocodedByCity.has(city)) geocodedByCity.set(city, []);
    geocodedByCity.get(city).push(val);
  }

  const isQuarantined = (e) =>
    !Array.isArray(e) || !e[0] || PHOTO_BLOCK.has(String(e[0])) || !licenseOk(e[3]);
  const toSpritePhoto = (e, actual, label) => {
    if (isQuarantined(e)) return null;
    const ref = String(e[0]);
    let dir = '';
    let d = '';
    let pos = 0;
    let count = 1;
    if (ref.startsWith('thumb:')) {
      const t = THUMB_POS.get(ref.slice(6));
      if (!t) return null;
      dir = 'thumbs';
      d = t.d;
      pos = t.pos;
      count = t.count;
    } else if (ref.startsWith('exc:')) {
      const parts = ref.slice(4).split('-');
      dir = 'exc';
      d = parts[0];
      pos = Number(parts[1]);
      count = Number(parts[2]);
      if (!/^d\d{3}$/.test(d) || !(count >= 1) || !(pos >= 0 && pos < count)) return null;
    } else {
      return null;
    }
    const creator = String(e[4] || '').trim();
    const lic = String(e[3] || 'Open-license').trim();
    const attribution = sanitizeAttribution(creator ? `${creator} · ${lic}` : lic);
    return {
      spriteUrl: `/images/cache/explore110-sprites/${dir}/${d}.webp`,
      pos,
      count,
      alt: `${String(e[1] || label || 'Destination sight')} — photograph`,
      attribution,
      actual,
      label,
    };
  };

  const resolveHotelCoord = (cityName, hotelName, hotelUrl) => {
    const pid = (String(hotelUrl || '').match(/Hotel\.h(\d+)/) || [])[1];
    if (pid) {
      const g = GEOCODED?.[`${cityName}|${pid}`];
      if (Array.isArray(g) && Number.isFinite(Number(g[0])) && Number.isFinite(Number(g[1]))) {
        return { lat: Number(g[0]), lng: Number(g[1]), coordSource: `OSM/Wikidata ${g[3]}` };
      }
      const w = MAP_PINS?.hotel?.[cityName]?.[pid];
      if (Array.isArray(w) && Number.isFinite(Number(w[0])) && Number.isFinite(Number(w[1]))) {
        const ref = String(w[2] || '');
        const coordSource = ref.startsWith('osm:') ? `OpenStreetMap ${ref.slice(4)}` : `Wikidata ${ref}`;
        return { lat: Number(w[0]), lng: Number(w[1]), coordSource };
      }
      return { lat: null, lng: null, coordSource: null };
    }
    const target = normName(hotelName);
    if (target) {
      const list = geocodedByCity.get(cityName) || [];
      const g = list.find((entry) => normName(entry[2]) === target);
      if (Array.isArray(g) && Number.isFinite(Number(g[0])) && Number.isFinite(Number(g[1]))) {
        return { lat: Number(g[0]), lng: Number(g[1]), coordSource: `OSM/Wikidata ${g[3]}` };
      }
    }
    return { lat: null, lng: null, coordSource: null };
  };

  const resolveHotelPhoto = (cityName, hotelName) => {
    const hotelsMap = PH?.[cityName]?.hotels;
    if (!hotelsMap || typeof hotelsMap !== 'object') return null;
    let entry = hotelsMap[hotelName];
    if (!entry) {
      const target = normName(hotelName);
      if (target) {
        const hit = Object.entries(hotelsMap).find(([k]) => normName(k) === target);
        if (hit) entry = hit[1];
      }
    }
    if (!entry) return null;
    return toSpritePhoto(entry, true, 'Hotel photo');
  };

  const resolveHoodPhoto = (cityName) => {
    const P = PH?.[cityName] || {};
    const entry = !isQuarantined(P.hood) ? P.hood : (!isQuarantined(P.vhood) ? P.vhood : null);
    return entry ? toSpritePhoto(entry, false, 'Neighborhood view') : null;
  };
  const GENERIC_SINGLE_TOKEN = new Set([
    'sound', 'lagoon', 'castle', 'museum', 'temple', 'caldera', 'island', 'beach',
    'market', 'palace', 'garden', 'tower', 'bridge', 'harbour', 'harbor', 'church',
    'cathedral', 'square', 'river', 'lake', 'mountain', 'waterfall', 'waterfalls',
    'canyon', 'cruise', 'ferry', 'trail', 'summit', 'valley', 'village', 'station',
    'theatre', 'theater', 'opera', 'gallery', 'park', 'fort', 'pool', 'pools',
    'wine', 'winery', 'food', 'sunset', 'sunrise', 'coast', 'coastal', 'cliff',
    'cliffs', 'bay', 'rock', 'reef', 'snorkel', 'hike', 'bike', 'boat', 'train',
    'canal', 'royal', 'national', 'historic', 'ancient', 'street', 'quarter',
    'district', 'bar', 'bars', 'club', 'shop', 'shopping', 'hotel', 'resort',
    'spa', 'zoo', 'aquarium', 'forest', 'hills', 'hill', 'peak', 'viewpoint',
    'panoramic', 'scenic', 'ruins', 'monument', 'memorial', 'mosque', 'basilica',
    'abbey', 'monastery', 'shrine', 'pagoda', 'citadel', 'fortress', 'plaza',
    'avenue', 'promenade', 'boardwalk', 'waterfront', 'pier', 'port', 'marina',
  ]);
  const assignUniqueCityExcPhotos = (cityName, rawMeta, rawExcSlice) => {
    const P = PH?.[cityName] || {};
    const result = new Array(rawExcSlice.length).fill(null);
    const usedKeys = new Set();
    const spriteKey = (sp) => `${sp.spriteUrl}#${sp.pos}`;
    const sightsArr = (rawMeta?.sights || '').split(';').map((s) => s.trim());
    const destT = new Set(photoTokens(cityName));

    // Pass 1 (highest priority): exact index curated photos from EXC_EXTRA
    for (let idx = 0; idx < rawExcSlice.length; idx++) {
      const extra = EXC_EXTRA?.[cityName]?.[String(idx)];
      if (!extra || isQuarantined(extra)) continue;
      const sp = toSpritePhoto(extra, true, `Actual place photo — ${extra[1]}`);
      if (!sp) continue;
      const key = spriteKey(sp);
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        result[idx] = sp;
      }
    }

    // Pass 2: explicit sight hint s0/s1/s2 with non-generic token overlap
    for (let idx = 0; idx < rawExcSlice.length; idx++) {
      if (result[idx] !== null) continue;
      const ex = rawExcSlice[idx];
      const photoHint = String(ex[8] || '');
      const sMatch = /^s(\d+)$/.exec(photoHint);
      if (!sMatch || !Array.isArray(P.s)) continue;
      const tile = P.s[Number(sMatch[1])];
      if (!tile || isQuarantined(tile)) continue;
      const sight = String(sightsArr[Number(sMatch[1])] || '');
      const et = new Set(photoTokens(ex[0]));
      const st = new Set(photoTokens(sight));
      const overlap = photoTokens(tile[1]).filter((w) => !destT.has(w) && (et.has(w) || st.has(w)));
      const validOverlap =
        overlap.length >= 2 ||
        overlap.some((w) => w.length >= 4 && !GENERIC_SINGLE_TOKEN.has(w));
      if (!validOverlap) continue;
      const sp = toSpritePhoto(tile, true, `Actual place photo — ${tile[1]}`);
      if (!sp) continue;
      const key = spriteKey(sp);
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        result[idx] = sp;
      }
    }

    // Pass 3: best-score specific token match against unused P.s tiles only (no P.hood/P.food/P.show fallback)
    const sightTiles = Array.isArray(P.s) ? P.s.filter((e) => !isQuarantined(e)) : [];
    const pairs = [];
    for (let idx = 0; idx < rawExcSlice.length; idx++) {
      if (result[idx] !== null) continue;
      const ex = rawExcSlice[idx];
      const head = String(ex[0] || '').split(/\(|—|–|\bvs\b/i)[0];
      const et = new Set(photoTokens(head));
      for (const tile of sightTiles) {
        const sp = toSpritePhoto(tile, true, `Actual place photo — ${tile[1]}`);
        if (!sp) continue;
        const key = spriteKey(sp);
        if (usedKeys.has(key)) continue;
        const at = photoTokens(tile[1]).filter((w) => !destT.has(w));
        const ov = at.filter((w) => et.has(w));
        const valid =
          ov.length >= 2 ||
          (ov.length === 1 && ov[0].length >= 5 && !GENERIC_SINGLE_TOKEN.has(ov[0]));
        if (!valid) continue;
        const score = ov.length * 100 + ov.reduce((a, w) => a + w.length, 0);
        pairs.push({ idx, sp, key, score });
      }
    }
    pairs.sort((a, b) => b.score - a.score || a.idx - b.idx);
    for (const pair of pairs) {
      if (result[pair.idx] !== null || usedKeys.has(pair.key)) continue;
      usedKeys.add(pair.key);
      result[pair.idx] = pair.sp;
    }

    return result;
  };

  const rawByCity = new Map();
  for (const line of rawLines) {
    const parts = line.split('|');
    if (parts.length < 8) continue;
    const [name, country, region, _oldF, _oldD, peakMonths, hood, sights, trap] = parts;
    const oldDaily = Number(_oldD);
    const nonhotelDailyUsd = Number.isFinite(oldDaily) && oldDaily > 0 ? Math.round((oldDaily * 0.52) / 5) * 5 : null;
    rawByCity.set(name.trim(), {
      name: name.trim(),
      country: normalizeCountryName(country),
      region: mapRegion(region, country),
      nonhotelDailyUsd,
      bestSeason: formatBestSeason(peakMonths || ''),
      hood: (hood || '').trim(),
      sights: (sights || '').trim(),
      trap: (trap || '').trim(),
    });
  }

  rmSync(EXPLORE_IMG_DIR, { recursive: true, force: true });
  mkdirSync(EXPLORE_IMG_DIR, { recursive: true });

  // Build accent/unicode-insensitive lookup map of extracted assets/cities/*.webp
  // (handles CP437 mojibake when UTF-8 zip filenames lack the UTF-8 flag)
  const srcCitiesDir = join(SRC_DIR, 'assets', 'cities');
  const cityFileByNorm = new Map();
  const srcFileList = readdirSync(srcCitiesDir);
  for (const fname of srcFileList) {
    const base = fname.replace(/\.webp$/i, '');
    cityFileByNorm.set(slugifyAscii(base), join(srcCitiesDir, fname));
  }
  const mojibakeFallback = (slug) => {
    const letters = slug.replace(/[^a-z]/g, '');
    const hit = srcFileList.find((f) => {
      const asciiOnly = f.replace(/\.webp$/i, '').replace(/[^a-zA-Z]/g, '').toLowerCase();
      // Match when all ASCII letters of the mojibake filename appear in order in slug
      let j = 0;
      for (const ch of asciiOnly) {
        const idx = letters.indexOf(ch, j);
        if (idx === -1) return false;
        j = idx + 1;
      }
      return asciiOnly.length >= Math.max(4, letters.length - 3);
    });
    return hit ? join(srcCitiesDir, hit) : '';
  };

  // Load existing manifest to preserve excursion and hotel entries
  let existingNonCities = [];
  if (existsSync(MANIFEST_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
      existingNonCities = (prev.entries || []).filter(
        (e) => e.entityType === 'excursion' || e.entityType === 'hotel'
      );
    } catch {}
  }

  const usedHashes = new Set(existingNonCities.map((e) => e.sha256).filter(Boolean));
  const unpricedSet = new Set(SUMMER.unpriced || []);
  const dates = SUMMER.dates || [];
  const fetchedAt = '2026-12-15T00:00:00Z';

  const destinations = [];
  const detailsById = {};
  const cityManifestEntries = [];
  const alignedTotals = [];
  let pricedCitiesCount = 0;

  for (const [cityName, dObj] of Object.entries(DATA)) {
    const id = slugifyAscii(cityName);
    const rawMeta = rawByCity.get(cityName);
    const country = rawMeta?.country ?? 'International';
    const region = rawMeta?.region ?? 'Europe';
    const sensoryLine = rawMeta?.sights
      ? `${rawMeta.sights.split(';').slice(0, 3).map((s) => s.trim()).join(' · ')}.`
      : dObj.trap || `Explore ${cityName}.`;
    const bestSeason = rawMeta?.bestSeason ?? 'May–Sep';

    // Copy curated WebP image locally (exact path first, then unicode-normalized fallback)
    const photoMeta = dObj.photo || {};
    const relSrc = photoMeta.file ? String(photoMeta.file).replace(/\//g, '\\') : '';
    let diskSrc = relSrc ? join(SRC_DIR, relSrc) : '';
    if (!diskSrc || !existsSync(diskSrc)) {
      const fromFile = relSrc ? cityFileByNorm.get(slugifyAscii(relSrc.split('\\').pop().replace(/\.webp$/i, ''))) : '';
      diskSrc = fromFile || cityFileByNorm.get(id) || mojibakeFallback(id);
    }
    let localPhotoPath = undefined;
    let localPhotoAlt = photoMeta.alt || `${cityName}, ${country} — photograph`;
    let localPhotoAttribution = sanitizeAttribution(photoMeta.license);
    let localPhotoWidth = Number(photoMeta.w) || 900;
    let localPhotoHeight = Number(photoMeta.h) || 600;
    let photoGapReason = undefined;

    if (diskSrc && existsSync(diskSrc)) {
      const buf = readFileSync(diskSrc);
      const sha256 = createHash('sha256').update(buf).digest('hex');
      if (!usedHashes.has(sha256)) {
        usedHashes.add(sha256);
        const destFile = `${id}.webp`;
        copyFileSync(diskSrc, join(EXPLORE_IMG_DIR, destFile));
        localPhotoPath = `/images/cache/explore110/${destFile}`;
        cityManifestEntries.push({
          entityType: 'city',
          entityId: id,
          entityName: `${cityName}, ${country}`,
          status: 'cached',
          localPath: localPhotoPath,
          sourceUrl: typeof photoMeta.source === 'string' ? photoMeta.source : null,
          source: 'Explore 110 Curated WebP (Wikimedia Commons)',
          license: localPhotoAttribution,
          attribution: localPhotoAttribution,
          fetchedAt,
          sha256,
          width: localPhotoWidth,
          height: localPhotoHeight,
          bytes: buf.length,
          alt: localPhotoAlt,
          caption: sensoryLine,
          gapReason: null,
        });
      } else {
        photoGapReason = 'Duplicate image hash detected and rejected';
      }
    } else {
      photoGapReason = 'Curated WebP missing from archive';
    }

    if (!localPhotoPath) {
      cityManifestEntries.push({
        entityType: 'city',
        entityId: id,
        entityName: `${cityName}, ${country}`,
        status: 'gap',
        localPath: null,
        sourceUrl: null,
        source: 'Named Gap',
        license: null,
        attribution: null,
        fetchedAt,
        sha256: null,
        width: null,
        height: null,
        bytes: 0,
        alt: localPhotoAlt,
        caption: sensoryLine,
        gapReason: photoGapReason ?? 'Missing photo',
      });
    }

    // Parse real SUMMER observations for this city
    const sCity = SUMMER.cities?.[cityName];
    const isUnpriced = unpricedSet.has(cityName) || !sCity || sCity.u === 1;
    if (!isUnpriced) pricedCitiesCount++;

    let bestAligned = null;
    let bestFlightOnly = null;
    let bestHotelOnly = null;

    for (let di = 0; di < dates.length; di++) {
      const slot = sCity?.d?.[di];
      if (!slot) continue;
      const isoDate = dates[di];
      const f = slot.f;
      const hArr = Array.isArray(slot.h) ? slot.h : [];

      let fpp = null;
      let fSrc = 'Not sampled';
      if (Array.isArray(f) && Number.isFinite(Number(f[0]))) {
        fpp = Number(f[0]);
        fSrc = String(f[4] || f[1] || 'Flight Cache');
        if (!bestFlightOnly || fpp < bestFlightOnly.fpp) {
          bestFlightOnly = { fpp, date: isoDate, source: fSrc };
        }
      }

      let hNight = null;
      let hSrc = 'Not sampled';
      if (hArr.length > 0) {
        const sortedH = [...hArr]
          .filter((x) => Array.isArray(x) && Number.isFinite(Number(x[1])))
          .sort((a, b) => Number(a[1]) - Number(b[1]));
        if (sortedH[0]) {
          hNight = Number(sortedH[0][1]);
          hSrc = `${sortedH[0][0]} (${sortedH[0][6] || 'Hotel Cache'})`;
          if (!bestHotelOnly || hNight < bestHotelOnly.hNight) {
            bestHotelOnly = { hNight, date: isoDate, source: hSrc };
          }
        }
      }

      if (fpp !== null && hNight !== null) {
        const tot5n = Math.round(2 * fpp + 5 * hNight);
        if (!bestAligned || tot5n < bestAligned.tot5n) {
          bestAligned = {
            tot5n,
            date: isoDate,
            fpp,
            hNight,
            fSrc,
            hSrc,
          };
        }
      }
    }

    // Build full rich Muse-parity per-city detail record (6 sampled dates, real flights/hotels, excursions, entry, traps)
    const sampleSlots = dates.map((isoDate, di) => {
      const slot = sCity?.d?.[di];
      const f = slot && Array.isArray(slot.f) && Number.isFinite(Number(slot.f[0])) ? slot.f : null;
      const hList = slot && Array.isArray(slot.h)
        ? slot.h
            .filter((x) => Array.isArray(x) && Number.isFinite(Number(x[1])))
            .sort((a, b) => Number(a[1]) - Number(b[1]))
            .slice(0, 4)
            .map((h) => {
              const hotelName = String(h[0] ?? 'Hotel');
              const hotelUrl = typeof h[7] === 'string' && h[7].startsWith('https://') ? h[7] : null;
              const coord = resolveHotelCoord(cityName, hotelName, hotelUrl);
              const photo = resolveHotelPhoto(cityName, hotelName);
              return {
                name: hotelName,
                nightlyUsd: Math.round(Number(h[1]) * 100) / 100,
                stars: Number.isFinite(Number(h[2])) ? Number(h[2]) : null,
                rating: Number.isFinite(Number(h[3])) ? Number(h[3]) : null,
                area: String(h[4] ?? ''),
                refundable: Boolean(h[5]),
                source: String(h[6] ?? 'Hotel Cache'),
                url: hotelUrl,
                lat: coord.lat,
                lng: coord.lng,
                coordSource: coord.coordSource,
                photo,
              };
            })
        : [];
      const flight = f
        ? {
            farePpUsd: Math.round(Number(f[0]) * 100) / 100,
            airline: String(f[1] ?? 'Airline'),
            stops: Number.isFinite(Number(f[2])) ? Number(f[2]) : 0,
            cabin: String(f[3] ?? 'Economy'),
            source: String(f[4] ?? 'Flight Cache'),
            url: typeof f[5] === 'string' && f[5].startsWith('https://') ? f[5] : null,
            checkedAt: String(f[6] ?? '15 Dec 2026'),
          }
        : null;
      const aligned5nUsd =
        flight && hList[0]
          ? Math.round(2 * flight.farePpUsd + 5 * hList[0].nightlyUsd)
          : null;
      const gapReason = aligned5nUsd !== null
        ? null
        : !flight && hList.length === 0
          ? 'No identity-complete flight or hotel quote captured on this date.'
          : !flight
            ? 'Hotel sampled, but no identity-complete flight quote on this date.'
            : 'Flight sampled, but no identity-complete hotel quote on this date.';
      return {
        isoDate,
        dateLabel: formatIsoDate(isoDate),
        aligned5nUsd,
        flight,
        hotels: hList,
        gapReason,
      };
    });

    const rawExcList = Array.isArray(EXC?.[cityName]) ? EXC[cityName] : [];
    const slicedExcList = rawExcList.slice(0, 10);
    const excPhotos = assignUniqueCityExcPhotos(cityName, rawMeta, slicedExcList);
    const cityExcPins = Array.isArray(MAP_PINS?.exc?.[cityName]) ? MAP_PINS.exc[cityName] : [];
    const excursions = slicedExcList.map((ex, idx) => {
      const name = String(ex[0] ?? 'Sight');
      let dflt = Number(ex[2]);
      if (
        dflt === 0 &&
        [...EXC_DEMOTE].some((k) => {
          const [c, prefix] = k.split('|');
          return c === cityName && name.startsWith(prefix);
        })
      ) {
        dflt = 1;
      }
      const pin = cityExcPins.find((p) => Array.isArray(p) && p[0] === idx);
      return {
        id: `${id}-exc-${idx}`,
        name,
        priceUsd: Number.isFinite(Number(ex[1])) ? Number(ex[1]) : 0,
        defaultIncluded: dflt === 0,
        isTrap: dflt === 2,
        priceNote: String(ex[3] ?? ''),
        duration: String(ex[4] ?? ''),
        bookingTip: String(ex[5] ?? ''),
        verdict: String(ex[6] ?? ''),
        sensory: String(ex[7] ?? ''),
        photo: excPhotos[idx] ?? null,
        lat: pin && Number.isFinite(Number(pin[1])) ? Number(pin[1]) : null,
        lng: pin && Number.isFinite(Number(pin[2])) ? Number(pin[2]) : null,
        distanceKm: pin && Number.isFinite(Number(pin[4])) ? Number(pin[4]) : null,
        coordSource: pin && pin[3] ? `Wikidata ${pin[3]}` : null,
      };
    });

    const geoEntry = DEST_GEO?.[cityName];
    const geoPt = Array.isArray(geoEntry?.[0]?.[0]) ? geoEntry[0][0] : null;
    const anchor =
      geoPt && Number.isFinite(Number(geoPt[0])) && Number.isFinite(Number(geoPt[1]))
        ? { lat: Number(geoPt[0]), lng: Number(geoPt[1]) }
        : null;

    detailsById[id] = {
      id,
      city: cityName,
      country,
      region,
      hood: rawMeta?.hood || 'Central historic quarter',
      entry: String(dObj.entry || 'Check official entry/passport requirements before departure.'),
      trap: String(dObj.trap || rawMeta?.trap || ''),
      fareBandUsd: Array.isArray(dObj.fare) && dObj.fare.length === 2 ? [Number(dObj.fare[0]), Number(dObj.fare[1])] : null,
      hotelBandUsd: Array.isArray(dObj.hotel) && dObj.hotel.length === 2 ? [Number(dObj.hotel[0]), Number(dObj.hotel[1])] : null,
      anchor,
      nonhotelDailyUsd: rawMeta?.nonhotelDailyUsd ?? null,
      hoodPhoto: resolveHoodPhoto(cityName),
      samples: sampleSlots,
      excursions,
    };

    if (bestAligned) {
      alignedTotals.push(bestAligned.tot5n);
      destinations.push({
        id,
        city: cityName,
        country,
        region,
        sensoryLine,
        bestSeason,
        alignedHeadlineUsd: bestAligned.tot5n,
        alignedDate: formatIsoDate(bestAligned.date),
        sampledFlightPp: bestAligned.fpp,
        cachedHotelNightly: bestAligned.hNight,
        flightUsd: Math.round(2 * bestAligned.fpp),
        flightDate: formatIsoDate(bestAligned.date),
        flightSource: bestAligned.fSrc,
        hotel5nUsd: Math.round(5 * bestAligned.hNight),
        hotelDate: formatIsoDate(bestAligned.date),
        hotelSource: bestAligned.hSrc,
        checkedAt: '2026-12-15',
        truthLabel: 'cached',
        nearbyCorridors: [],
        localPhotoPath,
        localPhotoAlt,
        localPhotoCaption: sensoryLine,
        localPhotoAttribution,
        localPhotoWidth,
        localPhotoHeight,
        photoGapReason,
      });
    } else {
      let gapCode = 'UNPRICED_BOTH';
      let gapReason = 'No identity-complete flight or hotel quote captured on the 6 sampled summer dates.';
      if (bestFlightOnly && bestHotelOnly) {
        gapCode = 'DATE_MISMATCH';
        gapReason = `Flight sampled ${formatIsoDate(bestFlightOnly.date)} while hotel sampled ${formatIsoDate(bestHotelOnly.date)} — unaligned components are never summed.`;
      } else if (bestFlightOnly && !bestHotelOnly) {
        gapCode = 'MISSING_HOTEL';
        gapReason = `Flight sampled ${formatIsoDate(bestFlightOnly.date)}, but no identity-complete 5n hotel quote was captured on that date.`;
      } else if (!bestFlightOnly && bestHotelOnly) {
        gapCode = 'MISSING_FLIGHT';
        gapReason = `Hotel sampled ${formatIsoDate(bestHotelOnly.date)}, but no identity-complete flight quote was captured on that date.`;
      }

      destinations.push({
        id,
        city: cityName,
        country,
        region,
        sensoryLine,
        bestSeason,
        alignedHeadlineUsd: null,
        alignedDate: null,
        sampledFlightPp: bestFlightOnly ? bestFlightOnly.fpp : null,
        cachedHotelNightly: bestHotelOnly ? bestHotelOnly.hNight : null,
        flightUsd: bestFlightOnly ? Math.round(2 * bestFlightOnly.fpp) : null,
        flightDate: bestFlightOnly ? formatIsoDate(bestFlightOnly.date) : null,
        flightSource: bestFlightOnly ? bestFlightOnly.source : 'Not sampled',
        hotel5nUsd: bestHotelOnly ? Math.round(5 * bestHotelOnly.hNight) : null,
        hotelDate: bestHotelOnly ? formatIsoDate(bestHotelOnly.date) : null,
        hotelSource: bestHotelOnly ? bestHotelOnly.source : 'Not sampled',
        checkedAt: '2026-12-15',
        truthLabel: 'gap',
        gapCode,
        gapReason,
        nearbyCorridors: [],
        localPhotoPath,
        localPhotoAlt,
        localPhotoCaption: sensoryLine,
        localPhotoAttribution,
        localPhotoWidth,
        localPhotoHeight,
        photoGapReason,
      });
    }
  }

  // Sort: 17 aligned destinations first (cheapest to priciest), then remaining 93 alphabetically
  destinations.sort((a, b) => {
    if (a.alignedHeadlineUsd !== null && b.alignedHeadlineUsd !== null) {
      return a.alignedHeadlineUsd - b.alignedHeadlineUsd;
    }
    if (a.alignedHeadlineUsd !== null) return -1;
    if (b.alignedHeadlineUsd !== null) return 1;
    return a.city.localeCompare(b.city);
  });

  alignedTotals.sort((a, b) => a - b);
  const medianAligned = alignedTotals[Math.floor(alignedTotals.length / 2)] ?? 0;

  const outData = {
    schemaVersion: 1,
    sourceArchive: 'data/100-destinations-2027.zip',
    observedWindow: '2026-12-14..2026-12-15',
    summary: {
      totalCities: destinations.length,
      pricedCities: pricedCitiesCount,
      unpricedCities: destinations.length - pricedCitiesCount,
      underlyingPriceRows: 1526,
      alignedCities: alignedTotals.length,
      cheapestAlignedUsd: alignedTotals[0] ?? null,
      medianAlignedUsd: medianAligned,
      sampledDates: dates,
    },
    destinations,
  };

  writeFileSync(OUT_JSON, JSON.stringify(outData, null, 2), 'utf8');
  writeFileSync(OUT_DETAILS_JSON, JSON.stringify(detailsById), 'utf8');

  const allEntries = [...existingNonCities, ...cityManifestEntries];
  const existingExcursions = existingNonCities.filter((e) => e.entityType === 'excursion');
  const existingHotels = existingNonCities.filter((e) => e.entityType === 'hotel');
  const totalBytes = allEntries.reduce((s, e) => s + (e.bytes || 0), 0);
  const manifest = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    policy: {
      noAiImagery: true,
      noInstagramTikTok: true,
      noWikipediaPhotoPageLinks: true,
      localCacheFirst: true,
      uniqueHashesOnly: true,
    },
    summary: {
      totalEntities: allEntries.length,
      citiesTotal: cityManifestEntries.length,
      citiesCached: cityManifestEntries.filter((e) => e.status === 'cached').length,
      citiesGaps: cityManifestEntries.filter((e) => e.status === 'gap').length,
      excursionsTotal: existingExcursions.length,
      excursionsCached: existingExcursions.filter((e) => e.status === 'cached').length,
      excursionsGaps: existingExcursions.filter((e) => e.status === 'gap').length,
      hotelsTotal: existingHotels.length,
      hotelsCached: existingHotels.filter((e) => e.status === 'cached').length,
      uniqueHashes: usedHashes.size,
      totalBytes,
    },
    entries: allEntries,
  };
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');

  let excTotal = 0, excWithPhoto = 0, excActual = 0, excIllustrative = 0;
  let excWithCoords = 0, excTraps = 0, citiesWithAnchor = 0, citiesWithHoodPhoto = 0;
  let citiesWithNonhotel = 0, hotelsTotal = 0, hotelsWithCoords = 0, hotelsWithPhoto = 0;
  for (const d of Object.values(detailsById)) {
    if (d.anchor) citiesWithAnchor++;
    if (d.hoodPhoto) citiesWithHoodPhoto++;
    if (d.nonhotelDailyUsd !== null && d.nonhotelDailyUsd !== undefined) citiesWithNonhotel++;
    for (const s of d.samples) {
      for (const h of s.hotels) {
        hotelsTotal++;
        if (h.lat !== null && h.lng !== null) hotelsWithCoords++;
        if (h.photo) hotelsWithPhoto++;
      }
    }
    for (const ex of d.excursions) {
      excTotal++;
      if (ex.photo) {
        excWithPhoto++;
        if (ex.photo.actual) excActual++;
        else excIllustrative++;
      }
      if (ex.lat !== null && ex.lng !== null) excWithCoords++;
      if (ex.isTrap) excTraps++;
    }
  }
  console.log('EXPLORE 110 SUMMARY:', JSON.stringify(outData.summary));
  console.log('EXCURSION PHOTOS:', JSON.stringify({ excTotal, excWithPhoto, excActual, excIllustrative, quarantinedRules: PHOTO_BLOCK.size }));
  console.log('DETAILS ENRICHMENT:', JSON.stringify({
    citiesWithAnchor,
    citiesWithHoodPhoto,
    citiesWithNonhotel,
    hotelsTotal,
    hotelsWithCoords,
    hotelsWithPhoto,
    excTotal,
    excWithCoords,
    excTraps,
  }));
  console.log('PHOTO MANIFEST SUMMARY:', JSON.stringify(manifest.summary));
}

main();
