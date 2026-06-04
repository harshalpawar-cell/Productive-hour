/* Time Worth — popup logic */

const SEP = '\u0001';
const SPLIT = ['youtube.com', 'youtu.be'];

const USEFUL = ['github.com','gitlab.com','bitbucket.org','stackoverflow.com','stackexchange.com',
  'leetcode.com','hackerrank.com','codeforces.com','codechef.com','geeksforgeeks.org',
  'developer.mozilla.org','w3schools.com','freecodecamp.org','codecademy.com','coursera.org',
  'udemy.com','khanacademy.org','edx.org','kaggle.com','overleaf.com','wikipedia.org',
  'docs.google.com','sheets.google.com','slides.google.com','notion.so','figma.com','canva.com',
  'replit.com','codepen.io','codesandbox.io','vercel.com','netlify.com','razorpay.com',
  'claude.ai','chatgpt.com','openai.com','scholar.google.com','arxiv.org','npmjs.com'];
const UNUSEFUL = ['instagram.com','facebook.com','twitter.com','x.com','tiktok.com','snapchat.com',
  'netflix.com','primevideo.com','hotstar.com','disneyplus.com','twitch.tv','9gag.com','pinterest.com'];

// Keyword auto-sorting for split sites (YouTube). Useful checked first.
const KW_USEFUL = ['lecture','tutorial','course','full course','crash course','dsa','data structure',
  'algorithm','leetcode','interview','placement','system design','dynamic programming','recursion',
  'c++','java','javascript','typescript','react','node','sql','dbms','operating system','computer network',
  'gate','cat exam','quant','aptitude','reasoning','mock','revision','roadmap','explained','how to','documentary'];
const KW_UNUSEFUL = ['vlog','funny','meme','memes','reaction','prank','comedy','roast','#shorts','shorts',
  'song','music video','trailer','teaser','highlights','gameplay','gaming','live stream','status',
  'romantic','movie','web series','episode','tiktok','cricket','football'];

function isSplit(domain){ return SPLIT.some(k => domain === k || domain.endsWith('.' + k)); }
function matchList(domain, list){ return list.some(k => domain === k || domain.endsWith('.' + k)); }

function parseKey(key){
  const i = key.indexOf(SEP);
  if (i === -1) return { domain: key, title: null };
  return { domain: key.slice(0, i), title: key.slice(i + 1) };
}

function keywordCat(title){
  const t = (title || '').toLowerCase();
  if (KW_USEFUL.some(k => t.includes(k))) return 'useful';
  if (KW_UNUSEFUL.some(k => t.includes(k))) return 'unuseful';
  return 'uncat';
}

function resolveCat(key, cats){
  if (cats[key]) return cats[key];                 // manual override always wins
  const { domain, title } = parseKey(key);
  if (title !== null){                             // a split-site item (e.g. a YouTube video)
    return keywordCat(title);
  }
  if (matchList(domain, USEFUL)) return 'useful';
  if (matchList(domain, UNUSEFUL)) return 'unuseful';
  return 'uncat';
}

function display(key){
  const { domain, title } = parseKey(key);
  if (title !== null) return { main: title || 'YouTube', sub: '▶ ' + domain };
  return { main: domain, sub: '' };
}

