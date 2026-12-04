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
  'collocationsJson',
  'wordFamilyJson',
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

    if (action === 'repairMissingWords') {
      return jsonResponse_(repairMissingWords_(body.limit || 8));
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
  } else if (vocabSheet.getLastColumn() < VOCAB_HEADERS.length) {
    vocabSheet.getRange(1, 1, 1, VOCAB_HEADERS.length).setValues([VOCAB_HEADERS]);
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

  var collocations = [];
  try {
    collocations = r.collocationsJson ? JSON.parse(r.collocationsJson) : [];
    if (!Array.isArray(collocations)) collocations = [];
  } catch (e) {
    collocations = [];
  }

  var wordFamily = [];
  try {
    wordFamily = r.wordFamilyJson ? JSON.parse(r.wordFamilyJson) : [];
    if (!Array.isArray(wordFamily)) wordFamily = [];
  } catch (e) {
    wordFamily = [];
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
    collocations: collocations,
    wordFamily: wordFamily,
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
  const rawWord = String(payload.word || '').trim();
  if (!rawWord) {
    return { ok: false, error: 'Từ mới không được để trống.' };
  }

  const resolved = resolveBaseWord_(rawWord);
  const word = resolved.baseWord || rawWord;
  const lemmaChanged = word.toLowerCase() !== rawWord.toLowerCase();

  const sheets = ensureSheets_();
  const sheet = sheets.vocabSheet;
  const existing = readObjects_(sheet, VOCAB_HEADERS);

  // Check if base word already exists (case-insensitive)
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

  // Enrich automatically if phonetic, meaningVi, examples, collocations, or wordFamily weren't supplied
  var enriched = null;
  const needsEnrich =
    !payload.meaningVi ||
    !payload.phonetic ||
    !Array.isArray(payload.examples) ||
    payload.examples.length === 0;

  if (needsEnrich && payload.autoEnrich !== false) {
    enriched = enrichWord_(word, payload.sourceContext || '', resolved.dictPrefetch);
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
      meaningVi:
        payload.meaningVi ||
        (enriched && enriched.meaningVi && enriched.meaningVi.length > foundRow.meaningVi.length
          ? enriched.meaningVi
          : foundRow.meaningVi) ||
        (enriched ? enriched.meaningVi : ''),
      examples: updatedExamples,
      collocations:
        Array.isArray(payload.collocations) && payload.collocations.length > 0
          ? payload.collocations
          : foundRow.collocations && foundRow.collocations.length > 0
          ? foundRow.collocations
          : enriched
          ? enriched.collocations
          : [],
      wordFamily:
        Array.isArray(payload.wordFamily) && payload.wordFamily.length > 0
          ? payload.wordFamily
          : foundRow.wordFamily && foundRow.wordFamily.length > 0
          ? foundRow.wordFamily
          : enriched
          ? enriched.wordFamily
          : [],
      audioUrl: payload.audioUrl || foundRow.audioUrl || (enriched ? enriched.audioUrl : ''),
      lists: mergedLists,
      sourceUrl: payload.sourceUrl || foundRow.sourceUrl || '',
      sourceContext: payload.sourceContext || foundRow.sourceContext || '',
      createdAt: nowIso,
      reviewCount: foundRow.reviewCount || 0,
      lastReviewedAt: foundRow.lastReviewedAt || '',
    };

    writeRowAt_(sheet, foundRowIndex, updated);
    return {
      ok: true,
      updated: true,
      word: updated,
      originalWord: rawWord,
      lemmaChanged: lemmaChanged,
    };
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
    collocations:
      Array.isArray(payload.collocations) && payload.collocations.length > 0
        ? payload.collocations
        : enriched
        ? enriched.collocations
        : [],
    wordFamily:
      Array.isArray(payload.wordFamily) && payload.wordFamily.length > 0
        ? payload.wordFamily
        : enriched
        ? enriched.wordFamily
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
  return {
    ok: true,
    created: true,
    word: record,
    originalWord: rawWord,
    lemmaChanged: lemmaChanged,
  };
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
        collocations: Array.isArray(payload.collocations)
          ? payload.collocations
          : current.collocations || [],
        wordFamily: Array.isArray(payload.wordFamily)
          ? payload.wordFamily
          : current.wordFamily || [],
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
      const resolved = resolveBaseWord_(current.word);
      const baseWord = resolved.baseWord || current.word;
      const enriched = enrichWord_(
        baseWord,
        extraContext || current.sourceContext || '',
        resolved.dictPrefetch
      );

      current.word = baseWord;
      current.phonetic = enriched.phonetic || current.phonetic;
      current.partOfSpeech = enriched.partOfSpeech || current.partOfSpeech;
      current.meaningVi = enriched.meaningVi || current.meaningVi;
      current.audioUrl = enriched.audioUrl || current.audioUrl;
      if (enriched.examples && enriched.examples.length > 0) {
        current.examples = enriched.examples;
      }
      if (enriched.collocations && enriched.collocations.length > 0) {
        current.collocations = enriched.collocations;
      }
      if (enriched.wordFamily && enriched.wordFamily.length > 0) {
        current.wordFamily = enriched.wordFamily;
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
    JSON.stringify(w.collocations || []),
    JSON.stringify(w.wordFamily || []),
  ];
}

const IRREGULAR_LEMMAS_ = {
  went: 'go', gone: 'go', goes: 'go', doing: 'do', did: 'do', done: 'do',
  saw: 'see', seen: 'see', took: 'take', taken: 'take', gave: 'give', given: 'give',
  came: 'come', knew: 'know', known: 'know', thought: 'think', bought: 'buy',
  brought: 'bring', caught: 'catch', taught: 'teach', fought: 'fight', sought: 'seek',
  found: 'find', felt: 'feel', kept: 'keep', left: 'leave', lost: 'lose',
  meant: 'mean', met: 'meet', paid: 'pay', said: 'say', sold: 'sell', sent: 'send',
  spent: 'spend', stood: 'stand', told: 'tell', understood: 'understand',
  wrote: 'write', written: 'write', spoke: 'speak', spoken: 'speak',
  broke: 'break', broken: 'break', chose: 'choose', chosen: 'choose',
  drove: 'drive', driven: 'drive', fell: 'fall', fallen: 'fall',
  flew: 'fly', flown: 'fly', forgot: 'forget', forgotten: 'forget',
  grew: 'grow', grown: 'grow', ran: 'run', began: 'begin', begun: 'begin',
  drank: 'drink', drunk: 'drink', sang: 'sing', sung: 'sing',
  swam: 'swim', swum: 'swim', wore: 'wear', worn: 'wear',
  tore: 'tear', torn: 'tear', held: 'hold', built: 'build',
  ate: 'eat', eaten: 'eat', became: 'become', hidden: 'hide', hid: 'hide',
  children: 'child', men: 'man', women: 'woman', people: 'person',
  mice: 'mouse', teeth: 'tooth', feet: 'foot', geese: 'goose',
  criteria: 'criterion', phenomena: 'phenomenon', analyses: 'analysis',
  crises: 'crisis', theses: 'thesis', diagnoses: 'diagnosis',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad',
};

/**
 * Chuyển từ biến thể (số nhiều, chia thì, V-ing, V-ed...) về từ gốc chuẩn từ điển.
 * Ví dụ: examinations -> examination, studies -> study, figured out -> figure out.
 */
function resolveBaseWord_(rawWord) {
  const clean = String(rawWord || '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length > 1) {
    // Phrasal verb / multi-word phrase: lemmatize the first word if it is inflected
    const firstResolved = resolveSingleWord_(parts[0]);
    if (firstResolved.baseWord.toLowerCase() !== parts[0].toLowerCase()) {
      return {
        baseWord: [firstResolved.baseWord].concat(parts.slice(1)).join(' '),
        dictPrefetch: null,
      };
    }
    return { baseWord: clean, dictPrefetch: null };
  }
  return resolveSingleWord_(clean);
}

function resolveSingleWord_(word) {
  const clean = String(word || '').trim();
  const lower = clean.toLowerCase();
  if (!lower || !/^[a-z-]+$/.test(lower)) {
    return { baseWord: clean, dictPrefetch: null };
  }

  if (IRREGULAR_LEMMAS_[lower]) {
    return { baseWord: IRREGULAR_LEMMAS_[lower], dictPrefetch: null };
  }

  // Only inspect inflections when word has common inflectional suffixes
  const maybeInflected =
    /(s|ed|ing|er|est)$/.test(lower) && !/(ss|us|is|ness|less|ous|ious|ics)$/.test(lower);

  if (!maybeInflected || lower.length <= 3) {
    return { baseWord: clean, dictPrefetch: null };
  }

  // Fetch DictionaryAPI for the input word to check if it's purely a plural/tense form of a base word
  try {
    const res = UrlFetchApp.fetch(
      'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(lower),
      { muteHttpExceptions: true }
    );
    if (res.getResponseCode() === 200) {
      const json = JSON.parse(res.getContentText());
      if (Array.isArray(json) && json.length > 0) {
        const lemmaFromDict = extractLemmaFromDictionaryEntry_(json, lower);
        if (lemmaFromDict && lemmaFromDict !== lower) {
          return { baseWord: lemmaFromDict, dictPrefetch: null };
        }
        return { baseWord: lower, dictPrefetch: json };
      }
    }
  } catch (e) {}

  // DictionaryAPI returned 404 for the inflected word -> verify morphological stem candidates
  const candidates = buildStemCandidates_(lower);
  if (candidates.length > 0) {
    try {
      const reqs = candidates.map(function (c) {
        return {
          url: 'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(c),
          muteHttpExceptions: true,
        };
      });
      const resList = UrlFetchApp.fetchAll(reqs);
      for (var i = 0; i < resList.length; i++) {
        if (resList[i].getResponseCode() === 200) {
          try {
            const parsed = JSON.parse(resList[i].getContentText());
            if (Array.isArray(parsed) && parsed.length > 0) {
              return { baseWord: candidates[i], dictPrefetch: parsed };
            }
          } catch (e) {}
        }
      }
    } catch (e) {}
  }

  return { baseWord: lower, dictPrefetch: null };
}

function extractLemmaFromDictionaryEntry_(entries, lower) {
  const formOfRegex =
    /^(?:plural|simple past(?: tense)?(?: and past participle)?|past tense(?: and past participle)?|past participle|present participle|third-person singular(?: simple present)?(?: indicative)?|comparative|superlative)(?:\s+form)?\s+of\s+([a-z-]+)\b/i;

  var foundLemma = '';
  var nonFormDefs = 0;

  for (var e = 0; e < entries.length; e++) {
    const meanings = entries[e].meanings || [];
    for (var m = 0; m < meanings.length; m++) {
      const defs = meanings[m].definitions || [];
      for (var d = 0; d < defs.length; d++) {
        const defText = String(defs[d].definition || '').trim();
        const match = defText.match(formOfRegex);
        if (match && match[1]) {
          if (!foundLemma) foundLemma = match[1].toLowerCase();
        } else if (defText) {
          nonFormDefs++;
        }
      }
    }
  }

  // Convert to lemma if there are no standalone definitions, OR if it's a plural (-s/-es) whose base exists
  if (foundLemma && foundLemma !== lower) {
    if (nonFormDefs === 0 || /s$/.test(lower)) {
      return foundLemma;
    }
  }
  return '';
}

function buildStemCandidates_(lower) {
  const out = [];
  function pushUnique(w) {
    if (w && w.length >= 2 && w !== lower && out.indexOf(w) === -1) out.push(w);
  }

  if (/ies$/.test(lower) && lower.length > 4) {
    pushUnique(lower.slice(0, -3) + 'y');
  }
  if (/ves$/.test(lower) && lower.length > 4) {
    pushUnique(lower.slice(0, -3) + 'f');
    pushUnique(lower.slice(0, -3) + 'fe');
  }
  if (/(ches|shes|xes|zes|ses)$/.test(lower)) {
    pushUnique(lower.slice(0, -2));
  }
  if (/s$/.test(lower) && !/ss$/.test(lower)) {
    pushUnique(lower.slice(0, -1));
  }
  if (/ied$/.test(lower) && lower.length > 4) {
    pushUnique(lower.slice(0, -3) + 'y');
  }
  if (/ed$/.test(lower) && lower.length > 4) {
    const stem = lower.slice(0, -2);
    pushUnique(lower.slice(0, -1)); // e.g. compromised -> compromise
    pushUnique(stem); // e.g. walked -> walk
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      pushUnique(stem.slice(0, -1)); // e.g. stopped -> stop
    }
  }
  if (/ying$/.test(lower) && lower.length > 5) {
    pushUnique(lower.slice(0, -4) + 'ie');
  }
  if (/ing$/.test(lower) && lower.length > 5) {
    const stem = lower.slice(0, -3);
    pushUnique(stem); // e.g. working -> work
    pushUnique(stem + 'e'); // e.g. making -> make
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      pushUnique(stem.slice(0, -1)); // e.g. running -> run
    }
  }
  if (/ier$/.test(lower) && lower.length > 4) {
    pushUnique(lower.slice(0, -3) + 'y');
  }
  if (/iest$/.test(lower) && lower.length > 5) {
    pushUnique(lower.slice(0, -4) + 'y');
  }
  return out.slice(0, 4);
}

