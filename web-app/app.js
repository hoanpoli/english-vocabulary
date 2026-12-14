const DEFAULT_LIST_NAME = 'Luyện nghe nhiều';
const MASTERED_LIST_NAME = 'Đã thuộc';
const STORAGE_CONFIG_KEY = 'dd_vocab_config_v1';
const STORAGE_SETTINGS_KEY = 'dd_vocab_settings_v2';
const SPEED_OPTIONS = [0.75, 0.85, 1.0, 1.15, 1.25];

const DEMO_WORDS = [
  {
    id: 'demo-1',
    word: 'resilient',
    phonetic: '/rɪˈzɪliənt/',
    partOfSpeech: 'adjective',
    meaningVi: 'kiên cường, mau hồi phục, bền bỉ',
    audioUrl: 'https://api.dictionaryapi.dev/media/pronunciations/en/resilient-us.mp3',
    lists: [DEFAULT_LIST_NAME],
    collocations: [
      { en: 'resilient economy', vi: 'nền kinh tế bền vững' },
      { en: 'highly resilient', vi: 'rất kiên cường' },
      { en: 'remain resilient', vi: 'giữ vững sự bền bỉ' },
    ],
    wordFamily: [
      { word: 'resilience', pos: 'n', vi: 'sự kiên cường, khả năng phục hồi' },
      { word: 'resiliently', pos: 'adv', vi: 'một cách kiên cường' },
    ],
    examples: [
      {
        en: 'You are much more resilient than you think.',
        vi: 'Bạn kiên cường hơn bạn nghĩ nhiều đấy.',
        source: 'Hội thoại thực tế',
      },
      {
        en: 'Kids are surprisingly resilient after big changes.',
        vi: 'Trẻ con thích nghi nhanh một cách đáng ngạc nhiên sau những thay đổi lớn.',
        source: 'Hội thoại thực tế',
      },
      {
        en: 'We need to build a more resilient supply chain.',
        vi: 'Chúng ta cần xây dựng chuỗi cung ứng bền vững hơn.',
        source: 'DailyDictation',
      },
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: 'demo-2',
    word: 'figure out',
    phonetic: '/ˈfɪɡjər aʊt/',
    partOfSpeech: 'phrasal verb',
    meaningVi: 'tìm ra, hiểu ra, giải quyết được',
    audioUrl: '',
    lists: [DEFAULT_LIST_NAME],
    examples: [
      {
        en: "Don't worry, we'll figure it out together.",
        vi: 'Đừng lo, chúng ta sẽ cùng nhau tìm ra cách giải quyết.',
        source: 'Phim & Hội thoại',
      },
      {
        en: "I still haven't figured out why the app crashed.",
        vi: 'Tôi vẫn chưa hiểu tại sao ứng dụng lại bị sập.',
        source: 'Hội thoại thực tế',
      },
    ],
    createdAt: new Date(Date.now() - 60000).toISOString(),
  },
  {
    id: 'demo-3',
    word: 'compromise',
    phonetic: '/ˈkɒmprəmaɪz/',
    partOfSpeech: 'noun, verb',
    meaningVi: '(n) sự thỏa hiệp, sự dàn xếp • (v) thỏa hiệp, làm tổn hại',
    audioUrl: 'https://api.dictionaryapi.dev/media/pronunciations/en/compromise-us.mp3',
    lists: [],
    collocations: [
      { en: 'reach a compromise', vi: 'đạt được thỏa hiệp' },
      { en: 'fair compromise', vi: 'thỏa hiệp công bằng' },
      { en: 'compromise with', vi: 'thỏa hiệp với' },
    ],
    wordFamily: [
      { word: 'compromising', pos: 'adj', vi: 'dễ thỏa hiệp, gây tổn hại' },
      { word: 'uncompromising', pos: 'adj', vi: 'kiên quyết, không nhượng bộ' },
    ],
    examples: [
      {
        en: 'Why don’t we reach a fair compromise?',
        vi: 'Tại sao chúng ta không đạt một sự thỏa hiệp công bằng nhỉ?',
        source: 'Hội thoại thực tế',
      },
      {
        en: 'Good relationships always involve some compromise.',
        vi: 'Những mối quan hệ tốt đẹp luôn cần có sự nhường nhịn.',
        source: 'DailyDictation',
      },
    ],
    createdAt: new Date(Date.now() - 120000).toISOString(),
  },
];

const state = {
  allWords: [],
  lists: [{ id: 'default', name: DEFAULT_LIST_NAME }],
  activeList: '__ALL__',
  shuffleOrder: false,
  filteredWords: [],
  currentIndex: 0,
  isPlaying: false,
  wakeLock: null,
  config: loadJsonStorage(STORAGE_CONFIG_KEY, { apiUrl: '', apiToken: '' }),
  settings: loadSettingsWithMigration({
    autoNext: true,
    playbackRate: 1.0,
    wordRepeats: 2,
    pauseMs: 700,
    speakMeaningPrefix: false,
    speakExampleVi: true,
    recallMode: false,
    repeatWordAtEnd: true,
    speakCollocations: true,
    speakWordFamily: true,
    hideMeaning: false,
  }),
};

// DOM Elements
const playlistSelect = document.getElementById('playlist-select');
const btnOrder = document.getElementById('btn-order');
const setupBanner = document.getElementById('setup-banner');
const emptyState = document.getElementById('empty-state');
const wordCard = document.getElementById('word-card');

const wordCounter = document.getElementById('word-counter');
const audioStatusNote = document.getElementById('audio-status-note');
const stepWord = document.getElementById('step-word');
const stepMeaning = document.getElementById('step-meaning');
const wordTextEl = document.getElementById('word-text');
const wordPosEl = document.getElementById('word-pos');
const wordPhoneticEl = document.getElementById('word-phonetic');
const wordMeaningEl = document.getElementById('word-meaning');
const collocationsSection = document.getElementById('collocations-section');
const collocationsListEl = document.getElementById('collocations-list');
const stepFamily = document.getElementById('step-family');
const familyListEl = document.getElementById('family-list');
const examplesListEl = document.getElementById('examples-list');

const btnTogglePriority = document.getElementById('btn-toggle-priority');
const btnToggleMastered = document.getElementById('btn-toggle-mastered');
const btnYouGlish = document.getElementById('btn-youglish');
const btnHideMeaning = document.getElementById('btn-hide-meaning');
const btnManageLists = document.getElementById('btn-manage-lists');
const btnEditWord = document.getElementById('btn-edit-word');

const chkAutoNext = document.getElementById('chk-auto-next');
const btnRecall = document.getElementById('btn-recall');
const btnSpeed = document.getElementById('btn-speed');
const btnWakeLock = document.getElementById('btn-wakelock');
const btnPrev = document.getElementById('btn-prev');
const btnPlayPause = document.getElementById('btn-play-pause');
const btnNext = document.getElementById('btn-next');

const mainAudio = document.getElementById('main-audio');
const engine = new AudioEngine(mainAudio);

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch (_) {
    return { ...fallback };
  }
}

function loadSettingsWithMigration(fallback) {
  try {
    const rawV2 = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (rawV2) {
      return { ...fallback, ...JSON.parse(rawV2) };
    }
    const rawV1 = localStorage.getItem('dd_vocab_settings_v1');
    if (rawV1) {
      const old = JSON.parse(rawV1);
      const migrated = {
        ...fallback,
        ...old,
        speakMeaningPrefix: false, // bỏ đọc tiền tố "Nghĩa tiếng Việt:" theo yêu cầu mới
      };
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch (_) {}
  return { ...fallback };
}

function saveConfig() {
  localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(state.config));
  if (window.DbCache && window.DbCache.saveConfig) {
    window.DbCache.saveConfig(state.config).catch(() => {});
  }
}

function saveSettings() {
  localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(state.settings));
}

