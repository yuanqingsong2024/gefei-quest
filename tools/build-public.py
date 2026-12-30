"""从教程和同一份清单定义生成可直接离线打开的页面。"""
import argparse
import hashlib
import json
import re
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from tempfile import NamedTemporaryFile

from site_meta import BASE, IMAGE_PAGES, decorate, sitemap

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--local-preview', action='store_true', help='附加本机测试预约表单，发布前请重新运行默认构建')
parser.add_argument('--base-url', default=BASE)
parser.add_argument('--verification', default='')
args = parser.parse_args()
if not re.fullmatch(r'https://[a-zA-Z0-9.-]+(?:/[A-Za-z0-9_-]+)*/', args.base_url):
    parser.error('请使用以斜杠结尾的 HTTPS 站点目录')
if not re.fullmatch(r'[a-zA-Z0-9_-]{0,160}', args.verification):
    parser.error('只填 Search Console HTML 验证值')
pages = []

ROOT = Path(__file__).resolve().parents[1]
OVERVIEW = 'overview.html'
CHECKLIST = 'toolbox/launch-checklist/index.html'
SERVICE = 'services/site-launch-review/index.html'
CASES = 'cases/index.html'
SEO_CASE = 'cases/discount-seo/index.html'
SEO = 'toolbox/seo-preview/index.html'
CASE = 'cases/stacked-discount-launch/index.html'
DEMO = 'data/daily-packs/2026-12-12/stacked-discount-calculator/index.html'
# 空邮箱时不发布收件地址。此配置必须是允许公开的业务联系方式。
REVIEW_EMAIL = (ROOT / 'content/review-email.txt').read_text(encoding='utf-8').strip()
if REVIEW_EMAIL and not re.fullmatch(r'[a-zA-Z0-9_+-]+(?:[.][a-zA-Z0-9_+-]+)*@[a-zA-Z0-9-]+(?:[.][a-zA-Z0-9-]+)+', REVIEW_EMAIL):
    raise ValueError('请使用单个公开业务邮箱，或留空以关闭接单')
CHECKS = json.loads((ROOT / 'data/public/v1/launch-checklist.json').read_text())['items']
GUIDES = ['choose-keyword', 'first-preview', 'publish-static', 'check-launch']


# The shell, static reading pages and offline precache must request the same
# revision. A cached legacy nav.js would otherwise append a second menu.
NAV_ASSETS = {path: hashlib.sha256((ROOT / path).read_bytes()).hexdigest()[:12]
              for path in ('js/nav.js', 'css/sections.css')}


def stamp_nav_assets(content):
    for path, revision in NAV_ASSETS.items():
        content = re.sub(re.escape(path) + r'(?:\?v=[a-f0-9]+)?(?=["\'])',
                         path + '?v=' + revision, content)
    return content


def write(path, content):
    if path.endswith('.html') or path == 'sw.js':
        content = stamp_nav_assets(content)
    if path.endswith('.html'):
        content = decorate(path, content, args.base_url, args.verification, preview=args.local_preview)
        if path != 'app.html':
            pages.append(path)
    out = ROOT / path
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.is_file() and out.read_text(encoding='utf-8') == content:
        return
    with NamedTemporaryFile(dir=out.parent, mode='w', encoding='utf-8', delete=False) as tmp:
        tmp.write(content)
    temp = Path(tmp.name)
    temp.chmod(0o644)
    temp.replace(out)


def content(section, slug):
    lines = (ROOT / 'content' / section / (slug + '.md')).read_text().splitlines()
    body = []
    for line in lines[2:]:
        if line.startswith('## '):
            body.append('<h2>' + escape(line[3:]) + '</h2>')
        elif line.strip():
            text = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', escape(line))
            text = re.sub(r'`([^`]+)`', r'<code>\1</code>', text)
            body.append('<p>' + text + '</p>')
    return escape(lines[0][2:]), escape(lines[1]), '\n'.join(body)


