"""从真实生成器导出免费的图片站，在本机或线上验证下载结果。"""
import argparse
import base64
import json
from functools import partial
from html.parser import HTMLParser
from urllib.parse import urljoin
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright
from site_meta import BASE, IMAGE_PAGES, IMAGE_TOOLS, IMAGE_GUIDES, SITEMAP

ROOT = Path(__file__).resolve().parents[1]
LIVE = BASE + 'image-tools/'
PAGES = [path.removeprefix('image-tools/') for path in IMAGE_PAGES]
GUIDE_TARGETS = dict(zip(IMAGE_GUIDES, IMAGE_TOOLS[:5] + ('image-resizer','jpg-to-pdf'), strict=True))
RELATED_GUIDES = {
    'image-resizer': {'crop-square-profile-picture'},
    'image-converter': {'rotate-or-mirror-a-photo', 'combine-jpg-images-into-one-pdf'},
    'image-compressor': {'resize-image-to-20kb-or-50kb'},
}
FILES = set(PAGES + ['sitemap.xml', 'sitemap.txt', 'robots.txt', 'guides.xml'])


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
        expect(p.locator('.kit-starter a')).to_have_attribute('href','image-tools/')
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
        address.fill('https://owner.github.io/')
        expect(p.locator('[data-subdirectory-map]')).to_be_hidden()
        address.fill(LIVE)
        ga, verification = public_settings()
        p.click('.builder-analytics summary')
        expect(p.locator('[data-google-map]')).to_have_attribute('href', LIVE+'sitemap.xml')
        expect(p.locator('[data-google-setup] code')).to_have_text(LIVE)
        help_box = p.locator('[data-subdirectory-map]')
        help_box.locator('summary').click()
        expect(help_box.locator('a')).to_have_attribute('href',urljoin(LIVE,'/robots.txt'))
        expect(help_box.locator('samp')).to_have_text('Sitemap: '+LIVE+'sitemap.xml')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        address.fill('https://owner.github.io/')
        expect(help_box).to_be_hidden()
        expect(help_box.locator('samp')).to_be_empty()
        address.fill(LIVE)
        expect(help_box).to_be_visible()
        if ga:
            p.check('[data-track=ga4]')
            p.fill('[data-track=measurement]',ga)
        if verification:
            p.check('[data-track=gsc]')
            p.fill('[data-track=verification]',verification)
        p.click('.builder-analytics summary')
        expect(p.locator('#project-zip')).to_have_text('下载上线 ZIP')
        expect(p.locator('[data-release-check] a').first).to_have_attribute('href', LIVE)
        expect(p.locator('[data-release-check] .release-summary')).to_contain_text(f'{len(PAGES)} 页')
        expect(p.locator('[data-release-check] a[href$="sitemap.txt"]')).to_have_attribute('href',LIVE+'sitemap.txt')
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


class StaticPage(HTMLParser):
    """Inspect links and metadata sent over HTTP, before any client scripts run."""
    def __init__(self, html, url):
        super().__init__()
        self.url = url
        self.canonical = []
        self.links = set()
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        rel = (a.get('rel') or '').lower().split()
        if tag == 'link' and 'canonical' in rel:
            self.canonical.append(a.get('href'))
        if tag == 'meta' and (a.get('name') or '').lower() in ('robots','googlebot'):
            assert not re.search(r'\b(noindex|nofollow|none)\b', a.get('content',''), re.I), self.url
        if tag == 'a' and a.get('href') and 'nofollow' not in rel:
            self.links.add(urljoin(self.url,a['href']).split('#')[0])


def read_map(xml):
    root = ElementTree.fromstring(xml)
    assert root.tag == f'{{{SITEMAP}}}urlset' and len(root), 'XML 根节点或命名空间错误，或地图为空'
    urls = []
    for entry in root:
        assert entry.tag == f'{{{SITEMAP}}}url' and len(entry.findall('{*}loc')) == 1
        urls.append(entry.find('{*}loc').text)
    assert len(set(urls)) == len(urls), '地图中有重复网址'
    return urls


def guide_urls(data):
    rss=ElementTree.fromstring(data)
    assert rss.tag=='rss' and rss.get('version')=='2.0'
    channel=rss.find('channel')
    assert channel.findtext('link')==LIVE and channel.findtext('title') and channel.findtext('description')
    items=channel.findall('item')
    assert items and all(i.findtext('title') and i.findtext('description') and i.findtext('guid')==i.findtext('link') for i in items)
    links=[i.findtext('link') for i in items]
    assert len(set(links))==len(links)
    return links


