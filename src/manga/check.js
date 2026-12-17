import cron from 'node-cron';
import { makeLINEClient } from '../line/client.js';
import { SITES, fetchGigaFeed, fetchMagapokeFeed, normalize } from './feeds.js';
import { isSeen, listAllWatches, markSeen } from './store.js';

/** Fetches every feed once (Jump+/Webry site-wide, Magapoke per watched title).
 * A feed that fails to load is skipped (and logged) so one site being down
 * doesn't block the others; its episodes are picked up on the next run. */
async function loadFeeds(watches) {
  const giga = [];
  if (watches.some((w) => w.kind === 'keyword')) {
    for (const source of ['jump', 'webry']) {
      try {
        giga.push(...(await fetchGigaFeed(source)));
      } catch (err) {
        console.error(`[manga] ${source} feed failed:`, err.message);
      }
    }
  }
  const magapoke = new Map();
  for (const id of new Set(watches.filter((w) => w.kind === 'magapoke').map((w) => w.key))) {
    try {
      magapoke.set(id, (await fetchMagapokeFeed(id)).episodes);
    } catch (err) {
      console.error(`[manga] magapoke ${id} feed failed:`, err.message);
    }
  }
  return { giga, magapoke };
}

/** Episodes in the already-fetched feeds that a watch matches. */
function matchEpisodes(watch, { giga, magapoke }) {
  if (watch.kind === 'magapoke') return magapoke.get(watch.key) ?? [];
  const kw = normalize(watch.key);
  return giga.filter((e) => normalize(e.series).includes(kw));
}

/** Marks everything currently published as already-notified, so a newly added
 * watch only fires for episodes released after it was registered. Returns the
 * episodes found right now (for the confirmation message). */
export async function primeWatch(sname, watch) {
  const feeds = await loadFeeds([watch]);
  const eps = matchEpisodes(watch, feeds);
  for (const e of eps) markSeen(sname, e.id);
  return eps;
}

function formatMessage(eps) {
  const lines = eps.map((e) => `・${SITES[e.source].label} ${e.series} ${e.title}\n  ${e.url}`);
  return `📚 新着があります\n${lines.join('\n')}`;
}

/** Checks all watches and pushes new episodes. `onlySname` limits it to one conversation. */
export async function runMangaCheck(onlySname) {
  const watches = listAllWatches().filter((w) => !onlySname || w.sname === onlySname);
  if (watches.length === 0) return 0;
  const feeds = await loadFeeds(watches);

  let pushed = 0;
  const bySname = new Map();
  for (const w of watches) {
    for (const e of matchEpisodes(w, feeds)) {
      if (isSeen(w.sname, e.id)) continue;
      const list = bySname.get(w.sname) ?? new Map();
      list.set(e.id, e); // a keyword matching twice in the same run is sent once
      bySname.set(w.sname, list);
    }
  }
  for (const [sname, list] of bySname) {
    const eps = [...list.values()];
    try {
      // Only mark as seen after the push succeeded, so a LINE outage doesn't drop news.
      for (let i = 0; i < eps.length; i += 10) {
        await makeLINEClient().pushMessage(sname, formatMessage(eps.slice(i, i + 10)));
      }
      for (const e of eps) markSeen(sname, e.id);
      pushed += eps.length;
    } catch (err) {
      console.error(`[manga] push to ${sname} failed:`, err);
    }
  }
  return pushed;
}

export function startMangaCron() {
  // Every day at 09:00 JST (the sites release at 00:00 JST).
  cron.schedule('0 9 * * *', () => {
    runMangaCheck().catch((err) => console.error('[manga] check failed:', err));
  }, { timezone: 'Asia/Tokyo' });
}