/**
 * Tự động lấy:
 * - Phiên âm IPA, từ loại, audio phát âm chuẩn (DictionaryAPI)
 * - Tổng hợp đầy đủ các nghĩa tiếng Việt phổ biến theo từng từ loại (Google Translate dt=bd)
 * - 3–4 câu ví dụ đa dạng hoàn cảnh (Tatoeba giọng thật + ví dụ từng nghĩa trong từ điển + ngữ cảnh DailyDictation)
 */
function enrichWord_(word, sourceContext, prefetchedDictJson) {
  const cleanWord = String(word || '').trim();
  const lowerWord = cleanWord.toLowerCase();

  var phonetic = '';
  var partOfSpeech = '';
  var audioUrl = '';
  var dictExamples = [];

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

  const dmBeforeUrl =
    'https://api.datamuse.com/words?rc=' + encodeURIComponent(lowerWord) + '&md=p&max=14';
  const dmAfterUrl =
    'https://api.datamuse.com/words?lc=' + encodeURIComponent(lowerWord) + '&md=p&max=14';
  const dmAdjNounUrl =
    'https://api.datamuse.com/words?rel_jja=' + encodeURIComponent(lowerWord) + '&md=p&max=8';
  const familyStem = extractDerivationalStem_(lowerWord);
  const dmFamilyUrl =
    familyStem.length >= 5 && /^[a-z]+$/.test(lowerWord)
      ? 'https://api.datamuse.com/words?sp=' + encodeURIComponent(familyStem + '*') + '&md=pf&max=20'
      : '';

  const fetchList = [];
  const dictIndex = prefetchedDictJson ? -1 : 0;
  if (!prefetchedDictJson) fetchList.push({ url: dictUrl, muteHttpExceptions: true });
  const transIndex = fetchList.length;
  fetchList.push({ url: transUrl, muteHttpExceptions: true });
  const tatAudioIndex = fetchList.length;
  fetchList.push({ url: tatoebaAudioUrl, muteHttpExceptions: true });
  const tatIndex = fetchList.length;
  fetchList.push({ url: tatoebaUrl, muteHttpExceptions: true });
  const dmBeforeIndex = fetchList.length;
  fetchList.push({ url: dmBeforeUrl, muteHttpExceptions: true });
  const dmAfterIndex = fetchList.length;
  fetchList.push({ url: dmAfterUrl, muteHttpExceptions: true });
  const dmAdjNounIndex = fetchList.length;
  fetchList.push({ url: dmAdjNounUrl, muteHttpExceptions: true });
  const dmFamilyIndex = dmFamilyUrl ? fetchList.length : -1;
  if (dmFamilyUrl) fetchList.push({ url: dmFamilyUrl, muteHttpExceptions: true });

  const responses = UrlFetchApp.fetchAll(fetchList);

  // 1. Parse DictionaryAPI (use prefetched if already resolved during lemmatization)
  var dictJson = prefetchedDictJson || null;
  if (!dictJson && dictIndex >= 0 && responses[dictIndex].getResponseCode() === 200) {
    try {
      dictJson = JSON.parse(responses[dictIndex].getContentText());
    } catch (e) {}
  }

  const dictPosList = [];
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
      for (var m = 0; m < entry.meanings.length; m++) {
        const pos = String(entry.meanings[m].partOfSpeech || '').trim();
        if (pos && dictPosList.indexOf(pos) === -1) dictPosList.push(pos);

        // Pick up to 1–2 distinct examples from each POS / meaning to cover multiple contexts
        const defs = entry.meanings[m].definitions || [];
        var pickedForMeaning = 0;
        for (var d = 0; d < defs.length && pickedForMeaning < 2; d++) {
          if (defs[d].example) {
            dictExamples.push({
              en: defs[d].example,
              source: pos ? 'Ngữ cảnh • ' + pos : 'Từ điển hội thoại',
              audioUrl: '',
            });
            pickedForMeaning++;
          }
        }
      }
      partOfSpeech = dictPosList.slice(0, 3).join(', ');
    }
  }

  // 2. Parse Google Translate multi-meaning summary, with LanguageApp + MyMemory fallbacks
  var meaningVi = '';
  var transPosList = [];
  if (responses[transIndex].getResponseCode() === 200) {
    try {
      const transJson = JSON.parse(responses[transIndex].getContentText());
      const parsedMeaning = buildMultiMeaningSummary_(transJson);
      meaningVi = parsedMeaning.meaningVi;
      transPosList = parsedMeaning.posList;
    } catch (e) {}
  }

  if (!meaningVi) {
    meaningVi = fetchFallbackWordMeaningVi_(cleanWord, dictJson);
  }

  if (!partOfSpeech && transPosList.length > 0) {
    partOfSpeech = transPosList.slice(0, 3).join(', ');
  }

  // 3. Pick natural conversational examples across multiple sources/contexts
  const candidates = [];
  if (sourceContext && sourceContext.length >= 10 && sourceContext.length <= 180) {
    candidates.push({
      en: sourceContext.trim(),
      source: 'DailyDictation',
      audioUrl: '',
    });
  }

  // Interleave 1–2 diverse DictionaryAPI examples (covering different POS/meanings) with Tatoeba real-voice examples
  const tatResponses = [responses[tatAudioIndex], responses[tatIndex]];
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

  const tatScored = [];
  if (allTatResults.length > 0) {
    for (var i = 0; i < allTatResults.length; i++) {
      const r = allTatResults[i];
      if (!r || !r.text) continue;
      const txt = String(r.text).trim();
      if (txt.toLowerCase().indexOf(lowerWord) === -1) continue;

      var score = 0;
      var sentenceAudioUrl = '';
      if (r.audios && r.audios.length > 0 && r.audios[0].id) {
        score += 6;
        sentenceAudioUrl = 'https://tatoeba.org/en/audio/download/' + r.audios[0].id;
      }
      if (/[?!]$/.test(txt)) score += 3;
      if (/\b(I|you|we|he|she|they|I'm|you're|we're|don't|can't|won't|let's)\b/i.test(txt)) {
        score += 3;
      }
      if (txt.length >= 25 && txt.length <= 95) score += 2;
      tatScored.push({
        en: txt,
        source: sentenceAudioUrl ? 'Hội thoại (Giọng thật)' : 'Hội thoại thực tế',
        audioUrl: sentenceAudioUrl,
        score: score,
      });
    }
    tatScored.sort(function (a, b) {
      return b.score - a.score;
    });
  }

  // Blend top Tatoeba real-voice examples + multi-POS dictionary examples
  if (tatScored.length > 0) candidates.push(tatScored[0]);
  if (dictExamples.length > 0) candidates.push(dictExamples[0]);
  if (tatScored.length > 1) candidates.push(tatScored[1]);
  if (dictExamples.length > 1) candidates.push(dictExamples[1]);
  for (var s = 2; s < tatScored.length; s++) candidates.push(tatScored[s]);
  for (var de = 2; de < dictExamples.length; de++) candidates.push(dictExamples[de]);

  // Deduplicate & take up to 4 diverse examples
  const seen = {};
  const picked = [];
  for (var c = 0; c < candidates.length && picked.length < 4; c++) {
    const key = candidates[c].en.toLowerCase();
    if (!seen[key]) {
      seen[key] = true;
      picked.push({
        en: candidates[c].en,
        source: candidates[c].source,
        audioUrl: candidates[c].audioUrl || '',
      });
    }
  }

  fillMissingExampleTranslations_(picked);

  // 4. Build Collocations (Cụm từ hay dùng đi kèm) & Word Family (Gia đình từ)
  const collocations = buildCollocationsFromDatamuse_(
    lowerWord,
    partOfSpeech,
    responses[dmBeforeIndex],
    responses[dmAfterIndex],
    responses[dmAdjNounIndex]
  );
  const wordFamily =
    dmFamilyIndex >= 0
      ? buildWordFamilyFromDatamuse_(lowerWord, familyStem, responses[dmFamilyIndex])
      : [];

  translatePhrasesBatch_(collocations, 'en', 'vi');
  translatePhrasesBatch_(wordFamily, 'word', 'vi');

  return {
    word: cleanWord,
    phonetic: phonetic,
    partOfSpeech: partOfSpeech,
    meaningVi: meaningVi,
    audioUrl: audioUrl,
    examples: picked,
    collocations: collocations,
    wordFamily: wordFamily,
  };
}

