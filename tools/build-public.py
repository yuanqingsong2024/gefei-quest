"""从教程和同一份清单定义生成可直接离线打开的页面。"""
import json
from html import escape
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
OVERVIEW = 'overview.html'
CHECKLIST = 'toolbox/launch-checklist/index.html'
SERVICE = 'services/site-launch-review/index.html'
CHECKS = json.loads((ROOT / 'data/public/v1/launch-checklist.json').read_text())['items']
GUIDES = ['choose-keyword', 'publish-static', 'check-launch']


def write(path, content):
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
            body.append('<p>' + escape(line) + '</p>')
    return escape(lines[0][2:]), escape(lines[1]), '\n'.join(body)


def sections(prefix='', current='', in_app=False, mobile=False):
    icons = {
        'home': 'M2 10l10-8 10 8 M5 9v12h5v-6h4v6h5V9',
        'learn': 'M12 5v16 M12 5c-3-2-6-3-10-2v15c4-1 7 0 10 3 3-3 6-4 10-3V3c-4-1-7 0-10 2',
        'check': 'M8 4H5v17h14V4h-3 M8 2h8v5H8z M8 13l3 3 5-6',
        'work': 'M2 9h20v12H2z M7 9V4h10v5 M2 13h20 M10 13v2h4v-2',
        'more': 'M4 12h.01 M12 12h.01 M20 12h.01',
    }

    def icon(key):
        return f'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="{icons[key]}"/></svg>'
    items = [('home', '首页', '#home'), ('learn', '练站教程', OVERVIEW),
             ('check', '上线清单', CHECKLIST), ('work', '工作台', '#work')]
    links = []
    for key, label, target in items:
        if target.startswith('#'):
            href = target if in_app else prefix + 'app.html' + target
        else:
            href = prefix + target
        selected = ' aria-current="location"' if key == current else ''
        text = icon(key) + f'<span>{label}</span>' if mobile else label
        links.append(f'<a href="{href}" data-section="{key}"{selected}>{text}</a>')
    if not mobile:
        return '<nav class="camp-sections" aria-label="练站营栏目"><div>' + ''.join(links) + '</div></nav>'
    app = '' if in_app else prefix + 'app.html'
    extras = [('start', '新手引导'), ('path', '学习路线'), ('war', '实施日程'),
              ('war-rank', '每日赚钱榜'), ('me', '我的记录')]
    menu = ''.join(f'<a href="{app}#{key}">{label}</a>' for key, label in extras)
    more = '<details class="camp-more"><summary>' + icon('more') + '<span>更多</span></summary><div>' + menu + '</div></details>'
    return '<nav id="bottom-bar" class="camp-mobile" aria-label="手机栏目">' + ''.join(links) + more + '</nav>'


def page(path, title, description, body, scripts=()):
    prefix = '../' * len(Path(path).parent.parts)
    def nav(target, label):
        current = ''
        if path == target:
            current = ' aria-current="page"'
        elif target == 'guides/index.html' and path.startswith('guides/'):
            current = ' aria-current="location"'
        return f'<a href="{prefix}{target}"{current}>{label}</a>'
    current = 'check' if path in (CHECKLIST, SERVICE) else 'learn'
    links = sections(prefix, current)
    bottom = sections(prefix, current, mobile=True)
    js = ''.join(f'<script defer src="{prefix}js/{name}.js"></script>' for name in ('theme',*scripts,'public'))
    themes = '<details class="public-theme"><summary>换风格</summary><div role="group" aria-label="站点风格">' + ''.join(
        f'<button type="button" data-theme-set="{key}" aria-pressed="false">{label}</button>'
        for key, label in [('ink', '水墨纸'), ('ocean', '海岸青'), ('pixel', '像素暖沙')]
    ) + '</div></details>'
    theme_init = """<script>try{const t=localStorage.getItem('gefei-theme');if(['ink','ocean','pixel'].includes(t))document.documentElement.dataset.theme=t}catch{}</script>"""
    write(path, f'''<!doctype html>
<html lang="zh-CN" data-theme="ink"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#fafaf8">
<title>{title} · 出海小站练站营</title><meta name="description" content="{description}"><meta property="og:title" content="{title}"><meta property="og:description" content="{description}">
{theme_init}<link rel="icon" href="{prefix}assets/logo.svg"><link rel="stylesheet" href="{prefix}css/public.css"><link rel="stylesheet" href="{prefix}css/sections.css">{js}</head>
<body data-page="{path}" data-root="{prefix}"><a class="skip" href="#main">跳到正文</a>
<header><div class="wrap bar"><a class="brand" href="{prefix}index.html"><img src="{prefix}assets/icon-192.png" width="34" height="34" alt="">出海小站练站营</a>{themes}</div></header>{links}
<main id="main" class="wrap">{body.replace('@root/', prefix)}</main>
<footer><div class="wrap bar"><span>出海小站练站营</span><div>{nav('app.html#lib','资源库')}{nav('app.html#war-rank','每日榜单')}{nav(SERVICE,'上线诊断')}</div></div></footer>{bottom}</body></html>''')


def action(path, label):
    return f'<a class="button" href="@root/{path}">{label} <span aria-hidden="true">→</span></a>'


def guide_rows():
    rows = []
    for slug, category in zip(GUIDES, ['选词', '部署', '验收']):
        title, summary, _ = content('guides', slug)
        rows.append(f'<a class="row" href="@root/guides/{slug}/index.html"><small>{category}</small><div><h3>{title}</h3><p>{summary}</p></div><b aria-hidden="true">↗</b></a>')
    return ''.join(rows)


