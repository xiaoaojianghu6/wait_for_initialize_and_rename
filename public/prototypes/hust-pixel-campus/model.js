(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CampusModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PLACE_SEEDS = [
    ['library', '主校区图书馆', .289, .505, '学习', '无敌卷王锦旗', '把翻过的书页，变成校园里发光的记忆。'],
    ['museum', '校史馆', .455, .505, '学习', '校史考古学家', '沿着时间的走廊，认识这所森林大学。'],
    ['park', '青年园', .195, .55, '风景', '校园漫游家', '在树荫与长椅之间，收集生活的小小片段。'],
    ['west12', '西十二楼', .158, .79, '学习', '早八续命王', '清晨的铃声、课间的阳光，都值得被记住。'],
    ['east9', '东九楼', .765, .645, '学习', '学海探险家', '穿过长长的连廊，和下一个灵感碰面。'],
    ['field', '中心操场', .52, .73, '运动', '夜跑幽灵勋章', '一起跑过晚风，把今天的能量存进跑道。'],
    ['gym', '光谷体育馆', .48, .838, '运动', '运动能量王', '让每一次奔跑、挥拍与欢呼都有回响。'],
    ['wutong', '梧桐语', .465, .326, '生活', '脑洞大开勋章', '一杯咖啡的时间，足够让脑洞长出新芽。'],
    ['lake', '喻家湖', .835, .16, '风景', '湖畔发呆大师', '把脚步放慢，听水面和晚霞说话。'],
    ['mountain', '喻家山', .46, .13, '风景', '森林探索家', '沿着山路向上，发现属于你的森林角落。'],
    ['southgate', '南大门', .334, .89, '生活', '校园开荒者', '每段校园旅程，都从一次勇敢的出发开始。']
  ];

  var STORY_SEEDS = [
    ['library-owner', 'library', 'u-rain', '小雨', '我读书太猛了', '在三楼找到了靠窗的位置。今天读完了最后一章，也看见了树影慢慢爬过书页。', 128],
    ['library-mine', 'library', 'me', '小喻', '开学后的第一本书', '给自己留一个安静的下午。从第一本书开始，把喜欢的日子一页页收好。', 128],
    ['library-challenger', 'library', 'u-aze', '阿泽', '今天也在偷偷升级', '终于搞懂了困扰我一周的题。走出图书馆时，感觉天都比昨天亮了一点。', 124],
    ['museum-first', 'museum', 'u-lin', '林同学', '在老照片里遇见华科', '校史馆里的一张张照片，把熟悉的道路变成了一段段新的故事。', 67],
    ['park-first', 'park', 'u-momo', '默默', '青年园的风有自己的节奏', '带上一本书，坐在长椅上，和树叶一起享受了半小时的发呆。', 86],
    ['park-second', 'park', 'u-orange', '橙子', '捡到一片秋天', '今天的任务是找到最漂亮的叶子。完成！', 52],
    ['west12-first', 'west12', 'u-zhi', '知知', '早八路上的一束光', '赶在铃声前走进教室，发现朝阳刚好落在空着的座位上。', 42],
    ['east9-first', 'east9', 'u-xing', '星野', '连廊尽头的小惊喜', '下课后多走了一层楼，收获了今天最好看的天空。', 74],
    ['field-first', 'field', 'u-pao', '跑跑', '三公里以后，烦恼下线', '晚风很舒服，跑道上的每一个人都在用自己的速度向前。', 95],
    ['gym-first', 'gym', 'u-qiu', '小球', '这次终于接住了', '和朋友打了一下午羽毛球。输赢不重要，一起笑到肚子疼才是正事。', 61],
    ['wutong-first', 'wutong', 'u-tong', '梧桐', '咖啡旁边写下一个新点子', '本来只是想歇一会儿，结果和朋友聊出了一个好玩的校园计划。', 58],
    ['lake-first', 'lake', 'u-blue', '蓝蓝', '把日落装进口袋', '今天的喻家湖有一整片橘子汽水色的天空，适合慢慢走，也适合不说话。', 109],
    ['mountain-first', 'mountain', 'u-shan', '山风', '走进森林的周末', '沿着小路爬上喻家山，才发现离宿舍这么近的地方，藏着这么多绿色。', 88]
  ];

  const avatarOptions = {
    look: { ginkgo: '林间采集员', runner: '夜跑搭子', lens: '湖畔摄影师', maker: '工坊发明家' },
    tone: { peach: '浅桃色', honey: '蜜棕色', umber: '深棕色' },
    item: { none: '空手', book: '借阅书', camera: '胶片机', leaf: '校园落叶' }
  };
  const defaultLook = { look: 'ginkgo', tone: 'peach', item: 'book' };

  const questSteps = {
    starter: [['visit', 'southgate'], ['visit', 'library'], ['visit', 'field']],
    riddle: [['guess', 'lake'], ['visit', 'lake']],
    observer: [['visit', 'park'], ['publish', 'park']]
  };
  const questIds = Object.freeze(Object.keys(questSteps));

  function getQuest(state, id) {
    if (!questIds.includes(id)) throw new Error('找不到这个任务');
    const total = questSteps[id].length;
    const progress = state.quests[id];
    if (progress === undefined) return { phase: 'available', step: 0, total };
    if (progress === 'claimed') return { phase: 'claimed', step: total, total };
    return { phase: progress === total ? 'ready' : 'active', step: progress, total };
  }

  function acceptQuest(state, id) {
    if (getQuest(state, id).phase !== 'available') return false;
    state.quests[id] = 0;
    return true;
  }

  function claimQuest(state, id) {
    if (getQuest(state, id).phase !== 'ready') return false;
    state.quests[id] = 'claimed';
    return true;
  }

  function advanceQuests(state, event, placeId) {
    let advanced = false;
    for (const id of questIds) {
      const next = questSteps[id][state.quests[id]];
      if (next && next[0] === event && next[1] === placeId) {
        state.quests[id] += 1;
        advanced = true;
      }
    }
    return advanced;
  }

  function guessQuest(state, placeId) {
    return advanceQuests(state, 'guess', placeId);
  }

  function setAvatarLook(state, choice) {
    const saved = {};
    for (const [key, options] of Object.entries(avatarOptions)) {
      const value = choice && choice[key];
      saved[key] = typeof value === 'string' && Object.prototype.hasOwnProperty.call(options, value) ? value : defaultLook[key];
    }
    state.avatarLook = saved;
  }

  function createState() {
    var state = {
      version: 1,
      currentUser: { id: 'me', name: '小喻' },
      places: PLACE_SEEDS.map(function (p) {
        return { id: p[0], name: p[1], x: p[2], y: p[3], category: p[4], achievement: p[5], description: p[6] };
      }),
      stories: STORY_SEEDS.map(function (s) {
        return { id: s[0], placeId: s[1], authorId: s[2], author: s[3], title: s[4], body: s[5], likes: s[6], createdAt: '2026-12-08T08:00:00.000Z', image: '' };
      }),
      likedStoryIds: [],
      owners: {},
      visits: [],
      achievements: [],
      quests: {},
      equippedTitleId: '',
      avatarLook: { ...defaultLook },
      currentPlaceId: null
    };
    state.places.forEach(function (place) { resolveOwner(state, place.id); });
    return state;
  }

  function getPlace(state, id) {
    return state.places.find(function (place) { return place.id === id; }) || null;
  }

  function getStories(state, placeId) {
    // The original index makes equal-score ordering explicit across runtimes.
    return state.stories.map(function (story, index) { return { story: story, index: index }; })
      .filter(function (entry) { return entry.story.placeId === placeId; })
      .sort(function (a, b) { return b.story.likes - a.story.likes || a.index - b.index; })
      .map(function (entry) { return entry.story; });
  }

  function getOwner(state, placeId) {
    if (!getPlace(state, placeId)) return null;
    var id = Object.prototype.hasOwnProperty.call(state.owners, placeId) ? state.owners[placeId] : null;
    return state.stories.find(function (story) { return story.id === id && story.placeId === placeId && story.likes > 0; }) || null;
  }

  function resolveOwner(state, placeId) {
    var best = getStories(state, placeId)[0];
    var incumbent = getOwner(state, placeId);
    var owner = best && best.likes > 0 ? (incumbent && incumbent.likes === best.likes ? incumbent : best) : null;
    if (owner) state.owners[placeId] = owner.id;
    else delete state.owners[placeId];
    return owner;
  }

  function awardAchievement(state, placeId, previousOwner, owner) {
    if (!owner || owner.authorId !== state.currentUser.id ||
      (previousOwner && previousOwner.authorId === state.currentUser.id) ||
      state.achievements.some(function (badge) { return badge.placeId === placeId; })) return null;
    var badge = { placeId: placeId, title: getPlace(state, placeId).achievement, at: new Date().toISOString() };
    state.achievements.push(badge);
    return badge;
  }

  function toggleLike(state, storyId) {
    var story = state.stories.find(function (entry) { return entry.id === storyId; });
    if (!story) throw new Error('找不到这个故事');
    var previousOwner = getOwner(state, story.placeId);
    var voteIndex = state.likedStoryIds.indexOf(storyId);
    if (voteIndex >= 0) {
      state.likedStoryIds.splice(voteIndex, 1);
      story.likes = Math.max(0, story.likes - 1);
    } else {
      if (story.likes >= Number.MAX_SAFE_INTEGER) throw new Error('点赞数量已达上限');
      state.likedStoryIds.push(storyId);
      story.likes += 1;
    }
    var owner = resolveOwner(state, story.placeId);
    return { story: story, previousOwner: previousOwner, owner: owner, achievement: awardAchievement(state, story.placeId, previousOwner, owner) };
  }

  function localDay(at) {
    var date = new Date(at);
    return date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate();
  }

  function visitPlace(state, placeId, kind) {
    if (!getPlace(state, placeId)) throw new Error('找不到这个地点');
    kind = kind === undefined ? 'demo' : kind;
    if (typeof kind !== 'string' || !kind.trim() || kind.length > 32) throw new Error('到达方式无效');
    var at = new Date().toISOString();
    var visit = state.visits.find(function (entry) { return entry.placeId === placeId && localDay(entry.at) === localDay(at); });
    if (!visit) {
      visit = { placeId: placeId, at: at, kind: kind.trim() };
      state.visits.push(visit);
    }
    state.currentPlaceId = placeId;
    advanceQuests(state, 'visit', placeId);
    return visit;
  }

  function validImage(value) {
    if (typeof value !== 'string') return false;
    return value === '' || /^https?:\/\/[^\s<>"']+$/i.test(value) ||
      /^blob:https?:\/\/[^\s<>"']+$/i.test(value) ||
      /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+={0,2}$/i.test(value);
  }

  function requiredText(value, max, label) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new Error(label + '需为 1–' + max + ' 字');
    return value.trim();
  }

  function publishStory(state, input) {
    if (!input || typeof input !== 'object' || !getPlace(state, input.placeId)) throw new Error('请选择有效地点');
    if (state.currentPlaceId !== input.placeId) throw new Error('请先到达这个地点，再发布故事');
    var title = requiredText(input.title, 32, '标题');
    var body = requiredText(input.body, 500, '正文');
    var image = input.image === undefined ? '' : input.image;
    if (!validImage(image)) throw new Error('图片格式无效，请使用 PNG、JPEG、GIF 或 WebP');
    var id;
    do {
      id = 'story-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11);
    } while (state.stories.some(function (story) { return story.id === id; }));
    var story = {
      id: id, placeId: input.placeId, authorId: state.currentUser.id, author: state.currentUser.name,
      title: title, body: body, likes: 0, createdAt: new Date().toISOString(), image: image
    };
    var previousOwner = getOwner(state, input.placeId);
    state.stories.push(story);
    var owner = resolveOwner(state, input.placeId);
    var achievement = awardAchievement(state, input.placeId, previousOwner, owner);
    advanceQuests(state, 'publish', story.placeId);
    return { story: story, previousOwner: previousOwner, owner: owner, achievement: achievement };
  }

  function getSummary(state) {
    return {
      visitedCount: new Set(state.visits.map(function (visit) { return visit.placeId; })).size,
      storyCount: state.stories.filter(function (story) { return story.authorId === state.currentUser.id; }).length,
      ownedCount: state.places.filter(function (place) { var owner = getOwner(state, place.id); return owner && owner.authorId === state.currentUser.id; }).length,
      achievementCount: state.achievements.length
    };
  }

  function getProfilePreferences(state) {
    const visitsByPlace = new Map();
    for (const visit of state.visits) {
      visitsByPlace.set(visit.placeId, (visitsByPlace.get(visit.placeId) || 0) + 1);
    }

    const visitsByCategory = new Map();
    const visitedPlaces = [];
    for (const place of state.places) {
      const count = visitsByPlace.get(place.id) || 0;
      visitsByCategory.set(place.category, (visitsByCategory.get(place.category) || 0) + count);
      if (count) visitedPlaces.push({ id: place.id, name: place.name, count: count });
    }
    const categories = Array.from(visitsByCategory, ([category, count]) => ({ category, count }));
    categories.sort((a, b) => b.count - a.count);
    const highestPlaceCount = Math.max(0, ...visitsByPlace.values());
    return {
      totalVisits: state.visits.length,
      categories: categories,
      topCategories: categories.filter(row => row.count > 0 && row.count === categories[0].count).map(row => row.category),
      topPlaces: visitedPlaces.filter(row => row.count === highestPlaceCount)
    };
  }

  function getEquippedTitle(state) {
    const badge = state.achievements.find(entry => entry.placeId === state.equippedTitleId);
    return badge ? badge.title : '校园探索者';
  }

  function equipTitle(state, placeId) {
    if (placeId !== '' && !state.achievements.some(badge => badge.placeId === placeId)) {
      throw new Error('先解锁该地点成就，才能佩戴这个称号。');
    }
    state.equippedTitleId = placeId;
    return getEquippedTitle(state);
  }

  function serializeState(state) { return JSON.stringify(state); }

  function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
  function validId(value) { return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,119}$/i.test(value); }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
    var date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString() === value;
  }
  function storedText(value, max) { return typeof value === 'string' && value.trim().length > 0 && value.length <= max; }
  function assertStored(condition) { if (!condition) throw new Error('存档数据无效'); }

  function deserializeState(raw) {
    try {
      assertStored(typeof raw === 'string');
      var saved = JSON.parse(raw);
      assertStored(isRecord(saved) && saved.version === 1 && isRecord(saved.currentUser));
      assertStored(saved.currentUser.id === 'me' && saved.currentUser.name === '小喻');
      assertStored(Array.isArray(saved.places) && Array.isArray(saved.stories) && Array.isArray(saved.likedStoryIds));
      assertStored(Array.isArray(saved.visits) && Array.isArray(saved.achievements) && isRecord(saved.owners));
      var restored = createState();
      var placeIds = new Set(restored.places.map(function (place) { return place.id; }));
      var seenPlaces = new Set();
      assertStored(saved.places.length === placeIds.size);
      saved.places.forEach(function (place) {
        assertStored(isRecord(place) && placeIds.has(place.id) && !seenPlaces.has(place.id));
        assertStored(typeof place.x === 'number' && place.x >= 0 && place.x <= 1 && typeof place.y === 'number' && place.y >= 0 && place.y <= 1);
        seenPlaces.add(place.id);
      });
      var storyIds = new Set();
      restored.stories = saved.stories.map(function (story) {
        assertStored(isRecord(story) && validId(story.id) && !storyIds.has(story.id) && placeIds.has(story.placeId));
        assertStored(validId(story.authorId) && storedText(story.author, 80) && storedText(story.title, 32) && storedText(story.body, 500));
        assertStored(Number.isSafeInteger(story.likes) && story.likes >= 0 && validDate(story.createdAt));
        assertStored(story.image === undefined || validImage(story.image));
        storyIds.add(story.id);
        return { id: story.id, placeId: story.placeId, authorId: story.authorId, author: story.author, title: story.title, body: story.body, likes: story.likes, createdAt: story.createdAt, image: story.image || '' };
      });
      var voted = new Set();
      restored.likedStoryIds = saved.likedStoryIds.map(function (id) {
        var story = restored.stories.find(function (entry) { return entry.id === id; });
        assertStored(story && story.likes > 0 && !voted.has(id));
        voted.add(id);
        return id;
      });
      restored.owners = {};
      Object.keys(saved.owners).forEach(function (placeId) {
        var id = saved.owners[placeId];
        assertStored(placeIds.has(placeId) && restored.stories.some(function (story) { return story.id === id && story.placeId === placeId && story.likes > 0; }));
        restored.owners[placeId] = id;
      });
      restored.places.forEach(function (place) { resolveOwner(restored, place.id); });
      var visitKeys = new Set();
      restored.visits = saved.visits.map(function (visit) {
        assertStored(isRecord(visit) && placeIds.has(visit.placeId) && validDate(visit.at) && storedText(visit.kind, 32));
        var key = visit.placeId + ':' + localDay(visit.at);
        assertStored(!visitKeys.has(key));
        visitKeys.add(key);
        return { placeId: visit.placeId, at: visit.at, kind: visit.kind };
      });
      var badgePlaces = new Set();
      restored.achievements = saved.achievements.map(function (badge) {
        assertStored(isRecord(badge) && placeIds.has(badge.placeId) && !badgePlaces.has(badge.placeId) && validDate(badge.at));
        var place = getPlace(restored, badge.placeId);
        assertStored(badge.title === place.achievement);
        badgePlaces.add(badge.placeId);
        return { placeId: badge.placeId, title: place.achievement, at: badge.at };
      });
      if (badgePlaces.has(saved.equippedTitleId)) restored.equippedTitleId = saved.equippedTitleId;
      setAvatarLook(restored, saved.avatarLook);
      if (isRecord(saved.quests)) {
        for (const id of questIds) {
          const value = saved.quests[id];
          if (value === 'claimed' || (Number.isInteger(value) && value >= 0 && value <= questSteps[id].length)) {
            restored.quests[id] = value;
          }
        }
      }
      // Location presence is an active-session fact, never restored from storage.
      restored.currentPlaceId = null;
      return restored;
    } catch (error) {
      return createState();
    }
  }

  return {
    createState: createState, getPlace: getPlace, getStories: getStories, getOwner: getOwner,
    toggleLike: toggleLike, visitPlace: visitPlace, publishStory: publishStory, getSummary: getSummary,
    getProfilePreferences: getProfilePreferences, getEquippedTitle: getEquippedTitle, equipTitle: equipTitle,
    avatarOptions: avatarOptions, setAvatarLook: setAvatarLook,
    questIds: questIds, getQuest: getQuest, acceptQuest: acceptQuest, claimQuest: claimQuest, guessQuest: guessQuest,
    serializeState: serializeState, deserializeState: deserializeState
  };
});
