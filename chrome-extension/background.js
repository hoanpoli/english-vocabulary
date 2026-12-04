const DEFAULT_LIST_NAME = 'Luyện nghe nhiều';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'save-to-dd-vocab',
    title: 'Lưu "%s" vào DailyDictation Vocab',
    contexts: ['selection'],
  });

  chrome.storage.local.get(['lists'], (res) => {
    if (!Array.isArray(res.lists) || res.lists.length === 0) {
      chrome.storage.local.set({ lists: [DEFAULT_LIST_NAME] });
    }
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'save-to-dd-vocab') return;
  const word = cleanSelectedText(info.selectionText || '');
  if (!word) return;

  const result = await saveWordToStore({
    word,
    sourceUrl: tab && tab.url ? tab.url : info.pageUrl || '',
    sourceContext: '',
    lists: [],
  });

  if (tab && tab.id) {
    chrome.tabs
      .sendMessage(tab.id, {
        type: 'DD_TOAST',
        ok: result.ok,
        message: result.ok
          ? `Đã lưu "${word}"${result.synced ? ' lên Google Sheets' : ' (lưu tạm)'}`
          : `Lỗi lưu "${word}": ${result.error}`,
      })
      .catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === 'LOOKUP_WORD') {
    quickLookup(msg.word)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg.type === 'SAVE_WORD') {
    saveWordToStore(msg.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg.type === 'GET_STATE') {
    chrome.storage.local.get(
      ['apiUrl', 'apiToken', 'webAppUrl', 'recentWords', 'lists', 'pendingSync'],
      (res) => {
        sendResponse({
          ok: true,
          apiUrl: res.apiUrl || '',
          apiToken: res.apiToken || '',
          webAppUrl: res.webAppUrl || '',
          recentWords: res.recentWords || [],
          lists: res.lists && res.lists.length ? res.lists : [DEFAULT_LIST_NAME],
          pendingSync: res.pendingSync || [],
        });
      }
    );
    return true;
  }

  if (msg.type === 'SYNC_FROM_SHEET') {
    syncFromSheet()
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg.type === 'FLUSH_PENDING') {
    flushPendingSync()
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});

function cleanSelectedText(text) {
  return String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
    .trim()
    .slice(0, 80);
}

async function quickLookup(word) {
  const clean = cleanSelectedText(word);
  if (!clean) return { word: '', baseWord: '', phonetic: '', partOfSpeech: '', meaningVi: '', audioUrl: '' };

  let baseWord = clean;
  let dictJson = null;

  try {
    const dictRes = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean.toLowerCase())}`
    );
    if (dictRes.ok) {
      dictJson = await dictRes.json();
      const lemma = extractLemmaFromDict(dictJson, clean.toLowerCase());
      if (lemma && lemma !== clean.toLowerCase()) {
        baseWord = lemma;
        const baseRes = await fetch(
          `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(baseWord)}`
        );
        if (baseRes.ok) dictJson = await baseRes.json();
      }
    }
  } catch (_) {}

  let phonetic = '';
  let partOfSpeech = '';
  let audioUrl = '';

  if (Array.isArray(dictJson) && dictJson[0]) {
    const entry = dictJson[0];
    phonetic = entry.phonetic || '';
    if (Array.isArray(entry.phonetics)) {
      for (const ph of entry.phonetics) {
        if (!phonetic && ph.text) phonetic = ph.text;
        if (!audioUrl && ph.audio) audioUrl = ph.audio;
        if (ph.audio && ph.audio.includes('-us.mp3')) audioUrl = ph.audio;
      }
    }
    if (Array.isArray(entry.meanings) && entry.meanings.length > 0) {
      partOfSpeech = entry.meanings
        .map((m) => m.partOfSpeech)
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');
    }
  }

  let meaningVi = '';
  try {
    const transRes = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&dt=bd&q=${encodeURIComponent(
        baseWord
      )}`
    );
    if (transRes.ok) {
      const tJson = await transRes.json();
      meaningVi = formatMultiMeaningPreview(tJson);
    }
  } catch (_) {}

  if (!meaningVi) {
    meaningVi = await fetchMyMemoryFallback(baseWord);
  }

  return { word: clean, baseWord, phonetic, partOfSpeech, meaningVi, audioUrl };
}

