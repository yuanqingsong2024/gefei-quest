"""公开站回归测试：python3 tools/check-public.py（需 Playwright Chromium）。"""
import threading
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB_ROOT = Path(os.environ.get('GEFEI_WEB_ROOT', ROOT)).resolve()
SAVE = 'gefei-quest-save-v1'
CHECKLIST = 'toolbox/launch-checklist/'
CASE = 'cases/stacked-discount-launch/'


class StaticHandler(SimpleHTTPRequestHandler):
    # 一轮会打开数千个本机资源。复用连接，避免连续验收时耗尽临时端口。
    protocol_version = 'HTTP/1.1'

    def log_message(self, *_):
        pass

    def do_GET(self):
        # Chromium 的离线模拟不一定覆盖 worker 的 fetch；服务端也暂停应答。
        if self.server.offline.is_set():
            self.close_connection = True
            return
        if getattr(self.server, 'drop_art', False) and self.path.endswith('/assets/art/rank-banner.webp'):
            self.server.dropped = True
            self.send_error(503)
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True  # 切换主题或路由时，浏览器可能取消旧图片请求。

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def check(browser, base, offline, server):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=False)
    page = context.new_page()
    for path in ('overview.html', 'guides/', 'guides/choose-keyword/', 'guides/first-preview/', 'guides/publish-static/',
                 'guides/check-launch/', 'cases/', 'cases/discount-seo/', CHECKLIST,
                 CASE, 'services/site-launch-review/', 'toolbox/', 'toolbox/keyword-score/', 'toolbox/seo-preview/'):
        assert page.goto(base + path).status == 200, path
        expect(page.locator('a[href*="cases/discount-calculator/"]')).to_have_count(0)
        expect(page.locator('h1')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth') <= 390, path
        expect(page.locator('.camp-sections')).to_be_hidden()
        expect(page.locator('.camp-mobile')).to_be_visible()
    context.close()
    print('通过：14 个公开页面在 390px 无 JS 下可读且无横向溢出', flush=True)

    for path, ready in [('index.html', '#home-cta'), ('app.html#work', '.wk')]:
        samples = []
        for _ in range(3):
            cold = browser.new_context(service_workers='block', viewport={'width':1440,'height':900})
            tab = cold.new_page()
            tab.goto(base + path, wait_until='commit')
            # 两次 requestAnimationFrame 包含出现后的绘制机会；新上下文不共享 HTTP 缓存。
            samples.append(tab.evaluate('''sel => new Promise(resolve => {
              function sample(){if(document.querySelector(sel)?.getBoundingClientRect().width)
                requestAnimationFrame(()=>resolve(Math.round(performance.now())));
                else requestAnimationFrame(sample);}sample();
            })''',ready))
            cold.close()
        print(f'本地无缓存，首次可操作 UI（ms），{path}: {samples}',flush=True)
    check_delivery(browser, base)
    check_admin(browser, base)
    check_operations(browser, base)
    check_tracking(browser, base)
    check_provider_sites(browser, base)
    check_site_offers(browser, base)
    check_multi_page(browser, base)
    check_toolbox(browser, base)
    check_tool_sites(browser, base)
    check_core_flow(browser, base)
    check_pilot(browser, base)
    check_dashboard_tools(browser, base)
    check_launch_path(browser, base)
    check_personal(browser, base)
    check_rank_finder(browser, base)
    check_info_finders(browser, base)
    check_learning_return(browser, base)
    check_reference_lookup(browser, base)
    check_day_resume(browser, base)
    check_missing_metrics(browser, base)
    check_release_safety(browser, base)
    check_fallback(browser, base)
    check_themes(browser, base)
    check_layout(browser, base)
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
    expect(public.locator('#count')).to_have_text('已通过 2 / 6 项')
    saved = public.evaluate('key => JSON.parse(localStorage.getItem(key))', SAVE)
    assert saved['done'].count('q-s1-02') == 1 and saved['xp'] == initial, saved

    # 同一训练任务已经结算；站点验收仍要独立记录。
    public.evaluate("""key => {
        const s = QuestSave.loadSave();
        s.sites.items = [
            {id:'b',name:'乙站',kw:'beta',status:'已上线',logs:[]},
            {id:'a',name:'甲站',status:'已上线',logs:[]}];
        QuestSave.saveSave(s);
    }""", SAVE)
    public.goto(base + 'app.html#work')
    public.locator('[data-site=a] .wk-next a').click()
    expect(public.locator('#check-scope')).to_contain_text('甲站')
    expect(public.locator('#count')).to_have_text('已通过 0 / 6 项')
    public.locator('#tasks [value=https]').check()
    public.locator('#tasks [value=trust]').check()
    public.locator('#check-guide').click()
    expect(public.locator('article h1')).to_be_visible()
    expect(public.locator('#guide-scope')).to_contain_text('甲站')
    public.locator('.lesson-nav a').nth(1).click()
    expect(public.locator('.lesson-nav a[aria-current]')).to_have_text('01选择主词')
    public.locator('.lesson-nav a').last.click()
    expect(public.locator('#guide-scope')).to_contain_text('甲站')
    public.locator('article .actions a').click()
    public.reload()
    expect(public.locator('#count')).to_have_text('已通过 2 / 6 项')
    public.locator('#check-back').click()
    expect(public.locator('.wk-card').first).to_have_attribute('data-site', 'a')
    expect(public.locator('.wk-card').first.locator('.wk-current')).to_have_text('当前项目')
    expect(public.locator('.camp-mobile [data-section=check]')).to_have_attribute('href', 'toolbox/launch-checklist/index.html?site=a')
    public.goto(base + 'app.html?site=a#home')
    expect(public.locator('#home-cta')).to_have_attribute('href', 'toolbox/launch-checklist/index.html?site=a')
    public.goto(base + 'app.html#work')
    public.locator('[data-site=b] .wk-next a').click()
    expect(public.locator('#count')).to_have_text('已通过 0 / 6 项')
    public.locator('#tasks [value=https]').check()
    public.goto(base + CHECKLIST + '?site=missing')
    expect(public.locator('#tasks input:disabled')).to_have_count(6)
    expect(public.locator('#check-scope')).to_contain_text('找不到')
    saved = public.evaluate('QuestSave.loadSave()')
    assert saved['sites']['items'][1]['launchChecks'] == {'https': True, 'trust': True}
    assert saved['sites']['items'][0]['launchChecks'] == {'https': True}
    assert saved['kit']['checks'] == {'https': True, 'tags': True} and saved['xp'] == initial
    public.goto(base + CHECKLIST)
    expect(public.locator('#check-scope')).to_contain_text('未归档')
    expect(public.locator('#archive-do')).to_be_disabled()
    public.select_option('#archive-site', 'a')
    public.locator('#archive-do').click()
    expect(public).to_have_url(base + CHECKLIST + '?site=a')
    expect(public.locator('#check-scope')).to_contain_text('甲站')
    public.reload()
    expect(public.locator('#archive-controls')).to_be_hidden()
    archived = public.evaluate('QuestSave.loadSave()')
    assert archived['xp'] == initial and archived['kit']['checks'] == saved['kit']['checks']
    assert archived['sites']['items'][1]['launchChecks'] == {'https': True, 'trust': True, 'tags': True}
    assert archived['sites']['items'][0] == saved['sites']['items'][0]
    assert public.evaluate("""() => {
        const state = QuestSave.loadSave();
        return QuestBoard.archiveLaunchChecks(state, 'b') === state;
    }""")
    print('通过：旧清单必须手选归属，合并不覆盖、不重复归档或结算 XP', flush=True)
    print('通过：两个项目的验收、旧版勾选与 XP 隔离；教程往返、刷新、返回同站及无效链接', flush=True)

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
    server.drop_art = True
    context.add_init_script("try { localStorage.setItem('gefei-quest-sw-test', '1'); } catch {}")
    page = context.new_page()
    page.goto(base, wait_until='domcontentloaded')
    page.wait_for_function('!!navigator.serviceWorker.controller', timeout=30000)
    assert getattr(server, "dropped", False), '未实际模拟装饰文件失败'
    server.drop_art = False
    offline.set()
    context.set_offline(True)
    page.goto(base + 'cases/', wait_until='domcontentloaded')
    page.locator('.field-row').last.click()
    page.locator('.proof-version a').last.click()
    expect(page.locator('#seo-draft')).to_have_value('revision')
    page.goto(base + 'toolbox/', wait_until='domcontentloaded')
    expect(page.locator('.hub-rows a')).to_have_count(3)
    page.goto(base + 'toolbox/keyword-score/', wait_until='domcontentloaded')
    expect(page.locator('#kw-example')).to_be_visible()
    page.goto(base + 'toolbox/seo-preview/', wait_until='domcontentloaded')
    expect(page.locator('#seo-example')).to_be_visible()
    page.goto(base + '?utm_source=test', wait_until='domcontentloaded')
    expect(page.locator('h1.hero-title')).to_have_text('你的英文工具站，可以发布了吗？')
    page.locator('#theme-switcher .nav-theme-btn').click()
    page.locator('#theme-switcher [data-theme-set=pixel]').click()
    check_art(page, 'hero-voyage', 'pixel')
    page.goto(base + 'overview.html', wait_until='domcontentloaded')
    check_art(page, 'hero-voyage', 'pixel')
    page.goto(base + CHECKLIST, wait_until='domcontentloaded')
    expect(page.locator('#tasks input').first).to_be_enabled()
    page.goto(base + CASE, wait_until='domcontentloaded')
    expect(page.locator('.receipt-proof img')).to_be_visible()
    page.wait_for_function("document.querySelector('.receipt-proof img').naturalWidth > 0")
    page.goto(base + 'guides/choose-keyword/?utm_source=test', wait_until='domcontentloaded')
    expect(page.locator('article h1')).to_be_visible()
    page.goto(base + 'index.html?old=1#work', wait_until='domcontentloaded')
    expect(page).to_have_url(base + 'index.html?old=1#work')
    expect(page.locator('.wk')).to_be_visible()
    assert page.evaluate("!window.QUEST_GUIDES_MD && !window.QUEST_RANK && !window.QUEST_COLLECTIONS")
    page.locator('.nav-search').click()
    page.wait_for_function("!!(window.QUEST_GUIDES_MD && window.QUEST_RANK && window.QUEST_COLLECTIONS)")
    page.locator('#search-input').fill('上线清单')
    expect(page.locator('#search-results a[href*="toolbox/launch-checklist"]').first).to_be_visible()
    page.keyboard.press('Escape')
    page.goto(base + 'app.html#guide-station-one-playbook')
    page.wait_for_function("!!window.QUEST_GUIDES_MD")
    expect(page.locator('#panel-guides')).to_contain_text('站一')
    result = page.goto(base + 'guides/missing/', wait_until='domcontentloaded')
    assert result.status == 503, (result.status, result.from_service_worker, page.url)
    offline.clear()
    context.set_offline(False)
    assert page.reload(wait_until='domcontentloaded').status == 404
    context.close()
    print('通过：仅访问首页后断网，仍可打开教程、清单和旧工作台书签；恢复网络后缺页正常返回 404', flush=True)


def check_personal(browser, base):
    ctx = browser.new_context()
    p = ctx.new_page()
    for route in ('me','me-stats','me-accounts','me-ai','changelog'):
        p.goto(base+'app.html#'+route)
        if route == 'me':
            expect(p.locator('#me-settings')).to_contain_text('不会自动同步')
        elif route == 'me-stats':
            expect(p.locator('#stats-body')).to_contain_text('暂无记录')
        elif route == 'me-accounts':
            p.locator('#account-alternatives a').last.click()
            expect(p).to_have_url(base+'app.html#me-analytics')
        elif route == 'me-ai':
            p.get_by_role('link', name='用内置模板建页 →').click()
            expect(p).to_have_url(base+'app.html#war-kit')
        else:
            finder = p.locator('#stats-body .rank-finder input')
            finder.fill('no-such-update-987'); finder.press('Enter')
            expect(p.locator('#stats-body .cl-item')).to_have_count(0)
            p.locator('#stats-body [data-clear-finder]').click()
            expect(p.locator('#stats-body .cl-item').first).to_be_visible()
    assert p.evaluate('QuestApp.get().sites.items.length === 0 && QuestApp.get().done.length === 0')
    ctx.close()
    print('通过：个人设置五页，无账号查看统计、走手动路径和查找更新，不增加项目或学习进度',flush=True)


def check_rank_finder(browser, base):
    with browser.new_context(viewport={'width': 390, 'height': 844}) as context:
        page = context.new_page()
        for slug in ('war-rank', 'war-rank-xianyu', 'war-rank-ai-life'):
            page.goto(base + 'app.html#' + slug)
            form = page.get_by_role('search', name='在当前列表中查找')
            field = form.get_by_role('searchbox')
            grid = page.locator('.rank-grid:visible')
            cards = grid.locator('.rank-card')
            expect(cards.first).to_be_visible()
            total = cards.count()
            title = cards.first.locator('h3').inner_text()
            field.fill(title)
            field.press('Enter')
            expect(cards).to_have_count(1)
            expect(cards.first.locator('h3')).to_have_text(title)
            page.locator('.rank-card:visible [data-rank-detail]').first.click()
            expect(page.locator('#rank-detail-title')).to_have_text(title)
            page.keyboard.press('Escape')
            field.fill('no-such-entry-fixture')
            field.press('Enter')
            expect(form.get_by_role('status')).to_contain_text(f'显示 0 / {total} 条')
            form.get_by_role('button', name='清除筛选').click()
            expect(cards).to_have_count(total)
            expect(field).to_be_focused()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    print('通过：三个榜单入口的精确查找、详情、无结果恢复、键盘焦点与手机宽度', flush=True)


def check_info_finders(browser, base):
    with browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block') as context:
        page = context.new_page()
        for slug, selector in [('war-rank-agent', '.rank-grid .rank-card'),
                               ('war-rank-ai-wool', '.rank-grid .rank-card'),
                               ('war-rank-opc', '#opc-archive-slot .opc-card'),
                               ('war-tools', '.rank-grid .gf-card')]:
            page.goto(base + 'app.html#' + slug)
            form = page.get_by_role('search', name='在当前列表中查找')
            box = form.get_by_role('searchbox')
            cards = page.locator('.tab-panel:not([hidden])').locator(selector)
            expect(cards.first).to_be_visible()
            # 四个栏目均可先显示内嵌快照，等当前期次完成替换后再交互。
            import json
            folder = {'war-rank-opc': 'opc-briefs', 'war-tools': 'github-finds',
                      'war-rank-agent': 'agent-money', 'war-rank-ai-wool': 'ai-wool'}[slug]
            pack = json.loads((ROOT / 'data' / folder / 'latest.json').read_text())
            expect(form.get_by_role('status')).to_contain_text(pack['updated'])
            expect(cards).to_have_count(len(pack['items']))
            total = cards.count()
            title = cards.first.locator('h3').inner_text()
            box.fill(title)
            box.press('Enter')
            expect(cards.first.locator('h3')).to_have_text(title)
            box.fill('no-such-info-entry')
            box.press('Enter')
            expect(cards).to_have_count(0)
            expect(form.get_by_role('status')).to_contain_text(f'0 / {total}')
            form.get_by_role('button', name='清除筛选').click()
            expect(cards).to_have_count(total)
            expect(box).to_be_focused()
        page.goto(base + 'app.html#pm')
        box = page.get_by_role('searchbox', name='查找条目')
        title = page.evaluate('QUEST_PLATFORMS.PLATFORMS[0].name')
        box.fill(title)
        box.press('Enter')
        page.locator('.pm-find-results').get_by_role('link', name=title, exact=True).first.click()
        expect(page.locator('#pm-detail-title')).to_have_text(title)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    print('通过：四个资讯列表查找和恢复、平台目录查找并直达详情', flush=True)


def check_learning_return(browser, base):
    with browser.new_context(viewport={'width': 390, 'height': 844}) as ctx:
        page = ctx.new_page()
        page.goto(base + 'app.html?site=demo#path')
        islands = page.locator('.map-scroll button')
        expect(islands.first).to_contain_text('0 /')
        islands.nth(1).click()
        expect(page.locator('#map-tip')).to_contain_text('未解锁')
        islands.first.click()
        card = page.locator('.quest-card').filter(has=page.locator('[data-quest="q-p-02"]'))
        card.locator('summary').click()
        # 阅读行为不得改变完成项和经验；读取时保留外层项目参数。
        before = page.evaluate('JSON.stringify([QuestApp.get().done, QuestApp.get().xp])')
        card.get_by_role('link', name='查阅《完整主线说明》').click()
        page.reload()
        back = page.get_by_role('link', name='返回任务：选定你的职业牌')
        expect(back.first).to_be_visible()
        page.locator('.doc-end a[href^="#guides"]').click()
        page.locator('.guide-card[href^="#guide-station-one-playbook"]').click()
        back.first.click()
        expect(card.locator('summary')).to_be_focused()
        expect(card.locator('details')).to_have_attribute('open', '')
        assert '?site=demo#path-quests?task=q-p-02' in page.url
        assert before == page.evaluate('JSON.stringify([QuestApp.get().done, QuestApp.get().xp])')
        # 普通书签、无效任务、尚未解锁的任务不能凭空获得“返回任务”入口。
        locked = page.evaluate("QuestData.getQuestsByChapter('ch-stage1')[0].id")
        for suffix in ('', '?task=unknown', '?task=' + locked):
            page.goto(base + 'app.html#guide-full-method-playbook' + suffix)
            expect(page.locator('#panel-guides .doc-meta')).to_be_visible()
            expect(page.locator('#panel-guides .learn-return')).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    print('通过：章节状态、任务查手册、刷新与跨手册返回、无效及锁定任务、阅读不结算 XP', flush=True)


def check_reference_lookup(browser, base):
    with browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block') as ctx:
        page = ctx.new_page()
        page.goto(base + 'app.html#path-quests?task=q-p-02')
        task = page.locator('.quest-card').filter(has=page.locator('[data-quest="q-p-02"]'))
        before = page.evaluate('JSON.stringify([QuestApp.get().done, QuestApp.get().xp])')
        task.get_by_role('link', name='去资源目录找资料').click()
        form = page.get_by_role('search', name='在当前列表中查找')
        field = form.get_by_role('searchbox')
        field.fill('同路人方法')
        field.press('Enter')
        results = page.locator('.directory-matches')
        results.get_by_role('link', name='同路人方法', exact=True).click()
        expect(page).to_have_url(base + 'app.html#lib-peers?task=q-p-02')
        name = page.evaluate('QuestData.PEER_METHODS.slice(-1)[0].name')
        search = page.locator('#res-search')
        search.fill(name)
        expect(page.locator('#res-results h4', has_text=name).first).to_be_visible()
        expect(page.locator('#res-count')).to_contain_text(name)
        search.fill('nonexistent-resource-fixture')
        expect(page.locator('#lib-empty')).to_be_visible()
        page.get_by_role('button', name='清除筛选').click()
        expect(page).to_have_url(base + 'app.html#lib?task=q-p-02')
        expect(search).to_be_focused()
        page.reload()
        page.locator('#workspace-route .learn-return').click()
        expect(task.locator('summary')).to_be_focused()
        assert before == page.evaluate('JSON.stringify([QuestApp.get().done, QuestApp.get().xp])')
        # 旧资讯即便是唯一命中，也不能重标为最新。
        import json
        pack = {'updated':'2026-12-09','items':[
            {'date':'2026-12-09','title':'新资料','source_url':'https://example.org/new'},
            {'date':'2026-12-01','title':'历史资料','source_name':'旧来源','source_url':'https://example.org/old'}]}
        page.route('**/data/geo-seo/latest.json', lambda r:r.fulfill(content_type='application/json', body=json.dumps(pack)))
        page.goto(base + 'app.html#geo-seo')
        expect(form.get_by_role('status')).to_contain_text(pack['updated'])
        field.fill('旧来源')
        field.press('Enter')
        expect(page.locator('#geo-seo-history h3')).to_have_text('历史资料')
        expect(page.locator('#geo-seo-latest')).to_have_count(0)
        expect(page.locator('#geo-seo-history a')).to_have_attribute('href','https://example.org/old')
        form.get_by_role('button',name='清除筛选').click()
        expect(page.locator('#geo-seo-latest h3')).to_have_text('新资料')
        expect(page.locator('#workspace-route .learn-return')).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    print('通过：搜索目录子入口、跨分页查资源、清除分类后回原任务、按来源查历史资讯', flush=True)


def check_day_resume(browser, base):
    with browser.new_context(viewport={'width': 390, 'height': 844}) as ctx:
        page = ctx.new_page()
        page.goto(base + 'app.html#war')
        resume = page.locator('#war-resume')
        expect(resume).to_be_visible()
        before = page.evaluate('JSON.stringify([QuestApp.get().xp,QuestApp.get().done])')
        resume.click()
        expect(page.locator('.war-day-today h3')).to_be_focused()
        assert page.evaluate('JSON.stringify([QuestApp.get().xp,QuestApp.get().done])') == before
        page.goto(base + 'app.html#war-s2')
        expect(resume).to_contain_text('预览')
        assert page.locator('.war-days input:enabled').count() == 0
        page.evaluate("QuestApp.update(s => { s.done = QuestData.QUESTS.map(q => q.id); return s; })")
        page.reload()
        expect(page.locator('.war-complete')).to_be_visible()
        expect(page.locator('.war-day-today')).to_have_count(0)
        expect(resume).to_have_count(0)
    print('通过：七天日程定位未完成日，锁定阶段只预览，完成后不再标记当前日', flush=True)


def check_missing_metrics(browser, base):
    with browser.new_context(service_workers='block') as context:
        page = context.new_page()
        page.goto(base + 'app.html#me-analytics')
        page.locator('#imp-text').fill('Date,Clicks,Impressions\n2026-10-01,0,10\n2026-10-02,0,N/A')
        page.locator('#imp-form button[type=submit]').click()
        stats = page.locator('#an-view .stat')
        expect(stats.filter(has_text='点击 合计').locator('b')).to_have_text('0')
        expect(stats.filter(has_text='曝光 合计').locator('b')).to_have_text('未提供')
        expect(stats.filter(has_text='平均排名').locator('b')).to_have_text('未提供')
        values = page.evaluate("""() => {
          const ds = QuestApp.get().imports.at(-1);
          const site = {id:'fixture', logs:[{month:'2026-10',imp:81,usd:7}]};
          QuestWorkbench.syncToSite({sites:{items:[site]}}, ds, site.id);
          return [ds.rows[1].v.imp, site.logs[0].imp, site.logs[0].clicks, site.logs[0].usd];
        }""")
        assert values == [None, 81, 0, 7], values
    print('通过：CSV 缺失列、不可用值和真实零值；不完整月份不覆盖已有指标', flush=True)


def check_release_safety(browser, base):
    import json
    from zipfile import ZipFile
    from xml.etree import ElementTree
    context = browser.new_context()
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    for entry in ('index.html','app.html'):
        page.goto(base + entry + '#home')
        expect(page.locator('#panel-home .gap-card-slot')).to_have_count(0)
        page.locator('#panel-home a[href="#start"]').click()
        expect(page.locator('#panel-start .gap-card-slot details.gap-card')).to_have_count(1)
        page.locator('#start-tab-learn').press('ArrowRight')
        expect(page.locator('#start-tab-do')).to_have_attribute('aria-selected','true')
        page.locator('#start-practice').click()
        for name in ('gap', 'intent', 'xy-offer'):
            expect(page.locator(f'#panel-start .{name}-card-slot details.{name}-card')).to_be_visible()
        page.goto(base + entry + '#home')
    expect(page.locator('#home-cta')).to_have_text('免费开始自查')
    page.evaluate("""() => QuestApp.update(s => { s.sites.items=[
      {id:'a',name:'甲站',kw:'planner',candidates:[{word:'planner'}],status:'筹备',logs:[],pageDraft:{intro:'Plan a week'}},
      {id:'b',name:'乙站',logs:[],status:'筹备'}]; return s; })""")
    tab = context.new_page()
    tab.goto(base + 'app.html#work')
    page.goto(base + 'app.html?site=a#work-review')
    did = page.locator('#project-step [name=did]')
    nxt = page.locator('#project-step [name=next]')
    did.fill('本页草稿')
    nxt.fill('下周行动')
    tab.evaluate("() => QuestApp.update(s=>{s.notes.audit='other';return s})")
    page.wait_for_function("QuestApp.get().notes.audit === 'other'")
    expect(nxt).to_be_focused()
    expect(did).to_have_value('本页草稿')
    save = page.locator('#project-step form button')
    def change_remote(text):
        tab.evaluate("""text => QuestApp.update(s=>{s.sites.items[0].weeklyNotes=[
          {week:QuestWork.currentWeek(),did:text,next:'另一版本'}];return s})""",text)
        expect(page.locator('[data-load-remote]')).to_be_visible()
    change_remote('异地更新')
    page.once('dialog',lambda d:d.dismiss())
    save.click()
    expect(did).to_have_value('本页草稿')
    assert page.evaluate('QuestSave.loadSave().sites.items[0].weeklyNotes[0].did') == '异地更新'
    page.once('dialog', lambda d:d.accept())
    save.click()
    expect(page.locator('#project-step [role=status]')).to_contain_text('已保存')
    assert page.evaluate('QuestSave.loadSave().sites.items[0].weeklyNotes[0].did') == '本页草稿'
    did.fill('尚未提交')
    change_remote('另一页定稿')
    page.once('dialog',lambda d:d.accept())
    page.locator('[data-load-remote]').click()
    expect(did).to_have_value('另一页定稿')
    tab.close()
    print('通过 A1：跨页不丢文字和焦点；冲突可取消、保留本稿、载入另页版本',flush=True)

    page.goto(base + 'app.html#me')
    file = page.locator('#set-import-file')
    backup = page.evaluate('QuestSave.getDefaultSave()')
    def upload(obj):
        file.set_input_files(dict(name='backup.json',mimeType='application/json',buffer=json.dumps(obj).encode()))
        page.wait_for_function("!document.querySelector('#set-import-file').value")
    def count():
        return page.evaluate('QuestSave.loadSave().sites.items.length')
    def act(decision):
        def respond(d):
            messages.append(d.message)
            getattr(d,decision)()
        page.once('dialog',respond)
    messages = []
    act('dismiss'); upload(backup)
    assert count()==2 and '2 → 0' in messages[-1]
    upload({**backup,'sites':{'items':[None]}})
    assert count()==2 and len(messages)==1
    page.evaluate("""() => {const old=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){
      if(k===window.blockKey)throw new DOMException('test','QuotaExceededError');return old.call(this,k,v);}}""")
    for key in (SAVE + ':before-import', SAVE):
        page.evaluate('k=>{window.blockKey=k}',key)
        act('accept'); upload(backup)
        assert count()==2
    page.evaluate("window.blockKey=''")
    act('accept'); upload(backup)
    assert count()==0
    act('accept')
    page.locator('#set-recover').evaluate('button => button.click()')
    assert count()==2
    print('通过 A2：2 站→0 站的差异、取消、格式错误、两处写入失败、导入及还原',flush=True)

    page.goto(base + 'app.html?site=missing#work')
    expect(page.locator('.wk [role=status]')).to_contain_text('重新选择')
    expect(page.locator('.wk-week a')).to_have_count(0)
    page.locator('#wk-project').select_option('b')
    expect(page.locator('.wk-card').first).to_have_attribute('data-site','b')
    expect(page.locator('.wk-week a')).to_have_attribute('href','app.html?site=b#work-review')
    page.locator('#wk-project').select_option('a')
    page.locator('.wk-week a').click()
    expect(page.locator('#project-step [name=did]')).to_have_value('另一页定稿')
    page.goto(base + 'app.html?site=a#war-keywords')
    expect(page.locator('[data-remove]').first).to_be_disabled()
    page.locator('.camp-sections [data-section=learn]').click()
    expect(page.locator('#overview-scope')).to_contain_text('甲站')
    page.locator('main a[href*="first-preview"]').first.click()
    expect(page.locator('#guide-scope')).to_contain_text('甲站')
    page.locator('article .actions a').click()
    expect(page).to_have_url(base+'app.html?site=a#war-kit')
    print('通过 A3：从项目经教程总览和新教程进入同一项目生成器',flush=True)

    expect(page.locator('#project-release')).to_have_count(0)
    template = page.locator('#project-zip')
    expect(page.locator('#project-zip')).to_be_enabled()
    for invalid in ('', 'https://yourbrand.example/', 'https://u:p@my-site.org/'):
        page.locator('#project-step [name=domain]').fill(invalid)
        expect(page.locator('#project-step [role=status]')).to_contain_text('仅供练习')
    for address in ('https://my-site.org/', 'https://my-site.org/Planner/'):
        page.locator('#project-step [name=domain]').fill(address.rstrip('/'))
        with page.expect_download() as pending:
            template.click()
        with ZipFile(pending.value.path()) as archive:
            html = archive.read('index.html').decode()
            assert f'rel="canonical" href="{address}"' in html
            assert 'Sitemap: '+address+'sitemap.xml' in archive.read('robots.txt').decode()
            assert ElementTree.fromstring(archive.read('sitemap.xml')).find('.//{*}loc').text == address
    assert not errors,errors
    context.close()
    print('通过 A4：模板包提示示例域名，解压验证根域及子目录的三个文件',flush=True)


def check_server_config(tmp):
    """Run the generated command in isolation, with no inherited payment or AI settings."""
    import json
    import subprocess
    folder=Path(tmp)
    site=json.loads((folder/'private/catalog.json').read_text())
    assert set(site['modules'])=={f.name for f in folder.glob('*.mjs')}
    assert all(name in (folder/'Dockerfile').read_text() for name in site['modules'])
    assert 'server.mjs --check' in (folder/'README.txt').read_text()
    env={'PAYMENT_MODE':'sandbox','DATA_DIR':'./preflight-data','PORT':'3000'}
    def check(ok,*expected):
        (folder/'.env').write_text(''.join(k+'='+v+'\n' for k,v in env.items()))
        r=subprocess.run(['node','--env-file=.env','server.mjs','--check'],cwd=tmp,env={'PATH':os.environ['PATH']},
                         timeout=8,capture_output=True,text=True)
        text=r.stdout+r.stderr
        assert r.returncode==(0 if ok else 1) and all(x in text for x in expected),text
        assert 'never-print-this' not in text and 'Listening on' not in text
        assert not (folder/'preflight-data').exists()
    if site.get('admin'):
        check(False,'ADMIN_PASSWORD')
        env['ADMIN_PASSWORD']='local-never-print-this'
    if site['products']:
        check(False,'STRIPE_SECRET_KEY','PAYPAL_CLIENT_ID')
        env.update(STRIPE_SECRET_KEY='sk_test_never-print-this',STRIPE_WEBHOOK_SECRET='fixture',PAYPAL_CLIENT_ID='fixture',
                   PAYPAL_CLIENT_SECRET='fixture',PAYPAL_MERCHANT_ID='fixture',PAYPAL_WEBHOOK_ID='fixture')
    if any(p.get('asset') for p in site['products']):
        check(False,'DOWNLOAD_DIR','MAIL_TEST_TO','PAYPAL_PLAN_GUIDE')
        env.update(DOWNLOAD_DIR='./sample-content',RESEND_API_KEY='fixture',MAIL_FROM='sender@my-site.org',
                   MAIL_TEST_TO='test@my-site.org',PAYPAL_PLAN_GUIDE='P-'+'A'*24)
        check(False,'course-v1.zip')
        (folder/'sample-content').mkdir()
        (folder/'sample-content/course-v1.zip').write_bytes(b'fixture')
    elif site.get('admin',{}).get('resend'):
        env.update(RESEND_API_KEY='fixture',MAIL_FROM='sender@my-site.org',MAIL_TEST_TO='test@my-site.org')
    check(True,'本机启动检查通过','沙盒配置')
    if 'STRIPE_SECRET_KEY' in env:
        env['PAYMENT_MODE']='live'
        check(False,'不匹配')
        env['PAYMENT_MODE']='sandbox'
    target=folder/('admin.mjs' if site.get('admin') else 'public/index.html')
    original=target.read_bytes()
    target.write_bytes(b'')
    try:
        check(False,target.name)
    finally:
        target.write_bytes(original)
    check(True,'本机启动检查通过')
    print('通过后台包只读检查、配置缺失、模块和附件校验、沙盒模式与私密信息保护',flush=True)


def check_store_browser(browser, tmp, out, admin=False):
    import http.client
    import json
    import subprocess
    from urllib.parse import urlsplit
    origin = 'https://shop.my-site.org'
    store = origin+'/Tools/_store/'
    def start():
        env=os.environ.copy()
        if admin:
            env['ADMIN_PASSWORD']='example-admin-local-only'
        args=['node',str(ROOT/'tools/check-delivery.mjs'),'--browser']
        if admin=='ops':
            args.append('--ops')
        return subprocess.Popen(args,
                                stdout=subprocess.PIPE,text=True,cwd=tmp,env=env)
    proc = start()
    try:
        port = int(proc.stdout.readline())
        def local_store(route):
            req = route.request
            path = req.url[len(origin):]
            conn = http.client.HTTPConnection('127.0.0.1',port,timeout=5)
            try:
                conn.request(req.method,path,body=req.post_data_buffer,headers=req.all_headers())
                result = conn.getresponse()
                headers = {k.lower():v for k,v in result.getheaders()}
                body = result.read()
                if result.status==303 and (path in ('/Tools/_store/admin/tasks','/Tools/_store/admin/portfolio') or (admin=='ops' and path=='/Tools/_store/admin')):
                    # Chromium may bypass request interception on the next hop of a synthetic 303.
                    # Start a fresh navigation to the exact local target so the test stays isolated.
                    from html import escape
                    dest=headers['location']
                    cookies={}
                    if path=='/Tools/_store/admin':
                        assert dest==path
                        cookies['set-cookie']=headers['set-cookie']
                    else:
                        assert dest.startswith(path+'?')
                    route.fulfill(status=200,headers=cookies,content_type='text/html',body=f'<meta http-equiv="refresh" content="0;url={escape(dest)}">')
                elif req.method == 'POST' and '/product/' in path:
                    # Replace only the third-party checkout hop. Keep cookie and origin checks real.
                    assert result.status == 303, body
                    assert headers['location'].startswith('https://checkout.stripe.com/test/')
                    receipt = store+'order/'+headers['location'].split('/')[-1]
                    route.fulfill(status=200,content_type='text/html',body=f'<a href="{receipt}">Return to site</a>')
                else:
                    route.fulfill(status=result.status,headers=headers,body=body)
            finally:
                conn.close()
        if admin=='ops':
            with browser.new_context(viewport={'width':1200,'height':900}) as ctx:
                ctx.route('**/*',lambda r: local_store(r) if r.request.url.startswith(origin+'/') else r.abort())
                page=ctx.new_page()
                page.set_default_timeout(5000)
                page.goto(store+'admin')
                page.fill('[name=password]','example-admin-local-only')
                page.click('button')
                page.click('nav a[href$="/revenue"]')
                expect(page.locator('body')).to_contain_text('USD 46.50')
                if out:
                    page.screenshot(path=Path(out)/'operations-income.png',full_page=True)
                page.set_viewport_size({'width':390,'height':844})
                for section in ('analytics','insights','tasks','coupons','levels','income','revenue','orders'):
                    assert page.goto(store+'admin/'+section).status==200
                    page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),section
                assert page.locator('button[value=refund]').count()==2
                assert page.locator('[name=amount]').count()==2
                page.goto(store+'admin/income')
                expect(page.locator('button[value=sync]')).to_have_count(2)
                if out:
                    page.set_viewport_size({'width':1100,'height':583})
                    page.screenshot(path=Path(out)/'api-sync.png')
                page.goto(store+'admin/analytics')
                expect(page.locator('body')).to_contain_text('50.00%')
                expect(page.locator('body')).to_contain_text('json formatter')
                expect(page.locator('button[value=sync]')).to_have_count(2)
                if out:
                    page.set_viewport_size({'width':1100,'height':580})
                    page.screenshot(path=Path(out)/'analytics-dashboard.png',clip={'x':0,'y':0,'width':1100,'height':506})
                    for title,filename in [('Google Analytics 4','ga4'),('Search Console','keywords')]:
                        page.get_by_role('heading',name=title).evaluate('el=>scrollTo(0,el.offsetTop-20)')
                        page.screenshot(path=Path(out)/(filename+'.png'),clip={'x':0,'y':0,'width':1100,'height':480 if filename=='ga4' else 570})
                page.goto(store+'admin/insights')
                expect(page.locator('[data-tool-rank]').first).to_have_attribute('data-tool-rank','json')
                expect(page.locator('body')).to_contain_text('JSON Studio')
                if out:
                    page.set_viewport_size({'width':1160,'height':944})
                    page.screenshot(path=Path(out)/'insights.png',clip={'x':0,'y':0,'width':1160,'height':810})
                    page.locator('#tools').evaluate('el=>scrollTo(0,el.offsetTop-12)')
                    page.screenshot(path=Path(out)/'tool-priority.png',clip={'x':0,'y':0,'width':1160,'height':748})
                    page.set_viewport_size({'width':1160,'height':566})
                    page.locator('#queries').evaluate('el=>scrollTo(0,el.offsetTop-15)')
                    page.screenshot(path=Path(out)/'opportunities.png',clip={'x':0,'y':25,'width':1160,'height':419})
                page.goto(store+'admin/tasks')
                expect(page.locator('[data-task=todo]')).to_have_count(3)
                if out:
                    page.set_viewport_size({'width':1160,'height':944})
                    page.screenshot(path=Path(out)/'tasks.png',clip={'x':0,'y':0,'width':1160,'height':810})
                page.click('a[href$="?reports=1"]')
                expect(page.locator('input[type=checkbox]:checked')).to_have_count(0)
                page.locator('form').filter(has=page.locator('input[value=daily]')).locator('button').click()
                expect(page.locator('body')).to_contain_text('json formatter')
                expect(page.locator('body')).to_contain_text('JSON Studio 24 次')
                expect(page.locator('body')).to_contain_text('暂无发送记录')
                expect(page.locator('body')).to_contain_text('6.1 → 3.6 · 提升 2.5 位')
                expect(page.locator('body')).to_contain_text('40 → 24 · 下降 16')
                page.check('[name=consent]')
                page.click('[value=reportAnalyze]')
                expect(page.locator('body')).to_contain_text('检查 JSON 格式化的首次操作')
                expect(page.locator('[value=reportTask]')).to_have_count(2)
                if out:
                    page.get_by_role('heading',name='环比分析 · 日报').evaluate('el=>scrollTo(0,el.offsetTop-15)')
                    page.screenshot(path=Path(out)/'ai-report.png')
                report_url=page.url
                page.check('[name=weekly]')
                page.click('[value=reportConfig]')
                expect(page.locator('body')).to_contain_text('每天 09:00 UTC')
                expect(page.locator('[name=weekly]')).to_be_checked()
                if out:
                    page.screenshot(path=Path(out)/'reports.png',full_page=True)
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.set_viewport_size({'width':1160,'height':944})
                page.goto(store+'admin/tasks')
                page.click('a[href$="?automation=1"]')
                for name in ('analysis','drafts','schedule','review','rollback'):
                    expect(page.locator('[name='+name+']')).not_to_be_checked()
                for name in ('analysis','schedule','review','rollback'):
                    page.check('[name='+name+']')
                page.click('[value=autoConfig]')
                expect(page.locator('body')).to_contain_text('下次运行')
                if out:
                    page.screenshot(path=Path(out)/'automation.png',full_page=True)
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.goto(store+'admin/tasks')
                page.locator('[data-task=todo]').filter(has_text='改善操作流程').locator('[value=start]').click()
                page.fill('[data-task=doing] textarea','添加了 JSON 示例，验证手机操作。')
                page.click('[value=launch]')
                expect(page.locator('[data-task=watch]')).to_contain_text('5.4 → —')
                expect(page.locator('[data-task=watch]')).to_contain_text('24 → —')
                expect(page.locator('textarea')).to_have_value('添加了 JSON 示例，验证手机操作。')
                if out:
                    page.screenshot(path=Path(out)/'watch.png',full_page=True)
                page.set_viewport_size({'width':390,'height':844})
                page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                public=ctx.new_page()
                qr_url=origin+'/Tools/qr-code-generator/'
                original=public.goto(qr_url).text()
                page.goto(store+'admin/tasks')
                qr=page.locator('[data-task=todo]').filter(has_text='补充教程')
                qr.locator('[value=seoGenerate]').click()
                expect(page.locator('[data-preview=after]')).to_contain_text('How to Create and Download')
                expect(page.locator('[data-preview=after]')).to_contain_text('How do I check a printed QR code?')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                assert public.goto(qr_url).text()==original
                expect(page.locator('[data-publish]')).to_have_attribute('value','seoPublish')
                if out:
                    page.set_viewport_size({'width':1160,'height':1024})
                    page.screenshot(path=Path(out)/'seo-preview.png',full_page=True)
                page.click('[data-publish]')
                assert not page.locator('[name=confirm]').evaluate('e=>e.checkValidity()')
                page.click('a[href*="edit=1"]')
                title='Create QR Codes & Download PNG'
                page.fill('[name=title]',title)
                page.fill('[name=a0]','Scan to verify </script><b> before printing.')
                page.click('[value=seoEdit]')
                expect(page.locator('[data-preview=after]')).to_contain_text(title)
                assert public.goto(qr_url).text()==original
                page.check('[name=confirm]')
                page.click('[data-publish]')
                expect(page.locator('[data-version]')).to_have_count(1)
                if out:
                    page.screenshot(path=Path(out)/'seo-history.png',clip={'x':0,'y':0,'width':1160,'height':800})
                public.goto(qr_url+'index.html')
                assert public.title()==title
                assert public.locator('meta[property="og:title"]').get_attribute('content')==title
                schema=json.loads(public.locator('script[type="application/ld+json"]').text_content())['@graph']
                assert schema[0]['description']==public.locator('meta[name=description]').get_attribute('content')==public.locator('main .intro').text_content()
                assert schema[-1]['mainEntity'][0]['acceptedAnswer']['text']==public.locator('.faq p').first.text_content()=='Scan to verify </script><b> before printing.'
                page.click('[value=seoRestore]')
                expect(page.locator('[data-preview=before]')).to_contain_text(title)
                page.check('[name=confirm]')
                page.click('[data-publish]')
                expect(page.locator('[data-version]')).to_have_count(2)
                assert public.goto(qr_url).text()==original
                public.close()
                print('通过：任务生成 SEO、手机对比与编辑、确认发布、结构化数据、回滚恢复和版本记录',flush=True)
                page.goto(origin+'/Tools/json-formatter/')
                expect(page.locator('#analytics-choice')).to_be_visible()
                with page.expect_response(store+'visit') as consent:
                    page.click('[data-allow]')
                assert consent.value.status==204
                assert not page.evaluate('window.dataLayer')
                page.fill('#json','{"private":"input"}')
                with page.expect_response(store+'visit') as used:
                    page.click('#format')
                assert used.value.status==204 and used.value.request.post_data=='use:json'
                page.click('#analytics-settings')
                with page.expect_response(store+'visit') as revoked:
                    page.click('[data-decline]')
                assert revoked.value.status==204
                page.goto(store+'admin/analytics')
                expect(page.locator('body')).to_contain_text('50.00%')
                page.goto(store+'admin/insights')
                expect(page.locator('[data-tool-rank=json]')).to_contain_text('收入转化 1/1')
                page.goto(store+'admin/tasks?state=archived')
                page.click('[value=restore]')
                expect(page.locator('[data-task=doing]')).to_have_count(1)
                page.click('a[href$="?ai=1"]')
                for name,needs in [('qr','需要打印前的扫码检查方法'),('json','如何排查多余的逗号')]:
                    row=page.locator('[data-ai-task='+name+']')
                    row.locator('[name=selected]').check()
                    row.locator('textarea').fill(needs)
                page.check('[name=consent]')
                if out:
                    page.screenshot(path=Path(out)/'ai-start.png',full_page=True)
                page.click('[value=aiGenerate]')
                expect(page.locator('[data-ai-state]')).to_have_count(2)
                if page.locator('[data-ai-state=running],[data-ai-state=queued]').count():
                    page.reload()
                assert not page.locator('[data-ai-state=failed]').count(),page.locator('[data-ai-state=failed]').all_inner_texts()
                expect(page.locator('[data-ai-state=review]')).to_have_count(2)
                assert 'private-key-local-only' not in page.content()
                for index in range(2):
                    page.locator('[data-ai-state=review] a').first.click()
                    expect(page.locator('[data-preview=after]')).to_have_count(1)
                    assert not page.locator('[data-publish]').count()
                    if out and index==1:
                        page.screenshot(path=Path(out)/'ai-preview.png',full_page=True)
                    page.click('[value=aiApprove]')
                    expect(page.locator('[data-ai-state=approved]')).to_have_count(index+1)
                for box in page.locator('[name=publish]').all():
                    box.check()
                page.check('[name=confirm]')
                if out:
                    page.screenshot(path=Path(out)/'ai-batch.png',full_page=True)
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                import datetime
                page.locator('details').filter(has_text='改为预约发布').locator('summary').click()
                at=datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=2)
                page.fill('[name=publishAt]',at.strftime('%Y-%m-%dT%H:%M'))
                page.click('[value=autoSchedule]')
                expect(page.locator('[data-post=pending]')).to_have_count(1)
                if out:
                    page.set_viewport_size({'width':1160,'height':850})
                    page.locator('#queue').evaluate('el=>scrollTo(0,el.offsetTop-15)')
                    page.screenshot(path=Path(out)/'schedule.png',clip={'x':0,'y':0,'width':1160,'height':650})
                page.click('[value=autoCancel]')
                expect(page.locator('[data-post=cancelled]')).to_have_count(1)
                page.goto(store+'admin/tasks?ai=1')
                page.locator('a[href*="?batch="]').first.click()
                for box in page.locator('[name=publish]').all():
                    box.check()
                page.check('[name=confirm]')
                page.click('[value=aiPublish]')
                expect(page.locator('[data-ai-state=published]')).to_have_count(2)
                page.goto(origin+'/Tools/json-formatter/')
                assert page.title()=='Format JSON Online and Check for Syntax Errors'
                page.goto(qr_url)
                assert page.title()=='Make a QR Code for Print and Download a PNG'
                page.goto(store+'admin/tasks?history=qr')
                page.locator('[value=seoRestore]').first.click()
                page.check('[name=confirm]')
                page.click('[data-publish]')
                expect(page.locator('[data-version]')).to_have_count(4)
                assert page.goto(qr_url).text()==original
                page.goto(origin+'/Tools/json-formatter/')
                assert page.title()=='Format JSON Online and Check for Syntax Errors'
                page.goto(report_url)
                page.locator('[value=reportTask]').first.click()
                page.locator('a[href*="?focus="]').first.click()
                expect(page.locator('[data-task=todo]')).to_contain_text('检查 JSON 格式化的首次操作')
                page.click('[value=start]')
                expect(page.locator('[data-task=doing]')).to_contain_text('AI 运营建议')
                page.locator('[data-task=doing] a').filter(has_text='查看来源报告').click()
                expect(page.locator('body')).to_contain_text('可能原因')
                page.click('a[href$="?plan=1"]')
                expect(page.locator('input[type=checkbox]:checked')).to_have_count(0)
                expect(page.locator('body')).to_contain_text('当前已关闭')
                for k in ('enabled','daily','weekly','tracking','roi','costs','timer','meter'):
                    page.check('[name='+k+']')
                page.click('[value=planConfig]')
                expect(page.locator('body')).to_contain_text('今日计划')
                expect(page.locator('body')).to_contain_text('本周计划')
                airow=page.locator('[data-priority]').filter(has_text='检查 JSON 格式化')
                airow.locator('a').click()
                page.get_by_text('查看依据与调整预估').click()
                page.fill('[name=traffic]','35')
                page.fill('[name=income]','60.50')
                page.fill('[name=effort]','45')
                page.fill('[name=extra]','5')
                page.click('[value=planEstimate]')
                expect(page.locator('body')).to_contain_text('成本 USD 27.50')
                page.click('a[href$="?plan=1"]')
                page.click('[value=planRebuild]')
                expect(page.locator('[data-priority]').first).to_contain_text('检查 JSON 格式化')
                page.set_viewport_size({'width':390,'height':844})
                page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.reload()
                if out:
                    page.set_viewport_size({'width':1160,'height':980})
                    page.screenshot(path=Path(out)/'planner.png',full_page=True)
                page.locator('[data-priority]').first.locator('a').click()
                page.locator('summary').filter(has_text='任务账本').click()
                page.click('[value=planTimer]')
                expect(page.locator('body')).to_contain_text('计时中')
                page.locator('summary').filter(has_text='任务账本').click()
                page.fill('[name=label]','外包校对')
                page.fill('[name=amount]','12.50')
                page.click('[value=planExpense]')
                expect(page.locator('body')).to_contain_text('外包校对')
                page.click('[value=launch]')
                focus=page.locator('[data-task=watch]').filter(has_text='检查 JSON 格式化')
                expect(focus).to_contain_text('预估与实绩')
                focus.get_by_text('登记实际成本').click()
                focus.locator('[name=actual]').fill('20.25')
                focus.locator('[value=planActual]').click()
                expect(page.locator('body')).to_contain_text('实际成本 USD 20.25')
                page.locator('a[href$="?plan=1"]').first.click()
                expect(page.locator('body')).to_contain_text('仅本地复盘')
                page.click('a[href*="returns=1"]')
                expect(page.locator('body')).to_contain_text('等待 28 天观察期')
                expect(page.locator('body')).to_contain_text('实际成本 USD 20.25')
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if out:
                    page.screenshot(path=Path(out)/'roi.png',full_page=True)
                # Add two completed observations only in this temporary, exported sandbox.
                import sqlite3, time
                data=sqlite3.connect(Path(tmp)/'browser-orders/sandbox.sqlite')
                scope,seed,estimate=data.execute('SELECT t.scope,t.seed,r.estimate FROM optimization_tasks t JOIN planner_results r ON r.task=t.id').fetchone()
                for n,ago in enumerate((60,120)):
                    title=('简化示例输入','改善错误提示')[n]
                    item=dict(json.loads(seed),goal=title)
                    entry=dict(json.loads(estimate),base=5000,volume=100)
                    result={'ga4':{'views':160},'conversion':{'amounts':{'USD':11000}}}
                    launched=int(time.time()*1000)-ago*86400000
                    key=str(n+1)*64
                    data.execute("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,baseline,result) VALUES(?,?,?,'done',?,?,?,'{}',?)",
                                 (key,scope,json.dumps(item),launched,launched,launched,json.dumps(result)))
                    data.execute("INSERT INTO planner_results VALUES(?,?,?,?,NULL,4000)",(scope,key,launched,json.dumps(entry)))
                pending=dict(json.loads(seed),goal='补充手机端输入示例')
                data.execute("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated) VALUES(?,?,?,'todo',?,?)",
                             ('3'*64,scope,json.dumps(pending),launched,launched))
                data.commit()
                data.close()
                page.reload()
                expect(page.locator('body')).to_contain_text('ROI +50%')
                if out:
                    page.set_viewport_size({'width':1080,'height':900})
                    page.screenshot(path=Path(out)/'roi-history.png',full_page=True)
                page.click('a[href$="?plan=1"]')
                page.get_by_text('排序与计划设置').click()
                page.check('[name=adjust]')
                page.check('[name=adapt]')
                page.check('[name=allocate]')
                page.click('[value=planConfig]')
                expect(page.locator('body')).to_contain_text('历史投入产出')
                page.reload()
                # Today's visits are outside the 28 complete days. A traffic-only candidate
                # cannot use a financial group until a comparable baseline is available.
                expect(page.locator('body')).to_contain_text('没有可匹配的待办')
                data=sqlite3.connect(Path(tmp)/'browser-orders/sandbox.sqlite')
                yesterday=int(time.time()*1000)-86400000
                data.execute("INSERT INTO visits VALUES('roi-visit',?,?)",(yesterday,yesterday))
                data.execute("INSERT INTO visit_tools VALUES('roi-visit','json',?)",(yesterday,))
                data.commit()
                data.close()
                page.reload()
                page.reload()
                expect(page.locator('body')).to_contain_text('AI +6 分')
                expect(page.locator('body')).to_contain_text('已按 AI 调整后的优先级排期')
                expect(page.locator('body')).to_contain_text('优先验证手机端的首次输入流程')
                expect(page.locator('body')).to_contain_text('公共 AI 费用 · USD 0.06')
                expect(page.locator('body')).to_contain_text('其他与探索')
                if out:
                    page.screenshot(path=Path(out)/'roi-plan.png',full_page=True)
                    page.locator('a[href*="?focus="]').filter(has_text='检查 JSON').first.click()
                    page.locator('summary').filter(has_text='任务账本').click()
                    page.screenshot(path=Path(out)/'costs.png',full_page=True)
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.goto(store+'admin/tasks?plan=1')
                page.get_by_text('排序与计划设置').click()
                for key in ('limits','stopLoss','pauseLow','profitFirst'):
                    expect(page.locator('[name='+key+']')).not_to_be_checked()
                    page.check('[name='+key+']')
                page.fill('[name=weekCap]','280')
                page.fill('[name=monthCap]','950')
                page.fill('[name=budget]','25')
                page.fill('[name=warnAt]','80')
                page.fill('[name=minCases]','2')
                page.click('[value=planConfig]')
                expect(page.locator('body')).to_contain_text('今日 · 已达预警线')
                expect(page.locator('body')).to_contain_text('今日可用 USD 4.69')
                expect(page.locator('body')).to_contain_text('高收益优先')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if out:
                    page.set_viewport_size({'width':1120,'height':980})
                    page.locator('[data-budget]').screenshot(path=Path(out)/'limits.png')
                page.get_by_text('排序与计划设置').click()
                for key in ('reviewLow','autoTrial','trialAI','autoRestore','learn','reuse','strategyAI','discoverAI','matchAI','poolIn','poolOut','useIdeas'):
                    expect(page.locator('[name='+key+']')).not_to_be_checked()
                page.check('[name=reviewLow]')
                page.fill('[name=roiFloor]','60')
                page.click('[value=planConfig]')
                expect(page.locator('body')).to_contain_text('低收益暂停 1 项')
                expect(page.locator('[data-trials]')).to_contain_text('可能原因')
                page.locator('[data-priority]').first.locator('a').click()
                page.click('[value=planResume]')
                expect(page.locator('body')).to_contain_text('已手动恢复')
                page.goto(store+'admin/tasks?plan=1')
                page.get_by_text('排序与计划设置').click()
                page.check('[name=autoTrial]')
                page.check('[name=autoRestore]')
                page.fill('[name=trialCap]','3')
                page.fill('[name=roiFloor]','61')
                page.click('[value=planConfig]')
                expect(page.locator('[data-trials]')).to_contain_text('本轮限额 USD 3.00')
                expect(page.locator('[data-budget]')).to_contain_text('今日可用 USD 1.69')
                if out:
                    page.locator('[data-trials]').screenshot(path=Path(out)/'trials.png')
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.locator('[data-trials]').get_by_text('查看复测任务',exact=False).click()
                page.locator('[value=archive]').click()
                page.goto(store+'admin/tasks?plan=1')
                expect(page.locator('[data-trials]')).to_contain_text('已停止投入')
                page.get_by_text('排序与计划设置').click()
                # Use only this throwaway sandbox to simulate four independent, settled observations.
                data=sqlite3.connect(Path(tmp)/'browser-orders/sandbox.sqlite')
                stats=json.loads(data.execute("SELECT stats FROM task_trials LIMIT 1").fetchone()[0])
                for n,gain in enumerate((800,600,50,-100)):
                    stamp=int(time.time()*1000)-(180+45*n)*86400000
                    child=str(4+n)*64
                    parent=('abcd'[n])*64
                    data.execute("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated) VALUES(?,?,?,'archived',?,?)",
                                 (parent,scope,json.dumps(pending),stamp,stamp))
                    trial_seed=dict(pending,trial=parent,strategy='faq' if n<2 else 'benefits',goal='第 1 轮复测 · 输入示例 '+str(n+1))
                    observed={'ga4':{'views':140},'conversion':{'amounts':{'USD':5000+gain}}}
                    summary=dict(stats,goal=60,count=1,trafficDelta=40,incomeDelta=gain/100,actualCost=3,roiPct=(gain-300)/3)
                    data.execute("INSERT INTO optimization_tasks(id,scope,seed,state,created,updated,launched,baseline,result) VALUES(?,?,?,'done',?,?,?,'{}',?)",
                                 (child,scope,json.dumps(trial_seed),stamp,stamp,stamp,json.dumps(observed)))
                    data.execute('INSERT INTO planner_results VALUES(?,?,?,?,NULL,300)',(scope,child,stamp,json.dumps(entry)))
                    data.execute("INSERT INTO task_trials(scope,parent,round,child,currency,cap,goal,rounds,stats,state,created,outcome) VALUES(?,?,1,?,'USD',300,60,2,?,?,?,?)",
                                 (scope,parent,child,json.dumps(stats),'passed' if n<2 else 'stopped',stamp,json.dumps(summary)))
                data.commit()
                data.close()
                page.check('[name=learn]')
                page.check('[name=reuse]')
                page.uncheck('[name=autoTrial]')
                page.click('[value=planConfig]')
                knowledge=page.locator('[data-strategies]')
                expect(knowledge).to_contain_text('4 次有效复测')
                expect(knowledge.locator('[data-strategy=prefer]')).to_contain_text('累计 ROI 133.33%')
                expect(knowledge.locator('[data-strategy=avoid]')).to_contain_text('2 次亏损')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if out:
                    page.set_viewport_size({'width':1060,'height':1040})
                    knowledge.screenshot(path=Path(out)/'strategies.png')
                page.get_by_text('排序与计划设置').click()
                for k in ('discoverAI','matchAI','poolIn','poolOut','useIdeas'):
                    page.check('[name='+k+']')
                page.click('[value=planConfig]')
                panel=page.locator('[data-discovery]')
                expect(panel).to_be_visible()
                page.reload()
                expect(panel.locator('[data-idea=pending]')).to_contain_text('一键载入示例')
                expect(panel).to_contain_text('AI 匹配 · 复用现有模板')
                if out:
                    panel.screenshot(path=Path(out)/'discovery.png')
                panel.get_by_text('审核通过',exact=True).click()
                expect(panel.locator('[data-idea=approved]')).to_have_count(1)
                panel.get_by_text('停用策略',exact=True).click()
                expect(panel.locator('[data-idea=rejected]')).to_have_count(1)
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                item=knowledge.locator('[data-strategy=prefer]')
                item.locator('summary').click()
                item.locator('a').first.click()
                page.click('[value=planLesson]')
                expect(page.locator('[data-lesson]')).to_contain_text('已排除')
                page.goto(store+'admin/tasks?plan=1')
                expect(knowledge).to_contain_text('3 次有效复测')
                expect(knowledge.locator('[data-strategy=watch]')).to_have_count(1)
                page.goto(store+'admin/portfolio')
                expect(page.locator('[name=enabled]')).not_to_be_checked()
                for key in ('trend','assess','auto','dynamic','pauseSites','alerts','digest','reviewLoss','retest','restoreSites','allowTest','library','distill','matchSites','shareResults','useResults','newIdeas','fundIdeas','rollout','joinIdeas','joinRollout'):
                    expect(page.locator('[name='+key+']')).not_to_be_checked()
                page.check('[name=enabled]')
                page.check('[name=alerts]')
                page.check('[name=trend]')
                page.check('[name=digest]')
                page.check('[name=assess]')
                page.click('[value=save]')
                panel=page.locator('[data-portfolio]')
                expect(panel).to_contain_text('等待首次同步')
                # Post one signed sandbox snapshot through the exported server's actual HTTP route.
                import hmac
                sent=int(time.time()*1000)
                sample=dict(source='c'*64,end=sent//86400000*86400000,currency='USD',income=12500,cost=5000,
                            sessions=320,visits=245,grant=None,available=0,minutes=0,receive=True,jobs=[],packet=None,shareAI=True,
                            weeks=[dict(sessions=90,visits=65,income=4700,cost=1200),dict(sessions=140,visits=104,income=3500,cost=1300)])
                raw=json.dumps(dict(id='studio',stamp=sent,snapshot=sample))
                sign=lambda direction,payload: hmac.new(b'a'*64,('portfolio/v1/sandbox/'+direction+'/'+payload).encode(),'sha256').hexdigest()
                conn=http.client.HTTPConnection('127.0.0.1',port,timeout=5)
                conn.request('POST','/Tools/_store/portfolio/sync',json.dumps(dict(raw=raw,signature=sign('push',raw))),
                             headers={'Content-Type':'application/json','X-Portfolio-Id':'studio'})
                response=conn.getresponse()
                assert response.status==200, response.read()
                received=json.loads(response.read())
                conn.close()
                assert received['signature']==sign('pull',received['raw'])
                assert json.loads(received['raw'])['stamp']==sent
                page.reload()
                expect(panel).to_contain_text('USD · 2 个网站')
                expect(panel).to_contain_text('ROI 150%')
                page.click('[value=sync]')
                section=panel.locator('[data-growth]')
                expect(section).to_contain_text('GA4 会话较前 7 日变化 -35.7%')
                expect(section).to_contain_text('AI 增长潜力 78')
                section.locator('[data-growth-report] > summary').click()
                expect(section.locator('[data-growth-report]')).to_contain_text('净收益 USD 35.00')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if out:
                    page.set_viewport_size({'width':1060,'height':1040})
                    panel.screenshot(path=Path(out)/'portfolio.png')
                    section.screenshot(path=Path(out)/'growth.png')
                page.get_by_text('同步与分配设置').click()
                for key in ('auto','pauseSites','reviewLoss','retest','restoreSites','library','distill','matchSites','newIdeas','fundIdeas','rollout'):
                    page.check('[name='+key+']')
                page.fill('[name=total]','80')
                page.click('[value=save]')
                sample.update(joinIdeas=True,joinRollout=True,grant='d'*64,testLimit=500,available=1600,minutes=120,
                              jobs=[dict(id='e'*64,cost=350,minutes=30,metric='views',score=75)],
                              weeks=[dict(sessions=90,visits=65,income=400,cost=1200),dict(sessions=140,visits=104,income=700,cost=1300)])
                def push_test(i):
                    payload=json.dumps(dict(id='studio',stamp=sent+i,snapshot=sample))
                    conn=http.client.HTTPConnection('127.0.0.1',port,timeout=5)
                    conn.request('POST','/Tools/_store/portfolio/sync',json.dumps(dict(raw=payload,signature=sign('push',payload))),
                                 headers={'Content-Type':'application/json','X-Portfolio-Id':'studio'})
                    response=conn.getresponse()
                    assert response.status==200, response.read()
                    message=json.loads(response.read())
                    conn.close()
                    assert message['signature']==sign('pull',message['raw'])
                    return json.loads(message['raw'])
                profile=dict(tool='json',offer='paid',layout='pages')
                sample['book']=dict(give=True,use=True,profiles=[profile],jobs=['json'])
                assert push_test(1)['paused']
                # Temporary sandbox evidence for desktop and phone rendering. Signed multi-server lifecycle tested in check-portfolio.mjs.
                data=sqlite3.connect(Path(tmp)/'browser-orders/sandbox.sqlite')
                bind=data.execute("SELECT binding FROM portfolio_peers WHERE id='studio'").fetchone()[0]
                for i,(method,income,cost) in enumerate([('sample',1600,800),('sample',1000,500),('pricing',300,500)]):
                    at=sample['end']-(i+1)*28*86400000
                    code=str(i+1)*64
                    rec=dict(id='studio',source=sample['source'],currency='USD',code=code,day=at,since=at,goal=20,cap=500,
                             job='e'*64,lesson=dict(give=True,use=True,profile=profile,strategy=method),baseline=sample['weeks'],
                             step='展示一份示例输入' if i<2 else '调整服务权益说明',why='检查转化',measure='核对收入',
                             state='passed' if i<2 else 'stopped',result=dict(code=code,actual=300,launched=True,cost=cost,income=income,
                             net=income-cost,roi=(income-cost)*100/cost))
                    data.execute('INSERT INTO recovery_cases VALUES(?,?,?,?,?,?)',(bind,sample['source'],'USD',at,at,json.dumps(rec)))
                idea=dict(code='9'*64,created=sample['end'],origin='studio',baseline=[dict(income=4700,cost=1200),dict(income=3500,cost=1300)],profile=profile,currency='USD',target='views',source=sample['source'],
                          strategy='guide',why='会话量下降，检查新访客首次格式化时遇到的问题。',step='在 JSON 教程中加入一组可复制的错误输入和修正示例。',
                          measure='对比首次格式化成功次数与每周收入。',state='ready',rounds=[])
                data.execute('INSERT INTO experiment_ideas VALUES(?,?,?,?)',(bind,idea['code'],sent,json.dumps(idea)))
                data.commit()
                data.close()
                page.set_viewport_size({'width':390,'height':844})
                page.click('[value=sync]')
                recovery=panel.locator('[data-recovery]')
                expect(recovery).to_contain_text('今日限额复测')
                expect(recovery).to_contain_text('输入框旁')
                book=panel.locator('[data-playbook]')
                expect(book.locator('[data-policy=prefer]')).to_contain_text('累计 ROI 100%')
                expect(book.locator('[data-policy=avoid]')).to_contain_text('权益说明')
                expect(book).to_contain_text('推荐 · 增加可运行示例')
                reply=push_test(2)
                experiments=panel.locator('[data-experiments]')
                expect(experiments).to_contain_text('USD 3.00')
                expect(experiments).to_contain_text('可复制的错误输入')
                assert reply['advice']['pick']['strategy']=='sample' and reply['advice']['avoid'][0]['strategy']=='pricing'
                grant=reply['plan']
                assert grant['tasks']==['e'*64] and grant['cap']==500 and grant['test']['goal']==20
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if out:
                    page.set_viewport_size({'width':1060,'height':1040})
                    recovery.screenshot(path=Path(out)/'recovery.png')
                    book.screenshot(path=Path(out)/'playbook.png')
                    experiments.get_by_text('查看 AI 依据和各站账目').click()
                    expect(experiments).to_contain_text('两期收入 / 成本')
                    experiments.screenshot(path=Path(out)/'experiments.png')
                experiments.locator('[value=closeIdea]').click()
                expect(experiments).to_contain_text('查看已停投方案与原因')
                expect(experiments.locator('[data-experiment=closed]')).to_have_count(1)
                book.locator('[data-policy=avoid] summary').click()
                book.locator('[data-policy=avoid] [value=omit]').click()
                expect(book.locator('[data-policy=avoid]')).to_have_count(0)
                book.get_by_text('已排除 1 条').click()
                book.locator('[value=include]').click()
                expect(book.locator('[data-policy=avoid]')).to_have_count(1)
                page.get_by_text('同步与分配设置').click()
                page.uncheck('[name=enabled]')
                page.click('[value=save]')
                expect(panel).to_have_count(0)
                page.goto(store+'admin/tasks?plan=1')
                page.get_by_text('排序与计划设置').click()
                page.uncheck('[name=reviewLow]')
                page.fill('[name=monthCap]','20')
                page.click('[value=planConfig]')
                expect(page.locator('body')).to_contain_text('自动止损中 · 本月预算已用尽')
                if out:
                    page.set_viewport_size({'width':390,'height':844})
                    page.set_viewport_size({'width':390,'height':1400})
                    page.locator('[data-budget]').screenshot(path=Path(out)/'stop-loss.png')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                print('通过：日周月预算、成本预警、低收益复盘、复测预留、策略知识库与样本排除、提前停止、手动恢复与超支止损',flush=True)
                print('通过：AI 调分及自动重排、投入产出明细与观察期、任务排序与每日、每周计划、手动预估、AI 任务上线及实际成本登记',flush=True)
                print('通过：模拟 AI 日报分析、环比、建议转任务、跟进和来源报告',flush=True)
                print('通过：AI 读取关键词、GA4 与匿名需求、批量生成、审核、一次发布两页、单独回滚',flush=True)
            return
        if admin:
            exercise_admin(browser,local_store,store,out)
            return
        with browser.new_context(viewport={'width':390,'height':844}) as ctx:
            ctx.route('**/*',lambda r: local_store(r) if r.request.url.startswith(origin+'/') else r.abort())
            page = ctx.new_page()
            page.goto(store+'product/stripe-guide')
            page.click('button')
            page.click('text=Return to site',timeout=5000)
            expect(page.locator('pre')).to_have_text('paid-only <b>')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if out:
                page.screenshot(path=Path(out)/'delivery-receipt.png',full_page=True)
            with page.expect_download(timeout=5000) as dl:
                page.click('a.button')
            assert dl.value.path().read_bytes() == b'paid-only <b>'
            # An update must not change the item a customer already bought.
            proc.terminate()
            proc.wait(timeout=5)
            catalog = Path(tmp)/'private/catalog.json'
            settings = json.loads(catalog.read_text())
            for product in settings['products']:
                product['text'] = 'updated edition'
            catalog.write_text(json.dumps(settings))
            proc = start()
            port = int(proc.stdout.readline())
            page.click('text=My purchases')
            expect(page.locator('article')).to_contain_text('Open purchase')
            page.click('article a')
            expect(page.locator('pre')).to_have_text('paid-only <b>')
    finally:
        proc.terminate()
        proc.wait(timeout=5)
    print('通过：手机浏览器下单、领取、下载，重启并更新商品后回看原版订单',flush=True)