function readHashCredentials() {
  if (!window.location.hash || window.location.hash.length < 2) return;
  try {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const api = params.get('api');
    const token = params.get('token');
    if (api) {
      state.config.apiUrl = api.trim();
      state.config.apiToken = (token || '').trim();
      saveConfig();
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch (_) {}
}

function setupAudioEngineCallbacks() {
  engine.onStepChange = (stepId) => {
    stepWord.classList.toggle('speaking', stepId === 'word');
    stepMeaning.classList.toggle('speaking', stepId === 'meaning');
    stepFamily.classList.toggle('speaking', stepId === 'family');
    document.querySelectorAll('.collocation-pill').forEach((el) => {
      el.classList.toggle('speaking', el.dataset.stepId === stepId);
    });
    document.querySelectorAll('.example-item').forEach((el) => {
      el.classList.toggle('speaking', el.dataset.stepId === stepId);
    });
  };

  engine.onStateChange = (playing) => {
    state.isPlaying = playing;
    btnPlayPause.textContent = playing ? '⏸ Tạm dừng' : '▶ Phát';
    btnPlayPause.classList.toggle('playing', playing);
  };

  engine.onStatusNote = (msg) => {
    audioStatusNote.textContent = msg;
  };

  engine.onLoadingChange = (loading) => {
    if (loading) {
      btnPlayPause.textContent = '⏳ Đang tải...';
    } else {
      btnPlayPause.textContent = state.isPlaying ? '⏸ Tạm dừng' : '▶ Phát';
    }
  };

  engine.onWordEnded = () => {
    const cur = getCurrentWord();
    if (cur) {
      cur.reviewCount = Number(cur.reviewCount || 0) + 1;
      cur.lastReviewedAt = new Date().toISOString();
      window.DbCache.saveVocabSnapshot(state.allWords, state.lists).catch(() => {});
      if (state.config.apiUrl && !String(cur.id).startsWith('demo-')) {
        apiPost('markReviewed', { id: cur.id }).catch(() => {});
      }
    }

    if (state.settings.autoNext && state.filteredWords.length > 0) {
      moveNext(true);
    } else {
      state.isPlaying = false;
      btnPlayPause.textContent = '▶ Phát';
      btnPlayPause.classList.remove('playing');
    }
  };

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => startOrResumePlayback());
      navigator.mediaSession.setActionHandler('pause', () => engine.pause());
      navigator.mediaSession.setActionHandler('nexttrack', () => moveNext(true));
      navigator.mediaSession.setActionHandler('previoustrack', () => movePrev(true));
      navigator.mediaSession.setActionHandler('seekbackward', () => startOrResumePlayback());
      navigator.mediaSession.setActionHandler('seekforward', () => moveNext(true));
    } catch (_) {}
  }
}

async function init() {
  readHashCredentials();
  if (!state.config.apiUrl && window.DbCache && window.DbCache.loadConfig) {
    const idbConfig = await window.DbCache.loadConfig();
    if (idbConfig && idbConfig.apiUrl) {
      state.config = { ...state.config, ...idbConfig };
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(state.config));
    }
  }
  setupAudioEngineCallbacks();
  syncSettingsUI();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Load instant cached snapshot first
  const cached = await window.DbCache.loadVocabSnapshot();
  if (cached && Array.isArray(cached.words) && cached.words.length > 0) {
    state.allWords = sortNewestFirst(cached.words);
    state.lists = ensureDefaultListIn(cached.lists || []);
  } else if (!state.config.apiUrl) {
    state.allWords = sortNewestFirst(DEMO_WORDS);
    state.lists = [{ id: 'default', name: DEFAULT_LIST_NAME }];
  }

  updateBannerVisibility();
  rebuildFilteredWords(true);

  if (state.config.apiUrl) {
    await syncFromServer(true);
  }
}

function ensureDefaultListIn(lists) {
  const arr = Array.isArray(lists) ? [...lists] : [];
  if (!arr.some((l) => l.name === DEFAULT_LIST_NAME)) {
    arr.unshift({ id: 'default', name: DEFAULT_LIST_NAME });
  }
  return arr;
}

function sortNewestFirst(words) {
  return [...words].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function updateBannerVisibility() {
  setupBanner.style.display = state.config.apiUrl ? 'none' : 'flex';
}

async function syncFromServer(keepOnFirstWord) {
  if (!state.config.apiUrl) return { ok: false, error: 'Chưa có URL Apps Script' };

  try {
    audioStatusNote.textContent = 'Đang đồng bộ từ Google Sheets...';
    const url = new URL(state.config.apiUrl);
    url.searchParams.set('action', 'getAll');
    if (state.config.apiToken) url.searchParams.set('token', state.config.apiToken);

    const res = await fetch(url.toString());
    const json = await res.json();
    if (!json.ok) {
      audioStatusNote.textContent = `Lỗi đồng bộ: ${json.error}`;
      return json;
    }

    state.allWords = sortNewestFirst(json.words || []);
    state.lists = ensureDefaultListIn(json.lists || []);
    await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);

    rebuildFilteredWords(keepOnFirstWord);
    audioStatusNote.textContent = `Đã đồng bộ ${state.allWords.length} từ`;

    // Preload top 2 words in background if connected
    preloadUpcoming(0);
    return { ok: true, count: state.allWords.length };
  } catch (err) {
    audioStatusNote.textContent = 'Đang dùng dữ liệu đã lưu trên máy';
    return { ok: false, error: err.message };
  }
}

async function apiPost(action, payload) {
  if (!state.config.apiUrl) {
    throw new Error('Chưa kết nối Google Apps Script URL');
  }
  const res = await fetch(state.config.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      token: state.config.apiToken || '',
      ...payload,
    }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Lỗi API');
  return json;
}

function renderPlaylistSelect() {
  const prevValue = state.activeList;
  playlistSelect.innerHTML = '';

  const allOpt = document.createElement('option');
  allOpt.value = '__ALL__';
  allOpt.textContent = `📚 Tất cả (${state.allWords.length})`;
  playlistSelect.appendChild(allOpt);

  const srsDueCount = getSrsQueueWords().length;
  const srsOpt = document.createElement('option');
  srsOpt.value = '__SRS__';
  srsOpt.textContent = `🎯 Cần ôn hôm nay (${srsDueCount})`;
  playlistSelect.appendChild(srsOpt);

  const unmasteredCount = state.allWords.filter(
    (w) => !(w.lists || []).includes(MASTERED_LIST_NAME)
  ).length;
  const unmasteredOpt = document.createElement('option');
  unmasteredOpt.value = '__UNMASTERED__';
  unmasteredOpt.textContent = `🆕 Chưa thuộc (${unmasteredCount})`;
  playlistSelect.appendChild(unmasteredOpt);

  for (const list of state.lists) {
    if (list.name === MASTERED_LIST_NAME) continue;
    const count = state.allWords.filter((w) => (w.lists || []).includes(list.name)).length;
    const opt = document.createElement('option');
    opt.value = list.name;
    opt.textContent = `⭐ ${list.name} (${count})`;
    playlistSelect.appendChild(opt);
  }

  playlistSelect.value = [...playlistSelect.options].some((o) => o.value === prevValue)
    ? prevValue
    : '__ALL__';
  state.activeList = playlistSelect.value;
}

