/* Time Worth — background service worker (Manifest V3)
   Tracks the active tab and accumulates time per day in chrome.storage.local.
   Most sites are tracked by domain. "Split" sites (YouTube) are tracked
   per-video (domain + video title) so the same site can count as useful
   (lectures) or unuseful (timepass) depending on what you're watching.
   Robust against the service worker being suspended: every event commits the
   elapsed time for the previously-active item from the stored start timestamp. */

const CAP = 4 * 60 * 60 * 1000; // ignore single commits > 4h (sleep / overnight)
const SEP = '\u0001';           // separates domain from title inside a key
const SPLIT = ['youtube.com', 'youtu.be']; // tracked per-video, not per-domain

let lock = Promise.resolve();
const serialize = (fn) => (lock = lock.then(fn).catch((e) => console.error('[TimeWorth]', e)));

function dateKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function domainOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.replace(/^www\./, '');
  } catch (e) { return null; }
}

function isSplit(domain) {
  return SPLIT.some((k) => domain === k || domain.endsWith('.' + k));
}

function cleanTitle(title) {
  if (!title) return '';
  return title
    .replace(/^\(\d+\)\s*/, '')          // strip "(3) " notification counter
    .replace(/\s*-\s*YouTube( Music)?$/i, '') // strip trailing " - YouTube"
    .trim();
}

// A "key" is the domain for normal sites, or "domain\u0001title" for split sites.
function makeKey(domain, title) {
  if (!domain) return null;
  if (isSplit(domain)) {
    const t = cleanTitle(title);
    return domain + SEP + (t || 'YouTube');
  }
  return domain;
}

async function activeKey() {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.url) return null;
    const domain = domainOf(tab.url);
    if (!domain) return null;
    return makeKey(domain, tab.title);
  } catch (e) { return null; }
}

/* next === undefined -> keep current key (checkpoint)
   next === null      -> stop (idle / unfocused)
   next === "key"     -> switch */
async function commitAndSet(next) {
  const now = Date.now();
  const store = await chrome.storage.local.get(['S', 'data']);
  const S = store.S || { key: null, start: now };
  const data = store.data || {};

  if (S.key && S.start) {
    const elapsed = now - S.start;
    if (elapsed > 0 && elapsed < CAP) {
      const dk = dateKey(S.start);
      data[dk] = data[dk] || {};
      data[dk][S.key] = (data[dk][S.key] || 0) + Math.round(elapsed / 1000);
    }
  }

  const key = next === undefined ? S.key : next;
  await chrome.storage.local.set({ S: { key, start: now }, data });
}

const recompute = async () => commitAndSet(await activeKey());

function init() {
  try { chrome.idle.setDetectionInterval(60); } catch (e) {}
  chrome.alarms.create('tick', { periodInMinutes: 1 });
}

init();
serialize(recompute);

chrome.runtime.onInstalled.addListener(() => { init(); serialize(recompute); });
chrome.runtime.onStartup.addListener(() => { init(); serialize(recompute); });

chrome.tabs.onActivated.addListener(() => serialize(recompute));
// recompute on URL change AND title change (YouTube swaps the title when you pick a new video)
chrome.tabs.onUpdated.addListener((id, info) => { if (info.url || info.title) serialize(recompute); });

chrome.windows.onFocusChanged.addListener((winId) => {
  if (winId === chrome.windows.WINDOW_ID_NONE) serialize(() => commitAndSet(null));
  else serialize(recompute);
});

chrome.idle.onStateChanged.addListener((state) => {
  if (state === 'active') serialize(recompute);
  else serialize(() => commitAndSet(null));
});

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'tick') serialize(() => commitAndSet(undefined));
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && msg.type === 'flush') {
    serialize(() => commitAndSet(undefined)).then(() => reply({ ok: true }));
    return true;
  }
});