def exercise_admin(browser, local_store, store, out):
    origin='https://shop.my-site.org/'
    def tab(ctx):
        ctx.route('**/*',lambda r: local_store(r) if r.request.url.startswith(origin) else r.abort())
        page=ctx.new_page()
        page.set_default_timeout(4500)
        return page
    with browser.new_context(viewport={'width':390,'height':844}) as buyer, browser.new_context(viewport={'width':1200,'height':850}) as seller:
        p=tab(buyer)
        a=tab(seller)
        assert p.goto(store+'admin/orders').status==403
        assert p.goto(store+'product/stripe-guide').status==200
        p.click('button')
        p.click('text=Return to site')
        expect(p.locator('pre')).to_have_text('Original paid edition')
        order=p.url
        p.goto(store+'register')
        p.fill('[name=name]','reader_1')
        p.fill('[name=password]','local-reader-password')
        p.check('[name=claim]')
        p.click('button')
        expect(p.locator('h1')).to_have_text('My account')
        assert p.goto(store+'admin').status==403
        p.goto(store+'account')
        p.locator('details').first.locator('summary').click()
        p.locator('details').first.locator('[name=current]').fill('local-reader-password')
        p.click('[value=backup]')
        backup=p.locator('code').inner_text()
        p.goto(store+'account')
        p.click('button[value=logout]')
        expect(p.locator('h1')).to_have_text('Sign in')
        assert p.goto(order).status==403
        buyer.clear_cookies()
        p.goto(store+'reset')
        p.fill('[name=name]','reader_1')
        p.fill('[name=backup]',backup)
        p.fill('[name=password]','replacement-reader-password')
        p.click('button')
        expect(p.locator('h1')).to_have_text('Sign in')
        p.fill('[name=name]','reader_1')
        p.fill('[name=password]','replacement-reader-password')
        p.click('button')
        p.click('text=View purchases')
        p.click('article a')
        expect(p.locator('pre')).to_have_text('Original paid edition')
        a.goto(store+'admin')
        a.fill('[name=password]','example-admin-local-only')
        a.click('button')
        expect(a.locator('h1')).to_have_text('网站概览')
        expect(a.locator('.big').last).to_have_text('USD 12.50')
        if out:
            a.screenshot(path=Path(out)/'admin-overview.png',full_page=True)
        a.click('nav a[href$="/orders"]')
        a.click('summary')
        expect(a.locator('details')).to_contain_text('reader_1')
        if out:
            a.screenshot(path=Path(out)/'admin-orders.png',full_page=True)
        a.click('button[value=hold]')
        expect(a.locator('details')).to_contain_text('访问暂停')
        assert p.goto(order).status==403
        assert p.goto(order.replace('/order/','/download/')).status==403
        a.click('summary')
        a.click('button[value=release]')
        expect(a.locator('details')).to_contain_text('已付款')
        assert p.goto(order).status==200
        a.click('nav a[href$="/products"]')
        a.locator('summary').last.click()
        edit=a.locator('details').last
        edit.locator('[name=title]').fill('New edition')
        edit.locator('[name=amount]').fill('16')
        edit.locator('[name=text]').fill('New private text')
        edit.locator('button').click()
        expect(a.locator('body')).to_contain_text('USD 16.00')
        p.goto(origin+'Tools/')
        expect(p.locator('[data-kind=stripe]')).to_contain_text('New edition · USD 16.00')
        assert 'New private text' not in p.content()
        p.goto(order)
        expect(p.locator('pre')).to_have_text('Original paid edition')
        a.locator('summary').last.click()
        edit.locator('[name=listed]').uncheck()
        edit.locator('button').click()
        expect(a.locator('body')).to_contain_text('已下架')
        assert p.goto(store+'product/stripe-guide').status==404
        p.goto(origin+'Tools/')
        expect(p.locator('[data-kind=stripe]')).to_have_count(0)
        a.locator('summary').first.click()
        new=a.locator('details').first
        for key,value in [('sku','checklist'),('title','Premium checklist'),('amount','6.99'),('text','Hidden content')]:
            new.locator('[name='+key+']').fill(value)
        new.locator('button').click()
        expect(a.locator('body')).to_contain_text('Premium checklist')
        p.goto(store+'catalog')
        expect(p.locator('article')).to_contain_text('Premium checklist')
        a.click('nav a[href$="/revenue"]')
        expect(a.locator('.big')).to_have_text('USD 12.50')
        a.set_viewport_size({'width':390,'height':844})
        for part in ('orders','products','revenue','members'):
            a.goto(store+'admin/'+part)
            assert a.evaluate('document.documentElement.scrollWidth<=innerWidth'), part
        a.click('button[value=disable]')
        expect(a.locator('article')).to_contain_text('已停用')
        assert p.goto(order).status==403
        a.click('button[value=enable]')
        expect(a.locator('article')).to_contain_text('正常')
        a.click('button[value=logout]')
        expect(a.locator('h1')).to_have_text('管理员登录')
        assert a.goto(store+'admin/revenue').status==403
    print('通过：注册与登录、访客订单关联、后台权限、冻结会话、暂停交付、商品快照、上下架、原币统计与移动布局',flush=True)