function getSrsQueueWords() {
  const now = Date.now();
  const intervalsHours = [0, 12, 36, 72, 168]; // Leitner: 0h, 12h, 1.5 ngày, 3 ngày, 7 ngày
  return state.allWords
    .filter((w) => !(w.lists || []).includes(MASTERED_LIST_NAME))
    .map((w) => {
      const rev = Number(w.reviewCount || 0);
      const interval = intervalsHours[Math.min(rev, intervalsHours.length - 1)];
      const lastTs = w.lastReviewedAt ? Date.parse(w.lastReviewedAt) : 0;
      const hoursSince = lastTs ? (now - lastTs) / 3600000 : 9999;
      const isDue = rev === 0 || hoursSince >= interval;
      const isPriority = (w.lists || []).includes(DEFAULT_LIST_NAME);
      const score =
        (rev === 0 ? 100 : 0) +
        (isDue ? 60 : 0) +
        (isPriority ? 40 : 0) +
        (3 - Math.min(3, rev)) * 15;
      return { word: w, score, isDue };
    })
    .filter((item) => item.isDue || (item.word.lists || []).includes(DEFAULT_LIST_NAME))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(b.word.createdAt || '').localeCompare(String(a.word.createdAt || ''));
    })
    .map((item) => item.word);
}

