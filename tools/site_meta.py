from xml.etree import ElementTree as ET
import re

BASE = 'https://yuanqingsong2024.github.io/gefei-quest/'
IMAGE_TOOLS = ('image-compressor','image-converter','image-resizer','image-cropper','rotate-image','jpg-to-pdf')
IMAGE_GUIDES = ('how-to-compress-image-to-100kb','how-to-convert-webp-to-jpg','resize-image-without-cropping',
                'crop-square-profile-picture','rotate-or-mirror-a-photo','resize-image-to-20kb-or-50kb','combine-jpg-images-into-one-pdf')
IMAGE_PAGES = ('image-tools/index.html',) + tuple('image-tools/'+name+'/index.html' for name in IMAGE_TOOLS+IMAGE_GUIDES)
SITEMAP = 'http://www.sitemaps.org/schemas/sitemap/0.9'


def canonical(base, path):
    if path == 'app.html':
        return base
    return base + path.removesuffix('index.html')


def decorate(path, text, base, verification, *, preview=False):
    url = canonical(base, path)
    # app.html doubles as the shell template; replace the previous block on rebuild.
    text = re.sub(r'<!-- release-meta -->.*?<!-- /release-meta -->\n', '', text, flags=re.S)
    tags = [
        f'<link rel="canonical" href="{url}">',
        f'<meta property="og:url" content="{url}">',
        '<meta property="og:site_name" content="出海小站练站营">',
        '<meta property="og:locale" content="zh_CN">',
        f'<meta property="og:image" content="{base}assets/art/hero-voyage.webp">',
        '<meta property="og:image:alt" content="载着电脑的帆船驶向海上日出">',
        '<meta name="twitter:card" content="summary_large_image">',
    ]
    if path in ('index.html', 'app.html'):
        if verification:
            tags.append(f'<meta name="google-site-verification" content="{verification}">')
        text = text.replace('<title>出海小站练站营</title>',
                            '<title>英文工具站上线清单、SEO 工具与建站教程 · 出海小站练站营</title>')
        text = re.sub(r'<meta (?:property="og:image"|name="twitter:card")[^>]*>', '', text)
    else:
        tags.append('<meta property="og:type" content="website">')
    if not preview and path == 'services/site-launch-review/index.html':
        text, count = re.subn(r'<details hidden class="local-only">.*?</details>', '', text, flags=re.S)
        if count != 1:
            raise ValueError('未能隔离本地测试预约表单，请检查服务页模板')
    block = ['<!-- release-meta -->', *tags, '<!-- /release-meta -->']
    return text.replace('</head>', '\n'.join(block) + '\n</head>', 1)


def sitemap(base, pages):
    tree = ET.Element('urlset', xmlns=SITEMAP)
    for name in pages:
        ET.SubElement(ET.SubElement(tree, 'url'), 'loc').text = canonical(base, name)
    ET.indent(tree)
    return ET.tostring(tree, encoding='unicode', xml_declaration=True) + '\n'
