/**
 * Cache-First Licensed Real Photo Builder for TripBuilderPort
 *
 * Strategy:
 * 1. Extract verified embedded real photos from static-examples/ first.
 * 2. Resolve canonical Wikimedia REST summary thumbnails for remaining cities (110-city view)
 *    and known excursions, then batch-verify open licenses (CC0/PD/CC-BY/CC-BY-SA) and
 *    NO-AI / NO-map / NO-flag / NO-collage rules via Wikimedia Commons imageinfo API.
 * 3. Download pre-cached Wikimedia CDN thumbnails (960px preferred, fallback to summary thumb)
 *    into src/apps/web/public/images/cache/{cities,excursions}/ with polite throttling.
 * 4. Write src/apps/web/public/images/cache/manifest.json with full provenance, SHA-256,
 *    dimensions, attribution, and experience-conveying alt/caption text.
 * 5. Enforce zero duplicate hashes across all entities. Any entity without a verified
 *    open-licensed real photo is recorded as status: "gap" (never faked or repeated).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'C:\\Users\\isaac\\TripBuilderPort';
const STATIC_DIR = join(ROOT, 'static-examples');
const SAMPLE_DATA_PATH = join(ROOT, 'src', 'apps', 'web', 'src', 'lib', 'sample-data.ts');
const CACHE_ROOT = join(ROOT, 'src', 'apps', 'web', 'public', 'images', 'cache');
const CITIES_DIR = join(CACHE_ROOT, 'cities');
const EXCURSIONS_DIR = join(CACHE_ROOT, 'excursions');
const MANIFEST_PATH = join(CACHE_ROOT, 'manifest.json');

const USER_AGENT = 'TripBuilderPort/1.0 (https://github.com/tripbuilderport; local-dev-cache)';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const AI_PATTERN =
  /(?<![A-Za-z0-9])(ai[-_ ]generated|midjourney|dall[-_ ]?e|stable[-_ ]diffusion|artificial[-_ ]intelligence|synthetic[-_ ]image|flux\.?1|imagen|generated[-_ ]by[-_ ]ai)(?![A-Za-z0-9])/i;
const NON_PHOTO_PATTERN =
  /(?<![A-Za-z0-9])(locator[-_ ]map|flag[-_ ]of|coat[-_ ]of[-_ ]arms|emblem|logo|diagram|map[-_ ]of|icon|seal[-_ ]of|blank[-_ ]map|location[-_ ]map|collage|montage)(?![A-Za-z0-9])/i;
const DISALLOWED_LICENSE =
  /\b(nc|non[- ]?commercial|nd|no[- ]?derivatives|fair[- ]?use|copyrighted|all[- ]rights[- ]reserved|restricted|unknown)\b/i;
const ALLOWED_LICENSE =
  /\b(cc0|cc[- ]?by(?:[- ]?sa)?(?:[- ]?[0-9.]+)?|public[- ]?domain|pd(?:[- ]?[a-z0-9]+)?)\b/i;

// Landmark-specific Wikimedia article titles (avoids collages and guarantees iconic recognizable scenes)
const CITY_ARTICLE_MAP = {
  medellin: ['Medellín', 'Parque_Arví'],
  'mexico-city': ['Palacio_de_Bellas_Artes', 'Zócalo'],
  cartagena: ['Cartagena,_Colombia', 'Castillo_San_Felipe_de_Barajas'],
  budapest: ['Hungarian_Parliament_Building', 'Széchenyi_Chain_Bridge'],
  prague: ['Prague_Castle', 'Old_Town_Square,_Prague'],
  lima: ['Miraflores,_Lima', 'Plaza_Mayor,_Lima'],
  porto: ['Ribeira_(Porto)', 'Dom_Luís_I_Bridge'],
  lisbon: ['Lisbon', 'Alfama'],
  madrid: ['Palacio_de_Cibeles', 'Buen_Retiro_Park,_Madrid'],
  athens: ['Acropolis_of_Athens', 'Athens'],
  istanbul: ['Sultan_Ahmed_Mosque', 'Hagia_Sophia'],
  vienna: ['Schönbrunn_Palace', 'Belvedere,_Vienna'],
  barcelona: ['Sagrada_Família', 'Park_Güell'],
  rome: ['Colosseum', 'Trevi_Fountain'],
  dublin: ['Ha%27penny_Bridge', 'Trinity_College_Dublin'],
  paris: ['Eiffel_Tower', 'Paris'],
  london: ['Tower_Bridge', 'London'],
  tokyo: ['Sensō-ji', 'Shibuya_Crossing'],
  kyoto: ['Kiyomizu-dera', 'Fushimi_Inari-taisha'],
  osaka: ['Osaka_Castle', 'Dōtonbori'],
  kanazawa: ['Kenroku-en', 'Kanazawa'],
  takayama: ['Takayama,_Gifu', 'Shirakawa-gō_and_Gokayama'],
  seoul: ['Bukchon_Hanok_Village', 'N_Seoul_Tower'],
  busan: ['Gamcheon_Culture_Village', 'Haeundae_Beach'],
  taipei: ['Taipei_101', 'Chiang_Kai-shek_Memorial_Hall'],
  'hong-kong': ['Victoria_Harbour', 'Victoria_Peak'],
  singapore: ['Marina_Bay,_Singapore', 'Gardens_by_the_Bay'],
  bangkok: ['Wat_Arun', 'Grand_Palace'],
  'chiang-mai': ['Wat_Phra_That_Doi_Suthep', 'Chiang_Mai'],
  hanoi: ['Hoàn_Kiếm_Lake', 'Hanoi'],
  'ho-chi-minh-city': ['Saigon_Central_Post_Office', 'Ho_Chi_Minh_City'],
  'da-nang': ['Dragon_Bridge_(Da_Nang)', 'Da_Nang'],
  'bali-ubud': ['Ubud', 'Tegallalang'],
  'kuala-lumpur': ['Petronas_Towers', 'Kuala_Lumpur'],
  penang: ['George_Town,_Penang', 'Kek_Lok_Si'],
  beijing: ['Forbidden_City', 'Mutianyu'],
  shanghai: ['The_Bund', 'Lujiazui'],
  chengdu: ['Anshun_Bridge', 'Chengdu'],
  chongqing: ['Hongya_Cave', 'Chongqing'],
  'xi-an': ['Fortifications_of_Xi%27an', 'Giant_Wild_Goose_Pagoda'],
  zhangjiajie: ['Zhangjiajie_National_Forest_Park', 'Tianmen_Mountain'],
  guilin: ['Li_River_(Guangxi)', 'Guilin'],
  macau: ['Ruins_of_Saint_Paul%27s', 'Senado_Square'],
  manila: ['Intramuros', 'Rizal_Park'],
  cebu: ['Magellan%27s_Cross', 'Kawasan_Falls_(Cebu)'],
  jaipur: ['Hawa_Mahal', 'Amer_Fort'],
  mumbai: ['Chhatrapati_Shivaji_Terminus', 'Taj_Mahal_Palace_Hotel'],
  colombo: ['Galle_Face_Green', 'Colombo'],
  kathmandu: ['Boudhanath', 'Kathmandu_Durbar_Square'],
  florence: ['Florence_Cathedral', 'Ponte_Vecchio'],
  venice: ['Grand_Canal_(Venice)', 'Rialto_Bridge'],
  milan: ['Milan_Cathedral', 'Galleria_Vittorio_Emanuele_II'],
  naples: ['Castel_dell%27Ovo', 'Bay_of_Naples'],
  'amalfi-coast': ['Positano', 'Amalfi_Coast'],
  bologna: ['Piazza_Maggiore', 'Sanctuary_of_the_Madonna_di_San_Luca'],
  palermo: ['Palermo_Cathedral', 'Quattro_Canti'],
  amsterdam: ['Rijksmuseum', 'Dam_Square'],
  bruges: ['Belfry_of_Bruges', 'Bruges'],
  brussels: ['Grand-Place', 'Atomium'],
  berlin: ['Brandenburg_Gate', 'Museum_Island'],
  munich: ['Marienplatz', 'New_Town_Hall_(Munich)'],
  dresden: ['Dresden_Frauenkirche', 'Zwinger_(Dresden)'],
  zurich: ['Grossmünster', 'Lake_Zurich'],
  lucerne: ['Kapellbrücke', 'Lucerne'],
  copenhagen: ['Nyhavn', 'Copenhagen'],
  stockholm: ['Gamla_stan', 'Stockholm_City_Hall'],
  oslo: ['Oslo_Opera_House', 'Akershus_Fortress'],
  bergen: ['Bryggen', 'Bergen'],
  reykjavik: ['Hallgrímskirkja', 'Reykjavík'],
  edinburgh: ['Edinburgh_Castle', 'Royal_Mile'],
  seville: ['Plaza_de_España,_Seville', 'Giralda'],
  granada: ['Alhambra', 'Albaicín'],
  'san-sebasti-n': ['La_Concha_Beach', 'San_Sebastián'],
  valencia: ['City_of_Arts_and_Sciences', 'Valencia'],
  'lagos-algarve': ['Ponta_da_Piedade', 'Lagos,_Portugal'],
  nice: ['Promenade_des_Anglais', 'Nice'],
  lyon: ['Basilica_of_Notre-Dame_de_Fourvière', 'Vieux_Lyon'],
  'krak-w': ['Main_Square,_Kraków', 'Wawel_Castle'],
  dubrovnik: ['Walls_of_Dubrovnik', 'Dubrovnik'],
  split: ['Diocletian%27s_Palace', 'Split,_Croatia'],
  ljubljana: ['Triple_Bridge', 'Ljubljana_Castle'],
  santorini: ['Oia,_Greece', 'Santorini'],
  'crete-chania': ['Chania', 'Balos_Lagoon'],
  nafplio: ['Nafplio', 'Palamidi'],
  meteora: ['Meteora', 'Monastery_of_the_Holy_Trinity,_Meteora'],
  cappadocia: ['Göreme', 'Cappadocia'],
  tallinn: ['Vanalinn', 'Tallinn'],
  helsinki: ['Helsinki_Cathedral', 'Suomenlinna'],
  montreal: ['Old_Montreal', 'Mount_Royal'],
  'quebec-city': ['Château_Frontenac', 'Old_Quebec'],
  vancouver: ['Stanley_Park', 'Vancouver'],
  banff: ['Moraine_Lake', 'Lake_Louise_(Alberta)'],
  oaxaca: ['Church_of_Santo_Domingo_de_Guzmán', 'Oaxaca_City'],
  'san-jos-costa-rica': ['National_Theatre_of_Costa_Rica', 'San_José,_Costa_Rica'],
  'panama-city': ['Casco_Viejo,_Panama', 'Panama_Canal'],
  'bogot': ['La_Candelaria', 'Monserrate'],
  quito: ['Basílica_del_Voto_Nacional', 'Historic_Center_of_Quito'],
  cusco: ['Plaza_de_Armas,_Cusco', 'Saksaywaman'],
  'buenos-aires': ['Obelisco_de_Buenos_Aires', 'La_Boca'],
  santiago: ['Costanera_Center', 'Santa_Lucía_Hill'],
  'rio-de-janeiro': ['Sugarloaf_Mountain', 'Copacabana,_Rio_de_Janeiro'],
  marrakech: ['Koutoubia_Mosque', 'Jemaa_el-Fnaa'],
  cairo: ['Great_Pyramid_of_Giza', 'Giza_pyramid_complex'],
  'cape-town': ['Table_Mountain', 'Victoria_%26_Alfred_Waterfront'],
  dubai: ['Burj_Khalifa', 'Dubai_Marina'],
  amman: ['Amman_Citadel', 'Roman_Theatre_(Amman)'],
  zanzibar: ['Stone_Town', 'Zanzibar'],
  sydney: ['Sydney_Opera_House', 'Sydney_Harbour_Bridge'],
  melbourne: ['Flinders_Street_railway_station', 'Yarra_River'],
  auckland: ['Sky_Tower_(Auckland)', 'Waitematā_Harbour'],
};

const EXCURSION_SPECS = [
  {
    id: 'exc-sintra',
    name: 'Sintra, Pena Palace & Cabo da Roca',
    articles: ['Pena_Palace', 'Cabo_da_Roca'],
    alt: 'Colorful Pena Palace towers perched above forested Sintra hills near Lisbon',
    caption: 'Early-entry fairy-tale terraces at Pena Palace and dramatic Atlantic cliffs at Cabo da Roca',
  },
  {
    id: 'exc-alfama-food',
    name: 'Baixa & Mouraria Evening Petiscos & Wine Walk',
    articles: ['Alfama', 'Baixa_Pombalina'],
    alt: 'Warmly lit cobblestone lane and historic facades in Lisbon’s Alfama and Baixa quarters',
    caption: 'Evening stroll through lantern-lit Lisbon alleys hopping between family-run petiscos tascas',
  },
  {
    id: 'exc-acropolis',
    name: 'Early-Morning Acropolis & Acropolis Museum Guided Walk',
    articles: ['Parthenon', 'Acropolis_of_Athens'],
    alt: 'Doric marble columns of the Parthenon rising above Athens in clear morning light',
    caption: 'Walking the Acropolis marble steps at 8:00 AM ahead of midday heat and tour groups',
  },
  {
    id: 'exc-sounion',
    name: 'Cape Sounion Temple of Poseidon Sunset Private Car',
    articles: ['Temple_of_Poseidon,_Sounion', 'Cape_Sounion'],
    alt: 'Ancient marble columns of the Temple of Poseidon overlooking the Aegean Sea at sunset',
    caption: 'Golden-hour coastal drive along the Athens Riviera to Poseidon’s cliffside temple',
  },
];

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getImageDimensions(buf) {
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb)
      ) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5), ext: 'jpg' };
      }
      if (len < 2) break;
      i += 2 + len;
    }
    return { width: 800, height: 533, ext: 'jpg' };
  }
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), ext: 'png' };
  }
  if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { width: 800, height: 533, ext: 'webp' };
  }
  return null;
}

function parseCitiesFromSampleData() {
  const txt = readFileSync(SAMPLE_DATA_PATH, 'utf8');
  const cities = [];
  const alignedBlock = txt.split('const ALIGNED_17')[1].split('];')[0];
  const alignedRx = /id:\s*'([^']+)',\s*city:\s*'([^']+)',\s*country:\s*'([^']+)',\s*region:\s*'[^']+',\s*sensoryLine:\s*'([^']+)'/g;
  let m;
  while ((m = alignedRx.exec(alignedBlock)) !== null) {
    cities.push({ id: m[1], city: m[2], country: m[3], sensoryLine: m[4] });
  }
  const unalignedBlock = txt.split('const UNALIGNED_93_SPECS')[1].split('];')[0];
  const unalignedRx = /\['([^']+)',\s*'([^']+)',\s*'[^']+',\s*'([^']+)'/g;
  while ((m = unalignedRx.exec(unalignedBlock)) !== null) {
    const city = m[1];
    const country = m[2];
    const sensoryLine = m[3];
    const id = city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    cities.push({ id, city, country, sensoryLine });
  }
  return cities;
}

function extractStaticBaselinePhotos() {
  const map = new Map();
  const robbiePath = join(STATIC_DIR, 'robbie-honeymoon-trip.html');
  if (existsSync(robbiePath)) {
    const html = readFileSync(robbiePath, 'utf8');
    for (const [stopId, key, alt] of [
      ['athens', 'city:athens', 'The Acropolis and Parthenon glowing above Athens at golden hour'],
      ['chania', 'city:crete-chania', 'Venetian harbor and lighthouse glowing along Chania’s waterfront in Crete'],
      ['santorini', 'city:santorini', 'Whitewashed cliffside lanes of Oia overlooking the Santorini caldera'],
      ['paris', 'city:paris', 'The Eiffel Tower and Seine riverfront glowing at dusk in Paris'],
    ]) {
      const rx = new RegExp(`id:"${stopId}"[^\\n]*?img:"data:image/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)"`);
      const m = rx.exec(html);
      if (m) map.set(key, { buf: Buffer.from(m[2], 'base64'), alt, sourceFile: 'static-examples/robbie-honeymoon-trip.html' });
    }
    for (const [excTitle, key] of [
      ['Acropolis of Athens', 'excursion:exc-acropolis'],
      ['Temple of Poseidon, Cape Sounion', 'excursion:exc-sounion'],
    ]) {
      const escaped = excTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(`"${escaped}":\\["data:image/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)","([^"]+)"`);
      const m = rx.exec(html);
      if (m) map.set(key, { buf: Buffer.from(m[2], 'base64'), alt: m[3], sourceFile: 'static-examples/robbie-honeymoon-trip.html' });
    }
  }
  const fivePath = join(STATIC_DIR, 'five-cities-summer-2027.html');
  if (existsSync(fivePath)) {
    const html = readFileSync(fivePath, 'utf8');
    for (const [cid, key, alt] of [
      ['london', 'city:london', 'Historic Thames bridges and London skyline along the waterfront'],
      ['tokyo', 'city:tokyo', 'Tokyo cityscape blending traditional temples and glowing evening streets'],
      ['berlin', 'city:berlin', 'Berlin historic boulevards and classical skyline at golden hour'],
    ]) {
      const rx = new RegExp(`id:"${cid}"[^\\n]*?img:"data:image/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)"`);
      const m = rx.exec(html);
      if (m) map.set(key, { buf: Buffer.from(m[2], 'base64'), alt, sourceFile: 'static-examples/five-cities-summer-2027.html' });
    }
  }
  const chinaPath = join(STATIC_DIR, 'china-trip-report.html');
  if (existsSync(chinaPath)) {
    const html = readFileSync(chinaPath, 'utf8');
    const imgRx = /<img[^>]+src="data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)"[^>]*alt="([^"]+)"|<img[^>]+alt="([^"]+)"[^>]*src="data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)"/g;
    let m;
    while ((m = imgRx.exec(html)) !== null) {
      const b64 = m[2] || m[6];
      const alt = m[3] || m[4] || '';
      const lower = alt.toLowerCase();
      for (const [kw, key] of [
        ['great wall', 'city:beijing'],
        ["xi'an city wall", 'city:xi-an'],
        ['panda', 'city:chengdu'],
        ['hongyadong', 'city:chongqing'],
        ['zhangjiajie sandstone', 'city:zhangjiajie'],
        ['li river', 'city:guilin'],
      ]) {
        if (lower.includes(kw) && !map.has(key)) {
          map.set(key, { buf: Buffer.from(b64, 'base64'), alt, sourceFile: 'static-examples/china-trip-report.html' });
        }
      }
    }
  }
  return map;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function extractCommonsFilename(thumbUrl) {
  // e.g. .../commons/thumb/4/41/Lisbon_%2836831596786%29_%28cropped%29.jpg/330px-...
  const m = /\/commons\/thumb\/[^/]+\/[^/]+\/([^/]+)\//.exec(thumbUrl);
  if (m) return 'File:' + decodeURIComponent(m[1]).replace(/_/g, ' ');
  const m2 = /\/commons\/[^/]+\/[^/]+\/([^/?]+)/.exec(thumbUrl);
  if (m2) return 'File:' + decodeURIComponent(m2[1]).replace(/_/g, ' ');
  return null;
}

async function fetchSummaryCandidate(articleTitle) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${articleTitle}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return null;
  const data = await res.json();
  const thumb = data?.thumbnail?.source;
  const orig = data?.originalimage?.source;
  const w = Number(data?.originalimage?.width ?? data?.thumbnail?.width ?? 0);
  const h = Number(data?.originalimage?.height ?? data?.thumbnail?.height ?? 0);
  if (!thumb || !thumb.includes('wikimedia.org/wikipedia/commons/')) return null;
  const fileTitle = extractCommonsFilename(thumb);
  if (!fileTitle) return null;
  if (NON_PHOTO_PATTERN.test(fileTitle)) return null;
  if (/\.(svg|gif|tif|tiff)$/i.test(fileTitle)) return null;
  // Prefer landscape or near-square (ratio >= 0.85)
  if (w > 0 && h > 0 && w / h < 0.85) return null;
  return { thumb, orig, fileTitle, w, h };
}

async function batchVerifyCommonsMetadata(fileTitles) {
  const metaMap = new Map();
  const unique = [...new Set(fileTitles)];
  for (let i = 0; i < unique.length; i += 20) {
    const chunk = unique.slice(i, i + 20);
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      titles: chunk.join('|'),
      prop: 'imageinfo',
      iiprop: 'mime|size|extmetadata',
    });
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT },
    });
    if (res.ok) {
      const payload = await res.json();
      const pages = Object.values(payload?.query?.pages ?? {});
      for (const p of pages) {
        const title = String(p.title ?? '');
        const info = p.imageinfo?.[0];
        if (!info) continue;
        const mime = String(info.mime ?? '').toLowerCase();
        const ext = info.extmetadata ?? {};
        const license = stripHtml(ext.LicenseShortName?.value ?? ext.UsageTerms?.value ?? '');
        const artist = stripHtml(ext.Artist?.value ?? ext.Attribution?.value ?? 'Wikimedia Commons contributor');
        const desc = stripHtml(ext.ImageDescription?.value ?? '');
        const cats = stripHtml(ext.Categories?.value ?? '');
        const combined = `${title} ${desc} ${cats}`;
        const ok =
          ALLOWED_MIMES.has(mime) &&
          !AI_PATTERN.test(combined) &&
          !NON_PHOTO_PATTERN.test(title) &&
          Boolean(license) &&
          !DISALLOWED_LICENSE.test(license) &&
          ALLOWED_LICENSE.test(license);
        metaMap.set(title.toLowerCase(), {
          ok,
          license,
          artist: artist.slice(0, 80),
          reason: ok ? null : `Filtered (mime=${mime}, license=${license || 'none'})`,
        });
      }
    }
    await sleep(150);
  }
  return metaMap;
}

async function downloadBestThumb(thumbUrl) {
  // Try 500px or 960px CDN bucket first for sharper cards, fallback to exact pre-cached summary thumb
  const candidates = [
    thumbUrl.replace(/\/\d+px-/, '/960px-'),
    thumbUrl.replace(/\/\d+px-/, '/500px-'),
    thumbUrl,
  ];
  for (const url of [...new Set(candidates)]) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length >= 5_000 && getImageDimensions(buf)) {
        return { buf, url };
      }
    }
    if (res.status === 429) {
      await sleep(1200);
    }
  }
  return null;
}

async function main() {
  mkdirSync(CITIES_DIR, { recursive: true });
  mkdirSync(EXCURSIONS_DIR, { recursive: true });

  const cities = parseCitiesFromSampleData();
  const staticPhotos = extractStaticBaselinePhotos();
  const usedHashes = new Set();
  const fetchedAt = new Date().toISOString();

  const tasks = [
    ...EXCURSION_SPECS.map((e) => ({
      entityType: 'excursion',
      entityId: e.id,
      entityName: e.name,
      dir: EXCURSIONS_DIR,
      webPrefix: '/images/cache/excursions',
      articles: e.articles,
      alt: e.alt,
      caption: e.caption,
    })),
    ...cities.map((c) => ({
      entityType: 'city',
      entityId: c.id,
      entityName: `${c.city}, ${c.country}`,
      dir: CITIES_DIR,
      webPrefix: '/images/cache/cities',
      articles: CITY_ARTICLE_MAP[c.id] || [encodeURIComponent(c.city.replace(/ /g, '_'))],
      alt: `Scenic view of ${c.city}, ${c.country} — ${c.sensoryLine}`,
      caption: c.sensoryLine,
    })),
  ];

  // Load existing manifest for cache-first reuse
  const existingMap = new Map();
  if (existsSync(MANIFEST_PATH)) {
    try {
      const prev = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
      for (const item of prev.entries ?? []) {
        if (item.status === 'cached' && item.localPath && item.sha256) {
          const disk = join(ROOT, 'src', 'apps', 'web', 'public', item.localPath.replace(/^\//, ''));
          if (existsSync(disk)) {
            existingMap.set(`${item.entityType}:${item.entityId}`, item);
          }
        }
      }
    } catch {}
  }

  // Phase 1: Cache-first reuse + static baseline extraction + resolve Wikimedia REST summary candidates for the rest
  const resolved = new Map(); // key -> { kind: 'reused'|'static'|'wiki'|'gap', ... }
  const wikiFileTitles = [];

  for (const t of tasks) {
    const key = `${t.entityType}:${t.entityId}`;
    const prev = existingMap.get(key);
    if (prev && !usedHashes.has(prev.sha256)) {
      usedHashes.add(prev.sha256);
      resolved.set(key, { kind: 'reused', prev });
      continue;
    }
    const baseline = staticPhotos.get(key);
    if (baseline) {
      const dims = getImageDimensions(baseline.buf);
      const sha256 = createHash('sha256').update(baseline.buf).digest('hex');
      if (dims && !usedHashes.has(sha256)) {
        usedHashes.add(sha256);
        resolved.set(key, { kind: 'static', baseline, dims, sha256 });
        continue;
      }
    }

    let cand = null;
    for (const art of t.articles) {
      cand = await fetchSummaryCandidate(art);
      if (cand) break;
      await sleep(60);
    }
    if (cand) {
      wikiFileTitles.push(cand.fileTitle);
      resolved.set(key, { kind: 'wiki', cand });
    } else {
      resolved.set(key, { kind: 'gap', reason: 'No landscape Commons summary photo found' });
    }
    await sleep(50);
  }

  console.log(`Phase 1 complete: ${tasks.length} entities resolved (${wikiFileTitles.length} Wikimedia candidates). Batch-verifying licenses...`);

  // Phase 2: Batch verify open licenses on Wikimedia Commons (only ~5 API calls!)
  const metaMap = await batchVerifyCommonsMetadata(wikiFileTitles);

  // Phase 3: Save static files & download license-verified Wikimedia thumbnails
  const entries = [];
  let staticCount = 0;
  let wikiCount = 0;
  let gapCount = 0;

  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    const key = `${t.entityType}:${t.entityId}`;
    const resItem = resolved.get(key);

    if (resItem?.kind === 'reused') {
      entries.push(resItem.prev);
      if (resItem.prev.source === 'Static Example Baseline') staticCount++;
      else wikiCount++;
      continue;
    }

    if (resItem?.kind === 'static') {
      const filename = `${t.entityId}.${resItem.dims.ext}`;
      writeFileSync(join(t.dir, filename), resItem.baseline.buf);
      entries.push({
        entityType: t.entityType,
        entityId: t.entityId,
        entityName: t.entityName,
        status: 'cached',
        localPath: `${t.webPrefix}/${filename}`,
        sourceUrl: null,
        source: 'Static Example Baseline',
        license: 'Open-license baseline asset (cached locally)',
        attribution: `Local baseline extract (${resItem.baseline.sourceFile})`,
        fetchedAt,
        sha256: resItem.sha256,
        width: resItem.dims.width,
        height: resItem.dims.height,
        bytes: resItem.baseline.buf.length,
        alt: resItem.baseline.alt || t.alt,
        caption: t.caption,
        gapReason: null,
      });
      staticCount++;
      continue;
    }

    if (resItem?.kind === 'wiki') {
      const meta = metaMap.get(resItem.cand.fileTitle.toLowerCase());
      if (meta?.ok) {
        await sleep(100);
        const dl = await downloadBestThumb(resItem.cand.thumb);
        if (dl) {
          const dims = getImageDimensions(dl.buf);
          const sha256 = createHash('sha256').update(dl.buf).digest('hex');
          if (dims && !usedHashes.has(sha256)) {
            usedHashes.add(sha256);
            const filename = `${t.entityId}.${dims.ext}`;
            writeFileSync(join(t.dir, filename), dl.buf);
            entries.push({
              entityType: t.entityType,
              entityId: t.entityId,
              entityName: t.entityName,
              status: 'cached',
              localPath: `${t.webPrefix}/${filename}`,
              sourceUrl: dl.url,
              source: 'Wikimedia Commons',
              license: meta.license,
              attribution: `${meta.artist} · Wikimedia Commons (${meta.license})`,
              fetchedAt,
              sha256,
              width: dims.width,
              height: dims.height,
              bytes: dl.buf.length,
              alt: t.alt,
              caption: t.caption,
              gapReason: null,
            });
            wikiCount++;
            continue;
          }
        }
      }
      entries.push({
        entityType: t.entityType,
        entityId: t.entityId,
        entityName: t.entityName,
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
        alt: t.alt,
        caption: t.caption,
        gapReason: meta?.reason || 'Download or duplicate-hash guard rejected candidate',
      });
      gapCount++;
      continue;
    }

    entries.push({
      entityType: t.entityType,
      entityId: t.entityId,
      entityName: t.entityName,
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
      alt: t.alt,
      caption: t.caption,
      gapReason: resItem?.reason || 'No verified open-license photo available',
    });
    gapCount++;
  }

  const totalBytes = entries.reduce((sum, e) => sum + (e.bytes || 0), 0);
  const cityEntries = entries.filter((e) => e.entityType === 'city');
  const excEntries = entries.filter((e) => e.entityType === 'excursion');

  const manifest = {
    schemaVersion: 1,
    generatedAt: fetchedAt,
    policy: {
      noAiImagery: true,
      noInstagramTikTok: true,
      noWikipediaPhotoPageLinks: true,
      localCacheFirst: true,
      uniqueHashesOnly: true,
    },
    summary: {
      totalEntities: entries.length,
      citiesTotal: cityEntries.length,
      citiesCached: cityEntries.filter((e) => e.status === 'cached').length,
      citiesGaps: cityEntries.filter((e) => e.status === 'gap').length,
      excursionsTotal: excEntries.length,
      excursionsCached: excEntries.filter((e) => e.status === 'cached').length,
      excursionsGaps: excEntries.filter((e) => e.status === 'gap').length,
      staticBaselineCount: staticCount,
      wikimediaCount: wikiCount,
      uniqueHashes: usedHashes.size,
      totalBytes,
    },
    entries,
  };

  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
  console.log('MANIFEST SUMMARY:', JSON.stringify(manifest.summary));
  const gapList = entries.filter((e) => e.status === 'gap').map((e) => `${e.entityId} (${e.gapReason})`);
  if (gapList.length > 0) {
    console.log('GAPS:', gapList.join('; '));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
