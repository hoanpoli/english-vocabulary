/**
 * DailyDictation Vocab & Audio Practice — Google Apps Script Backend
 * ------------------------------------------------------------------
 * Hướng dẫn cài đặt nhanh:
 * 1. Mở Google Sheets mới -> Tiện ích mở rộng (Extensions) -> Apps Script.
 * 2. Dán toàn bộ file này vào Code.gs và Lưu (Ctrl+S).
 * 3. Nhấn Triển khai (Deploy) -> Triển khai mới (New deployment) -> Ứng dụng web (Web app):
 *    - Thực thi dưới dạng (Execute as): Tôi (Me)
 *    - Người có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 4. Copy URL Web App và dán vào Chrome Extension + Trang Web luyện nghe.
 */

const SHEET_VOCAB = 'Vocabulary';
const SHEET_LISTS = 'Lists';
const DEFAULT_LIST_NAME = 'Luyện nghe nhiều';

const VOCAB_HEADERS = [
  'id',
  'word',
  'phonetic',
  'partOfSpeech',
  'meaningVi',
  'examplesJson',
  'audioUrl',
  'lists',
  'sourceUrl',
  'sourceContext',
  'createdAt',
  'reviewCount',
  'lastReviewedAt',
];

const LIST_HEADERS = ['id', 'name', 'description', 'createdAt'];

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!checkAuth_(params.token)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: sai mã token.' });
    }

    const action = params.action || 'ping';

    if (action === 'ping') {
      ensureSheets_();
      return jsonResponse_({
        ok: true,
        message: 'DailyDictation Vocab API is running',
        timestamp: new Date().toISOString(),
      });
    }

    if (action === 'getAll') {
      return jsonResponse_(getAllData_());
    }

    if (action === 'enrich') {
      const word = String(params.word || '').trim();
      const context = String(params.context || '').trim();
      if (!word) return jsonResponse_({ ok: false, error: 'Thiếu từ cần tra cứu.' });
      return jsonResponse_({ ok: true, data: enrichWord_(word, context) });
    }

    if (action === 'ttsBatch') {
      const rawItems = params.items ? JSON.parse(params.items) : [];
      return jsonResponse_(fetchTtsBatch_(rawItems));
    }

    return jsonResponse_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  try {
    const bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(bodyText);

    if (!checkAuth_(body.token)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: sai mã token.' });
    }

    const action = body.action || '';

    if (action === 'addWord') {
      return jsonResponse_(addOrUpdateWord_(body));
    }

    if (action === 'updateWord') {
      return jsonResponse_(updateWordFields_(body));
    }

    if (action === 'reEnrichWord') {
      return jsonResponse_(reEnrichWord_(body.id, body.context || ''));
    }

    if (action === 'deleteWord') {
      return jsonResponse_(deleteWord_(body.id));
    }

    if (action === 'toggleWordList') {
      return jsonResponse_(toggleWordList_(body.id, body.listName, body.add));
    }

    if (action === 'markReviewed') {
      return jsonResponse_(markReviewed_(body.id));
    }

    if (action === 'createList') {
      return jsonResponse_(createList_(body.name, body.description));
    }

    if (action === 'deleteList') {
      return jsonResponse_(deleteList_(body.name));
    }

    if (action === 'ttsBatch') {
      return jsonResponse_(fetchTtsBatch_(body.items || []));
    }

    if (action === 'enrich') {
      const word = String(body.word || '').trim();
      const context = String(body.context || '').trim();
      if (!word) return jsonResponse_({ ok: false, error: 'Thiếu từ cần tra cứu.' });
      return jsonResponse_({ ok: true, data: enrichWord_(word, context) });
    }

    return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function checkAuth_(token) {
  const secret = PropertiesService.getScriptProperties().getProperty('API_SECRET');
  if (!secret) return true;
  return String(token || '') === String(secret);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheets_() {
  const ss = getSpreadsheet_();

  let vocabSheet = ss.getSheetByName(SHEET_VOCAB);
  if (!vocabSheet) {
    vocabSheet = ss.insertSheet(SHEET_VOCAB);
    vocabSheet.appendRow(VOCAB_HEADERS);
    vocabSheet.setFrozenRows(1);
  } else if (vocabSheet.getLastRow() === 0) {
    vocabSheet.appendRow(VOCAB_HEADERS);
    vocabSheet.setFrozenRows(1);
  }

  let listsSheet = ss.getSheetByName(SHEET_LISTS);
  if (!listsSheet) {
    listsSheet = ss.insertSheet(SHEET_LISTS);
    listsSheet.appendRow(LIST_HEADERS);
    listsSheet.setFrozenRows(1);
    listsSheet.appendRow([
      Utilities.getUuid(),
      DEFAULT_LIST_NAME,
      'Danh sách ưu tiên để luyện nghe lặp lại khi lái xe',
      new Date().toISOString(),
    ]);
  } else if (listsSheet.getLastRow() === 0) {
    listsSheet.appendRow(LIST_HEADERS);
    listsSheet.setFrozenRows(1);
    listsSheet.appendRow([
      Utilities.getUuid(),
      DEFAULT_LIST_NAME,
      'Danh sách ưu tiên để luyện nghe lặp lại khi lái xe',
      new Date().toISOString(),
    ]);
  }

  return { vocabSheet: vocabSheet, listsSheet: listsSheet };
}

function getAllData_() {
  const sheets = ensureSheets_();
  const vocabRows = readObjects_(sheets.vocabSheet, VOCAB_HEADERS);
  const listRows = readObjects_(sheets.listsSheet, LIST_HEADERS);

  const words = vocabRows
    .filter(function (r) {
      return r.word && String(r.word).trim() !== '';
    })
    .map(normalizeWordRow_);

  // Sort newest first by createdAt descending
  words.sort(function (a, b) {
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });

  return {
    ok: true,
    words: words,
    lists: listRows.filter(function (l) {
      return l.name && String(l.name).trim() !== '';
    }),
  };
}

function readObjects_(sheet, headers) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values.map(function (row) {
    const obj = {};
    for (var i = 0; i < headers.length; i++) {
      obj[headers[i]] = row[i];
    }
    return obj;
  });
}

function normalizeWordRow_(r) {
  var examples = [];
  try {
    examples = r.examplesJson ? JSON.parse(r.examplesJson) : [];
  } catch (e) {
    examples = [];
  }

  var lists = [];
  try {
    lists = r.lists ? JSON.parse(r.lists) : [];
    if (!Array.isArray(lists)) lists = [];
  } catch (e) {
    lists = String(r.lists || '')
      .split(',')
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  return {
    id: String(r.id || ''),
    word: String(r.word || '').trim(),
    phonetic: String(r.phonetic || '').trim(),
    partOfSpeech: String(r.partOfSpeech || '').trim(),
    meaningVi: String(r.meaningVi || '').trim(),
    examples: examples,
    audioUrl: String(r.audioUrl || '').trim(),
    lists: lists,
    sourceUrl: String(r.sourceUrl || '').trim(),
    sourceContext: String(r.sourceContext || '').trim(),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt || ''),
    reviewCount: Number(r.reviewCount || 0),
    lastReviewedAt:
      r.lastReviewedAt instanceof Date
        ? r.lastReviewedAt.toISOString()
        : String(r.lastReviewedAt || ''),
  };
}

function addOrUpdateWord_(payload) {
  const word = String(payload.word || '').trim();
  if (!word) {
    return { ok: false, error: 'Từ mới không được để trống.' };
  }

  const sheets = ensureSheets_();
  const sheet = sheets.vocabSheet;
  const existing = readObjects_(sheet, VOCAB_HEADERS);

  // Check if word already exists (case-insensitive)
  const lower = word.toLowerCase();
  var foundRowIndex = -1;
  var foundRow = null;
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].word || '').trim().toLowerCase() === lower) {
      foundRowIndex = i + 2; // 1-based + header row
      foundRow = normalizeWordRow_(existing[i]);
      break;
    }
  }

  // Enrich automatically if phonetic, meaningVi, or examples weren't supplied
  var enriched = null;
  const needsEnrich =
    !payload.meaningVi ||
    !payload.phonetic ||
    !Array.isArray(payload.examples) ||
    payload.examples.length === 0;

  if (needsEnrich && payload.autoEnrich !== false) {
    enriched = enrichWord_(word, payload.sourceContext || '');
  }

  const nowIso = new Date().toISOString();
  const incomingLists = Array.isArray(payload.lists)
    ? payload.lists
    : payload.listName
    ? [payload.listName]
    : [];

  if (foundRowIndex > 0 && foundRow) {
    // Merge lists and update createdAt so it surfaces as recently practiced/added
    const mergedLists = Array.from(new Set(foundRow.lists.concat(incomingLists)));
    const updatedExamples =
      Array.isArray(payload.examples) && payload.examples.length > 0
        ? payload.examples
        : foundRow.examples.length > 0
        ? foundRow.examples
        : enriched
        ? enriched.examples
        : [];

    const updated = {
      id: foundRow.id || Utilities.getUuid(),
      word: foundRow.word,
      phonetic: payload.phonetic || foundRow.phonetic || (enriched ? enriched.phonetic : ''),
      partOfSpeech:
        payload.partOfSpeech || foundRow.partOfSpeech || (enriched ? enriched.partOfSpeech : ''),
      meaningVi: payload.meaningVi || foundRow.meaningVi || (enriched ? enriched.meaningVi : ''),
      examples: updatedExamples,
      audioUrl: payload.audioUrl || foundRow.audioUrl || (enriched ? enriched.audioUrl : ''),
      lists: mergedLists,
      sourceUrl: payload.sourceUrl || foundRow.sourceUrl || '',
      sourceContext: payload.sourceContext || foundRow.sourceContext || '',
      createdAt: nowIso,
      reviewCount: foundRow.reviewCount || 0,
      lastReviewedAt: foundRow.lastReviewedAt || '',
    };

    writeRowAt_(sheet, foundRowIndex, updated);
    return { ok: true, updated: true, word: updated };
  }

  const record = {
    id: Utilities.getUuid(),
    word: word,
    phonetic: payload.phonetic || (enriched ? enriched.phonetic : ''),
    partOfSpeech: payload.partOfSpeech || (enriched ? enriched.partOfSpeech : ''),
    meaningVi: payload.meaningVi || (enriched ? enriched.meaningVi : ''),
    examples:
      Array.isArray(payload.examples) && payload.examples.length > 0
        ? payload.examples
        : enriched
        ? enriched.examples
        : [],
    audioUrl: payload.audioUrl || (enriched ? enriched.audioUrl : ''),
    lists: incomingLists,
    sourceUrl: payload.sourceUrl || '',
    sourceContext: payload.sourceContext || '',
    createdAt: nowIso,
    reviewCount: 0,
    lastReviewedAt: '',
  };

  sheet.appendRow(wordObjToRow_(record));
  return { ok: true, created: true, word: record };
}

