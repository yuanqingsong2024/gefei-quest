/* 出海小站练站营 · Service Worker
 * CACHE_VERSION：发布时请 +1。缓存名是 gefei-quest-v<CACHE_VERSION>。
 * 激活时会删掉其他 gefei-quest-* 缓存。
 * HTML / JSON / JS / CSS / webmanifest 以及导航请求走网络优先（失败才用缓存），
 * 所以 GitHub Pages 上的新文件下次打开就会生效，不必等用户点「刷新」。
 * 图片和字体走缓存优先。只缓存同源 GET 且 status === 200 的响应。
 * 新版本 install 后自动 skipWaiting；页面在 controllerchange 时刷新一次。
 * 仍接受页面 postMessage {type:'SKIP_WAITING'}。 */
const CACHE_VERSION = 145;
const CACHE_NAME = 'gefei-quest-v' + CACHE_VERSION;

const PRECACHE = [
  './index.html',
  './app.html',
  './image-tools/index.html',
  './image-tools/image-compressor/index.html',
  './image-tools/image-converter/index.html',
  './image-tools/image-resizer/index.html',
  './image-tools/image-cropper/index.html',
  './image-tools/rotate-image/index.html',
  './image-tools/jpg-to-pdf/index.html',
  './image-tools/combine-jpg-images-into-one-pdf/index.html',
  './image-tools/how-to-compress-image-to-100kb/index.html',
  './image-tools/how-to-convert-webp-to-jpg/index.html',
  './image-tools/resize-image-without-cropping/index.html',
  './image-tools/crop-square-profile-picture/index.html',
  './image-tools/rotate-or-mirror-a-photo/index.html',
  './image-tools/resize-image-to-20kb-or-50kb/index.html',
  './overview.html',
  './resources.html',
  './guides/index.html',
  './guides/choose-keyword/index.html',
  './guides/first-preview/index.html',
  './guides/publish-static/index.html',
  './guides/check-launch/index.html',
  './toolbox/index.html',
  './toolbox/keyword-score/index.html',
  './toolbox/seo-preview/index.html',
  './js/bench.js',
  './toolbox/launch-checklist/index.html',
  './services/site-launch-review/index.html',
  './data/public/v1/launch-checklist.json',
  './css/public.css',
  './css/launch.css',
  './js/pilot.js',
  './cases/index.html',
  './cases/discount-seo/index.html',
  './cases/stacked-discount-launch/index.html',
  './assets/discount-result.png',
  './data/daily-packs/2026-12-12/stacked-discount-calculator/index.html',
  './css/sections.css?v=b6da386cb431',
  './js/public.js',
  './js/launch-checks.js',
  './manifest.webmanifest',
  './daily.json',
  './data/collections/xianyu-zero-cost.json',
  './data/collections/ai-life-wechat-topics.json',
  './css/tokens.css',
  './css/ui.css',
  './css/themes.css',
  './css/workspace.css',
  './js/icons.js',
  './js/theme.js',
  './js/nav.js?v=d4fd93fb2a7a',
  './js/workspace-ui.js',
  './js/save.js',
  './js/data.js',
  './js/progress.js',
  './js/sfx.js',
  './js/ui-modal.js',
  './js/achievements.js',
  './js/weekly.js',
  './js/settings.js',
  './js/sources.js',
  './js/resources.js',
  './js/guides.js',
  './js/xianyu-card.js',
  './js/keyword-card.js',
  './js/dig15-card.js',
  './js/gap-card.js',
  './js/intent-card.js',
  './js/xianyu-offer-card.js',
  './js/qr-library.js',
  './js/site-utilities.js',
  './js/site-templates.js',
  './js/site-server.js',
  './js/site-admin.js',
  './js/site-operations.js',
  './js/site-sync.js',
  './js/site-analytics.js',
  './js/site-insights.js',
  './js/site-tasks.js',
  './js/site-planner.js',
  './js/site-roi.js',
  './js/site-costs.js',
  './js/site-limits.js',
  './js/site-trials.js',
  './js/site-strategies.js',
  './js/site-discovery.js',
  './js/site-portfolio.js',
  './js/site-growth.js',
  './js/site-recovery.js',
  './js/site-playbook.js',
  './js/site-experiments.js',
  './js/site-publishing.js',
  './js/site-ai-seo.js',
  './js/site-automation.js',
  './js/site-reports.js',
  './js/site-report-ai.js',
  './js/site-delivery.js',
  './js/site-offers.js',
  './js/site-url.js',
  './js/site-builder.js',
  './js/tools.js',
  './js/changelog.js',
  './js/stats.js',
  './js/list-finder.js',
  './js/rank.js',
  './js/agent-money-data.js',
  './js/agent-money.js',
  './js/ai-wool-data.js',
  './js/ai-wool.js',
  './js/opc-data.js',
  './js/opc.js',
  './js/geo-seo-data.js',
  './js/geo-seo.js',
  './js/github-finds-data.js',
  './js/github-finds.js',
  './js/platform-data.js',
  './js/platform-links.js',
  './js/platforms.js',
  './js/home.js',
  './js/war-room.js',
  './js/map.js',
  './js/quest.js',
  './js/ai.js',
  './js/workbench.js',
  './js/share.js',
  './js/google.js',
  './js/project-tools.js',
  './js/work.js',
  './js/ideas.js',
  './js/compact.js',
  './js/shell.js',
  './js/pwa.js',
  './js/start.js',
  './js/tour.js',
  './js/hints.js',
  './js/app.js',
  './js/assistant.js',
  './assets/theme-kit/ink-icons.svg',
  './assets/theme-kit/ink-voyage.svg',
  './assets/theme-kit/ocean-icons.svg',
  './assets/theme-kit/ocean-voyage.svg',
  './assets/theme-kit/pixel-icons.svg',
  './assets/theme-kit/pixel-voyage.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/logo.svg',
  './assets/hero-bg.webp',
  './assets/bg/ink.webp',
  './assets/bg/ocean.webp',
  './assets/bg/pixel.webp',
  './assets/bg/foot/ink.webp',
  './assets/bg/nav/ink.webp',
  './assets/bg/page/learn.webp',
  './assets/bg/page/build.webp',
  './assets/bg/page/earn.webp',
  './assets/bg/page/agent.webp',
  './assets/bg/page/library.webp',
  './assets/bg/page/me.webp',
  './assets/bg/page/log.webp',
  './assets/art/hero-voyage.webp',
  './assets/art/today-quest.webp',
  './assets/art/home-mid.webp',
  './assets/art/rank-banner.webp',
  './assets/art/agent-banner.webp',
  ...['ocean', 'pixel'].flatMap((theme) => [
    './assets/bg/foot/' + theme + '.webp',
    './assets/bg/nav/' + theme + '.webp',
    ...['learn', 'build', 'earn', 'agent', 'library', 'me', 'log'].map((scene) => './assets/bg/page/' + theme + '/' + scene + '.webp'),
    ...['hero-voyage', 'today-quest', 'home-mid', 'rank-banner', 'agent-banner'].map((art) => './assets/art/' + theme + '/' + art + '.webp'),
  ]),
  './assets/icons/ink/flag.webp',
  './assets/icons/ink/map.webp',
  './assets/icons/ink/calendar-check.webp',
  './assets/icons/ink/rocket.webp',
  './assets/icons/ink/trophy.webp',
  './assets/icons/ink/home.webp',
  './assets/icons/ink/book-open.webp',
  './assets/icons/ink/tools.webp',
  './assets/icons/ink/coin.webp',
  './assets/icons/ocean/flag.webp',
  './assets/icons/ocean/map.webp',
  './assets/icons/ocean/calendar-check.webp',
  './assets/icons/ocean/rocket.webp',
  './assets/icons/ocean/trophy.webp',
  './assets/icons/ocean/home.webp',
  './assets/icons/ocean/book-open.webp',
  './assets/icons/ocean/tools.webp',
  './assets/icons/ocean/coin.webp',
  './assets/icons/pixel/flag.webp',
  './assets/icons/pixel/map.webp',
  './assets/icons/pixel/calendar-check.webp',
  './assets/icons/pixel/rocket.webp',
  './assets/icons/pixel/trophy.webp',
  './assets/icons/pixel/home.webp',
  './assets/icons/pixel/book-open.webp',
  './assets/icons/pixel/tools.webp',
  './assets/icons/pixel/coin.webp',
  // 核心页面和工具优先，保留旧资料的离线阅读与全文搜索。
  './js/guides-data.js',
  './js/rank-data.js',
  './js/collection-data.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('gefei-quest-') && k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  for (let i = 0; i < PRECACHE.length; i++) {
    const url = PRECACHE[i];
    try {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (!res || res.status !== 200) throw new Error('precache ' + url + ' status ' + (res && res.status));
      await cache.put(url, res);
    } catch (error) {
      if (!/^\.\/assets\/(art\/|bg\/|icons\/|theme-kit\/|hero-bg\.webp$)/.test(url)) throw error;
      // 个别装饰素材不可用不应阻止安装；在线访问该图时会重新缓存。
    }
  }
}

