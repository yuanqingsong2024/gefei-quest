# Pixel Ferry 的 Google 接入与验收

## 当前状态

[Pixel Ferry](https://yuanqingsong2024.github.io/gefei-quest/image-tools/) 采用 GitHub Pages 子目录。首页、[图片压缩](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-compressor/)和[图片转换](https://yuanqingsong2024.github.io/gefei-quest/image-tools/image-converter/)有独立规范网址和结构化数据。站点免费，广告和收款保持关闭。默认配置不加载 Google Analytics。

## 站长需要取得的两个公开值

1. 在 [Google Search Console](https://search.google.com/search-console/welcome) 添加「网址前缀」资源，完整填写 `https://yuanqingsong2024.github.io/gefei-quest/image-tools/`，保留末尾斜线。选择「HTML 标记」验证，复制 meta 标签的 content 值。GitHub Pages 子目录适合用这种验证方式。
2. 在 [Google Analytics](https://analytics.google.com/) 创建或选择 Pixel Ferry 专用 GA4 媒体资源，按实际业务选择时区和货币。在「管理 → 数据流 → 网站」添加上述地址，复制以 `G-` 开头的衡量 ID。数字媒体资源 ID 不能作为衡量 ID 使用。若只想记录站内预设事件，可关闭不需要的增强型衡量项目，例如出站点击和表单互动。
3. 只需提供这两个公开值。不要发送 Google 登录密码、私钥、OAuth 密钥、访问令牌或恢复码。若只完成一项，可先单独启用。Search Console 不需要访客同意分析 Cookie 才能读取验证标签。

## 发布后核验

- 部署含验证码的首页后，返回 Search Console 点击「验证」。保留验证标签。验证成功后，在「站点地图」提交 [sitemap.xml](https://yuanqingsong2024.github.io/gefei-quest/image-tools/sitemap.xml)。若输入框已显示网址前缀，只填 `sitemap.xml`。用「网址检查」依次确认三个规范网址，按需申请编入索引。地图已提交、可抓取和已收录是不同状态。
- GitHub Pages 的子目录 robots.txt 不能替代域名根目录规则。不要为了提交地图修改其他项目。收录与排名由搜索引擎决定。
- 用全新浏览器打开工具页。拒绝统计时工具可以正常工作。经用户同意后，再通过一次正常操作核对 GA4 实时报告。以后可以在隐私区域更改选择。不要把运营者自测当作自然访问。

## 事件口径

| 事件 | 记录时点 |
| --- | --- |
| `page_view` | 同意统计后加载页面，采用规范网址 |
| `tool_use_compress` | 图片压缩成功并产生可下载结果 |
| `tool_use_convert` | 格式转换成功并产生可下载结果 |
| `tool_download_compress` | 点击下载压缩结果 |
| `tool_download_convert` | 点击下载转换结果 |
| `affiliate_click` | 未来开启联盟推广后，点击已披露的联盟入口 |

下载点击不等于文件已成功保存，重复点击会多次计数。建议在同一观察期按工具比较查看、成功处理、点击下载这三步的去重用户数。使用站点路径前缀 `/gefei-quest/image-tools/` 排除练站营其他页面。未启用或缺少数据时留空。联盟点击不代表成交或收入，后续以平台核实的结算为准。广告收益与订单也需要各自的真实报表。

## 项目维护

仓库中 `content/pixel-ferry.json` 只接受 `ga4MeasurementId` 和 `searchConsoleVerification` 两个公开值。留空即关闭。用 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py --out /private/tmp/pixel-ferry-new` 导出到新的空闲路径。核对导出差异后只更新站点目录，保留自定义内容。修改 JSON 本身不会自动上线。发布后用 `GEFEI_BROWSER_CHANNEL=chrome python3 tools/check-image-site.py --live` 只读验收。

也可以在生成器的项目中展开「流量与搜索」，填写同样的公开标识并重新导出。其他人的同款新项目默认不继承本站的标识。若以后要将 Google 报表同步至私有管理后台，还需另行配置只读报表授权，不能将其放入静态网站。
