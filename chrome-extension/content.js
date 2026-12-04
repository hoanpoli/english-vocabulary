(() => {
  const DEFAULT_LIST_NAME = 'Luyện nghe nhiều';
  let popoverEl = null;
  let toastEl = null;
  let toastTimer = null;
  let currentData = {
    word: '',
    phonetic: '',
    partOfSpeech: '',
    meaningVi: '',
    audioUrl: '',
    sourceContext: '',
  };

  function ensureUI() {
    if (!popoverEl) {
      popoverEl = document.createElement('div');
      popoverEl.id = 'dd-vocab-popover';
      popoverEl.innerHTML = `
        <div class="dd-pop-header">
          <div class="dd-pop-word-wrap">
            <span class="dd-pop-word" id="dd-pop-word"></span>
            <span class="dd-pop-phonetic" id="dd-pop-phonetic"></span>
          </div>
          <button type="button" class="dd-pop-audio-btn" id="dd-pop-audio">🔊 Nghe</button>
        </div>
        <div class="dd-pop-meaning" id="dd-pop-meaning">Đang tra nghĩa...</div>
        <div class="dd-pop-context" id="dd-pop-context" style="display:none;"></div>
        <label class="dd-pop-check">
          <input type="checkbox" id="dd-pop-priority" />
          <span>Thêm vào danh sách "${DEFAULT_LIST_NAME}"</span>
        </label>
        <div class="dd-pop-actions">
          <button type="button" class="dd-pop-save" id="dd-pop-save">Lưu từ mới</button>
          <button type="button" class="dd-pop-close" id="dd-pop-close">Đóng</button>
        </div>
      `;
      document.body.appendChild(popoverEl);

      popoverEl.querySelector('#dd-pop-close').addEventListener('click', hidePopover);
      popoverEl.querySelector('#dd-pop-audio').addEventListener('click', playCurrentWordAudio);
      popoverEl.querySelector('#dd-pop-save').addEventListener('click', handleSaveClick);
    }

    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'dd-vocab-toast';
      document.body.appendChild(toastEl);
    }

    if (!document.getElementById('dd-vocab-fab')) {
      const fab = document.createElement('button');
      fab.id = 'dd-vocab-fab';
      fab.type = 'button';
      fab.textContent = '🎧 Mở Web Luyện Nghe';
      fab.title = 'Mở trang web luyện nghe từ vựng';
      fab.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'GET_STATE' }, (res) => {
          if (res && res.webAppUrl) {
            window.open(res.webAppUrl, '_blank', 'noopener');
          } else {
            showToast(
              'Mở icon Extension trên thanh Chrome để dán link Trang Web Luyện Nghe hoặc xem từ đã lưu.',
              false
            );
          }
        });
      });
      document.body.appendChild(fab);
    }
  }

  function showToast(message, isError) {
    ensureUI();
    toastEl.textContent = message;
    toastEl.classList.toggle('dd-error', Boolean(isError));
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.style.display = 'none';
    }, 3200);
  }

  function hidePopover() {
    if (popoverEl) {
      popoverEl.classList.remove('dd-visible');
    }
  }

  function isEditableElement(node) {
    if (!node) return false;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return false;
    return Boolean(el.closest('input, textarea, [contenteditable="true"]'));
  }

  function cleanWord(raw) {
    return String(raw || '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
      .trim();
  }

  function extractSentenceContext(selection) {
    try {
      if (!selection || selection.rangeCount === 0) return '';
      const node = selection.anchorNode;
      const el = node && (node.nodeType === 1 ? node : node.parentElement);
      if (!el) return '';
      const block = el.closest('p, div, li, span.transcript, .sentence, td') || el;
      const fullText = (block.innerText || block.textContent || '').replace(/\s+/g, ' ').trim();
      if (!fullText || fullText.length > 350) return '';

      const selected = cleanWord(selection.toString());
      if (!selected) return '';

      // Split into sentences and return the one containing the selected word
      const sentences = fullText.split(/(?<=[.!?])\s+/);
      const lower = selected.toLowerCase();
      for (const s of sentences) {
        if (s.toLowerCase().includes(lower) && s.length >= 10 && s.length <= 200) {
          return s.trim();
        }
      }
      return fullText.length <= 180 ? fullText : '';
    } catch (_) {
      return '';
    }
  }

  function positionPopover(rect) {
    const popWidth = 310;
    const margin = 12;
    let left = rect.left + rect.width / 2 - popWidth / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - popWidth - margin));

    let top = rect.bottom + 10;
    if (top + 220 > window.innerHeight) {
      top = Math.max(margin, rect.top - 210);
    }

    popoverEl.style.left = `${left}px`;
    popoverEl.style.top = `${top}px`;
  }

  function openPopoverForSelection(allowInsideInput) {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    if (!allowInsideInput && isEditableElement(selection.anchorNode)) {
      return;
    }

    const raw = selection.toString();
    const word = cleanWord(raw);
    if (!word || word.length > 50 || word.split(/\s+/).length > 4) return;
    if (!/[a-zA-Z]/.test(word)) return;

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;

    ensureUI();

    const contextSentence = extractSentenceContext(selection);
    currentData = {
      word,
      phonetic: '',
      partOfSpeech: '',
      meaningVi: '',
      audioUrl: '',
      sourceContext: contextSentence,
    };

    popoverEl.querySelector('#dd-pop-word').textContent = word;
    popoverEl.querySelector('#dd-pop-phonetic').textContent = '...';
    popoverEl.querySelector('#dd-pop-meaning').textContent = 'Đang tra nghĩa & phiên âm...';

    const ctxEl = popoverEl.querySelector('#dd-pop-context');
    if (contextSentence && contextSentence.toLowerCase() !== word.toLowerCase()) {
      ctxEl.textContent = `"${contextSentence}"`;
      ctxEl.style.display = 'block';
    } else {
      ctxEl.style.display = 'none';
    }

    const saveBtn = popoverEl.querySelector('#dd-pop-save');
    saveBtn.disabled = false;
    saveBtn.textContent = 'Lưu từ mới';

    positionPopover(rect);
    popoverEl.classList.add('dd-visible');

    chrome.runtime.sendMessage({ type: 'LOOKUP_WORD', word }, (res) => {
      if (!res || !res.ok || !res.data) return;
      if (currentData.word !== word) return;
      const d = res.data;
      currentData.baseWord = d.baseWord || word;
      currentData.phonetic = d.phonetic || '';
      currentData.partOfSpeech = d.partOfSpeech || '';
      currentData.meaningVi = d.meaningVi || '';
      currentData.audioUrl = d.audioUrl || '';

      popoverEl.querySelector('#dd-pop-word').textContent =
        d.baseWord && d.baseWord.toLowerCase() !== word.toLowerCase()
          ? `${d.baseWord} ← ${word}`
          : word;
      popoverEl.querySelector('#dd-pop-phonetic').textContent = d.phonetic || '';
      popoverEl.querySelector('#dd-pop-meaning').textContent = d.meaningVi
        ? d.meaningVi
        : 'Chưa tìm thấy nghĩa tự động (vẫn có thể lưu để Sheets bổ sung)';
    });
  }

  function playCurrentWordAudio() {
    if (currentData.audioUrl) {
      const audio = new Audio(currentData.audioUrl);
      audio.play().catch(() => speakFallback(currentData.word));
      return;
    }
    speakFallback(currentData.word);
  }

  function speakFallback(text) {
    if (!text || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  }

  function handleSaveClick() {
    const saveBtn = popoverEl.querySelector('#dd-pop-save');
    const priorityChecked = popoverEl.querySelector('#dd-pop-priority').checked;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang lưu & lấy ví dụ...';

    chrome.runtime.sendMessage(
      {
        type: 'SAVE_WORD',
        payload: {
          word: currentData.word,
          sourceUrl: window.location.href,
          sourceContext: currentData.sourceContext,
          lists: priorityChecked ? [DEFAULT_LIST_NAME] : [],
        },
      },
      (res) => {
        saveBtn.disabled = false;
        if (res && res.ok) {
          hidePopover();
          const savedName = (res.word && res.word.word) || currentData.word;
          const lemmaNote = res.lemmaChanged ? ` (từ gốc từ "${currentData.word}")` : '';
          showToast(
            res.synced
              ? `✅ Đã lưu "${savedName}"${lemmaNote} lên Google Sheets!`
              : `💾 Đã lưu tạm "${savedName}" (hãy cấu hình Google Sheets URL trong Extension).`,
            false
          );
        } else {
          saveBtn.textContent = 'Thử lưu lại';
          showToast(`❌ Lỗi: ${(res && res.error) || 'Không thể lưu'}`, true);
        }
      }
    );
  }

  document.addEventListener('mouseup', (e) => {
    if (popoverEl && popoverEl.contains(e.target)) return;
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        hidePopover();
        return;
      }
      openPopoverForSelection(false);
    }, 30);
  });

  document.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      openPopoverForSelection(true);
    } else if (e.key === 'Escape') {
      hidePopover();
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'DD_TOAST') {
      showToast(msg.message, !msg.ok);
    }
  });

  ensureUI();
})();