def sections(prefix='', current='', in_app=False, mobile=False):
    items = [('home', '首页', '#home'), ('learn', '练站教程', OVERVIEW),
             ('work', '工作台', '#work'), ('check', '上线清单', CHECKLIST),
             ('discover', '资源目录', '#sitemap')]
    links = []
    for key, label, target in items:
        if target.startswith('#'):
            href = target if in_app else prefix + 'app.html' + target
        else:
            href = prefix + target
        selected = ' aria-current="location"' if key == current else ''
        text = f'<i class="section-icon" aria-hidden="true"></i><span>{label}</span>'
        links.append(f'<a href="{href}" data-section="{key}"{selected}>{text}</a>')
    if not mobile:
        return '<nav class="camp-sections site-links" aria-label="主导航">' + ''.join(links) + '</nav>'
    return '<nav id="bottom-bar" class="camp-mobile" aria-label="手机栏目">' + ''.join(links) + '</nav>'


def page(path, title, description, body, scripts=()):
    prefix = '../' * len(Path(path).parent.parts)
    def nav(target, label):
        current = ''
        if path == target:
            current = ' aria-current="page"'
        elif target == 'guides/index.html' and path.startswith('guides/'):
            current = ' aria-current="location"'
        return f'<a href="{prefix}{target}"{current}>{label}</a>'
    current = 'check' if path in (CHECKLIST, SERVICE, CASE) else 'learn'
    if path.startswith('toolbox/') and path != CHECKLIST:
        current = ''
    links = sections(prefix, current)
    bottom = sections(prefix, current, mobile=True)
    js = ''.join(f'<script defer src="{prefix}js/{name}.js"></script>' for name in ('theme','icons','nav','pilot',*scripts,'public'))
    themes = '<details class="public-theme"><summary>主题</summary><div role="group" aria-label="站点风格">' + ''.join(
        f'<button type="button" data-theme-set="{key}" aria-pressed="false">{label}</button>'
        for key, label in [('ink', '水墨纸'), ('ocean', '海岸青'), ('pixel', '像素暖沙')]
    ) + '</div></details>'
    theme_init = """<script>try{const t=localStorage.getItem('gefei-theme');if(['ink','ocean','pixel'].includes(t))document.documentElement.dataset.theme=t}catch{}</script>"""
    write(path, f'''<!doctype html>
<html lang="zh-CN" data-theme="ink"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#fafaf8">
<title>{title} · 出海小站练站营</title><meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}">
{theme_init}<link rel="icon" href="{prefix}assets/logo.svg"><link rel="stylesheet" href="{prefix}css/public.css"><link rel="stylesheet" href="{prefix}css/sections.css"><link rel="stylesheet" href="{prefix}css/launch.css">{js}</head>
<body data-page="{path}" data-root="{prefix}"><a class="skip" href="#main">跳到正文</a><div class="page-bg" aria-hidden="true"></div>
<header id="site-nav"><div class="site-nav-inner"><a class="brand" aria-label="出海小站练站营 首页" href="{prefix}index.html"><img src="{prefix}assets/icon-192.png" width="34" height="34" alt=""><span>出海小站练站营</span></a>{links}{themes}</div></header>
<main id="main" class="wrap">{body.replace('@root/', prefix)}</main>
<footer><div class="wrap bar"><span>出海小站练站营</span><div>{nav('toolbox/index.html','工具中心')}{nav('app.html#lib','资源库')}{nav(CASES,'自查案例集')}{nav(SERVICE,'上线诊断')}</div></div></footer>{bottom}</body></html>''')


def action(path, label):
    return f'<a class="button" href="@root/{path}">{label} <span aria-hidden="true">→</span></a>'


def guide_rows():
    rows = []
    for slug, category in zip(GUIDES, ['选词', '建页', '部署', '验收']):
        title, summary, _ = content('guides', slug)
        rows.append(f'<a class="row" href="@root/guides/{slug}/index.html"><small>{category}</small><div><h3>{title}</h3><p>{summary}</p></div><b aria-hidden="true">↗</b></a>')
    return ''.join(rows)