def root_sitemaps(data):
    # Sitemap fields aren't scoped to a User-agent group. Preserve path case.
    text = data.decode('utf-8-sig')
    result = set()
    for line in text.splitlines():
        key, sep, value = line.split('#',1)[0].partition(':')
        if sep and key.strip().lower()=='sitemap' and value.strip():
            result.add(value.strip())
    return result


def audit_maps(browser, require_root=False):
    # Independent of local release files so an unpublished draft cannot mask a live outage.
    with browser.new_context(service_workers='block') as ctx:
        def fetch(url, *allowed):
            response = ctx.request.get(url, max_redirects=0)
            mime = response.headers.get('content-type','').split(';')[0].strip().lower()
            assert response.status == 200 and response.url == url and mime in allowed, (url, response.status, mime, response.headers.get('location'))
            if mime == 'text/html':
                assert not re.search(r'\b(noindex|nofollow|none)\b', response.headers.get('x-robots-tag',''), re.I), url
            return response.body()
        root = ctx.request.get(urljoin(LIVE,'/robots.txt'), max_redirects=0)
        print('主机根 robots.txt', root.status, flush=True)
        assert root.status in (200,404,410), '请检查主机根目录 robots.txt 的访问状态'
        announced = False
        if root.status == 200:
            assert root.headers.get('content-type','').split(';')[0].strip().lower()=='text/plain', '根目录 robots.txt 应为纯文本'
            robots = root.body()
            announced = LIVE+'sitemap.xml' in root_sitemaps(robots)
            if re.search(r'(?im)^\s*disallow\s*:\s*[^#\s]', robots.decode('utf-8-sig')):
                print('发现非空 Disallow，请按 Googlebot 分组与路径核对实际权限。',flush=True)
        print('根目录已声明图片站 XML 地图' if announced else '根目录未声明图片站 XML 地图，需另查 Search Console 的提交与处理结果。',flush=True)
        urls = read_map(fetch(LIVE+'sitemap.xml','text/xml','application/xml'))
        text = fetch(LIVE+'sitemap.txt','text/plain').decode('utf-8').splitlines()
        assert urls == text, 'XML 与文本地图不一致'
        assert LIVE in urls and all(re.fullmatch(re.escape(LIVE)+r'(?:[a-z0-9-]+/)?',url) for url in urls), '非本站规范网址'
        guides=guide_urls(fetch(LIVE+'guides.xml','application/xml','text/xml','application/rss+xml'))
        assert set(guides) <= set(urls)
        print('RSS 教程数',len(guides),flush=True)
        parent = read_map(fetch(BASE+'sitemap.xml','text/xml','application/xml'))
        assert {u for u in parent if u.startswith(LIVE)} == set(urls), '主站和图片站地图覆盖不一致'
        print('两份图片站地图和主站地图一致，规范网址数', len(urls),flush=True)
        incoming = {url:set() for url in urls if url != LIVE}
        for url in urls:
            page = StaticPage(fetch(url,'text/html').decode('utf-8'),url)
            assert page.canonical == [url], (url,page.canonical)
            required = set(urls)-{LIVE} if url == LIVE else {LIVE}
            assert required <= page.links, (url,'缺少静态链接',required-page.links)
            for dest in page.links & incoming.keys():
                if url != dest:
                    incoming[dest].add(url)
        sparse = [url for url,sources in incoming.items() if len(sources)<2]
        assert not sparse, ('除首页外缺少其他页面的静态链接',sparse)
        if require_root:
            assert announced, '主机根目录 robots.txt 未列出 '+LIVE+'sitemap.xml'
        print('规范网址均直接返回 200，原始 HTML 含首页往返链接和自指 canonical。Google 收录状态需单独核实。',flush=True)


def verify_entry_links(browser, source, base):
    targets = ('', 'image-cropper/', 'resize-image-to-20kb-or-50kb/', 'jpg-to-pdf/')
    html = (source/'toolbox/index.html').read_text()
    links = StaticPage(html,base+'toolbox/').links
    assert {base+'image-tools/'+slug for slug in targets} <= links
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        page = ctx.new_page()
        page.goto((source/'toolbox/index.html').as_uri())
        urls = page.locator('.hub-intro a[data-directory]').evaluate_all('(links)=>links.map(a=>a.href)')
        assert urls == [(source/'image-tools'/slug/'index.html').as_uri() for slug in targets]
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('.hub-intro a[data-directory]').last.click()
        expect(page.locator('#file')).to_be_attached()
        assert page.evaluate('!window.dataLayer')
        print('通过主站规范链接及离线工具入口检查',flush=True)