function extractDerivationalStem_(lower) {
  if (!/^[a-z]+$/.test(lower) || lower.length < 5) return lower;
  const suffixes = [
    'ations', 'ation', 'ition', 'ments', 'ment', 'ness', 'ities', 'ity',
    'ances', 'ance', 'ences', 'ence', 'ables', 'able', 'ibles', 'ible',
    'izing', 'izes', 'ized', 'ize', 'ising', 'ises', 'ised', 'ise',
    'fully', 'less', 'ously', 'ious', 'eous', 'ative', 'itive',
    'ers', 'er', 'ors', 'or', 'ist', 'ism', 'ally', 'ly', 'al', 'ic', 'ous', 'ive', 'ful',
  ];
  for (var i = 0; i < suffixes.length; i++) {
    const suf = suffixes[i];
    if (lower.length - suf.length >= 4 && lower.slice(-suf.length) === suf) {
      return lower.slice(0, -suf.length);
    }
  }
  return lower.length >= 6 ? lower.slice(0, -1) : lower;
}

function buildCollocationsFromDatamuse_(lowerWord, partOfSpeech, beforeRes, afterRes, adjNounRes) {
  const stopWords = {
    the: 1, a: 1, an: 1, of: 1, in: 1, on: 1, at: 1, to: 1, for: 1, with: 1, by: 1,
    from: 1, as: 1, and: 1, or: 1, but: 1, is: 1, are: 1, was: 1, were: 1, be: 1,
    been: 1, have: 1, has: 1, had: 1, do: 1, does: 1, did: 1, it: 1, its: 1, that: 1,
    this: 1, these: 1, those: 1, my: 1, your: 1, his: 1, her: 1, our: 1, their: 1,
    no: 1, not: 1, any: 1, some: 1, such: 1, more: 1, most: 1, very: 1, than: 1,
    who: 1, which: 1, what: 1, when: 1, where: 1, there: 1, also: 1, other: 1,
  };

  function parseDm(res) {
    if (!res || res.getResponseCode() !== 200) return [];
    try {
      const json = JSON.parse(res.getContentText());
      return Array.isArray(json) ? json : [];
    } catch (e) {
      return [];
    }
  }

  const beforeItems = parseDm(beforeRes);
  const afterItems = parseDm(afterRes);
  const adjNounItems = parseDm(adjNounRes);

  const candidates = [];
  const seen = {};
  function addCandidate(phrase) {
    const clean = String(phrase || '').replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (clean && !seen[key] && key !== lowerWord) {
      seen[key] = true;
      candidates.push({ en: clean, vi: '' });
    }
  }

  const isAdj = /adjective/i.test(partOfSpeech || '');
  const isVerb = /verb/i.test(partOfSpeech || '');

  // If adjective: prioritize "word + modified noun" (e.g. resilient economy)
  if (isAdj) {
    for (var a = 0; a < adjNounItems.length && candidates.length < 2; a++) {
      const w = String(adjNounItems[a].word || '').toLowerCase();
      if (/^[a-z]{3,}$/.test(w) && !stopWords[w]) {
        addCandidate(lowerWord + ' ' + w);
      }
    }
  }

  // Words immediately BEFORE target word (verbs / adjectives, e.g. medical examination, pass examination)
  for (var b = 0; b < beforeItems.length && candidates.length < 3; b++) {
    const item = beforeItems[b];
    const w = String(item.word || '').toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags : [];
    if (!/^[a-z-]{3,}$/.test(w) || stopWords[w]) continue;
    if (tags.indexOf('v') !== -1 || tags.indexOf('adj') !== -1 || tags.indexOf('n') !== -1) {
      addCandidate(w + ' ' + lowerWord);
    }
  }

  // Words immediately AFTER target word (nouns / prepositions for verbs/nouns)
  for (var f = 0; f < afterItems.length && candidates.length < 3; f++) {
    const item = afterItems[f];
    const w = String(item.word || '').toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags : [];
    if (!/^[a-z-]{2,}$/.test(w)) continue;
    if (isVerb && tags.indexOf('n') !== -1 && !stopWords[w]) {
      addCandidate(lowerWord + ' ' + w);
    } else if (!stopWords[w] && w.length >= 3 && (tags.indexOf('n') !== -1 || tags.indexOf('adv') !== -1)) {
      addCandidate(lowerWord + ' ' + w);
    }
  }

  return candidates.slice(0, 3);
}