function rebuildFilteredWords(resetToFirst) {
  renderPlaylistSelect();

  let list = [];
  if (state.activeList === '__ALL__') {
    list = [...state.allWords];
  } else if (state.activeList === '__SRS__') {
    list = getSrsQueueWords();
  } else if (state.activeList === '__UNMASTERED__') {
    list = state.allWords.filter((w) => !(w.lists || []).includes(MASTERED_LIST_NAME));
  } else {
    list = state.allWords.filter((w) => (w.lists || []).includes(state.activeList));
  }

  if (state.shuffleOrder) {
    list = shuffleArray(list);
  } else if (state.activeList !== '__SRS__') {
    list = sortNewestFirst(list);
  }

  const prevId = !resetToFirst && getCurrentWord() ? getCurrentWord().id : null;
  state.filteredWords = list;

  if (resetToFirst || !prevId) {
    state.currentIndex = 0;
  } else {
    const idx = state.filteredWords.findIndex((w) => w.id === prevId);
    state.currentIndex = idx >= 0 ? idx : 0;
  }

  renderCurrentWord();
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getCurrentWord() {
  return state.filteredWords[state.currentIndex] || null;
}

function renderCurrentWord() {
  const word = getCurrentWord();
  if (!word) {
    emptyState.style.display = 'block';
    wordCard.style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  wordCard.style.display = 'block';

  const orderLabel = state.shuffleOrder ? 'Ngẫu nhiên' : state.currentIndex === 0 ? 'Mới nhất' : 'Gần đây';
  const revCount = Number(word.reviewCount || 0);
  wordCounter.textContent = `Từ ${state.currentIndex + 1} / ${state.filteredWords.length} • ${orderLabel}${
    revCount > 0 ? ` • 🎧 ${revCount}l` : ''
  }`;

  wordTextEl.textContent = word.word;
  if (word.partOfSpeech) {
    wordPosEl.textContent = word.partOfSpeech;
    wordPosEl.style.display = 'inline-block';
  } else {
    wordPosEl.style.display = 'none';
  }
  wordPhoneticEl.textContent = word.phonetic || '(chưa có phiên âm)';
  wordMeaningEl.textContent = word.meaningVi || '⏳ Đang tự động tìm nghĩa tiếng Việt...';

  if (needsTranslationRepair(word)) {
    autoHealWordIfNeeded(word);
  }

  const inPriority = (word.lists || []).includes(DEFAULT_LIST_NAME);
  btnTogglePriority.classList.toggle('active', inPriority);
  btnTogglePriority.textContent = inPriority
    ? `⭐ Đang trong "${DEFAULT_LIST_NAME}"`
    : `☆ Luyện nghe nhiều`;

  const isMastered = (word.lists || []).includes(MASTERED_LIST_NAME);
  btnToggleMastered.classList.toggle('mastered-active', isMastered);
  btnToggleMastered.textContent = isMastered ? '✓ Đã thuộc' : '✓ Thuộc';

  if (btnYouGlish) {
    btnYouGlish.href = `https://youglish.com/pronounce/${encodeURIComponent(word.word)}/english/us`;
  }

  applyMeaningMaskState();

  // Render Collocations (Mục 1)
  const collocations = Array.isArray(word.collocations) ? word.collocations : [];
  collocationsListEl.innerHTML = '';
  if (collocations.length > 0) {
    collocationsSection.style.display = 'block';
    collocations.forEach((col, idx) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'collocation-pill';
      pill.dataset.stepId = `colloc-${idx}`;

      const enSpan = document.createElement('span');
      enSpan.className = 'colloc-en';
      enSpan.textContent = col.en || '';
      pill.appendChild(enSpan);

      if (col.vi) {
        const viSpan = document.createElement('span');
        viSpan.className = 'colloc-vi';
        viSpan.textContent = col.vi;
        pill.appendChild(viSpan);
      }

      pill.addEventListener('click', () => {
        engine.playPairList(`colloc-${idx}`, [{ en: col.en, vi: col.vi }], state.settings);
      });
      collocationsListEl.appendChild(pill);
    });
  } else {
    collocationsSection.style.display = 'none';
  }

  // Render examples
  examplesListEl.innerHTML = '';
  const examples = Array.isArray(word.examples) ? word.examples : [];
  if (examples.length === 0) {
    examplesListEl.innerHTML =
      '<div class="example-item"><div class="example-vi">Chưa có câu ví dụ cho từ này. Nhấn ✏️ để thêm.</div></div>';
  } else {
    examples.forEach((ex, idx) => {
      const div = document.createElement('div');
      div.className = 'example-item';
      div.dataset.stepId = `example-${idx}`;

      const top = document.createElement('div');
      top.className = 'example-top';
      const src = document.createElement('span');
      src.className = 'example-source';
      src.textContent = `💬 ${ex.source || 'Hội thoại thực tế'}`;
      const hint = document.createElement('span');
      hint.className = 'tap-hint';
      hint.textContent = '🔊 Nghe câu';
      top.appendChild(src);
      top.appendChild(hint);

      const en = document.createElement('div');
      en.className = 'example-en';
      en.innerHTML = highlightTargetWord(ex.en || '', word.word);

      div.appendChild(top);
      div.appendChild(en);

      if (ex.vi) {
        const vi = document.createElement('div');
        vi.className = 'example-vi';
        vi.textContent = ex.vi;
        div.appendChild(vi);
      }

      div.addEventListener('click', () => {
        engine.playExamplePair(word, idx, ex, state.settings);
      });

      examplesListEl.appendChild(div);
    });
  }

  // Render Word Family (Mục 6)
  const family = Array.isArray(word.wordFamily) ? word.wordFamily : [];
  familyListEl.innerHTML = '';
  if (family.length > 0) {
    stepFamily.style.display = 'block';
    family.forEach((f) => {
      const chip = document.createElement('span');
      chip.className = 'family-chip';
      chip.innerHTML = `<strong>${escapeHtml(f.word || '')}</strong>${
        f.pos ? `<span class="family-pos">(${escapeHtml(f.pos)})</span>` : ''
      }${f.vi ? ` <span class="family-vi">— ${escapeHtml(f.vi)}</span>` : ''}`;
      familyListEl.appendChild(chip);
    });
  } else {
    stepFamily.style.display = 'none';
  }

  engine.updateMediaSessionMetadata(word);
}

function highlightTargetWord(sentence, targetWord) {
  const esc = escapeHtml(sentence);
  const cleanTarget = String(targetWord || '').trim();
  if (!cleanTarget) return esc;
  try {
    const escapedRegex = cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return esc.replace(new RegExp(`(${escapedRegex})`, 'gi'), '<mark>$1</mark>');
  } catch (_) {
    return esc;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function preloadUpcoming(fromIndex) {
  if (!state.config.apiUrl || state.filteredWords.length === 0) return;
  for (let offset = 1; offset <= 2; offset++) {
    const idx = (fromIndex + offset) % state.filteredWords.length;
    const w = state.filteredWords[idx];
    if (w) engine.preloadWord(w, state.config, state.settings);
  }
}

async function startOrResumePlayback() {
  const word = getCurrentWord();
  if (!word) return;
  engine.unlockAudio();
  preloadUpcoming(state.currentIndex);
  await engine.playWord(word, state.config, state.settings);
}

function moveNext(autoPlay) {
  if (state.filteredWords.length === 0) return;
  state.currentIndex = (state.currentIndex + 1) % state.filteredWords.length;
  renderCurrentWord();
  if (autoPlay || state.isPlaying) {
    startOrResumePlayback();
  }
}

function movePrev(autoPlay) {
  if (state.filteredWords.length === 0) return;
  state.currentIndex =
    (state.currentIndex - 1 + state.filteredWords.length) % state.filteredWords.length;
  renderCurrentWord();
  if (autoPlay || state.isPlaying) {
    startOrResumePlayback();
  }
}

// Event bindings
btnPlayPause.addEventListener('click', () => {
  if (state.isPlaying) {
    engine.pause();
  } else if (mainAudio.src && mainAudio.paused && mainAudio.currentTime > 0 && !mainAudio.ended) {
    engine.resume(state.settings);
  } else {
    startOrResumePlayback();
  }
});

btnNext.addEventListener('click', () => moveNext(true));
btnPrev.addEventListener('click', () => movePrev(true));

stepWord.addEventListener('click', () => {
  const w = getCurrentWord();
  if (!w) return;
  engine.playSingleStep(w, 'word', w.word, 'en', w.audioUrl, state.settings);
});

stepMeaning.addEventListener('click', (e) => {
  if (e.target.closest('#btn-hide-meaning')) return;
  if (state.settings.hideMeaning) {
    wordCard.classList.remove('meaning-masked');
  }
  const w = getCurrentWord();
  if (!w || !w.meaningVi) return;
  const chunks = engine.formatMeaningChunksForSpeech(
    w.meaningVi,
    state.settings.speakMeaningPrefix === true
  );
  engine.playSingleStep(w, 'meaning', chunks.join('; '), 'vi', '', state.settings);
});

stepFamily.addEventListener('click', () => {
  const w = getCurrentWord();
  if (!w || !Array.isArray(w.wordFamily) || w.wordFamily.length === 0) return;
  const pairs = w.wordFamily.slice(0, 4).map((f) => ({ en: f.word, vi: f.vi || '' }));
  engine.playPairList('family', pairs, state.settings);
});

btnHideMeaning.addEventListener('click', (e) => {
  e.stopPropagation();
  state.settings.hideMeaning = !state.settings.hideMeaning;
  saveSettings();
  applyMeaningMaskState();
});

function applyMeaningMaskState() {
  const hidden = Boolean(state.settings.hideMeaning);
  wordCard.classList.toggle('meaning-masked', hidden);
  btnHideMeaning.classList.toggle('active', hidden);
  btnHideMeaning.textContent = hidden ? '👁 Hiện' : '🙈 Ẩn';
}

btnRecall.addEventListener('click', () => {
  state.settings.recallMode = !state.settings.recallMode;
  saveSettings();
  syncSettingsUI();
  audioStatusNote.textContent = state.settings.recallMode
    ? 'Bật Tự nhớ: nghỉ 2.5s trước khi đọc nghĩa'
    : 'Tắt Tự nhớ: đọc nghĩa ngay';
});

playlistSelect.addEventListener('change', () => {
  state.activeList = playlistSelect.value;
  engine.stop();
  rebuildFilteredWords(true);
});

btnOrder.addEventListener('click', () => {
  state.shuffleOrder = !state.shuffleOrder;
  btnOrder.textContent = state.shuffleOrder ? '🔀 Ngẫu nhiên' : '🕒 Mới nhất';
  engine.stop();
  rebuildFilteredWords(true);
});

chkAutoNext.addEventListener('change', () => {
  state.settings.autoNext = chkAutoNext.checked;
  saveSettings();
});

btnSpeed.addEventListener('click', () => {
  const curIdx = SPEED_OPTIONS.indexOf(Number(state.settings.playbackRate));
  const nextSpeed = SPEED_OPTIONS[(curIdx + 1) % SPEED_OPTIONS.length];
  state.settings.playbackRate = nextSpeed;
  saveSettings();
  btnSpeed.textContent = `⚡ ${nextSpeed}x`;
  engine.setPlaybackRate(nextSpeed);
});

btnWakeLock.addEventListener('click', async () => {
  if (!('wakeLock' in navigator)) {
    alert('Trình duyệt này không hỗ trợ giữ sáng màn hình. Bạn vẫn có thể tắt màn hình để nghe bình thường!');
    return;
  }
  if (state.wakeLock) {
    await state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
    btnWakeLock.classList.remove('active');
    btnWakeLock.textContent = '🔆 Sáng';
  } else {
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      btnWakeLock.classList.add('active');
      btnWakeLock.textContent = '🔆 Đang sáng';
      state.wakeLock.addEventListener('release', () => {
        state.wakeLock = null;
        btnWakeLock.classList.remove('active');
        btnWakeLock.textContent = '🔆 Sáng';
      });
    } catch (_) {}
  }
});

// Toggle mastered status (1-tap)
btnToggleMastered.addEventListener('click', async () => {
  const word = getCurrentWord();
  if (!word) return;
  const isMastered = (word.lists || []).includes(MASTERED_LIST_NAME);
  const nextAdd = !isMastered;

  word.lists = nextAdd
    ? [...new Set([...(word.lists || []), MASTERED_LIST_NAME])]
    : (word.lists || []).filter((l) => l !== MASTERED_LIST_NAME);

  await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
  if (state.config.apiUrl && !String(word.id).startsWith('demo-')) {
    apiPost('toggleWordList', {
      id: word.id,
      listName: MASTERED_LIST_NAME,
      add: nextAdd,
    }).catch(() => {});
  }

  if (state.activeList === '__UNMASTERED__' && nextAdd) {
    rebuildFilteredWords(false);
    if (state.isPlaying) startOrResumePlayback();
  } else {
    renderCurrentWord();
    renderPlaylistSelect();
  }
});

// Touch swipe left/right on card to switch words easily on mobile
let touchStartX = 0;
let touchStartY = 0;
wordCard.addEventListener(
  'touchstart',
  (e) => {
    if (!e.touches || !e.touches[0]) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  },
  { passive: true }
);
wordCard.addEventListener(
  'touchend',
  (e) => {
    if (!e.changedTouches || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 65 && Math.abs(dy) < 48) {
      if (dx < 0) moveNext(state.isPlaying);
      else movePrev(state.isPlaying);
    }
  },
  { passive: true }
);

// Desktop keyboard shortcuts
document.addEventListener('keydown', (e) => {
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    btnPlayPause.click();
  } else if (e.code === 'ArrowRight') {
    e.preventDefault();
    moveNext(state.isPlaying);
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    movePrev(state.isPlaying);
  } else if (e.key === 'r' || e.key === 'R') {
    startOrResumePlayback();
  } else if (e.key === 's' || e.key === 'S') {
    btnTogglePriority.click();
  }
});

// Toggle priority list ("Luyện nghe nhiều")
btnTogglePriority.addEventListener('click', async () => {
  const word = getCurrentWord();
  if (!word) return;
  const exists = (word.lists || []).includes(DEFAULT_LIST_NAME);
  const nextAdd = !exists;

  // Optimistic local update
  word.lists = nextAdd
    ? [...new Set([...(word.lists || []), DEFAULT_LIST_NAME])]
    : (word.lists || []).filter((l) => l !== DEFAULT_LIST_NAME);
  renderCurrentWord();
  renderPlaylistSelect();
  await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);

  if (state.config.apiUrl && !String(word.id).startsWith('demo-')) {
    try {
      await apiPost('toggleWordList', {
        id: word.id,
        listName: DEFAULT_LIST_NAME,
        add: nextAdd,
      });
    } catch (err) {
      audioStatusNote.textContent = `Lỗi lưu danh sách: ${err.message}`;
    }
  }
});