async function fetchMyMemoryFallback(text) {
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|vi`
    );
    if (!res.ok) return '';
    const json = await res.json();
    const terms = [];
    const seen = new Set();
    const add = (t) => {
      const s = String(t || '').trim();
      if (s && s.toLowerCase() !== text.toLowerCase() && !seen.has(s.toLowerCase()) && s.length <= 70) {
        seen.add(s.toLowerCase());
        terms.push(s);
      }
    };
    add(json && json.responseData && json.responseData.translatedText);
    for (const m of (json && json.matches) || []) {
      if (terms.length >= 4) break;
      if (m && m.translation && String(m.segment || '').toLowerCase() === text.toLowerCase()) {
        add(m.translation);
      }
    }
    return terms.slice(0, 4).join(', ');
  } catch (_) {
    return '';
  }
}

function extractLemmaFromDict(entries, lower) {
  if (!Array.isArray(entries)) return '';
  const regex =
    /^(?:plural|simple past(?: tense)?(?: and past participle)?|past tense(?: and past participle)?|past participle|present participle|third-person singular(?: simple present)?(?: indicative)?|comparative|superlative)(?:\s+form)?\s+of\s+([a-z-]+)\b/i;
  let found = '';
  let nonForm = 0;
  for (const e of entries) {
    for (const m of e.meanings || []) {
      for (const d of m.definitions || []) {
        const def = String(d.definition || '').trim();
        const match = def.match(regex);
        if (match && match[1]) {
          if (!found) found = match[1].toLowerCase();
        } else if (def) {
          nonForm++;
        }
      }
    }
  }
  if (found && found !== lower && (nonForm === 0 || /s$/.test(lower))) {
    return found;
  }
  return '';
}

function formatMultiMeaningPreview(tJson) {
  const tagMap = { noun: 'n', verb: 'v', adjective: 'adj', adverb: 'adv' };
  const primary = (tJson && tJson[0] && tJson[0][0] && tJson[0][0][0]) || '';
  if (!Array.isArray(tJson && tJson[1]) || tJson[1].length === 0) return primary;

  const groups = [];
  for (const entry of tJson[1].slice(0, 3)) {
    const pos = String((entry && entry[0]) || '').toLowerCase();
    const terms = Array.isArray(entry && entry[1]) ? entry[1].slice(0, 3) : [];
    if (terms.length > 0) {
      groups.push({ tag: tagMap[pos] || pos, terms });
    }
  }
  if (groups.length === 1) {
    const list = [...groups[0].terms];
    if (primary && !list.some((t) => t.toLowerCase() === primary.toLowerCase())) {
      list.unshift(primary);
    }
    return list.slice(0, 4).join(', ');
  }
  return groups.map((g) => `(${g.tag}) ${g.terms.join(', ')}`).join(' • ') || primary;
}

async function saveWordToStore(payload) {
  const word = cleanSelectedText(payload.word);
  if (!word) return { ok: false, error: 'Từ trống.' };

  const cfg = await chrome.storage.local.get([
    'apiUrl',
    'apiToken',
    'recentWords',
    'pendingSync',
  ]);
  const apiUrl = (cfg.apiUrl || '').trim();
  const apiToken = (cfg.apiToken || '').trim();

  // If Google Apps Script URL is configured, save directly to Google Sheets
  if (apiUrl) {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'addWord',
          token: apiToken,
          word,
          phonetic: payload.phonetic || '',
          partOfSpeech: payload.partOfSpeech || '',
          meaningVi: payload.meaningVi || '',
          audioUrl: payload.audioUrl || '',
          lists: Array.isArray(payload.lists) ? payload.lists : [],
          sourceUrl: payload.sourceUrl || '',
          sourceContext: payload.sourceContext || '',
          autoEnrich: true,
        }),
      });
      const json = await response.json();
      if (!json.ok) {
        return { ok: false, error: json.error || 'Lỗi từ Google Sheets API' };
      }

      await prependRecentWord(json.word);
      return {
        ok: true,
        synced: true,
        word: json.word,
        lemmaChanged: Boolean(json.lemmaChanged),
        originalWord: json.originalWord || word,
      };
    } catch (err) {
      // Fallback to pending queue if offline or network error
      const localRecord = await buildLocalWordRecord(word, payload);
      const pending = Array.isArray(cfg.pendingSync) ? cfg.pendingSync : [];
      pending.unshift(localRecord);
      await chrome.storage.local.set({ pendingSync: pending.slice(0, 100) });
      await prependRecentWord(localRecord);
      return {
        ok: true,
        synced: false,
        word: localRecord,
        warning: 'Không kết nối được Sheets, đã lưu tạm để đồng bộ sau.',
      };
    }
  }

  // No apiUrl yet: save locally so user can test immediately
  const localRecord = await buildLocalWordRecord(word, payload);
  const pending = Array.isArray(cfg.pendingSync) ? cfg.pendingSync : [];
  pending.unshift(localRecord);
  await chrome.storage.local.set({ pendingSync: pending.slice(0, 100) });
  await prependRecentWord(localRecord);
  return { ok: true, synced: false, word: localRecord };
}

async function buildLocalWordRecord(word, payload) {
  const quick = await quickLookup(word);
  let ctxVi = '';
  if (payload.sourceContext) {
    try {
      const r = await fetch(
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(
          payload.sourceContext
        )}`
      );
      if (r.ok) {
        const j = await r.json();
        ctxVi = (j && Array.isArray(j[0]) && j[0].map((s) => (s && s[0]) || '').join('').trim()) || '';
      }
    } catch (_) {}
    if (!ctxVi) ctxVi = await fetchMyMemoryFallback(payload.sourceContext);
  }
  return {
    id: `local-${Date.now()}`,
    word: quick.baseWord || word,
    phonetic: payload.phonetic || quick.phonetic || '',
    partOfSpeech: payload.partOfSpeech || quick.partOfSpeech || '',
    meaningVi: payload.meaningVi || quick.meaningVi || '',
    audioUrl: payload.audioUrl || quick.audioUrl || '',
    examples: payload.sourceContext
      ? [{ en: payload.sourceContext, vi: ctxVi, source: 'DailyDictation' }]
      : [],
    lists: Array.isArray(payload.lists) ? payload.lists : [],
    sourceUrl: payload.sourceUrl || '',
    sourceContext: payload.sourceContext || '',
    createdAt: new Date().toISOString(),
  };
}