function updateWordFields_(payload) {
  const id = String(payload.id || '').trim();
  if (!id) return { ok: false, error: 'Thiếu ID từ vựng.' };

  const sheet = ensureSheets_().vocabSheet;
  const rows = readObjects_(sheet, VOCAB_HEADERS);

  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === id) {
      const current = normalizeWordRow_(rows[i]);
      var nextExamples = Array.isArray(payload.examples) ? payload.examples : current.examples;
      nextExamples = fillMissingExampleTranslations_(nextExamples);

      const updated = {
        id: current.id,
        word: payload.word !== undefined ? String(payload.word).trim() : current.word,
        phonetic: payload.phonetic !== undefined ? String(payload.phonetic).trim() : current.phonetic,
        partOfSpeech:
          payload.partOfSpeech !== undefined
            ? String(payload.partOfSpeech).trim()
            : current.partOfSpeech,
        meaningVi:
          payload.meaningVi !== undefined ? String(payload.meaningVi).trim() : current.meaningVi,
        examples: nextExamples,
        audioUrl: payload.audioUrl !== undefined ? String(payload.audioUrl).trim() : current.audioUrl,
        lists: Array.isArray(payload.lists) ? payload.lists : current.lists,
        sourceUrl:
          payload.sourceUrl !== undefined ? String(payload.sourceUrl).trim() : current.sourceUrl,
        sourceContext:
          payload.sourceContext !== undefined
            ? String(payload.sourceContext).trim()
            : current.sourceContext,
        createdAt: current.createdAt,
        reviewCount: current.reviewCount,
        lastReviewedAt: current.lastReviewedAt,
      };
      writeRowAt_(sheet, i + 2, updated);
      return { ok: true, word: updated };
    }
  }
  return { ok: false, error: 'Không tìm thấy từ với ID: ' + id };
}

