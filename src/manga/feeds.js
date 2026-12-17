/** Fetches the public update feeds of the manga sites and normalises them to
 * `{ source, series, title, url, id, publishedAt }` episode records.
 *
 * - Shonen Jump+ and Sunday Webry (same "GigaViewer" platform) publish one
 *   site-wide Atom feed of the latest episodes; the series name is in <content>.
 * - Magapoke publishes one RSS feed per title (by numeric title id). */

const UA = 'Mozilla/5.0 (compatible; linebot-manga-watch)';
const TIMEOUT_MS = 20_000;

export const SITES = {
  jump: { label: 'ジャンプ+', atom: 'https://shonenjumpplus.com/atom' },
  webry: { label: 'うぇぶり', atom: 'https://www.sunday-webry.com/atom' },
  magapoke: { label: 'マガポケ' },
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ENTITIES[n])
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

/** Atom feed of Jump+ / Sunday Webry. */
export async function fetchGigaFeed(source) {
  const xml = await fetchText(SITES[source].atom);
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1];
    const url = e.match(/<link href="([^"]+)"\s*\/>/)?.[1];
    const id = tag(e, 'id');
    if (!url || !id) continue;
    out.push({
      source,
      series: tag(e, 'content'),
      title: tag(e, 'title'),
      url,
      id,
      publishedAt: tag(e, 'updated'),
    });
  }
  return out;
}

/** RSS feed of a single Magapoke title. Returns `{ series, episodes }`. */
export async function fetchMagapokeFeed(titleId) {
  const n = String(Number(titleId));
  const xml = await fetchText(`https://mgpk-cdn.magazinepocket.com/static/rss/${n}/feed.xml`);
  // Channel title looks like "マガポケ（進撃の巨人）".
  const channelTitle = tag(xml.split('<item>')[0], 'title');
  const series = channelTitle.replace(/^マガポケ（/, '').replace(/）$/, '');
  const episodes = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const e = m[1];
    const url = tag(e, 'link');
    const guid = tag(e, 'guid');
    if (!url || !guid) continue;
    episodes.push({
      source: 'magapoke',
      series,
      title: tag(e, 'title'),
      url,
      id: `magapoke:${n}:${guid}`,
      publishedAt: tag(e, 'pubDate'),
    });
  }
  return { series, episodes };
}

/** Lower-cases, folds full/half width (NFKC) and drops whitespace so
 * "ＯＮＥ PIECE" matches "one piece". */
export function normalize(s) {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

/** Extracts a Magapoke title id from "00101", "101" or a title page URL. */
export function parseMagapokeTitleId(input) {
  const m = input.match(/pocket\.shonenmagazine\.com\/title\/(\d+)/) ?? input.match(/^\s*(\d{1,6})\s*$/);
  return m ? String(Number(m[1])) : null;
}