def check_tracking(browser, base):
    from zipfile import ZipFile
    import base64
    root='https://shop.my-site.org/Tools/'
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        p=ctx.new_page()
        p.set_default_timeout(5000)
        p.goto(base+'app.html#war-kit')
        p.fill('#kit-domain',root)
        p.click('.builder-analytics summary')
        expect(p.locator('.builder-analytics input:checked')).to_have_count(0)
        def download():
            with p.expect_download() as dl:
                p.click('#kit-dl')
            with ZipFile(dl.value.path()) as z:
                return {root+n[:-10]:z.read(n).decode() for n in z.namelist() if n.endswith('index.html')}
        original=download()[root]
        assert 'googletagmanager.com' not in original and 'google-site-verification' not in original and 'analytics-choice' not in original
        p.check('[data-track=ga4]')
        p.fill('[data-track=measurement]','not-valid')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        p.fill('[data-track=measurement]','G-XXXXXXXXXX')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        p.click('.builder-analytics summary')
        p.get_by_role('button',name='修改GA4 衡量 ID').click()
        expect(p.locator('[data-track=measurement]')).to_be_focused()
        p.fill('[data-track=measurement]','G-ABC1234567')
        p.check('[data-track=gsc]')
        p.fill('[data-track=verification]','<meta name="google-site-verification" content="google_public_verification_token" />')
        expect(p.locator('[data-track=verification]')).to_have_value('google_public_verification_token')
        expect(p.locator('[data-google-map]')).to_have_attribute('href',root+'sitemap.xml')
        p.reload()
        expect(p.locator('[data-track=ga4]')).to_be_checked()
        expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        assert 'google_public_verification_token' in download()[root]
        p.click('[data-mode=toolbox]')
        p.click('[data-all]')
        single=download()[root]
        p.click('[data-layout=multi]')
        pages=download()
        assert len(pages)==14
        assert all(('google_public_verification_token' in body)==(url==root) for url,body in pages.items())
        assert all('G-ABC1234567' in body and 'REPORT_REFRESH_TOKEN' not in body for body in pages.values())
        t=ctx.new_page()
        t.set_default_timeout(5000)
        scripts=[]
        errors=[]
        t.on('pageerror',lambda e:errors.append(str(e)))
        def route(r):
            url=r.request.url.split('?')[0]
            if url in pages:
                r.fulfill(status=200,content_type='text/html',body=pages[url])
            elif url=='https://www.googletagmanager.com/gtag/js':
                scripts.append(r.request.url)
                r.fulfill(status=200,content_type='text/javascript',body='/* simulated GA4 */')
            else:
                r.abort()
        t.route('**/*',route)
        t.goto(root)
        t.click('[data-decline]')
        t.goto(root+'json-formatter/')
        expect(t.locator('#analytics-choice')).to_be_hidden()
        t.fill('#json','{}')
        t.click('#format')
        assert not scripts and t.evaluate('!window.dataLayer')
        t.click('#analytics-settings')
        t.click('[data-allow]')
        t.wait_for_selector('script[src*="googletagmanager"]',state='attached')
        assert scripts==['https://www.googletagmanager.com/gtag/js?id=G-ABC1234567']
        config=t.evaluate('window.dataLayer.find(e=>e[0]==="config")[2]')
        assert config['cookie_path']=='/Tools/' and config['send_page_view'] and not config['allow_google_signals']
        def events():
            data=t.evaluate('JSON.stringify(window.dataLayer)')
            assert 'SENSITIVE' not in data
            return t.evaluate('window.dataLayer.filter(e=>e[0]==="event").map(e=>e[1])')
        t.fill('#json','oops')
        t.click('#format')
        assert not events()
        t.fill('#json','{"SENSITIVE": 100}')
        t.click('#format')
        assert events()==['tool_use_json']
        # A local stub verifies the event without opening an affiliate page.
        t.evaluate("""() => {
            const a = document.createElement('a');
            a.className='offer'; a.dataset.kind='affiliate'; a.href='#SENSITIVE';
            a.innerHTML='<span>Simulated partner</span>';
            a.onclick=e=>e.preventDefault();
            document.body.append(a);
        }""")
        t.click('a.offer[data-kind=affiliate] span')
        assert events()==['tool_use_json','affiliate_click']
        for slug,name,field in [('word-counter','words','#text'),('percentage-calculator','percent','#a'),
                                ('stacked-discount-calculator','discount','#price'),('countdown-timer','timer',''),
                                ('qr-code-generator','qr',''),('unix-timestamp-converter','timestamp',''),
                                ('image-compressor','compress',''),('image-converter','convert',''),
                                ('image-resizer','resize',''),('image-cropper','crop',''),('rotate-image','rotate',''),('jpg-to-pdf','pdf','')]:
            t.goto(root+slug+'/?SENSITIVE=true')
            assert not events()
            if field:
                t.fill(field,'1')
                t.fill(field,'12')
                t.wait_for_function('window.dataLayer.some(e=>e[0]==="event")')
            elif name=='timer':
                t.click('#start')
                t.click('#pause')
                t.click('#start')
            elif name=='timestamp':
                t.click('#now')
                t.select_option('#unit','ms')
            elif name=='qr':
                t.fill('#payload','SENSITIVE')
                t.click('#generate')
            else:
                image=t.evaluate("document.createElement('canvas').toDataURL().split(',')[1]")
                t.set_input_files('#file',{'name':'SENSITIVE.png','mimeType':'image/png','buffer':base64.b64decode(image)})
                t.click('#process')
                expect(t.locator('#preview')).to_be_visible()
            assert events()==['tool_use_'+name],(name,events())
            if name in ('compress','convert','resize','crop','rotate','pdf'):
                with t.expect_download() as saved:
                    t.click('#download')
                assert saved.value.path().stat().st_size > 0
                use,download_event,first='tool_use_'+name,'tool_download_'+name,'tool_first_download_'+name
                assert events()==[use,download_event,first]
                with t.expect_download():
                    t.click('#download')
                assert events()==[use,download_event,first,download_event]
                t.click('#process')
                expect(t.locator('#download')).to_be_visible()
                with t.expect_download():
                    t.click('#download')
                measured=[use,download_event,first,download_event,use,download_event,first]
                assert events()==measured
                config=t.evaluate('window.dataLayer.find(e=>e[0]==="config")[2]')
                assert config['page_location']==root+slug+'/' and config['cookie_path']=='/Tools/'
                assert 'blob:' not in t.evaluate('JSON.stringify(window.dataLayer)')
                if name=='pdf':
                    t.click('#clear')
                else:
                    t.select_option('#format','image/webp')
                expect(t.locator('#download')).to_be_hidden()
                assert events()==measured
                t.set_input_files('#file',{'name':'SENSITIVE.png','mimeType':'image/png','buffer':b'broken'})
                if name in ('crop','rotate'):
                    expect(t.locator('#process')).to_be_disabled()
                else:
                    t.click('#process')
                expect(t.locator('#error')).not_to_be_empty()
                assert events()==measured
            assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
        pages[root]=single
        t.goto(root+'#tool-json')
        t.fill('#json-json','{}')
        t.click('#json-format')
        assert events()==['tool_use_json']
        t.click('#analytics-settings')
        t.click('[data-decline]')
        assert t.evaluate('window["ga-disable-G-ABC1234567"]===true')
        expect(t.locator('#json-json')).to_have_value('{}')
        t.click('#json-format')
        assert events()==['tool_use_json']
        t.click('#analytics-settings')
        t.click('[data-allow]')
        t.click('#json-format')
        assert events()==['tool_use_json','tool_use_json']
        assert t.evaluate('window.dataLayer.filter(e=>e[0]==="config").length')==1
        assert not errors,errors
    print('通过：静态与多页 Google 配置、同意与撤回、13 个工具成功事件、错误输入与敏感内容排除',flush=True)