function reEnrichWord_(id, extraContext) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Thiếu ID từ vựng.' };

  const sheet = ensureSheets_().vocabSheet;
  const rows = readObjects_(sheet, VOCAB_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === targetId) {
      const current = normalizeWordRow_(rows[i]);
      const enriched = enrichWord_(current.word, extraContext || current.sourceContext || '');
      current.phonetic = current.phonetic || enriched.phonetic;
      current.partOfSpeech = current.partOfSpeech || enriched.partOfSpeech;
      current.meaningVi = current.meaningVi || enriched.meaningVi;
      current.audioUrl = current.audioUrl || enriched.audioUrl;
      if (enriched.examples && enriched.examples.length > 0) {
        current.examples = enriched.examples;
      }
      writeRowAt_(sheet, i + 2, current);
      return { ok: true, word: current };
    }
  }
  return { ok: false, error: 'Không tìm thấy từ.' };
}

function deleteWord_(id) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Thiếu ID từ cần xóa.' };
  const sheet = ensureSheets_().vocabSheet;
  const rows = readObjects_(sheet, VOCAB_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === targetId) {
      sheet.deleteRow(i + 2);
      return { ok: true, deletedId: targetId };
    }
  }
  return { ok: false, error: 'Không tìm thấy từ để xóa.' };
}

