(() => {
  'use strict';
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest('[data-balance-open]');
    const dialog = document.getElementById('BnsBalanceGuide');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    if (trigger) dialog.showModal();
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
})();
