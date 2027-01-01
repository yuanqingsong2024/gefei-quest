# Pixel Ferry 的 Google 接入与验收

## 当前状态

[Pixel Ferry](https://yuanqingsong2024.github.io/gefei-quest/image-tools/) 采用 GitHub Pages 子目录。首页、[图片压缩](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-compressor/)、[图片转换](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-converter/)、[尺寸调整](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-resizer/)、[裁剪](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-cropper/)、[旋转与镜像](https://yuanqingsong2024.github.io/gefei-quest/image-tools/rotate-image/)和[图片转 PDF](https://yuanqingsong2024.github.io/gefei-quest/image-tools/jpg-to-pdf/)及七篇教程都有独立规范网址和结构化数据。站点免费，广告和收款保持关闭。已验证正式站网址前缀，GA4 只在访客同意后加载。使用同款模板创建的新项目不继承本站标识。

## 地图与收录

[XML 地图](https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.xml)和[纯文本地图](https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.txt)共享同一份规范地址清单。文本版按 [Google 支持的格式](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)每行列出一个绝对网址。图片站不再把导出日期当作所有页面的修改日期。旧 XML 入口继续可用。

教程提供 [RSS 2.0 订阅源](https://yuanqingsong2024.github.io/gefei-quest/image-tools/guides.xml)，各页通过普通链接和 head 中的 alternate 链接指向该文件。订阅源只覆盖教程。它可以单独提交给 Google，原有完整地图仍需保留。三者的发现数量不可相加。不要用重复提交来测试是否恢复。

单独运行 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py --maps-only` 可检查已上线版本。脚本以正式站地图为准，检查响应码、重定向、内容类型、XML 命名空间、重复网址、主站和两份子站地图的覆盖范围，以及页面原始 HTML 的规范网址和首页往返链接。每个子页还需至少一个来自其他子页的可抓取链接。它不会执行页面脚本或写入访问统计。检查也会报告域名根目录是否声明图片站 XML 地址。主机启用该声明后，可追加 `--require-root-sitemap`，在声明缺失、指向其他网站或误写路径时返回失败。出现非空 Disallow 时，应按 Googlebot 对应分组与路径单独核实。

### 子目录的地图入口

在页面生成器的「流量与搜索」中展开「子目录网站如何让 Google 找到地图」，核实域名根目录和完整地图声明。Google 从[域名根目录](https://yuanqingsong2024.github.io/robots.txt)读取规则。仅在有该域名管理权限且未声明时，向根目录的 robots.txt 追加下面一行，保留所有现有规则和其他项目声明。

```text
Sitemap: https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.xml
```

[Google 的抓取规则](https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt)说明根文件返回 404 时默认没有抓取限制。子目录内的 robots.txt 不控制主机。根目录的声明能提供一个[额外发现入口](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)，无法保证 Google 在某个时间读取或收录页面。不管理根目录时保留已验证前缀下的 Search Console 提交。

若 Search Console 显示无法抓取，核对该资源的完整子目录前缀、地图 URL、最终响应与返回内容。在「网址检查」对文件执行实际网址测试，查看「网页抓取」，并单独检查网页的「网址已收录到 Google」状态。记录两种地图各自的读取时间和发现数，两者包含相同页面，不能相加。若正式站与 Google 实际网址测试均可访问而地图报告仍失败，记录两次检查日期和地图详情中的具体错误，留待 Google 重试。不要删除旧资源、修改其他项目的域名根目录或重复提交相同文件。地图发现页数、网址检查已收录页数、实际搜索展示应各自记录。

## 每日运营检查

每日任务在本机按上海时间 09:00 运行。保留项目目录和登录 Google 后台的 Chrome 访问权限。暂停、休眠、离线或 Google 要求重新登录时，记录未检查的时段与受影响报表。不要用前一日的数值代替缺失记录。

1. 运行 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py --live`。该检查在独立环境阻止第三方请求，测试实际线上文件、两种屏宽和六项图片操作、七篇教程和两种地图。它不会给正式 GA4 发送自测事件。若线上版本与本地不一致，分别检查正式网址返回码、规范网址和地图内容，避免误报服务中断。
2. 在已授权的 [Search Console 站点地图](https://search.google.com/search-console/sitemaps?resource_id=https%3A%2F%2Fyuanqingsong2024.github.io%2Fgefei-quest%2Fimage-tools%2F)确认选中本站子目录。读取地图状态、最后读取时间、已发现页面数。在「网页」和「网址检查」对比地图里的每个规范网址，记录已编入、未编入、原因和上次抓取时间。实际网址测试成功只表示可访问。若地图报告失败，检查原始 XML、域名根目录抓取规则、重定向和内容类型，对照[官方排查步骤](https://support.google.com/webmasters/answer/7451001?hl=zh-Hans)。不要每天重复提交。
3. 在同一资源的「效果」中读取搜索类型为网页的查询及页面。记录最新完整日期，按近七个完整日与前七日比较点击、展示、点击率和平均排名。在已登录的 GA4 选择 Pixel Ferry 和 Pixel Ferry Web，确认衡量 ID 与 `content/pixel-ferry.json` 一致。使用「流量获取」「网页和屏幕」「事件」报告，记录用户、会话、自然搜索、浏览和下表事件。分别标注两种报表的日期与时区。实时数据只作采集检查。数据仍在处理、隐私阈值或权限受限时，写明缺失原因。
4. 按页面比较展示与点击、浏览与成功处理、处理与下载。多次操作按事件计数，做转化分析时使用同一人群和期间的用户数，分母为空或零时不计算。排除已知运营自测，无法分离时标明。报告只存匿名汇总，留在本机，不把私人报表写入发布内容。
5. 未收录先检查可抓取性和规范网址。有展示、排名相近但点击下降时，核对搜索意图和标题。浏览后很少使用时，以真实手机尺寸和用户常见输入复现。下载偏低时检查输出质量、大小和操作提示。修改前记录基线与日期，等待同口径观察期再下结论。搜索联想只说明可能的需求，不代表搜索量。
6. 尺寸调整页与[像素和 KB 教程](https://yuanqingsong2024.github.io/gefei-quest/image-tools/resize-image-to-20kb-or-50kb/)重点关注同时包含 resize 和 KB 的搜索词。按页查看展示、点击和从教程进入工具的访问，结合 tool_use_resize 和 tool_download_resize 评估效果。暂时无法从现有事件区分每个文件大小预设，不从工具合计推算具体用量。
7. 关注 JPG 转 PDF 和[多图合并教程](https://yuanqingsong2024.github.io/gefei-quest/image-tools/combine-jpg-images-into-one-pdf/)的收录与访问。按页统计展示、点击、成功生成和下载事件。不要记录文件名、图片内容和用户输入。
8. 变现前核对隐私、推广披露和移动端操作空间。广告与联盟入口保持关闭。未来获授权后，优先用与工具明确相关、能与下载按钮区分的链接。不得自点广告或推广链接。联盟收入以平台确认结算为准。

## 为其他网站配置 Google

1. 在 [Google Search Console](https://search.google.com/search-console/welcome) 添加「网址前缀」资源，完整填写 `https://yuanqingsong2024.github.io/gefei-quest/image-tools/`，保留末尾斜线。选择「HTML 标记」验证，复制 meta 标签的 content 值。GitHub Pages 子目录适合用这种验证方式。
2. 在 [Google Analytics](https://analytics.google.com/) 创建或选择 Pixel Ferry 专用 GA4 媒体资源，按实际业务选择时区和货币。在「管理 → 数据流 → 网站」添加上述地址，复制以 `G-` 开头的衡量 ID。数字媒体资源 ID 不能作为衡量 ID 使用。若只想记录站内预设事件，可关闭不需要的增强型衡量项目，例如出站点击和表单互动。
3. 只需提供这两个公开值。不要发送 Google 登录密码、私钥、OAuth 密钥、访问令牌或恢复码。若只完成一项，可先单独启用。Search Console 不需要访客同意分析 Cookie 才能读取验证标签。

## 发布后核验

- 部署含验证码的首页后，返回 Search Console 点击「验证」。保留验证标签。验证成功后，在「站点地图」提交 [sitemap.xml](https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.xml)。若输入框已显示网址前缀，只填 `sitemap.xml`。用「网址检查」依次确认全部规范网址，按需申请编入索引。地图已提交、可抓取和已收录是不同状态。
- GitHub Pages 的子目录 robots.txt 不能替代域名根目录规则。不要为了提交地图修改其他项目。收录与排名由搜索引擎决定。
- 用全新浏览器打开工具页。拒绝统计时工具可以正常工作。经用户同意后，再通过一次正常操作核对 GA4 实时报告。以后可以在隐私区域更改选择。不要把运营者自测当作自然访问。

## 事件口径

| 事件 | 记录时点 |
| --- | --- |
| `page_view` | 同意统计后加载页面，采用规范网址 |
| `tool_use_compress` | 图片压缩成功并产生可下载结果 |
| `tool_use_convert` | 格式转换成功并产生可下载结果 |
| `tool_use_resize` | 调整尺寸成功并产生可下载结果 |
| `tool_use_crop` | 裁剪成功并产生可下载结果 |
| `tool_use_rotate` | 旋转或翻转成功并产生可下载结果 |
| `tool_use_pdf` | 图片转 PDF 成功并产生可下载结果 |
| `tool_download_pdf` | 点击下载合并后的 PDF |
| `tool_download_compress` | 点击下载压缩结果 |
| `tool_download_convert` | 点击下载转换结果 |
| `tool_download_resize` | 点击下载调整尺寸后的结果 |
| `tool_download_crop` | 点击下载裁剪结果 |
| `tool_download_rotate` | 点击下载旋转或翻转结果 |
| `tool_first_download_<工具>` | 已同意统计并记录成功处理后，第一次点击这份结果的下载链接。生成下一份结果后重新计算 |
| `guide_open_<工具>` | 在教程正文或按钮中点击前往该工具的链接，按教程路径区分来源 |
| `affiliate_click` | 未来开启联盟推广后，点击已披露的联盟入口 |

工具后缀仅限 `compress`、`convert`、`resize`、`crop`、`rotate`、`pdf`。下载点击不等于文件已成功保存，原 `tool_download_*` 仍累计所有点击。不会补记同意前的处理。教程链接事件只能说明点击意愿，不能证明目标页已打开。

从新版上线后首个完整报告日起，分工具观察**结果首次下载点击率**。筛选同一时段、站点及会话渠道，使用 `tool_first_download_<工具>` 的事件数除以 `tool_use_<工具>` 的事件数。自然搜索单看会话默认渠道组 Organic Search。汇总时先加总次数再相除。缺失、分母为零、跨日点击造成分子大于分母或无法排除自测时标注原因，保留原始计数，不推断转化率。不用旧下载事件回填首次点击。分别在第 3 和第 7 个完整日报表可用时复盘，校对 Search Console 与 GA4 的报告时区及数据延迟。

建议在同一观察期按工具比较查看、成功处理、点击下载这三步的去重用户数。使用站点路径前缀 `/gefei-quest/image-tools/` 排除练站营其他页面。未启用或缺少数据时留空。联盟点击不代表成交或收入，后续以平台核实的结算为准。广告收益与订单也需要各自的真实报表。

## 项目维护

云端无浏览器时可先运行 `node tools/export-pixel-ferry.cjs --check`，检查生成器输出的全部 18 个文件是否与已提交的站点逐字节一致。使用 `node tools/export-pixel-ferry.cjs --out /tmp/pixel-ferry-export` 可导出到尚不存在的目录；不会覆盖现有站点。这不是浏览器验收的替代品，正式发布前仍须运行 `tools/check-image-site.py`。

仓库中 `content/pixel-ferry.json` 只接受 `ga4MeasurementId` 和 `searchConsoleVerification` 两个公开值。留空即关闭。用 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py --out /private/tmp/pixel-ferry-new` 导出到新的空闲路径。核对导出差异后只更新站点目录，保留自定义内容。修改 JSON 本身不会自动上线。发布后用 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py --live` 只读验收。

也可以在生成器的项目中展开「流量与搜索」，填写同样的公开标识并重新导出。其他人的同款新项目默认不继承本站的标识。若以后要将 Google 报表同步至私有管理后台，还需另行配置只读报表授权，不能将其放入静态网站。