function toggleWordList_(id, listName, forceAdd) {
  const targetId = String(id || '').trim();
  const targetList = String(listName || DEFAULT_LIST_NAME).trim();
  if (!targetId || !targetList) return { ok: false, error: 'Thiếu id hoặc tên danh sách.' };

  const sheets = ensureSheets_();
  ensureListExists_(sheets.listsSheet, targetList);

  const rows = readObjects_(sheets.vocabSheet, VOCAB_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === targetId) {
      const current = normalizeWordRow_(rows[i]);
      const exists = current.lists.indexOf(targetList) !== -1;
      const shouldAdd = forceAdd === true ? true : forceAdd === false ? false : !exists;

      var nextLists = current.lists.slice();
      if (shouldAdd && !exists) {
        nextLists.push(targetList);
      } else if (!shouldAdd && exists) {
        nextLists = nextLists.filter(function (l) {
          return l !== targetList;
        });
      }

      current.lists = nextLists;
      writeRowAt_(sheets.vocabSheet, i + 2, current);
      return { ok: true, word: current, added: shouldAdd };
    }
  }
  return { ok: false, error: 'Không tìm thấy từ.' };
}

function markReviewed_(id) {
  const targetId = String(id || '').trim();
  if (!targetId) return { ok: false, error: 'Thiếu ID.' };

  const sheet = ensureSheets_().vocabSheet;
  const rows = readObjects_(sheet, VOCAB_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === targetId) {
      const current = normalizeWordRow_(rows[i]);
      current.reviewCount = (current.reviewCount || 0) + 1;
      current.lastReviewedAt = new Date().toISOString();
      writeRowAt_(sheet, i + 2, current);
      return { ok: true, word: current };
    }
  }
  return { ok: false, error: 'Không tìm thấy từ.' };
}

function createList_(name, description) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return { ok: false, error: 'Tên danh sách không được để trống.' };

  const listsSheet = ensureSheets_().listsSheet;
  const created = ensureListExists_(listsSheet, cleanName, description || '');
  return { ok: true, list: created };
}

function deleteList_(name) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return { ok: false, error: 'Thiếu tên danh sách.' };
  const sheets = ensureSheets_();
  const rows = readObjects_(sheets.listsSheet, LIST_HEADERS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].name).trim() === cleanName) {
      sheets.listsSheet.deleteRow(i + 2);
      return { ok: true, deleted: cleanName };
    }
  }
  return { ok: false, error: 'Không tìm thấy danh sách.' };
}

