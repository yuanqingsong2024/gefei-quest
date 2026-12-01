"""公开站回归测试：python3 tools/check-public.py（需 Playwright Chromium）。"""
import threading
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAVE = 'gefei-quest-save-v1'
CHECKLIST = 'toolbox/launch-checklist/'


class StaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        # Chromium 的离线模拟不一定覆盖 worker 的 fetch；服务端也暂停应答。
        if not self.server.offline.is_set():
            try:
                super().do_GET()
            except (BrokenPipeError, ConnectionResetError):
                pass  # 切换主题或路由时，浏览器可能取消旧图片请求。

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def check(browser, base, offline):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=False)
    page = context.new_page()
    for path in ('overview.html', 'guides/', 'guides/choose-keyword/', 'guides/publish-static/',
                 'guides/check-launch/', CHECKLIST,
                 'services/site-launch-review/'):
        assert page.goto(base + path).status == 200, path
        expect(page.locator('a[href*=discount-calculator]')).to_have_count(0)
        expect(page.locator('h1')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth') <= 390, path
        expect(page.locator('.camp-sections')).to_be_hidden()
        expect(page.locator('.camp-mobile')).to_be_visible()
    context.close()
    print('通过：7 个公开页面在 390px 无 JS 下可读且无横向溢出', flush=True)

    check_fallback(browser, base)
    check_themes(browser, base)
    check_work_actions(browser, base)
    check_workspace(browser, base)

    context = browser.new_context()
    errors = []
    context.on('page', lambda p: p.on('pageerror', lambda error: errors.append(str(error))))
    page = context.new_page()
    for before, after in [
        ('index.html?utm_source=test#war-kit', 'index.html?utm_source=test#war-kit'),
        ('index.html#me', 'index.html#me'),
        ('index.html#guide-station-one-playbook', 'index.html#guide-station-one-playbook'),
        ('resources.html?utm_source=test#cat-tools', 'app.html?utm_source=test#lib-tools'),
    ]:
        page.goto(base + before, wait_until='domcontentloaded')
        expect(page).to_have_url(base + after)
        expect(page.locator('.tab-panel:not([hidden])')).to_be_visible()
    page.goto(base + '#tutorials', wait_until='domcontentloaded')
    expect(page).to_have_url(base + 'overview.html#tutorials')
    expect(page.locator('#tutorials')).to_be_visible()
    print('通过：项目子路径中的旧入口、文章深链、推广参数和公开页锚点', flush=True)

    page.goto(base + 'app.html#war-kit', wait_until='domcontentloaded')
    initial = page.evaluate("""key => {
        const state = QuestSave.getDefaultSave();
        delete state.kit;  // 老版本存档尚未包含实操助手字段
        state.done = ['q-p-01', 'q-p-02', 'q-p-03', 'q-p-boss'];
        state.xp = 80;
        localStorage.setItem(key, JSON.stringify(state));
        return state.xp + QuestData.getQuest('q-s1-02').xp;
    }""", SAVE)
    page.reload(wait_until='domcontentloaded')
    public = context.new_page()
    public.goto(base + CHECKLIST, wait_until='domcontentloaded')
    expect(public.locator('#tasks input')).to_have_count(6)
    https = public.locator('#tasks [value=https]')
    https.check()
    expect(page.locator('[data-kc=https]')).to_be_checked()
    page.evaluate("sel => window.QuestCompact?.revealSel(sel)", '[data-kc=tags]')
    page.locator('[data-kc=tags]').check()
    expect(public.locator('#tasks [value=tags]')).to_be_checked()
    https.uncheck()
    https.check()
    public.reload(wait_until='domcontentloaded')
    expect(public.locator('#count')).to_have_text('已完成 2 / 6 项')
    saved = public.evaluate('key => JSON.parse(localStorage.getItem(key))', SAVE)
    assert saved['done'].count('q-s1-02') == 1 and saved['xp'] == initial, saved

    # 两个工作台处于不同路由时，不允许被动刷新把对方的 lastRoute 写回去。
    other = context.new_page()
    other.goto(base + 'app.html#me', wait_until='domcontentloaded')
    expect(other.locator('#panel-me')).to_be_visible()
    public.evaluate("""key => {
        window.routeWrites = 0;
        addEventListener('storage', e => {
            if (e.key === key && JSON.parse(e.oldValue)?.lastRoute !== JSON.parse(e.newValue)?.lastRoute) {
                window.routeWrites++;
            }
        });
    }""", SAVE)
    other.evaluate("location.hash = '#me-sites'")
    expect(other).to_have_url(base + 'app.html#me-sites')
    public.wait_for_function('window.routeWrites >= 1', polling=50, timeout=5000)
    public.wait_for_timeout(300)
    assert public.evaluate('window.routeWrites') == 1
    assert not errors, errors
    context.close()
    print('通过：历史存档、双向清单同步、XP 只结算一次、不同标签不反复写存档', flush=True)

    context = browser.new_context()
    context.add_init_script("try { localStorage.setItem('gefei-quest-sw-test', '1'); } catch {}")
    page = context.new_page()
    page.goto(base, wait_until='domcontentloaded')
    page.wait_for_function('!!navigator.serviceWorker.controller', timeout=30000)
    offline.set()
    context.set_offline(True)
    page.goto(base + '?utm_source=test', wait_until='domcontentloaded')
    expect(page.locator('h1.hero-title')).to_have_text('做英文出海小站')
    page.locator('#theme-switcher .nav-theme-btn').click()
    page.locator('#theme-switcher [data-theme-set=pixel]').click()
    check_art(page, 'hero-voyage', 'pixel')
    page.goto(base + 'overview.html', wait_until='domcontentloaded')
    check_art(page, 'hero-voyage', 'pixel')
    page.goto(base + CHECKLIST, wait_until='domcontentloaded')
    expect(page.locator('#tasks input').first).to_be_enabled()
    page.goto(base + 'guides/choose-keyword/?utm_source=test', wait_until='domcontentloaded')
    expect(page.locator('article h1')).to_be_visible()
    page.goto(base + 'index.html?old=1#work', wait_until='domcontentloaded')
    expect(page).to_have_url(base + 'index.html?old=1#work')
    expect(page.locator('.wk')).to_be_visible()
    result = page.goto(base + 'guides/missing/', wait_until='domcontentloaded')
    assert result.status == 503, (result.status, result.from_service_worker, page.url)
    offline.clear()
    context.set_offline(False)
    assert page.reload(wait_until='domcontentloaded').status == 404
    context.close()
    print('通过：仅访问首页后断网，仍可打开教程、清单和旧工作台书签；恢复网络后缺页正常返回 404', flush=True)


def check_fallback(browser, base):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=False)
    page = context.new_page()
    for path in ('', 'app.html#work'):
        page.goto(base + path)
        expect(page.locator('#app-fallback h1')).to_have_text('做英文出海小站')
        assert page.evaluate('document.documentElement.scrollWidth') <= 390
    page.get_by_role('link', name='打开公开教程与清单').click()
    expect(page).to_have_url(base + 'overview.html')
    context.close()

    context = browser.new_context()
    page = context.new_page()
    page.route('**/js/app.js', lambda route: route.abort())
    page.goto(base + 'app.html#work', wait_until='domcontentloaded')
    expect(page.locator('#app-fallback h1')).to_be_visible()
    page.get_by_role('link', name='查看上线清单').click()
    expect(page).to_have_url(base + 'toolbox/launch-checklist/index.html')
    context.close()

    context = browser.new_context()
    page = context.new_page()
    pending = []
    page.route('**/js/app.js', lambda route: pending.append(route))
    page.goto(base + 'app.html#work', wait_until='commit')
    expect(page.locator('#app-fallback h1')).to_be_visible()
    page.wait_for_function("document.readyState === 'interactive'")
    assert len(pending) == 1
    pending[0].continue_()
    expect(page.locator('#app-fallback')).to_have_count(0)
    expect(page.locator('.wk')).to_be_visible()
    context.close()
    print('通过：关闭 JS、拦截主脚本或主脚本仍在加载都显示静态首屏；恢复加载后正常进入工作台', flush=True)


