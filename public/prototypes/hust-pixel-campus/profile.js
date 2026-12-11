'use strict';

// Render the player's journal when opened so the inventory always reflects live game state.
window.openCampusJournal = function ({ state, header, avatar, escape, showModal, persist }) {
  const model = window.CampusModel;
  const stamp = window.campusStamp;
  const summary = model.getSummary(state);
  const preferences = model.getProfilePreferences(state);
  const earned = new Set(state.achievements.map(badge => badge.placeId));
  const stories = state.stories.filter(story => story.authorId === state.currentUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const categories = ['学习', '风景', '运动', '生活'];
  const ink = { 学习: 'ochre', 风景: 'green', 运动: 'coral', 生活: 'blue' };
  let category = '学习';
  let selected = '';

  function stat(number, label) {
    return `<div><b>${number}</b><span>${label}</span></div>`;
  }
  function preferenceMarkup() {
    const { totalVisits, topCategories, topPlaces } = preferences;
    const counts = new Map(preferences.categories.map(item => [item.category, item.count]));
    const headline = !totalVisits ? '你的第一枚足迹，会落在哪里？'
      : topCategories.length === 1 ? '你最常探索' + topCategories[0] + '地点' : topCategories.join('、') + '并列最多';
    const bars = categories.map(label => {
      const n = counts.get(label) || 0;
      const pct = totalVisits ? Math.round(100 * n / totalVisits) : 0;
      return `<li><span>${label}</span><i class="journal-meter ${ink[label]}" aria-hidden="true"><i style="width:${pct}%"></i></i><b>${n} 次</b></li>`;
    }).join('');
    const frequent = topPlaces.map(p => escape(p.name)).join('、');
    return `<section class="journal-block preference-block" aria-labelledby="journal-preference">
      <h2 id="journal-preference">偏好总结</h2><p class="preference-head">${headline}</p>
      <ul class="preference-bars">${bars}</ul>
      <p class="field-note">${totalVisits ? '常去地点 · ' + frequent : '在地图上确认一次到访，这里就会记下你的探索偏好。'}</p>
    </section>`;
  }
  function storyMarkup() {
    return `<section class="journal-block journal-stories"><h2>我的故事 <small>${stories.length} 篇</small></h2>
      ${stories.map(s => `<button class="my-story-row" data-profile-story="${escape(s.id)}" data-place-id="${escape(s.placeId)}"><span><strong>${escape(s.title)}</strong><small>${escape(model.getPlace(state, s.placeId).name)}</small></span><span>♥ ${s.likes}</span></button>`).join('') || '<p class="field-note">到访后发布第一篇故事。</p>'}</section>`;
  }
  function gallery() {
    return state.places.filter(p => p.category === category).map(p => {
      const unlocked = earned.has(p.id);
      return `<button type="button" class="achievement-badge journal-stamp ${unlocked ? 'earned' : 'locked'}" data-achievement="${p.id}" data-earned="${unlocked}" aria-expanded="${selected === p.id}" aria-controls="stamp-detail">
        <span class="stamp-picture">${stamp(p.id)}</span><span class="stamp-label"><strong>${escape(p.achievement)}</strong><small>${unlocked ? '已解锁' : '未解锁'} · ${escape(p.name.replace('主校区', ''))}</small></span></button>`;
    }).join('');
  }
  function titleOptions() {
    const options = [{ id: '', title: '校园探索者' }, ...state.achievements.map(b => ({ id: b.placeId, title: b.title }))];
    return `<div class="title-options" aria-label="已解锁称号">${options.map(o => `<button type="button" data-equip-title="${o.id}" aria-pressed="${(state.equippedTitleId || '') === o.id}">${escape(o.title)}</button>`).join('')}</div>
      <p class="field-note">占领一个地点，即可佩戴它的成就称号。</p>`;
  }
  function details() {
    const place = model.getPlace(state, selected);
    if (!place) return '';
    const owned = earned.has(place.id);
    const wearing = state.equippedTitleId === place.id;
    return `<div class="stamp-detail-heading"><b>${escape(place.achievement)}</b><button class="journal-link" data-hide-stamp>收起</button></div>
      <p>${owned ? '已收入图鉴，可在个人主页佩戴此称号。' : '首次占领' + escape(place.name) + '时解锁。你的单条故事获赞超过当前占领故事即可换旗。'}</p>
      ${owned ? `<button class="journal-action" data-equip-title="${place.id}" ${wearing ? 'disabled' : ''}>${wearing ? '正在佩戴' : '佩戴此称号'}</button>` : `<button class="journal-action" data-timeline-place="${place.id}">去${escape(place.name.replace('主校区', ''))}看看</button>`}`;
  }
  showModal(`${header}<div class="modal-body journal-scroll">
    <div class="journal-cover"><div class="journal-id"><button type="button" class="journal-portrait" data-open-booth aria-label="进入校园照相亭，更换头像">${avatar}<span>换头像</span></button>
      <div class="journal-identity"><h2>${escape(state.currentUser.name)}</h2><button id="journal-title-button" class="journal-title-button" aria-expanded="false" aria-controls="journal-title-picker" aria-label="更换佩戴称号">
      ${stamp('ribbon')}<span><small>佩戴称号</small><strong id="worn-title">${escape(model.getEquippedTitle(state))}</strong></span><b aria-hidden="true">▾</b></button></div>
    </div></div>
    <div id="journal-title-picker" class="journal-picker" hidden>${titleOptions()}</div>
    <div class="journal-stats">${stat(summary.visitedCount, '到访地点')}${stat(summary.ownedCount, '正在占领')}${stat(summary.achievementCount, '已获成就')}</div>
    <div class="journal-pages"><section class="journal-block journal-atlas"><div class="atlas-title"><h2>成就图鉴</h2><small>${earned.size} / ${state.places.length} 已解锁</small></div>
      <div class="journal-tabs" role="group" aria-label="成就类别">${categories.map(c => `<button type="button" data-stamp-category="${c}" aria-pressed="${c === category}">${c}</button>`).join('')}</div>
      <div id="journal-stamps" class="journal-stamps">${gallery()}</div><div id="stamp-detail" class="stamp-detail" hidden></div>
    </section><div class="journal-side">${preferenceMarkup()}${storyMarkup()}${window.CampusQuests.album(state)}</div></div>
    <footer class="journal-footer"><button class="journal-link" data-show-info>体验说明</button><button class="journal-link" id="reset-preview">重新体验</button></footer>
  </div>`, 'profile', 'journal-card');
  const card = document.querySelector('.journal-card');
  const picker = card.querySelector('#journal-title-picker');
  const titleButton = card.querySelector('#journal-title-button');
  const detail = card.querySelector('#stamp-detail');
  function showDetail(id) {
    selected = id;
    card.querySelectorAll('[data-achievement]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.achievement === selected)));
    detail.innerHTML = details();
    detail.hidden = !selected;
  }
  card.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button === titleButton) {
      picker.hidden = !picker.hidden;
      titleButton.setAttribute('aria-expanded', String(!picker.hidden));
    } else if (button.hasAttribute('data-equip-title')) {
      model.equipTitle(state, button.dataset.equipTitle);
      persist();
      card.querySelector('#worn-title').textContent = model.getEquippedTitle(state);
      picker.innerHTML = titleOptions();
      picker.hidden = true;
      titleButton.setAttribute('aria-expanded', 'false');
      showDetail(selected);
      titleButton.focus();
    } else if (button.dataset.stampCategory) {
      category = button.dataset.stampCategory;
      selected = '';
      card.querySelectorAll('[data-stamp-category]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      card.querySelector('#journal-stamps').innerHTML = gallery();
      showDetail('');
    } else if (button.dataset.achievement) {
      showDetail(selected === button.dataset.achievement ? '' : button.dataset.achievement);
      if (selected) detail.scrollIntoView({ block: 'nearest' });
    } else if (button.hasAttribute('data-hide-stamp')) {
      const opener = card.querySelector('[data-achievement="' + selected + '"]');
      showDetail('');
      opener?.focus({ preventScroll:true });
    }
  });
};
