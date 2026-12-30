# 出海小站练站营

## 免费版发布

默认运行 `python3 tools/build-public.py` 会更新 Pages 根目录页面和 sitemap.xml，不包含预约表单。部署前保留 main 上的最新日更数据。核对页面清单与生产地址，更新 sw.js 的数字版号，再运行 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-public.py`。若要打包纯静态目录，使用 `python3 tools/build-release.py --out /private/tmp/gefei-new-release`（指定不存在的输出目录）。
本机预约测试前可执行 `python3 tools/build-public.py --local-preview`，本机表单回归请设置 `GEFEI_LOCAL_PREVIEW=1`。测试后务必重新运行默认构建。业务邮箱未配置时只开放免费自查，不提供收款。本站事件仅保存在浏览器本机。

Pages 部署完成后，在相同版本的工作区运行 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-live.py`。它会用独立的浏览器存档检查[线上生成器](https://yuanqingsong2024.github.io/gefei-quest/app.html#war-kit)、静态与私有服务端导出、下载后的 JSON 工具和主要文件内容。遇到文件差异时，先核对 Pages 构建提交和最新的榜单数据，避免用旧快照覆盖日更。

## 页面生成器稳定版

生成器与项目建页共用配置检查。纯工具可以下载静态包。开启管理后台或自动验单后请用私有服务端 ZIP，按 README.txt 设置运行环境，在解压目录运行 `node --env-file=.env server.mjs --check`。通过后再启动服务并进行沙盒验收。检查不连接平台，不证明域名或商户已经可用。

- 在项目中记录上线地址或从清单新建站点时，请填写实际访问过的公开页面网址。示例域名、本机地址、IP 地址和含账号密码的网址无法登记。登记保留子目录和文件名，允许记录仍需修复 HTTPS 的 HTTP 页面。检查只在本机进行，不能证明外网可访问或搜索引擎已收录。原有记录不自动修改。

## 图片站 Pixel Ferry

- [Google 资源创建、验证和事件定义](docs/pixel-ferry-google.md)说明如何在 Pixel Ferry 接入 Search Console 和 GA4。原站保留已验证的公开标识，同款新项目默认留空。教程可直接跳到相关工具。访客同意统计后，可分工具观察教程引流、成功处理、首次下载点击和重复下载。

[已部署的图片站](https://yuanqingsong2024.github.io/gefei-quest/image-tools/)提供[图片压缩](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-compressor/)、[格式转换](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-converter/)、[尺寸调整](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-resizer/)、[裁剪](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-cropper/)、[旋转与镜像](https://yuanqingsong2024.github.io/gefei-quest/image-tools/rotate-image/)和[图片转 PDF](https://yuanqingsong2024.github.io/gefei-quest/image-tools/jpg-to-pdf/)。六项工具在浏览器里运行，输入图片不会传到站点。尺寸调整支持[同时指定像素和 KB 上限](https://yuanqingsong2024.github.io/gefei-quest/image-tools/resize-image-to-20kb-or-50kb/)，无法满足限制时保留指定的尺寸并提示调整。支持静态 JPEG、PNG 和 WebP，单个文件不超过 25 MB。WebP 输出取决于浏览器支持。图片转 PDF 支持 1 至 12 张图片，合计不超过 60 MB，支持排序、移除和分批添加。按页转为 JPEG，长边最多 2480 像素，不包含 OCR 识别。输出上限为 1600 万像素，单边不超过 8192 像素。

1. 在[页面生成器](https://yuanqingsong2024.github.io/gefei-quest/app.html#war-kit)点击「用同款建站」。首次会在当前浏览器建立独立项目，以后点「继续编辑图片站」即可。生成器不会自动导入或修改公网文件。
2. 填入实际部署目录。这个站使用 `https://yuanqingsong2024.github.io/gefei-quest/image-tools/`。从 GitHub 仓库链接推算的默认 Pages 地址只到仓库根目录，有子目录时需要补全。为其他站建站时改用自己的实际地址。
3. 预览首页、六个工具页和七篇教程，下载上线 ZIP。更新本项目时仅替换 `image-tools/` 下的站点文件，保留练站营主站。发布后访问工具页并试下载，核对[图片站地图](https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.xml)与[纯文本地图](https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.txt)，再在项目里确认上线。教程另外提供 [RSS 订阅](https://yuanqingsong2024.github.io/gefei-quest/image-tools/guides.xml)。子目录内的 robots.txt 无法替代域名根目录的配置。
4. Pixel Ferry 只在访客同意后加载 GA4，广告、联盟和收款仍关闭。以后需要变现时，在项目「网站变现」中填写已获授权的链接或广告配置并核对披露说明，按托管商及平台要求重新部署。需要后台验单或会员管理时请改用私有服务端，私有包不可上传到公开仓库。

维护时运行 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py`，检查默认模板能否复现已提交的免费站点。添加 `--out` 和新的输出目录可另存导出结果，添加 `--live` 可只读验收已发布的免费站。仅检查正式站地图与静态链接时可用 `--maps-only`，检查不依赖本地页面版本。若已自行定制页面，请先比较差异再更新，避免覆盖定制稿。

## 新版网站本地预览

双击根目录的 `index.html` 进入新版练站营首页，保留水墨纸、海岸青和像素暖沙；公开教程和上线清单总入口位于 `overview.html`。文件模式中的预约仅生成模拟回执；浏览器可能把不同文件的存档隔离。要验证清单和工作台共用进度，或体验预约入库，macOS 可双击 `本地预览.command`，也可在项目目录运行 `python3 tools/preview-local.py --open`。默认地址为 `http://127.0.0.1:8765/`；退出服务按 Ctrl+C。本地 SQLite 数据文件位于启动时打印的临时目录，只用示例资料测试。

首页和工作台在脚本加载完成前会提供静态首屏和公开版入口；若脚本被浏览器拦截，也能先打开教程和清单，无需清除历史存档。

修改 `content/` 的文章、`data/public/v1/launch-checklist.json` 或练站营页面壳 `app.html` 后，运行 `python3 tools/build-public.py`，同步公开 HTML、根入口 `index.html` 和离线清单。工作台入口为 `app.html#work`；旧书签如 `index.html#war-kit` 也可继续使用。线上诊断页只展示自查样例；测试预约表单只在本机可用，不提交线上个人资料。

工作台的场景提示和下一步入口由 `js/workspace-ui.js` 管理，页面路由仍由 `js/nav.js` 定义。运行 `python3 tools/check-public.py` 可验证 390/1440px 工作台全路由、390px 公开页、旧链接、存档同步和断网恢复（需 Python Playwright 及 Chromium）。设置 `GEFEI_SHOTS` 可同时生成代表页面的桌面和手机截图。


本地单页轻 RPG：把哥飞公开的「挖词 → 上站 → SEO → 变现 → 放大」拆成可勾选关卡。  
**勾选 = 你承认线下这步已经做完**（游戏不能替你建站）。

## 开发完成状态

**T01–T83 关闭**；**Phase 6 首页枢纽**已上线。总览：[`docs/MASTER-STATUS.md`](./docs/MASTER-STATUS.md) · 清单：[`TASKS.md`](./TASKS.md)

## 站点结构（Phase 8 · 唯一名称表 `js/nav.js` SITE_NAV）

| 栏目 | 路由 | 内容 |
|---|---|---|
| 练站营首页 | `index.html#home` 或 `app.html#home` | 六个栏目、五步路线、资源分类、手册、FAQ |
| 公开教程与清单 | `overview.html` | 教程、上线清单和工作台入口 |
| 学习路线 | `#path`（关卡地图）· `#path-quests`（任务清单） | 六个章节依次解锁，勾选即线下完成 |
| 实战作战室 | `#war` `#war-s2` `#war-s3` `#war-m` `#war-x` · `#war-kit` · `#war-keywords` | 站一 / 站二 / 站三 / 变现 / 放大，每站 Day1–7；站一实操助手；选词练习板 |
| 资源库 | `#lib`、`#lib-tools` `#lib-hosting` `#lib-monetize` `#lib-paths` `#lib-xianyu` `#lib-tips` `#lib-peers` | 筛选 + 搜索 |
| 手册与模板 | `#guides`、`#guide-<文档名>` | 5 份手册、2 个单页模板、笔记；文档在站内渲染成页面 |
| 每周补给 | `#weekly` | 每周知识卡，领取 +XP |
| 我的进度 | `#me` · `#me-sites` | 等级/统计、成就墙、偏好、导出/导入/重置存档；我的站点台账 |
| 开发者文档（页脚） | `#dev`、`#dev-<文档名>` | 路线图、任务表、测试记录 |

旧链接永久兼容：`#map` `#quest` `#ship` `#ach` `#settings` `#resources` `#war-s1`、`resources.html#tools` 等自动跳到新路由。
修改 `docs/*.md` 后运行 `python3 tools/build-guides.py` 重新生成 `js/guides-data.js`（file:// 打开也能看手册）。
测试：`node tools/site-check.js http://localhost:8765/ [截图目录]`（路由 / 旧 hash / 链接检查 / 控制台错误）。

周一知识补给 Bot：**未启用**（各 Phase 明确跳过；需你说「恢复周一补给」后再开）。

## Phase 9 · 实操工具（`docs/PHASE9-TOOLS.md`）

- **站一实操助手** `#war-kit`：填主词/介绍/域名/邮箱 → 实时预览 title/description/h1 与规则 → 下载 ZIP（index.html + robots.txt + sitemap.xml，零依赖自写 ZIP）→ 上线自查表（部分项同步勾任务 q-s1-02~05）。存 `save.kit`。
- **选词练习板** `#war-keywords`：候选词 + SERP 观察，启发式评分（公式页内可见）、快捷链、排序筛选、星标、设为站一主词/站二目标词、CSV。存 `save.keywords`。
- **我的站点台账** `#me-sites`：站点 + 月度曝光/点击/收入，汇总卡、SVG 折线、CSV；首页进度快照显示。存 `save.sites`。
- 全部只存本机浏览器；旧存档自动补字段。

## 首页枢纽

打开 [`index.html`](./index.html) 进入新版练站营首页，仍串起地图 / 作战室五站 / 资源库（羊毛+闲鱼）/ Starter / 手册 / MASTER 与 Phase 文档。公开教程与清单的入口为 [`overview.html`](./overview.html)。

## 资源库

分类浏览免费工具、托管、变现、可试路径、闲鱼·非实物、技巧与同路人方法：顶栏「资源库」（`#lib`）。

## Phase 2（已完成）

[`docs/PHASE2-ROADMAP.md`](./docs/PHASE2-ROADMAP.md) · [`docs/PHASE2-DESIGN.md`](./docs/PHASE2-DESIGN.md) · `TASKS.md` T46–T60

- **站一作战室** + [`starters/station-one/`](./starters/station-one/) + [`docs/station-one-playbook.md`](./docs/station-one-playbook.md)

## Phase 3（已完成）

[`docs/PHASE3-ROADMAP.md`](./docs/PHASE3-ROADMAP.md) · [`docs/PHASE3-DESIGN.md`](./docs/PHASE3-DESIGN.md) · `TASKS.md` T61–T68

- **作战室双站**：站一 | 站二（站二灰锁至站一 Boss；`#war-s2`）
- **站二 Starter**：[`starters/station-two/`](./starters/station-two/)（一词着陆 → GH/CF Pages）
- **站二手册**：[`docs/station-two-playbook.md`](./docs/station-two-playbook.md)

## Phase 4（已完成）

[`docs/PHASE4-ROADMAP.md`](./docs/PHASE4-ROADMAP.md) · [`docs/PHASE4-DESIGN.md`](./docs/PHASE4-DESIGN.md) · `TASKS.md` T69–T76

- **作战室四站**：站一 | 站二 | 站三 | 变现（`#war-s3` / `#war-m`）
- **灰锁**：站三 ← 站二 Boss；变现 ← 站三 Boss
- **手册**（无厚 Starter）：[`docs/station-three-playbook.md`](./docs/station-three-playbook.md) · [`docs/monetize-playbook.md`](./docs/monetize-playbook.md)
- **周一知识补给 Bot 例行**：仍暂停；**需你明确说「恢复周一补给」后再开**

## Phase 5（已完成）

[`docs/PHASE5-ROADMAP.md`](./docs/PHASE5-ROADMAP.md) · [`docs/PHASE5-DESIGN.md`](./docs/PHASE5-DESIGN.md) · `TASKS.md` T77–T83

- **作战室五站**：站一 | 站二 | 站三 | 变现 | 放大（`#war-x`）
- **灰锁**：放大 ← 变现港 Boss（`q-m-boss`）
- **手册**（无厚 Starter）：[`docs/scale-playbook.md`](./docs/scale-playbook.md)
- **周一知识补给 Bot 例行**：仍暂停；**需你明确说「恢复周一补给」后再开**

## 如何打开


1. 用浏览器打开本目录下的 [`index.html`](./index.html)（双击或拖进 Chrome / Edge / Safari / Firefox）。
2. 无需安装、无需账号、无需联网即可打卡（点外链时才需要网）。
3. 建议用同一浏览器；清站点数据会丢进度。

也可在本目录起一个静态服务，例如：

```bash
cd gefei-quest
python3 -m http.server 8765
# 浏览器访问 http://127.0.0.1:8765/
```

## 怎么玩

| Tab | 作用 |
|-----|------|
| **首页** | 内容总目录：实战 / 羊毛资源 / 模板手册 / 文档入口卡片。默认页。 |
| **地图** | 六座岛：序章 → 站一 → 站二 → 站三 → 变现港 → 放大。点已解锁岛进任务。 |
| **作战室** | 站一 / 站二 / 站三 / 变现 / 放大固定 Day1–7；灰锁递进；勾选与任务板同源。 |
| **任务** | 勾选完成；展开看「动作 / 工具 / 标准 / 坑」。Boss 通关解锁下一岛。 |
| **每周补给** | 每周知识卡；领取 +5 XP（每张一次）。 |
| **成就** | 至少 10 枚徽章，解锁条件见卡片。 |
| **我的进度** | 统计、成就墙、静音（默认开）、体力（默认关）、减少动态、导出/导入/重置存档。 |

等级只改称号，**不锁关卡内容**。取消勾选会撤回 XP；若因此破坏通关，下一岛会重新上锁。

## 进度存在哪

- `localStorage` 键名：`gefei-quest-save-v1`
- 仅本机本浏览器；换设备/无痕/清缓存会丢
- 重置：我的进度 → 重置存档 → 输入「重置」确认
- 有进度且超过 14 天没导出时，工作台和我的进度会提醒备份（`lastBackupAt` / `backupSnoozeUntil`，只追加字段）

## 离线与安装（Service Worker）

根目录 `sw.js` 只在 `http:` / `https:` 注册（`file://` 双击打开不会注册，也不会报错）。

缓存名是 `gefei-quest-v` + `sw.js` 顶部的 **`CACHE_VERSION`**（当前从 1 起）。**每次发布请把 `CACHE_VERSION` 加 1**，再部署。新的 Service Worker 安装后会自动 `skipWaiting`，页面在 `controllerchange` 时刷新一次；也会删掉旧的 `gefei-quest-*` 缓存。

策略（保证 GitHub Pages 的更新下次打开就能看到）：

- 导航、`*.html`、`*.json`（含 `daily.json`、`data/*.json`）、`manifest.webmanifest`、同源 `*.js` / `*.css`：**网络优先**，失败才用缓存。因此即使还没点「刷新」，下一次加载也会拿到新脚本和数据。
- 图片、字体：缓存优先。版本号加 1 后，这些资源会随新缓存重新预缓存。
- 只缓存同源 **GET** 且 **status === 200** 的响应。跨域接口（GitHub、Google、AI、Datamuse、Wikipedia、HN）不进缓存。
- 首次在线打开公开页或工作台，会预缓存主要页面；离线时目录入口和对应的 `index.html` 共用页面缓存。未缓存的页面显示离线提示，不回退成首页。
- 安装时预缓存用 `cache: 'reload'`，避开浏览器自己的 HTTP 缓存。

自动化测试（Playwright 里 `navigator.webdriver` 为真）默认**不注册** Service Worker，避免它控制同一浏览器上下文里后面的请求。`tools/site-check.js` 的 P19c 会先写入 `localStorage['gefei-quest-sw-test']='1'` 再注册，单独验证离线和更新。

## 周更（知识补给）怎么更新

- 数据在 `js/data.js` 的 `WEEKLY_UPDATES` 数组里追加条目即可（见 `docs/weekly-template.md`）。
- **只追加内容，禁止清空或覆盖用户存档。**
- 由 Grok Bot 做「每周一知识补给」例行：**当前为暂停状态**；需你明确说「恢复周一补给」后再开。无新料则保持安静。

## 相关文档

- `DESIGN-SPEC.md` — 详细设计规格
- `docs/PHASE2-ROADMAP.md` — Phase 2 路线图
- `docs/PHASE3-ROADMAP.md` — Phase 3 路线图
- `docs/PHASE4-ROADMAP.md` — Phase 4 路线图
- `docs/PHASE5-ROADMAP.md` — Phase 5 路线图
- `docs/PHASE2-DESIGN.md` / `docs/PHASE3-DESIGN.md` / `docs/PHASE4-DESIGN.md` / `docs/PHASE5-DESIGN.md` — 界面设计
- `TASKS.md` — 开发任务清单（含 T46+ / T61+ / T69+ / T77+）
- `TESTLOG.md` — 自测记录
- 学习方案：`../gefei-seo-playbook.html`
- 同路人调研：`docs/peer-methods.md`
- 可试渠道/羊毛（含**闲鱼·非实物**）：`docs/channels-and-tips.md`
- 公开文入口：https://new.web.cafe/tutorial/ww4r3rsllv

## 诚实声明

- 不收益承诺；案例收入 ≠ 你的收入。
- 不复刻付费社群生意；只整理公开方法与可执行清单。
- 不做账号 / 云同步 / 排行榜（MVP）。

## Phase 7 · 首页与视觉
原 Phase 7 落地页仍可从默认首页和 `app.html#home` 访问：五步路线、功能卡、进度快照、资源入口、手册、FAQ。旧 hash（`#war`、`#map`…）继续直达相应面板。资源：`assets/`（图标、主题插画和背景）、`manifest.webmanifest`。

## 更新日志与 daily.json
新增更新：在 `js/changelog.js` 最前面加一条（id 递增），然后运行 `node tools/build-daily.js` 生成 `daily.json`，再运行 `python3 tools/build-guides.py`。

## 每日赚钱榜发布（给「赚钱榜雷达」agent）
1. 准备一个 JSON 文件（格式见 `data/rank-sample.json`）：
   `{ "date": "YYYY-MM-DD", "items": [ 10 × { rank, name, type, cost, difficulty(1–5), fit, why, steps[], risk, source_url, tags[], sources: [{ title, url, publisher, published, kind, checked }], resell? } ] }`
   - 每条至少 1 个来源；`kind` 为 `official` | `media` | `community`；`url` 必须是 http(s)。
   - `source_url` = `sources[0].url`（旧字段保留）。只有旧 `source_url`、没有 `sources` 时脚本会按域名自动补一条并警告，请下次写全 `sources`。
   - `published` 为 `YYYY-MM-DD` 或 `''`（不知道就留空，不要编）；`checked` 由脚本填当天（Asia/Shanghai）。
   - `type` 可用：羊毛、副业、闲鱼非实物、出海小站、工具活动、出海新词、开发者羊毛、奖金赛/悬赏、平台激励、联盟营销、案例拆解、数字产品/接单。
   - 可选 `resell`（没有这个字段的条目照常通过）。有则必须是对象：
     `{ "product": "卖什么", "buyers": "卖给谁", "expires": "YYYY-MM-DD" 或 "" }`
     - `product`：可在闲鱼卖的原创攻略 / 清单 / 模板（非空字符串）。
     - `buyers`：谁会买（非空字符串）。
     - `expires`：到期下架日，`YYYY-MM-DD` 或 `''`（还没写就留空）。必须是合法日期，`2026-13-40`、`10/30` 这类会被拒绝。
     - 只卖原创整理的攻略，不卖账号、券码或代领。格式示例见 `data/rank-sample.json` 的羊毛条目。
   只收合法渠道；脚本会拒绝含盗版、账号买卖、游戏币点卡、代写、刷量的条目，以及没有来源 / 非法 url / 非法 kind / 不合法 `resell` 的条目。
   `data/rank-sample.json` 的条目名都以【示例】开头，用来展示格式（可以多于 10 条）。对这个文件运行脚本只会校验，不会覆盖线上榜单。正式一天仍然正好 10 条。
2. 发布：`node tools/publish-rank.js /path/to/rank.json --check-urls`
   - 校验结构，`--check-urls` 要求每条来源 url 返回 200
   - 写 `data/rank.json`、`data/rank-history/<date>.json`、`data/rank-history/index.json`、`js/rank-data.js`（近 14 天内嵌，file:// 可用）
   - 在 `js/changelog.js` 加/替换当天「每日赚钱榜」条目，重建 `daily.json`（含 `rank.top3`）
   - 加 `--no-changelog` 可不写更新日志
3. 推送：`git add -A && git commit -m "rank: YYYY-MM-DD" && git push`，约 1 分钟后 GitHub Pages 生效：`#war-rank`、`data/rank.json`、`daily.json`。


## 工具发掘发布（给「工具发掘大师」agent）
频道：`#war-tools`（导航「赚钱 → 工具发掘」）。**无需 webhook**；推 JSON 到 `main` 即可。

1. 按 `data/github-finds/README.md` 写当天 JSON：
   - 顶层：`date`、`updated`（建议 ISO8601+08:00）、`weekday`（`weekday`|`weekend`）、`items[]`
   - 每条：`id`、`rank`、`name`、`category`（`项目`|`生活`）、`summary`、`why`、`url`；可选 `repo`、`stars`、`tags`、`steps`、`risk`、`sources[{title,url}]`
   - 工作日典型 3 项目 + 2 生活；周末典型 3 生活。正式数据不要带 `sample` /「【样例】」。
2. 发布：`node tools/publish-github-finds.js /path/to/day.json`
   - 校验后写入 `data/github-finds/<date>.json`、`latest.json`，扫描目录重建 `index.json`（`dates` newest-first，只含真实存在的 `YYYY-MM-DD.json`），并同步 `js/github-finds-data.js` 内嵌兜底
3. 推送：`git add data/github-finds/YYYY-MM-DD.json data/github-finds/latest.json data/github-finds/index.json js/github-finds-data.js && git commit -m "github-finds YYYY-MM-DD" && git push origin HEAD:main`
4. 约 1 分钟后打开 `#war-tools` 强刷核对。不承诺收益。

## 分支与协作流程（2026-10-17 起）
- `main`：GitHub Pages 线上分支。「赚钱榜雷达」agent 继续直接推送榜单数据到 main。
- `develop`：所有功能开发先提交到这里（代码由 Grok Build CLI 编写，执行 agent 负责规划、评审、测试）。
- 发布：develop 评审通过（site-check 0 fails、390px、file://、截图）→ `git pull --rebase` → 合并到 main → 推送 → 验证线上。每轮开始前先把 main 合回 develop，带上最新榜单数据。
- 路线图：`docs/PHASE19-ROADMAP.md`