function buildWordFamilyFromDatamuse_(lowerWord, stem, familyRes) {
  if (!familyRes || familyRes.getResponseCode() !== 200) return [];
  var items = [];
  try {
    items = JSON.parse(familyRes.getContentText());
    if (!Array.isArray(items)) return [];
  } catch (e) {
    return [];
  }

  const posRank = { v: 1, n: 2, adj: 3, adv: 4 };
  const picked = [];
  const seenWords = {};
  seenWords[lowerWord] = true;
  seenWords[lowerWord + 's'] = true;
  seenWords[lowerWord + 'es'] = true;

  const scored = items
    .map(function (it) {
      const w = String(it.word || '').toLowerCase();
      const tags = Array.isArray(it.tags) ? it.tags : [];
      var freq = 0;
      var pos = '';
      for (var t = 0; t < tags.length; t++) {
        if (tags[t].indexOf('f:') === 0) {
          freq = parseFloat(tags[t].slice(2)) || 0;
        } else if (!pos && posRank[tags[t]]) {
          pos = tags[t];
        }
      }
      return { word: w, pos: pos, freq: freq };
    })
    .filter(function (x) {
      if (!/^[a-z]{4,}$/.test(x.word) || seenWords[x.word]) return false;
      if (x.word.indexOf(stem) !== 0) return false;
      if (x.freq < 0.3) return false;
      return Boolean(x.pos);
    });

  scored.sort(function (a, b) {
    return b.freq - a.freq;
  });

  const usedPos = {};
  for (var i = 0; i < scored.length && picked.length < 4; i++) {
    const item = scored[i];
    if (seenWords[item.word]) continue;
    // Prefer diverse parts of speech first
    if (!usedPos[item.pos] || picked.length < 2) {
      seenWords[item.word] = true;
      usedPos[item.pos] = true;
      picked.push({ word: item.word, pos: item.pos, vi: '' });
    }
  }

  return picked;
}