async function prependRecentWord(wordObj) {
  const { recentWords } = await chrome.storage.local.get(['recentWords']);
  const list = Array.isArray(recentWords) ? recentWords : [];
  const filtered = list.filter(
    (w) => String(w.word || '').toLowerCase() !== String(wordObj.word || '').toLowerCase()
  );
  filtered.unshift(wordObj);
  await chrome.storage.local.set({ recentWords: filtered.slice(0, 50) });
}

async function syncFromSheet() {
  const { apiUrl, apiToken } = await chrome.storage.local.get(['apiUrl', 'apiToken']);
  if (!apiUrl) return { ok: false, error: 'Chưa cấu hình URL Google Apps Script.' };

  const url = new URL(apiUrl);
  url.searchParams.set('action', 'getAll');
  if (apiToken) url.searchParams.set('token', apiToken);

  const res = await fetch(url.toString());
  const json = await res.json();
  if (!json.ok) return { ok: false, error: json.error || 'Sync failed' };

  const listNames = (json.lists || []).map((l) => l.name).filter(Boolean);
  if (!listNames.includes(DEFAULT_LIST_NAME)) listNames.unshift(DEFAULT_LIST_NAME);

  await chrome.storage.local.set({
    recentWords: (json.words || []).slice(0, 50),
    lists: listNames,
  });

  return { ok: true, count: (json.words || []).length };
}

async function flushPendingSync() {
  const { apiUrl, apiToken, pendingSync } = await chrome.storage.local.get([
    'apiUrl',
    'apiToken',
    'pendingSync',
  ]);
  if (!apiUrl || !Array.isArray(pendingSync) || pendingSync.length === 0) {
    return { ok: true, flushed: 0 };
  }

  let flushed = 0;
  const remaining = [];
  for (const item of pendingSync) {
    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'addWord',
          token: apiToken || '',
          word: item.word,
          phonetic: item.phonetic,
          partOfSpeech: item.partOfSpeech,
          meaningVi: item.meaningVi,
          audioUrl: item.audioUrl,
          lists: item.lists || [],
          sourceUrl: item.sourceUrl || '',
          sourceContext: item.sourceContext || '',
          autoEnrich: true,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        flushed++;
      } else {
        remaining.push(item);
      }
    } catch (_) {
      remaining.push(item);
    }
  }

  await chrome.storage.local.set({ pendingSync: remaining });
  if (flushed > 0) await syncFromSheet();
  return { ok: true, flushed, remaining: remaining.length };
}