hero = f'''<section class="hero"><div class="hero-copy"><p class="lesson-mark">练站营 / 教程</p><h1>建站实操教程</h1><p id="overview-scope" hidden></p>
<p>按选词、建页、部署、验收的顺序做出第一个工具站。已有网站？可以直接从上线验收开始。</p>
<div class="actions">{action('guides/choose-keyword/index.html','开始选词')}<a href="@root/{CHECKLIST}">打开上线清单</a></div></div>
<figure class="feature"><img data-art="hero-voyage" src="@root/assets/art/hero-voyage.webp" width="1280" height="720" alt="水墨插画：载着电脑的帆船驶向海上日出"><figcaption class="feature-foot"><span>练站营 · 从第一个工具出发</span></figcaption></figure></section>'''
below = f'''<div class="columns"><section id="tutorials"><h2>按阶段找教程</h2>{guide_rows()}</section>
<aside><h2>一次真实的功能检查</h2><p>折扣先后顺序不同，计算结果会相差多少？</p><a href="@root/{CASE}">查看折扣计算器实测 →</a><p><a href="@root/{CASES}">全部自查案例 →</a></p><hr><h2>我的练站工作台</h2><p>从上次停下的地方，继续选词、生成页面、记录站点和复盘。</p><a href="@root/app.html#work">查看我的站点 →</a><hr><a href="@root/app.html#war-kit">生成站点 ZIP ↗</a></aside></div>'''
# 首页和工作台共用静态首屏与导航。
shell = (ROOT / 'app.html').read_text(encoding='utf-8')
for slot, mobile in [('camp-sections', False), ('camp-mobile', True)]:
    start, end = f'<!-- {slot} -->', f'<!-- /{slot} -->'
    before, tail = shell.split(start)
    _, after = tail.split(end)
    shell = before + start + sections(current='home', in_app=True, mobile=mobile) + end + after
write('app.html', shell)
write('index.html', shell)
page(OVERVIEW,'工具小站实战指南','用教程、真实工具和六项检查发布你的第一个工具小站。',hero+below)
page('guides/index.html','建站教程','从选词、部署到上线验收的四篇操作教程。','<section class="reading"><h1>建站教程</h1><p id="overview-scope" hidden></p>'+guide_rows()+'</section>')

for slug, target, label in zip(GUIDES,['toolbox/keyword-score/index.html','app.html#war-kit','app.html#war-publish',CHECKLIST],['对比候选关键词','打开页面生成器','打开部署记录','使用上线清单']):
    title, desc, text = content('guides',slug)
    scope = f'<p id="guide-scope" data-action="{target}" hidden></p>'
    scripts = ('save',)
    rail = ''.join(
        f'<a href="@root/guides/{other}/index.html"' + (' aria-current="page"' if slug == other else '') +
        f'><small>0{i}</small>{label}</a>'
        for i,(other,label) in enumerate(zip(GUIDES, ['选择主词','建页预览','部署页面','上线验收']),1))
    chapter = GUIDES.index(slug) + 1
    page(f'guides/{slug}/index.html',title,desc,f'<div class="lesson-layout"><nav class="lesson-nav" aria-label="教程章节"><a class="lesson-index" href="@root/guides/index.html">全部教程</a>{rail}</nav><article class="reading"><p class="lesson-mark">练站教程 / 第 {chapter} 课</p>{scope}<h1>{title}</h1><p class="intro">{desc}</p>{text}<div class="actions">{action(target,label)}</div></article></div>',scripts)

# 同一份工具源码，分别检查核心计算和搜索摘要。不改动演示归档。
class DemoMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_title = False
        self.title = self.description = ''

    def handle_starttag(self, tag, attrs):
        if tag == 'title':
            self.in_title = True
        if tag == 'meta' and dict(attrs).get('name') == 'description':
            self.description = dict(attrs)['content']

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


demo = DemoMetadata()
demo.feed((ROOT / DEMO).read_text(encoding='utf-8'))
if not (demo.title and demo.description):
    raise ValueError('折扣计算器归档缺少标题或描述，请重新核对案例')
rewrite = json.loads((ROOT / 'content/cases/discount-seo.json').read_text(encoding='utf-8'))
drafts = [('original', '归档原文', demo.title, demo.description),
          ('revision', '建议稿', rewrite['headline'], rewrite['description'])]
draft_options = ''.join(
    f'<option value="{key}" data-headline="{escape(head)}" data-description="{escape(desc)}">{label}</option>'
    for key, label, head, desc in drafts)