def check_operations(browser, base):
    import subprocess
    from zipfile import ZipFile
    out=os.environ.get('GEFEI_SHOTS')
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        p=ctx.new_page()
        p.goto(base+'app.html#war-kit')
        p.fill('#kit-domain','https://shop.my-site.org/Tools/')
        p.click('.builder-admin summary')
        p.check('[data-admin=enabled]')
        expect(p.locator('[data-admin=levels]')).to_be_disabled()
        p.check('[data-admin=accounts]')
        extras=('partialRefunds','cancelAfterRefund','adsenseSync','awinSync')
        analytics=('ga4Sync','gscSync','conversion','insights','tasks','publishing','seoAI','automation','reports','reportAI','planner','roi','costs','limits','trials','strategies','discovery','portfolio','growth','recovery','playbook','experiments')
        expect(p.locator('[data-admin=insights]')).to_be_disabled()
        expect(p.locator('[data-admin=tasks]')).to_be_disabled()
        expect(p.locator('[data-admin=publishing]')).to_be_disabled()
        expect(p.locator('[data-admin=seoAI]')).to_be_disabled()
        expect(p.locator('[data-admin=automation]')).to_be_disabled()
        expect(p.locator('[data-admin=reports]')).to_be_disabled()
        expect(p.locator('[data-admin=reportAI]')).to_be_disabled()
        expect(p.locator('[data-admin=planner]')).to_be_disabled()
        expect(p.locator('[data-admin=roi]')).to_be_disabled()
        expect(p.locator('[data-admin=costs]')).to_be_disabled()
        expect(p.locator('[data-admin=limits]')).to_be_disabled()
        expect(p.locator('[data-admin=trials]')).to_be_disabled()
        expect(p.locator('[data-admin=strategies]')).to_be_disabled()
        expect(p.locator('[data-admin=discovery]')).to_be_disabled()
        expect(p.locator('[data-admin=portfolio]')).to_be_disabled()
        expect(p.locator('[data-admin=growth]')).to_be_disabled()
        expect(p.locator('[data-admin=recovery]')).to_be_disabled()
        expect(p.locator('[data-admin=playbook]')).to_be_disabled()
        expect(p.locator('[data-admin=experiments]')).to_be_disabled()
        for k in analytics:
            expect(p.locator('[data-admin='+k+']')).not_to_be_checked()
        for k in extras:
            expect(p.locator('[data-admin='+k+']')).to_be_disabled()
        for k in ('refunds','resend','coupons','levels','income'):
            field=p.locator('[data-admin='+k+']')
            expect(field).not_to_be_checked()
            field.check()
        p.uncheck('[data-admin=orders]')
        expect(p.locator('[data-admin=refunds]')).to_be_disabled()
        p.check('[data-admin=orders]')
        p.click('.builder-earn summary')
        for k in ('stripe','paypal'):
            group=p.locator('[data-offer='+k+']')
            group.locator('[data-offer-enable]').check()
            group.locator('[data-auto-delivery]').check()
            for key,value in [('title','Guide'),('sku','guide'),('amount','12.50'),('text','Original paid edition')]:
                group.locator('[data-offer-field='+key+']').fill(value)
        p.reload()
        p.click('.builder-admin summary')
        expect(p.locator('[data-admin=refunds]')).to_be_checked()
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if out:
            Path(out).mkdir(exist_ok=True,parents=True)
            p.set_viewport_size({'width':1100,'height':900})
            p.locator('.builder-admin').screenshot(path=Path(out)/'operations-editor.png')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            assert 'operations.mjs' in z.namelist() and b'operations.mjs' in z.read('Dockerfile')
            assert b'RESEND_API_KEY=' in z.read('.env.example')
            z.extractall(tmp)
            subprocess.run(['node',str(ROOT/'tools/check-delivery.mjs'),'--ops'],check=True,cwd=tmp,timeout=30)
            assert 'sync.mjs' not in z.namelist() and b'AWIN_TOKEN' not in z.read('.env.example')
        assert 'analytics.mjs' not in z.namelist() and 'insights.mjs' not in z.namelist() and 'tasks.mjs' not in z.namelist() and 'publishing.mjs' not in z.namelist()
        p.click('[data-mode=toolbox]')
        p.click('[data-layout=multi]')
        p.check('[data-include][value=qr]')
        p.fill('[data-tool-label=json]','JSON Studio')
        for k in extras+analytics:
            field=p.locator('[data-admin='+k+']')
            expect(field).not_to_be_checked()
            field.check()
        for k in ('ga4Sync','gscSync','conversion'):
            p.uncheck('[data-admin='+k+']')
        expect(p.locator('[data-admin=insights]')).to_be_disabled()
        expect(p.locator('[data-admin=tasks]')).to_be_disabled()
        expect(p.locator('[data-admin=publishing]')).to_be_disabled()
        expect(p.locator('[data-admin=seoAI]')).to_be_disabled()
        expect(p.locator('[data-admin=automation]')).to_be_disabled()
        expect(p.locator('[data-admin=reports]')).to_be_disabled()
        expect(p.locator('[data-admin=reportAI]')).to_be_disabled()
        expect(p.locator('[data-admin=planner]')).to_be_disabled()
        expect(p.locator('[data-admin=roi]')).to_be_disabled()
        expect(p.locator('[data-admin=costs]')).to_be_disabled()
        expect(p.locator('[data-admin=limits]')).to_be_disabled()
        expect(p.locator('[data-admin=trials]')).to_be_disabled()
        expect(p.locator('[data-admin=strategies]')).to_be_disabled()
        expect(p.locator('[data-admin=discovery]')).to_be_disabled()
        expect(p.locator('[data-admin=portfolio]')).to_be_disabled()
        expect(p.locator('[data-admin=growth]')).to_be_disabled()
        expect(p.locator('[data-admin=recovery]')).to_be_disabled()
        expect(p.locator('[data-admin=playbook]')).to_be_disabled()
        expect(p.locator('[data-admin=experiments]')).to_be_disabled()
        for k in ('ga4Sync','gscSync','conversion'):
            p.check('[data-admin='+k+']')
        p.uncheck('[data-admin=income]')
        expect(p.locator('[data-admin=awinSync]')).to_be_disabled()
        p.check('[data-admin=income]')
        p.reload()
        p.click('.builder-admin summary')
        for k in extras+analytics:
            expect(p.locator('[data-admin='+k+']')).to_be_checked()
        if out:
            p.locator('.builder-admin').screenshot(path=Path(out)/'operations-editor.png')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            assert b'REPORT_REFRESH_TOKEN=' in z.read('.env.example') and b'analytics.mjs' in z.read('Dockerfile')
            for module in ('ai-client.mjs','report-ai.mjs','roi.mjs','costs.mjs','limits.mjs','trials.mjs','strategies.mjs','discovery.mjs','portfolio.mjs','growth.mjs','recovery.mjs','playbook.mjs','experiments.mjs'):
                assert module in z.namelist() and module.encode() in z.read('Dockerfile')
            assert z.read('.env.example').count(b'SEO_AI_MODEL=')==1
            assert 'planner.mjs' in z.namelist() and b'planner.mjs' in z.read('Dockerfile')
            assert 'reports.mjs' in z.namelist() and b'reports.mjs' in z.read('Dockerfile')
            assert b'OPS_EMAIL=' in z.read('.env.example') and z.read('.env.example').count(b'RESEND_API_KEY=')==1
            assert 'automation.mjs' in z.namelist() and b'automation.mjs' in z.read('Dockerfile')
            assert 'ai-seo.mjs' in z.namelist() and b'ai-seo.mjs' in z.read('Dockerfile')
            assert b'SEO_AI_API_KEY=\n' in z.read('.env.example') and b'SEO_AI_IN_SANDBOX=false' in z.read('.env.example')
            assert 'publishing.mjs' in z.namelist() and b'publishing.mjs' in z.read('Dockerfile')
            assert 'tasks.mjs' in z.namelist() and b'tasks.mjs' in z.read('Dockerfile')
            assert not any('tasks.mjs' in path for path in z.namelist() if path.startswith('public/'))
            assert 'insights.mjs' in z.namelist() and b'insights.mjs' in z.read('Dockerfile')
            assert 'analytics.mjs' in z.namelist() and b'REPORT_CLIENT_SECRET' not in z.read('public/index.html')
            assert 'sync.mjs' in z.namelist() and b'sync.mjs' in z.read('Dockerfile')
            assert all(k in z.read('.env.example') for k in (b'AWIN_TOKEN=',b'ADSENSE_REFRESH_TOKEN=',b'SYNC_IN_SANDBOX=false'))
            for name in z.namelist():
                if name.startswith('public/'):
                    assert b'OPS_EMAIL' not in z.read(name) and b'SEO_AI_' not in z.read(name)
                    assert b'AWIN_TOKEN' not in z.read(name) and b'ADSENSE_REFRESH_TOKEN' not in z.read(name)
            z.extractall(tmp)
            check_server_config(tmp)
            subprocess.run(['node',str(ROOT/'tools/check-insights.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-tasks.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-planner.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-roi.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-costs.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-discovery.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-portfolio.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-trials.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-limits.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-publishing.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-ai-seo.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-automation.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-reports.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-report-ai.mjs')],check=True,cwd=tmp,timeout=15)
            subprocess.run(['node',str(ROOT/'tools/check-delivery.mjs'),'--ops'],check=True,cwd=tmp,timeout=30)
            check_store_browser(browser,tmp,out,admin='ops')
        p.uncheck('[data-admin=planner]')
        p.uncheck('[data-admin=reports]')
        p.uncheck('[data-admin=automation]')
        p.uncheck('[data-admin=seoAI]')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with ZipFile(dl.value.path()) as z:
            assert 'ai-client.mjs' not in z.namelist() and 'report-ai.mjs' not in z.namelist()
            assert 'experiments.mjs' not in z.namelist() and b'experiments.mjs' not in z.read('Dockerfile')
            assert 'playbook.mjs' not in z.namelist() and b'playbook.mjs' not in z.read('Dockerfile')
            assert 'recovery.mjs' not in z.namelist() and b'recovery.mjs' not in z.read('Dockerfile')
            assert 'growth.mjs' not in z.namelist() and b'growth.mjs' not in z.read('Dockerfile')
            assert 'portfolio.mjs' not in z.namelist() and b'portfolio.mjs' not in z.read('Dockerfile')
            assert 'discovery.mjs' not in z.namelist() and b'discovery.mjs' not in z.read('Dockerfile')
            assert 'strategies.mjs' not in z.namelist() and b'strategies.mjs' not in z.read('Dockerfile')
            assert 'trials.mjs' not in z.namelist() and b'trials.mjs' not in z.read('Dockerfile')
            assert 'limits.mjs' not in z.namelist() and b'limits.mjs' not in z.read('Dockerfile')
            assert 'costs.mjs' not in z.namelist() and b'costs.mjs' not in z.read('Dockerfile')
            assert 'roi.mjs' not in z.namelist() and b'roi.mjs' not in z.read('Dockerfile')
            assert 'planner.mjs' not in z.namelist() and b'planner.mjs' not in z.read('Dockerfile')
            assert 'reports.mjs' not in z.namelist() and b'OPS_EMAIL=' not in z.read('.env.example')
            assert 'automation.mjs' not in z.namelist() and 'publishing.mjs' in z.namelist() and 'ai-seo.mjs' not in z.namelist() and b'SEO_AI_' not in z.read('.env.example')
        p.uncheck('[data-admin=publishing]')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with ZipFile(dl.value.path()) as z:
            assert 'tasks.mjs' in z.namelist() and 'publishing.mjs' not in z.namelist()
            assert b'<!--seo:' not in z.read('public/json-formatter/index.html')
        p.check('[data-admin=publishing]')
        p.click('[data-layout=single]')
        for mode in ['shared','single']:
            if mode=='single':
                p.click('[data-mode=single]')
                p.check('#kit-tpl-json')
            else:
                for box in p.locator('[data-include]').all():
                    if not box.is_checked():
                        box.check()
            with p.expect_download() as dl:
                p.click('#kit-dl')
            with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
                z.extractall(tmp)
                subprocess.run(['node',str(ROOT/'tools/check-publishing.mjs'),mode],check=True,cwd=tmp,timeout=15)


