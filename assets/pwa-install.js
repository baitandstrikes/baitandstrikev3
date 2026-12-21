(() => {
  'use strict';
  let installPrompt = null;

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
  });

  function guideType() {
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return 'installed';
    const ua = navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    return 'desktop';
  }

  function showGuide(dialog) {
    const type = guideType();
    dialog.querySelectorAll('[data-install-guide]').forEach(item => {
      item.hidden = item.dataset.installGuide !== type;
    });
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('dialog-open');
  }

  document.addEventListener('click', async event => {
    const link = event.target instanceof Element ? event.target.closest('[data-install-app]') : null;
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const dialog = document.getElementById('BnsInstallDialog');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    event.preventDefault();
    const header = link.closest('[data-header]');
    header?.classList.remove('menu-open');
    header?.querySelectorAll('[data-menu-toggle]').forEach(button => button.setAttribute('aria-expanded', 'false'));

    if (installPrompt && guideType() !== 'installed') {
      const prompt = installPrompt;
      installPrompt = null;
      try {
        await prompt.prompt();
        await prompt.userChoice;
        return;
      } catch {
        showGuide(dialog);
        return;
      }
    }
    showGuide(dialog);
  });

  document.addEventListener('close', event => {
    if (event.target.id === 'BnsInstallDialog') {
      document.body.classList.toggle('dialog-open', Boolean(document.querySelector('dialog[open]')));
    }
  }, true);
})();