function ensureListExists_(listsSheet, listName, description) {
  const existing = readObjects_(listsSheet, LIST_HEADERS);
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].name).trim().toLowerCase() === listName.toLowerCase()) {
      return existing[i];
    }
  }
  const item = {
    id: Utilities.getUuid(),
    name: listName,
    description: description || '',
    createdAt: new Date().toISOString(),
  };
  listsSheet.appendRow([item.id, item.name, item.description, item.createdAt]);
  return item;
}

function writeRowAt_(sheet, rowIndex, wordObj) {
  sheet.getRange(rowIndex, 1, 1, VOCAB_HEADERS.length).setValues([wordObjToRow_(wordObj)]);
}

function wordObjToRow_(w) {
  return [
    w.id,
    w.word,
    w.phonetic || '',
    w.partOfSpeech || '',
    w.meaningVi || '',
    JSON.stringify(w.examples || []),
    w.audioUrl || '',
    JSON.stringify(w.lists || []),
    w.sourceUrl || '',
    w.sourceContext || '',
    w.createdAt || new Date().toISOString(),
    w.reviewCount || 0,
    w.lastReviewedAt || '',
  ];
}

/**
 * Tự động lấy:
 * - Phiên âm IPA, từ loại, audio phát âm chuẩn (DictionaryAPI)
 * - Nghĩa tiếng Việt ngắn gọn, tự nhiên (Google Translate)
 * - 3 câu ví dụ hội thoại thực tế (Tatoeba + ngữ cảnh DailyDictation) + dịch tiếng Việt
 */
