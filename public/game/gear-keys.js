(() => {
  'use strict';

  // Each silhouette is drawn on the same 32-pixel item grid.
  const items = {
    explore: `
      <path fill="#384738" d="M1 10h3V9h3V8h3V7h2v1h3v1h3v1h2V9h3V8h3V7h4v18h-3v1h-3v1h-3v1h-3v-1h-3v-1h-3v-1h-2v1H7v1H4v1H1z"/>
      <path fill="#b3c983" d="M3 12h3v-1h3v-1h2v13H9v1H6v1H3z"/>
      <path fill="#86a572" d="M11 10h2v1h3v1h3v13h-2v-1h-3v-1h-3z"/>
      <path fill="#dbe1a0" d="M19 12h2v-1h3v-1h4v13h-2v1h-3v1h-4z"/>
      <path fill="#55876c" d="M4 14h2v-2h1v2h2v2H4zm17 5h2v-2h1v2h2v2h-5z"/>
      <path fill="#77b4b5" d="M10 11h2v4h2v2h2v3h3v2h-4v-3h-3v-3h-2z"/>
      <path fill="#fff0af" d="M3 21h3v-2h3v-2h3v1h3v1h5v-2h4v-2h4v2h-3v2h-4v2h-7v-1h-4v1H7v2H3z"/>
      <path fill="#5c3b37" d="M20 2h6v1h2v2h1v6h-2v3h-2v3h-3v-3h-2v-3h-2V5h1V3h1z"/>
      <path fill="#df6455" d="M21 4h4v1h2v5h-2v3h-1v2h-1v-3h-2v-2h-1V5h1z"/>
      <path fill="#fff5c9" d="M22 5h3v3h-3z"/>`,
    footprints: `
      <path fill="#62755b" d="M23 3h3v1h1v4h-1v1h-3V8h-1V5h1zm0 7h3v2h-3zm5 2h2v1h1v3h-1v1h-2v-1h-1v-3h1zm-1 6h3v2h-3z"/>
      <path fill="#453d34" d="M6 6h10v2h2v8h2v2h4v1h3v2h2v6h-2v1h-2v1H4v-1H2V17h2V8h2z"/>
      <path fill="#537962" d="M7 8h7v2h2v4H6v-4h1z"/>
      <path fill="#a6b78d" d="M7 8h7v2H7z"/>
      <path fill="#b97e46" d="M6 13h9v3h2v2h2v2h4v1h3v2h-3v1H5v-6h1z"/>
      <path fill="#d99e61" d="M6 14h5v2H8v5H5v-3h1zm12 6h4v1h3v2h-6v-1h-1z"/>
      <path fill="#7b5139" d="M10 14h3v2h2v2h2v2h1v2h-3v-2h-2v-2h-3z"/>
      <path fill="#f6cf83" d="M11 13h4v2h-4zm2 4h4v2h-4z"/>
      <path fill="#564b3c" d="M4 22h9v1h13v-1h1v4h-3v1H4z"/>
      <path fill="#e4c394" d="M4 23h7v1h14v1H11v-1H4z"/>
      <path fill="#313d36" d="M5 26h4v2H5zm7 1h4v2h-4zm8 0h4v2h-4z"/>`,
    publish: `
      <path fill="#584736" d="M2 10h20v1h3v15h-1v2H2v-1H1v-1H0V12h2z"/>
      <path fill="#e4bd82" d="M2 12h21v13H2z"/>
      <path fill="#fff0c6" d="M2 12h21v2h-3v2h-3v2h-3v2h-4v-2H7v-2H4v-2H2z"/>
      <path fill="#ab744c" d="M2 14h2v2h3v2h3v2h4v-2h3v-2h3v-2h3v2h-2v2h-3v2h-3v2H9v-2H6v-2H3v-2H2zm0 9h3v-2h2v2H5v2H2zm17-2h2v2h2v2h-2v-2h-2z"/>
      <path fill="#b64f47" d="M4 12h5v4H5v-1H4z"/><path fill="#ffbc9c" d="M5 13h2v1H5z"/>
      <path fill="#473e31" d="M24 2h4v1h2v2h1v3h-2v2h-2v2h-2v2h-2v2h-2v2h-2v2h-3v1h-4v-4h1v-3h2v-2h2v-2h2V8h2V6h2V4h1z"/>
      <path fill="#e9a740" d="M23 6h2v2h2v1h-2v2h-2v2h-2v2h-2v2h-2v-2h-2v-1h2v-2h2v-2h2V8h2z"/>
      <path fill="#ffdc73" d="M23 7h2v1h-2v2h-2v2h-2v2h-2v1h-1v-2h2v-2h2V9h2V7z"/>
      <path fill="#ffe4b0" d="M15 15h2v2h2v1h-3v1h-2v-2h1z"/>
      <path fill="#dd8274" d="M25 4h2v1h2v2h-1v1h-2V6h-2V5h1z"/>
      <path fill="#9aa9a3" d="M24 5h1v1h1v1h1v1h-1v1h-1V8h-1V7h-1V6h1z"/>
      <path fill="#774b38" d="M23 19h6v2h2v7h-2v2h-7v-2h-2v-7h3z"/>
      <path fill="#bc5346" d="M23 21h6v7h-7v-6h1z"/>
      <path fill="#fff2c3" d="M25 21h2v2h2v2h-2v2h-2v-2h-2v-2h2z"/>`,
    profile: `
      <path fill="#354e4a" d="M8 1h4v2h1v2h2v2h2V5h2V3h1V1h4v4h-2v3h-2v2h-2v4h-5v-4h-2V8H9V5H8z"/>
      <path fill="#6fada2" d="M9 2h2v2h1v2h2v2h2v2h-2V9h-2V7h-2V4H9zm12 0h2v2h-2v3h-2v2h-2v1h-1V8h2V6h2V4h1z"/>
      <path fill="#494734" d="M4 11h10V9h5v2h8v1h2v15h-1v2H4v-1H2V13h2z"/>
      <path fill="#fae4af" d="M4 13h23v13H4z"/>
      <path fill="#86a496" d="M4 13h23v3H4z"/>
      <path fill="#c6af7f" d="M4 25h23v2H4z"/>
      <path fill="#455754" d="M14 11h4v3h-4z"/><path fill="#d6cfb5" d="M15 11h2v1h-2z"/>
      <path fill="#c5dcd0" d="M6 17h8v8H6z"/>
      <path fill="#775031" d="M8 17h4v1h1v2H8z"/><path fill="#d9a578" d="M9 19h3v3H9z"/>
      <path fill="#47766d" d="M8 22h4v1h1v2H7v-2h1z"/>
      <path fill="#6f795f" d="M16 18h9v2h-9z"/><path fill="#a48e66" d="M16 22h6v1h-6zm0 2h4v1h-4z"/>
      <path fill="#ba5e48" d="M24 24h2v2h-2z"/>`
  };

  function itemIcon(name) {
    return `<svg class="gear-art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${items[name]}</svg>`;
  }

  window.installCampusKeys = function installCampusKeys() {
    const dock = document.querySelector('.bottom-nav');
    if (!dock || dock.classList.contains('gear-dock')) return;
    dock.classList.add('gear-dock');

    const updateCurrent = button => {
      if (button.classList.contains('active')) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    };
    const observer = new MutationObserver(records => {
      for (const record of records) updateCurrent(record.target);
    });
    for (const button of dock.querySelectorAll('[data-nav]')) {
      const icon = button.querySelector('[data-icon]');
      if (!icon || !Object.hasOwn(items, button.dataset.nav)) continue;
      icon.innerHTML = itemIcon(button.dataset.nav);
      updateCurrent(button);
      observer.observe(button, { attributes: true, attributeFilter: ['class'] });
    }

    const floatingIcon = document.querySelector('#floating-plus');
    if (floatingIcon) {
      floatingIcon.innerHTML = itemIcon('publish');
      floatingIcon.closest('button').classList.add('gear-letter');
    }
  };
})();
