// 上线登记可记录待修复 HTTPS 的站点，正式导出仍要求 HTTPS 部署目录。
(function (global) {
  function publicHost(host) {
    return host.length <= 253 && !/(^|\.)(example\.(com|net|org)|example|local|localhost|invalid|test)$/i.test(host) &&
      /\.(?:[a-z]{2,63}|xn--[a-z\d-]+)$/i.test(host) &&
      host.split('.').every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label));
  }

  function publishedPage(value) {
    const raw = String(value || '').trim();
    if (!/^https?:\/\/[^/]/i.test(raw) || /[\\\s]/.test(raw)) return null;
    try {
      const url = new URL(raw);
      return !url.username && !url.password && publicHost(url.hostname) && !/^(www\.)?github\.com$/i.test(url.hostname) ? url : null;
    } catch {
      return null;
    }
  }

  global.QuestSiteUrl = {
    publicHost,
    publishedPage,
    message: '请填写实际部署的 HTTP 或 HTTPS 公开网址。不能使用 GitHub 仓库、示例域名、本机地址、IP 地址或含账号密码的网址。'
  };
})(window);