function translatePhrasesBatch_(list, sourceField, targetField) {
  if (!Array.isArray(list) || list.length === 0) return list;
  const needIdx = [];
  const reqs = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i][sourceField] && !list[i][targetField]) {
      needIdx.push(i);
      reqs.push({
        url:
          'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=' +
          encodeURIComponent(list[i][sourceField]),
        muteHttpExceptions: true,
      });
    }
  }
  if (reqs.length > 0) {
    const resList = UrlFetchApp.fetchAll(reqs);
    for (var k = 0; k < needIdx.length; k++) {
      var vi = '';
      if (resList[k].getResponseCode() === 200) {
        try {
          const parsed = JSON.parse(resList[k].getContentText());
          if (Array.isArray(parsed) && Array.isArray(parsed[0])) {
            vi = parsed[0]
              .map(function (seg) {
                return seg[0] || '';
              })
              .join('')
              .trim();
          }
        } catch (e) {}
      }
      if (!vi) {
        vi = translateSentenceRobust_(list[needIdx[k]][sourceField]);
      }
      list[needIdx[k]][targetField] = vi;
    }
  }
  return list;
}

function buildMultiMeaningSummary_(transJson) {
  const posTagMap = {
    noun: 'n',
    verb: 'v',
    adjective: 'adj',
    adverb: 'adv',
    preposition: 'prep',
    conjunction: 'conj',
    pronoun: 'pron',
    interjection: 'interj',
  };

  var primary = '';
  if (transJson && Array.isArray(transJson[0])) {
    primary = transJson[0]
      .map(function (seg) {
        return (seg && seg[0]) || '';
      })
      .join('')
      .trim();
  }

  const posList = [];
  const groups = [];

  if (Array.isArray(transJson[1]) && transJson[1].length > 0) {
    for (var p = 0; p < Math.min(3, transJson[1].length); p++) {
      const entry = transJson[1][p];
      if (!entry) continue;
      const posName = String(entry[0] || '').trim().toLowerCase();
      const terms = Array.isArray(entry[1]) ? entry[1] : [];
      const cleanTerms = [];
      const seenLower = {};

      for (var t = 0; t < terms.length && cleanTerms.length < 3; t++) {
        const term = String(terms[t] || '').trim();
        const tLower = term.toLowerCase();
        if (term && !seenLower[tLower]) {
          seenLower[tLower] = true;
          cleanTerms.push(term);
        }
      }

      if (cleanTerms.length > 0) {
        if (posName) posList.push(posName);
        groups.push({
          tag: posTagMap[posName] || posName,
          terms: cleanTerms,
        });
      }
    }
  }

  if (groups.length === 0) {
    return { meaningVi: primary, posList: posList };
  }

  if (groups.length === 1) {
    const singleTerms = groups[0].terms.slice();
    if (
      primary &&
      singleTerms.every(function (t) {
        return t.toLowerCase() !== primary.toLowerCase();
      })
    ) {
      singleTerms.unshift(primary);
    }
    return {
      meaningVi: singleTerms.slice(0, 4).join(', '),
      posList: posList,
    };
  }

  // Multiple parts of speech: e.g. "(n) bài kiểm tra, kỳ thi • (v) kiểm tra, xét nghiệm"
  const formatted = groups
    .map(function (g) {
      return (g.tag ? '(' + g.tag + ') ' : '') + g.terms.slice(0, 3).join(', ');
    })
    .join(' • ');

  return {
    meaningVi: formatted || primary,
    posList: posList,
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
      if (!viText) {
        viText = translateSentenceRobust_(examples[needIdx[k]].en);
      }
      examples[needIdx[k]].vi = viText;
    }
  }
  return examples;
}