function enrichWord_(word, sourceContext) {
  const cleanWord = String(word || '').trim();
  const lowerWord = cleanWord.toLowerCase();

  var phonetic = '';
  var partOfSpeech = '';
  var audioUrl = '';
  var dictExamples = [];

  // Parallel fetch: DictionaryAPI + Google Translate (en->vi) + Tatoeba (ưu tiên câu có giọng đọc người thật)
  const dictUrl = 'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(lowerWord);
  const transUrl =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&dt=bd&q=' +
    encodeURIComponent(cleanWord);
  const tatoebaAudioUrl =
    'https://tatoeba.org/en/api_v0/search?from=eng&has_audio=yes&word_count_min=5&word_count_max=18&query=' +
    encodeURIComponent(cleanWord);
  const tatoebaUrl =
    'https://tatoeba.org/en/api_v0/search?from=eng&word_count_min=5&word_count_max=18&query=' +
    encodeURIComponent(cleanWord);

  const responses = UrlFetchApp.fetchAll([
    { url: dictUrl, muteHttpExceptions: true },
    { url: transUrl, muteHttpExceptions: true },
    { url: tatoebaAudioUrl, muteHttpExceptions: true },
    { url: tatoebaUrl, muteHttpExceptions: true },
  ]);

  // 1. Parse DictionaryAPI
  if (responses[0].getResponseCode() === 200) {
    try {
      const dictJson = JSON.parse(responses[0].getContentText());
      if (Array.isArray(dictJson) && dictJson.length > 0) {
        const entry = dictJson[0];
        phonetic = entry.phonetic || '';
        if (Array.isArray(entry.phonetics)) {
          for (var p = 0; p < entry.phonetics.length; p++) {
            const ph = entry.phonetics[p];
            if (!phonetic && ph.text) phonetic = ph.text;
            if (!audioUrl && ph.audio) audioUrl = ph.audio;
            if (ph.audio && ph.audio.indexOf('-us.mp3') !== -1) {
              audioUrl = ph.audio;
            }
          }
        }
        if (Array.isArray(entry.meanings) && entry.meanings.length > 0) {
          partOfSpeech = entry.meanings[0].partOfSpeech || '';
          for (var m = 0; m < entry.meanings.length; m++) {
            const defs = entry.meanings[m].definitions || [];
            for (var d = 0; d < defs.length; d++) {
              if (defs[d].example) {
                dictExamples.push({
                  en: defs[d].example,
                  source: 'Từ điển hội thoại',
                });
              }
            }
          }
        }
      }
    } catch (e) {}
  }

  // 2. Parse Google Translate meaning
  var meaningVi = '';
  if (responses[1].getResponseCode() === 200) {
    try {
      const transJson = JSON.parse(responses[1].getContentText());
      const primary =
        transJson && transJson[0] && transJson[0][0] && transJson[0][0][0]
          ? String(transJson[0][0][0]).trim()
          : '';
      const extraTerms = [];
      if (Array.isArray(transJson[1]) && transJson[1].length > 0) {
        const terms = transJson[1][0][1] || [];
        for (var t = 0; t < Math.min(3, terms.length); t++) {
          const term = String(terms[t]).trim();
          if (term && term.toLowerCase() !== primary.toLowerCase()) {
            extraTerms.push(term);
          }
        }
      }
      meaningVi = primary;
      if (extraTerms.length > 0 && primary.split(' ').length <= 4) {
        meaningVi = primary + ' (' + extraTerms.slice(0, 2).join(', ') + ')';
      }
    } catch (e) {}
  }

  // 3. Pick natural conversational / movie-dialogue-like examples from Tatoeba (preferring real human audio)
  const candidates = [];
  if (sourceContext && sourceContext.length >= 10 && sourceContext.length <= 180) {
    candidates.push({
      en: sourceContext.trim(),
      source: 'DailyDictation',
      audioUrl: '',
    });
  }

  const tatResponses = [responses[2], responses[3]];
  const allTatResults = [];
  for (var tr = 0; tr < tatResponses.length; tr++) {
    if (tatResponses[tr] && tatResponses[tr].getResponseCode() === 200) {
      try {
        const tatJson = JSON.parse(tatResponses[tr].getContentText());
        const results = (tatJson && tatJson.results) || [];
        for (var ri = 0; ri < results.length; ri++) {
          allTatResults.push(results[ri]);
        }
      } catch (e) {}
    }
  }

  if (allTatResults.length > 0) {
    const scored = allTatResults
      .filter(function (r) {
        return r && r.text && r.text.toLowerCase().indexOf(lowerWord) !== -1;
      })
      .map(function (r) {
        const txt = String(r.text).trim();
        var score = 0;
        var sentenceAudioUrl = '';
        if (r.audios && r.audios.length > 0 && r.audios[0].id) {
          score += 6; // Strong preference for real native-speaker recordings
          sentenceAudioUrl = 'https://tatoeba.org/en/audio/download/' + r.audios[0].id;
        }
        if (/[?!]$/.test(txt)) score += 3;
        if (/\b(I|you|we|he|she|they|I'm|you're|we're|don't|can't|won't|let's)\b/i.test(txt)) {
          score += 3;
        }
        if (txt.length >= 25 && txt.length <= 95) score += 2;
        return { text: txt, score: score, audioUrl: sentenceAudioUrl };
      });

    scored.sort(function (a, b) {
      return b.score - a.score;
    });

    for (var s = 0; s < scored.length; s++) {
      candidates.push({
        en: scored[s].text,
        source: scored[s].audioUrl ? 'Hội thoại (Giọng thật)' : 'Hội thoại thực tế',
        audioUrl: scored[s].audioUrl || '',
      });
    }
  }

  // Fallback to dictionary examples if needed
  for (var de = 0; de < dictExamples.length; de++) {
    candidates.push({
      en: dictExamples[de].en,
      source: dictExamples[de].source,
      audioUrl: '',
    });
  }

  // Deduplicate & take up to 3 examples
  const seen = {};
  const picked = [];
  for (var c = 0; c < candidates.length && picked.length < 3; c++) {
    const key = candidates[c].en.toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      picked.push(candidates[c]);
    }
  }

  // Translate all picked English examples to Vietnamese in parallel
  fillMissingExampleTranslations_(picked);

  return {
    word: cleanWord,
    phonetic: phonetic,
    partOfSpeech: partOfSpeech,
    meaningVi: meaningVi,
    audioUrl: audioUrl,
    examples: picked,
  };
}

