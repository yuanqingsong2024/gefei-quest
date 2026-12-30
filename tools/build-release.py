"""Build a standalone static release in a NEW directory, without Git or network I/O."""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree as ET

from site_meta import BASE, IMAGE_PAGES, canonical

ROOT = Path(__file__).resolve().parents[1]
DEMO = 'data/daily-packs/2026-12-12/stacked-discount-calculator/index.html'
DATA = ('agent-money', 'ai-wool', 'collections', 'geo-seo', 'github-finds', 'money-rank',
        'opc-briefs', 'public', 'rank-history')
STATIC = ('app.html', 'sw.js', 'resources.html', 'manifest.webmanifest', 'daily.json',
          'favicon.ico', 'data/rank.json', 'data/platform-links.json', DEMO)
ASSETS = {'.jpg', '.png', '.svg', '.webp', '.ico', '.woff', '.woff2'}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def site_url(value):
    url = urlsplit(value)
    require(re.fullmatch(r'https://[a-zA-Z0-9.-]+(?:/[A-Za-z0-9_-]+)*/?', value)
            and url.hostname and '.' in url.hostname and '..' not in url.hostname
            and not url.path.endswith('.html'), '请使用 HTTPS 站点目录，可包含项目子目录，不含文件名、参数或账号')
    return value.rstrip('/') + '/'


def sources():
    yield from STATIC
    yield from IMAGE_PAGES
    yield 'image-tools/sitemap.xml'
    yield 'image-tools/sitemap.txt'
    yield 'image-tools/guides.xml'
    yield 'image-tools/robots.txt'
    yield 'tools/build-public.py'
    yield 'tools/site_meta.py'
    yield 'content/review-email.txt'
    for pattern in ('content/guides/*.md', 'content/cases/*.md', 'content/cases/*.json',
                    'content/toolbox/*.html', 'js/*.js', 'css/*.css', 'starters/*/index.html'):
        for f in ROOT.glob(pattern):
            if not f.name.startswith('.'):
                yield f.relative_to(ROOT).as_posix()
    for folder in DATA:
        for f in (ROOT / 'data' / folder).rglob('*.json'):
            yield f.relative_to(ROOT).as_posix()
    for f in (ROOT / 'assets').rglob('*'):
        if f.suffix.lower() in ASSETS:
            yield f.relative_to(ROOT).as_posix()


def copy_file(root, name, dest):
    src = root / name
    require(src.is_file() and src.resolve() == src, '不是普通文件：' + name)
    out = dest / name
    out.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, out)


def build(stage, site, base, verification):
    names = sorted(set(sources()))
    for name in names:
        copy_file(ROOT, name, stage)
    subprocess.run([sys.executable, 'tools/build-public.py', '--base-url', base, '--verification', verification], cwd=stage, check=True)
    require(not (stage / 'content/review-email.txt').read_text().strip(),
            '本命令只生成免费版；请确认接单配置为空，不会自动启用真实咨询。')
    pages = ['index.html', 'overview.html']
    for folder in ('guides', 'toolbox', 'cases', 'services'):
        pages.extend(sorted(f.relative_to(stage).as_posix() for f in (stage / folder).rglob('index.html')))
    for name in names + pages:
        if not name.startswith(('content/', 'tools/')):
            copy_file(stage, name, site)
            if name.startswith('image-tools/') and base != BASE:
                path = site / name
                path.write_text(path.read_text().replace(BASE + 'image-tools/', base + 'image-tools/'))
    pages.extend(IMAGE_PAGES)
    copy_file(stage, 'sitemap.xml', site)
    # The local-only form is not shipped, nor is the code posting it to the preview server.
    public = site / 'js/public.js'
    before, marker, after = public.read_text().partition("  const form = document.querySelector('#lead');")
    require(marker and 'api/v1/leads' in after and after.rstrip().endswith('})();'),
            '测试预约代码边界已变化，请检查 public.js')
    public.write_text(before + '})();\n')
    # The archived demo is a local example, not the deployment of the calculator itself.
    demo = site / DEMO
    demo.write_text(re.sub(r'<link rel="canonical"[^>]*>', '', demo.read_text())
                    .replace('content="index,follow"', 'content="noindex,follow"'))
    if urlsplit(base).path == '/':
        (site / 'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: ' + base + 'sitemap.xml\n')
    (site / '.nojekyll').touch()
    # Refresh the offline cache when the actual shipped content changes.
    identity = hashlib.sha256()
    for name in sorted(f.relative_to(site).as_posix() for f in site.rglob('*') if f.is_file()):
        identity.update(name.encode() + b'\0' + hashlib.sha256((site / name).read_bytes()).digest())
    sw = site / 'sw.js'
    source, count = re.subn(r'const CACHE_VERSION = (\d+);',
                            r"const CACHE_VERSION = '\1-" + identity.hexdigest()[:12] + "';", sw.read_text())
    require(count == 1, '没有找到缓存版本')
    sw.write_text(source)
    return pages


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.links, self.canonicals, self.social = [], [], []
        self.headings = 0
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'h1':
            self.headings += 1
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonicals.append(a['href'])
        if tag == 'meta' and a.get('property') == 'og:url':
            self.social.append(a['content'])
        if tag in ('link', 'a', 'img', 'script'):
            self.links.append(a.get('href') or a.get('src') or '')