/**
 * Fallback đa nguồn cho nghĩa của từ khi translate.googleapis.com bị giới hạn IP (429/403):
 * 1. Google Apps Script LanguageApp (dịch chính thức tích hợp sẵn)
 * 2. MyMemory Translation API (lấy nhiều nghĩa phổ biến từ matches[])
 * 3. Dịch trực tiếp định nghĩa tiếng Anh từ DictionaryAPI nếu cần
 */
function fetchFallbackWordMeaningVi_(word, dictJson) {
  const terms = [];
  const seen = {};

  function pushTerm(t) {
    const clean = String(t || '').trim();
    const lower = clean.toLowerCase();
    if (
      clean &&
      lower !== String(word || '').toLowerCase() &&
      !seen[lower] &&
      clean.length <= 80 &&
      !/^\[.*\]$/.test(clean)
    ) {
      seen[lower] = true;
      terms.push(clean);
    }
  }

  // 1. Official built-in LanguageApp.translate
  try {
    const la = LanguageApp.translate(word, 'en', 'vi');
    pushTerm(la);
  } catch (e) {}

  // 2. MyMemory API (often returns multiple distinct Vietnamese translations in matches[])
  try {
    const mmRes = UrlFetchApp.fetch(
      'https://api.mymemory.translated.net/get?q=' +
        encodeURIComponent(word) +
        '&langpair=en|vi',
      { muteHttpExceptions: true }
    );
    if (mmRes.getResponseCode() === 200) {
      const mmJson = JSON.parse(mmRes.getContentText());
      if (mmJson && mmJson.responseData && mmJson.responseData.translatedText) {
        pushTerm(mmJson.responseData.translatedText);
      }
      const matches = (mmJson && mmJson.matches) || [];
      for (var i = 0; i < matches.length && terms.length < 4; i++) {
        const m = matches[i];
        if (m && m.translation && String(m.segment || '').toLowerCase() === word.toLowerCase()) {
          pushTerm(m.translation);
        }
      }
    }
  } catch (e) {}

  // 3. If DictionaryAPI has meanings, translate top 1-2 short definitions to enrich context
  if (terms.length <= 1 && Array.isArray(dictJson) && dictJson[0] && Array.isArray(dictJson[0].meanings)) {
    const meanings = dictJson[0].meanings;
    for (var m = 0; m < Math.min(2, meanings.length); m++) {
      const defs = meanings[m].definitions || [];
      if (defs[0] && defs[0].definition) {
        const shortDef = String(defs[0].definition).split(';')[0].slice(0, 120);
        const translatedDef = translateSentenceRobust_(shortDef);
        if (translatedDef) pushTerm(translatedDef);
      }
    }
  }

  return terms.slice(0, 4).join(', ');
}