def verify_presets(browser, source, base):
    examples = {
        '100kb': ('compress', {'format':'image/jpeg','target':'100','limit':'1200','quality':'78'}),
        'under-100kb': ('compress', {'target':'99'}),
        'jpg': ('convert', {'format':'image/jpeg'}),
        'fit-800': ('resize', {'width':'800','height':'','preset':'','framing':'fit'}),
        'square': ('crop', {'ratio':'1','zoom':'80'}),
        'clockwise': ('rotate', {'turn':'90','flip':'none'}),
        'mirror': ('rotate', {'turn':'0','flip':'horizontal'}),
        'a4': ('pdf', {'paper':'a4'}),
        'letter': ('pdf', {'paper':'letter'}),
    }
    for kb in ('20','19','50','49'):
        examples[kb+'kb']=('resize',{'width':'300','height':'400','preset':'','format':'image/jpeg','target':kb})
    with browser.new_context(viewport={'width':390,'height':844}) as ctx:
        p=ctx.new_page()
        seen=set()
        for guide,tool in GUIDE_TARGETS.items():
            p.goto(base+guide+'/')
            keys=p.locator('.guide-actions').first.locator('a').evaluate_all('links=>links.map(a=>a.hash.slice(8))')
            for key in keys:
                assert key not in seen and key in examples, key
                seen.add(key)
                name,fields=examples[key]
                assert tool.startswith('image-'+name) or name in ('rotate','pdf')
                p.goto(base+guide+'/')
                p.locator('.guide-open[href$="#preset-'+key+'"]').first.click()
                expect(p).to_have_url(base+tool+'/#preset-'+key)
                assert p.locator('.guide-open').count()==0
                for field,value in fields.items():
                    expect(p.locator('#'+field)).to_have_value(value)
                if key=='fit-800':
                    expect(p.locator('#framing')).to_be_disabled()
                if name=='resize':
                    p.set_input_files('#file',ROOT/'assets/apple-touch-icon.png')
                    p.click('#process')
                    expect(p.locator('#download')).to_be_visible()
                    expect(p.locator('#stats')).to_contain_text('800 × 800' if key=='fit-800' else '300 × 400')
                    assert p.locator('#download').evaluate('a=>a.getBoundingClientRect().bottom<=innerHeight')
                    with p.expect_download() as dl:
                        p.click('#download')
                    if key!='fit-800':
                        data=dl.value.path().read_bytes()
                        assert data.startswith(bytes.fromhex('ffd8')) and len(data)<=int(fields['target'])*1000
                        if key=='19kb':
                            assert 0<len(data)<20000
                            assert p.evaluate(
                                "async enc=>{const img=new Image();img.src='data:image/jpeg;base64,'+enc;await img.decode();return [img.naturalWidth,img.naturalHeight]}",
                                base64.b64encode(data).decode('ascii'))==[300,400]
                    p.click('.preset-settings summary')
                    p.click('[data-kb="100"]')
                    expect(p.locator('#download')).to_be_hidden()
                    expect(p.locator('.preset-settings summary')).to_contain_text('100 KB')
                    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert seen==set(examples)
        p.goto(base+'image-resizer/#preset-unknown')
        expect(p.locator('#preset')).to_have_value('1080x1080')
        expect(p.locator('#target')).to_have_value('')
        p.goto((source/'resize-image-to-20kb-or-50kb/index.html').as_uri())
        p.locator('.guide-open[href$="#preset-20kb"]').last.click()
        expect(p.locator('#target')).to_have_value('20')
        assert p.url.endswith('/image-resizer/index.html#preset-20kb')
        assert p.evaluate('!window.dataLayer')
        print('通过七篇教程的全部预设、可编辑设置、尺寸和字节限制、未知预设及离线跳转',flush=True)


