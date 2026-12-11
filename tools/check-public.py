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
        if getattr(self.server, 'drop_art', False) and self.path.endswith('/assets/art/rank-banner.webp'):
            self.server.dropped = True
            self.send_error(503)
            return
        if not self.server.offline.is_set():
            try:
                super().do_GET()
            except (BrokenPipeError, ConnectionResetError):
                pass  # 切换主题或路由时，浏览器可能取消旧图片请求。

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def check(browser, base, offline, server):
    context = browser.new_context(viewport={'width': 390, 'height': 844}, java_script_enabled=False)
    page = context.new_page()
    for path in ('overview.html', 'guides/', 'guides/choose-keyword/', 'guides/first-preview/', 'guides/publish-static/',
                 'guides/check-launch/', CHECKLIST,
                 'services/site-launch-review/'):
        assert page.goto(base + path).status == 200, path
        expect(page.locator('a[href*=discount-calculator]')).to_have_count(0)
        expect(page.locator('h1')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth') <= 390, path
        expect(page.locator('.camp-sections')).to_be_hidden()
        expect(page.locator('.camp-mobile')).to_be_visible()
    context.close()
    print('通过：8 个公开页面在 390px 无 JS 下可读且无横向溢出', flush=True)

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
    expect(public.locator('#count')).to_have_text('已完成 2 / 6 项')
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
    expect(public.locator('#count')).to_have_text('已完成 0 / 6 项')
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
    expect(public.locator('#count')).to_have_text('已完成 2 / 6 项')
    public.locator('#check-back').click()
    expect(public.locator('.wk-card').first).to_have_attribute('data-site', 'a')
    expect(public.locator('.wk-card').first.locator('.wk-current')).to_have_text('当前项目')
    expect(public.locator('.camp-mobile [data-section=check]')).to_have_attribute('href', 'toolbox/launch-checklist/index.html?site=a')
    public.goto(base + 'app.html?site=a#home')
    expect(public.locator('#home-cta')).to_have_attribute('href', 'toolbox/launch-checklist/index.html?site=a')
    public.goto(base + 'app.html#work')
    public.locator('[data-site=b] .wk-next a').click()
    expect(public.locator('#count')).to_have_text('已完成 0 / 6 项')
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
    expect(public.locator('#archive-note')).to_contain_text('已归档到「甲站」')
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
        expect(page.locator('.gap-card-slot details.gap-card')).to_have_count(1)
    expect(page.locator('#home-cta')).to_have_text('做第一个站')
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

    release = page.locator('#project-release')
    expect(page.locator('#project-zip')).to_be_enabled()
    for invalid in ('', 'https://yourbrand.example/', 'https://u:p@my-site.org/'):
        page.locator('#project-step [name=domain]').fill(invalid)
        expect(release).to_be_disabled()
    for address in ('https://my-site.org/', 'https://my-site.org/Planner/'):
        page.locator('#project-step [name=domain]').fill(address.rstrip('/'))
        with page.expect_download() as pending:
            release.click()
        with ZipFile(pending.value.path()) as archive:
            html = archive.read('index.html').decode()
            assert f'rel="canonical" href="{address}"' in html
            assert 'Sitemap: '+address+'sitemap.xml' in archive.read('robots.txt').decode()
            assert ElementTree.fromstring(archive.read('sitemap.xml')).find('.//{*}loc').text == address
    assert not errors,errors
    context.close()
    print('通过 A4：正式包与练习草稿分开，解压验证根域及子目录的三个文件',flush=True)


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

            canvas = page.locator('.page-bg').evaluate('el => getComputedStyle(el).backgroundImage')
            assert f'/assets/bg/{theme}.webp' in canvas
            for route, art in (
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
                assert metrics == shell_metrics, (width, theme, section, metrics, shell_metrics)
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
    editor.locator('summary').click()
    expect(editor.frame_locator('iframe').locator('h1')).to_contain_text('coffee timer')
    with page.expect_download() as dl:
        editor.get_by_role('button', name='下载练习草稿 ZIP').click()
    import zipfile
    with zipfile.ZipFile(dl.value.path()) as archive:
        assert b'Time a pour over.' in archive.read('index.html')
    editor.get_by_text('部署后记录网址 →').click()
    editor.get_by_label('公开页面完整网址').fill('https://draft.example/tool/')
    editor.get_by_role('button', name='确认已访问并保存').click()
    editor.get_by_text('打开本站上线清单 →').click()
    expect(page.locator('#check-scope')).to_contain_text('草稿站')
    data = page.evaluate('QuestSave.loadSave()')
    assert data['kit']['keyword'] == 'calculator' and not data['keywords']['items']
    assert data['sites']['items'][1]['publicUrl'] == 'https://draft.example/tool/'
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
                        check(browser, f'http://127.0.0.1:{server.server_port}/gefei-quest/', server.offline, server)
                    finally:
                        browser.close()
            finally:
                server.shutdown()
                thread.join()
