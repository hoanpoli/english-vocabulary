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
  if (!clean) return { word: '', phonetic: '', partOfSpeech: '', meaningVi: '', audioUrl: '' };

  const [dictRes, transRes] = await Promise.allSettled([
    fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean.toLowerCase())}`),
    fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&dt=bd&q=${encodeURIComponent(
        clean
      )}`
    ),
  ]);

  let phonetic = '';
  let partOfSpeech = '';
  let audioUrl = '';

  if (dictRes.status === 'fulfilled' && dictRes.value.ok) {
    try {
      const json = await dictRes.value.json();
      if (Array.isArray(json) && json[0]) {
        const entry = json[0];
        phonetic = entry.phonetic || '';
        if (Array.isArray(entry.phonetics)) {
          for (const ph of entry.phonetics) {
            if (!phonetic && ph.text) phonetic = ph.text;
            if (!audioUrl && ph.audio) audioUrl = ph.audio;
            if (ph.audio && ph.audio.includes('-us.mp3')) audioUrl = ph.audio;
          }
        }
        if (Array.isArray(entry.meanings) && entry.meanings[0]) {
          partOfSpeech = entry.meanings[0].partOfSpeech || '';
        }
      }
    } catch (_) {}
  }

  let meaningVi = '';
  if (transRes.status === 'fulfilled' && transRes.value.ok) {
    try {
      const tJson = await transRes.value.json();
      meaningVi = (tJson && tJson[0] && tJson[0][0] && tJson[0][0][0]) || '';
    } catch (_) {}
  }

  return { word: clean, phonetic, partOfSpeech, meaningVi, audioUrl };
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
      return { ok: true, synced: true, word: json.word };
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
  return {
    id: `local-${Date.now()}`,
    word,
    phonetic: payload.phonetic || quick.phonetic || '',
    partOfSpeech: payload.partOfSpeech || quick.partOfSpeech || '',
    meaningVi: payload.meaningVi || quick.meaningVi || '',
    audioUrl: payload.audioUrl || quick.audioUrl || '',
    examples: payload.sourceContext
      ? [{ en: payload.sourceContext, vi: '', source: 'DailyDictation' }]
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
