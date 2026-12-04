const DEFAULT_LIST_NAME = 'Luyện nghe nhiều';

const statusTextEl = document.getElementById('status-text');
const tabs = document.querySelectorAll('.tab');
const panels = document.querySelectorAll('.tab-panel');

const quickAddForm = document.getElementById('quick-add-form');
const inputWord = document.getElementById('input-word');
const inputContext = document.getElementById('input-context');
const inputPriority = document.getElementById('input-priority');
const btnSaveWord = document.getElementById('btn-save-word');
const addFeedback = document.getElementById('add-feedback');

const recentListEl = document.getElementById('recent-list');
const btnSync = document.getElementById('btn-sync');
const btnFlush = document.getElementById('btn-flush');
const btnOpenWebApp = document.getElementById('btn-open-webapp');

const settingsForm = document.getElementById('settings-form');
const cfgApiUrl = document.getElementById('cfg-api-url');
const cfgApiToken = document.getElementById('cfg-api-token');
const cfgWebAppUrl = document.getElementById('cfg-webapp-url');
const settingsFeedback = document.getElementById('settings-feedback');

let currentState = {
  apiUrl: '',
  apiToken: '',
  webAppUrl: '',
  recentWords: [],
  pendingSync: [],
};

tabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.tab;
    tabs.forEach((t) => t.classList.toggle('active', t === tab));
    panels.forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
  });
});

function loadState() {
  chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res) => {
    if (!res || !res.ok) return;
    currentState = res;
    cfgApiUrl.value = res.apiUrl || '';
    cfgApiToken.value = res.apiToken || '';
    cfgWebAppUrl.value = res.webAppUrl || '';

    const pendingCount = (res.pendingSync || []).length;
    if (res.apiUrl) {
      statusTextEl.textContent =
        pendingCount > 0
          ? `Đã kết nối Sheets (${pendingCount} từ chờ đẩy)`
          : 'Đã kết nối Google Sheets';
    } else {
      statusTextEl.textContent = 'Chưa gắn URL Sheets (đang lưu tạm)';
    }

    btnFlush.style.display = pendingCount > 0 && res.apiUrl ? 'inline-block' : 'none';
    renderRecentWords(res.recentWords || []);
  });
}

function renderRecentWords(words) {
  recentListEl.innerHTML = '';
  if (!words.length) {
    recentListEl.innerHTML = '<li class="recent-item">Chưa có từ nào được lưu.</li>';
    return;
  }

  for (const w of words.slice(0, 20)) {
    const li = document.createElement('li');
    li.className = 'recent-item';

    const top = document.createElement('div');
    top.className = 'recent-top';

    const wordSpan = document.createElement('span');
    wordSpan.className = 'recent-word';
    wordSpan.textContent = w.word;

    const phonSpan = document.createElement('span');
    phonSpan.className = 'recent-phonetic';
    phonSpan.textContent = w.phonetic || '';

    top.appendChild(wordSpan);
    top.appendChild(phonSpan);
    li.appendChild(top);

    const meaningDiv = document.createElement('div');
    meaningDiv.className = 'recent-meaning';
    meaningDiv.textContent = w.meaningVi || 'Chưa có nghĩa tiếng Việt';
    li.appendChild(meaningDiv);

    if (Array.isArray(w.lists) && w.lists.length > 0) {
      const badge = document.createElement('span');
      badge.className = 'recent-badge';
      badge.textContent = `⭐ ${w.lists.join(', ')}`;
      li.appendChild(badge);
    }

    recentListEl.appendChild(li);
  }
}

quickAddForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const word = inputWord.value.trim();
  if (!word) return;

  btnSaveWord.disabled = true;
  btnSaveWord.textContent = 'Đang lưu & tra từ...';
  addFeedback.textContent = '';
  addFeedback.className = 'feedback';

  chrome.runtime.sendMessage(
    {
      type: 'SAVE_WORD',
      payload: {
        word,
        sourceContext: inputContext.value.trim(),
        lists: inputPriority.checked ? [DEFAULT_LIST_NAME] : [],
      },
    },
    (res) => {
      btnSaveWord.disabled = false;
      btnSaveWord.textContent = 'Lưu & Tự động lấy nghĩa / ví dụ';
      if (res && res.ok) {
        addFeedback.className = 'feedback ok';
        const savedWord = (res.word && res.word.word) || word;
        const lemmaNote = res.lemmaChanged ? ` [từ gốc từ "${word}"]` : '';
        addFeedback.textContent = res.synced
          ? `✅ Đã lưu "${savedWord}"${lemmaNote} (${res.word.meaningVi || 'đã thêm'}) lên Google Sheets!`
          : `💾 Đã lưu tạm "${savedWord}" (vào Cài đặt để kết nối Google Sheets).`;
        inputWord.value = '';
        inputContext.value = '';
        loadState();
      } else {
        addFeedback.className = 'feedback err';
        addFeedback.textContent = `❌ ${(res && res.error) || 'Không thể lưu từ'}`;
      }
    }
  );
});

settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const apiUrl = cfgApiUrl.value.trim();
  const apiToken = cfgApiToken.value.trim();
  const webAppUrl = cfgWebAppUrl.value.trim();

  chrome.storage.local.set({ apiUrl, apiToken, webAppUrl }, () => {
    settingsFeedback.className = 'feedback ok';
    settingsFeedback.textContent = '✅ Đã lưu cài đặt!';
    loadState();
  });
});

btnSync.addEventListener('click', () => {
  btnSync.disabled = true;
  btnSync.textContent = 'Đang đồng bộ...';
  chrome.runtime.sendMessage({ type: 'SYNC_FROM_SHEET' }, (res) => {
    btnSync.disabled = false;
    btnSync.textContent = '↻ Đồng bộ từ Sheets';
    if (res && res.ok) {
      statusTextEl.textContent = `Đã đồng bộ ${res.count} từ từ Sheets`;
      loadState();
    } else {
      statusTextEl.textContent = (res && res.error) || 'Lỗi đồng bộ';
    }
  });
});

btnFlush.addEventListener('click', () => {
  btnFlush.disabled = true;
  chrome.runtime.sendMessage({ type: 'FLUSH_PENDING' }, (res) => {
    btnFlush.disabled = false;
    if (res && res.ok) {
      statusTextEl.textContent = `Đã đẩy ${res.flushed} từ lên Sheets`;
      loadState();
    }
  });
});

btnOpenWebApp.addEventListener('click', () => {
  if (!currentState.webAppUrl) {
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === 'settings'));
    panels.forEach((p) => p.classList.toggle('active', p.id === 'tab-settings'));
    settingsFeedback.className = 'feedback err';
    settingsFeedback.textContent = 'Hãy dán URL Trang Web Luyện Nghe vào đây trước nhé!';
    return;
  }

  let targetUrl = currentState.webAppUrl;
  if (currentState.apiUrl) {
    const hashParams = new URLSearchParams();
    hashParams.set('api', currentState.apiUrl);
    if (currentState.apiToken) hashParams.set('token', currentState.apiToken);
    targetUrl = `${currentState.webAppUrl.split('#')[0]}#${hashParams.toString()}`;
  }
  chrome.tabs.create({ url: targetUrl });
});

loadState();