def check_art(page, art, theme):
    dir_name = '' if theme == 'ink' else theme + '/'
    page.wait_for_function(
        """async ([name, src]) => {
            const img = document.querySelector('img[data-art="' + name + '"]');
            if (!img || img.getAttribute('src') !== src) return false;
            if (!img.complete && img.loading === 'lazy') img.scrollIntoView({ block: 'nearest' });
            if (!img.complete || !img.naturalWidth) return false;
            try { await img.decode(); } catch { return false; }
            return img.isConnected && getComputedStyle(img).visibility === 'visible';
        }""", arg=[art, f'assets/art/{dir_name}{art}.webp'], timeout=10000
    )


def check_themes(browser, base):
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
    page = context.new_page()
    shots = os.environ.get('GEFEI_SHOTS')

    def shot(name):
        if shots:
            folder = Path(shots)
            folder.mkdir(parents=True, exist_ok=True)
            page.evaluate('async () => { scrollTo(0, 0); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }')
            page.screenshot(path=folder / (name + '.png'))

    for width in (1440, 390):
        page.set_viewport_size({'width': width, 'height': 900})
        for theme in ('ink', 'ocean', 'pixel'):
            page.goto(base, wait_until='domcontentloaded')
            expect(page.locator('h1.hero-title')).to_have_text('做英文出海小站')
            page.locator('#theme-switcher .nav-theme-btn').click()
            button = page.locator(f'#theme-switcher [data-theme-set={theme}]')
            button.click()
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            expect(button).to_have_attribute('aria-checked', 'true')
            assert page.evaluate("localStorage.getItem('gefei-theme')") == theme
            for art in ('hero-voyage', 'today-quest', 'home-mid'):
                check_art(page, art, theme)
            assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
            shot(f'{width}-{theme}-home')

            for route, art, scene in (
                ('war-rank', 'rank-banner', 'earn'),
                ('war-rank-agent', 'agent-banner', 'agent'),
            ):
                page.evaluate('route => { location.hash = route; }', route)
                check_art(page, art, theme)
                header = page.locator('#section-head').evaluate('(el) => getComputedStyle(el).backgroundImage')
                prefix = '' if theme == 'ink' else theme + '/'
                assert f'assets/bg/page/{prefix}{scene}.webp' in header, (theme, route, header)
                footer = page.locator('#site-footer').evaluate('(el) => getComputedStyle(el).backgroundImage')
                assert f'assets/bg/foot/{theme}.webp' in footer, (theme, footer)
                assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
                shot(f'{width}-{theme}-{route}')

            nav = page.locator('.camp-mobile' if width == 390 else '.camp-sections')
            for section in ('home', 'learn', 'check', 'work'):
                nav.locator(f'[data-section="{section}"]').click()
                expect(nav.locator('[aria-current]')).to_have_attribute('data-section', section)
                expect(page.locator('html')).to_have_attribute('data-theme', theme)
                assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
                if section == 'learn':
                    check_art(page, 'hero-voyage', theme)
                shot(f'{width}-{theme}-journey-{section}')
            page.goto(base + 'guides/choose-keyword/', wait_until='domcontentloaded')
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
    page.locator('.public-theme summary').click()
    page.get_by_role('button', name='海岸青').click()
    page.goto(base + 'index.html#home', wait_until='domcontentloaded')
    check_art(page, 'hero-voyage', 'ocean')
    context.close()
    print('通过：三个主题的旧版首页图、榜单图、Agent 图、场景页头和页脚在桌面和手机加载；主题选择跨页保留', flush=True)


