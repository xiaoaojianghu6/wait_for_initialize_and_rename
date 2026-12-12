(function () {
  'use strict';
  const M = window.CampusModel;
  const Q = window.CampusQuests;
  let lastQuest = 'starter';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const app = $('#app');
  const viewport = $('#map-viewport');
  const world = $('#map-world');
  const mapImage = $('#campus-map');
  app.style.setProperty('--campus-art', `url("${mapImage.getAttribute('src')}")`);
  const STORE_KEY = 'hust-explore-preview-v1';
  const W = 1586, H = 992;
  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch (_) { /* An in-memory preview still works. */ }
  let state = saved ? M.deserializeState(saved) : M.createState();
  let selectedPlaceId = null;
  let activeRoute = null;
  let modalKind = null;
  let modalReturnFocus = null;
  let placeReturnFocus = null;
  let draft = null;
  let arrivalReturnToComposer = false;
  let cardData = null;
  let storageWarningShown = false;
  let toastTimer = null;
  const cam = { scale: 1, x: 0, y: 0, cover: 1, min: .3, max: 3, initialized: false };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let cameraFlight = null;
  const framePadding = { left: 0, right: 0, top: 0, bottom: 0 };
  let focusedFootprint = null;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iconPaths = {
    plus: '<path d="M12 4v16M4 12h16"/>', minus: '<path d="M4 12h16"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6z"/>',
    footsteps: '<path d="M7 3c-3 0-3 5-2 7s4 1 4-2S9 3 7 3Zm10 7c-3 0-3 5-2 7s4 1 4-2-1-5-2-5ZM5 14h4v5H5zm10 7h4"/>',
    badge: '<path d="m12 2 3 4 5 1-1 5 1 5-5 1-3 4-3-4-5-1 1-5-1-5 5-1z"/><path d="m8 12 3 3 5-6"/>',
    pin: '<path d="M19 9c0 6-7 12-7 12S5 15 5 9a7 7 0 1 1 14 0Z"/><circle cx="12" cy="9" r="2"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
    fit: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/><path d="m8 8 8 8m0-8-8 8"/>',
    heart: '<path d="M20.8 4.7a5.1 5.1 0 0 0-7.2 0L12 6.3l-1.6-1.6a5.1 5.1 0 0 0-7.2 7.2L12 21l8.8-9.1a5.1 5.1 0 0 0 0-7.2Z"/>',
    crown: '<path d="m3 6 5 4 4-7 4 7 5-4-2 13H5z"/><path d="M6 15h12"/>',
    back: '<path d="m14 5-7 7 7 7M7 12h14"/>',
    direction: '<path d="m21 3-7 18-4-7-7-4zM10 14l6-6"/>',
    sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
    book: '<path d="M12 6C8 3 4 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-2-1-6-1-10 2Zm0 0v15"/><path d="m5 8 4 1m6 0 4-1m-14 4 4 1m6 0 4-1"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6"/>',
    save: '<path d="M4 3h14l3 3v15H3V3Zm3 0v7h10V3M7 21v-8h10v8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    flag: '<path d="M5 22V3h15l-3 5 3 5H5"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>'
  };
  function icon(name, cls = '') { return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${iconPaths[name] || iconPaths.pin}</svg>`; }
  function avatar(seed = '') {
    if (seed === state.currentUser.id) return window.CampusLooks.sprite(state.avatarLook);
    const hue = [...String(seed)].reduce((n, c) => n + c.charCodeAt(0), 0) % 5;
    const shirts = ['#449f9a', '#ee9ba5', '#a393cf', '#dca34e', '#78a88c'];
    return `<svg viewBox="0 0 16 19" aria-hidden="true" style="image-rendering:pixelated" shape-rendering="crispEdges"><path fill="#382d2b" d="M5 0h6v1h2v2h1v2h1v6h-2v2H3v-2H1V5h1V3h1V1h2z"/><path fill="#f4d1ad" d="M4 5h2V4h5v1h2v6h-2v2H5v-2H3V7h1z"/><path fill="#382d2b" d="M5 6h2v2H5zm5 0h2v2h-2z"/><path fill="#ee9a92" d="M4 9h2v1H4zm7 0h2v1h-2z"/><path fill="#a56855" d="M7 10h3v1H7z"/><path fill="${shirts[hue]}" d="M5 13h6v1h2v4H3v-4h2z"/><path fill="#f8deb4" d="M7 13h2v2H7z"/><path fill="#54403b" d="M4 18h3v1H4zm5 0h3v1H9z"/></svg>`;
  }
  function pinSvg(occupied, mine) { return occupied ? `<svg viewBox="0 0 38 44" aria-hidden="true"><path d="M8 2v40" stroke="#61472d" stroke-width="3"/><path d="M9 4h25l-5 10 5 10H9z" fill="${mine ? '#c1c66d' : '#f6c65b'}" stroke="#71512b" stroke-width="2"/><path d="M5 42h9" stroke="#fff4d5" stroke-width="3"/></svg>` : `<svg viewBox="0 0 38 44" aria-hidden="true"><path d="M33 16c0 11-14 25-14 25S5 27 5 16a14 14 0 0 1 28 0Z" fill="#fff5df" stroke="#6c5139" stroke-width="2"/><path d="M29 16c0 8-10 20-10 20S9 24 9 16a10 10 0 0 1 20 0Z" fill="#53adab"/><circle cx="19" cy="15" r="4" fill="#fff8e2"/></svg>`; }
  const badgeEmoji = { library: '📚', museum: '🏛️', park: '🌿', west12: '☀️', east9: '💡', field: '🏃', gym: '🏸', wutong: '☕', lake: '🌊', mountain: '🌳', southgate: '🚩' };
  function mapBackground(place, size = 800) { return `background-image:var(--campus-art);background-size:${size}px auto;background-position:${place.x * 100}% ${place.y * 100}%`; }
  function persist() {
    try { localStorage.setItem(STORE_KEY, M.serializeState(state)); return true; }
    catch (_) { if (!storageWarningShown) { storageWarningShown = true; $('#storage-notice').hidden = false; } return false; }
  }
  function toast(text, kind = '') {
    const item = document.createElement('div');
    item.className = `toast ${kind}`;
    item.textContent = text;
    $('#toast-stack').replaceChildren(item);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => item.remove(), 4200);
  }
  function celebrate(title) {
    toast(`占领成功！解锁「${title}」`, 'gold');
    const colors = ['#fa7c83', '#eac15c', '#3db29c', '#a495cf'];
    $('#celebration').innerHTML = Array.from({ length: 32 }, (_, i) => `<i class="confetti" style="left:${Math.random() * 100}%;background:${colors[i % 4]};--drift:${Math.round(Math.random() * 200 - 100)}px;animation-delay:${Math.random() * .35}s"></i>`).join('');
    setTimeout(() => $('#celebration').replaceChildren(), 2500);
  }
  function today(at) { return new Date(at).toDateString() === new Date().toDateString(); }
  function todayVisits() { return state.visits.filter(v => today(v.at)); }
  function currentPlace() { return M.getPlace(state, state.currentPlaceId); }
  function updateProgress() {
    const count = new Set(todayVisits().map(v => v.placeId)).size;
    $('#quest-progress-label').textContent = `今日到访 ${Math.min(count, 3)} / 3 个地点${count >= 3 ? ' · 今日达成' : ''}`;
    $('#quest-tracker').textContent = Q.trackerText(state, Q.tracked(state, lastQuest));
    $('#quest-progress-fill').style.width = `${Math.min(count / 3, 1) * 100}%`;
    const p = currentPlace();
    const marker = $('#location-marker');
    marker.hidden = !p;
    if (p) { marker.style.left = `${p.x * W}px`; marker.style.top = `${p.y * H}px`; }
  }
  // Small objects left by each place tell students where a story is tucked away.
  const storyTokens = {
    library: ['书签', 'M2 3h11v1h2v9H4v-1H2z', 'M3 4h9v6H3z M4 11h9v1H4z', 'M9 4h2v6l-1-1-1 1z'],
    museum: ['老相机', 'M2 5h3V3h5v2h4v1h1v7H1V6h1z', 'M2 7h12v4H2z M6 4h3v1H6z', 'M7 7h3v1h1v2h-1v1H7v-1H6V8h1z M12 6h1v1h-1z'],
    park: ['树叶', 'M2 12V8h2V6h2V4h4V3h4v5h-1v2h-2v2H8v1H4v2H2v-2H1v-1z', 'M4 10V8h2V6h3V5h3v2h-2v2H7v2H4z', 'M6 9h2V8h2V7h1v2H9v1H7v1H6z'],
    field: ['跑鞋', 'M1 11h2V9h2V5h3v2h2V6h2v3h1v1h2v4H1z', 'M3 11h3V8h2v1h3v1h2v2H3z', 'M2 12h12v1H2z M7 8h1v1H7z M9 9h1v1H9z'],
    wutong: ['咖啡杯', 'M3 5h8v1h3v1h1v3h-1v1h-3v1h-1v1H5v-1H4v-1H3z M2 14h11v1H2z', 'M4 6h6v4H9v1H5v-1H4z M11 7h2v2h-2z', 'M5 1h1v2H5z M8 2h1v2H8z M5 7h1v2H5z'],
    lake: ['纸船', 'M1 9h2V7h2V5h2V3h1v3h2V5h1v3h2v1h2v2h-2v2H4v-1H3v-1H1z', 'M3 9h3V7h1V5h1v4h4v1H9v1H5v-1H3z', 'M5 8h1V7h1v2H5z M9 7h1v2H9z']
  };
  function mapStoryNote(place, story) {
    const token = storyTokens[place.id];
    if (!token || !story) return '';
    const [object, outline, body, detail] = token;
    const title = escape(story.title);
    const liked = state.likedStoryIds.includes(story.id);
    return `<div class="story-anchor note-${place.id}" style="left:${place.x * W}px;top:${place.y * H}px">
      <div class="story-bubble">
        <button class="bubble-main" data-place="${place.id}" data-story="${escape(story.id)}" aria-label="查看${escape(place.name)}的故事：${title}">
          <svg class="note-token" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path class="token-ink" d="${outline}"/><path class="token-fill" d="${body}"/><path class="token-detail" d="${detail}"/></svg>
          <span class="bubble-title">${title}</span>
        </button>
        <button class="bubble-like ${liked ? 'liked' : ''}" data-like="${escape(story.id)}"
          aria-label="${liked ? '取消点赞' : '点赞'}：${title}，${story.likes} 赞" aria-pressed="${liked}">
          ${icon('heart')}<span>${story.likes}</span>
        </button>
        <span class="note-caption" aria-hidden="true">${object} · ${title}</span>
      </div>
    </div>`;
  }
  function renderPins() {
    $('#map-pins').innerHTML = state.places.map(place => {
      const owner = M.getOwner(state, place.id);
      const top = owner || M.getStories(state, place.id)[0];
      const mine = owner?.authorId === state.currentUser.id;
      const stories = mapStoryNote(place, top);
      return `<div class="pin-anchor" style="left:${place.x * W}px;top:${place.y * H}px"><button class="place-pin ${owner ? '' : 'empty'}" data-place="${place.id}" aria-label="探索${escape(place.name)}${owner ? `，占领者${escape(owner.author)}` : '，待占领'}">${pinSvg(!!owner, mine)}${owner ? `<span class="flag-avatar">${mine ? '★' : '♟'}</span>` : ''}</button><span class="pin-label">${escape(place.name)}</span></div>${stories}`;
    }).join('');
    const destination = Q.targetOf(state, Q.tracked(state, lastQuest));
    if (destination) $('#map-pins [data-place="' + destination + '"]')?.closest('.pin-anchor')?.classList.add('quest-destination');
    updateProgress();
  }
  function cameraMetrics() {
    cam.cover = Math.max(viewport.clientWidth / W, viewport.clientHeight / H);
    cam.min = Math.min(viewport.clientWidth / W, viewport.clientHeight / H) * .9;
    cam.max = Math.max(2.5, cam.cover * 3.1);
  }
  function constrainAxis(position, mapSize, viewportSize, nearEdge, farEdge) {
    const gap = viewportSize - mapSize;
    const min = gap >= 0 ? gap / 2 : gap - 35;
    const max = gap >= 0 ? gap / 2 : 35;
    // A flight may pass an edge to frame the landmark. Manual movement can only
    // use the remaining overshoot on that edge, which shrinks on the way back.
    const next = cameraFlight ? position : Math.max(min - framePadding[farEdge], Math.min(max + framePadding[nearEdge], position));
    framePadding[nearEdge] = Math.max(0, next - max);
    framePadding[farEdge] = Math.max(0, min - next);
    return next;
  }
  function applyCamera() {
    cam.scale = Math.max(cam.min, Math.min(cam.max, cam.scale));
    cam.x = constrainAxis(cam.x, W * cam.scale, viewport.clientWidth, 'left', 'right');
    cam.y = constrainAxis(cam.y, H * cam.scale, viewport.clientHeight, 'top', 'bottom');
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.scale})`;
    // Align the unexplored terrain outside the illustration with the same tile inside it.
    viewport.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    viewport.style.backgroundSize = `${240 * cam.scale}px ${160 * cam.scale}px`;
    world.style.setProperty('--inverse-scale', String(1 / cam.scale));
    world.classList.toggle('compact-overview', cam.scale < .48);
    const bubbles = cam.scale >= cam.cover * 1.15;
    if (bubbles !== app.classList.contains('stories-visible')) {
      app.classList.toggle('stories-visible', bubbles);
      $('#discover-stories').innerHTML = bubbles ? '<span>✦</span> 点击气泡，看看同学的故事' : '<span>✦</span> 放大地图，发现故事';
    }
    viewport.setAttribute('data-zoom', cam.scale.toFixed(3));
  }
  function centerAt(x, y, scale, sx = viewport.clientWidth / 2, sy = viewport.clientHeight / 2) {
    cancelFlight();
    framePadding.left = framePadding.right = framePadding.top = framePadding.bottom = 0;
    cam.scale = Math.max(cam.min, Math.min(cam.max, scale));
    cam.x = sx - x * W * cam.scale;
    cam.y = sy - y * H * cam.scale;
    applyCamera();
  }
  function zoomAt(factor, sx = viewport.clientWidth / 2, sy = viewport.clientHeight / 2) {
    cancelFlight();
    const wx = (sx - cam.x) / cam.scale, wy = (sy - cam.y) / cam.scale;
    const next = Math.max(cam.min, Math.min(cam.max, cam.scale * factor));
    cam.x = sx - wx * next;
    cam.y = sy - wy * next;
    cam.scale = next;
    applyCamera();
  }
  function fitMap() { centerAt(.5, .5, cam.min); toast('全校总览 · 放大后可以发现更多故事'); }
  function initializeCamera() {
    cameraMetrics();
    if (!cam.initialized) {
      const mobile = viewport.clientWidth <= 700;
      centerAt(mobile ? .40 : .5, .51, cam.cover);
      cam.initialized = true;
    } else if (cameraFlight) {
      const { place, onArrival } = cameraFlight;
      focusPlace(place, onArrival);
    } else if (selectedPlaceId && !$('#place-sheet').hidden) {
      focusPlace(M.getPlace(state, selectedPlaceId), undefined, true);
    } else applyCamera();
  }
  function markFootprint(id) {
    focusedFootprint?.classList.remove('is-focused');
    focusedFootprint = id ? world.querySelector('[data-footprint="' + CSS.escape(id) + '"]') : null;
    focusedFootprint?.classList.add('is-focused');
  }
  function cancelFlight() {
    if (!cameraFlight) return;
    cancelAnimationFrame(cameraFlight.frame);
    cameraFlight = null;
    app.classList.remove('place-approach');
    markFootprint(selectedPlaceId);
  }
  function focusPlace(place, onArrival, immediate = false) {
    cancelFlight();
    const width = viewport.clientWidth, height = viewport.clientHeight;
    const mobile = width <= 700;
    const aimX = width * (mobile ? .5 : .34);
    const aimY = mobile ? (Math.min(height * .16, 80) + height * .40) / 2 : height * .50;
    const startScale = cam.scale;
    const endScale = Math.min(cam.max, Math.max(startScale, cam.cover * 1.78));
    const startX = cam.x + place.x * W * startScale, startY = cam.y + place.y * H * startScale;
    const distance = Math.hypot(aimX - startX, aimY - startY);
    const duration = Math.min(920, 600 + distance * .21 + Math.log(endScale / startScale) * 65);
    const startTime = performance.now();
    const flight = { place, onArrival, frame: 0 };
    cameraFlight = flight;
    markFootprint(place.id);
    app.classList.add('place-approach');
    function move(progress) {
      const t = progress * progress * (3 - 2 * progress);
      cam.scale = startScale * Math.pow(endScale / startScale, t);
      cam.x = startX + (aimX - startX) * t - place.x * W * cam.scale;
      cam.y = startY + (aimY - startY) * t - place.y * H * cam.scale;
      applyCamera();
      if (progress < 1) {
        flight.frame = requestAnimationFrame(now => {
          if (cameraFlight === flight) move(reducedMotion.matches ? 1 : Math.max(0, Math.min(1, (now - startTime) / duration)));
        });
      } else {
        cameraFlight = null;
        app.classList.remove('place-approach');
        onArrival?.();
      }
    }
    move(immediate || reducedMotion.matches || (distance < 1 && endScale === startScale) ? 1 : 0);
  }
  function renderStory(story, place, owner) {
    const liked = state.likedStoryIds.includes(story.id);
    const own = story.authorId === state.currentUser.id;
    const current = owner?.id === story.id;
    const need = owner ? Math.max(1, owner.likes - story.likes + 1) : 1;
    const photo = story.image ? `<img class="story-photo story-image" src="${escape(story.image)}" alt="${escape(story.title)}的图片" loading="lazy">` : `<div class="story-photo" role="img" aria-label="${escape(place.name)}的像素场景" style="${mapBackground(place, 980)}"></div>`;
    return `<article class="story-card ${own ? 'mine' : ''}" id="story-${escape(story.id)}" data-story-id="${escape(story.id)}"><div class="story-card-head"><span class="mini-avatar">${avatar(story.authorId)}</span><span class="author-name">@${escape(story.author)}</span>${own ? '<span class="own-tag">我的故事</span>' : ''}<time>${today(story.createdAt) ? '今天' : '校园故事'}</time></div><h2>${escape(story.title)}</h2>${photo}<p>${escape(story.body)}</p><div class="story-card-footer"><button class="like-button ${liked ? 'liked' : ''}" data-like="${escape(story.id)}" aria-label="${liked ? '取消点赞' : '点赞'}：${escape(story.title)}" aria-pressed="${liked}">${icon('heart')}<span>${story.likes}</span></button><span class="claim-hint ${current ? 'current' : ''}">${current ? '🚩 当前占领故事' : `再获 ${need} 赞即可占领`}</span></div></article>`;
  }
  function renderPlace(keepScroll = false) {
    const place = M.getPlace(state, selectedPlaceId);
    if (!place) return;
    const sheet = $('#place-sheet');
    const scroll = keepScroll ? $('.sheet-scroll', sheet)?.scrollTop || 0 : 0;
    const owner = M.getOwner(state, place.id);
    const stories = M.getStories(state, place.id);
    const arrived = state.currentPlaceId === place.id;
    const ownerMarkup = owner ? `<div class="owner-banner"><span class="owner-avatar">${avatar(owner.authorId)}</span><div class="owner-info"><small>♛ 当前占领者</small><strong>@${escape(owner.author)}</strong><span class="heart-inline">♥ ${owner.likes}</span></div><span class="pennant">${escape(place.achievement)}</span></div>` : '<div class="empty-owner">这片校园还没有占领者。留下故事，获得第一个赞，就有机会插上你的旗帜。</div>';
    sheet.innerHTML = `<div class="sheet-hero"><div class="sheet-hero-img" style="${mapBackground(place, 1100)}"></div><button class="icon-btn sheet-close" data-close-place aria-label="关闭地点详情">${icon('close')}</button><span class="sheet-category">${badgeEmoji[place.id]} ${escape(place.category)}地点</span></div><div class="sheet-scroll"><div class="place-heading"><div><h1 id="place-title">${escape(place.name)}</h1><p>${icon('pin')}${arrived ? '体验定位 · 已到达' : '华科主校区 · 等你来探索'}</p></div><button class="mini-button" data-route="${place.id}">${icon('direction')}去这里</button></div><p class="place-description">${escape(place.description)}</p>${Q.atPlace(state, place.id)}${ownerMarkup}<div class="story-section-title"><span>这里发生的故事</span><small>${stories.length} 条 · 按获赞排序</small></div>${stories.map(story => renderStory(story, place, owner)).join('') || '<div class="empty-state"><div class="empty-icon">✦</div><h3>故事，从你开始</h3><p>到达这里，留下第一个校园瞬间。</p></div>'}</div><footer class="sheet-footer"><button class="primary-button" data-compose="${place.id}">${icon('crown')}${arrived ? '发布故事，挑战占领' : '我也来挑战'}</button></footer>`;
    if (keepScroll) $('.sheet-scroll', sheet).scrollTop = scroll;
  }
  function openPlace(id, refocus = true, storyId = null) {
    const place = M.getPlace(state, id);
    if (!place) return;
    const trigger = document.activeElement;
    if (trigger.closest('.search-dock')) placeReturnFocus = $('#campus-search');
    else if (trigger !== document.body && trigger !== viewport && !trigger.closest('#place-sheet')) placeReturnFocus = trigger;
    else placeReturnFocus = world.querySelector('.place-pin[data-place="' + CSS.escape(id) + '"]');
    closePlace(false);
    if (trigger.closest('.search-dock')) viewport.focus({ preventScroll: true });
    hideSearch();
    function reveal() {
      selectedPlaceId = id;
      renderPlace();
      $('#place-sheet').hidden = false;
      $('#sheet-backdrop').hidden = false;
      app.classList.add('sheet-open');
      requestAnimationFrame(() => {
        if (selectedPlaceId !== id || modalKind) return;
        if (storyId) $(`#story-${CSS.escape(storyId)}`)?.scrollIntoView({ block: 'nearest' });
        $('[data-close-place]')?.focus({ preventScroll: true });
      });
    }
    if (refocus) focusPlace(place, reveal);
    else reveal();
  }
  function closePlace(restoreFocus = true) {
    cancelFlight();
    selectedPlaceId = null;
    markFootprint(null);
    $('#place-sheet').hidden = true;
    $('#sheet-backdrop').hidden = true;
    app.classList.remove('sheet-open');
    if (restoreFocus) (placeReturnFocus?.isConnected ? placeReturnFocus : $('#brand-home')).focus({ preventScroll: true });
  }
  function handleLike(button) {
    const id = button.dataset.like;
    const container = button.closest('#map-pins, #place-sheet');
    try {
      const result = M.toggleLike(state, id);
      persist();
      renderPins();
      if (selectedPlaceId) renderPlace(true);
      const restoredButton = $(`[data-like="${CSS.escape(id)}"]`, container)
        || $(`.place-pin[data-place="${CSS.escape(result.story.placeId)}"]`, container);
      restoredButton?.focus({ preventScroll: true });
      if (result.achievement) celebrate(result.achievement.title);
      else if (result.owner?.id !== result.previousOwner?.id && result.owner) toast(`地点易主！@${result.owner.author} 成为新占领者`, 'gold');
      else toast(state.likedStoryIds.includes(id) ? '心意已送达，故事又多了一点光。' : '已取消点赞');
    } catch (err) { toast(err.message); }
  }
  function setNav(name = 'explore') { $$('[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === name)); }
  function modalHeader(title) { return `<header class="modal-header"><h1 id="modal-title">${escape(title)}</h1><button class="icon-btn" data-close-modal aria-label="关闭${escape(title)}">${icon('close')}</button></header>`; }
  function showModal(html, kind, extraClass = '') {
    cancelFlight();
    const layer = $('#modal-layer');
    const focusedId = kind === modalKind && layer.contains(document.activeElement) ? document.activeElement.id : '';
    if (!modalKind) modalReturnFocus = document.activeElement;
    modalKind = kind;
    layer.innerHTML = `<section class="modal-card pixel-panel ${extraClass}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">${html}</section>`;
    layer.hidden = false;
    app.classList.add('modal-open');
    $('#map-viewport').setAttribute('aria-hidden', 'true');
    const focusTarget = (focusedId && $(`#${CSS.escape(focusedId)}`, layer)) || $('[data-close-modal]', layer);
    requestAnimationFrame(() => focusTarget?.focus({ preventScroll: true }));
  }
  function closeModal(force = false) {
    if (!force && modalKind === 'booth') { returnToPortrait(); return; }
    if (!force && modalKind === 'arrival' && arrivalReturnToComposer) { arrivalReturnToComposer = false; renderComposer(); return; }
    modalKind = null;
    $('#modal-layer').hidden = true;
    $('#modal-layer').replaceChildren();
    app.classList.remove('modal-open');
    $('#map-viewport').removeAttribute('aria-hidden');
    setNav();
    (modalReturnFocus?.isConnected ? modalReturnFocus : $('#brand-home')).focus({ preventScroll: true });
  }
  function openComposer(placeId) {
    placeId = placeId || state.currentPlaceId || selectedPlaceId || 'library';
    if (!draft || draft.placeId !== placeId) draft = { placeId, title: '', body: '', image: '' };
    setNav('publish');
    renderComposer();
  }
  function renderComposer() {
    const place = M.getPlace(state, draft?.placeId) || state.places[0];
    const arrived = state.currentPlaceId === place.id;
    const locationOptions = state.places.map(p => `<option value="${p.id}" ${p.id === place.id ? 'selected' : ''}>${escape(p.name)}</option>`).join('');
    showModal(`${modalHeader('发布故事')}<div class="modal-body"><form id="compose-form"><div class="form-row"><label for="compose-place">故事发生在哪里</label><select id="compose-place" name="placeId">${locationOptions}</select></div><div class="location-confirm">${icon('pin')}<div class="location-text"><strong>${escape(place.name)}</strong><small class="${arrived ? 'arrived' : ''}">${arrived ? '✓ 体验定位成功 · 已到达' : '到达这个地点后，才能发布故事'}</small></div><button type="button" class="mini-button" data-arrive="${place.id}" data-return-compose="true">${arrived ? '重新到访' : '体验到访'}</button></div><div class="form-row"><label for="story-title">给这一刻起个名字</label><input id="story-title" name="title" type="text" maxlength="32" placeholder="今天也在图书馆偷偷升级" value="${escape(draft.title)}" required><div class="field-count"><span id="title-count">${draft.title.length}</span> / 32</div></div><div class="form-row"><label for="story-body">你的校园故事</label><textarea id="story-body" name="body" maxlength="500" placeholder="分享这里发生的事、发现的好去处，或一个想记住的瞬间…" required>${escape(draft.body)}</textarea><div class="field-count"><span id="body-count">${draft.body.length}</span> / 500</div></div><div class="form-row"><label>留下一张照片 <span style="font-weight:400;color:#998465">（可选）</span></label><div class="upload-row">${draft.image ? `<div class="upload-preview"><img src="${escape(draft.image)}" alt="待发布的故事图片"><button type="button" class="remove-image" data-remove-image aria-label="移除图片">${icon('close')}</button></div>` : ''}<label class="upload-tile">${icon('plus')}<span>添加图片</span><input id="story-image" type="file" accept="image/png,image/jpeg,image/webp" aria-label="添加故事图片"></label></div></div><div class="form-hint">${icon('info')}<span>单条故事获赞超过当前第一名，即可占领地点。每个人对同一条故事可点赞一次，也可取消。</span></div><p class="form-error" id="compose-error" role="alert"></p></form></div><footer class="modal-footer"><button class="primary-button" id="publish-story" type="submit" form="compose-form" ${arrived ? '' : 'disabled'}>${icon('direction')}发布故事</button></footer>`, 'compose', 'compose-card');
  }
  function openArrival(placeId, returnToComposer = false) {
    const place = M.getPlace(state, placeId);
    if (!place) return;
    arrivalReturnToComposer = returnToComposer;
    showModal(`${modalHeader('到访体验')}<div class="modal-body"><div class="arrival-map" style="${mapBackground(place, 1000)}"><span class="arrival-pin">${icon('pin')}</span></div><h2 class="journal-heading" style="font-size:22px">抵达${escape(place.name)}</h2><div class="info-prose"><p>留下一个到访记录，再分享发生在这里的故事。</p><p>当前是交互原型，<strong>此操作会模拟你已到达这个地点</strong>，不会获取真实位置，也不会开启后台定位。</p></div></div><footer class="modal-footer"><button class="primary-button" data-confirm-arrival="${place.id}">${icon('check')}体验到达这里</button></footer>`, 'arrival', 'narrow');
  }
  function confirmArrival(placeId) {
    try {
      const previous = M.questIds.map(id => M.getQuest(state, id).step);
      M.visitPlace(state, placeId, activeRoute?.placeId === placeId ? 'navigation-demo' : 'demo');
      const place = M.getPlace(state, placeId);
      activeRoute = null;
      renderRoute();
      persist();
      renderPins();
      if (selectedPlaceId) renderPlace(true);
      if (arrivalReturnToComposer && draft) { arrivalReturnToComposer = false; renderComposer(); }
      else { closeModal(true); openPlace(placeId); }
      const advanced = M.questIds.find((id, i) => M.getQuest(state, id).step > previous[i]);
      const next = advanced && Q.trackerText(state, advanced);
      toast(next || `已记录到访：${place.name}。现在可以留下故事了！`, 'success');
    } catch (err) { toast(err.message); }
  }
  async function readUpload(file) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { $('#compose-error').textContent = '请选择 JPG、PNG 或 WebP 图片。'; return; }
    if (file.size > 12 * 1024 * 1024) { $('#compose-error').textContent = '这张图片有些大，请选择 12MB 以内的图片。'; return; }
    try {
      const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = data; });
      const canvas = document.createElement('canvas');
      const ratio = Math.min(1, 960 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio));
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff8eb'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encoded = canvas.toDataURL('image/jpeg', .78);
      if (encoded.length > 1200000) throw new Error('图片内容较多，请换一张更小的图片。');
      if (!draft || modalKind !== 'compose') return;
      draft.image = encoded;
      renderComposer();
    } catch (err) { if ($('#compose-error')) $('#compose-error').textContent = err.message || '图片读取失败，请换一张图片试试。'; }
  }
  function submitStory(event) {
    event.preventDefault();
    if (!draft) return;
    draft.title = $('#story-title').value; draft.body = $('#story-body').value;
    try {
      const result = M.publishStory(state, draft);
      const id = draft.placeId;
      const stored = persist();
      draft = null;
      closeModal(true);
      renderPins();
      openPlace(id, true, result.story.id);
      const rewardReady = id === 'park' && M.getQuest(state, 'observer').phase === 'ready';
      toast(stored ? (rewardReady ? '手记已发布，回委托板领取林下手记章！' : '故事发布成功！你的校园瞬间已留在地图上。') : '故事已发布，但当前浏览器未能保存，请保留本页。', 'success');
    } catch (err) { $('#compose-error').textContent = err.message; }
  }
  function startRoute(placeId) {
    const place = M.getPlace(state, placeId);
    const from = currentPlace() || M.getPlace(state, 'southgate');
    activeRoute = { placeId, fromId: from.id };
    closePlace(false);
    renderRoute();
    centerAt((from.x + place.x) / 2, (from.y + place.y) / 2, Math.max(cam.min * 1.7, cam.cover), viewport.clientWidth * .45, viewport.clientHeight * .45);
    toast('行程已开启。抵达后，点击“体验到达”记录足迹。');
  }
  function renderRoute() {
    const card = $('#route-card');
    app.classList.toggle('route-active', !!activeRoute);
    card.hidden = !activeRoute;
    if (!activeRoute) { $('#route-layer').innerHTML = ''; return; }
    const place = M.getPlace(state, activeRoute.placeId), from = M.getPlace(state, activeRoute.fromId);
    const ax = from.x * W, ay = from.y * H, bx = place.x * W, by = place.y * H;
    const middle = (ay + by) / 2;
    const path = `M${ax},${ay} L${ax},${middle} L${bx},${middle} L${bx},${by}`;
    $('#route-layer').innerHTML = `<path class="route-line-shadow" d="${path}"/><path class="route-line" d="${path}"/>`;
    card.innerHTML = `<button class="icon-btn sheet-close" data-end-route aria-label="结束行程">${icon('close')}</button><span class="route-badge">路线示意 · 到访体验</span><h2>前往 ${escape(place.name)}</h2><p>从${escape(from.name)}出发，去发现一段新故事。此连线仅演示行程，不提供真实道路指引。</p><div class="route-actions"><button class="secondary-button" data-end-route>结束行程</button><button class="primary-button" data-arrive="${place.id}">${icon('pin')}体验到达</button></div>`;
  }
  function openFootprints() {
    setNav('footprints');
    const visits = todayVisits();
    const ownStories = state.stories.filter(s => s.authorId === state.currentUser.id && today(s.createdAt));
    const badges = state.achievements.filter(b => today(b.at));
    const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
    const timeline = visits.length ? `<ol class="timeline">${[...visits].reverse().map(v => { const p = M.getPlace(state, v.placeId); return `<li><button data-timeline-place="${p.id}"><strong>${badgeEmoji[p.id]} ${escape(p.name)}</strong><small>${new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date(v.at))} · 主动到访记录</small></button></li>`; }).join('')}</ol>` : '<div class="empty-state"><div class="empty-icon">✦</div><h3>今天的冒险，还没有开始</h3><p>选一个想去的地点，体验到达后，<br>这里就会留下你的第一枚足迹。</p><button class="secondary-button teal" data-start-library>去图书馆看看</button></div>';
    showModal(`${modalHeader('今日足迹')}<div class="modal-body"><span class="section-eyebrow">${escape(date)}</span><h2 class="journal-heading">把今天，走成一个故事。</h2><p class="journal-subtitle">只收集你主动留下的到访与分享，每个小小瞬间都算数。</p><div class="stats-grid"><div class="stat-box"><b>${visits.length}</b><span>到访地点</span></div><div class="stat-box"><b>${ownStories.length}</b><span>发布故事</span></div><div class="stat-box"><b>${badges.length}</b><span>解锁成就</span></div></div><div class="story-section-title"><span>今天的探索记录</span><small>点开即可回到地图</small></div>${timeline}<p class="small-note">到访来自你主动确认的体验行程，不记录全天轨迹。</p></div><footer class="modal-footer"><button class="primary-button" id="generate-battlecard">${icon('save')}生成今日战绩卡</button></footer>`, 'footprints');
  }
  function openProfile() {
    setNav('profile');
    window.openCampusJournal({
      state, header: modalHeader('我的探索手账'), avatar: avatar('me'), escape, showModal, persist
    });
  }
  function openQuests(id) {
    hideSearch();
    Q.open({
      state, header: modalHeader('校园委托板'), showModal,
      changed(key) { lastQuest = key; persist(); renderPins(); if (selectedPlaceId) renderPlace(true); },
      go(place, key) { lastQuest = key; renderPins(); closeModal(true); openPlace(place); },
      compose(place, key) { lastQuest = key; renderPins(); closeModal(true); openComposer(place); }
    }, id || Q.tracked(state, lastQuest) || lastQuest);
  }
  function returnToPortrait() {
    openProfile();
    requestAnimationFrame(() => $('[data-open-booth]')?.focus({ preventScroll: true }));
  }
  function refreshPortrait() {
    $('#brand-avatar').innerHTML = avatar(state.currentUser.id);
    renderPins();
    if (selectedPlaceId) renderPlace(true);
  }
  function openBooth() {
    window.openCampusBooth({
      current: state.avatarLook, header: modalHeader('校园照相亭'), showModal,
      cancel: returnToPortrait,
      save(choice) {
        M.setAvatarLook(state, choice);
        const stored = persist();
        refreshPortrait();
        returnToPortrait();
        toast(stored ? '新头像已印在你的校园证上' : '本次体验已换上新头像');
      }
    });
  }
  function openInfo() {
    showModal(`${modalHeader('欢迎来到华科探索')}<div class="modal-body info-prose"><p><strong>把校园变成可以探索、可以留下故事的像素世界。</strong></p><ul><li>拖动地图，滚轮或双指缩放，点开建筑上的旗帜和故事气泡。</li><li>在图书馆，为“我的故事”送上一个赞，体验从平票到占领的变化。</li><li>体验到达地点后，可以发布图文。发布本身不会获得占领。</li><li>打开足迹，生成并保存你的今日战绩卡。</li></ul><p>当前是<strong>示例数据的交互预览</strong>。到访和路线均为演示，不获取真实位置；发布、点赞和成就仅保存在当前浏览器。</p><p>地图依据校园资料作艺术化绘制，比例与道路经过简化，不作真实导航使用。</p><p><a href="https://map.hust.edu.cn/" target="_blank" rel="noopener noreferrer">华科官方校园地图</a></p></div><footer class="modal-footer"><button class="primary-button" data-close-modal>开始我的校园冒险</button></footer>`, 'info', 'narrow');
  }
  async function makeBattleCard() {
    try {
      await mapImage.decode();
      const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 1440;
      const c = canvas.getContext('2d');
      c.fillStyle = '#fff3d7'; c.fillRect(0, 0, 1024, 1440);
      c.strokeStyle = '#715032'; c.lineWidth = 9; c.strokeRect(22, 22, 980, 1396); c.lineWidth = 2; c.strokeStyle = '#d6ae71'; c.strokeRect(35, 35, 954, 1370);
      c.fillStyle = '#9c773b'; c.font = '24px "Microsoft YaHei", sans-serif'; c.fillText('HUST · CAMPUS EXPLORER', 65, 97);
      c.fillStyle = '#493424'; c.font = 'bold 68px "Microsoft YaHei", sans-serif'; c.fillText('我的今日战绩', 62, 185);
      c.fillStyle = '#917954'; c.font = '26px "Microsoft YaHei", sans-serif'; c.fillText(new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date()), 66, 239);
      const mx = 60, my = 281, mw = 904, mh = mw * H / W;
      c.imageSmoothingEnabled = false; c.drawImage(mapImage, mx, my, mw, mh);
      const visits = todayVisits(), points = visits.map(v => M.getPlace(state, v.placeId));
      if (points.length > 1) { c.beginPath(); points.forEach((p, i) => { if (i) c.lineTo(mx + p.x * mw, my + p.y * mh); else c.moveTo(mx + p.x * mw, my + p.y * mh); }); c.strokeStyle = '#ff7780'; c.lineWidth = 8; c.setLineDash([12, 10]); c.stroke(); c.setLineDash([]); }
      points.forEach((p, i) => { c.beginPath(); c.arc(mx + p.x * mw, my + p.y * mh, 17, 0, Math.PI * 2); c.fillStyle = '#2aa38e'; c.fill(); c.strokeStyle = '#fff6de'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.fillText(String(i + 1), mx + p.x * mw, my + p.y * mh + 6); });
      c.textAlign = 'left';
      c.fillStyle = '#947a56'; c.font = '20px "Microsoft YaHei", sans-serif'; c.fillText('到访连线示意 · 只收集主动记录的瞬间', 66, 890);
      const stories = state.stories.filter(s => s.authorId === 'me' && today(s.createdAt));
      const badges = state.achievements.filter(b => today(b.at));
      [[visits.length, '到访地点'], [stories.length, '发布故事'], [badges.length, '解锁成就']].forEach((pair, i) => { const x = 70 + i * 303; c.fillStyle = '#fffae9'; c.fillRect(x, 930, 278, 142); c.strokeStyle = '#d8bc8d'; c.lineWidth = 2; c.strokeRect(x, 930, 278, 142); c.fillStyle = '#338e75'; c.textAlign = 'center'; c.font = 'bold 55px sans-serif'; c.fillText(String(pair[0]), x + 139, 999); c.fillStyle = '#886c47'; c.font = '24px "Microsoft YaHei", sans-serif'; c.fillText(pair[1], x + 139, 1042); });
      c.textAlign = 'left'; c.fillStyle = '#493525'; c.font = 'bold 28px "Microsoft YaHei", sans-serif'; c.fillText(points.length ? '今天的校园，被我多认识了一点。' : '下一段校园故事，正在等我出发。', 68, 1153);
      c.fillStyle = '#8a7455'; c.font = '23px "Microsoft YaHei", sans-serif';
      const names = points.map(p => p.name).join(' · ') || '从一个喜欢的地点开始探索吧';
      const lines = []; let line = ''; for (const ch of names) { if (c.measureText(line + ch).width > 860) { lines.push(line); line = ch; } else line += ch; } if (line) lines.push(line);
      lines.slice(0, 3).forEach((text, i) => c.fillText(text, 68, 1208 + i * 36));
      c.fillStyle = '#c77964'; c.fillRect(66, 1341, 892, 2); c.fillStyle = '#70553b'; c.font = 'bold 25px "Microsoft YaHei", sans-serif'; c.fillText('华科探索', 68, 1382); c.textAlign = 'right'; c.font = '18px "Microsoft YaHei", sans-serif'; c.fillText('交互预览 · 由当前浏览器记录生成', 955, 1380);
      cardData = canvas.toDataURL('image/png');
      showModal(`${modalHeader('你的今日战绩卡')}<div class="modal-body"><img class="battle-preview" src="${cardData}" alt="小喻的今日校园探索战绩卡"><p class="small-note" style="text-align:center">把主动留下的瞬间，收进一张校园纪念卡。</p></div><footer class="modal-footer"><button class="primary-button" id="download-battlecard">${icon('save')}保存战绩卡</button></footer>`, 'battlecard');
    } catch (_) { toast('战绩卡暂时无法导出。请使用单文件版或在线预览后再试。'); }
  }
  function searchPlaces(query) {
    const q = query.trim().toLocaleLowerCase();
    const matches = state.places.filter(p => !q || `${p.name}${p.category}${p.description}${M.getStories(state, p.id).map(s => s.title + s.body).join('')}`.toLocaleLowerCase().includes(q));
    const target = $('#search-results');
    const places = matches.slice(0, q ? 8 : 4).map(p => `<button class="search-result" data-search-place="${p.id}">${icon('pin')}<span><strong>${escape(p.name)}</strong><small>${escape(p.category)} · ${M.getStories(state, p.id).length} 条校园故事</small></span></button>`).join('');
    const quests = Q.search(q).map(id => `<button class="search-result" data-search-quest="${id}">${window.campusStamp(Q.entries[id].art)}<span><strong>${Q.entries[id].name}</strong><small>校园委托 · ${Q.entries[id].kind}</small></span></button>`).join('');
    target.innerHTML = (places + quests) || '<div class="search-empty">没找到结果。试试“图书馆”“谜邮”或“采风”。</div>';
    target.hidden = false;
    $('#campus-search').setAttribute('aria-expanded', 'true');
  }
  function hideSearch() { $('#search-results').hidden = true; $('#campus-search').setAttribute('aria-expanded', 'false'); }

  // One delegated action layer keeps story updates from accumulating listeners.
  app.addEventListener('click', event => {
    const button = event.target.closest('button,a');
    if (!button || button.disabled) return;
    if (button.dataset.like) { handleLike(button); return; }
    if (button.dataset.place) { openPlace(button.dataset.place, true, button.dataset.story); return; }
    if (button.hasAttribute('data-close-place')) { closePlace(); return; }
    if (button.hasAttribute('data-close-modal')) { closeModal(); return; }
    if (button.hasAttribute('data-open-booth')) { openBooth(); return; }
    if (button.dataset.compose) { openComposer(button.dataset.compose); return; }
    if (button.dataset.route) { startRoute(button.dataset.route); return; }
    if (button.hasAttribute('data-end-route')) { activeRoute = null; renderRoute(); toast('行程已结束，尚未到达的地点不会计入足迹。'); return; }
    if (button.dataset.arrive) { openArrival(button.dataset.arrive, button.dataset.returnCompose === 'true'); return; }
    if (button.dataset.confirmArrival) { confirmArrival(button.dataset.confirmArrival); return; }
    if (button.dataset.searchPlace) { const id = button.dataset.searchPlace; $('#campus-search').value = ''; openPlace(id); return; }
    if (button.dataset.searchQuest) { $('#campus-search').value = ''; openQuests(button.dataset.searchQuest); return; }
    if (button.dataset.viewQuest) { openQuests(button.dataset.viewQuest); return; }
    if (button.dataset.timelinePlace) { closeModal(true); openPlace(button.dataset.timelinePlace); return; }
    if (button.dataset.profileStory) { const id = button.dataset.placeId; closeModal(true); openPlace(id, true, button.dataset.profileStory); return; }
    if (button.hasAttribute('data-start-library')) { closeModal(true); openPlace('library'); return; }
    if (button.hasAttribute('data-show-info')) { openInfo(); return; }
    if (button.hasAttribute('data-remove-image')) { if (draft) draft.image = ''; renderComposer(); return; }
    if (button.dataset.nav) {
      if (button.dataset.nav === 'explore') { if (modalKind) closeModal(true); closePlace(false); setNav(); viewport.focus({ preventScroll: true }); }
      if (button.dataset.nav === 'footprints') openFootprints();
      if (button.dataset.nav === 'publish') openComposer();
      if (button.dataset.nav === 'profile') openProfile();
      return;
    }
    switch (button.id) {
      case 'zoom-in': zoomAt(1.3); break;
      case 'zoom-out': zoomAt(1 / 1.3); break;
      case 'fit-map': closePlace(false); fitMap(); break;
      case 'brand-home': if (modalKind) closeModal(true); closePlace(false); fitMap(); break;
      case 'preview-info': openInfo(); break;
      case 'quest-library': openPlace('library'); break;
      case 'open-quests': openQuests(); break;
      case 'dismiss-quest': $('#quest-card').hidden = true; $('#quest-bookmark').hidden = false; $('#quest-bookmark').focus({ preventScroll:true }); break;
      case 'quest-bookmark': $('#quest-bookmark').hidden = true; $('#quest-card').hidden = false; $('#open-quests').focus({ preventScroll:true }); break;
      case 'locate-me': if (currentPlace()) { focusPlace(currentPlace()); toast(`体验到访位置：${currentPlace().name}`); } else openArrival(selectedPlaceId || 'library'); break;
      case 'discover-stories': { const p = M.getPlace(state, selectedPlaceId || 'library'); centerAt(p.x, p.y, cam.cover * 1.7, viewport.clientWidth * .5, viewport.clientHeight * .48); break; }
      case 'floating-publish': openComposer(); break;
      case 'generate-battlecard': makeBattleCard(); break;
      case 'download-battlecard': { if (!cardData) break; const a = document.createElement('a'); a.href = cardData; a.download = `华科探索_今日战绩_${new Date().toLocaleDateString('sv-SE')}.png`; document.body.appendChild(a); a.click(); a.remove(); toast('战绩卡已保存，愿你的校园每天都有新故事。', 'success'); break; }
      case 'reset-preview': if (window.confirm('重新开始这份交互体验？本浏览器中的示例发布、点赞、足迹、成就和头像将恢复初始状态。')) { state = M.createState(); draft = null; activeRoute = null; persist(); closeModal(true); closePlace(false); renderRoute(); refreshPortrait(); fitMap(); toast('新的一次冒险，现在开始。'); } break;
    }
  });
  app.addEventListener('input', event => {
    if (event.target.id === 'campus-search') searchPlaces(event.target.value);
    if (draft && event.target.id === 'story-title') { draft.title = event.target.value; $('#title-count').textContent = String(draft.title.length); }
    if (draft && event.target.id === 'story-body') { draft.body = event.target.value; $('#body-count').textContent = String(draft.body.length); }
  });
  app.addEventListener('change', event => {
    if (event.target.id === 'compose-place' && draft) { draft.placeId = event.target.value; renderComposer(); }
    if (event.target.id === 'story-image') readUpload(event.target.files[0]);
  });
  app.addEventListener('submit', event => { if (event.target.id === 'compose-form') submitStory(event); });
  $('#campus-search').addEventListener('focus', event => { cancelFlight(); searchPlaces(event.target.value); });
  $('#campus-search').addEventListener('keydown', event => { const first = $('#search-results button'); if (event.key === 'Enter' && first && !$('#search-results').hidden) { event.preventDefault(); first.click(); } if (event.key === 'ArrowDown' && first && !$('#search-results').hidden) { event.preventDefault(); first.focus(); } });
  document.addEventListener('click', event => { if (!event.target.closest('.search-dock')) hideSearch(); });
  $('#sheet-backdrop').addEventListener('click', () => closePlace());
  $('#modal-layer').addEventListener('click', event => { if (event.target === $('#modal-layer')) closeModal(); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); if (modalKind) closeModal(); else if (!$('#search-results').hidden) { hideSearch(); $('#campus-search').blur(); } else if (selectedPlaceId || cameraFlight) closePlace(); return; }
    if (event.key === 'Tab' && cameraFlight) cancelFlight();
    if (modalKind && event.key === 'Tab') {
      const focusables = $$('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]', $('#modal-layer')).filter(el => el.getClientRects().length);
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && (document.activeElement === first || !$('#modal-layer').contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      return;
    }
    if (event.target.matches('input,textarea,select') || modalKind) return;
    if (event.key === '/') { event.preventDefault(); $('#campus-search').focus(); }
    if (event.target === viewport) {
      if (event.key === '+' || event.key === '=') zoomAt(1.2);
      if (event.key === '-') zoomAt(1 / 1.2);
      const moves = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
      if (moves[event.key]) { event.preventDefault(); cancelFlight(); cam.x += moves[event.key][0]; cam.y += moves[event.key][1]; applyCamera(); }
    }
  });
  const pointers = new Map(); let gesture = null, suppressMapClick = false;
  function beginGesture() {
    const p = [...pointers.values()];
    if (p.length >= 2) { const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }; gesture = { type: 'pinch', distance: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), scale: cam.scale, wx: (mid.x - cam.x) / cam.scale, wy: (mid.y - cam.y) / cam.scale }; }
    else if (p.length === 1) gesture = { type: 'pan', start: p[0], x: cam.x, y: cam.y };
    else gesture = null;
  }
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    cancelFlight();
    suppressMapClick = pointers.size > 0;
    const rect = viewport.getBoundingClientRect();
    pointers.set(event.pointerId, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    (event.target.closest('button') || event.target).setPointerCapture(event.pointerId);
    beginGesture();
  });
  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const rect = viewport.getBoundingClientRect(); pointers.set(event.pointerId, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    const p = [...pointers.values()];
    if (gesture?.type === 'pinch' && p.length >= 2) { const distance = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }; cam.scale = Math.max(cam.min, Math.min(cam.max, gesture.scale * distance / Math.max(gesture.distance, 1))); cam.x = mid.x - gesture.wx * cam.scale; cam.y = mid.y - gesture.wy * cam.scale; applyCamera(); }
    else if (gesture?.type === 'pan' && p.length === 1) {
      const dx = p[0].x - gesture.start.x, dy = p[0].y - gesture.start.y;
      if (!suppressMapClick && Math.hypot(dx, dy) < 6) return;
      suppressMapClick = true;
      viewport.classList.add('dragging');
      cam.x = gesture.x + dx;
      cam.y = gesture.y + dy;
      applyCamera();
    }
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => viewport.addEventListener(type, event => {
    if (!pointers.delete(event.pointerId)) return;
    if (type !== 'pointerup') suppressMapClick = true;
    if (!pointers.size) viewport.classList.remove('dragging');
    beginGesture();
  }));
  viewport.addEventListener('click', event => {
    if (event.detail && suppressMapClick) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    if (event.target.closest('button')) return;
    const footprint = event.target.closest('[data-footprint]');
    const label = event.target.closest('.pin-label');
    const placeId = footprint?.dataset.footprint || label?.parentElement.querySelector('button[data-place]')?.dataset.place;
    if (placeId) openPlace(placeId);
    else if (selectedPlaceId) closePlace(false);
  }, true);
  viewport.addEventListener('wheel', event => { event.preventDefault(); const rect = viewport.getBoundingClientRect(); zoomAt(Math.exp(-event.deltaY * .0015), event.clientX - rect.left, event.clientY - rect.top); }, { passive: false });
  window.addEventListener('resize', initializeCamera);
  mapImage.addEventListener('load', () => { $('#map-loading').hidden = true; initializeCamera(); });
  mapImage.addEventListener('error', () => { $('#map-loading').textContent = '地图图片未能打开，请使用完整资料包或单文件版。'; });
  $('#brand-avatar').innerHTML = avatar('me'); $('#sun-icon').innerHTML = icon('sun');
  $('#dismiss-quest').innerHTML = icon('close'); $('#search-icon').innerHTML = icon('search');
  $('#floating-plus').innerHTML = icon('plus');
  Object.entries({ 'zoom-in': 'plus', 'zoom-out': 'minus', 'fit-map': 'fit', 'locate-me': 'target' }).forEach(([id, name]) => { $('#' + id).innerHTML = icon(name); });
  $$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  window.installCampusKeys();
  renderPins(); initializeCamera();
  if (mapImage.complete && mapImage.naturalWidth) $('#map-loading').hidden = true;
  if (saved && state.currentPlaceId === null && state.visits.length) setTimeout(() => toast('欢迎回来！足迹已保存，发布前请重新确认到访。'), 900);
})();