hero = f'''<section class="hero"><div class="hero-copy"><h1>把你的第一个<br><em>工具小站</em>发到网上</h1>
<p>从一个能在本机运行的页面开始，逐项检查部署、搜索收录和访问统计。</p>
<div class="actions">{action(CHECKLIST,'打开上线清单')}<a href="#tutorials">从选词开始 ↓</a></div></div>
<figure class="feature"><img data-art="hero-voyage" src="@root/assets/art/hero-voyage.webp" width="1280" height="720" alt="水墨插画：载着电脑的帆船驶向海上日出"><figcaption class="feature-foot"><span>练站营 · 从第一个工具出发</span></figcaption></figure></section>'''
below = f'''<div class="columns"><section id="tutorials"><h2>从哪一步开始？</h2>{guide_rows()}</section>
<aside><h2>我的练站工作台</h2><p>从上次停下的地方，继续选词、生成页面、记录站点和复盘。</p><a href="@root/app.html#work">查看我的站点 →</a><hr><a href="@root/app.html#war-kit">生成站点 ZIP ↗</a></aside></div>'''
# 根入口是原版练站营，app.html 继续兼容已经发出的工作台链接。
shell = (ROOT / 'app.html').read_text(encoding='utf-8')
for slot, mobile in [('camp-sections', False), ('camp-mobile', True)]:
    start, end = f'<!-- {slot} -->', f'<!-- /{slot} -->'
    before, tail = shell.split(start)
    _, after = tail.split(end)
    shell = before + start + sections(current='home', in_app=True, mobile=mobile) + end + after
write('app.html', shell)
write('index.html', shell)
page(OVERVIEW,'工具小站实战指南','用教程、真实工具和六项检查发布你的第一个工具小站。',hero+below)
page('guides/index.html','建站教程','从选词、部署到上线验收的三篇操作教程。','<section class="reading"><h1>建站教程</h1>'+guide_rows()+'</section>')

for slug, target, label in zip(GUIDES,['app.html#war-keywords','app.html#war-kit',CHECKLIST],['打开选词练习板','打开页面生成器','使用上线清单']):
    title, desc, text = content('guides',slug)
    page(f'guides/{slug}/index.html',title,desc,f'<article class="reading"><a href="@root/guides/index.html">← 建站教程</a><h1>{title}</h1><p class="intro">{desc}</p>{text}<div class="actions">{action(target,label)}</div></article>')

notes = {'https':'用另一台设备打开完整网址，再刷新一次。','tags':'打开页面源码，对照浏览器标签与正文主标题。','stats':'做一次测试访问，在所用统计服务中找到记录。','gsc':'在对应资源里确认站点所有权。','sitemap':'在站长工具中记录提交地址与处理状态。','trust':'从首页点开关于、隐私说明和联系入口。'}
rows = ''.join('<label class="task"><input type="checkbox" disabled value="{}"><span><strong>{}</strong><small>{}</small></span></label>'.format(c['id'],escape(c['t']),notes[c['id']]) for c in CHECKS)
write('js/launch-checks.js', '// 由 tools/build-public.py 从清单 JSON 生成。\nwindow.QuestLaunchChecks = '+json.dumps(CHECKS,ensure_ascii=False,indent=2)+';\n')
page(CHECKLIST,'上线清单','六项可操作、可打印的上线检查。',f'''<section class="reading"><h1>上线清单</h1><p class="intro">按实际结果勾选。进度保存在本机，可回到站一实操助手继续。</p><p id="count" aria-live="polite"></p><progress id="progress" max="6" value="0"></progress><div id="tasks">{rows}</div><p id="next" role="status"></p><div class="actions"><button id="print" type="button">打印 / 保存 PDF</button><a href="@root/app.html#war-kit">站一实操助手 ↗</a></div><hr><h2>有一项始终过不去？</h2><a href="@root/{SERVICE}">查看上线诊断样例 →</a></section>''',('save','data','progress','achievements','quest','stats','launch-checks'))
page(SERVICE,'工具小站上线诊断','查看工具小站的验收报告样例和自查步骤。','''<section class="reading"><h1>工具小站上线诊断</h1><p class="intro">已有原型？参考下面的诊断样例，写清哪里卡住、怎么验证、先改哪一项。</p>
<details open><summary>查看诊断报告样例</summary><p>例如，首页能打开，但从手机直接访问教程页却显示 404。先记录出错的网址，再核对发布目录，修复后从新标签页重新访问。交付时列出证据、优先处理的三项问题及复查方法。</p></details>
<h2>先做一次自查</h2><p>线上预约暂未开放。你可以用上线清单记录发现的问题和复查结果。</p><p><a href="@root/toolbox/launch-checklist/index.html">打开上线清单 →</a></p>
<p id="lead-preview-note" hidden>本地测试表单：请只使用示例信息。</p><form id="lead" hidden><label>项目网址<input type="url" name="projectUrl" placeholder="https://example.com" required maxlength="500"></label><label>遇到的问题<textarea name="question" required maxlength="1000" rows="3" placeholder="例如，部署后子页面刷新时打不开"></textarea></label><label>联系方式<input name="contact" required maxlength="120" placeholder="测试邮箱或微信号"></label><button type="submit">提交测试预约</button><p role="status" id="receipt"></p></form></section>''')