def check_work_actions(browser, base):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
    page = context.new_page()
    page.goto(base + 'app.html#work')
    nav = page.get_by_role('navigation', name='手机栏目')
    for key in ('learn', 'check', 'work'):
        nav.locator(f'[data-section="{key}"]').click()
        expect(nav.locator('[aria-current]')).to_have_attribute('data-section', key)
        expect(nav.locator('a[data-section]')).to_have_text(['首页', '练站教程', '上线清单', '工作台'])
        expect(page.locator('.camp-sections')).to_be_hidden()
        assert nav.evaluate("el => Math.abs(el.getBoundingClientRect().bottom - innerHeight) < 1")
        assert nav.evaluate("el => parseFloat(getComputedStyle(document.body).paddingBottom) >= el.offsetHeight")
    page.go_back()
    expect(nav.locator('[aria-current]')).to_have_text('上线清单')
    page.evaluate('scrollTo(0, document.documentElement.scrollHeight)')
    assert page.locator('footer').evaluate("(el) => el.getBoundingClientRect().bottom <= document.querySelector('.camp-mobile').getBoundingClientRect().top + 1")
    page.go_forward()
    expect(nav.locator('[aria-current]')).to_have_text('工作台')
    nav.locator('summary').focus()
    page.keyboard.press('Enter')
    expect(nav.get_by_role('link', name='学习路线')).to_be_visible()
    nav.get_by_role('link', name='学习路线').click()
    expect(page).to_have_url(base + 'app.html#path')
    expect(nav.locator('details')).not_to_have_attribute('open', '')
    nav.get_by_role('link', name='工作台').click()
    expect(nav.locator('[aria-current]')).to_have_text('工作台')
    work = page.locator('.wk')
    expect(work.locator('.wb-pipe, #g-bar, .wk-week')).to_have_count(0)
    work.get_by_role('link', name='登记第一个站点').click()
    expect(page.locator('#site-form')).to_be_visible()
    page.locator('#site-name').fill('我的第一个工具站')
    page.locator('#site-form button[type=submit]').click()
    page.evaluate("location.hash='#work'")
    expect(work.locator('.wk-next a')).to_have_attribute('href', '#war-keywords')
    work.locator('.wk-progress summary').click()
    expect(work.locator('.wk-steps a')).to_have_count(6)
    expect(work.locator('.wk-steps a').last).to_be_visible()

    # 模拟既有多站台账和一个有域名的建页草稿；不写入用户浏览器。
    page.evaluate("""key => {
      const state = JSON.parse(localStorage.getItem(key));
      state.kit = {...state.kit, keyword:'calculator', intro:'Calculate', domain:'draft.example'};
      state.sites.items.push({id:'draft',name:'草稿站',domain:'draft.example',status:'筹备',logs:[]},
        {id:'live',name:'上线站',kw:'demo',status:'已上线',logs:[]},
        {id:'paused',name:'暂停站',status:'暂停',logs:[]});
      localStorage.setItem(key,JSON.stringify(state));
    }""", SAVE)
    page.reload()
    expect(work.locator('.wk-card').first.locator('.wk-next a')).to_have_attribute('href', '#war-keywords')
    expect(work.locator('[data-site=draft] .wk-next a')).to_have_attribute('href', '#war-publish')
    expect(work.locator('[data-site=live] .wk-next a')).to_have_attribute('href', '#war-share')
    expect(work.locator('[data-site=paused] .wk-next')).to_have_count(0)
    expect(work.locator('.wk-week a')).to_have_attribute('href', '#work-review')
    for retired in ('cases/discount-calculator/', 'data/daily-packs/2026-11-07/stacked-discount-calculator/index.html'):
        assert page.request.get(base + retired).status == 404, retired
    context.close()
    print('通过：手机登记站点、多站草稿隔离、上线与暂停状态、展开六步；旧案例和工具地址返回 404', flush=True)