def check_admin(browser, base):
    from zipfile import ZipFile
    out=os.environ.get('GEFEI_SHOTS')
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        p=ctx.new_page()
        p.goto(base+'app.html#war-kit')
        p.fill('#kit-domain','https://shop.my-site.org/Tools/')
        p.click('.builder-admin summary')
        expect(p.locator('[data-admin=enabled]')).not_to_be_checked()
        p.check('[data-admin=enabled]')
        expect(p.locator('[data-admin=accounts]')).not_to_be_checked()
        expect(p.locator('#kit-dl')).to_have_text('下载私有服务端 ZIP')
        panel=p.locator('[data-release-check]')
        expect(panel).to_contain_text('Node 私有服务')
        panel.locator('summary').click()
        expect(panel).to_contain_text('server.mjs --check')
        if out:
            panel.screenshot(path=Path(out)/'release-check.png')
        p.check('[data-admin=accounts]')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with ZipFile(dl.value.path()) as z:
            assert 'admin.mjs' in z.namelist() and b'ADMIN_PASSWORD=' in z.read('.env.example')
            assert 'operations.mjs' not in z.namelist()
            assert b'STRIPE_SECRET_KEY' not in z.read('.env.example') and b'_store/account' in z.read('public/index.html')
            with TemporaryDirectory() as tmp:
                z.extractall(tmp)
                check_server_config(tmp)
        p.click('.builder-earn summary')
        stripe=p.locator('[data-offer=stripe]')
        stripe.locator('[data-offer-enable]').check()
        stripe.locator('[data-offer-field=title]').fill('Premium guide')
        stripe.locator('[data-auto-delivery]').check()
        for key,value in [('sku','guide'),('amount','12.50'),('text','Original paid edition')]:
            stripe.locator('[data-offer-field='+key+']').fill(value)
        p.reload()
        p.click('.builder-admin summary')
        expect(p.locator('[data-admin=accounts]')).to_be_checked()
        if out:
            Path(out).mkdir(exist_ok=True,parents=True)
            p.set_viewport_size({'width':1100,'height':900})
            p.locator('.builder-admin').screenshot(path=Path(out)/'admin-editor.png')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            assert b'admin.mjs' in z.read('Dockerfile')
            assert b'Original paid edition' not in z.read('public/index.html')
            z.extractall(tmp)
            check_store_browser(browser,tmp,out,admin=True)
        p.uncheck('[data-admin=enabled]')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with ZipFile(dl.value.path()) as z:
            assert 'admin.mjs' not in z.namelist() and b'ADMIN_PASSWORD' not in z.read('.env.example')
            assert b'_store/account' not in z.read('public/index.html')
        p.click('.builder-earn summary')
        stripe.locator('[data-offer-enable]').uncheck()
        expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')


def check_delivery(browser, base):
    import subprocess
    from zipfile import ZipFile
    out = os.environ.get('GEFEI_SHOTS')
    errors = []
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        p=ctx.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base+'app.html#war-kit')
        p.fill('#kit-domain','https://shop.my-site.org/Tools/')
        p.click('[data-mode=toolbox]')
        p.click('[data-layout=multi]')
        p.click('.builder-earn summary')
        stripe=p.locator('[data-offer=stripe]')
        for key in ('stripe','paypal'):
            group=p.locator('[data-offer='+key+']')
            group.locator('[data-offer-enable]').check()
            expect(group.locator('[data-auto-delivery]')).not_to_be_checked()
            group.locator('[data-offer-field=title]').fill('Premium guide')
            if key=='stripe':
                group.locator('[data-offer-field=url]').fill('https://buy.stripe.com/aB1234567890abcdef')
            group.locator('[data-auto-delivery]').check()
            expect(group.locator('[data-delivery-option]')).to_have_count(3)
            expect(group.locator('[data-delivery-option]:checked')).to_have_count(0)
            group.locator('[data-offer-field=sku]').fill('guide')
            group.locator('[data-offer-field=amount]').fill('12.50')
            expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
            if key=='stripe':
                group.locator('[data-offer-field=text]').fill('paid-only <b>')
                group.locator('[data-offer-field=amount]').fill('12.999')
                p.click('.builder-earn summary')
                p.locator('.release-fixes button').first.click()
                expect(group.locator('[data-offer-field=amount]')).to_be_focused()
                expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
                group.locator('[data-offer-field=amount]').fill('12.50')
            else:
                group.locator('[data-delivery-file]').set_input_files({'name':'guide.txt','mimeType':'text/plain','buffer':b'private attachment'})
            expect(p.locator('#kit-dl')).to_have_text('下载私有服务端 ZIP')
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        p.reload()
        p.click('.builder-earn summary')
        expect(stripe.locator('[data-offer-field=text]')).to_have_value('paid-only <b>')
        p.click('#kit-advanced summary')
        expect(p.locator('#kit-publish')).to_be_hidden()
        if out:
            Path(out).mkdir(exist_ok=True,parents=True)
            p.set_viewport_size({'width':1280,'height':900})
            stripe.screenshot(path=Path(out)/'delivery-editor.png')
        p.click('#kit-open-preview')
        frame=p.frame_locator('#kit-frame')
        frame.locator('.tile[href="json-formatter/"]').click()
        expect(frame.locator('[data-kind=stripe]')).to_have_attribute('href','../_store/product/stripe-guide')
        expect(frame.locator('[data-kind=stripe]')).to_contain_text('USD 12.50')
        p.click('#modal-root .rank-detail-close')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            names=z.namelist()
            assert not any(key in z.read('.env.example') for key in (b'RESEND',b'PAYPAL_PLAN_',b'DOWNLOAD_DIR'))
            assert {'server.mjs','private/catalog.json','public/index.html','.env.example','Dockerfile','README.txt'} <= set(names)
            for name in names:
                if name.startswith('public/'):
                    html=z.read(name).decode()
                    assert all(secret not in html for secret in ('paid-only','cHJpdmF0ZSBhdHRhY2htZW50','STRIPE_SECRET_KEY','buy.stripe.com'))
            z.extractall(tmp)
            subprocess.run(['node',str(ROOT/'tools/check-delivery.mjs')],check=True,cwd=tmp,timeout=30)
            check_store_browser(browser,tmp,out)
        p.set_viewport_size({'width':390,'height':844})
        for key in ('stripe','paypal'):
            group=p.locator('[data-offer='+key+']')
            group.locator('[data-delivery-option=membership]').check()
            if key=='paypal':
                group.locator('[data-offer-field=interval]').select_option('year')
            group.locator('[data-delivery-option=emailDelivery]').check()
            group.locator('[data-delivery-option=largeFile]').check()
            group.locator('[data-offer-field=asset]').fill('../course.zip')
            expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
            group.locator('[data-offer-field=asset]').fill('course-v1.zip')
            expect(p.locator('#kit-dl')).to_have_text('下载私有服务端 ZIP')
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        p.reload()
        p.click('.builder-earn summary')
        expect(p.locator('[data-delivery-option]:checked')).to_have_count(6)
        if out:
            p.set_viewport_size({'width':1280,'height':900})
            stripe.screenshot(path=Path(out)/'membership-editor.png')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            config=z.read('.env.example')
            assert all(key in config for key in (b'RESEND_API_KEY=',b'MAIL_TEST_TO=',b'PAYPAL_PLAN_GUIDE=',b'DOWNLOAD_DIR='))
            assert b'cHJpdmF0ZSBhdHRhY2htZW50' not in z.read('private/catalog.json')
            assert b'invoice.paid' in z.read('README.txt') and b'PAYMENT.SALE.COMPLETED' in z.read('README.txt')
            home=z.read('public/index.html')
            assert b'Renews every month' in home and b'Renews every year' in home
            assert b'course-v1.zip' not in home and b'paid-only' not in home
            z.extractall(tmp)
            check_server_config(tmp)
            subprocess.run(['node',str(ROOT/'tools/check-delivery.mjs'),'--members'],check=True,cwd=tmp,timeout=30)
        p.click('.builder-admin summary')
        p.check('[data-admin=enabled]')
        p.uncheck('[data-admin=products]')
        p.check('[data-admin=accounts]')
        p.check('[data-admin=levels]')
        for k in ('refunds','partialRefunds','cancelAfterRefund'):
            p.check('[data-admin='+k+']')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            z.extractall(tmp)
            check_server_config(tmp)
            subprocess.run(['node',str(ROOT/'tools/check-delivery.mjs'),'--members'],check=True,cwd=tmp,timeout=30)
        p.uncheck('[data-admin=enabled]')
        # Each option must work alone, independent of the recurring plan and the other provider.
        import json
        p.uncheck('[data-offer=paypal] [data-offer-enable]')
        stripe.locator('[data-delivery-option=membership]').uncheck()
        stripe.locator('[data-delivery-option=largeFile]').uncheck()
        for option in ('emailDelivery','largeFile'):
            if option=='largeFile':
                stripe.locator('[data-delivery-option=emailDelivery]').uncheck()
                stripe.locator('[data-delivery-option=largeFile]').check()
            with p.expect_download() as dl:
                p.click('#kit-dl')
            with ZipFile(dl.value.path()) as z:
                config=z.read('.env.example')
                assert b'PAYPAL' not in config and b'invoice.paid' not in z.read('README.txt')
                product,=json.loads(z.read('private/catalog.json'))['products']
                assert 'interval' not in product
                assert ('emailDelivery' in product)==(b'RESEND_API_KEY=' in config)==(option=='emailDelivery')
                assert ('asset' in product)==(b'DOWNLOAD_DIR=' in config)==(option=='largeFile')
                assert b'One-time payment' in z.read('public/index.html')
                assert b'Renews every' not in z.read('public/index.html')
        p.goto(base+'app.html#war-publish')
        expect(p.locator('#pub-dry')).to_be_disabled()
        p.goto(base+'app.html#war-kit')
        p.click('.builder-earn summary')
        stripe.locator('[data-auto-delivery]').uncheck()
        p.uncheck('[data-offer=paypal] [data-offer-enable]')
        expect(stripe.locator('[data-offer-field=url]')).to_have_value('https://buy.stripe.com/aB1234567890abcdef')
        expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with ZipFile(dl.value.path()) as z:
            assert 'index.html' in z.namelist() and 'buy.stripe.com' in z.read('index.html').decode()
            assert all(name.endswith(('.html','.txt','.xml')) for name in z.namelist())
            for name in z.namelist():
                assert all(v not in z.read(name) for v in (b'_store/',b'paid-only',b'cHJpdmF0ZSBhdHRhY2htZW50'))
        assert not errors,errors
    print('通过：自动交付默认关闭、私有部署包隔离、禁止静态直发和旧收款链接恢复',flush=True)


def check_provider_sites(browser, base):
    from zipfile import ZipFile
    out = os.environ.get('GEFEI_SHOTS')
    if out:
        Path(out).mkdir(exist_ok=True,parents=True)
    origin = 'https://shop.my-site.org'
    client = 'ca-pub-1234567890123456'
    google = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+client
    stripe = 'https://buy.stripe.com/aB1234567890abcdef?utm_source=site&utm_medium=tools'
    paypal = 'https://www.paypal.com/ncp/payment/ABCDEF1234567'
    ads_line = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n'
    errors,requests,pages = [],[],{}
    # Keep all provider traffic inside the test. No ad impressions, charges or account access.
    def respond(route):
        url = route.request.url
        if url in pages:
            route.fulfill(content_type='text/html',body=pages[url])
            return
        if url.endswith('/favicon.ico'):
            route.fulfill(status=204)
            return
        requests.append(url)
        if url == google:
            route.fulfill(content_type='application/javascript',body='window.adLoaded = true',
                          headers={'Access-Control-Allow-Origin':'*'})
        elif url in (stripe,paypal):
            route.fulfill(content_type='text/html',body='<h1>Hosted checkout</h1>')
        else:
            route.abort()

    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        ctx.route('https://**/*',respond)
        ctx.on('page',lambda tab:tab.on('pageerror',lambda e:errors.append(str(e))))
        p = ctx.new_page()
        p.goto(base+'app.html#war-kit')
        p.fill('#kit-domain',origin+'/Tools/')
        p.click('.builder-earn summary')
        def files():
            return p.evaluate('QuestTools.files(QuestApp.get().kit).map(f=>[f.name,f.text])')
        initial = files()
        assert len(initial) == 3
        assert 'adsbygoogle' not in initial[0][1] and 'Stripe' not in initial[0][1]
        p.check('[data-ads-enable]')
        for bad in ['pub-12345','pub-0000000000000000','pub-1234567890123456" invalid']:
            p.fill('[data-publisher]',bad)
            expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
            assert len(files()) == 1 and 'adsbygoogle' not in files()[0][1]
        p.fill('[data-publisher]',client[3:])
        p.fill('[data-ads-privacy]','javascript:alert(1)')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        p.fill('[data-ads-privacy]',origin+'/privacy/')
        p.select_option('[data-ads-mode]','verify')
        verification = dict(files())
        assert verification['ads.txt'] == ads_line and client in verification['index.html']
        assert 'adsbygoogle' not in verification['index.html']
        p.select_option('[data-ads-mode]','auto')
        assert 'adsbygoogle' in files()[0][1]
        p.click('#kit-advanced summary')
        with p.expect_download() as dl:
            p.click('[data-dl="ads.txt"]')
        assert dl.value.path().read_text() == ads_line
        for key,title,url,bad in [
            ('stripe','Website review',stripe,['https://buy.stripe.com/test_123456789',
              'https://checkout.stripe.com/pay/example','https://buy.stripe.com.invalid.org/abcdefghijk',
              'https://buy.stripe.com/abcdefghijk?client_secret=demo']),
            ('paypal','Support the project',paypal,['https://www.sandbox.paypal.com/ncp/payment/ABCDEFG',
              'https://paypal.com.invalid.org/ncp/payment/123456','https://paypal.com/signin'])]:
            group = p.locator('[data-offer="'+key+'"]')
            group.locator('[data-offer-enable]').check()
            group.locator('[data-offer-field=title]').fill(title)
            if key == 'stripe':
                group.locator('[data-offer-field=price]').fill('USD 49')
            control = group.locator('[data-offer-field=url]')
            for invalid in bad:
                control.fill(invalid)
                expect(group.locator('[data-offer-test]')).to_be_hidden()
                expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
                assert len(files()) == 1 and invalid not in files()[0][1]
            control.fill(url)
            expect(group.locator('[data-offer-test]')).to_have_attribute('href',url)
            expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert 'client_secret' not in p.evaluate('key => localStorage.getItem(key)',SAVE)
        p.reload()
        p.click('.builder-earn summary')
        expect(p.locator('[data-publisher]')).to_have_value(client[3:])
        expect(p.locator('[data-offer-enable]:checked')).to_have_count(2)
        p.fill('#kit-domain','')
        draft = files()
        assert len(draft) == 1 and not any(t in draft[0][1] for t in (client,'adsbygoogle','buy.stripe.com','www.paypal.com'))
        p.fill('#kit-domain',origin+'/Tools/')
        p.click('[data-mode=toolbox]')
        p.locator('[data-offer=stripe] [data-offer-field=scope]').select_option('json')
        assert 'adsbygoogle' in files()[0][1] and 'buy.stripe.com' in files()[0][1]
        p.click('[data-layout=multi]')
        if out:
            p.set_viewport_size({'width':1280,'height':900})
            p.locator('.builder-earn').screenshot(path=Path(out)/'providers.png')
        p.click('#kit-open-preview')
        frame = p.frame_locator('#kit-frame')
        expect(frame.locator('[data-kind=paypal]')).to_be_visible()
        frame.locator('.tile[href="json-formatter/"]').click()
        expect(frame.locator('[data-kind=stripe]')).to_contain_text('USD 49')
        p.click('#modal-root .rank-detail-close')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            assert z.testzip() is None and z.read('ads.txt').decode() == ads_line
            z.extractall(tmp)
            for name in z.namelist():
                if not name.endswith('.html'):
                    continue
                html = z.read(name).decode()
                assert html.count('google-adsense-account" content=') == 1 and html.count('adsbygoogle.js') == 1
                assert 'manage personalized ads' in html and 'Inputs stay in this tab.' not in html
                assert origin+'/privacy/' in html
                assert ('buy.stripe.com' in html) == name.startswith('json-formatter/')
                pages[origin+'/Tools/'+name[:-10]] = html
            live = ctx.new_page()
            live.goto((Path(tmp)/'index.html').as_uri())
            pages['https://staging.my-site.org/'] = pages[origin+'/Tools/']
            live.goto('https://staging.my-site.org/')
            pages[origin+'/staging/'] = pages[origin+'/Tools/']
            live.goto(origin+'/staging/')
            assert not requests,requests
            live.goto(origin+'/Tools/')
            live.click('.tile[href="json-formatter/"]')
            expect(live.locator('script[src*="adsbygoogle"]')).to_have_count(1)
            assert live.evaluate('window.adLoaded && document.querySelector("script[src*=adsbygoogle]").async')
            assert requests == [google,google],requests
            live.fill('#json','{"count":42}')
            live.click('#format')
            expect(live.locator('#answer')).to_have_text('Valid JSON')
            assert live.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if out:
                live.screenshot(path=Path(out)/'checkout-mobile.png',full_page=True)
            for key,url in [('stripe',stripe),('paypal',paypal)]:
                with ctx.expect_page() as opened:
                    live.click('[data-kind="'+key+'"]')
                expect(opened.value.locator('h1')).to_have_text('Hosted checkout')
                expect(opened.value).to_have_url(url)
                opened.value.close()
            assert requests == [google,google,stripe,paypal],requests
            live.close()
        # Simulate updating an existing ads.txt and re-publishing the same file.
        merged = p.evaluate("""async () => {
          const real = window.fetch, files = QuestTools.files(QuestApp.get().kit).filter(f => f.name==='ads.txt');
          let old = '# Existing vendor', writes = 0;
          window.fetch = async (url,opts) => {
            if (opts.method==='PUT') {writes++; old=atob(JSON.parse(opts.body).content);}
            return {ok:true,status:200,text:async()=>JSON.stringify({sha:'1',content:btoa(old)})};
          };
          try {
            for(let i=0;i<2;i++) await QuestWorkbench.publish({owner:'demo',repo:'local',base:'https://local.invalid'},files);
            return [old,writes];
          } finally {window.fetch=real;}
        }""")
        assert merged == ['# Existing vendor\n'+ads_line,1]
        p.click('[data-mode=single]')
        p.uncheck('[data-ads-enable]')
        p.uncheck('[data-offer=stripe] [data-offer-enable]')
        p.uncheck('[data-offer=paypal] [data-offer-enable]')
        assert files() == initial
        p.evaluate("""key => {
          const state=QuestSave.loadSave();
          state.sites.items=[{id:'provider',name:'Provider',pageDraft:{template:'words',domain:'shop.my-site.org'}}];
          localStorage.setItem(key,JSON.stringify(state));
        }""",SAVE)
        p.goto(base+'app.html?site=provider#war-kit')
        p.click('.builder-earn summary')
        expect(p.locator('[data-ads-enable]')).not_to_be_checked()
        p.check('[data-ads-enable]')
        p.fill('[data-publisher]',client)
        pp=p.locator('[data-offer=paypal]')
        pp.locator('[data-offer-enable]').check()
        pp.locator('[data-offer-field=title]').fill('Project tips')
        pp.locator('[data-offer-field=url]').fill('https://paypal.me/Toolbox/5USD')
        p.reload()
        p.click('#project-preview summary')
        frame=p.frame_locator('#project-preview iframe')
        expect(frame.locator('[data-kind=paypal]')).to_have_attribute('href','https://paypal.me/Toolbox/5USD')
        expect(frame.locator('meta[name=google-adsense-account]')).to_have_attribute('content',client)
        expect(p.locator('#project-zip')).to_have_text('下载上线 ZIP')
        assert requests == [google,google,stripe,paypal]
        assert not errors,errors
    print('通过：AdSense 验证、投放范围、ads.txt 合并、Stripe / PayPal 模拟结账、草稿及默认关闭',flush=True)


def check_site_offers(browser, base):
    from zipfile import ZipFile
    out = os.environ.get('GEFEI_SHOTS')
    if out:
        Path(out).mkdir(exist_ok=True,parents=True)
    errors, visits = [], []
    host = 'https://partners.my-site.org/'
    def mock(route):
        visits.append(route.request.url)
        route.fulfill(content_type='text/html',body='<h1>Test destination</h1>')

    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        ctx.route(host+'**',mock)
        ctx.on('page', lambda tab: tab.on('pageerror',lambda e:errors.append(str(e))))
        p = ctx.new_page()
        p.goto(base+'app.html#war-kit')
        p.click('[data-mode=toolbox]')
        p.click('[data-layout=multi]')
        p.fill('#kit-domain','https://my-site.org/Pocket/')
        p.click('.builder-earn summary')
        expect(p.locator('[data-offer-enable]')).to_have_count(6)
        expect(p.locator('[data-ads-enable]')).not_to_be_checked()
        expect(p.locator('[data-offer-enable]:checked')).to_have_count(0)
        def files():
            return p.evaluate('QuestTools.files(QuestApp.get().kit).map(f=>f.text)')
        original = files()
        assert all('class="offer"' not in page for page in original)
        cases = {
            'ad':('Pocket Studio','home','top'),
            'affiliate':('Editor & Tools','json','middle'),
            'sponsor':('Support Pocket','all','bottom'),
            'service':('Consultation','tools','bottom')
        }
        def group(key):
            return p.locator('[data-offer="'+key+'"]')
        def destination(key):
            return host+key+'?ref=pocket&utm_medium=test#start'
        for key,(title,scope,position) in cases.items():
            panel = group(key)
            panel.locator('[data-offer-enable]').check()
            expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
            panel.locator('[data-offer-field=title]').fill(title)
            panel.locator('[data-offer-field=scope]').select_option(scope)
            panel.locator('[data-offer-field=position]').select_option(position)
            url = panel.locator('[data-offer-field=url]')
            if key == 'affiliate':
                for bad in ['javascript:alert(1)','//invalid.org','http://shop.org','https://user@shop.org','https://example.com','https://127.0.0.1/',host+'x'*2048]:
                    url.fill(bad)
                    expect(panel.locator('[data-offer-test]')).to_be_hidden()
                    assert not any('Editor &amp; Tools' in page for page in files())
                    expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
            url.fill(destination(key))
            expect(panel.locator('[data-offer-test]')).to_have_attribute('href',destination(key))
            expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        group('ad').locator('[data-offer-upload]').set_input_files(ROOT/'assets/icon-192.png')
        expect(group('ad').locator('img')).to_be_visible()
        group('affiliate').locator('[data-offer-add]').click()
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        group('affiliate').locator('[data-offer-delete]').last.click()
        group('service').locator('[data-offer-field=price]').fill('From $49')
        group('service').locator('[data-offer-field=action]').fill('Book a call')
        group('service').locator('[data-offer-field=description]').fill('Review <b>my page</b> & discuss options')
        p.uncheck('[data-include][value=json]')
        expect(group('affiliate').locator('[data-offer-status]')).to_contain_text('暂停')
        assert not any(host+'affiliate' in page for page in files())
        p.check('[data-include][value=json]')
        p.reload()
        p.click('.builder-earn summary')
        expect(p.locator('[data-offer-enable]:checked')).to_have_count(4)
        expect(group('service').locator('[data-offer-field=price]')).to_have_value('From $49')
        p.click('#kit-open-preview')
        frame = p.frame_locator('#kit-frame')
        expect(frame.locator('.offer')).to_have_count(2)
        frame.locator('.tile[href="json-formatter/"]').click()
        expect(frame.locator('.offer')).to_have_count(3)
        p.click('#modal-root .rank-detail-close')
        with p.expect_download() as download:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(download.value.path()) as z:
            assert z.testzip() is None and len(z.namelist()) == 5
            assert all(host not in z.read(path).decode() for path in ('sitemap.xml','robots.txt'))
            z.extractall(tmp)
            site = ctx.new_page()
            for path,keys in [('index.html',['ad','sponsor']),('word-counter/index.html',['sponsor','service']),
                              ('json-formatter/index.html',['affiliate','sponsor','service'])]:
                site.goto((Path(tmp)/path).as_uri())
                assert site.evaluate('document.documentElement.scrollWidth <= innerWidth')
                expect(site.locator('.offer')).to_have_count(len(keys))
                assert set(key for key in cases if host+key in site.content()) == set(keys)
                if path == 'index.html':
                    assert site.locator('.offer img').evaluate('img=>img.naturalWidth > 0')
                    assert not visits
                for key in keys:
                    title,_,position = cases[key]
                    link = site.locator(f'[data-position="{position}"] [data-kind="{key}"]')
                    expect(link).to_contain_text(title)
                    expect(link).to_have_attribute('href',destination(key))
                    rel = set(link.get_attribute('rel').split())
                    assert {'noopener','noreferrer'} <= rel
                    if key in ('ad','affiliate'):
                        assert {'sponsored','nofollow'} <= rel
                    if key == 'affiliate':
                        expect(link).to_contain_text('commission')
                    if key == 'service':
                        expect(link).to_contain_text('From $49')
                        expect(link).to_contain_text('Book a call')
                        expect(link.locator('b')).to_have_count(0)
                    if not any(host+key in visit for visit in visits):
                        with ctx.expect_page() as opened:
                            link.click()
                        expect(opened.value.locator('h1')).to_have_text('Test destination')
                        expect(opened.value).to_have_url(destination(key))
                        opened.value.close()
            assert len(visits) == 4
            site.fill('#json','[1,2]')
            site.click('#format')
            expect(site.locator('#answer')).to_have_text('Valid JSON')
            if out:
                site.screenshot(path=Path(out)/'offer-mobile.png',full_page=True)
            site.close()
        p.click('[data-layout=single]')
        p.click('#kit-open-preview')
        expect(frame.locator('.offer:visible')).to_have_count(2)
        frame.locator('.tile[href="#tool-json"]').click()
        expect(frame.locator('.offer:visible')).to_have_count(3)
        p.click('#modal-root .rank-detail-close')
        p.click('[data-mode=single]')
        expect(p.locator('[data-offer-summary]')).to_contain_text('2 项暂停')
        assert host+'sponsor' in files()[0] and host+'ad' not in files()[0]
        p.click('[data-mode=toolbox]')
        p.click('[data-layout=multi]')
        for key in cases:
            group(key).locator('[data-offer-enable]').uncheck()
        assert files() == original
        group('sponsor').locator('[data-offer-enable]').check()
        expect(group('sponsor').locator('[data-offer-field=url]')).to_have_value(destination('sponsor'))
        p.evaluate("""key => {
          const state=QuestSave.loadSave();
          state.sites.items=[{id:'earn',name:'Other',money:'Keep my plan',pageDraft:{template:'json',domain:'my-site.org'}}];
          localStorage.setItem(key,JSON.stringify(state));
        }""",SAVE)
        p.goto(base+'app.html?site=earn#war-kit')
        p.click('.builder-earn summary')
        expect(p.locator('[data-offer-enable]:checked')).to_have_count(0)
        group('service').locator('[data-offer-enable]').check()
        expect(p.locator('#project-zip')).to_have_text('下载离线草稿 ZIP')
        group('service').locator('[data-offer-field=title]').fill('Project only')
        group('service').locator('[data-offer-field=url]').fill(destination('service'))
        p.reload()
        p.click('#project-preview summary')
        frame = p.frame_locator('#project-preview iframe')
        expect(frame.locator('.offer')).to_have_count(1)
        expect(frame.locator('.offer')).to_contain_text('Project only')
        expect(p.locator('#project-zip')).to_have_text('下载上线 ZIP')
        assert p.evaluate('QuestApp.get().sites.items[0].money') == 'Keep my plan'
        assert not any('Project only' in page for page in files())
        assert not errors,errors
    print('通过：变现默认关闭、四类链接模拟跳转、配图、推广披露、按页投放、无效链接、禁用与项目隔离',flush=True)


