/* The board, map pin and place sheet share the same next instruction. */
window.CampusQuests = (function () {
  'use strict';
  const M = window.CampusModel;
  const entries = {
    starter: {
      name: '新生报到集章', kind: '路线集章', reward: '初来喻园章', art: 'southgate',
      intro: '从南大门出发，到图书馆认路，再去中心操场收下最后一枚报到印。',
      steps: [
        { label: '在南大门盖入校印', place: 'southgate' },
        { label: '在主校区图书馆盖书页印', place: 'library' },
        { label: '在中心操场盖跑鞋印', place: 'field' }
      ]
    },
    riddle: {
      name: '湖畔谜邮', kind: '地标解谜', reward: '水纹邮戳', art: 'lake',
      intro: '有封信没写收件地址。读一读信背面的谜语，替寄信人找到校园里的投递点。',
      steps: [{ label: '猜出明信片上的地点' }, { label: '到喻家湖投递明信片', place: 'lake' }]
    },
    observer: {
      name: '树下采风', kind: '观察手记', reward: '林下手记章', art: 'park',
      intro: '去青年园找一个愿意停一会儿的角落。记下树影、声音，或今天在那里发生的小事。',
      steps: [{ label: '到青年园选个观察点', place: 'park' }, { label: '在青年园发布一篇观察手记', place: 'park', write: true }]
    }
  };
  const ids = Object.keys(entries);
  const phaseLabels = { available: '待接取', active: '进行中', ready: '待领章', claimed: '已收藏' };

  function tracked(state, preferred) {
    const order = [...new Set([preferred, ...ids])].filter(id => ids.includes(id));
    return order.find(id => M.getQuest(state, id).phase === 'ready') ||
      order.find(id => M.getQuest(state, id).phase === 'active');
  }
  function targetOf(state, id) {
    if (!id) return null;
    const q = M.getQuest(state, id);
    return q.phase === 'active' ? entries[id].steps[q.step].place : null;
  }
  function trackerText(state, id) {
    if (!id) {
      const count = ids.filter(key => M.getQuest(state, key).phase === 'claimed').length;
      return count === ids.length ? '三枚校园纪念章已集齐' : '挑一张委托，去校园里找线索。';
    }
    const q = M.getQuest(state, id);
    return q.phase === 'ready' ? entries[id].name + ' · 回委托板领章' : entries[id].steps[q.step].label + '（' + q.step + '/' + q.total + '）';
  }
  function atPlace(state, placeId) {
    const links = ids.filter(id => {
      const q = M.getQuest(state, id), task = entries[id];
      if (q.phase === 'ready') return task.steps[task.steps.length - 1].place === placeId;
      if (q.phase === 'active') return targetOf(state, id) === placeId;
      return q.phase === 'available' && task.steps[0].place === placeId;
    });
    return links.map(id => '<button type="button" class="quest-slip" data-view-quest="' + id + '"><span>校园委托</span> ' + entries[id].name + ' · ' + phaseLabels[M.getQuest(state, id).phase] + ' ›</button>').join('');
  }
  function album(state) {
    const obtained = ids.filter(id => M.getQuest(state, id).phase === 'claimed');
    return '<section class="journal-block quest-album"><h2>任务纪念章 <small>' + obtained.length + ' / ' + ids.length + '</small></h2><div>' +
      (obtained.length ? obtained.map(id => '<button type="button" data-view-quest="' + id + '">' + window.campusStamp(entries[id].art) + entries[id].reward + '</button>').join('') :
        '<button type="button" data-view-quest="starter">去委托板收集第一枚章 ›</button>') + '</div></section>';
  }
  function search(query) {
    if (!query) return [];
    return ids.filter(id => ('校园委托任务 ' + entries[id].name + entries[id].kind + entries[id].intro + entries[id].reward).includes(query));
  }
  function open({ state, header, showModal, changed, go, compose }, first) {
    let id = ids.includes(first) ? first : 'starter';
    let feedback = '';
    const stamp = window.campusStamp;
    const tabs = ids.map(key => '<button type="button" data-quest-tab="' + key + '" aria-pressed="' + (key === id) + '">' +
      stamp(entries[key].art) + '<span>' + entries[key].name + '</span></button>').join('');
    showModal(header + '<div class="modal-body quest-ledger"><div class="quest-tabs" role="group" aria-label="挑选委托">' + tabs +
      '</div><div class="quest-sheet"></div></div>', 'quests', 'quest-dialog');
    const card = document.querySelector('.quest-dialog');
    const sheet = card.querySelector('.quest-sheet');
    function render() {
      const task = entries[id], q = M.getQuest(state, id), next = task.steps[q.step];
      const solving = id === 'riddle' && q.phase === 'active' && q.step === 0;
      const route = task.steps.map((step, index) => {
        const concealed = id === 'riddle' && index === 1 && q.step === 0;
        const done = index < q.step;
        return '<li class="' + (done ? 'done' : q.phase === 'active' && index === q.step ? 'now' : '') + '"><i aria-hidden="true">' + (done ? '✓' : index + 1) + '</i>' +
          (concealed ? '前往解出的地点投递' : step.label) + '</li>';
      }).join('');
      let action = '';
      if (q.phase === 'available') action = '<button class="quest-seal" data-quest-accept>接下委托</button>';
      else if (q.phase === 'ready') action = '<button class="quest-seal" data-quest-claim>领取纪念章</button>';
      else if (q.phase === 'active' && !solving) action = '<button class="quest-seal" data-quest-go>' + (next.write ? '写观察手记' : '在地图上找' + M.getPlace(state, next.place).name.replace('主校区', '')) + '</button>';
      const mystery = solving ? '<div class="quest-clue"><p>「我借喻家山的姓，把晚霞收在水面。寄信人说，风一来，我就把天空折成一圈一圈。」</p><div class="quest-guesses" role="group" aria-label="选择投递地点">' +
        ['park', 'field', 'lake'].map(place => '<button type="button" data-quest-guess="' + place + '">' + M.getPlace(state, place).name + '</button>').join('') + '</div></div>' : '';
      sheet.dataset.quest = id;
      sheet.innerHTML = '<div class="quest-sheet-head"><div><small>' + task.kind + ' · ' + phaseLabels[q.phase] + '</small><h2>' + task.name + '</h2></div><div class="quest-emblem">' + stamp(task.art) +
        '</div></div><p class="quest-intro">' + task.intro + '</p><ol class="quest-itinerary">' + route + '</ol>' + mystery +
        '<p class="quest-answer" role="status">' + feedback + '</p><div class="quest-reward"><div><small>' + (q.phase === 'claimed' ? '已收入我的纪念章' : '完成可领取') +
        '</small><strong>' + task.reward + '</strong></div>' + action + '</div>';
      card.querySelectorAll('[data-quest-tab]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.questTab === id)));
    }
    render();
    card.addEventListener('click', event => {
      const b = event.target.closest('button');
      if (!b) return;
      const q = M.getQuest(state, id);
      let focus = '';
      if (b.hasAttribute('data-quest-tab')) { id = b.dataset.questTab; feedback = ''; }
      else if (b.hasAttribute('data-quest-accept')) { if (!M.acceptQuest(state, id)) return; feedback = ''; changed(id); focus = '[data-quest-go], [data-quest-guess]'; }
      else if (b.hasAttribute('data-quest-claim')) { if (!M.claimQuest(state, id)) return; feedback = '已盖章！在「我的」里也能翻看。'; changed(id); focus = '[data-quest-tab="' + id + '"]'; }
      else if (b.dataset.questGuess && id === 'riddle' && q.phase === 'active' && q.step === 0) {
        if (M.guessQuest(state, b.dataset.questGuess)) { feedback = '猜中了，下一站是喻家湖！'; changed(id); focus = '[data-quest-go]'; }
        else { sheet.querySelector('.quest-answer').textContent = '再读读看：收信的地方能映出天空，名字里也藏着线索。'; return; }
      } else if (b.hasAttribute('data-quest-go') && q.phase === 'active') {
        const step = entries[id].steps[q.step];
        if (step.write) compose(step.place, id); else if (step.place) go(step.place, id);
        return;
      } else return;
      render();
      if (focus) card.querySelector(focus)?.focus({ preventScroll:true });
    });
  }
  return { entries, tracked, trackerText, targetOf, atPlace, album, search, open };
})();