// Modal helpers
function openModal(id) {
  document.getElementById(id).style.display = 'flex';
}
function closeModal(id) {
  document.getElementById(id).style.display = 'none';
}
document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.close));
});

// Add / Edit word modal
const modalWordTitle = document.getElementById('modal-word-title');
const editWordId = document.getElementById('edit-word-id');
const formWord = document.getElementById('form-word');
const formPhonetic = document.getElementById('form-phonetic');
const formMeaning = document.getElementById('form-meaning');
const formContext = document.getElementById('form-context');
const formPriority = document.getElementById('form-priority');
const btnSubmitWord = document.getElementById('btn-submit-word');
const btnReenrichWord = document.getElementById('btn-reenrich-word');
const btnDeleteWord = document.getElementById('btn-delete-word');

function openAddWordModal() {
  modalWordTitle.textContent = 'Thêm từ mới';
  editWordId.value = '';
  formWord.value = '';
  formPhonetic.value = '';
  formMeaning.value = '';
  formContext.value = '';
  formPriority.checked = state.activeList === DEFAULT_LIST_NAME;
  btnReenrichWord.style.display = 'none';
  btnDeleteWord.style.display = 'none';
  openModal('modal-word');
}

document.getElementById('btn-open-add').addEventListener('click', openAddWordModal);
document.getElementById('btn-empty-add').addEventListener('click', openAddWordModal);

btnEditWord.addEventListener('click', () => {
  const w = getCurrentWord();
  if (!w) return;
  modalWordTitle.textContent = `Sửa từ "${w.word}"`;
  editWordId.value = w.id;
  formWord.value = w.word;
  formPhonetic.value = w.phonetic || '';
  formMeaning.value = w.meaningVi || '';
  formContext.value = (w.examples && w.examples[0] && w.examples[0].en) || '';
  formPriority.checked = (w.lists || []).includes(DEFAULT_LIST_NAME);
  btnReenrichWord.style.display =
    state.config.apiUrl && !String(w.id).startsWith('demo-') ? 'inline-block' : 'none';
  btnDeleteWord.style.display = 'inline-block';
  openModal('modal-word');
});

btnReenrichWord.addEventListener('click', async () => {
  const id = editWordId.value.trim();
  if (!id || !state.config.apiUrl) return;
  btnReenrichWord.disabled = true;
  btnReenrichWord.textContent = 'Đang lấy ví dụ mới...';
  try {
    const res = await apiPost('reEnrichWord', {
      id,
      context: formContext.value.trim(),
    });
    const idx = state.allWords.findIndex((w) => w.id === id);
    if (idx >= 0) state.allWords[idx] = res.word;
    await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
    closeModal('modal-word');
    rebuildFilteredWords(false);
  } catch (err) {
    alert(`Lỗi lấy lại ví dụ: ${err.message}`);
  } finally {
    btnReenrichWord.disabled = false;
    btnReenrichWord.textContent = '🔄 Lấy lại ví dụ thực tế';
  }
});

document.getElementById('word-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = editWordId.value.trim();
  const word = formWord.value.trim();
  if (!word) return;

  btnSubmitWord.disabled = true;
  btnSubmitWord.textContent = 'Đang lưu & tự động lấy ví dụ...';

  try {
    if (state.config.apiUrl) {
      if (id && !id.startsWith('demo-')) {
        const existing = state.allWords.find((w) => w.id === id);
        const lists = formPriority.checked
          ? [...new Set([...((existing && existing.lists) || []), DEFAULT_LIST_NAME])]
          : ((existing && existing.lists) || []).filter((l) => l !== DEFAULT_LIST_NAME);

        let examples = existing && existing.examples ? [...existing.examples] : [];
        const ctx = formContext.value.trim();
        if (ctx && (!examples[0] || examples[0].en !== ctx)) {
          examples.unshift({ en: ctx, vi: '', source: 'Tự thêm' });
        }

        const res = await apiPost('updateWord', {
          id,
          word,
          phonetic: formPhonetic.value.trim(),
          meaningVi: formMeaning.value.trim(),
          examples: examples.slice(0, 3),
          lists,
        });
        const idx = state.allWords.findIndex((w) => w.id === id);
        if (idx >= 0) state.allWords[idx] = res.word;
      } else {
        const res = await apiPost('addWord', {
          word,
          phonetic: formPhonetic.value.trim(),
          meaningVi: formMeaning.value.trim(),
          sourceContext: formContext.value.trim(),
          lists: formPriority.checked ? [DEFAULT_LIST_NAME] : [],
          autoEnrich: true,
        });
        state.allWords = sortNewestFirst([
          res.word,
          ...state.allWords.filter((w) => w.id !== res.word.id && !String(w.id).startsWith('demo-')),
        ]);
        if (res.lemmaChanged) {
          audioStatusNote.textContent = `Đã chuẩn hóa từ gốc: ${res.word.word}`;
        }
      }
      await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
    } else {
      // Local demo save with automatic client-side translation if missing
      const enteredMeaning = formMeaning.value.trim();
      const enteredCtx = formContext.value.trim();
      const autoMeaning = enteredMeaning || (await clientTranslateWordVi(word)) || '(chưa có nghĩa)';
      let examples = [];
      if (enteredCtx) {
        const ctxVi = await clientTranslateSentenceVi(enteredCtx);
        examples = [{ en: enteredCtx, vi: ctxVi, source: 'Tự thêm' }];
      }
      const newObj = {
        id: id || `local-${Date.now()}`,
        word,
        phonetic: formPhonetic.value.trim(),
        meaningVi: autoMeaning,
        examples,
        lists: formPriority.checked ? [DEFAULT_LIST_NAME] : [],
        createdAt: new Date().toISOString(),
      };
      state.allWords = sortNewestFirst([
        newObj,
        ...state.allWords.filter((w) => w.id !== newObj.id),
      ]);
      await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
    }

    closeModal('modal-word');
    rebuildFilteredWords(!id);
  } catch (err) {
    alert(`Lỗi lưu từ: ${err.message}`);
  } finally {
    btnSubmitWord.disabled = false;
    btnSubmitWord.textContent = 'Lưu từ';
  }
});

btnDeleteWord.addEventListener('click', async () => {
  const id = editWordId.value.trim();
  if (!id || !confirm('Bạn chắc chắn muốn xóa từ này?')) return;
  try {
    if (state.config.apiUrl && !id.startsWith('demo-')) {
      await apiPost('deleteWord', { id });
    }
    state.allWords = state.allWords.filter((w) => w.id !== id);
    await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
    closeModal('modal-word');
    rebuildFilteredWords(false);
  } catch (err) {
    alert(`Lỗi xóa từ: ${err.message}`);
  }
});