def check_multi_page(browser, base):
    import json
    from zipfile import ZipFile
    from xml.etree import ElementTree
    from urllib.parse import urljoin
    errors = []
    out = os.environ.get('GEFEI_SHOTS')
    if out:
        Path(out).mkdir(exist_ok=True, parents=True)
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        ctx.on('page', lambda tab: tab.on('pageerror',lambda e:errors.append(str(e))))
        p = ctx.new_page()
        p.goto(base+'app.html#war-kit')
        p.click('[data-mode=toolbox]')
        expect(p.locator('[data-layout=single]')).to_have_attribute('aria-pressed','true')
        p.click('[data-layout=multi]')
        p.click('[data-all]')
        p.fill('#kit-keyword','Daily Helpers')
        p.click('.builder-design summary')
        p.fill('[data-brand-name]','Pocket & Co.')
        p.click('[data-add]')
        p.locator('[data-destination]').last.select_option('#tool-json')
        p.fill('[data-tool-label=json]', 'JSON Studio')
        row = p.locator('[data-seo-id=json]')
        row.locator('summary').click()
        slug = row.locator('[data-seo=slug]')
        title = 'Format JSON & check "syntax" <online>'
        desc = 'Paste a JSON document & validate it. Preserve spaces in strings and download the result.'
        slug.fill('tidy-json')
        row.locator('[data-seo=title]').fill(title)
        row.locator('[data-seo=desc]').fill(desc)
        expect(row.locator('[data-page-title]')).to_have_text(title)
        steps = ['Paste an object like {"a":1} & check the syntax.', 'Choose Format.']
        row.locator('[data-guide]').fill('\n'.join(steps))
        row.locator('[data-faq-add]').click()
        question = 'What if the string contains </script>?'
        answer = 'Keep "<script>" and & as text.\n不要改动原文。'
        row.locator('[data-faq=question]').last.fill(question)
        expect(row.locator('[data-issue]')).to_contain_text('补全')
        row.locator('[data-faq=answer]').last.fill(answer)
        row.locator('[data-related-mode]').select_option('manual')
        row.locator('[data-related][value=qr]').check()
        row.locator('[data-related][value=words]').check()
        p.uncheck('[data-include][value=qr]')
        expect(row.locator('[data-recommendations]')).to_have_text('Word Counter')
        p.check('[data-include][value=qr]')
        expect(row.locator('[data-recommendations]')).to_have_text('QR Code Generator · Word Counter')
        p.click('[data-seo-id=qr] summary')
        p.fill('[data-seo-id=qr] [data-seo=slug]', 'make-qr')
        p.fill('[data-tool-label=qr]', 'QR Maker')
        expect(row.locator('[data-recommendations]')).to_have_text('QR Maker · Word Counter')
        p.click('[data-seo-id=qr] summary')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        with p.expect_download() as draft:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(draft.value.path()) as z:
            assert len(z.namelist()) == 14
            assert all('name="robots" content="noindex"' in z.read(f).decode() and 'rel="canonical"' not in z.read(f).decode() for f in z.namelist())
            z.extractall(tmp)
            local = ctx.new_page()
            local.goto((Path(tmp)/'index.html').as_uri())
            local.locator('.tile[href="tidy-json/index.html"]').click()
            expect(local).to_have_title(title)
            expect(local.locator('.instructions li')).to_have_text(steps)
            local.click('.related a[href="../make-qr/index.html"]')
            expect(local.locator('h1')).to_have_text('QR Maker')
            local.click('.tool-switch a')
            expect(local.locator('.tile')).to_have_count(13)
            local.close()
        url = 'https://my-site.org/Tools/'
        p.fill('#kit-domain',url)
        row.locator('[data-faq-add]').click()
        row.locator('[data-faq=question]').last.fill(question.upper())
        row.locator('[data-faq=answer]').last.fill('Another answer')
        expect(row.locator('[data-issue]')).to_contain_text('重复')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        row.locator('summary').first.click()
        p.locator('.release-fixes button').first.click()
        expect(row.locator('[data-faq=question]').last).to_be_focused()
        row.locator('[data-faq-delete]').last.click()
        expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        for bad in ('../outside','bad/path','word-counter','CON','nul','file.html'):
            slug.fill(bad)
            expect(row.locator('[data-issue]')).not_to_be_empty()
            expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
            paths = p.evaluate('QuestTools.files(QuestApp.get().kit).map(f=>f.name)')
            assert len(paths) == len(set(paths)) == 14 and all('..' not in path for path in paths)
        slug.fill('tidy-json')
        row.locator('[data-seo=title]').fill('Daily Helpers · Pocket & Co.')
        p.locator('.release-fixes button').first.click()
        expect(row.locator('[data-seo=title]')).to_be_focused()
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        row.locator('[data-seo=title]').fill(title)
        expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        p.click('[data-layout=single]')
        assert p.evaluate('QuestTools.files(QuestApp.get().kit).length') == 3
        p.click('#kit-open-preview')
        panel = p.frame_locator('#kit-frame')
        panel.locator('.tile[href="#tool-json"]').click()
        expect(panel.locator('#tool-json .instructions li')).to_have_text(steps)
        panel.locator('#tool-json .related a').first.click()
        expect(panel.locator('#tool-qr')).to_be_visible()
        p.click('#modal-root .rank-detail-close')
        p.click('[data-layout=multi]')
        p.uncheck('[data-include][value=json]')
        p.check('[data-include][value=json]')
        p.reload()
        expect(row.locator('[data-page-path]')).to_have_text(url+'tidy-json/')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if out:
            row.locator('summary').click()
            p.locator('[data-page-settings]').screenshot(path=Path(out)/'seo-settings.png')
        p.click('#kit-open-preview')
        preview = p.frame_locator('#kit-frame')
        preview.locator('.tile[href="tidy-json/"]').click()
        expect(preview.locator('h1')).to_have_text('JSON Studio')
        expect(preview.locator('.faq summary').last).to_have_text(question)
        preview.locator('.related a').first.click()
        expect(preview.locator('h1')).to_have_text('QR Maker')
        p.locator('.site-preview-picker').select_option('tidy-json/index.html')
        preview.locator('#json').fill('{"tool":"works"}')
        preview.locator('#format').click()
        expect(preview.locator('#answer')).to_have_text('Valid JSON')
        preview.locator('.brand').click()
        expect(preview.locator('.tile')).to_have_count(13)
        p.locator('.site-preview-picker').select_option('word-counter/index.html')
        expect(preview.locator('#text')).to_be_visible()
        p.click('#modal-root .rank-detail-close')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(dl.value.path()) as z:
            assert z.testzip() is None and len(z.namelist()) == 16
            pages = [f for f in z.namelist() if f.endswith('.html')]
            locs = [n.text for n in ElementTree.fromstring(z.read('sitemap.xml')).findall('.//{*}loc')]
            assert len(locs) == len(set(locs)) == 14 and locs == [url+f[:-10] for f in pages]
            assert 'Sitemap: '+url+'sitemap.xml' in z.read('robots.txt').decode()
            assert 'qrcode-generator 2.0.4' not in z.read('index.html').decode()
            z.extractall(Path(tmp)/'Tools')
            with ThreadingHTTPServer(('127.0.0.1',0),partial(StaticHandler,directory=tmp)) as host:
                host.offline = threading.Event()
                threading.Thread(target=host.serve_forever,daemon=True).start()
                root = f'http://127.0.0.1:{host.server_port}/Tools/'
                try:
                    with browser.new_context(java_script_enabled=False,viewport={'width':320,'height':800}) as crawl:
                        tab = crawl.new_page()
                        titles, descriptions = set(), set()
                        for path, loc in zip(pages,locs):
                            assert tab.goto(root+path[:-10]).status == 200
                            expect(tab.locator('link[rel=canonical]')).to_have_attribute('href',loc)
                            expect(tab.locator('meta[property="og:url"]')).to_have_attribute('content',loc)
                            expect(tab.locator('meta[name=robots]')).to_have_count(0)
                            expect(tab.locator('h1')).to_have_count(1)
                            expect(tab.locator('h1')).to_be_visible()
                            titles.add(tab.title())
                            descriptions.add(tab.locator('meta[name=description]').get_attribute('content'))
                            links = tab.locator('a[href]').evaluate_all('nodes => nodes.map(a => a.href.split("#")[0])')
                            assert set(links) <= {urljoin(root,f[:-10]) for f in pages},(path,links)
                            assert urljoin(root,'tidy-json/') in links
                            if path == 'index.html':
                                expect(tab.locator('.tile')).to_have_count(13)
                            else:
                                expect(tab.locator('article')).to_have_count(1)
                                assert root in links
                                graph = json.loads(tab.locator('script[type="application/ld+json"]').text_content())['@graph']
                                nodes = {node['@type']:node for node in graph}
                                assert nodes['WebApplication']['url'] == loc
                                crumbs = nodes['BreadcrumbList']['itemListElement']
                                assert [it['item'] for it in crumbs] == [url,loc]
                                questions = nodes['FAQPage']['mainEntity']
                                assert [q['name'] for q in questions] == tab.locator('.faq summary').all_text_contents()
                                assert [q['acceptedAnswer']['text'] for q in questions] == tab.locator('.faq p').all_text_contents()
                                related = tab.locator('.related a').evaluate_all('links => links.map(a=>a.href)')
                                assert 1 <= len(related) <= 3 and len(related) == len(set(related)) and tab.url not in related
                                if path == 'tidy-json/index.html':
                                    expect(tab.locator('.instructions li')).to_have_text(steps)
                                    assert questions[-1]['name'] == question and questions[-1]['acceptedAnswer']['text'] == answer
                                    assert related == [root+'make-qr/',root+'word-counter/']
                                    tab.locator('.faq summary').last.click()
                                    expect(tab.locator('.faq p').last).to_be_visible()
                                else:
                                    assert len(questions) == 1 and question not in tab.content()
                                if path == 'image-compressor/index.html':
                                    assert related[0] == root+'image-converter/'
                            assert tab.evaluate('document.documentElement.scrollWidth <= innerWidth'),path
                        assert len(titles) == len(descriptions) == 14 and title in titles and desc in descriptions
                    tab = ctx.new_page()
                    tab.goto(root+'#tool-json')
                    expect(tab).to_have_url(root+'tidy-json/')
                    tab.reload()
                    expect(tab).to_have_title(title)
                    tab.fill('#json','[1,2, 3]')
                    tab.click('#minify')
                    expect(tab.locator('#output')).to_have_value('[1,2,3]')
                    tab.click('.related a[href="../word-counter/"]')
                    tab.fill('#text','one two three')
                    expect(tab.locator('#answer')).to_have_text('3')
                    tab.click('.brand')
                    expect(tab).to_have_url(root)
                    tab.close()
                finally:
                    host.shutdown()
        p.goto(base+'app.html#war-publish')
        # Wait for the outer frame to settle after the workspace route transition.
        p.locator('.wb-preview').scroll_into_view_if_needed()
        frame = p.frame_locator('.wb-preview')
        frame.locator('.tile[href="tidy-json/"]').click()
        expect(frame.locator('#json')).to_be_visible()
        p.evaluate("""key => {
          const s=QuestSave.loadSave();
          s.sites.items=[{id:'multi',name:'Pages',kw:'test',pageDraft:{template:'toolbox',domain:'my-site.org'}}];
          localStorage.setItem(key,JSON.stringify(s));
        }""", SAVE)
        p.goto(base+'app.html?site=multi#war-kit')
        p.click('[data-layout=multi]')
        domain=p.locator('#project-step [name=domain]')
        original=domain.input_value()
        domain.fill('https://example.com/tools/')
        expect(p.locator('#project-zip')).to_have_text('下载离线草稿 ZIP')
        p.get_by_role('button',name='修改部署网址').click()
        expect(domain).to_be_focused()
        domain.fill(original)
        expect(p.locator('[data-release-check]')).to_contain_text('静态托管')
        p.click('[data-seo-id=words] summary')
        p.fill('[data-seo-id=words] [data-seo=slug]','count')
        p.fill('[data-seo-id=words] [data-guide]','Count project words.')
        p.click('[data-seo-id=words] [data-faq-delete]')
        p.click('[data-seo-id=words] [data-faq-default]')
        p.click('[data-seo-id=words] [data-faq-delete]')
        p.select_option('[data-seo-id=words] [data-related-mode]','off')
        p.reload()
        p.click('#project-preview summary')
        frame = p.frame_locator('#project-preview iframe')
        frame.locator('.tile[href="count/"]').click()
        expect(frame.locator('link[rel=canonical]')).to_have_attribute('href','https://my-site.org/count/')
        expect(frame.locator('.instructions p')).to_have_text('Count project words.')
        expect(frame.locator('.faq,.related')).to_have_count(0)
        assert 'FAQPage' not in frame.locator('script[type="application/ld+json"]').text_content()
        expect(p.locator('#project-zip')).to_have_text('下载上线 ZIP')
        assert not errors,errors
    print('通过：多页面上线包、无脚本抓取、14 个独立 SEO 页面、路径校验、旧链接与三处预览',flush=True)