draft_picker = f'''<label class="draft-picker">折扣计算器案例
<select id="seo-draft"><option value="">选择一份文案填入（会替换当前输入）</option>{draft_options}</select></label>'''
title, desc, article = content('cases', 'discount-seo')
comparison = ''.join(f'''<section class="proof-version">
<h2>{label}</h2><p class="proof-count">标题 {len(head)} 字符 · 描述 {len(blurb)} 字符</p>
<div lang="en"><strong>{escape(head)}</strong><p>{escape(blurb)}</p></div>
<a data-scope href="@root/{SEO}?example={key}">在预览器中编辑{label} →</a></section>'''
                     for key, label, head, blurb in drafts)
page(SEO_CASE, title, desc, f'''<article class="case-notes">
<div class="reading">
<a class="launch-mark" data-scope href="@root/{CASES}">自查案例集 / 02　搜索摘要</a>
<h1>{title}</h1><p class="intro">{desc}</p>
<p class="summary-note">取自<a href="@root/{DEMO}">自有英文计算器</a>的 title 和 meta description。下方是文字对照，不是搜索结果截图。</p>
</div>
<div class="proof-pair">{comparison}</div>
<div class="reading">{article}
<section class="support"><h2>换成你的页面试一次</h2>
<p>把工具名称和用户能得到的结果放在前面。检查完文案，再确认上线后实际展示的内容。</p>
<div class="actions"><a class="button" data-scope href="@root/{SEO}">预览我的标题和描述</a><a data-scope href="@root/{CHECKLIST}">核对上线清单 →</a></div>
</section></div></article>''')
page(CASES, '英文工具站上线自查案例集', '用同一台英文折扣计算器复算优惠顺序、比较 SEO 标题和描述，跟着实测过程检查自己的站。', f'''<section class="fieldbook">
<div class="field-intro"><div><p class="launch-mark">自查案例集　/　折扣计算器</p>
<h1>发布前，先验一遍。</h1>
<p>用同一个英文工具站，检查两件事：用户拿到的结果对不对，搜索时能不能看懂它的用途。</p></div>
<div class="field-note">自有项目 · 本地实测<br>不含客户数据或排名预测</div></div>
<a class="field-row" data-scope href="@root/{CASE}"><div>
<small>01　功能验收</small><h2>先打折还是先用券，为什么差了两美元？</h2>
<p>交换两行优惠，复算三组价格，对照实际截图。适合检查计算器、换算器等有明确答案的工具。</p>
<b>查看计算实测 →</b></div>
<div class="field-tape" aria-hidden="true"><span>原价 $100</span><span>20% off → −$10 <strong>$70</strong></span><span>−$10 → 20% off <strong>$72</strong></span></div></a>
<a class="field-row" data-scope href="@root/{SEO_CASE}"><div>
<small>02　搜索摘要</small><h2>{title}</h2>
<p>读一遍原始文案，去掉重复表达，再到预览器切换两个版本。可以直接带入自己的站点练习。</p>
<b>对照两版文案 →</b></div>
<div class="field-tape" aria-hidden="true"><span>英文标题 · 字符数</span><span>归档原文 <strong>{len(demo.title)}</strong></span><span>建议稿 <strong>{len(rewrite['headline'])}</strong></span></div></a>
<div class="bench-foot"><a data-scope href="@root/{CHECKLIST}">用我的站点做免费自查 →</a>
<a data-scope href="@root/{SERVICE}">查看人工诊断样例与价格</a></div></section>''')


for slug, path, title, desc, scripts in [
    ('hub', 'toolbox/index.html', '建站工具中心', '免费对比关键词、预览搜索摘要、检查网站上线结果。无需注册。', ()),
    ('keyword', 'toolbox/keyword-score/index.html', '关键词对比', '按搜索结果竞争情况、搜索量和意图为候选词打分，比较选题顺序。', ('save', 'site-utilities', 'site-templates', 'site-server', 'site-admin', 'site-operations', 'site-sync', 'site-analytics', 'site-insights', 'site-tasks', 'site-planner', 'site-roi', 'site-costs', 'site-limits', 'site-trials', 'site-strategies', 'site-discovery', 'site-portfolio', 'site-growth', 'site-recovery', 'site-playbook', 'site-experiments', 'site-publishing', 'site-ai-seo', 'site-automation', 'site-reports', 'site-report-ai', 'site-delivery', 'site-offers', 'site-url', 'site-builder', 'tools', 'bench')),
    ('seo', 'toolbox/seo-preview/index.html', 'SEO 标题与描述预览', '检查主词和长度，预览搜索摘要，复制标题和描述 HTML。', ('bench',)),
]:
    body = (ROOT / 'content/toolbox' / (slug + '.html')).read_text(encoding='utf-8')
    page(path, title, desc, body.replace('@draft-picker', draft_picker), scripts)