// Queue & Custom Lists Modal
const queueSearch = document.getElementById('queue-search');
const queueListEl = document.getElementById('queue-list');
const queueCountEl = document.getElementById('queue-count');

document.getElementById('btn-open-queue').addEventListener('click', () => {
  renderQueueModal();
  openModal('modal-queue');
});

queueSearch.addEventListener('input', () => renderQueueModal());

document.getElementById('btn-sync-now').addEventListener('click', async () => {
  await syncFromServer(false);
  renderQueueModal();
});

const btnRepairMissing = document.getElementById('btn-repair-missing');
btnRepairMissing.addEventListener('click', async () => {
  const targets = state.allWords.filter((w) => needsTranslationRepair(w, true));
  if (targets.length === 0) {
    alert('Tất cả từ đều đã có đầy đủ nghĩa, cụm từ, gia đình từ và ví dụ!');
    return;
  }
  btnRepairMissing.disabled = true;
  let fixed = 0;
  for (let i = 0; i < targets.length; i++) {
    btnRepairMissing.textContent = `⏳ ${i + 1}/${targets.length}`;
    const ok = await autoHealWordIfNeeded(targets[i], true);
    if (ok) fixed++;
  }
  btnRepairMissing.disabled = false;
  btnRepairMissing.textContent = '🩺 Bổ sung';
  renderQueueModal();
  renderCurrentWord();
  alert(`Đã tự động bổ sung nghĩa & ví dụ cho ${fixed} từ!`);
});

const healingWordIds = new Set();
const attemptedHealIds = new Set();

function needsTranslationRepair(w, forceCheckAll) {
  if (!w || !w.word) return false;
  if (!forceCheckAll && attemptedHealIds.has(w.id)) return false;
  const noMeaning = !w.meaningVi || w.meaningVi === '(chưa có nghĩa tiếng Việt)';
  const noExamples = !Array.isArray(w.examples) || w.examples.length === 0;
  const noColloc = !Array.isArray(w.collocations) || w.collocations.length === 0;
  const noFamily = !Array.isArray(w.wordFamily) || w.wordFamily.length === 0;
  const missingExVi =
    Array.isArray(w.examples) && w.examples.some((ex) => ex && ex.en && !String(ex.vi || '').trim());
  return noMeaning || noExamples || missingExVi || noColloc || noFamily;
}

async function clientTranslateWordVi(word) {
  const clean = String(word || '').trim();
  if (!clean) return '';

  // 1. Browser Google Translate (multi-meaning dt=bd)
  try {
    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&dt=bd&q=${encodeURIComponent(
        clean
      )}`
    );
    if (res.ok) {
      const json = await res.json();
      const summary = formatBrowserMultiMeaning(json);
      if (summary) return summary;
    }
  } catch (_) {}

  // 2. MyMemory API fallback (returns matches[])
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=en|vi`
    );
    if (res.ok) {
      const json = await res.json();
      const terms = [];
      const seen = new Set();
      const addTerm = (t) => {
        const s = String(t || '').trim();
        if (s && s.toLowerCase() !== clean.toLowerCase() && !seen.has(s.toLowerCase()) && s.length <= 70) {
          seen.add(s.toLowerCase());
          terms.push(s);
        }
      };
      addTerm(json && json.responseData && json.responseData.translatedText);
      for (const m of (json && json.matches) || []) {
        if (terms.length >= 4) break;
        if (m && m.translation && String(m.segment || '').toLowerCase() === clean.toLowerCase()) {
          addTerm(m.translation);
        }
      }
      if (terms.length > 0) return terms.slice(0, 4).join(', ');
    }
  } catch (_) {}

  return '';
}

function formatBrowserMultiMeaning(tJson) {
  const tagMap = { noun: 'n', verb: 'v', adjective: 'adj', adverb: 'adv' };
  const primary =
    (tJson && Array.isArray(tJson[0]) && tJson[0].map((s) => (s && s[0]) || '').join('').trim()) ||
    '';
  if (!Array.isArray(tJson && tJson[1]) || tJson[1].length === 0) return primary;

  const groups = [];
  for (const entry of tJson[1].slice(0, 3)) {
    const pos = String((entry && entry[0]) || '').toLowerCase();
    const terms = Array.isArray(entry && entry[1]) ? entry[1].slice(0, 3) : [];
    if (terms.length > 0) groups.push({ tag: tagMap[pos] || pos, terms });
  }
  if (groups.length === 1) {
    const list = [...groups[0].terms];
    if (primary && !list.some((t) => t.toLowerCase() === primary.toLowerCase())) list.unshift(primary);
    return list.slice(0, 4).join(', ');
  }
  return groups.map((g) => `(${g.tag}) ${g.terms.join(', ')}`).join(' • ') || primary;
}

async function clientTranslateSentenceVi(sentence) {
  const clean = String(sentence || '').trim();
  if (!clean) return '';

  try {
    const res = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(
        clean
      )}`
    );
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json && json[0])) {
        const text = json[0].map((s) => (s && s[0]) || '').join('').trim();
        if (text && text.toLowerCase() !== clean.toLowerCase()) return text;
      }
    }
  } catch (_) {}

  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
        clean.slice(0, 300)
      )}&langpair=en|vi`
    );
    if (res.ok) {
      const json = await res.json();
      const text = (json && json.responseData && json.responseData.translatedText) || '';
      if (text && text.toLowerCase() !== clean.toLowerCase()) return text.trim();
    }
  } catch (_) {}

  return '';
}

async function autoHealWordIfNeeded(wordObj, forceRetry) {
  if (!wordObj || !wordObj.id || healingWordIds.has(wordObj.id)) return false;
  if (!needsTranslationRepair(wordObj, forceRetry)) return false;

  healingWordIds.add(wordObj.id);
  attemptedHealIds.add(wordObj.id);
  let changed = false;

  try {
    // 1. Try Apps Script reEnrichWord first if connected
    if (state.config.apiUrl && !String(wordObj.id).startsWith('demo-')) {
      try {
        const res = await apiPost('reEnrichWord', {
          id: wordObj.id,
          context: wordObj.sourceContext || '',
        });
        if (res && res.word) {
          Object.assign(wordObj, res.word);
          changed = true;
        }
      } catch (_) {}
    }

    // 2. Client-side fallback if meaningVi or any example.vi is STILL missing
    let needSheetUpdate = false;
    if (!wordObj.meaningVi || wordObj.meaningVi === '(chưa có nghĩa tiếng Việt)') {
      const vi = await clientTranslateWordVi(wordObj.word);
      if (vi) {
        wordObj.meaningVi = vi;
        changed = true;
        needSheetUpdate = true;
      }
    }

    if (Array.isArray(wordObj.examples)) {
      for (const ex of wordObj.examples) {
        if (ex && ex.en && !String(ex.vi || '').trim()) {
          const exVi = await clientTranslateSentenceVi(ex.en);
          if (exVi) {
            ex.vi = exVi;
            changed = true;
            needSheetUpdate = true;
          }
        }
      }
    }

    if (changed) {
      await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
      if (needSheetUpdate && state.config.apiUrl && !String(wordObj.id).startsWith('demo-')) {
        apiPost('updateWord', {
          id: wordObj.id,
          word: wordObj.word,
          phonetic: wordObj.phonetic || '',
          meaningVi: wordObj.meaningVi || '',
          examples: wordObj.examples || [],
        }).catch(() => {});
      }

      const active = getCurrentWord();
      if (active && active.id === wordObj.id) {
        renderCurrentWord();
      }
    } else {
      const active = getCurrentWord();
      if (active && active.id === wordObj.id && !wordObj.meaningVi) {
        wordMeaningEl.textContent = '(chưa có nghĩa tiếng Việt)';
      }
    }
    return changed;
  } finally {
    healingWordIds.delete(wordObj.id);
  }
}

