"""从真实生成器导出免费的图片站，在本机或线上验证下载结果。"""
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright
from site_meta import BASE, IMAGE_PAGES, IMAGE_TOOLS, IMAGE_GUIDES

ROOT = Path(__file__).resolve().parents[1]
LIVE = BASE + 'image-tools/'
PAGES = [path.removeprefix('image-tools/') for path in IMAGE_PAGES]
FILES = set(PAGES + ['sitemap.xml', 'sitemap.txt', 'robots.txt'])


def public_settings():
    data = json.loads((ROOT/'content/pixel-ferry.json').read_text())
    if set(data) != {'ga4MeasurementId', 'searchConsoleVerification'}:
        raise ValueError('配置中只允许填写两个公开标识。')
    ga = data['ga4MeasurementId'].strip().upper()
    verification = data['searchConsoleVerification'].strip()
    if ga and (not re.fullmatch(r'G-[A-Z0-9]{6,20}', ga) or re.fullmatch(r'G-(?:X+|0+|ABC1234567)', ga)):
        raise ValueError('请提供真实的网站数据流衡量 ID，未开通时留空。')
    if verification and not re.fullmatch(r'[A-Za-z0-9_-]{10,150}', verification):
        raise ValueError('仅填写 HTML 验证标签的 content 值。')
    return ga, verification


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *_):
        pass


def export(browser, base, out):
    # 预览使用沙盒 iframe。站点自身在自动化环境跳过 SW 注册。
    with browser.new_context(viewport={'width': 390, 'height': 844}) as ctx:
        p = ctx.new_page()
        errors = []
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.goto(base + 'app.html#war-kit')
        p.fill('#kit-keyword', 'Keep this original draft')
        p.click('#kit-images')
        expect(p.locator('#project-zip')).to_have_text('下载离线草稿 ZIP')
        assert p.evaluate('QuestSave.loadSave().kit.keyword') == 'Keep this original draft'
        p.click('.builder-design summary')
        p.fill('[data-brand-name]', 'My Studio')
        assert p.evaluate("""() => QuestSiteBuilder.settings(QuestSave.loadSave().sites.items[0].pageDraft)
            .items.every(i => i.seo.title.endsWith(' · My Studio'))""")
        p.fill('[data-brand-name]', 'Pixel Ferry')
        p.click('.builder-design summary')
        address = p.locator('#project-step [name=domain]')
        address.fill('https://github.com/owner/MySite.git')
        expect(p.locator('#project-zip')).to_have_text('下载离线草稿 ZIP')
        p.click('[data-pages-url]')
        expect(address).to_have_value('https://owner.github.io/MySite/')
        address.fill(LIVE)
        ga, verification = public_settings()
        p.click('.builder-analytics summary')
        expect(p.locator('[data-google-map]')).to_have_attribute('href', LIVE+'sitemap.xml')
        expect(p.locator('[data-google-setup] code')).to_have_text(LIVE)
        if ga:
            p.check('[data-track=ga4]')
            p.fill('[data-track=measurement]',ga)
        if verification:
            p.check('[data-track=gsc]')
            p.fill('[data-track=verification]',verification)
        p.click('.builder-analytics summary')
        expect(p.locator('#project-zip')).to_have_text('下载上线 ZIP')
        expect(p.locator('[data-release-check] a').first).to_have_attribute('href', LIVE)
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        p.goto(base + 'app.html#war-kit')
        expect(p.locator('#kit-images')).to_have_text('继续编辑图片站')
        p.click('#kit-images')
        expect(address).to_have_value(LIVE)
        assert p.evaluate('QuestSave.loadSave().sites.items.length') == 1
        with p.expect_download() as download:
            p.click('#project-zip')
        out.mkdir(parents=True, exist_ok=False)
        download.value.save_as(out / 'pixel-ferry.zip')
        with ZipFile(out / 'pixel-ferry.zip') as archive:
            assert set(archive.namelist()) == FILES and archive.testzip() is None
            archive.extractall(out / 'image-tools')
        p.get_by_text('部署后记录网址 →').click()
        expect(p.get_by_label('公开页面完整网址')).to_have_value(LIVE)
        assert p.evaluate('QuestSave.loadSave().sites.items[0].status') == '筹备'
        assert not errors, errors
        print('通过生成器新建、独立存档、Pages 网址、下载与登记预填', flush=True)


