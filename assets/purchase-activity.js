(() => {
  'use strict';
  const panel = document.querySelector('[data-purchase-activity]');
  if (!panel) return;
  const link = panel.querySelector('[data-activity-link]');
  const image = panel.querySelector('[data-activity-image]');
  const title = panel.querySelector('[data-activity-title]');
  const close = panel.querySelector('[data-activity-close]');
  const storageKey = 'bns-purchase-activity-dismissed';
  const countKey = 'bns-purchase-activity-count';
  let dismissed = false;
  let sessionCount = 0;
  try {
    dismissed = sessionStorage.getItem(storageKey) === '1';
    sessionCount = Number(sessionStorage.getItem(countKey)) || 0;
  } catch {}
  if (dismissed || sessionCount >= 3) return;
  let timer;
  let hideTimer;
  let shown = 0;
  let index = 0;
  let items = [];
  function hide() { panel.hidden = true; }
  close.addEventListener('click', () => {
    dismissed = true;
    clearTimeout(timer);
    clearTimeout(hideTimer);
    hide();
    try { sessionStorage.setItem(storageKey, '1'); } catch {}
  });
  function showNext() {
    if (dismissed || shown >= 3 || !items.length) return;
    if (document.hidden || document.querySelector('dialog[open], .site-header.menu-open')) {
      timer = setTimeout(showNext, 10000);
      return;
    }
    const item = items[index++ % items.length];
    link.href = item.url;
    image.src = item.image;
    title.textContent = item.title;
    panel.hidden = false;
    shown++;
    sessionCount++;
    try { sessionStorage.setItem(countKey, String(sessionCount)); } catch {}
    hideTimer = setTimeout(() => {
      hide();
      if (items.length > 1 && shown < 3) timer = setTimeout(showNext, 25000);
    }, 6000);
  }
  async function init() {
    try {
      const endpoint = new URL(panel.dataset.feedUrl);
      if (endpoint.protocol !== 'https:') return;
      const response = await fetch(endpoint, { credentials: 'omit', cache: 'no-cache' });
      if (!response.ok) return;
      const data = await response.json();
      items = (Array.isArray(data.items) ? data.items : []).filter(item =>
        typeof item.title === 'string' && typeof item.url === 'string' &&
        item.url.startsWith('/products/') && item.url.split('/').length === 3 && !/[?#]/.test(item.url) &&
        typeof item.image === 'string' && item.image.startsWith('https://')
      );
      if (items.length) timer = setTimeout(showNext, 12000);
    } catch {}
  }
  init();
})();