document.getElementById('btn-create-list').addEventListener('click', async () => {
  const input = document.getElementById('new-list-name');
  const name = input.value.trim();
  if (!name) return;
  try {
    if (state.config.apiUrl) {
      await apiPost('createList', { name });
    }
    state.lists = ensureDefaultListIn([...state.lists, { id: `l-${Date.now()}`, name }]);
    await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
    input.value = '';
    renderPlaylistSelect();
    alert(`Đã tạo danh sách "${name}"!`);
  } catch (err) {
    alert(`Lỗi tạo danh sách: ${err.message}`);
  }
});

function renderQueueModal() {
  const q = queueSearch.value.trim().toLowerCase();
  const items = state.filteredWords.filter(
    (w) =>
      !q ||
      w.word.toLowerCase().includes(q) ||
      String(w.meaningVi || '')
        .toLowerCase()
        .includes(q)
  );
  queueCountEl.textContent = items.length;
  queueListEl.innerHTML = '';

  const current = getCurrentWord();
  items.forEach((w) => {
    const li = document.createElement('li');
    li.className = `queue-item${current && current.id === w.id ? ' current' : ''}`;
    li.innerHTML = `
      <div>
        <div class="queue-word">${escapeHtml(w.word)} <span style="color:#94a3b8;font-weight:400;font-size:12px;">${escapeHtml(w.phonetic || '')}</span></div>
        <div class="queue-meaning">${escapeHtml(w.meaningVi || '')}</div>
      </div>
      <div style="font-size:12px;color:#facc15;">${(w.lists || []).length ? '⭐ ' + escapeHtml(w.lists.join(', ')) : ''}</div>
    `;
    li.addEventListener('click', () => {
      const idx = state.filteredWords.findIndex((x) => x.id === w.id);
      if (idx >= 0) {
        state.currentIndex = idx;
        renderCurrentWord();
        closeModal('modal-queue');
        startOrResumePlayback();
      }
    });
    queueListEl.appendChild(li);
  });
}

// Assign word to multiple lists modal
btnManageLists.addEventListener('click', () => {
  const w = getCurrentWord();
  if (!w) return;
  document.getElementById('assign-word-name').textContent = w.word;
  const container = document.getElementById('assign-lists-container');
  container.innerHTML = '';

  state.lists
    .filter((list) => list.name !== MASTERED_LIST_NAME)
    .forEach((list) => {
    const row = document.createElement('label');
    row.className = 'assign-row';
    const checked = (w.lists || []).includes(list.name);
    row.innerHTML = `
      <span>⭐ ${escapeHtml(list.name)}</span>
      <input type="checkbox" ${checked ? 'checked' : ''} />
    `;
    const checkbox = row.querySelector('input');
    checkbox.addEventListener('change', async () => {
      const add = checkbox.checked;
      w.lists = add
        ? [...new Set([...(w.lists || []), list.name])]
        : (w.lists || []).filter((l) => l !== list.name);
      renderCurrentWord();
      renderPlaylistSelect();
      await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
      if (state.config.apiUrl && !String(w.id).startsWith('demo-')) {
        apiPost('toggleWordList', { id: w.id, listName: list.name, add }).catch(() => {});
      }
    });
    container.appendChild(row);
  });

  openModal('modal-assign-lists');
});

// Settings modal
const setApiUrl = document.getElementById('set-api-url');
const setApiToken = document.getElementById('set-api-token');
const setRepeats = document.getElementById('set-repeats');
const setPause = document.getElementById('set-pause');
const setSpeakPrefix = document.getElementById('set-speak-prefix');
const setSpeakExVi = document.getElementById('set-speak-ex-vi');
const setRepeatEnd = document.getElementById('set-repeat-end');
const setSpeakCollocations = document.getElementById('set-speak-collocations');
const setSpeakFamily = document.getElementById('set-speak-family');
const btnPrecacheOffline = document.getElementById('btn-precache-offline');
const settingsMsg = document.getElementById('settings-msg');

function syncSettingsUI() {
  setApiUrl.value = state.config.apiUrl || '';
  setApiToken.value = state.config.apiToken || '';
  setRepeats.value = String(state.settings.wordRepeats || 2);
  setPause.value = String(state.settings.pauseMs || 700);
  setSpeakPrefix.checked = state.settings.speakMeaningPrefix === true;
  setSpeakExVi.checked = state.settings.speakExampleVi !== false;
  setRepeatEnd.checked = state.settings.repeatWordAtEnd !== false;
  setSpeakCollocations.checked = state.settings.speakCollocations !== false;
  setSpeakFamily.checked = state.settings.speakWordFamily !== false;
  chkAutoNext.checked = state.settings.autoNext !== false;
  btnSpeed.textContent = `⚡ ${Number(state.settings.playbackRate || 1.0)}x`;
  btnRecall.classList.toggle('active', Boolean(state.settings.recallMode));
  btnRecall.textContent = state.settings.recallMode ? '🧠 Tự nhớ: Bật' : '🧠 Tự nhớ: Tắt';
}

function openSettingsModal() {
  syncSettingsUI();
  settingsMsg.textContent = '';
  openModal('modal-settings');
}

document.getElementById('btn-open-settings').addEventListener('click', openSettingsModal);
document.getElementById('btn-banner-connect').addEventListener('click', openSettingsModal);

document.getElementById('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  state.config.apiUrl = setApiUrl.value.trim();
  state.config.apiToken = setApiToken.value.trim();
  state.settings.wordRepeats = Number(setRepeats.value || 2);
  state.settings.pauseMs = Number(setPause.value || 700);
  state.settings.speakMeaningPrefix = setSpeakPrefix.checked;
  state.settings.speakExampleVi = setSpeakExVi.checked;
  state.settings.repeatWordAtEnd = setRepeatEnd.checked;
  state.settings.speakCollocations = setSpeakCollocations.checked;
  state.settings.speakWordFamily = setSpeakFamily.checked;

  saveConfig();
  saveSettings();
  updateBannerVisibility();

  if (state.config.apiUrl) {
    settingsMsg.textContent = 'Đang kiểm tra kết nối và đồng bộ Google Sheets...';
    const res = await syncFromServer(true);
    settingsMsg.textContent = res.ok
      ? `✅ Kết nối thành công! Đã tải ${res.count} từ từ Google Sheets.`
      : `❌ Lỗi: ${res.error}`;
  } else {
    settingsMsg.textContent = '✅ Đã lưu cài đặt âm thanh!';
  }
});

btnPrecacheOffline.addEventListener('click', async () => {
  if (!state.config.apiUrl) {
    settingsMsg.textContent = 'Hãy kết nối Google Sheets URL trước khi tải sẵn offline.';
    return;
  }
  if (state.filteredWords.length === 0) return;

  btnPrecacheOffline.disabled = true;
  settingsMsg.textContent = 'Đang chuẩn bị âm thanh offline...';
  const count = await engine.precacheWords(
    state.filteredWords,
    state.config,
    state.settings,
    (cur, total) => {
      settingsMsg.textContent = `📥 Đang tải sẵn audio ${cur} / ${total} từ...`;
    }
  );
  btnPrecacheOffline.disabled = false;
  settingsMsg.textContent = `✅ Đã lưu sẵn ${count} từ vào bộ nhớ máy — đi qua chỗ mất mạng vẫn nghe mượt!`;
});