def verify_events(browser, source, shots):
    # Serve the exported HTML at its canonical URL with every network request intercepted.
    with browser.new_context(service_workers="block",viewport={'width':390,'height':844}) as ctx:
        p = ctx.new_page()
        ga,_ = public_settings()
        disabled = 'window["ga-disable-'+ga+'"]'
        def intercept(route):
            url = route.request.url.split('?')[0]
            if url == 'https://www.googletagmanager.com/gtag/js':
                route.fulfill(content_type='text/javascript',body='/* local stub */')
            elif url in (LIVE+name[:-10] for name in PAGES):
                route.fulfill(content_type='text/html',body=(source/url.removeprefix(LIVE)/'index.html').read_text())
            else:
                route.abort()
        ctx.route('**/*',intercept)
        for width in (320,390,1440):
            p.set_viewport_size({'width':width,'height':844})
            for slug in IMAGE_TOOLS+IMAGE_GUIDES:
                p.goto(LIVE+slug+'/')
                assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), (slug,width)
                assert p.evaluate('!window.dataLayer')
                if width==390:
                    panel=p.locator('#analytics-choice').bounding_box()
                    assert panel['height']<160, panel
                    action=p.locator('#file,.guide-open').first.bounding_box()
                    assert action['y']+action['height']<=844, (slug,action)
                    if slug in ('image-resizer','resize-image-to-20kb-or-50kb'):
                        print(slug,'390px consent',round(panel['height']),'action bottom',round(action['y']+action['height']),flush=True)
                        if shots:
                            p.screenshot(path=shots/('first-'+slug+'.png'))
        p.set_viewport_size({'width':390,'height':844})
        p.goto(LIVE+'resize-image-to-20kb-or-50kb/')
        p.locator('.guide-open[href$="#preset-20kb"]').first.click()
        assert p.locator('#process').evaluate('b=>b.getBoundingClientRect().bottom<=innerHeight')
        if shots:
            p.screenshot(path=shots/'preset-20kb.png')
        p.set_input_files('#file',ROOT/'assets/apple-touch-icon.png')
        p.click('#process')
        expect(p.locator('#download')).to_be_visible()
        assert p.locator('#download').evaluate('a=>a.getBoundingClientRect().bottom<=innerHeight')
        if shots:
            p.screenshot(path=shots/'result-20kb.png')
        p.goto(LIVE+'image-compressor/')
        p.set_input_files('#file', ROOT/'assets/apple-touch-icon.png')
        p.click('#process')
        expect(p.locator('#download')).to_be_visible()
        assert p.evaluate('!window.dataLayer')
        p.click('[data-allow]')
        with p.expect_download():
            p.click('#download')
        events = 'window.dataLayer.filter(e=>e[0]==="event").map(e=>e[1])'
        assert p.evaluate(events)==['tool_download_compress'], 'No conversion for a pre-consent result'
        result=p.locator('#download').get_attribute('href')
        p.click('#analytics-settings')
        p.click('[data-decline]')
        expect(p.locator('#download')).to_have_attribute('href',result)
        expect(p.locator('#preview')).to_have_attribute('src',result)
        assert p.evaluate("document.querySelector('#file').files.length===1")
        with p.expect_download() as image:
            p.click('#download')
        assert image.value.path().read_bytes().startswith(bytes.fromhex('ffd8'))
        assert p.evaluate(events)==['tool_download_compress']
        p.click('#analytics-settings')
        p.click('[data-allow]')
        p.goto(LIVE+'how-to-compress-image-to-100kb/?SENSITIVE')
        p.evaluate("document.querySelectorAll('.lesson a').forEach(a=>a.onclick=e=>e.preventDefault())")
        p.locator('.guide-step').first.click()
        p.locator('.guide-open').first.click()
        assert p.evaluate(events)==['guide_open_crop','guide_open_compress']
        assert 'SENSITIVE' not in p.evaluate('JSON.stringify(window.dataLayer)')

        p.goto(LIVE+'jpg-to-pdf/')
        p.set_input_files('#file',[ROOT/'assets/apple-touch-icon.png',ROOT/'assets/icon-192.png'])
        p.click('button[aria-label="Move up page 2"]')
        p.click('#process')
        expect(p.locator('#download')).to_be_visible()
        original=p.locator('#download').get_attribute('href')
        assert p.evaluate(events)==['tool_use_pdf']
        p.click('#analytics-settings')
        p.click('[data-decline]')
        assert p.evaluate(disabled)
        assert p.evaluate('window.dataLayer.at(-1)[2].analytics_storage')=='denied'
        expect(p.locator('#pages li').first).to_contain_text('icon-192.png')
        expect(p.locator('#download')).to_have_attribute('href',original)
        with p.expect_download() as dl:
            p.click('#download')
        assert dl.value.path().read_bytes().count(b'/Type /Page ')==2
        assert p.evaluate(events)==['tool_use_pdf']
        p.click('#analytics-settings')
        p.click('[data-allow]')
        assert p.evaluate(disabled) is False
        assert p.evaluate('window.dataLayer.filter(e=>e[0]==="config").length')==1
        with p.expect_download():
            p.click('#download')
        assert p.evaluate(events)==['tool_use_pdf','tool_download_pdf']
        other=ctx.new_page()
        other.goto(LIVE+'image-compressor/')
        other.click('#analytics-settings')
        other.click('[data-decline]')
        p.wait_for_function(disabled)
        expect(p.locator('#download')).to_have_attribute('href',original)
        p.click('#process')
        expect(p.locator('#download')).to_be_visible()
        assert p.evaluate(events)==['tool_use_pdf','tool_download_pdf']
        print('通过手机首屏、撤回授权保留 PDF、重新同意及跨标签页停用统计',flush=True)