def check_toolbox(browser, base):
    from zipfile import ZipFile
    errors = []
    out = os.environ.get('GEFEI_SHOTS')
    if out:
        Path(out).mkdir(exist_ok=True,parents=True)
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        p = ctx.new_page()
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(base+'app.html#war-kit')
        p.fill('#kit-keyword','Original counter')
        p.click('[data-seo-id=words] summary')
        p.fill('[data-seo-id=words] [data-guide]','Paste your essay.')
        p.click('[data-seo-id=words] summary')
        p.click('[data-mode=toolbox]')
        expect(p.locator('[data-include]:checked')).to_have_count(2)
        p.check('[data-include][value=qr]')
        p.fill('[data-tool-label=qr]','QR Studio')
        p.click('.builder-row[data-index="2"] [data-move="-1"]')
        p.fill('#kit-keyword','Browser utilities')
        p.fill('#kit-domain','https://my-site.org/Pocket/')
        p.click('.builder-design summary')
        p.fill('[data-brand-name]','Pocket & Co.')
        p.click('[data-swatch="#3d4fa6"]')
        p.set_input_files('[data-logo]',ROOT/'assets/icon-192.png')
        expect(p.locator('[data-mark] img')).to_be_visible()
        p.locator('[data-label]').first.fill('Guide')
        p.click('[data-add]')
        last = p.locator('.builder-link').last
        last.locator('[data-destination]').select_option('#tool-qr')
        last.locator('[data-label]').fill('Quick QR')
        last.locator('[data-move="-1"]').click()
        p.click('[data-add]')
        last.locator('[data-destination]').select_option('external')
        last.locator('[data-label]').fill('More')
        last.locator('[data-url]').fill('javascript:alert(1)')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        assert 'javascript:alert' not in p.evaluate('QuestTools.files(QuestApp.get().kit)[0].text')
        last.locator('[data-url]').fill('https://example.org/link')
        expect(p.locator('#kit-dl')).to_have_text('下载离线草稿 ZIP')
        p.locator('.release-fixes button').first.click()
        expect(last.locator('[data-url]')).to_be_focused()
        last.locator('[data-url]').fill('https://my-site.org/more?x=1&y=2')
        expect(p.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        p.uncheck('[data-include][value=qr]')
        expect(p.locator('[data-link-status]')).to_contain_text('暂停')
        assert 'Quick QR' not in p.evaluate('QuestTools.files(QuestApp.get().kit)[0].text')
        p.check('[data-include][value=qr]')
        p.click('.builder-row[data-index="2"] [data-move="-1"]')
        p.reload()
        expect(p.locator('[data-tool-label=qr]')).to_have_value('QR Studio')
        expect(p.locator('#kit-keyword')).to_have_value('Browser utilities')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        p.click('#kit-open-preview')
        frame = p.frame_locator('#kit-frame')
        expect(frame.locator('.tile')).to_have_count(3)
        expect(frame.locator('.tile strong').nth(1)).to_have_text('QR Studio')
        expect(frame.locator('nav a').nth(1)).to_have_text('Quick QR')
        frame.locator('nav a').nth(1).click()
        frame.locator('#qr-payload').fill('Test')
        frame.locator('#qr-generate').click()
        expect(frame.locator('#qr-qr')).to_be_visible()
        frame.locator('.brand').click()
        expect(frame.locator('.gallery')).to_be_visible()
        p.click('#modal-root .rank-detail-close')
        p.click('[data-mode=single]')
        expect(p.locator('#kit-keyword')).to_have_value('Original counter')
        p.click('#kit-open-preview')
        expect(frame.locator('.brand')).to_have_text('Pocket & Co.')
        expect(frame.locator('.instructions p')).to_have_text('Paste your essay.')
        expect(frame.locator('.related')).to_have_count(0)
        expect(frame.locator('.tile')).to_have_count(0)
        frame.locator('#text').fill('one two')
        expect(frame.locator('#answer')).to_have_text('2')
        p.click('#modal-root .rank-detail-close')
        p.click('[data-mode=toolbox]')
        p.click('[data-all]')
        with p.expect_download() as dl:
            p.click('#kit-dl')
        with ZipFile(dl.value.path()) as z, TemporaryDirectory() as tmp:
            assert set(z.namelist()) == {'index.html','sitemap.xml','robots.txt'}
            assert b'https://my-site.org/Pocket/' in z.read('sitemap.xml')
            f = Path(tmp)/'index.html'
            f.write_bytes(z.read('index.html'))
            site = ctx.new_page()
            site.on('pageerror',lambda e:errors.append(str(e)))
            site.goto(f.as_uri())
            expect(site.locator('link[rel=canonical]')).to_have_attribute('href','https://my-site.org/Pocket/')
            expect(site.locator('meta[name=theme-color]')).to_have_attribute('content','#3d4fa6')
            expect(site.locator('.tile')).to_have_count(13)
            expect(site.locator('nav a').last).to_have_attribute('href','https://my-site.org/more?x=1&y=2')
            assert site.evaluate("document.querySelector('.brand img').naturalWidth === 96")
            assert site.evaluate("new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size === document.querySelectorAll('[id]').length")
            if out:
                site.screenshot(path=Path(out)/'box-mobile.png',full_page=True)
                site.set_viewport_size({'width':1280,'height':900})
                site.screenshot(path=Path(out)/'box-desktop.png',full_page=True)
                site.set_viewport_size({'width':390,'height':844})
            site.click('.tile[href="#tool-words"]')
            site.fill('#words-text','one two three')
            expect(site.locator('#words-answer')).to_have_text('3')
            picker = site.locator('.tool-switch select')
            for name in ('json','compress','convert','resize','crop','rotate','pdf','percent','timestamp','qr','timer','discount'):
                picker.select_option('#tool-'+name)
                expect(site.locator('#tool-'+name)).to_be_visible()
                assert site.evaluate('document.documentElement.scrollWidth <= innerWidth'),name
                if name == 'json':
                    site.fill('#json-json','{"a":42}')
                    site.click('#json-format')
                    expect(site.locator('#json-answer')).to_have_text('Valid JSON')
                if name == 'timer':
                    site.click('#timer-start')
            site.fill('#discount-price','50')
            expect(site.locator('#discount-answer')).to_have_text('$36.00')
            expect(site.locator('#timer-status')).to_have_text('Running')
            expect(site.locator('#words-answer')).to_have_text('3')
            site.go_back()
            expect(site.locator('#tool-timer')).to_be_visible()
            site.click('#timer-pause')
            picker.select_option('#tool-words')
            expect(site.locator('#words-text')).to_have_value('one two three')
            site.goto(f.as_uri()+'#tool-json')
            site.reload()
            expect(site.locator('#tool-json')).to_be_visible()
            site.click('.tool-switch a')
            expect(site.locator('.gallery')).to_be_visible()
            site.close()
        p.evaluate("""key => {
          const s=QuestSave.loadSave();
          s.sites.items=[{id:'box',name:'Site',kw:'keyword',pageDraft:{template:'basic',intro:'Keep old copy'}}];
          localStorage.setItem(key,JSON.stringify(s));
        }""", SAVE)
        p.goto(base+'app.html?site=box#war-kit')
        p.select_option('[name=template]','toolbox')
        p.uncheck('[data-include][value=qr]')
        p.check('[data-include][value=percent]')
        p.check('[data-include][value=timer]')
        p.click('.builder-design summary')
        p.fill('[data-brand-name]','Project tools')
        p.reload()
        p.click('#project-preview summary')
        frame = p.frame_locator('#project-preview iframe')
        expect(frame.locator('.brand')).to_contain_text('Project tools')
        expect(frame.locator('.tile')).to_have_count(4)
        assert 'qrcode-generator 2.0.4' not in p.locator('#project-preview iframe').get_attribute('srcdoc')
        p.select_option('[name=template]','basic')
        expect(p.locator('[name=intro]')).to_have_value('Keep old copy')
        assert p.evaluate("QuestApp.get().kit.design.brand") == 'Pocket & Co.'
        assert not errors,errors
    print('通过：工具箱组合、排序、改名、Logo、配色与导航、十三工具独立运行、历史与草稿兼容',flush=True)


def check_tool_sites(browser, base):
    from zipfile import ZipFile
    from xml.etree import ElementTree
    errors = []
    out = os.environ.get('GEFEI_SHOTS')
    if out:
        Path(out).mkdir(exist_ok=True, parents=True)
    # Playwright's service_workers='block' injects navigator.serviceWorker reads in sandboxed previews.
    with browser.new_context(viewport={'width':390, 'height':844}) as ctx:
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base+'app.html#war-kit')
        expect(page.locator('#kit-tpl-words')).to_be_checked()
        expect(page.locator('[name=kit-template]')).to_have_count(17)
        expect(page.locator('#kit-advanced')).not_to_have_attribute('open','')
        expect(page.locator('#kit-preview')).to_be_hidden()
        expect(page.locator('#kit-dl')).to_be_visible()
        page.locator('.kit-original summary').click()
        page.locator('#kit-tpl-tool').check()
        page.locator('#kit-keyword').fill('Legacy title')
        page.locator('#kit-intro').fill('Keep my original draft.')
        page.locator('#kit-tpl-discount').check()
        page.locator('#kit-keyword').fill('Savings & discounts')
        page.locator('#kit-tpl-words').check()
        page.reload()
        page.locator('.kit-original summary').click()
        page.locator('#kit-tpl-tool').check()
        expect(page.locator('#kit-intro')).to_have_value('Keep my original draft.')
        expect(page.locator('#kit-keyword')).to_have_value('Legacy title')
        page.locator('#kit-tpl-discount').check()
        expect(page.locator('#kit-keyword')).to_have_value('Savings & discounts')
        page.locator('#kit-open-preview').click()
        preview = page.frame_locator('#kit-frame')
        expect(preview.locator('#answer')).to_have_text('$72.00')
        preview.locator('#price').fill('50')
        expect(preview.locator('#answer')).to_have_text('$36.00')
        page.locator('#modal-root .rank-detail-close').click()
        page.locator('#kit-advanced summary').click()
        expect(page.locator('#kit-preview')).to_be_visible()
        expect(page.locator('#kit-advanced [data-ai-kit]')).to_have_count(1)
        expect(page.locator('[data-dl="index.html"]')).to_be_visible()
        expect(page.locator('#kit-publish')).to_be_hidden()
        expect(page.locator('[data-dl="sitemap.xml"]')).to_be_hidden()
        button = page.locator('#kit-dl')
        expect(button).to_have_text('下载离线草稿 ZIP')
        with page.expect_download() as dl:
            button.click()
        with ZipFile(dl.value.path()) as archive:
            assert archive.namelist() == ['index.html']
            html = archive.read('index.html').decode()
            assert 'noindex' in html and 'canonical' not in html and 'mailto:' not in html
        page.locator('#kit-keyword').fill('')
        for invalid in ('http://my-site.org', 'https://name.example', 'https://localhost', 'https://u:p@my-site.org',
                        'https://my-site.org/abc?test=1', 'https://my-site.org/index.html'):
            page.locator('#kit-domain').fill(invalid)
            expect(button).to_have_text('下载离线草稿 ZIP')
        page.locator('[data-release-check] button').first.click()
        expect(page.locator('#kit-domain')).to_be_focused()
        address = 'https://my-site.org/Tools/'
        page.locator('#kit-domain').fill(address)
        page.locator('#kit-email').fill('oops')
        page.locator('#kit-advanced summary').click()
        page.get_by_role('button',name='修改公开邮箱').click()
        expect(page.locator('#kit-email')).to_be_focused()
        expect(button).to_have_text('下载离线草稿 ZIP')
        page.locator('#kit-email').fill('')
        site = ctx.new_page()
        site.on('pageerror', lambda e: errors.append(str(e)))
        requests = []
        site.on('request', lambda request: requests.append(request.url) if request.url.startswith('http') else None)
        for name in ['discount','words','percent','compress','convert','resize','crop','rotate','pdf','json','qr','timestamp','timer']:
            page.locator('#kit-tpl-'+name).check()
            expect(button).to_have_text('下载上线 ZIP')
            expect(page.locator('#kit-publish')).to_be_visible()
            expect(page.locator('[data-dl="sitemap.xml"]')).to_be_visible()
            with page.expect_download() as dl:
                button.click()
            assert dl.value.suggested_filename.endswith('-site.zip')
            with ZipFile(dl.value.path()) as archive:
                assert archive.testzip() is None
                html = archive.read('index.html').decode()
                assert 'Sitemap: '+address+'sitemap.xml' in archive.read('robots.txt').decode()
                assert ElementTree.fromstring(archive.read('sitemap.xml')).find('.//{*}loc').text == address
                assert all(x not in html for x in ['noindex','mailto:','YOURBRAND','PASTE_CODE','yourbrand.example'])
            with TemporaryDirectory() as tmp:
                index = Path(tmp)/'index.html'
                index.write_text(html, encoding='utf-8')
                site.goto(index.as_uri())
                expect(site.locator('h1')).to_have_count(1)
                expect(site.locator('link[rel=canonical]')).to_have_attribute('href',address)
                assert site.evaluate('document.documentElement.scrollWidth <= innerWidth')
                answer = site.locator('#answer')
                if name == 'discount':
                    if out:
                        site.screenshot(path=str(Path(out)/'discount-mobile.png'),full_page=True)
                        site.set_viewport_size({'width':1280,'height':940})
                        site.screenshot(path=str(Path(out)/'discount-desktop.png'),full_page=True)
                        site.set_viewport_size({'width':390,'height':844})
                    expect(answer).to_have_text('$72.00')
                    site.fill('#one','100')
                    expect(answer).to_have_text('$0.00')
                    site.fill('#one','101')
                    expect(answer).to_have_text('—')
                    site.click('#reset')
                    site.fill('#two','')
                    expect(answer).to_have_text('$80.00')
                elif name == 'words':
                    site.fill('#text','Hello world 👋')
                    expect(answer).to_have_text('2')
                    expect(site.locator('#chars')).to_have_text('13')
                    site.click('#clear')
                    expect(answer).to_have_text('0')
                elif name == 'percent':
                    expect(answer).to_have_text('30')
                    site.select_option('#mode','share')
                    expect(answer).to_have_text('7.5%')
                    site.fill('#b','0')
                    expect(answer).to_have_text('—')
                    site.select_option('#mode','change')
                    site.fill('#a','80')
                    site.fill('#b','100')
                    expect(answer).to_have_text('25%')
                    site.click('#swap')
                    expect(answer).to_have_text('-20%')
                elif name=='pdf':
                    site.set_input_files('#file',ROOT/'assets/apple-touch-icon.png')
                    site.select_option('#paper','fit')
                    site.click('#process')
                    with site.expect_download() as saved:
                        site.click('#download')
                    pdf=saved.value.path().read_bytes()
                    assert pdf.startswith(b'%PDF-1.4') and b'/MediaBox [0 0 135 135]' in pdf
                    site.click('#clear')
                    expect(site.locator('#download')).to_be_hidden()
                elif name in ('compress','convert','resize','crop','rotate'):
                    import base64
                    # A 640 x 360 source with an alpha region and high-frequency detail.
                    source = site.evaluate("""() => {
                      const c = document.createElement('canvas');
                      c.width = 640; c.height = 360;
                      const ctx = c.getContext('2d');
                      for(let y=0;y<360;y++) for(let x=64;x<640;x++) {
                        ctx.fillStyle = 'rgb('+[x%256,y%256,x*y%256]+')';
                        ctx.fillRect(x,y,1,1);
                      }
                      return c.toDataURL().split(',')[1];
                    }""")
                    original = base64.b64decode(source)
                    site.set_input_files('#file', {'name':'red.png', 'mimeType':'image/png', 'buffer':original})
                    if name == 'compress':
                        site.fill('#limit','320')
                        site.fill('#quality','68')
                    else:
                        if name in ('crop','rotate'):
                            expect(site.locator('#stage')).to_be_visible()
                        if name == 'resize':
                            site.fill('#width','320')
                            site.fill('#height','320')
                        site.select_option('#format','image/webp')
                    site.click('#process')
                    expect(site.locator('#preview')).to_be_visible()
                    with site.expect_download() as image:
                        site.click('#download')
                    result = image.value.path().read_bytes()
                    if name == 'compress':
                        assert result.startswith(b'\xff\xd8') and len(result) < len(original)
                        expect(site.locator('#stats')).to_contain_text('320 × 180')
                    else:
                        assert result[8:12] == b'WEBP'
                        dims={'resize':[320,320],'crop':[288,288],'rotate':[360,640],'convert':[640,360]}[name]
                        expect(site.locator('#stats')).to_contain_text(' × '.join(map(str,dims)))
                    decoded = site.evaluate("""async () => {
                      const img = document.querySelector('#preview');
                      await img.decode();
                      const ctx = document.createElement('canvas').getContext('2d');
                      ctx.drawImage(img,0,0);
                      return [img.naturalWidth,img.naturalHeight,...ctx.getImageData(0,0,1,1).data];
                    }""")
                    if name == 'compress':
                        assert decoded[:2] == [320,180] and min(decoded[2:]) > 245,decoded
                        site.fill('#target','5')
                        expect(site.locator('#download')).to_be_hidden()
                        site.click('#process')
                        with site.expect_download() as limited:
                            site.click('#download')
                        assert 0 < limited.value.path().stat().st_size <= 5000
                        site.fill('#target','0')
                        site.click('#process')
                        expect(site.locator('#error')).to_contain_text('KB')
                        expect(site.locator('#download')).to_be_hidden()
                        site.fill('#target','')
                    else:
                        assert decoded[:2] == dims and decoded[-1] == (255 if name == 'crop' else 0),decoded
                        if name in ('crop','rotate'):
                            if name=='crop':
                                site.fill('#horizontal','0')
                            else:
                                site.select_option('#turn','0')
                                site.select_option('#flip','horizontal')
                            expect(site.locator('#download')).to_be_hidden()
                            site.click('#process')
                            expect(site.locator('#preview')).to_be_visible()
                            alpha=site.evaluate('''async () => {
                                const img=document.getElementById('preview'); await img.decode();
                                const ctx=document.createElement('canvas').getContext('2d');
                                ctx.drawImage(img,0,0);
                                return ctx.getImageData(0,0,1,1).data[3];
                            }''')
                            assert alpha==(0 if name=='crop' else 255)
                        if name == 'resize':
                            site.select_option('#framing','crop')
                            expect(site.locator('#download')).to_be_hidden()
                            site.click('#process')
                            expect(site.locator('#preview')).to_be_visible()
                            assert site.evaluate('''async () => {
                              const img = document.querySelector('#preview');
                              await img.decode();
                              const ctx = document.createElement('canvas').getContext('2d');
                              ctx.drawImage(img,0,0);
                              return ctx.getImageData(0,0,1,1).data[3]===255;
                            }''')
                            site.fill('#height','')
                            site.click('#process')
                            expect(site.locator('#stats')).to_contain_text('320 × 180')
                        site.select_option('#format','image/png')
                        expect(site.locator('#download')).to_be_hidden()
                        site.click('#process')
                        with site.expect_download() as png:
                            site.click('#download')
                        assert png.value.path().read_bytes().startswith(b'\x89PNG')
                    site.set_input_files('#file', {'name':'bad.png','mimeType':'image/png','buffer':b'broken image'})
                    if name in ('crop','rotate'):
                        expect(site.locator('#process')).to_be_disabled()
                    else:
                        site.click('#process')
                    expect(site.locator('#error')).to_contain_text('Cannot read')
                    expect(site.locator('#download')).to_be_hidden()
                elif name == 'json':
                    source = '{"n":900719925474099312345,"txt":"a   b,[]","txt":-0.50,"a":[{},true,null]}'
                    site.fill('#json',source)
                    site.click('#format')
                    expect(answer).to_have_text('Valid JSON')
                    expect(site.locator('#copy')).to_be_visible()
                    pretty = site.input_value('#output')
                    assert '\n  "n": 900719925474099312345,' in pretty and 'a   b,[]' in pretty
                    site.fill('#json',pretty)
                    site.click('#minify')
                    expect(site.locator('#output')).to_have_value(source)
                    with site.expect_download() as json_file:
                        site.click('#download')
                    assert json_file.value.path().read_text() == source
                    site.fill('#json','{"x":}')
                    site.click('#format')
                    expect(site.locator('#error')).to_contain_text('Invalid JSON')
                    expect(site.locator('#download')).to_be_hidden()
                elif name == 'qr':
                    site.fill('#payload','https://my-site.org/Tools/?q=工具')
                    site.click('#generate')
                    expect(site.locator('#qr')).to_be_visible()
                    with site.expect_download() as qr_file:
                        site.click('#download')
                    code = qr_file.value.path().read_bytes()
                    assert code.startswith(b'\x89PNG')
                    if out:
                        (Path(out)/'qr-test.png').write_bytes(code)
                        site.screenshot(path=str(Path(out)/'qr-mobile.png'), full_page=True)
                    site.fill('#payload','x'*2332)
                    site.click('#generate')
                    expect(site.locator('#error')).to_contain_text('Shorten')
                    expect(site.locator('#download')).to_be_hidden()
                elif name == 'timestamp':
                    site.fill('#stamp','0')
                    site.click('#from-stamp')
                    expect(answer).to_have_text('1970-01-01T00:00:00.000Z')
                    site.fill('#stamp','-0.001')
                    site.click('#from-stamp')
                    expect(site.locator('#milliseconds')).to_have_text('-1')
                    site.select_option('#unit','ms')
                    expect(site.locator('#stamp')).to_have_value('-1')
                    expect(answer).to_have_text('1969-12-31T23:59:59.999Z')
                    site.fill('#stamp','1704067200123')
                    site.click('#from-stamp')
                    expect(answer).to_have_text('2024-01-01T00:00:00.123Z')
                    site.fill('#date','2000-01-01T00:00:00.125')
                    site.click('#from-date')
                    expect(site.locator('#seconds')).to_have_text('946684800.125')
                    site.fill('#stamp','123xyz')
                    site.click('#from-stamp')
                    expect(answer).to_have_text('—')
                else:
                    site.fill('#minutes','0')
                    expect(site.locator('#start')).to_be_disabled()
                    site.fill('#seconds','2')
                    site.click('#start')
                    site.click('#pause')
                    expect(site.locator('#status')).to_have_text('Paused')
                    site.click('#start')
                    expect(site.locator('#status')).to_have_text('Time’s up!')
                    site.click('#reset')
                    expect(answer).to_have_text('00:02')
        assert not requests, requests
        page.evaluate("""key => {
          const s = QuestSave.loadSave();
          s.sites.items = [{id:'alpha', name:'Alpha', kw:'old topic', pageDraft:{template:'compare',intro:'My comparison'}}];
          localStorage.setItem(key,JSON.stringify(s));
        }""",SAVE)
        page.goto(base+'app.html?site=alpha#war-kit')
        editor = page.locator('#project-step')
        picker = editor.locator('select[name=template]')
        picker.select_option('percent')
        editor.locator('[name=domain]').fill(address)
        editor.locator('#project-advanced summary').click()
        editor.locator('[name=email]').fill('hello@my-site.org')
        title = '15% & 20% </title><b>Test</b>'
        editor.locator('[name=keyword]').fill(title)
        page.reload()
        editor.locator('#project-preview summary').click()
        frame = editor.frame_locator('iframe')
        expect(frame.locator('h1')).to_have_text(title)
        expect(frame.locator('a[href^="mailto:"]')).to_have_text('hello@my-site.org')
        frame.locator('#a').fill('20')
        expect(frame.locator('#answer')).to_have_text('40')
        expect(editor.locator('#project-zip')).to_have_text('下载上线 ZIP')
        picker.select_option('qr')
        frame.locator('#payload').fill('preview download')
        frame.locator('#generate').click()
        with page.expect_download() as qr:
            frame.locator('#download').click()
        assert qr.value.path().read_bytes().startswith(b'\x89PNG')
        picker.select_option('compare')
        expect(editor.locator('[name=intro]')).to_have_value('My comparison')
        assert page.evaluate('QuestApp.get().sites.items[0].kw') == 'old topic'
        assert page.evaluate('QuestApp.get().kit.template') == 'timer'
    assert not errors,errors
    print('通过：13 个工具站 ZIP 离线运行、双入口交互、部署校验、旧模板切换与存档隔离', flush=True)


def check_core_flow(browser, base):
    with browser.new_context(viewport={'width':390, 'height':844}, service_workers='block') as context:
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + CHECKLIST)
        expect(page.locator('[data-mark=skip]')).to_have_count(1)
        page.locator('[data-mark=issue]').first.click()
        expect(page.locator('#next')).to_contain_text('优先复查')
        expect(page.locator('.check-help').first).to_have_attribute('open','')
        page.locator('[data-mark=skip]').click()
        for item in ['tags','gsc','sitemap','trust']:
            page.locator('#tasks [value=' + item + ']').check()
        page.locator('#new-site summary').click()
        page.locator('#archive-create [name=name]').fill('Coffee')
        address = page.locator('#archive-create [name=url]')
        before = page.evaluate('QuestSave.loadSave().kit')
        for invalid in ('https://coffee.example/app/', 'http://localhost:8765/', 'https://127.0.0.1/'):
            address.fill(invalid)
            page.locator('#archive-create button').click()
            expect(page.locator('#archive-error')).to_contain_text('公开网址')
            expect(address).to_be_focused()
            saved = page.evaluate('QuestSave.loadSave()')
            assert not saved['sites']['items'] and saved['kit'] == before
        address.fill('https://my-site.org/Coffee/')
        page.locator('#archive-create button').click()
        expect(page.locator('#check-scope')).to_contain_text('Coffee')
        expect(page.locator('#count')).to_contain_text('1 项待修复')
        expect(page.locator('#count')).to_contain_text('1 项不适用')
        page.locator('#tasks [value=https]').check()
        page.reload()
        expect(page.locator('#next')).to_contain_text('验收完成')
        state = page.evaluate('QuestSave.loadSave()')
        site = state['sites']['items'][0]
        assert site['publicUrl'] == 'https://my-site.org/Coffee/'
        assert site['checkExceptions'] == {'stats':'skip'}
        assert not site['launchChecks'].get('stats') and not state['kit']['checks'].get('https')
        assert 'q-s1-03' not in state['done']
        page.locator('#check-back').click()
        action = 'app.html?site=' + site['id'] + '#war-share'
        expect(page.locator('.wk-focus a')).to_have_attribute('href',action)
        page.goto(base)
        assert not errors, errors
        expect(page.locator('#home-cta')).to_have_attribute('href',action)
        expect(page.locator('.launch-steps [aria-current]')).to_have_attribute('href',action)
        if os.environ.get('GEFEI_SHOTS'):
            out = Path(os.environ['GEFEI_SHOTS'])
            out.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=out / 'project-home.png', animations='disabled')
        expect(page.locator('.camp-mobile [data-section=check]')).to_have_attribute('href', CHECKLIST + 'index.html?site=' + site['id'])
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('.launch-links a').first.click()
        page.locator('#kw-example').click()
        page.locator('#compare-keywords [type=submit]').click()
        page.locator('#kw-save-results button').click()
        page.locator('#kw-continue').click()
        expect(page.locator('.project-words')).to_contain_text('70 分')
        page.locator('[data-pick]').click()
        page.reload()
        expect(page.locator('[data-pick]')).to_be_disabled()
        page.goto(base + 'app.html#me-sites')
        expect(page.locator('.site-card a[target=_blank]')).to_have_attribute('href','https://my-site.org/Coffee/')
        page.goto(base + 'toolbox/keyword-score/')
        page.locator('#kw-example').click()
        page.locator('[name=kw]').fill('espresso timer')
        page.locator('#compare-keywords [type=submit]').click()
        page.locator('[name=destination]').select_option('board')
        page.locator('#kw-save-results button').click()
        page.goto(base + 'app.html?site=' + site['id'] + '#war-keywords')
        page.locator('.candidate-import select').select_option('0')
        page.locator('.candidate-import button').click()
        expect(page.locator('.project-words')).to_contain_text('espresso timer')
        assert page.evaluate('QuestApp.get().sites.items[0].kw') == 'coffee timer'
        page.goto(base + 'toolbox/keyword-score/?site=missing')
        page.locator('#kw-example').click()
        page.locator('#compare-keywords [type=submit]').click()
        expect(page.locator('#kw-save-results button')).to_be_disabled()
        assert not errors, errors
    print('通过：故障标记、可选统计、新建项目归档、首页和工作台一致、跨页保存评分及子目录网址', flush=True)


def check_pilot(browser, base):
    errors = []
    with browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block') as context:
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base + 'index.html?utm_source=community')
        page.locator('[data-cases]').click()
        page.locator('.field-row').last.click()
        expect(page.locator('.proof-count').first).to_contain_text('106 字符 · 描述 298')
        page.locator('.proof-version a').first.click()
        expect(page.locator('#seo-draft')).to_have_value('original')
        expect(page.locator('#seo-count')).to_contain_text('106 / 60')
        page.locator('#seo-draft').select_option('revision')
        expect(page.locator('#seo-count')).to_contain_text('54 / 60')
        expect(page.locator('#seo-feedback')).to_contain_text('文案已就绪')
        page.locator('.bench-foot a').last.click()
        page.locator('#tasks [value=tags]').check()
        page.locator('.support a').click()
        expect(page.locator('#inquiry-outline')).to_have_value('公开网址：\n遇到的问题（设备、操作、预期与实际结果）：\n最想先解决的一件事：\n可回复的邮箱：\n来源（选填）：社群')
        page.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined})")
        page.locator('#copy-outline').click()
        expect(page.locator('#outline-status')).to_contain_text('手动复制')
        events = page.evaluate("JSON.parse(localStorage.getItem('public-preview-events'))")
        assert [e['event'] for e in events] == ['home_view','case_index_view','article_view','tool_view','checklist_start','first_item_done','review_view']
        assert all(e['source']['channel'] == 'community' for e in events)
        page.goto(base + 'cases/discount-seo/?site=private-id&utm_source=article')
        page.locator('.proof-version a').last.click()
        expect(page.locator('#seo-draft')).to_have_value('revision')
        assert 'site=private-id' in page.url
        page.locator('.bench-foot a').last.click()
        expect(page.locator('#tasks input:disabled')).to_have_count(6)
        events = page.evaluate("localStorage.getItem('public-preview-events')")
        assert 'private-id' not in events and '"channel":"article"' in events
        response = page.goto(base + 'tools/pilot-ledger.html')
        if WEB_ROOT == ROOT and (ROOT / 'tools/pilot-ledger.html').is_file():
            expect(page.locator('#desk')).to_be_hidden()
        else:
            assert response.status == 404, '部署目录不应包含首单台账'
    if not (ROOT / 'tools/pilot-ledger.html').is_file():
        assert not errors, errors
        print('通过：SEO 文案、来源与项目隔离、咨询复制；部署版本不含私有台账', flush=True)
        return
    with browser.new_context(service_workers='block') as context:
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto((ROOT / 'tools/pilot-ledger.html').as_uri())
        page.set_default_timeout(5000)
        page.locator('#desk details summary').click()
        page.locator('#base').fill('https://example.com/project')
        assert 'project/cases/?utm_source=community' in page.locator('#invite').input_value()
        field = lambda k: page.locator(f'[name={k}]')
        field('code').fill('P01')
        field('lead').select_option('有效咨询')
        field('trial').select_option('独立核验')
        field('relation').select_option('非熟人')
        field('paid').fill('199')
        field('minutes').fill('60')
        page.locator('#submit').click()
        expect(page.locator('#totals dd').nth(3)).to_have_text('0 / 1')
        page.locator('#people button').first.click()
        field('delivery').select_option('已交付')
        field('refund').fill('200')
        page.locator('#submit').click()
        expect(page.locator('#error')).to_contain_text('退款不能高于')
        field('refund').fill('0')
        page.locator('#submit').click()
        field('fees').fill('1')
        field('outreach').fill('60')
        expect(page.locator('#totals dd').nth(3)).to_have_text('1 / 1')
        expect(page.locator('#totals dd').last).to_have_text('¥99.00')
        with page.expect_download() as download:
            page.locator('#save').click()
        page.locator('#people button').first.click()
        field('refund').fill('199')
        page.locator('#submit').click()
        expect(page.locator('#totals dd').nth(3)).to_have_text('0 / 1')
        page.once('dialog', lambda d: d.accept())
        page.locator('#file').set_input_files(download.value.path())
        expect(page.locator('#notice')).to_contain_text('已载入 1 条记录')
        expect(page.locator('#totals dd').last).to_have_text('¥99.00')
        page.locator('#file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{}'})
        expect(page.locator('#notice')).to_contain_text('未替换')
        expect(page.locator('#people tr')).to_have_count(1)
    assert not errors, errors
    print('通过：两版 SEO 文案、来源与项目隔离、咨询复制、私有台账交付退款与导入导出', flush=True)