document.getElementById('btn-copy-phone-link').addEventListener('click', async () => {
  const api = setApiUrl.value.trim() || state.config.apiUrl;
  const token = setApiToken.value.trim() || state.config.apiToken;
  const hash = new URLSearchParams();
  if (api) hash.set('api', api);
  if (token) hash.set('token', token);
  const fullUrl = `${window.location.origin}${window.location.pathname}#${hash.toString()}`;
  try {
    await navigator.clipboard.writeText(fullUrl);
    settingsMsg.textContent = '✅ Đã copy link! Hãy gửi qua Zalo/Messenger để mở trên điện thoại.';
  } catch (_) {
    prompt('Copy link này để mở trên điện thoại:', fullUrl);
  }
});

const btnPracticeSpeaking = document.getElementById('btn-practice-speaking');
if (btnPracticeSpeaking) {
  btnPracticeSpeaking.addEventListener('click', () => {
    const cur = getCurrentWord();
    if (window.SpeakingStudio && typeof window.SpeakingStudio.openWithWord === 'function') {
      window.SpeakingStudio.openWithWord(cur);
    }
  });
}

async function clientLookupDictionaryEn(word) {
  const clean = String(word || '').trim().toLowerCase();
  if (!clean || clean.split(/\s+/).length > 3) return null;
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`);
    if (!res.ok) return null;
    const json = await res.json();
    const entry = Array.isArray(json) ? json[0] : null;
    if (!entry) return null;

    let phonetic = entry.phonetic || '';
    let audioUrl = '';
    for (const p of entry.phonetics || []) {
      if (!phonetic && p && p.text) phonetic = p.text;
      if (p && p.audio) {
        if (p.audio.includes('-us.') || !audioUrl) {
          audioUrl = p.audio;
        }
      }
    }

    const posList = [];
    const examples = [];
    for (const m of entry.meanings || []) {
      if (m && m.partOfSpeech && !posList.includes(m.partOfSpeech)) {
        posList.push(m.partOfSpeech);
      }
      for (const def of m?.definitions || []) {
        if (def && def.example && examples.length < 2) {
          examples.push({ en: def.example, vi: '', source: 'Dictionary' });
        }
      }
    }

    for (const ex of examples) {
      ex.vi = await clientTranslateSentenceVi(ex.en);
    }

    return {
      phonetic,
      audioUrl,
      partOfSpeech: posList.slice(0, 2).join(', '),
      examples,
    };
  } catch (_) {
    return null;
  }
}

window.ddVocabApi = {
  pauseListening() {
    engine.pause();
  },
  hasWord(word) {
    const clean = String(word || '').trim().toLowerCase();
    return Boolean(clean && state.allWords.some((w) => String(w.word || '').trim().toLowerCase() === clean));
  },
  jumpToWord(wordIdOrText) {
    const key = String(wordIdOrText || '').trim().toLowerCase();
    if (!key) return;
    let idx = state.filteredWords.findIndex(
      (w) => String(w.id || '').toLowerCase() === key || String(w.word || '').trim().toLowerCase() === key
    );
    if (idx === -1) {
      state.activeList = '__ALL__';
      rebuildFilteredWords(true);
      idx = state.filteredWords.findIndex(
        (w) => String(w.id || '').toLowerCase() === key || String(w.word || '').trim().toLowerCase() === key
      );
    }
    if (idx >= 0) {
      state.currentIndex = idx;
      renderCurrentWord();
    }
    if (window.SpeakingStudio && typeof window.SpeakingStudio.switchTab === 'function') {
      window.SpeakingStudio.switchTab('listen');
    }
  },
  async saveWordFromSpeaking({
    word,
    phonetic = '',
    meaningVi = '',
    tipVi = '',
    contextSentence = '',
    priority = true,
  }) {
    const cleanWord = String(word || '').trim();
    if (!cleanWord) return null;
    try {
      const targetLists = priority ? [DEFAULT_LIST_NAME] : [];
      const cleanContext = String(contextSentence || '').trim();
      const existing = state.allWords.find(
        (w) => String(w.word || '').trim().toLowerCase() === cleanWord.toLowerCase()
      );

      if (existing && !String(existing.id).startsWith('demo-')) {
        if (priority && !(existing.lists || []).includes(DEFAULT_LIST_NAME)) {
          existing.lists = [...(existing.lists || []), DEFAULT_LIST_NAME];
        }
        if (cleanContext && !(existing.examples || []).some((e) => e.en === cleanContext)) {
          const ctxVi = await clientTranslateSentenceVi(cleanContext);
          existing.examples = [
            { en: cleanContext, vi: ctxVi || tipVi || '', source: 'Hội thoại AI' },
            ...(existing.examples || []),
          ];
        }
        if (meaningVi.trim() && (!existing.meaningVi || existing.meaningVi === '(chưa có nghĩa tiếng Việt)')) {
          existing.meaningVi = meaningVi.trim();
        }
        await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
        rebuildFilteredWords(false);
        return { ok: true, id: existing.id, word: existing, alreadyExisted: true };
      }

      if (state.config.apiUrl) {
        const sourceCtx = cleanContext || (tipVi ? `Luyện nói AI: ${tipVi}` : 'Luyện nói AI');
        const res = await apiPost('addWord', {
          word: cleanWord,
          phonetic: phonetic.trim(),
          meaningVi: meaningVi.trim(),
          sourceContext: sourceCtx,
          lists: targetLists,
          autoEnrich: true,
        });
        state.allWords = sortNewestFirst([
          res.word,
          ...state.allWords.filter((w) => w.id !== res.word.id && !String(w.id).startsWith('demo-')),
        ]);
        await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
        rebuildFilteredWords(false);
        return { ok: true, id: res.word.id, word: res.word, alreadyExisted: false };
      }

      const [autoMeaning, dictInfo, ctxVi] = await Promise.all([
        meaningVi.trim() ? Promise.resolve(meaningVi.trim()) : clientTranslateWordVi(cleanWord),
        clientLookupDictionaryEn(cleanWord),
        cleanContext ? clientTranslateSentenceVi(cleanContext) : Promise.resolve(''),
      ]);

      const examples = [];
      if (cleanContext) {
        examples.push({ en: cleanContext, vi: ctxVi || tipVi || '', source: 'Hội thoại AI' });
      } else if (tipVi) {
        examples.push({ en: cleanWord, vi: tipVi, source: 'Luyện nói AI' });
      }
      if (dictInfo && Array.isArray(dictInfo.examples)) {
        for (const ex of dictInfo.examples) {
          if (!examples.some((e) => e.en === ex.en)) examples.push(ex);
        }
      }

      const newObj = {
        id: `speak-${Date.now()}`,
        word: cleanWord,
        phonetic: phonetic.trim() || dictInfo?.phonetic || '',
        partOfSpeech: dictInfo?.partOfSpeech || '',
        audioUrl: dictInfo?.audioUrl || '',
        meaningVi: autoMeaning || '(chưa có nghĩa tiếng Việt)',
        examples,
        lists: targetLists,
        createdAt: new Date().toISOString(),
      };
      state.allWords = sortNewestFirst([
        newObj,
        ...state.allWords.filter((w) => !String(w.id).startsWith('demo-')),
      ]);
      await window.DbCache.saveVocabSnapshot(state.allWords, state.lists);
      rebuildFilteredWords(false);
      return { ok: true, id: newObj.id, word: newObj, alreadyExisted: false };
    } catch (_) {
      return null;
    }
  },
};

init();