function pathOf(url) {
  return url.pathname || '';
}

function networkFirstKind(url, req) {
  if (req.mode === 'navigate') return true;
  const path = pathOf(url);
  if (path.endsWith('/')) return true;
  if (/\/data\/.+\.json$/i.test(path)) return true;
  return /\.(html?|json|webmanifest|js|css)$/i.test(path);
}

function cacheFirstKind(url) {
  return /\.(png|jpe?g|gif|webp|svg|ico|avif|woff2?|ttf|otf|eot)$/i.test(pathOf(url));
}

function canStore(res) {
  return !!(res && res.status === 200 && res.type === 'basic' && !res.redirected);
}

function cacheKey(req) {
  const u = new URL(req.url);
  u.hash = '';
  return new Request(u.toString(), { method: 'GET' });
}

async function store(req, res) {
  if (!canStore(res)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(cacheKey(req), res.clone());
  } catch (e) { /* 个别响应无法写入时忽略 */ }
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const nav = req.mode === 'navigate';
  try {
    const res = await fetch(req);
    if (canStore(res)) await store(req, res);
    return res;
  } catch (err) {
    const hit = await cache.match(cacheKey(req)) || await cache.match(req);
    if (hit) return hit;
    if (nav) {
      // 匹配真实缓存页面：目录和 /index.html 等价，推广参数不影响离线内容。
      const url = new URL(req.url);
      url.search = '';
      if (url.pathname.endsWith('/')) url.pathname += 'index.html';
      const page = await cache.match(url.href);
      if (page) return page;
    }
    return new Response('离线，且没有可用缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(cacheKey(req));
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (canStore(res)) await store(req, res);
    return res;
  } catch (err) {
    return hit || new Response('', { status: 503 });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (networkFirstKind(url, req)) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (cacheFirstKind(url)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  event.respondWith(networkFirst(req));
});
