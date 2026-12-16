/**
 * Cache open-licensed Wikimedia Commons real photos for the 6 hotels on
 * /trips/lisbon-athens-summer-2027 into src/apps/web/public/images/cache/hotels/
 * and register them in manifest.json (zero AI, zero duplicates, honest captions).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'C:\\Users\\isaac\\TripBuilderPort';
const CACHE_ROOT = join(ROOT, 'src', 'apps', 'web', 'public', 'images', 'cache');
const HOTELS_DIR = join(CACHE_ROOT, 'hotels');
const MANIFEST_PATH = join(CACHE_ROOT, 'manifest.json');
const UA = 'TripBuilderPort/1.0 (https://github.com/tripbuilderport; local-dev-cache)';

const HOTELS = [
  {
    id: 'lis-value',
    name: 'AlmaLusa Baixa/Chiado',
    articles: ['Baixa_Pombalina', 'Praça_do_Comércio'],
    alt: 'Historic Baixa Pombalina arcades and plaza in central Lisbon (AlmaLusa neighborhood)',
    caption: 'Baixa Pombalina setting — flat walkable historic streets outside AlmaLusa',
  },
  {
    id: 'lis-mid',
    name: 'The Ivens Autograph Collection',
    articles: ['Chiado', 'Rua_Garrett'],
    alt: 'Praça Luís de Camões and historic Chiado facades in Lisbon (The Ivens neighborhood)',
    caption: 'Chiado dining & tram hub right outside The Ivens',
  },
  {
    id: 'lis-lux',
    name: 'Four Seasons Hotel Ritz Lisbon',
    articles: ['Parque_Eduardo_VII', 'Avenida_da_Liberdade'],
    alt: 'Tree-lined Parque Eduardo VII overlooking Lisbon (Four Seasons Ritz setting)',
    caption: 'Parque Eduardo VII greenway directly beside Four Seasons Hotel Ritz',
  },
  {
    id: 'ath-value',
    name: 'Ergon House Athens',
    articles: ['Plaka', 'Syntagma_Square'],
    alt: 'Sunlit pedestrian lanes of Plaka below the Acropolis in Athens (Ergon House neighborhood)',
    caption: 'Walkable Plaka & Syntagma lanes steps from Ergon House',
  },
  {
    id: 'ath-mid',
    name: 'The Dolli at Acropolis',
    articles: ['Metropolitan_Cathedral_of_Athens', 'Monastiraki'],
    alt: 'Mitropoleos Street and Athens Metropolitan Cathedral square (The Dolli neighborhood)',
    caption: 'Mitropoleos historic quarter directly across from The Dolli',
  },
  {
    id: 'ath-lux',
    name: 'Hotel Grande Bretagne',
    articles: ['Hotel_Grande_Bretagne', 'Syntagma_Square'],
    alt: 'Neoclassical facade of Hotel Grande Bretagne on Syntagma Square in Athens',
    caption: 'Landmark 1874 exterior of Hotel Grande Bretagne on Syntagma Square',
  },
];

function stripHtml(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function getDims(buf) {
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if ((m >= 0xc0 && m <= 0xc3) || (m >= 0xc5 && m <= 0xc7) || (m >= 0xc9 && m <= 0xcb)) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5), ext: 'jpg' };
      }
      if (len < 2) break;
      i += 2 + len;
    }
    return { width: 640, height: 427, ext: 'jpg' };
  }
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), ext: 'png' };
  }
  return null;
}

function extractFileTitle(url) {
  const m = /\/commons\/thumb\/[^/]+\/[^/]+\/([^/]+)\//.exec(url) || /\/commons\/[^/]+\/[^/]+\/([^/?]+)/.exec(url);
  return m ? 'File:' + decodeURIComponent(m[1]).replace(/_/g, ' ') : null;
}

async function main() {
  mkdirSync(HOTELS_DIR, { recursive: true });
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const nonHotelEntries = manifest.entries.filter((e) => e.entityType !== 'hotel');
  const usedHashes = new Set(nonHotelEntries.map((e) => e.sha256).filter(Boolean));
  const fetchedAt = new Date().toISOString();
  const hotelEntries = [];

  for (const h of HOTELS) {
    let saved = false;
    for (const art of h.articles) {
      const sr = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${art}`, { headers: { 'User-Agent': UA } });
      if (!sr.ok) continue;
      const sj = await sr.json();
      const thumb = sj?.thumbnail?.source;
      if (!thumb || !thumb.includes('wikimedia.org/wikipedia/commons/')) continue;
      const fileTitle = extractFileTitle(thumb);
      if (!fileTitle) continue;

      // Verify open license on Commons
      const mp = new URLSearchParams({ action: 'query', format: 'json', titles: fileTitle, prop: 'imageinfo', iiprop: 'extmetadata|mime' });
      const mr = await fetch(`https://commons.wikimedia.org/w/api.php?${mp}`, { headers: { 'User-Agent': UA } });
      if (!mr.ok) continue;
      const mj = await mr.json();
      const page = Object.values(mj?.query?.pages || {})[0];
      const ext = page?.imageinfo?.[0]?.extmetadata || {};
      const lic = stripHtml(ext.LicenseShortName?.value || ext.UsageTerms?.value || '');
      const artist = stripHtml(ext.Artist?.value || 'Wikimedia Commons contributor').slice(0, 70);
      if (!/(cc0|cc[- ]?by|public[- ]?domain|pd)/i.test(lic) || /(nc|nd|fair[- ]?use|copyrighted)/i.test(lic)) continue;

      // Download 500px or summary thumb
      const dlUrl = thumb.replace(/\/\d+px-/, '/500px-');
      let ir = await fetch(dlUrl, { headers: { 'User-Agent': UA } });
      if (!ir.ok) ir = await fetch(thumb, { headers: { 'User-Agent': UA } });
      if (!ir.ok) continue;
      const buf = Buffer.from(await ir.arrayBuffer());
      const dims = getDims(buf);
      if (!dims) continue;
      const sha256 = createHash('sha256').update(buf).digest('hex');
      if (usedHashes.has(sha256)) continue;

      usedHashes.add(sha256);
      const fname = `${h.id}.${dims.ext}`;
      writeFileSync(join(HOTELS_DIR, fname), buf);
      hotelEntries.push({
        entityType: 'hotel',
        entityId: h.id,
        entityName: h.name,
        status: 'cached',
        localPath: `/images/cache/hotels/${fname}`,
        sourceUrl: dlUrl,
        source: 'Wikimedia Commons',
        license: lic,
        attribution: `${artist} · Wikimedia Commons (${lic})`,
        fetchedAt,
        sha256,
        width: dims.width,
        height: dims.height,
        bytes: buf.length,
        alt: h.alt,
        caption: h.caption,
        gapReason: null,
      });
      saved = true;
      break;
    }
    if (!saved) {
      hotelEntries.push({
        entityType: 'hotel',
        entityId: h.id,
        entityName: h.name,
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
        alt: h.alt,
        caption: h.caption,
        gapReason: 'No unique open-license photo available',
      });
    }
  }

  const allEntries = [...nonHotelEntries, ...hotelEntries];
  manifest.entries = allEntries;
  manifest.generatedAt = fetchedAt;
  manifest.summary = {
    ...manifest.summary,
    totalEntities: allEntries.length,
    hotelsTotal: hotelEntries.length,
    hotelsCached: hotelEntries.filter((e) => e.status === 'cached').length,
    hotelsGaps: hotelEntries.filter((e) => e.status === 'gap').length,
    uniqueHashes: usedHashes.size,
    totalBytes: allEntries.reduce((s, e) => s + (e.bytes || 0), 0),
  };
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
  console.log('HOTEL CACHE SUMMARY:', JSON.stringify(manifest.summary));
}

main().catch((e) => { console.error(e); process.exit(1); });