function translateSentenceRobust_(text) {
  const clean = String(text || '').trim();
  if (!clean) return '';

  // 1. Official built-in Apps Script LanguageApp
  try {
    const la = String(LanguageApp.translate(clean, 'en', 'vi') || '').trim();
    if (la && la.toLowerCase() !== clean.toLowerCase()) return la;
  } catch (e) {}

  // 2. MyMemory API fallback
  try {
    const mmRes = UrlFetchApp.fetch(
      'https://api.mymemory.translated.net/get?q=' +
        encodeURIComponent(clean.slice(0, 300)) +
        '&langpair=en|vi',
      { muteHttpExceptions: true }
    );
    if (mmRes.getResponseCode() === 200) {
      const mmJson = JSON.parse(mmRes.getContentText());
      const translated =
        mmJson && mmJson.responseData && mmJson.responseData.translatedText
          ? String(mmJson.responseData.translatedText).trim()
          : '';
      if (translated && translated.toLowerCase() !== clean.toLowerCase()) {
        return translated;
      }
    }
  } catch (e) {}

  return '';
}

function repairMissingWords_(limit) {
  const maxBatch = Math.max(1, Math.min(12, Number(limit || 8)));
  const sheet = ensureSheets_().vocabSheet;
  const rows = readObjects_(sheet, VOCAB_HEADERS);

  const missingIndices = [];
  for (var i = 0; i < rows.length; i++) {
    const w = normalizeWordRow_(rows[i]);
    if (!w.word) continue;
    const missingMeaning = !w.meaningVi;
    const missingExamples = !Array.isArray(w.examples) || w.examples.length === 0;
    const missingCollocations = !Array.isArray(w.collocations) || w.collocations.length === 0;
    const missingFamily = !Array.isArray(w.wordFamily) || w.wordFamily.length === 0;
    const missingExVi =
      Array.isArray(w.examples) &&
      w.examples.some(function (ex) {
        return ex && ex.en && !ex.vi;
      });
    if (missingMeaning || missingExamples || missingExVi || missingCollocations || missingFamily) {
      missingIndices.push(i);
    }
  }

  const updatedWords = [];
  const count = Math.min(maxBatch, missingIndices.length);
  for (var k = 0; k < count; k++) {
    const idx = missingIndices[k];
    const current = normalizeWordRow_(rows[idx]);
    const resolved = resolveBaseWord_(current.word);
    const baseWord = resolved.baseWord || current.word;

    if (
      !current.meaningVi ||
      !current.examples ||
      current.examples.length === 0 ||
      !current.collocations ||
      current.collocations.length === 0 ||
      !current.wordFamily ||
      current.wordFamily.length === 0
    ) {
      const enriched = enrichWord_(
        baseWord,
        current.sourceContext || '',
        resolved.dictPrefetch
      );
      current.word = baseWord;
      current.phonetic = current.phonetic || enriched.phonetic;
      current.partOfSpeech = current.partOfSpeech || enriched.partOfSpeech;
      current.meaningVi = current.meaningVi || enriched.meaningVi;
      current.audioUrl = current.audioUrl || enriched.audioUrl;
      if (!current.examples || current.examples.length === 0) {
        current.examples = enriched.examples;
      } else {
        fillMissingExampleTranslations_(current.examples);
      }
      if (!current.collocations || current.collocations.length === 0) {
        current.collocations = enriched.collocations || [];
      }
      if (!current.wordFamily || current.wordFamily.length === 0) {
        current.wordFamily = enriched.wordFamily || [];
      }
    } else {
      fillMissingExampleTranslations_(current.examples);
    }

    writeRowAt_(sheet, idx + 2, current);
    updatedWords.push(current);
  }

  return {
    ok: true,
    repairedCount: updatedWords.length,
    remainingMissing: Math.max(0, missingIndices.length - count),
    updatedWords: updatedWords,
  };
}

/**
 * Fetch batch of TTS MP3 clips as base64 strings so the web app can stitch them
 * into a single continuous audio track for lock-screen / driving playback.
 */
function fetchTtsBatch_(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: true, clips: [] };
  }

  const maxItems = Math.min(items.length, 28);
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