def verify(site, base, pages):
    locs = [el.text for el in ET.parse(site / 'sitemap.xml').findall('.//{*}loc')]
    require(set(locs) == {canonical(base, name) for name in pages} and len(set(locs)) == len(locs),
            '站点地图与实际公开页面不一致')
    files = [f.relative_to(site).as_posix() for f in site.rglob('*') if f.is_file()]
    require(not any(f.startswith(('tools/', 'content/', 'worker/', 'previews/', 'docs/')) or
                    f.endswith(('.sqlite3', '.py', '.xlsx', '.md')) for f in files), '混入非部署文件')
    checked = 0
    for name in pages + ['app.html']:
        text = (site / name).read_text()
        parsed = Page(text)
        require(parsed.canonicals == parsed.social == [canonical(base, name)], name + ' 的规范网址错误')
        require(parsed.headings == 1 and '<title>' in text and 'name="description"' in text,
                name + ' 的静态标题或描述有误')
        require('id="lead"' not in text and 'mailto:' not in text and '@root/' not in text,
                name + ' 含未替换内容或测试入口')
        for href in parsed.links:
            if not href or href.startswith('#') or urlsplit(href).scheme:
                continue
            target = urljoin(base + name, href)
            require(target.startswith(base), f'{name} 路径跳出了项目：{href}')
            local = unquote(urlsplit(target[len(base):]).path)
            if not local or local.endswith('/'):
                local += 'index.html'
            require(local in files, f'{name} 缺少 {local}')
            checked += 1
    require((site / 'app.html').read_bytes() == (site / 'index.html').read_bytes(), '首页和工作台入口不一致')
    return {'files': len(files), 'pages':len(pages), 'links':checked}


def pack(site, archive):
    with zipfile.ZipFile(archive, 'x') as z:
        for f in sorted(site.rglob('*')):
            if f.is_file():
                item = zipfile.ZipInfo(f.relative_to(site).as_posix())
                item.external_attr = 0o100644 << 16
                z.writestr(item, f.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True, type=Path, help='全新输出目录，置于代码仓库之外')
    parser.add_argument('--base-url', type=site_url, default=BASE)
    parser.add_argument('--verification', default='', help='可选 Google Search Console 公开 HTML 验证值')
    args = parser.parse_args()
    require(re.fullmatch('[a-zA-Z0-9_-]{0,160}', args.verification), '只填公开 HTML 验证值，不填标签或密钥')
    dest = args.out.expanduser().resolve()
    require(not dest.exists() and not dest.is_relative_to(ROOT), '请指定仓库外尚不存在的新目录')
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        root = Path(tmp)
        result = root / 'result'
        site = result / 'site'
        pages = build(root / 'stage', site, args.base_url, args.verification)
        archive = result / 'gefei-quest-free.zip'
        pack(site, archive)
        # Extract our newly written archive and verify its contents, not the project tree.
        with zipfile.ZipFile(archive) as z:
            require(z.testzip() is None, 'ZIP 校验失败')
            z.extractall(root / 'unpacked')
        info = verify(root / 'unpacked', args.base_url, pages)
        info.update(sha256=hashlib.sha256(archive.read_bytes()).hexdigest(), size=archive.stat().st_size,
                    base=args.base_url, verification=bool(args.verification))
        (result / 'release.json').write_text(json.dumps(info, indent=2) + '\n')
        result.rename(dest)
        print(dest, info)


if __name__ == '__main__':
    main()
