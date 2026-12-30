"""在独立浏览器中只读验收 GitHub Pages 和线上生成的 ZIP。"""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

from site_meta import BASE

ROOT = Path(__file__).resolve().parents[1]


def check(browser):
    with browser.new_context(service_workers='block', viewport={'width': 390, 'height': 844}) as ctx:
        errors = []
        page = ctx.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('response', lambda res: errors.append(f'{res.status} {res.url}')
                if res.url.startswith(BASE) and res.status >= 400 else None)
        loaded = {}
        def remember(response):
            if response.url.startswith(BASE):
                name = response.url[len(BASE):].split('?')[0]
                if name.endswith(('.js', '.css', '.html')):
                    loaded[name] = response

        page.on('response', remember)
        page.goto(BASE + 'app.html#war-kit', wait_until='domcontentloaded', timeout=90000)
        expect(page.locator('#kit-dl')).to_be_visible(timeout=15000)
        expect(page.locator('[name=kit-template]')).to_have_count(13)
        expect(page.locator('#kit-advanced')).not_to_have_attribute('open', '')
        page.click('.kit-original summary')
        page.check('#kit-tpl-tool')
        page.check('#kit-tpl-words')
        page.click('#kit-advanced summary')
        expect(page.locator('#kit-advanced [data-ai-kit]')).to_have_count(1)
        expect(page.locator('[data-dl="index.html"]')).to_be_visible()
        page.fill('#kit-domain', 'https://my-site.org/Tools/')
        expect(page.locator('#kit-publish')).to_be_visible()
        page.click('#kit-advanced summary')
        page.click('[data-mode=toolbox]')
        page.click('[data-layout=multi]')
        page.click('[data-all]')
        expect(page.locator('#kit-dl')).to_have_text('下载上线 ZIP')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as static:
            page.click('#kit-dl')
        with TemporaryDirectory() as tmp, ZipFile(static.value.path()) as z:
            pages = [name for name in z.namelist() if name.endswith('.html')]
            urls = [n.text for n in ElementTree.fromstring(z.read('sitemap.xml')).findall('.//{*}loc')]
            assert z.testzip() is None and len(pages) == len(set(urls)) == 10
            assert urls == ['https://my-site.org/Tools/' + name[:-10] for name in pages]
            assert b'Sitemap: https://my-site.org/Tools/sitemap.xml' in z.read('robots.txt')
            tool = Path(tmp) / 'index.html'
            tool.write_bytes(z.read('json-formatter/index.html'))
            offline = ctx.new_page()
            offline.route('https://**', lambda route: route.abort())
            offline.goto(tool.as_uri())
            offline.fill('#json', '{"price":42}')
            offline.click('#format')
            expect(offline.locator('#answer')).to_have_text('Valid JSON')
            offline.close()
        print('通过 13 个模板入口、手机布局、多页面导出、站点地图和离线 JSON 格式化', flush=True)
        page.click('.builder-admin summary')
        expect(page.locator('[data-admin=enabled]')).not_to_be_checked()
        page.check('[data-admin=enabled]')
        expect(page.locator('#kit-dl')).to_have_text('下载私有服务端 ZIP')
        with page.expect_download() as server:
            page.click('#kit-dl')
        with ZipFile(server.value.path()) as z:
            assert z.testzip() is None
            assert {'server.mjs', 'admin.mjs', 'public/index.html', '.env.example'} <= set(z.namelist())
            assert '.env' not in z.namelist() and b'ADMIN_PASSWORD=' in z.read('.env.example')
        # 对比浏览器实际加载的脚本和样式，避免只检查 HTML 或缓存版本号。
        names = {'app.html', 'index.html', 'sw.js', 'sitemap.xml', 'js/rank-data.js',
                 'js/collection-data.js', 'js/guides-data.js'}
        names.update(loaded)
        names.update('js/' + path.name for path in (ROOT / 'js').glob('site-*.js'))
        different = []
        for name in sorted(names):
            path = (ROOT / name).resolve()
            assert path.is_relative_to(ROOT) and path.is_file(), name
            response = loaded.get(name) or ctx.request.get(BASE + name, timeout=30000)
            if response.status != 200 or response.body() != path.read_bytes():
                different.append(name)
            if name not in loaded:
                response.dispose()
        assert not different, '线上与本地版本不同 ' + ', '.join(different)
        print(f'通过 {len(names)} 个线上文件与本地逐字节比对')
        page.goto(BASE + 'index.html#start', wait_until='domcontentloaded', timeout=90000)
        for card in ('gap', 'intent', 'xy-offer'):
            expect(page.locator(f'#panel-start details.{card}-card')).to_have_count(1)
        assert not errors, errors
        print('通过后台包导出、配置隔离和选题工具检查', flush=True)


if __name__ == '__main__':
    with sync_playwright() as engine:
        browser = engine.chromium.launch(channel=os.environ.get('GEFEI_BROWSER_CHANNEL'))
        try:
            check(browser)
        finally:
            browser.close()