def check_dashboard_tools(browser, base):
    context = browser.new_context(viewport={'width':390, 'height':844}, service_workers='block')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(base + 'toolbox/')
    page.locator('.hub-rows a').first.click()
    submit = page.locator('#compare-keywords [type=submit]')
    page.locator('#kw-example').click()
    submit.click()
    rows = page.locator('#kw-list li')
    expect(rows.first).to_contain_text('70 · 适合练手')
    page.locator('#kw-example').click()
    page.locator('[name=big]').fill('9')
    submit.click()
    expect(page.locator('#compare-keywords [role=status]')).to_contain_text('不能超过 10')
    page.locator('[name=big]').fill('3')
    submit.click()
    expect(rows).to_have_count(1)
    expect(rows.first).to_contain_text('66 ·')
    page.locator('#kw-example').click()
    page.locator('[name=kw]').fill('espresso timer')
    submit.click()
    expect(rows.first).to_contain_text('espresso timer')
    rows.first.locator('button').click()
    expect(rows).to_have_count(1)
    page.locator('.bench-foot a').last.click()
    page.locator('#seo-example').click()
    expect(page.locator('#seo-copy')).to_be_enabled()
    page.locator('[name=headline]').fill('A & B <Test>')
    expect(page.locator('#seo-feedback')).to_contain_text('标题未包含主词')
    assert '<title>A &amp; B &lt;Test&gt;</title>' in page.locator('#seo-source').input_value()
    page.locator('#seo-editor [type=reset]').click()
    expect(page.locator('#seo-copy')).to_be_disabled()
    assert not page.evaluate("localStorage.getItem('gefei-quest-save-v1')")
    page.goto(base + 'app.html#work')
    expect(page.locator('.wk-empty')).to_be_visible()
    page.evaluate("""() => QuestApp.update(s => { s.sites.items = [
        {id:'b',name:'暂停站',status:'暂停',logs:[{month:'2026-10',imp:25,cny:18.12}]},
        {id:'a',name:'咖啡计时器',status:'已上线',logs:[
            {month:'2026-09',clicks:2},{month:'2026-10',clicks:0,usd:0,note:'保留'}]}
        ]; return s; })""")
    page.reload()
    expect(page.locator('.wk-focus h3')).to_contain_text('咖啡计时器')
    metric = lambda k: page.locator(f'[data-metric={k}] dd').first
    expect(metric('imp')).to_have_text('25')
    expect(metric('clicks')).to_have_text('0')
    expect(metric('usd')).to_have_text('$0.00')
    expect(metric('cny')).to_have_text('¥18.12')
    page.locator('#wk-month').select_option('2026-09')
    expect(metric('clicks')).to_have_text('2')
    expect(metric('imp')).to_have_text('未记录')
    page.locator('#wk-project').select_option('a')
    expect(page.locator('.wk-current')).to_be_visible()
    expect(metric('cny')).to_have_text('未记录')
    page.locator('.wk-tools a').first.click()
    page.locator('.hub-rows a').nth(1).click()
    page.locator('.bench-foot a').last.click()
    expect(page.locator('#check-scope')).to_contain_text('咖啡计时器')
    page.goto(base + 'app.html?site=a#work')
    page.locator('.wk-report a').click()
    form = page.locator('#project-step form')
    form.locator('[name=month]').fill('2026-10')
    form.locator('button').click()
    expect(page.locator('#project-step [role=status]')).to_contain_text('至少填写')
    form.locator('[name=cny]').fill('0.09')
    form.locator('button').click()
    page.reload()
    assert page.evaluate('QuestApp.get().sites.items[1].logs[1]') == {
        'month':'2026-10', 'clicks':0, 'usd':0, 'cny':0.09, 'note':'保留'}
    page.goto(base + 'app.html#work')
    expect(metric('cny')).to_have_text('¥18.21')
    page.goto(base + 'app.html#me-sites')
    paused = page.locator('.site-card[data-site=b]')
    expect(paused.locator('circle.c-click, circle.c-inc')).to_have_count(0)
    expect(paused.locator('circle.c-cny')).to_have_count(1)
    expect(page.locator('.site-sum')).to_contain_text('$0.00 / ¥18.21')
    assert page.evaluate("QuestTools.sumLogs([{imp:0,clicks:'',usd:null}]).totals") == {
        'imp':0, 'clicks':None, 'usd':None, 'cny':None}
    assert not errors, errors
    context.close()
    print('通过：公开工具、项目跳转、月度统计、留空与真实零值、补录不覆盖', flush=True)



def check_launch_path(browser, base):
    for width in (320, 390, 1366):
        context = browser.new_context(viewport={'width':width, 'height':844})
        page = context.new_page()
        page.goto(base)
        expect(page.locator('#home-cta')).to_have_attribute('href', CHECKLIST + 'index.html')
        page.locator('.launch-receipt').click()
        expect(page).to_have_url(base + CASE + 'index.html')
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        expect(page.locator('tbody tr td:last-child')).to_have_text(['$68', '$70', '$72'])
        page.get_by_text('打开英文计算器').click()
        for a,x,c,y,result in [(20,'pct',15,'pct','68'), (20,'pct',10,'amt','70'), (10,'amt',20,'pct','72')]:
            for i,(v,t) in enumerate([(a,x),(c,y)]):
                page.locator('#discounts input').nth(i).fill(str(v))
                page.locator('#discounts select').nth(i).select_option(t)
            page.locator('#calculator button').last.click()
            expect(page.locator('#out .big')).to_have_text('$'+result+'.00')
        page.go_back()
        page.get_by_text('打开免费上线清单').click()
        page.get_by_text('手机打不开？').click()
        expect(page.locator('.check-help[open] p')).to_be_visible()
        expect(page.locator('#tasks [value=https]')).not_to_be_checked()
        page.locator('#tasks [value=https]').check()
        page.get_by_text('查看人工诊断样例与价格').click()
        if WEB_ROOT != ROOT or os.environ.get('GEFEI_LOCAL_PREVIEW') != '1':
            expect(page.locator('#lead, .local-only')).to_have_count(0)
        else:
            expect(page.locator('#lead')).to_be_hidden()
        expect(page.locator('.price')).to_have_text('¥199')
        email = (ROOT / 'content/review-email.txt').read_text().strip()
        if email:
            expect(page.locator('.contact-address')).to_have_attribute('href', 'mailto:' + email)
        else:
            expect(page.locator('.contact-address')).to_have_count(0)
            expect(page.get_by_text('目前尚未开放接单。', exact=True)).to_be_visible()
        page.get_by_text('先做免费自查').click()
        expect(page.locator('#tasks [value=https]')).to_be_checked()
        page.goto(base + CHECKLIST + '?site=missing')
        page.get_by_text('看计算器实测').click()
        page.get_by_text('查看这次检查的诊断报告').click()
        page.get_by_text('先做免费自查').click()
        expect(page.locator('#tasks input:disabled')).to_have_count(6)
        context.close()
    print('通过：自查入口、三组折扣实测、诊断往返与项目隔离', flush=True)


def check_fallback(browser, base):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=False)
    page = context.new_page()
    for path in ('', 'app.html#work'):
        page.goto(base + path)
        expect(page.locator('#app-fallback h1')).to_have_text('你的英文工具站，可以发布了吗？')
        assert page.evaluate('document.documentElement.scrollWidth') <= 390
    page.get_by_role('link', name='还没做出页面？看教程').click()
    expect(page).to_have_url(base + 'overview.html')
    context.close()

    context = browser.new_context()
    page = context.new_page()
    page.route('**/js/app.js', lambda route: route.abort())
    page.goto(base + 'app.html#work', wait_until='domcontentloaded')
    expect(page.locator('#app-fallback h1')).to_be_visible()
    page.get_by_role('link', name='免费开始自查').click()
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
            expect(page.locator('h1.hero-title')).to_have_text('你的英文工具站，可以发布了吗？')
            page.locator('#theme-switcher .nav-theme-btn').click()
            button = page.locator(f'#theme-switcher [data-theme-set={theme}]')
            button.click()
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            expect(button).to_have_attribute('aria-checked', 'true')
            assert page.evaluate("localStorage.getItem('gefei-theme')") == theme
            check_art(page, 'hero-voyage', theme)
            assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
            shot(f'{width}-{theme}-home')

            canvas = page.locator('.page-bg').evaluate('el => getComputedStyle(el).backgroundImage')
            assert f'/assets/bg/{theme}.webp' in canvas
            for route, art in (
                ('start', 'today-quest'),
                ('start', 'home-mid'),
                ('war-rank', 'rank-banner'),
                ('war-rank-agent', 'agent-banner'),
            ):
                page.evaluate('route => { location.hash = route; }', route)
                check_art(page, art, theme)
                header = page.locator('#section-head').evaluate('(el) => getComputedStyle(el).backgroundImage')
                assert f'assets/theme-kit/{theme}-voyage.svg' in header, (theme, route, header)
                footer = page.locator('#site-footer').evaluate('(el) => getComputedStyle(el).backgroundImage')
                assert f'assets/bg/foot/{theme}.webp' in footer, (theme, footer)
                assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
                shot(f'{width}-{theme}-{route}')

            nav = page.locator('.camp-mobile' if width == 390 else '.camp-sections')
            shell_metrics = None
            for section in ('home', 'learn', 'check', 'work', 'discover'):
                nav.locator(f'[data-section="{section}"]').click()
                expect(nav.locator('[data-section][aria-current]')).to_have_attribute('data-section', section)
                expect(page.locator('html')).to_have_attribute('data-theme', theme)
                assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
                assert page.locator('.page-bg').evaluate('el => getComputedStyle(el).backgroundImage') == canvas
                icon = nav.locator('[data-section=learn] .section-icon')
                expect(icon).to_be_visible()
                assert f'{theme}-icons.svg' in icon.evaluate('el => getComputedStyle(el).backgroundImage')
                metrics = page.evaluate("""() => {
                    const boxes = ['#site-nav', '#site-nav .brand', '#site-nav .nav-search',
                        '#site-nav .nav-theme-btn', '#site-nav .nav-mine',
                        ...[...document.querySelectorAll('.camp-sections > a')].map(a =>
                          (innerWidth <= 640 ? '.camp-mobile' : '.camp-sections') + ' [data-section=' + a.dataset.section + ']')];
                    const geometry = boxes.map(s => {
                        const r = document.querySelector(s).getBoundingClientRect();
                        return [r.x, r.y, r.width, r.height].map(Math.round);
                    });
                    const title = [...document.querySelectorAll('h1')].find(h => h.getClientRects().length);
                    return [geometry, getComputedStyle(title).fontSize];
                }""")
                if shell_metrics is None:
                    shell_metrics = metrics
                assert metrics[0] == shell_metrics[0], (width, theme, section, metrics, shell_metrics)
                if section == 'home':
                    assert int(float(metrics[1].rstrip('px'))) >= 32
                elif section == 'learn':
                    section_title = metrics[1]
                else:
                    assert metrics[1] == section_title
                if section in ('learn', 'check'):
                    expect(page.locator('#site-nav .nav-search')).to_be_visible()
                    if width == 1440:
                        expect(nav.locator('.nav-top')).to_have_text(['首页','练站教程','工作台','上线清单','资源目录'])
                        expect(nav.locator('.nav-caret')).to_have_count(0)
                if section == 'learn':
                    check_art(page, 'hero-voyage', theme)
                shot(f'{width}-{theme}-journey-{section}')
            page.goto(base + 'guides/choose-keyword/', wait_until='domcontentloaded')
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            assert page.evaluate('document.documentElement.scrollWidth') <= width + 1
    # 从两层目录真正点击主菜单，不能留在静态页仅改变 hash。
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.goto(base + CHECKLIST)
    page.locator('.camp-sections [data-section=discover]').click()
    directory = page.locator('.sitemap-grid')
    directory.locator('details').filter(has=page.get_by_role('link',name='按天练习',exact=True,include_hidden=True)).first.locator('summary').first.click()
    directory.get_by_role('link',name='按天练习',exact=True).click()
    expect(page).to_have_url(base + 'app.html#war')
    page.go_back()
    page.go_back()
    page.locator('.nav-search').click()
    expect(page.locator('#search-input')).to_be_focused()
    page.go_back()
    print('通过：教程与清单共用五个直达入口；可从资源目录进入建站日程、返回并打开搜索', flush=True)
    page.locator('#theme-switcher .nav-theme-btn').click()
    page.get_by_role('menuitemradio', name='海岸青').click()
    page.goto(base + 'index.html#home', wait_until='domcontentloaded')
    check_art(page, 'hero-voyage', 'ocean')
    context.close()
    print('通过：三个主题的旧版首页图、榜单图、Agent 图、场景页头和页脚在桌面和手机加载；主题选择跨页保留', flush=True)


def check_layout(browser, base):
    ctx = browser.new_context(reduced_motion='reduce')
    page = ctx.new_page()
    for width in (320, 641, 768, 1024, 1440):
        page.set_viewport_size({'width': width, 'height': 900})
        for path in ('app.html#home', 'app.html#work', 'overview.html', 'guides/check-launch/'):
            page.goto(base + path)
            header = page.locator('#site-nav')
            expect(header.locator('nav')).to_have_count(1)
            if width > 640:
                nav = header.get_by_role('navigation', name='主导航')
                expect(nav.get_by_role('link', name='首页', exact=True)).to_have_count(1)
                brand, menu, search = (node.bounding_box() for node in
                                       (header.locator('.brand'), nav, header.locator('.nav-search')))
                assert max(r['y'] for r in (brand,menu,search)) < min(r['y']+r['height'] for r in (brand,menu,search)), (width,path)
                assert brand['x']+brand['width'] <= menu['x']+1 and menu['x']+menu['width'] <= search['x']+1, (width,path)
            else:
                expect(header.locator('nav')).to_be_hidden()
                expect(page.locator('.camp-mobile')).to_be_visible()
            if path.endswith('#home'):
                expect(page.locator('.hero-cta .btn-primary')).to_have_count(1)
                expect(page.locator('#home-cta')).to_be_in_viewport()
            if path.endswith('#work'):
                expect(page.locator('.wk-empty .btn')).to_be_in_viewport()
                expect(page.locator('.wk-help .sub-tabs')).to_be_hidden()
                page.locator('.wk-help summary').click()
                expect(page.locator('.wk-help .sub-tabs')).to_be_visible()
            if path.startswith('guides/'):
                expect(page.locator('.lesson-nav a[aria-current]')).to_have_text('04上线验收')
                nav, article = (page.locator(sel).bounding_box() for sel in ('.lesson-nav','article'))
                if width <= 760:
                    assert nav['y'] + nav['height'] <= article['y'] + 1
                else:
                    assert nav['x'] + nav['width'] <= article['x'] + 1
            assert page.evaluate('document.documentElement.scrollWidth') <= width + 1, (width,path)
    ctx.close()
    print('通过：320/641/768/1024/1440px 单层导航、首页主操作、工作台折叠及教程目录布局', flush=True)


def check_work_actions(browser, base):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
    page = context.new_page()
    page.goto(base + 'app.html#work')
    nav = page.get_by_role('navigation', name='手机栏目')
    for key in ('learn', 'check', 'work'):
        nav.locator(f'[data-section="{key}"]').click()
        expect(nav.locator('[data-section][aria-current]')).to_have_attribute('data-section', key)
        expect(nav.locator('a[data-section]')).to_have_text(['首页', '练站教程', '工作台', '上线清单', '资源目录'])
        expect(page.locator('.camp-sections')).to_be_hidden()
        assert nav.evaluate("el => Math.abs(el.getBoundingClientRect().bottom - innerHeight) < 1")
        assert nav.evaluate("el => parseFloat(getComputedStyle(document.body).paddingBottom) >= el.offsetHeight")
    page.go_back()
    expect(nav.locator('[data-section][aria-current]')).to_have_text('上线清单')
    page.evaluate('scrollTo(0, document.documentElement.scrollHeight)')
    assert page.locator('footer').evaluate("(el) => el.getBoundingClientRect().bottom <= document.querySelector('.camp-mobile').getBoundingClientRect().top + 1")
    page.go_forward()
    expect(nav.locator('[data-section][aria-current]')).to_have_text('工作台')
    nav.get_by_role('link', name='资源目录').focus()
    page.keyboard.press('Enter')
    expect(nav.locator('[aria-current]')).to_have_text('资源目录')
    page.locator('.sitemap-grid').get_by_role('link', name='学习路线', exact=True).click()
    expect(page).to_have_url(base + 'app.html#path')
    nav.get_by_role('link', name='工作台').click()
    expect(nav.locator('[data-section][aria-current]')).to_have_text('工作台')
    work = page.locator('.wk')
    expect(work.locator('.wb-pipe, #g-bar, .wk-week')).to_have_count(0)
    work.get_by_role('link', name='登记第一个站点').click()
    expect(page.locator('#site-form')).to_be_visible()
    page.locator('#site-name').fill('我的第一个工具站')
    page.locator('#site-form button[type=submit]').click()
    page.evaluate("location.hash='#work'")
    first_id = work.locator('.wk-card').first.get_attribute('data-site')
    first_href = 'app.html?site=' + first_id + '#war-keywords'
    expect(work.locator('.wk-next a')).to_have_attribute('href', first_href)
    work.locator('.wk-progress summary').click()
    expect(work.locator('.wk-steps a')).to_have_count(7)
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
    expect(work.locator('.wk-card').first.locator('.wk-next a')).to_have_attribute('href', first_href)
    expect(work.locator('[data-site=draft] .wk-next a')).to_have_attribute('href', 'app.html?site=draft#war-keywords')
    expect(work.locator('[data-site=live] .wk-next a')).to_have_attribute('href', 'toolbox/launch-checklist/index.html?site=live')
    expect(work.locator('[data-site=paused] .wk-next')).to_have_count(0)
    expect(work.locator('.wk-week a')).to_have_attribute('href', 'app.html#work-review')
    work.locator('[data-site=draft] .wk-next a').click()
    editor = page.locator('.project-editor')
    editor.get_by_label('候选词', exact=True).fill('coffee timer')
    editor.get_by_role('button', name='加入候选').click()
    editor.get_by_role('button', name='设为主词').click()
    editor.get_by_text('继续建页 →').click()
    editor.get_by_label('一句英文介绍').fill('Time a pour over.')
    editor.get_by_label('页面模板').select_option('glossary')
    page.reload()
    expect(editor.get_by_label('一句英文介绍')).to_have_value('Time a pour over.')
    editor.locator('#project-preview summary').click()
    expect(editor.frame_locator('iframe').locator('h1')).to_contain_text('coffee timer')
    with page.expect_download() as dl:
        editor.get_by_role('button', name='下载模板 ZIP').click()
    import zipfile
    with zipfile.ZipFile(dl.value.path()) as archive:
        assert b'Time a pour over.' in archive.read('index.html')
        assert b'noindex' in archive.read('index.html') and b'rel="canonical"' not in archive.read('index.html')
    editor.get_by_text('部署后记录网址 →').click()
    address = editor.get_by_label('公开页面完整网址')
    before = page.evaluate('QuestSave.loadSave().sites.items')
    for invalid in ('https://draft.example/tool/', 'https://shop.example.com/', 'http://localhost:3000/', 'https://u:p@my-site.org/'):
        address.fill(invalid)
        editor.get_by_role('button', name='确认已访问并保存').click()
        expect(editor.locator('#project-step [role=status]')).to_contain_text('公开网址')
        expect(address).to_be_focused()
        assert page.evaluate('QuestSave.loadSave().sites.items') == before
    address.fill('https://my-site.org/Tools/index.html')
    editor.get_by_role('button', name='确认已访问并保存').click()
    editor.get_by_text('打开本站上线清单 →').click()
    expect(page.locator('#check-scope')).to_contain_text('草稿站')
    data = page.evaluate('QuestSave.loadSave()')
    assert data['kit']['keyword'] == 'calculator' and not data['keywords']['items']
    assert data['sites']['items'][1]['publicUrl'] == 'https://my-site.org/Tools/index.html'
    assert data['sites']['items'][1]['status'] == '已上线'
    assert 'pageDraft' not in data['sites']['items'][0]
    page.goto(base + 'app.html?site=missing#war-kit')
    expect(page.get_by_role('heading', name='找不到这个项目')).to_be_visible()
    expect(page.locator('.project-editor, #kit-keyword')).to_have_count(0)
    print('通过：项目选词、刷新草稿、模板预览、ZIP 内容及手动上线；未修改旧草稿和其他站', flush=True)
    # 在同一域名的两个项目中走完运营三步，未归档的旧操作不应串入项目。
    page.goto(base + 'app.html#work')
    page.evaluate("""() => {
      QuestApp.update(s => {
        const checks = Object.fromEntries(QuestLaunchChecks.map(c => [c.id,true]));
        for(const id of ['draft','live']) {
          const site=s.sites.items.find(x=>x.id===id);
          Object.assign(site,{domain:'draft.example',status:'已上线', launchChecks:checks});
        }
        s.sites.items.find(x=>x.id==='draft').logs=[{month:'2026-10',usd:8,note:'不覆盖'}];
        s.shares=[{at:new Date().toISOString(),url:'https://draft.example/'}];
        return s;
      });
    }""")
    page.reload()
    card = work.locator('[data-site=draft]')
    card.locator('.wk-next a').click()
    editor.get_by_label('发布渠道').fill('社区')
    editor.get_by_label('已发布的帖子网址').fill('https://forum.example/topic/1')
    editor.get_by_role('button', name='保存分发记录').click()
    editor.get_by_role('link', name='项目数据').click()
    editor.get_by_label('月份').fill('2026-10')
    editor.get_by_label('点击', exact=True).fill('3')
    editor.get_by_label('曝光', exact=True).fill('50')
    editor.get_by_role('button', name='保存本站数据').click()
    editor.get_by_role('link', name='项目周复盘').click()
    editor.get_by_label('本周观察').fill('有三个点击')
    editor.get_by_label('下周要验证的一件事').fill('比较两条标题')
    editor.get_by_role('button', name='保存本站复盘').click()
    page.reload()
    expect(editor.get_by_label('本周观察')).to_have_value('有三个点击')
    editor.get_by_role('link', name='返回项目工作台').click()
    expect(card.locator('.wk-next.ok')).to_be_visible()
    expect(work.locator('[data-site=live] .wk-next a')).to_have_attribute('href','app.html?site=live#war-share')
    rows = page.evaluate("QuestApp.get().sites.items.find(s=>s.id==='draft').logs")
    assert rows == [dict(month='2026-10', clicks=3, imp=50, usd=8, note='不覆盖')]
    print('通过：同域两站分发与周复盘不串用，月度数据更新保留收入和备注',flush=True)
    for retired in ('cases/discount-calculator/', 'data/daily-packs/2026-11-07/stacked-discount-calculator/index.html'):
        assert page.request.get(base + retired).status == 404, retired
    context.close()
    print('通过：手机登记站点、多站草稿隔离、上线与暂停状态、展开七步；旧案例和工具地址返回 404', flush=True)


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
        (Path(tmp) / 'gefei-quest').symlink_to(WEB_ROOT, target_is_directory=True)
        with ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticHandler, directory=tmp)) as server:
            server.offline = threading.Event()
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with sync_playwright() as playwright:
                    browser = playwright.chromium.launch(channel=os.environ.get('GEFEI_BROWSER_CHANNEL'))
                    try:
                        check(browser, f'http://127.0.0.1:{server.server_port}/gefei-quest/', server.offline, server)
                    finally:
                        browser.close()
            finally:
                server.shutdown()
                thread.join()