def verify(browser, base, source, shots):
    ga, verification = public_settings()
    urls = read_map((source/'sitemap.xml').read_bytes())
    assert guide_urls((source/'guides.xml').read_bytes()) == [LIVE+slug+'/' for slug in reversed(IMAGE_GUIDES)]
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
                    slug = name.split('/')[0]
                    targets = p.locator('.guide-step').evaluate_all('(links)=>links.map(a=>a.href)')
                    assert set(targets) <= {base+n+'/' for n in IMAGE_TOOLS}
                    if slug=='how-to-compress-image-to-100kb':
                        assert base+'image-cropper/' in targets
                    if slug=='how-to-convert-webp-to-jpg':
                        assert base+'jpg-to-pdf/' in targets
                    actions=p.locator('.guide-open').evaluate_all('(links)=>links.map(a=>a.href)')
                    assert actions and all(url.startswith(base+GUIDE_TARGETS[slug]+'/#preset-') for url in actions)
                else:
                    assert nodes['WebApplication']['url'] == urls[i]
                    assert nodes['WebApplication']['offers']['price'] == 0
                    assert nodes['BreadcrumbList']['itemListElement'][0]['item'] == urls[0]
                    assert [q['name'] for q in nodes['FAQPage']['mainEntity']] == p.locator('.faq summary').all_text_contents()
                expect(p.locator('meta[name=robots], a.offer, script[src]')).to_have_count(0)
                expect(p.locator('h1')).to_have_count(1)
                assert p.locator('meta[name=description]').get_attribute('content')
                assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert p.locator('link[rel=alternate][type="application/rss+xml"]').evaluate('e=>e.href')==base+'guides.xml'
                assert p.locator('footer a[href$="guides.xml"]').evaluate('a=>a.href')==base+'guides.xml'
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
                slug = name.split('/')[0]
                expected = [base+guide+'/' for guide,tool in GUIDE_TARGETS.items()
                            if tool==slug or guide in RELATED_GUIDES.get(slug,set())]
                assert p.locator('.guide-links a').evaluate_all('(links)=>links.map(a=>a.href)')==expected
                related = p.locator('.related a').evaluate_all('(a) => a.map(e => e.href)')
                assert 2<=len(related)<=3 and len(set(related))==len(related)
                assert set(related) <= {base+n+'/' for n in IMAGE_TOOLS if n+'/'!=name[:-10]}
                p.set_input_files('#file', ROOT / 'assets/apple-touch-icon.png')
                if i==6:
                    p.set_input_files('#file',ROOT/'assets/art/hero-voyage.webp')
                    p.click('button[aria-label="Move up page 2"]')
                    expect(p.locator('#pages li').first).to_contain_text('hero-voyage.webp')
                    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
                elif i == 1:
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
                if i==6:
                    assert data.startswith(b'%PDF-1.4') and data.endswith(b'%%EOF\n') and b'/Count 2 ' in data
                    assert data.count(b'/Type /Page ')==2 and b'hero-voyage' not in data
                    offset=int(data.split(b'startxref\n')[-1].splitlines()[0])
                    assert data[offset:].startswith(b'xref')
                    if shots:
                        (shots/f'pages-{width}.pdf').write_bytes(data)
                    p.select_option('#paper','letter')
                    expect(p.locator('#download')).to_be_hidden()
                    p.click('button[aria-label="Remove page 2"]')
                    p.click('#process')
                    expect(p.locator('#answer')).to_have_text('1-page PDF')
                    p.click('#clear')
                    expect(p.locator('#process')).to_be_disabled()
                    sample=p.evaluate("document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]")
                    jpg={'name':'sample.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(sample)}
                    p.set_input_files('#file',[jpg]*13)
                    expect(p.locator('#error')).to_contain_text('12 images')
                    expect(p.locator('#process')).to_be_disabled()
                    p.set_input_files('#file',[jpg,jpg])
                    p.click('#process')
                    expect(p.locator('#answer')).to_have_text('2-page PDF')
                    p.click('#clear')
                    expect(p.locator('#download')).to_be_hidden()
                elif i == 1:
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
                    p.fill('#width','300')
                    p.fill('#height','400')
                    p.click('[data-kb="20"]')
                    expect(p.locator('#target')).to_have_value('20')
                    expect(p.locator('#download')).to_be_hidden()
                    p.click('#process')
                    expect(p.locator('#error')).to_contain_text('PNG')
                    expect(p.locator('#download')).to_be_hidden()
                    for mime,kb in [('image/jpeg',20), ('image/webp',50), ('image/jpeg',100)]:
                        p.select_option('#format',mime)
                        if kb!=20:
                            p.click(f'[data-kb="{kb}"]')
                        expect(p.locator('#download')).to_be_hidden()
                        p.click('#process')
                        expect(p.locator('#download')).to_be_visible()
                        with p.expect_download() as limited:
                            p.click('#download')
                        content=limited.value.path().read_bytes()
                        assert 0<len(content)<=kb*1000
                        assert content.startswith(b'\xff\xd8') if mime=='image/jpeg' else content[8:12]==b'WEBP'
                        expect(p.locator('#stats')).to_contain_text(f'{len(content):,} bytes')
                        assert p.locator('#preview').evaluate('async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]}')==[300,400]
                        print(width, '300 × 400', mime, kb, 'KB', len(content), 'bytes',flush=True)
                    # Force at least one quality reduction, not just a size check.
                    p.fill('#target','8')
                    p.click('#process')
                    expect(p.locator('#download')).to_be_visible()
                    with p.expect_download() as adjusted:
                        p.click('#download')
                    assert 0 < adjusted.value.path().stat().st_size <= 8000
                    assert p.locator('#preview').evaluate('async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]}')==[300,400]
                    p.fill('#target','1')
                    p.click('#process')
                    expect(p.locator('#download')).to_be_hidden()
                    expect(p.locator('#error')).to_contain_text('Dimensions were not reduced')
                    expect(p.locator('#error')).to_contain_text('The smallest tested output was')
                    expect(p.locator('#error')).to_contain_text('Try a limit of at least')
                    p.fill('#target','')
                    p.select_option('#format','image/png')
                    p.fill('#width','160')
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
    report = parser.add_mutually_exclusive_group()
    report.add_argument('--maps-only',action='store_true',help='只读检查正式站两种地图、主站地图及原始 HTML，不依赖本地版本')
    report.add_argument('--live', action='store_true', help='只读验证已发布的图片站')
    parser.add_argument('--require-root-sitemap',action='store_true',help='根目录已配置时，校验 robots.txt 中的完整 XML 地址')
    parser.add_argument('--shots', type=Path)
    args = parser.parse_args()
    if args.require_root_sitemap and not (args.maps_only or args.live):
        parser.error('--require-root-sitemap 须与 --live 或 --maps-only 同用')
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp, sync_playwright() as engine:
        browser = engine.chromium.launch(channel=os.environ.get('GEFEI_BROWSER_CHANNEL'))
        if args.maps_only or args.live:
            audit_maps(browser,args.require_root_sitemap)
        if args.live:
            verify(browser, LIVE, ROOT/'image-tools', args.shots)
        elif not args.maps_only:
            source = Path(os.environ.get('GEFEI_WEB_ROOT',ROOT)).resolve()
            (Path(tmp)/'gefei-quest').symlink_to(source, target_is_directory=True)
            with ThreadingHTTPServer(('127.0.0.1',0), partial(Handler,directory=tmp)) as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                origin=f'http://127.0.0.1:{server.server_port}/'
                out = args.out or Path(tmp)/'generated'
                verify_entry_links(browser,source,origin+'gefei-quest/')
                export(browser,origin+'gefei-quest/',out)
                if public_settings()[0]:
                    verify_events(browser, out/'image-tools',args.shots)
                (Path(tmp)/'images').symlink_to((out/'image-tools').resolve(), target_is_directory=True)
                verify_presets(browser, out/'image-tools',origin+'images/')
                verify(browser,origin+'images/',out/'image-tools',args.shots)
                if not args.out:
                    for file in FILES:
                        expected = (source/'image-tools'/file).read_bytes()
                        actual = (out/'image-tools'/file).read_bytes()
                        assert actual == expected, file
                server.shutdown()
        browser.close()