def check_workspace(browser, base):
    context = browser.new_context(reduced_motion='reduce')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base, wait_until='domcontentloaded')
    page.evaluate("location.hash = '#pm-cn-media/wechat-mp'")
    expect(page.locator('#modal-root .pm-detail-card')).to_be_visible()
    page.evaluate("location.hash = '#work'")
    expect(page.locator('#workspace-route')).to_have_attribute('data-route', 'work')
    expect(page.locator('#modal-root .pm-detail-card')).to_have_count(0)
    routes = page.evaluate("""() => {
        const N = QuestNav;
        const nav = N.SITE_NAV.flatMap(group => [group.hash, ...(group.children || []).map(item => item.hash)]);
        return [...new Set([
            ...nav, '#geo-seo', '#weekly', '#dev', '#sitemap',
            '#start-learn', '#start-do', '#start-earn',
            '#war-rank-xianyu', '#war-rank-ai-life',
            ...N.STATIONS.map(item => item.hash),
            ...N.LIB_CATS.map(item => '#lib-' + item.id),
            ...N.GUIDES.filter(item => !item.href).map(item => '#guide-' + item.id),
            ...N.DEV_DOCS.map(item => '#dev-' + item.id),
            ...QUEST_PLATFORMS.CATS.map(item => '#pm-' + item.id),
            ...QUEST_PLATFORMS.PLATFORMS.map(item => '#pm-' + item.cat + '/' + item.id),
        ])];
    }""")
    out = os.environ.get('GEFEI_SHOTS')
    failures = []
    for width in (390, 1440):
        page.set_viewport_size({'width': width, 'height': 900})
        for hash in routes:
            # 保持同一文档，逐路由验证生产环境真实 hashchange。
            page.evaluate('hash => { location.hash = hash; }', hash)
            try:
                expect(page.locator('#workspace-route')).to_have_attribute('data-route', hash[1:], timeout=2000)
                expect(page.locator('.tab-panel:not([hidden])')).to_be_visible(timeout=2000)
                if width == 390:
                    expect(page.locator('.camp-mobile')).to_be_visible(timeout=2000)
                else:
                    expect(page.locator('.camp-mobile')).to_be_hidden(timeout=2000)
                    expect(page.locator('.camp-sections')).to_be_visible(timeout=2000)
                if hash == '#work':
                    expect(page.locator('#workspace-route')).to_be_hidden()
                else:
                    expect(page.locator('#workspace-route .workspace-action').first).to_be_visible(timeout=2000)
                if not hash.startswith('#pm-') or '/' not in hash:
                    expect(page.locator('#modal-root .pm-detail-card')).to_have_count(0, timeout=2000)
                overflow = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
                if overflow > 1:
                    failures.append(f'{width}px {hash}: 横向溢出 {overflow}px')
                if out and hash in ('#home', '#work', '#war-kit', '#geo-seo', '#war-rank', '#me'):
                    path = Path(out) / f'{width}-{hash[1:]}.png'
                    path.parent.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=path)
            except AssertionError as error:
                failures.append(f'{width}px {hash}: {str(error).splitlines()[0]}')
    context.close()
    assert not errors and not failures, '\n'.join(errors + failures)
    print(f'通过：{len(routes)} 个工作台路由在 390px 和 1440px 可见、可导航、无横向溢出', flush=True)


if __name__ == '__main__':
    with TemporaryDirectory(prefix='gefei-public-test-') as tmp:
        (Path(tmp) / 'gefei-quest').symlink_to(ROOT, target_is_directory=True)
        with ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticHandler, directory=tmp)) as server:
            server.offline = threading.Event()
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with sync_playwright() as playwright:
                    browser = playwright.chromium.launch()
                    try:
                        check(browser, f'http://127.0.0.1:{server.server_port}/gefei-quest/', server.offline)
                    finally:
                        browser.close()
            finally:
                server.shutdown()
                thread.join()
