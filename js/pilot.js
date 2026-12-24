// 试走记录只供当前浏览器复盘，不发请求，不把点击、复制或测试表单算作成交。
(function () {
  const page = document.body.dataset.page || 'index.html';
  const campaign = new URLSearchParams(location.search).get('utm_source');
  const channels = ['community', 'article', 'direct', 'other'];
  let source = {page, channel:campaign === null ? 'direct' :
    (channels.includes(campaign) ? campaign : 'other')};
  try {
    const first = JSON.parse(sessionStorage.getItem('public-source'));
    if (campaign === null && first?.page && channels.includes(first.channel)) {
      source = {page:first.page, channel:first.channel};
    }
    sessionStorage.setItem('public-source', JSON.stringify(source));
  } catch { /* 禁用存储时仍能阅读和使用工具 */ }

  function record(event) {
    try {
      const events = JSON.parse(localStorage.getItem('public-preview-events') || '[]');
      events.push({event, page, source, at:new Date().toISOString()});
      localStorage.setItem('public-preview-events', JSON.stringify(events.slice(-500)));
    } catch { /* 不阻塞用户操作 */ }
  }
  window.QuestPilot = {source, record};
  if (!document.body.dataset.page) {
    if (!location.hash || location.hash === '#home') record('home_view');
  } else if (page === 'cases/index.html') record('case_index_view');
  else if (/^(guides|cases)\/.+\/index/.test(page)) record('article_view');
  else if (page.startsWith('toolbox/') && !page.includes('launch-checklist')) record('tool_view');
  else if (page.startsWith('services/')) record('review_view');

  const outline = document.querySelector('#inquiry-outline');
  if (!outline) return;
  const copy = document.querySelector('#copy-outline');
  const status = document.querySelector('#outline-status');
  const channel = {community:'社群', article:'文章'}[source.channel];
  if (channel) outline.value += '\n来源（选填）：' + channel;
  copy.hidden = false;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(outline.value);
      status.textContent = '提纲已复制。请在本机填写，尚未发送或下单。';
      record('outline_copy');
    } catch {
      outline.focus();
      outline.select();
      status.textContent = '提纲已选中，请手动复制。尚未发送或下单。';
    }
  };
  document.querySelector('.contact-address')?.addEventListener('click', () => record('contact_click'));
})();