def verify(browser, base, source, shots):
    ga, verification = public_settings()
    urls = [n.text for n in ElementTree.fromstring((source/'sitemap.xml').read_bytes()).findall('.//{*}loc')]
    assert urls == [LIVE + name[:-10] for name in PAGES]
    assert urls == (source/'sitemap.txt').read_text().splitlines()
    assert len(urls) == len(set(urls))
    assert 'Sitemap: ' + LIVE + 'sitemap.xml' in (source/'robots.txt').read_text()
    with browser.new_context(service_workers='block') as ctx:
        errors = []
        p = ctx.new_page()
        # Live checks must never be counted in GA4, even on an accidentally ungated build.
        p.route('https://**/*',lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.on('request', lambda req: errors.append(req.method+' '+req.url)
             if req.method != 'GET' or (req.url.startswith('http') and not req.url.startswith(base)) else None)
        for name in sorted(FILES):
            r = ctx.request.get(base + name)
            assert r.status == 200 and r.url == base+name and r.body() == (source/name).read_bytes(), name
            if name in ('sitemap.xml','sitemap.txt'):
                mime = r.headers.get('content-type','').split(';')[0]
                assert mime in (('application/xml','text/xml') if name.endswith('xml') else ('text/plain',)), mime
        for width in (390, 1440):
            p.set_viewport_size({'width':width, 'height':920})
            titles = set()
            for i,name in enumerate(PAGES):
                response = p.goto(base + name[:-10])
                assert response.status == 200 and response.url == base+name[:-10] and response.body() == (source/name).read_bytes(), name
                assert 'noindex' not in response.headers.get('x-robots-tag','').lower()
                expect(p.locator('link[rel=canonical]')).to_have_attribute('href', urls[i])
                expect(p.locator('meta[property="og:url"]')).to_have_attribute('content', urls[i])
                token = p.locator('meta[name="google-site-verification"]')
                if verification and not i:
                    expect(token).to_have_attribute('content',verification)
                else:
                    expect(token).to_have_count(0)
                expect(p.locator('#analytics-choice')).to_have_count(int(bool(ga)))
                if ga:
                    assert ga in response.text()
                    if base == LIVE and not i and width == 390:
                        p.click('[data-decline]')
                assert p.evaluate('!window.dataLayer')
                graph = json.loads(p.locator('script[type="application/ld+json"]').text_content())['@graph']
                nodes = {n['@type']:n for n in graph}
                if not i:
                    entries = nodes['CollectionPage']['mainEntity']['itemListElement']
                    assert [row['url'] for row in entries] == urls[1:1+len(IMAGE_TOOLS)]
                    assert p.locator('.guide-links a').evaluate_all('(links)=>links.map(a=>a.href)') == [base+n+'/' for n in IMAGE_GUIDES]
                elif i>len(IMAGE_TOOLS):
                    assert nodes['Article']['url']==urls[i]
                    assert nodes['Article']['headline']==p.locator('h1').inner_text()
                    assert nodes['BreadcrumbList']['itemListElement'][0]['item']==urls[0]
                    expect(p.locator('.lesson li')).to_have_count(4)
                    assert p.locator('.guide-open').first.evaluate('a=>a.href')==base+IMAGE_TOOLS[i-len(IMAGE_TOOLS)-1]+'/'
                else:
                    assert nodes['WebApplication']['url'] == urls[i]
                    assert nodes['WebApplication']['offers']['price'] == 0
                    assert nodes['BreadcrumbList']['itemListElement'][0]['item'] == urls[0]
                    assert [q['name'] for q in nodes['FAQPage']['mainEntity']] == p.locator('.faq summary').all_text_contents()
                expect(p.locator('meta[name=robots], a.offer, script[src]')).to_have_count(0)
                expect(p.locator('h1')).to_have_count(1)
                assert p.locator('meta[name=description]').get_attribute('content')
                assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
                titles.add(p.title())
                if shots:
                    p.screenshot(path=shots / f'{width}-{i}.png', full_page=True)
                if not i:
                    expect(p.locator('.tile')).to_have_count(len(IMAGE_TOOLS))
                    p.locator('.tile').first.click()
                    expect(p).to_have_url(base + 'image-compressor/')
                    continue
                if i>len(IMAGE_TOOLS):
                    continue
                assert p.locator('.guide-links a').first.evaluate('a=>a.href')==base+IMAGE_GUIDES[i-1]+'/'
                related = p.locator('.related a').evaluate_all('(a) => a.map(e => e.href)')
                assert 2<=len(related)<=3 and len(set(related))==len(related)
                assert set(related) <= {base+n+'/' for n in IMAGE_TOOLS if n+'/'!=name[:-10]}
                p.set_input_files('#file', ROOT / 'assets/apple-touch-icon.png')
                if i == 1:
                    p.fill('#limit', '96')
                elif i == 2:
                    p.select_option('#format', 'image/webp')
                elif i == 3:
                    p.select_option('#preset','1200x630')
                    p.fill('#width','160')
                    p.fill('#height','90')
                else:
                    expect(p.locator('#stage')).to_be_visible()
                    if i == 4:
                        p.select_option('#ratio','0.8')
                        p.fill('#zoom','100')
                        p.locator('#stage').scroll_into_view_if_needed()
                        area=p.locator('#stage').bounding_box()
                        p.mouse.move(area['x']+area['width']/2, area['y']+area['height']/2)
                        p.mouse.down()
                        p.mouse.move(area['x']+area['width']*.7, area['y']+area['height']/2,steps=3)
                        p.mouse.up()
                        assert int(p.input_value('#horizontal'))>50
                    else:
                        p.select_option('#flip','vertical')
                p.click('#process')
                expect(p.locator('#download')).to_be_visible()
                with p.expect_download() as dl:
                    p.click('#download')
                data = dl.value.path().read_bytes()
                print(width, name, len(data), p.locator('#stats').inner_text(), flush=True)
                if i == 1:
                    assert data.startswith(bytes.fromhex('ffd8')) and len(data) < (ROOT/'assets/apple-touch-icon.png').stat().st_size
                    expect(p.locator('#stats')).to_contain_text('96 × 96')
                    p.fill('#target','2')
                    p.click('#process')
                    with p.expect_download() as limited:
                        p.click('#download')
                    actual = limited.value.path().stat().st_size
                    assert 0 < actual <= 2000
                    print(width, '目标 2 KB', actual, 'bytes', flush=True)
                elif i == 2:
                    assert data[8:12] == b'WEBP'
                elif i == 3:
                    assert data.startswith(b'\x89PNG') and int.from_bytes(data[16:20],'big')==160 and int.from_bytes(data[20:24],'big')==90
                    p.fill('#height','')
                    expect(p.locator('#download')).to_be_hidden()
                    p.click('#process')
                    expect(p.locator('#stats')).to_contain_text('160 × 160')
                    p.fill('#width','8192')
                    p.click('#process')
                    expect(p.locator('#error')).to_contain_text('16 megapixels')
                    expect(p.locator('#download')).to_be_hidden()
                else:
                    assert data.startswith(b'\x89PNG')
                    dims=(int.from_bytes(data[16:20],'big'),int.from_bytes(data[20:24],'big'))
                    assert dims==((144,180) if i==4 else (180,180))
                p.locator('.related a').first.click()
                expect(p).to_have_url(related[0])
            assert len(titles) == len(PAGES)
        assert not errors, errors
        print('通过图片站全部文件、页面目录、SEO、双向导航、手机与桌面图像处理及下载', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, help='导出到新目录')
    parser.add_argument('--live', action='store_true', help='只读验证已发布的图片站')
    parser.add_argument('--shots', type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp, sync_playwright() as engine:
        browser = engine.chromium.launch(channel=os.environ.get('GEFEI_BROWSER_CHANNEL'))
        if args.live:
            verify(browser, LIVE, ROOT/'image-tools', args.shots)
        else:
            source = Path(os.environ.get('GEFEI_WEB_ROOT',ROOT)).resolve()
            (Path(tmp)/'gefei-quest').symlink_to(source, target_is_directory=True)
            with ThreadingHTTPServer(('127.0.0.1',0), partial(Handler,directory=tmp)) as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                origin=f'http://127.0.0.1:{server.server_port}/'
                out = args.out or Path(tmp)/'generated'
                export(browser,origin+'gefei-quest/',out)
                (Path(tmp)/'images').symlink_to((out/'image-tools').resolve(), target_is_directory=True)
                verify(browser,origin+'images/',out/'image-tools',args.shots)
                if not args.out:
                    for file in FILES:
                        expected = (source/'image-tools'/file).read_bytes()
                        actual = (out/'image-tools'/file).read_bytes()
                        assert actual == expected, file
                server.shutdown()
        browser.close()
