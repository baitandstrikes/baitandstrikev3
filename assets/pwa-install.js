(() => {
  'use strict';
  let installPrompt = window.bnsDeferredInstall || null;
  let installed = false;

  function guideType() {
    if (installed || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) return 'installed';
    const ua = navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    return /Android/i.test(ua) ? 'android' : 'desktop';
  }

  function updateInstallButton() {
    const button = document.querySelector('[data-install-now]');
    if (button) button.hidden = !installPrompt || guideType() === 'installed';
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    updateInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = null;
    window.bnsDeferredInstall = null;
    updateInstallButton();
    const dialog = document.getElementById('BnsInstallDialog');
    if (dialog?.open) dialog.close();
  });

  function showGuide(dialog) {
    const type = guideType();
    dialog.querySelectorAll('[data-install-guide]').forEach(item => {
      item.hidden = item.dataset.installGuide !== type;
    });
    updateInstallButton();
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('dialog-open');
  }

  function promptInstall(dialog) {
    if (!installPrompt || guideType() === 'installed') return false;
    const prompt = installPrompt;
    installPrompt = null;
    window.bnsDeferredInstall = null;
    updateInstallButton();
    try {
      const result = prompt.prompt();
      Promise.resolve(result).then(() => prompt.userChoice).catch(() => showGuide(dialog));
    } catch {
      showGuide(dialog);
    }
    return true;
  }

  document.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const trigger = event.target.closest('[data-install-app], [data-install-now]');
    if (!trigger) return;
    const dialog = document.getElementById('BnsInstallDialog');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    event.preventDefault();
    const header = trigger.closest('[data-header]');
    header?.classList.remove('menu-open');
    header?.querySelectorAll('[data-menu-toggle]').forEach(button => button.setAttribute('aria-expanded', 'false'));
    if (!promptInstall(dialog)) showGuide(dialog);
  }, true);

  document.addEventListener('close', event => {
    if (event.target.id === 'BnsInstallDialog') {
      document.body.classList.toggle('dialog-open', Boolean(document.querySelector('dialog[open]')));
    }
  }, true);
})();