function fillMissingExampleTranslations_(examples) {
  if (!Array.isArray(examples) || examples.length === 0) return [];
  const needIdx = [];
  const transReqs = [];
  for (var i = 0; i < examples.length; i++) {
    if (examples[i] && examples[i].en && !examples[i].vi) {
      needIdx.push(i);
      transReqs.push({
        url:
          'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=' +
          encodeURIComponent(examples[i].en),
        muteHttpExceptions: true,
      });
    }
  }
  if (transReqs.length > 0) {
    const transRes = UrlFetchApp.fetchAll(transReqs);
    for (var k = 0; k < needIdx.length; k++) {
      var viText = '';
      if (transRes[k].getResponseCode() === 200) {
        try {
          const parsed = JSON.parse(transRes[k].getContentText());
          if (Array.isArray(parsed) && Array.isArray(parsed[0])) {
            viText = parsed[0]
              .map(function (seg) {
                return seg[0] || '';
              })
              .join('')
              .trim();
          }
        } catch (e) {}
      }
      examples[needIdx[k]].vi = viText;
    }
  }
  return examples;
}

/**
 * Fetch batch of TTS MP3 clips as base64 strings so the web app can stitch them
 * into a single continuous audio track for lock-screen / driving playback.
 */
function fetchTtsBatch_(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: true, clips: [] };
  }

  const maxItems = Math.min(items.length, 16);
  const reqs = [];

  for (var i = 0; i < maxItems; i++) {
    const item = items[i] || {};
    const audioUrl = item.audioUrl ? String(item.audioUrl).trim() : '';
    const text = String(item.text || '').trim().slice(0, 200);
    const lang = item.lang === 'vi' ? 'vi' : 'en';

    if (audioUrl) {
      reqs.push({
        url: audioUrl,
        muteHttpExceptions: true,
      });
    } else if (text) {
      reqs.push({
        url:
          'https://translate.google.com/translate_tts?ie=UTF-8&q=' +
          encodeURIComponent(text) +
          '&tl=' +
          lang +
          '&client=tw-ob',
        muteHttpExceptions: true,
      });
    } else {
      reqs.push(null);
    }
  }

  const validReqs = [];
  const validIndexes = [];
  for (var j = 0; j < reqs.length; j++) {
    if (reqs[j]) {
      validReqs.push(reqs[j]);
      validIndexes.push(j);
    }
  }

  const clips = new Array(maxItems).fill(null);
  if (validReqs.length > 0) {
    const responses = UrlFetchApp.fetchAll(validReqs);
    for (var r = 0; r < responses.length; r++) {
      const idx = validIndexes[r];
      const res = responses[r];
      const headers = res.getHeaders ? res.getHeaders() : {};
      const contentType = String(headers['Content-Type'] || headers['content-type'] || '').toLowerCase();
      const isValidAudio =
        res.getResponseCode() === 200 &&
        contentType.indexOf('text/html') === -1 &&
        res.getContent() &&
        res.getContent().length > 100;

      if (isValidAudio) {
        clips[idx] = {
          mime: contentType.indexOf('audio') !== -1 ? contentType : 'audio/mpeg',
          base64: Utilities.base64Encode(res.getContent()),
        };
      } else if (items[idx] && items[idx].text) {
        // Fallback to Google TTS if custom audioUrl or primary TTS client failed
        clips[idx] = fetchSingleGoogleTts_(
          String(items[idx].text).slice(0, 200),
          items[idx].lang === 'vi' ? 'vi' : 'en'
        );
      }
    }
  }

  return { ok: true, clips: clips };
}

function fetchSingleGoogleTts_(text, lang) {
  const clients = ['tw-ob', 'gtx'];
  for (var i = 0; i < clients.length; i++) {
    try {
      const res = UrlFetchApp.fetch(
        'https://translate.google.com/translate_tts?ie=UTF-8&q=' +
          encodeURIComponent(text) +
          '&tl=' +
          lang +
          '&client=' +
          clients[i],
        { muteHttpExceptions: true }
      );
      if (res.getResponseCode() === 200 && res.getContent() && res.getContent().length > 100) {
        return {
          mime: 'audio/mpeg',
          base64: Utilities.base64Encode(res.getContent()),
        };
      }
    } catch (e) {}
  }
  return null;
}