# 案例保留人工测试的实际结果，不从预期价格反算。
title, desc, text = content('cases', 'stacked-discount-launch')
page(CASE, title, desc, f'''<article class="reading">
<a class="launch-mark" data-scope href="@root/{CASES}">自查案例集 / 01　功能验收</a>
<h1>{title}</h1><p class="intro">{desc}</p>
<p class="summary-note">测试范围：本地 Chrome，390 和 1366 像素宽。未验证公网访问、搜索收录或流量。</p>
<div class="actions">{action(DEMO+'#calculator','打开英文计算器')}<a data-scope href="@root/{CHECKLIST}">检查我的站点 →</a></div>
{text}
<table><caption>两种窗口宽度的结果一致 · 原价 $100，税率 0</caption>
<thead><tr><th>第一步</th><th>第二步</th><th>预期</th><th>实测</th></tr></thead>
<tbody><tr><td>减 20%</td><td>减 15%</td><td>$68</td><td>$68</td></tr>
<tr><td>减 20%</td><td>减 $10</td><td>$70</td><td>$70</td></tr>
<tr><td>减 $10</td><td>减 20%</td><td>$72</td><td>$72</td></tr></tbody></table>
<figure class="receipt-proof"><img src="@root/assets/discount-result.png" width="342" height="298" alt="计算器实际输出：从 100 美元减到 80 美元，再减到 68 美元。">
<figcaption>第一组在 390 像素窗口下的原始结果。第二次减的是 80 美元的 15%，不是原价的 15%。两次合计节省 32 美元。</figcaption></figure>
<p><a data-scope href="@root/{SEO_CASE}">下一篇：给这台计算器改写搜索标题和描述 →</a></p>
<section class="support"><h2>接下来，检查自己的网址</h2><p>先挑一个高频操作，写下预期结果和一组边界输入。实测后，再检查网站能否访问、被发现和取得联系。</p>
<div class="actions"><a class="button" data-scope href="@root/{CHECKLIST}">打开免费上线清单 →</a>
<a data-scope href="@root/{SERVICE}">查看这次检查的诊断报告</a></div></section></article>''')

notes = {
    'https': '关闭手机 Wi-Fi，用移动网络打开完整网址。刷新后再试一次核心功能。',
    'tags': '对照浏览器标签和页面主标题，检查两处是否都说清工具用途。',
    'stats': '自己访问一次，在统计后台找到记录。决定不收集访问数据时，可选「不适用」。',
    'gsc': '在站长工具中确认已验证当前网址对应的站点所有权。',
    'sitemap': '查看提交记录。已提交不代表已经被搜索引擎收录。',
    'trust': '从首页依次打开关于、隐私说明和联系入口。',
}
help_text = {
    'https': ('手机打不开？', '确认链接不是本机地址。若只有内页刷新后报错，检查发布目录是否包含该页面，再用新标签页打开同一地址。'),
    'tags': ('标题不一致？', '浏览器标签应概括页面用途，正文主标题应告诉读者能做什么。先检查模板，不必重复堆关键词。'),
    'stats': ('没有访问记录？', '确认统计后台选的是当前站点，核对时间范围和同意设置。刻意不装统计的站点可以跳过此项。'),
    'gsc': ('找不到自己的站？', '对照网站协议、主机名和验证范围。由站点所有者完成验证，不需要向他人提供账户密码。'),
    'sitemap': ('提交后还搜不到？', '先确认站点地图地址能直接打开，里面的链接指向正式网址。查看处理状态，区分已提交和已编入索引。'),
    'trust': ('缺少说明页面？', '先说明工具由谁维护、如何处理输入和怎样联系你，再从手机测试页脚里的每个链接。'),
}
def check_row(item):
    key = item['id']
    question, answer = help_text[key]
    related = f'<a data-scope href="@root/{SEO_CASE}">对照标题改写案例 →</a>' if key == 'tags' else ''
    skip = '<button type="button" data-mark="skip" aria-pressed="false">不适用</button>' if item.get('optional') else ''
    return f'''<div class="check-item">
<label class="task"><input type="checkbox" disabled value="{escape(key)}"><span><strong>{escape(item['t'])}</strong><small>{escape(notes[key])}</small></span></label>
<div class="check-marks" hidden role="group" aria-label="{escape(item['t'])}"><span>待检查</span><button type="button" data-mark="issue" aria-pressed="false">有问题</button>{skip}</div>
<details class="check-help"><summary>{escape(question)}</summary><p>{escape(answer)}</p>{related}</details>
</div>'''