function fmt(sec){
  sec = Math.round(sec);
  const h = Math.floor(sec/3600), m = Math.floor((sec%3600)/60);
  if (h>0) return h + 'h ' + (m>0 ? m+'m' : '');
  if (m>0) return m + 'm';
  return sec + 's';
}
function dk(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

const $ = id => document.getElementById(id);
let range = 'today';
let cats = {};
let clickItems = []; // [{key, cat}] referenced by data-i index

function keysForRange(data){
  const all = Object.keys(data);
  if (range === 'all') return all;
  const today = new Date();
  if (range === 'today') return [dk(today)];
  const out = [];
  for (let i=0;i<7;i++){ const d=new Date(today); d.setDate(d.getDate()-i); out.push(dk(d)); }
  return out.filter(k => all.includes(k));
}

function aggregate(data){
  const totals = {};
  keysForRange(data).forEach(k => {
    const day = data[k] || {};
    for (const key in day) totals[key] = (totals[key]||0) + day[key];
  });
  return totals; // { key: seconds }
}

async function classify(key, cat){
  cats[key] = cat;
  await chrome.storage.local.set({ cats });
  load();
}

function render(data){
  const totals = aggregate(data);
  const entries = Object.entries(totals).filter(([,s]) => s >= 5);
  let uSec=0, xSec=0;
  const useful=[], unuseful=[], uncat=[];
  entries.forEach(([key,s]) => {
    const c = resolveCat(key, cats);
    if (c==='useful'){ uSec+=s; useful.push([key,s]); }
    else if (c==='unuseful'){ xSec+=s; unuseful.push([key,s]); }
    else uncat.push([key,s]);
  });
  const total = uSec + xSec;
  const pct = total>0 ? Math.round(uSec/total*100) : 0;

  $('ring').style.setProperty('--p', pct);
  $('pct').innerHTML = pct + '<small>productive</small>';
  $('su').style.width = (total>0 ? uSec/total*100 : 0) + '%';
  $('sx').style.width = (total>0 ? xSec/total*100 : 0) + '%';
  $('bU').textContent = fmt(uSec); $('bX').textContent = fmt(xSec);
  $('mU').textContent = useful.length + (useful.length===1?' item':' items');
  $('mX').textContent = unuseful.length + (unuseful.length===1?' item':' items');
  $('total').textContent = total>0 ? fmt(total) : '0m';

  let t,p;
  if (total===0){ t='Nothing yet'; p='Browse for a bit and reopen — it logs your active tab automatically.'; }
  else if (pct>=80){ t='Locked in.'; p='Most of your time went to things that move you forward.'; }
  else if (pct>=60){ t='Productive run.'; p='Good balance. Trim a little distraction and you’re elite.'; }
  else if (pct>=40){ t='Mixed bag.'; p='About half productive. Cut the biggest time-sink below.'; }
  else if (pct>=20){ t='Distraction’s winning.'; p='Open the unuseful card to see exactly where it leaked.'; }
  else { t='Time to reset.'; p='Most time went to unuseful items. Protect one focus block now.'; }
  $('vt').textContent = t; $('vp').textContent = p;

  clickItems = [];
  buildDetail('dUbody', useful, 'unuseful');   // flip target = unuseful
  buildDetail('dXbody', unuseful, 'useful');   // flip target = useful

  uncat.sort((a,b)=>b[1]-a[1]);
  const sortEl = $('sort');
  if (uncat.length){
    sortEl.classList.add('show');
    $('sortBody').innerHTML = uncat.slice(0,12).map(([key,s]) => {
      const d = display(key);
      const iu = clickItems.push({key, cat:'useful'}) - 1;
      const ix = clickItems.push({key, cat:'unuseful'}) - 1;
      return `<div class="srow">
        <div class="site">${esc(d.main)}${d.sub?'<br><small>'+esc(d.sub)+' · '+fmt(s)+'</small>':'<br><small>'+fmt(s)+'</small>'}</div>
        <button class="b bu" data-i="${iu}">Useful</button>
        <button class="b bx" data-i="${ix}">Unuseful</button>
      </div>`;
    }).join('');
  } else {
    sortEl.classList.remove('show');
  }

  // wire every classify button via index (handles titles with quotes/symbols safely)
  document.querySelectorAll('[data-i]').forEach(b => {
    b.addEventListener('click', () => {
      const it = clickItems[+b.dataset.i];
      if (it) classify(it.key, it.cat);
    });
  });
}

function buildDetail(elId, list, flipTo){
  list.sort((a,b)=>b[1]-a[1]);
  const cat = flipTo==='unuseful' ? 'useful' : 'unuseful';
  const color = cat==='useful' ? 'var(--useful)' : 'var(--unuseful)';
  const max = list.length ? list[0][1] : 1;
  if (!list.length){ $(elId).innerHTML = '<div class="empty">No '+cat+' time logged in this period.</div>'; return; }
  $(elId).innerHTML = list.map(([key,s]) => {
    const d = display(key);
    const i = clickItems.push({key, cat:flipTo}) - 1;
    return `<div class="drow">
      <div class="site">${esc(d.main)}${d.sub?'<br><small style="color:var(--muted)">'+esc(d.sub)+'</small>':''}
        <div class="mini" style="background:${color};width:${Math.max(6,s/max*100)}%"></div>
      </div>
      <span class="t">${fmt(s)}</span>
      <button class="flip" data-i="${i}">→ ${flipTo}</button>
    </div>`;
  }).join('');
}

$('range').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  range = b.dataset.r;
  [...$('range').children].forEach(x => x.classList.toggle('active', x===b));
  load();
});
$('cU').addEventListener('click', () => { $('dU').classList.toggle('show'); $('dX').classList.remove('show'); });
$('cX').addEventListener('click', () => { $('dX').classList.toggle('show'); $('dU').classList.remove('show'); });
$('reset').addEventListener('click', async () => {
  if (confirm('Clear all tracked time? This cannot be undone.')) {
    await chrome.storage.local.set({ data: {} });
    load();
  }
});

async function showNow(){
  const { S } = await chrome.storage.local.get('S');
  const key = S && S.key;
  if (key){
    const c = resolveCat(key, cats);
    const d = display(key);
    const label = c==='uncat' ? 'unsorted' : c;
    const col = c==='useful'?'var(--useful)':c==='unuseful'?'var(--unuseful)':'var(--muted)';
    $('now').innerHTML = `<span class="dot" style="background:${col}"></span>Now: <b>&nbsp;${esc(d.main).slice(0,42)}</b>&nbsp;· ${label}`;
  } else {
    $('now').innerHTML = '<span class="dot"></span>Paused — no active browser tab';
  }
}

async function load(){
  const store = await chrome.storage.local.get(['data','cats']);
  cats = store.cats || {};
  render(store.data || {});
  showNow();
}

$('date').textContent = new Date().toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'});

(async () => {
  try { await chrome.runtime.sendMessage({ type:'flush' }); } catch(e){}
  load();
})();
