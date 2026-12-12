'use strict';

window.openCampusBooth = function ({ current, header, showModal, save, cancel }) {
  const options = window.CampusModel.avatarOptions;
  const sprite = window.CampusLooks.sprite;
  const draft = { ...current };
  const objects = {
    none: '<path fill="#8e8573" d="M5 11h14v2H5z"/>',
    book: '<path fill="#55453c" d="M3 3h15v2h3v16H5v-2H3z"/><path fill="#d06e4d" d="M5 5h12v12H5z"/><path fill="#f4ca82" d="M8 5h2v12H8zm-2 13h13v1H6z"/><path fill="#fff0bd" d="M12 8h4v2h-4z"/>',
    camera: '<path fill="#3a4243" d="M2 8h5V5h6v3h7v1h2v11H2z"/><path fill="#d4b888" d="M4 9h15v3H4z"/><path fill="#709a93" d="M11 11h5v1h2v5h-2v1h-5v-1H9v-5h2z"/><path fill="#344654" d="M12 13h3v3h-3z"/><path fill="#fff1b6" d="M5 10h3v2H5z"/>',
    leaf: '<path fill="#506346" d="M2 6h5V4h4v2h3V4h6v2h2v5h-2v2h-3v2h-5v2h-2v3H8v-4H6v-3H4v-3H2z"/><path fill="#d7ae4f" d="M4 7h5V6h2v3h3V7h5v3h-2v2h-4v2H9v-2H7v-2H5z"/>'
  };
  const objectIcon = id => '<svg viewBox="0 0 24 24" aria-hidden="true" shape-rendering="crispEdges">' + objects[id] + '</svg>';
  function choices(group) {
    return Object.entries(options[group]).map(([id, label]) => {
      let image = '';
      if (group === 'look') image = '<span class="film-frame">' + sprite({ look: id, tone: draft.tone, item: 'none' }) + '</span>';
      if (group === 'tone') image = '<i class="tone-chip tone-' + id + '" aria-hidden="true"></i>';
      if (group === 'item') image = objectIcon(id);
      return '<button type="button" data-' + group + '="' + id + '" aria-pressed="' + (draft[group] === id) + '">' + image + '<span>' + label + '</span></button>';
    }).join('');
  }
  showModal(header + `<div class="modal-body booth-body">
    <figure class="booth-proof" aria-label="校园证件照预览"><div class="booth-screen" id="booth-preview">
      <span class="crop tl"></span><span class="crop tr"></span><span class="crop bl"></span><span class="crop br"></span>
      <div class="booth-character"></div></div>
      <figcaption><span>校园探索证</span><strong id="booth-caption"></strong></figcaption></figure>
    <div class="booth-controls">
      <fieldset><legend>挑一张造型试片</legend><div class="booth-film">${choices('look')}</div></fieldset>
      <fieldset><legend>肤色</legend><div class="booth-tones">${choices('tone')}</div></fieldset>
      <fieldset><legend>手持物</legend><div class="booth-items">${choices('item')}</div></fieldset>
    </div></div><footer class="booth-footer"><button type="button" data-cancel-booth>取消</button>
      <button type="button" class="booth-shutter" data-shutter><i aria-hidden="true"></i>拍下并使用</button></footer>`, 'booth', 'booth-card');
  const card = document.querySelector('.booth-card');
  const preview = card.querySelector('#booth-preview');
  function renderPreview(pose) {
    preview.dataset.backdrop = draft.look;
    preview.querySelector('.booth-character').innerHTML = sprite(draft, pose);
    card.querySelector('#booth-caption').textContent = options.look[draft.look];
  }
  renderPreview('idle');
  let printing = false;
  card.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-cancel-booth')) { cancel(); return; }
    if (printing) return;
    if (button.hasAttribute('data-shutter')) {
      printing = true;
      renderPreview('wave');
      card.classList.add('printing');
      button.disabled = true;
      const finish = () => { if (card.isConnected) save(draft); };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
      else window.setTimeout(finish, 390);
      return;
    }
    for (const group of Object.keys(options)) {
      const id = button.dataset[group];
      if (!id) continue;
      draft[group] = id;
      card.querySelectorAll('[data-' + group + ']').forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      if (group === 'tone') card.querySelectorAll('[data-look]').forEach(option => {
        option.querySelector('.film-frame').innerHTML = sprite({ look: option.dataset.look, tone: id, item: 'none' });
      });
      renderPreview('idle');
      break;
    }
  });
};