rows = ''.join(check_row(item) for item in CHECKS)
write('js/launch-checks.js', '// 由 tools/build-public.py 从清单 JSON 生成。\nwindow.QuestLaunchChecks = '+json.dumps(CHECKS,ensure_ascii=False,indent=2)+';\n')
page(CHECKLIST,'上线清单','六项可操作、可打印的上线检查。',f'''<section class="reading"><p class="launch-mark">免费自查 · 发布前</p>
<h1>上线清单</h1>
<p class="intro">先用手机打开你的网址。通过再打勾，遇到问题可标记并查看排查方法。</p>
<p id="check-scope" class="summary-note">可打印这份清单。开启 JavaScript 后可在本机保存进度。</p>
<p><a id="check-guide" href="@root/guides/check-launch/index.html">六项怎么查？</a>　<a data-scope href="@root/{CASE}">看计算器实测 →</a></p><p id="count" aria-live="polite"></p><progress aria-label="已通过或不适用的上线检查" id="progress" max="6" value="0"></progress><div id="tasks">{rows}</div><p id="next" role="status"></p><div class="actions"><button id="print" type="button">打印 / 保存 PDF</button><a id="check-back" href="@root/app.html#work">返回工作台</a></div><section id="archive-checks" hidden><h2>把检查记录保存到项目</h2><p id="archive-note" role="status"></p><div id="archive-controls"><label>归入项目 <select id="archive-site"></select></label> <button type="button" id="archive-do" disabled>确认归档</button></div>
<details id="new-site"><summary>用已上线的网址创建项目</summary>
<form id="archive-create"><label>站点名称<input name="name" required maxlength="80"></label>
<label>已部署的完整网址<input name="url" type="url" required placeholder="https://example.org/tool/"></label>
<button type="submit">创建并归档到该站</button></form></details><p id="archive-error" role="alert"></p></section><section class="support"><h2>有一项始终过不去？</h2>
<p>记下出错的网址、设备和操作。对照样例，看看应该先修哪一步。</p>
<a data-scope href="@root/{SERVICE}">查看人工诊断样例与价格 →</a></section></section>''',('save','data','progress','achievements','quest','stats','launch-checks','site-url'))
contact = f'''<p>确认范围前请勿付款。复制下方提纲，填好后发送至业务邮箱：</p>
<a class="contact-address" href="mailto:{REVIEW_EMAIL}">{REVIEW_EMAIL}</a>''' if REVIEW_EMAIL else '''
<p><strong>目前尚未开放接单。</strong> 可以整理问题并对照样例自查，不要付款或发送资料。</p>'''
review_status = '邮件咨询' if REVIEW_EMAIL else '服务预览'
page(SERVICE, '工具小站上线诊断', '查看一页报告样例、试卖价格、交付时间与核验范围。', f'''<section class="review-page">
<div class="review-grid">
<div class="review-copy"><p class="launch-mark">人工诊断 · {review_status}</p>
<h1>工具小站上线诊断</h1>
<p class="intro">网站能打开了，还差哪一步才能发给用户？我会沿着一位新访客的操作路径，找出最值得先改的问题。</p>
<div class="actions"><a class="button" href="#sample">看一页报告样例 ↓</a><a data-scope href="@root/{CHECKLIST}">先做免费自查 →</a></div></div>
<section class="review-ticket"><h2>单站检查 <strong class="price">¥199</strong></h2>
{'' if REVIEW_EMAIL else '<p class="review-state">仅供预览 · 接单未开放</p>'}
<p>试卖价 · 首页和一条核心操作路径</p>
<p>一页报告，含截图、最多三项优先建议和验证步骤。确认范围、收齐资料并到账后，两个工作日内交付。</p>
<a href="#inquiry">{'查看咨询方式' if REVIEW_EMAIL else '查看服务边界与咨询提纲'} ↓</a>
</section>
</div>
<div class="reading">
<section id="sample" class="report">
<p class="launch-mark">报告样例 · 自有项目 / 本地 Chrome，390 和 1366 像素</p>
<h2>折扣计算器：结果可信，公网状态待确认</h2>
<p>能否对外发布？目前证据不足。下一步先在手机上打开正式网址，复算下方两组价格。</p>
<dl>
<dt>01　先确认手机能打开</dt>
<dd>本次只在本地浏览器检查。上线后，请换一台手机用移动网络访问正式网址，再刷新并完成一次计算。</dd>
<dt>02　核对优惠顺序</dt>
<dd>原价 $100，先减 20% 再减 $10 得 $70；反过来得 $72。建议在输入区保留顺序提示，每次改版后复测两组数据。<a data-scope href="@root/{CASE}">查看计算过程和截图 →</a></dd>
<dt>03　简化搜索摘要</dt>
<dd>归档标题含节日和年份，常年使用容易过时。把工具名称和计算用途放在前面，上线后核对浏览器标签。<a data-scope href="@root/{SEO_CASE}">对照两版标题 →</a></dd>
</dl>
<p class="summary-note">未核实：公网可用性、收录及流量。该工具声明不加载第三方统计，不能据此认定没有访客。</p>
</section>
<section id="inquiry"><h2>先确认是否适合你的项目</h2>
<p>适合已有公开网址的英文工具站。检查手机体验、核心功能、页面信息、搜索发现与统计设置，不代改代码、不代运营，不保证收录、排名或收益。只有本地文件？<a data-scope href="@root/guides/publish-static/index.html">先完成部署</a>。</p>
<details class="bench-note"><summary>交付、取消和退款怎么确认？</summary>
<p>先用邮件确认网址、操作路径、费用和交付日，再决定是否付款。拟定规则：开工前取消全额退；超期未交付可选择延期或全额退；交付漏项先免费补查，无法补齐则协商退款。退款方式和时限在收款前书面确认，不影响法定权利。</p>
<p>交付后第 7 天可邮件反馈改动结果。复查限原建议，不含新增页面或长期监控。</p></details>
<details class="bench-note"><summary>需要提供什么？资料如何处理？</summary>
<p>仅提供公开网址、问题和可回复的邮箱。不要发送密码、密钥或登录链接。后台证据可以自行核对，必要时只提供脱敏截图。</p>
<p>资料只用于沟通和履约，不经同意不公开案例。拟在咨询结束或交付后 30 天内删除项目资料，可回复原邮件申请提前删除；依法必须保留的交易记录除外。接单前书面确认具体规则。</p></details>
<h2>把问题写成可复现的步骤</h2>
{contact}
<label for="inquiry-outline">咨询提纲 · 复制后在本机填写</label>
<textarea id="inquiry-outline" readonly rows="5">公开网址：
遇到的问题（设备、操作、预期与实际结果）：
最想先解决的一件事：
可回复的邮箱：</textarea>
<button id="copy-outline" hidden type="button">复制咨询提纲</button>
<p class="summary-note" id="outline-status" role="status">复制不会发送邮件或创建订单。</p></section>

<details hidden class="local-only"><summary>开发预览 · 测试预约</summary>
<p id="lead-preview-note" hidden>本地测试表单：请只使用示例信息。</p><form id="lead" hidden><label>项目网址<input type="url" name="projectUrl" placeholder="https://example.com" required maxlength="500"></label><label>遇到的问题<textarea name="question" required maxlength="1000" rows="3" placeholder="例如，部署后子页面刷新时打不开"></textarea></label><label>联系方式<input name="contact" required maxlength="120" placeholder="测试邮箱或微信号"></label><button type="submit">提交测试预约</button><p role="status" id="receipt"></p></form></details></div></section>''')

write('sitemap.xml', sitemap(args.base_url, pages + list(IMAGE_PAGES)))
write('sw.js', (ROOT / 'sw.js').read_text(encoding='utf-8'))
