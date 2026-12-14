/**
 * SpeakingStudio — Luyện nói tiếng Anh hội thoại 2 chiều song ngữ Anh - Việt với Gemini AI.
 * Hỗ trợ:
 * 1. Trò chuyện trực tiếp thời gian thực (Gemini Live API qua WebSocket /live, 16kHz PCM in / 24kHz PCM out)
 * 2. Ghi âm từng lượt & Chấm chi tiết (Gemini Transcribe + Hydrogen Analysis + Gemini TTS WAV)
 * 3. Phân tích mức độ dễ hiểu, sửa lỗi từ/câu và tạo danh sách luyện đọc lại ở các lượt sau
 */
(function () {
  const STORAGE_SPEAK_KEY = 'dd_speaking_studio_v1';

  const tabListenBtn = document.getElementById('tab-mode-listen');
  const tabSpeakBtn = document.getElementById('tab-mode-speak');
  const listenModeView = document.getElementById('listen-mode-view');
  const speakModeView = document.getElementById('speak-mode-view');
  const drivingDock = document.getElementById('driving-dock');
  const speakingDock = document.getElementById('speaking-dock');
  const listenControlsLeft = document.getElementById('listen-controls-left');
  const listenControlsRight = document.getElementById('listen-controls-right');

  const topicInput = document.getElementById('speak-topic-input');
  const topicChips = document.querySelectorAll('.topic-chip');
  const voiceSelect = document.getElementById('speak-voice-select');
  const focusWordBanner = document.getElementById('speak-focus-banner');
  const focusWordValue = document.getElementById('speak-focus-value');
  const clearFocusWordBtn = document.getElementById('btn-clear-focus-word');

  const modeLiveBtn = document.getElementById('btn-speak-mode-live');
  const modeTurnBtn = document.getElementById('btn-speak-mode-turn');

  const chatLogEl = document.getElementById('speak-chat-log');
  const speakStatusEl = document.getElementById('speak-status-badge');
  const speakErrorEl = document.getElementById('speak-error-banner');
  const openScriptBtn = document.getElementById('btn-speak-script');
  const clearChatBtn = document.getElementById('btn-speak-clear');

  const scriptModal = document.getElementById('modal-speak-script');
  const scriptModalMeta = document.getElementById('script-modal-meta');
  const scriptModalContent = document.getElementById('script-modal-content');
  const btnCopyScript = document.getElementById('btn-copy-script');
  const btnDownloadScript = document.getElementById('btn-download-script');
  const scriptModalMsg = document.getElementById('script-modal-msg');

  const quickCheckUnderstandBtn = document.getElementById('btn-quick-understand');
  const quickFixErrorsBtn = document.getElementById('btn-quick-fix');
  const quickAnalyzeSessionBtn = document.getElementById('btn-quick-analyze');

  const feedbackCard = document.getElementById('speak-feedback-card');
  const clarityBadge = document.getElementById('speak-clarity-badge');
  const summaryViEl = document.getElementById('speak-summary-vi');
  const correctionsListEl = document.getElementById('speak-corrections-list');
  const drillsListEl = document.getElementById('speak-drills-list');

  const liveControlsWrap = document.getElementById('speak-live-controls');
  const turnControlsWrap = document.getElementById('speak-turn-controls');
  const btnLiveToggle = document.getElementById('btn-live-toggle');
  const btnTurnRecord = document.getElementById('btn-turn-record');
  const speakTextInput = document.getElementById('speak-text-input');
  const speakTextSendBtn = document.getElementById('btn-speak-text-send');

  const speakAudioPlayer = document.getElementById('speak-audio-player');

  const saved = loadSavedState();
  const studioState = {
    activeTab: 'listen', // 'listen' | 'speak'
    speakMode: saved.speakMode || 'live', // 'live' | 'turn'
    topic: saved.topic || 'Tự do (bất kỳ chủ đề nào)',
    voiceName: saved.voiceName || 'Zephyr',
    focusWord: '',
    history: Array.isArray(saved.history) ? saved.history : [],
    understandability: saved.understandability || null,
    corrections: Array.isArray(saved.corrections) ? saved.corrections : [],
    drills: Array.isArray(saved.drills) ? saved.drills : [],
    // Runtime Live WebSocket
    ws: null,
    liveConnected: false,
    liveConnecting: false,
    inputAudioCtx: null,
    outputAudioCtx: null,
    micStream: null,
    processorNode: null,
    nextPlayTime: 0,
    activeSources: new Set(),
    liveUserDraftIdx: -1,
    liveAiDraftIdx: -1,
    // Runtime Turn Recorder
    mediaRecorder: null,
    recordedChunks: [],
    isRecordingTurn: false,
    isProcessingTurn: false,
  };

  function loadSavedState() {
    try {
      const raw = localStorage.getItem(STORAGE_SPEAK_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function formatNowTime() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function saveState() {
    try {
      localStorage.setItem(
        STORAGE_SPEAK_KEY,
        JSON.stringify({
          speakMode: studioState.speakMode,
          topic: studioState.topic,
          voiceName: studioState.voiceName,
          history: studioState.history.slice(-30).map((m) => ({
            role: m.role,
            text: m.text,
            time: m.time || '',
            turnCorrections: Array.isArray(m.turnCorrections) ? m.turnCorrections : undefined,
          })),
          understandability: studioState.understandability,
          corrections: studioState.corrections.slice(-15),
          drills: studioState.drills.slice(-15),
        })
      );
    } catch (_) {}
  }

  function setStatus(text, tone = 'idle') {
    speakStatusEl.textContent = text;
    speakStatusEl.dataset.tone = tone;
  }

  function showError(msg) {
    if (!msg) {
      speakErrorEl.style.display = 'none';
      speakErrorEl.textContent = '';
      return;
    }
    speakErrorEl.textContent = msg;
    speakErrorEl.style.display = 'block';
  }

  function switchAppTab(tab) {
    studioState.activeTab = tab;
    const isSpeak = tab === 'speak';

    tabListenBtn.classList.toggle('active', !isSpeak);
    tabSpeakBtn.classList.toggle('active', isSpeak);

    listenModeView.style.display = isSpeak ? 'none' : 'block';
    speakModeView.style.display = isSpeak ? 'flex' : 'none';
    drivingDock.style.display = isSpeak ? 'none' : 'block';
    speakingDock.style.display = isSpeak ? 'block' : 'none';
    listenControlsLeft.style.display = isSpeak ? 'none' : 'flex';
    listenControlsRight.style.display = isSpeak ? 'none' : 'flex';

    if (isSpeak) {
      if (window.ddVocabApi && typeof window.ddVocabApi.pauseListening === 'function') {
        window.ddVocabApi.pauseListening();
      }
      renderAll();
    } else {
      stopLiveSession();
      stopTurnRecording(true);
      stopSpeakingAudio();
    }
  }

  function setSpeakMode(mode) {
    if (studioState.speakMode === mode) return;
    stopLiveSession();
    stopTurnRecording(true);
    studioState.speakMode = mode;
    saveState();
    renderModeControls();
  }

  function renderModeControls() {
    const isLive = studioState.speakMode === 'live';
    modeLiveBtn.classList.toggle('active', isLive);
    modeTurnBtn.classList.toggle('active', !isLive);
    liveControlsWrap.style.display = isLive ? 'flex' : 'none';
    turnControlsWrap.style.display = isLive ? 'none' : 'flex';

    if (isLive) {
      if (studioState.liveConnecting) {
        btnLiveToggle.textContent = '⏳ Đang kết nối Live...';
        btnLiveToggle.disabled = true;
      } else if (studioState.liveConnected) {
        btnLiveToggle.textContent = '⏹ Kết thúc trò chuyện Live';
        btnLiveToggle.classList.add('recording');
        btnLiveToggle.disabled = false;
      } else {
        btnLiveToggle.textContent = '📞 Bắt đầu trò chuyện trực tiếp';
        btnLiveToggle.classList.remove('recording');
        btnLiveToggle.disabled = false;
      }
    } else {
      if (studioState.isProcessingTurn) {
        btnTurnRecord.textContent = '⏳ AI đang nghe & phản hồi...';
        btnTurnRecord.disabled = true;
        btnTurnRecord.classList.remove('recording');
      } else if (studioState.isRecordingTurn) {
        btnTurnRecord.textContent = '⏹ Dừng & Gửi cho AI';
        btnTurnRecord.disabled = false;
        btnTurnRecord.classList.add('recording');
      } else {
        btnTurnRecord.textContent = '🎙️ Nhấn để nói (Anh hoặc Việt)';
        btnTurnRecord.disabled = false;
        btnTurnRecord.classList.remove('recording');
      }
    }
  }

  function renderFocusWord() {
    if (studioState.focusWord) {
      focusWordValue.textContent = studioState.focusWord;
      focusWordBanner.style.display = 'flex';
    } else {
      focusWordBanner.style.display = 'none';
    }
  }

  function renderChatLog() {
    chatLogEl.innerHTML = '';
    if (studioState.history.length === 0) {
      const welcome = document.createElement('div');
      welcome.className = 'speak-empty-guide';
      welcome.innerHTML = `
        <div class="guide-title">👋 Sẵn sàng luyện nói song ngữ Anh – Việt</div>
        <p>Bạn có thể nói <strong>tiếng Anh</strong>, <strong>tiếng Việt</strong>, hoặc <strong>trộn cả hai</strong> như nói chuyện với gia sư thật:</p>
        <ul>
          <li>Nói một đoạn tiếng Anh rồi hỏi: <em>"Người nghe có hiểu tôi nói gì không? Tóm tắt lại bằng tiếng Việt."</em></li>
          <li>Hỏi tiếp: <em>"Bạn sửa lỗi các từ tôi vừa nói nhé!"</em> — AI sẽ sửa và yêu cầu bạn đọc lại từng từ/câu sai ở các lượt sau.</li>
        </ul>
      `;
      chatLogEl.appendChild(welcome);
      return;
    }

    studioState.history.forEach((msg, idx) => {
      const bubble = document.createElement('div');
      bubble.className = `chat-bubble ${msg.role === 'user' ? 'chat-user' : 'chat-ai'}`;

      const header = document.createElement('div');
      header.className = 'chat-meta';
      const who = document.createElement('span');
      const timeLabel = msg.time ? ` • ${msg.time}` : '';
      who.textContent = `#${idx + 1} ${msg.role === 'user' ? '🧑 Bạn' : '🤖 Đối tác AI'}${timeLabel}`;
      header.appendChild(who);

      const headerActions = document.createElement('span');
      headerActions.className = 'chat-meta-actions';

      if (msg.role === 'assistant' && msg.text) {
        const replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'chat-replay-btn';
        replayBtn.textContent = '🔊 Nghe lại';
        replayBtn.addEventListener('click', () => {
          if (msg.audioBase64) {
            playWavBase64(msg.audioBase64);
          } else {
            speakTextViaServerOrFallback(msg.text);
          }
        });
        headerActions.appendChild(replayBtn);
      }

      if (msg.text) {
        const copyTurnBtn = document.createElement('button');
        copyTurnBtn.type = 'button';
        copyTurnBtn.className = 'chat-replay-btn';
        copyTurnBtn.title = 'Copy lời thoại lượt này';
        copyTurnBtn.textContent = '📋';
        copyTurnBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(msg.text);
            copyTurnBtn.textContent = '✓';
            setTimeout(() => {
              copyTurnBtn.textContent = '📋';
            }, 1200);
          } catch (_) {}
        });
        headerActions.appendChild(copyTurnBtn);
      }

      header.appendChild(headerActions);

      const body = document.createElement('div');
      body.className = 'chat-text';
      body.textContent = msg.text;

      bubble.appendChild(header);
      bubble.appendChild(body);

      if (Array.isArray(msg.turnCorrections) && msg.turnCorrections.length > 0) {
        const fixBox = document.createElement('div');
        fixBox.className = 'chat-turn-corrections';
        fixBox.textContent =
          '✏️ Gợi ý sửa: ' +
          msg.turnCorrections
            .map((c) => `${c.wrong ? `"${c.wrong}" → ` : ''}"${c.correct}"`)
            .join(' • ');
        bubble.appendChild(fixBox);
      }

      chatLogEl.appendChild(bubble);
    });

    chatLogEl.scrollTop = chatLogEl.scrollHeight;
  }

  function renderFeedbackPanel() {
    const hasFeedback =
      studioState.understandability ||
      studioState.corrections.length > 0 ||
      studioState.drills.length > 0;

    feedbackCard.style.display = hasFeedback ? 'block' : 'none';
    if (!hasFeedback) return;

    if (studioState.understandability) {
      const score = studioState.understandability.clarityScore || 8;
      const understood = studioState.understandability.understood !== false;
      clarityBadge.textContent = `${understood ? '✅ Dễ hiểu' : '⚠️ Cần rõ hơn'} • ${score}/10`;
      clarityBadge.className = `clarity-badge ${understood ? 'good' : 'warn'}`;
      summaryViEl.textContent = studioState.understandability.summaryVi || '';
      summaryViEl.style.display = studioState.understandability.summaryVi ? 'block' : 'none';
    } else {
      clarityBadge.textContent = 'Phân tích hội thoại';
      clarityBadge.className = 'clarity-badge';
      summaryViEl.style.display = 'none';
    }

    // Corrections
    correctionsListEl.innerHTML = '';
    if (studioState.corrections.length > 0) {
      const title = document.createElement('div');
      title.className = 'sub-block-title';
      title.textContent = '✏️ Lỗi đã sửa';
      correctionsListEl.appendChild(title);

      studioState.corrections.forEach((c) => {
        const item = document.createElement('div');
        item.className = 'correction-item';

        const top = document.createElement('div');
        top.className = 'correction-pair';

        const wrongSpan = document.createElement('span');
        wrongSpan.className = 'wrong-phrase';
        wrongSpan.textContent = c.wrong || '';

        const arrow = document.createElement('span');
        arrow.className = 'arrow-sep';
        arrow.textContent = '→';

        const rightSpan = document.createElement('span');
        rightSpan.className = 'right-phrase';
        rightSpan.textContent = c.correct || '';

        top.appendChild(wrongSpan);
        top.appendChild(arrow);
        top.appendChild(rightSpan);

        if (c.phonetic) {
          const ipa = document.createElement('span');
          ipa.className = 'drill-ipa';
          ipa.textContent = c.phonetic;
          top.appendChild(ipa);
        }

        const exp = document.createElement('div');
        exp.className = 'correction-explain';
        exp.textContent = c.explanationVi || '';

        item.appendChild(top);
        item.appendChild(exp);
        correctionsListEl.appendChild(item);
      });
    }

    // Practice drills (words / sentences to read aloud)
    drillsListEl.innerHTML = '';
    if (studioState.drills.length > 0) {
      const title = document.createElement('div');
      title.className = 'sub-block-title';
      title.textContent = '🗣️ Từ & câu cần luyện đọc lại';
      drillsListEl.appendChild(title);

      studioState.drills.forEach((drill, idx) => {
        const card = document.createElement('div');
        card.className = `drill-item${drill.completed ? ' completed' : ''}`;

        const top = document.createElement('div');
        top.className = 'drill-top';

        const textWrap = document.createElement('div');
        const phraseEl = document.createElement('div');
        phraseEl.className = 'drill-phrase';
        phraseEl.textContent = drill.text;
        textWrap.appendChild(phraseEl);

        if (drill.phonetic || drill.meaningVi) {
          const metaEl = document.createElement('div');
          metaEl.className = 'drill-meta';
          metaEl.textContent = [drill.phonetic, drill.meaningVi].filter(Boolean).join(' • ');
          textWrap.appendChild(metaEl);
        }
        if (drill.tipVi) {
          const tipEl = document.createElement('div');
          tipEl.className = 'drill-tip';
          tipEl.textContent = `💡 ${drill.tipVi}`;
          textWrap.appendChild(tipEl);
        }

        const badge = document.createElement('span');
        badge.className = `drill-status${drill.completed ? ' done' : ''}`;
        badge.textContent = drill.completed ? '✅ Đã đạt' : '⏳ Chờ đọc';

        top.appendChild(textWrap);
        top.appendChild(badge);
        card.appendChild(top);

        const actions = document.createElement('div');
        actions.className = 'drill-actions';

        const btnHear = document.createElement('button');
        btnHear.type = 'button';
        btnHear.className = 'mini-pill';
        btnHear.textContent = '🔊 Nghe mẫu';
        btnHear.addEventListener('click', () => speakTextViaServerOrFallback(drill.text));

        const btnPractice = document.createElement('button');
        btnPractice.type = 'button';
        btnPractice.className = 'mini-pill';
        btnPractice.textContent = '🎙️ Đọc lại câu này';
        btnPractice.addEventListener('click', () => practiceSpecificDrill(drill));

        const btnSaveVocab = document.createElement('button');
        btnSaveVocab.type = 'button';
        btnSaveVocab.className = 'mini-pill';
        btnSaveVocab.textContent = drill.savedToVocab ? '✓ Đã lưu từ' : '＋ Lưu từ vựng';
        btnSaveVocab.disabled = Boolean(drill.savedToVocab);
        btnSaveVocab.addEventListener('click', async () => {
          if (!window.ddVocabApi || typeof window.ddVocabApi.saveWordFromSpeaking !== 'function') return;
          btnSaveVocab.disabled = true;
          btnSaveVocab.textContent = '⏳ Đang lưu...';
          const ok = await window.ddVocabApi.saveWordFromSpeaking({
            word: drill.text,
            phonetic: drill.phonetic || '',
            meaningVi: drill.meaningVi || '',
            tipVi: drill.tipVi || '',
          });
          if (ok) {
            studioState.drills[idx].savedToVocab = true;
            saveState();
            btnSaveVocab.textContent = '✓ Đã lưu từ';
          } else {
            btnSaveVocab.disabled = false;
            btnSaveVocab.textContent = '＋ Lưu từ vựng';
          }
        });

        actions.appendChild(btnHear);
        actions.appendChild(btnPractice);
        actions.appendChild(btnSaveVocab);
        card.appendChild(actions);

        drillsListEl.appendChild(card);
      });
    }
  }

  function renderAll() {
    topicInput.value = studioState.topic;
    voiceSelect.value = studioState.voiceName;
    renderFocusWord();
    renderModeControls();
    renderChatLog();
    renderFeedbackPanel();
  }

  function mergeStructuredFeedback(data) {
    if (!data) return;
    if (data.understandability) {
      studioState.understandability = data.understandability;
    } else if (data.summaryVi) {
      studioState.understandability = {
        understood: (data.clarityScore || 8) >= 5,
        clarityScore: data.clarityScore || 8,
        summaryVi: data.summaryVi,
      };
    }

    if (Array.isArray(data.corrections) && data.corrections.length > 0) {
      data.corrections.forEach((c) => {
        if (!c || !c.correct) return;
        const exists = studioState.corrections.some(
          (x) => x.correct.toLowerCase() === c.correct.toLowerCase() && x.wrong === c.wrong
        );
        if (!exists) {
          studioState.corrections.unshift(c);
        }
      });
      studioState.corrections = studioState.corrections.slice(0, 12);
    }

    if (Array.isArray(data.completedDrills) && data.completedDrills.length > 0) {
      const doneSet = new Set(data.completedDrills.map((s) => String(s).trim().toLowerCase()));
      studioState.drills.forEach((d) => {
        if (doneSet.has(String(d.text).trim().toLowerCase())) {
          d.completed = true;
        }
      });
    }

    if (Array.isArray(data.practiceDrills) && data.practiceDrills.length > 0) {
      data.practiceDrills.forEach((d) => {
        if (!d || !d.text) return;
        const idx = studioState.drills.findIndex(
          (x) => x.text.trim().toLowerCase() === d.text.trim().toLowerCase()
        );
        if (idx === -1) {
          studioState.drills.unshift({
            text: d.text.trim(),
            phonetic: d.phonetic || '',
            meaningVi: d.meaningVi || '',
            tipVi: d.tipVi || '',
            completed: false,
            savedToVocab: false,
          });
        }
      });
      studioState.drills = studioState.drills.slice(0, 12);
    }

    saveState();
    renderFeedbackPanel();
  }

  // ==================== AUDIO PLAYBACK HELPERS ====================

  function stopSpeakingAudio() {
    if (!speakAudioPlayer.paused) {
      speakAudioPlayer.pause();
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    stopLiveAudioPlayback();
  }

  function playWavBase64(base64) {
    if (!base64) return;
    stopSpeakingAudio();
    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      speakAudioPlayer.src = url;
      speakAudioPlayer.onended = () => URL.revokeObjectURL(url);
      speakAudioPlayer.play().catch(() => {});
    } catch (_) {}
  }

  function speakFallbackBrowser(text) {
    if (!('speechSynthesis' in window) || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const hasViChars = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(text);
    utter.lang = hasViChars ? 'vi-VN' : 'en-US';
    window.speechSynthesis.speak(utter);
  }

  function resolveSpeakUrl(path) {
    return new URL(path.replace(/^\/+/, ''), window.location.href).toString();
  }

  function extractHtmlTitle(html) {
    const match = String(html || '').match(/<title[^>]*>([^<]+)<\/title>/i);
    return match ? match[1].trim() : '';
  }

  async function fetchJsonSafe(path, options = {}) {
    const targetUrl = resolveSpeakUrl(path);
    const res = await fetch(targetUrl, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
    });
    const rawText = await res.text();
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch (_) {
      const trimmed = rawText.trim().toLowerCase();
      if (trimmed.startsWith('<html') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<')) {
        const title = extractHtmlTitle(rawText);
        const finalUrl = res.url || targetUrl;
        if (finalUrl.includes('__cookie_check') || finalUrl.includes('applet-auth-bridge')) {
          throw new Error(
            `Phiên xác thực trong khung xem trước đã hết hạn hoặc trình duyệt đang chặn cookie (${res.status}). Hãy bật cookie cho trang này hoặc tải lại trang (F5).`
          );
        }

        if (!path.includes('health')) {
          try {
            const probeRes = await fetch(resolveSpeakUrl('api/speak/health'), {
              credentials: 'same-origin',
              cache: 'no-store',
            });
            const probeText = await probeRes.text();
            const probeJson = JSON.parse(probeText);
            if (probeRes.ok && probeJson?.ok) {
              throw new Error(
                `Máy chủ trả về trang HTML (${res.status}${title ? `: ${title}` : ''}) khi gọi ${path}. Hãy tải lại trang (F5) rồi thử lại.`
              );
            }
          } catch (probeErr) {
            if (probeErr && probeErr.message && probeErr.message.includes('Máy chủ trả về trang HTML')) {
              throw probeErr;
            }
          }
        }

        throw new Error(
          `Địa chỉ hiện tại (${window.location.origin}) chỉ đang chạy web tĩnh (không có máy chủ AI Node.js ở /api/speak, HTTP ${res.status}${title ? ` — ${title}` : ''}). Để dùng tính năng Luyện nói AI, hãy mở đúng ứng dụng chạy trên máy chủ Node.js (ví dụ link preview AI Studio hoặc chạy "npm start" có GEMINI_API_KEY).`
        );
      }
      throw new Error(`Phản hồi không hợp lệ từ máy chủ (${res.status}).`);
    }
    return { res, json };
  }

  async function speakTextViaServerOrFallback(text) {
    if (!text) return;
    showError('');
    try {
      const { res, json } = await fetchJsonSafe('api/speak/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceName: studioState.voiceName,
        }),
      });
      if (res.ok && json.ok && json.audioBase64) {
        playWavBase64(json.audioBase64);
        return;
      }
      speakFallbackBrowser(text);
    } catch (_) {
      speakFallbackBrowser(text);
    }
  }

  // ==================== LIVE API WEBSOCKET MODE ====================

  function floatTo16kPcmBase64(float32Array, sourceRate) {
    let samples = float32Array;
    if (sourceRate && sourceRate !== 16000) {
      const ratio = sourceRate / 16000;
      const newLen = Math.max(1, Math.round(float32Array.length / ratio));
      const downsampled = new Float32Array(newLen);
      for (let i = 0; i < newLen; i++) {
        const srcIdx = Math.min(float32Array.length - 1, Math.floor(i * ratio));
        downsampled[i] = float32Array[srcIdx];
      }
      samples = downsampled;
    }

    const int16 = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }

    const bytes = new Uint8Array(int16.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function playLivePcmChunk(base64) {
    if (!studioState.outputAudioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      studioState.outputAudioCtx = new Ctx({ sampleRate: 24000 });
    }
    const ctx = studioState.outputAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (studioState.nextPlayTime < now) {
      studioState.nextPlayTime = now + 0.03;
    }
    source.start(studioState.nextPlayTime);
    studioState.nextPlayTime += audioBuffer.duration;

    studioState.activeSources.add(source);
    source.onended = () => {
      studioState.activeSources.delete(source);
    };
  }

  function stopLiveAudioPlayback() {
    studioState.activeSources.forEach((src) => {
      try {
        src.stop();
      } catch (_) {}
    });
    studioState.activeSources.clear();
    studioState.nextPlayTime = 0;
  }

  async function startLiveSession() {
    if (studioState.liveConnected || studioState.liveConnecting) return;
    showError('');
    stopSpeakingAudio();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('Trình duyệt không hỗ trợ micro trực tiếp. Hãy chuyển sang chế độ "Ghi âm từng lượt" hoặc nhập văn bản.');
      return;
    }

    studioState.liveConnecting = true;
    renderModeControls();
    setStatus('Đang kiểm tra kết nối & xin quyền micro...', 'busy');

    try {
      const { res: healthRes, json: health } = await fetchJsonSafe('api/speak/health');
      if (!healthRes.ok || !health.ok) {
        throw new Error(health?.error || 'Máy chủ AI chưa sẵn sàng.');
      }
      if (!health.hasGeminiKey) {
        throw new Error('Chưa có GEMINI_API_KEY trên máy chủ. Hãy kiểm tra Settings > Secrets trong AI Studio.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      studioState.micStream = stream;

      const Ctx = window.AudioContext || window.webkitAudioContext;
      const inCtx = new Ctx({ sampleRate: 16000 });
      const outCtx = new Ctx({ sampleRate: 24000 });
      studioState.inputAudioCtx = inCtx;
      studioState.outputAudioCtx = outCtx;
      if (inCtx.state === 'suspended') await inCtx.resume();
      if (outCtx.state === 'suspended') await outCtx.resume();

      const wsUrl = new URL('live', window.location.href);
      wsUrl.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(wsUrl.toString());
      studioState.ws = ws;

      let opened = false;
      const fallbackToTurnMode = (reasonMsg) => {
        stopLiveSession();
        setSpeakMode('turn');
        showError(reasonMsg);
      };

      ws.onopen = () => {
        opened = true;
        ws.send(
          JSON.stringify({
            type: 'start',
            topic: studioState.topic,
            voiceName: studioState.voiceName,
            focusWord: studioState.focusWord,
            pendingDrills: studioState.drills.filter((d) => !d.completed),
          })
        );
      };

      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch (_) {
          return;
        }

        if (msg.type === 'ready') {
          studioState.liveConnecting = false;
          studioState.liveConnected = true;
          setStatus('🔴 Đang trò chuyện Live — hãy nói tiếng Anh hoặc tiếng Việt', 'live');
          renderModeControls();
          startMicStreaming();
        } else if (msg.type === 'audio' && msg.audio) {
          setStatus('🤖 AI đang trả lời...', 'speaking');
          playLivePcmChunk(msg.audio);
        } else if (msg.type === 'interrupted') {
          stopLiveAudioPlayback();
          setStatus('🔴 Đang nghe bạn nói...', 'live');
        } else if (msg.type === 'inputTranscript' && msg.text) {
          appendLiveTranscript('user', msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          appendLiveTranscript('assistant', msg.text);
        } else if (msg.type === 'turnComplete') {
          studioState.liveUserDraftIdx = -1;
          studioState.liveAiDraftIdx = -1;
          saveState();
          setStatus('🔴 Đang nghe bạn nói...', 'live');
        } else if (msg.type === 'error') {
          showError(msg.error || 'Lỗi kết nối Gemini Live.');
          stopLiveSession();
        } else if (msg.type === 'closed') {
          if (studioState.liveConnected || studioState.liveConnecting) {
            stopLiveSession();
          }
        }
      };

      ws.onerror = () => {
        if (!opened || studioState.liveConnecting) {
          fallbackToTurnMode(
            'Không thể mở WebSocket Live trên kết nối hiện tại — đã tự chuyển sang chế độ "Ghi âm từng lượt" để bạn nói chuyện ngay.'
          );
        } else {
          showError('Kết nối WebSocket Live bị gián đoạn. Bạn có thể bấm kết nối lại hoặc dùng "Ghi âm từng lượt".');
          stopLiveSession();
        }
      };

      ws.onclose = (ev) => {
        if (studioState.liveConnecting && !opened) {
          fallbackToTurnMode(
            `Không thể mở WebSocket Live (mã ${ev?.code || 1006}) — đã tự chuyển sang chế độ "Ghi âm từng lượt" để bạn nói chuyện ngay.`
          );
          return;
        }
        if (studioState.liveConnected || studioState.liveConnecting) {
          stopLiveSession();
        }
      };
    } catch (err) {
      showError(
        err && err.name === 'NotAllowedError'
          ? 'Bạn chưa cấp quyền Micro. Hãy cho phép Micro trong trình duyệt rồi thử lại.'
          : err?.message || `Không mở được phiên Live: ${err}`
      );
      stopLiveSession();
    }
  }

  function startMicStreaming() {
    if (!studioState.micStream || !studioState.inputAudioCtx || !studioState.ws) return;
    const ctx = studioState.inputAudioCtx;
    const source = ctx.createMediaStreamSource(studioState.micStream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);

    // Connect through muted gain node so browser keeps onaudioprocess running without mic feedback
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    processor.onaudioprocess = (e) => {
      if (!studioState.liveConnected || !studioState.ws || studioState.ws.readyState !== WebSocket.OPEN) {
        return;
      }
      const pcmBase64 = floatTo16kPcmBase64(e.inputBuffer.getChannelData(0), ctx.sampleRate);
      studioState.ws.send(JSON.stringify({ type: 'audio', audio: pcmBase64 }));
    };

    studioState.processorNode = { processor, source, silentGain };
  }

  function appendLiveTranscript(role, chunkText) {
    const clean = String(chunkText || '');
    if (!clean) return;

    if (role === 'user') {
      studioState.liveAiDraftIdx = -1;
      if (studioState.liveUserDraftIdx >= 0 && studioState.history[studioState.liveUserDraftIdx]) {
        const cur = studioState.history[studioState.liveUserDraftIdx].text;
        studioState.history[studioState.liveUserDraftIdx].text = smartJoinTranscript(cur, clean);
      } else {
        studioState.history.push({ role: 'user', text: clean.trimStart(), time: formatNowTime() });
        studioState.liveUserDraftIdx = studioState.history.length - 1;
      }
    } else {
      studioState.liveUserDraftIdx = -1;
      if (studioState.liveAiDraftIdx >= 0 && studioState.history[studioState.liveAiDraftIdx]) {
        const cur = studioState.history[studioState.liveAiDraftIdx].text;
        studioState.history[studioState.liveAiDraftIdx].text = smartJoinTranscript(cur, clean);
      } else {
        studioState.history.push({ role: 'assistant', text: clean.trimStart(), time: formatNowTime() });
        studioState.liveAiDraftIdx = studioState.history.length - 1;
      }
    }
    renderChatLog();
  }

  function smartJoinTranscript(prev, next) {
    if (!prev) return next.trimStart();
    if (/^[.,!?;:)\]]/.test(next) || /^\s/.test(next) || /\s$/.test(prev)) {
      return prev + next;
    }
    if (/[.!?]$/.test(prev)) {
      return `${prev} ${next}`;
    }
    return prev + next;
  }

  function stopLiveSession() {
    studioState.liveConnected = false;
    studioState.liveConnecting = false;
    studioState.liveUserDraftIdx = -1;
    studioState.liveAiDraftIdx = -1;

    if (studioState.processorNode) {
      try {
        studioState.processorNode.processor.disconnect();
        studioState.processorNode.source.disconnect();
        studioState.processorNode.silentGain.disconnect();
      } catch (_) {}
      studioState.processorNode = null;
    }

    if (studioState.micStream) {
      studioState.micStream.getTracks().forEach((t) => t.stop());
      studioState.micStream = null;
    }

    if (studioState.inputAudioCtx) {
      studioState.inputAudioCtx.close().catch(() => {});
      studioState.inputAudioCtx = null;
    }

    stopLiveAudioPlayback();

    if (studioState.outputAudioCtx) {
      studioState.outputAudioCtx.close().catch(() => {});
      studioState.outputAudioCtx = null;
    }

    if (studioState.ws) {
      try {
        studioState.ws.close();
      } catch (_) {}
      studioState.ws = null;
    }

    setStatus('Sẵn sàng trò chuyện', 'idle');
    renderModeControls();
    saveState();
  }

  // ==================== TURN-BASED VOICE & TEXT COACH ====================

  async function startTurnRecording() {
    if (studioState.isRecordingTurn || studioState.isProcessingTurn) return;
    showError('');
    stopSpeakingAudio();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      showError('Trình duyệt không hỗ trợ ghi âm. Bạn có thể nhập câu vào ô bên dưới để trò chuyện.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);

      studioState.recordedChunks = [];
      studioState.mediaRecorder = recorder;
      studioState.isRecordingTurn = true;
      setStatus('🎙️ Đang ghi âm... nói tiếng Anh hoặc tiếng Việt thoải mái', 'live');
      renderModeControls();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          studioState.recordedChunks.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const chunks = studioState.recordedChunks;
        studioState.recordedChunks = [];
        studioState.mediaRecorder = null;

        if (studioState._cancelTurnRecording) {
          studioState._cancelTurnRecording = false;
          return;
        }

        if (!chunks.length) {
          setStatus('Sẵn sàng trò chuyện', 'idle');
          renderModeControls();
          return;
        }

        const mimeType = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(chunks, { type: mimeType });
        const base64 = await blobToBase64(blob);
        await submitTurnPayload({ audioBase64: base64, audioMimeType: mimeType });
      };

      recorder.start();
    } catch (err) {
      showError(
        err && err.name === 'NotAllowedError'
          ? 'Bạn chưa cấp quyền Micro. Hãy bật quyền Micro rồi thử lại.'
          : `Không ghi âm được: ${err.message || err}`
      );
      studioState.isRecordingTurn = false;
      renderModeControls();
    }
  }

  function stopTurnRecording(cancel = false) {
    studioState._cancelTurnRecording = cancel;
    if (studioState.mediaRecorder && studioState.mediaRecorder.state !== 'inactive') {
      studioState.isRecordingTurn = false;
      studioState.mediaRecorder.stop();
    } else {
      studioState.isRecordingTurn = false;
    }
    renderModeControls();
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function submitTurnPayload({ audioBase64 = '', audioMimeType = '', text = '' }) {
    if (studioState.isProcessingTurn) return;
    showError('');
    studioState.isProcessingTurn = true;
    setStatus('⏳ AI đang nghe, phân tích & tạo giọng phản hồi...', 'busy');
    renderModeControls();

    try {
      const { res, json } = await fetchJsonSafe('api/speak/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          audioMimeType,
          text,
          topic: studioState.topic,
          voiceName: studioState.voiceName,
          focusWord: studioState.focusWord,
          history: studioState.history.slice(-14).map((m) => ({ role: m.role, text: m.text })),
          pendingDrills: studioState.drills.filter((d) => !d.completed),
        }),
      });
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Lỗi máy chủ (${res.status})`);
      }

      const turnTime = formatNowTime();
      const turnFixes = Array.isArray(json.reply?.corrections) ? json.reply.corrections : [];
      if (json.userTranscript) {
        studioState.history.push({
          role: 'user',
          text: json.userTranscript,
          time: turnTime,
          turnCorrections: turnFixes.length ? turnFixes : undefined,
        });
      }
      const aiText = json.reply?.spokenReply || '';
      if (aiText) {
        studioState.history.push({
          role: 'assistant',
          text: aiText,
          time: formatNowTime(),
          audioBase64: json.ttsAudioBase64 || '',
        });
      }

      mergeStructuredFeedback(json.reply);
      saveState();
      renderChatLog();

      if (json.ttsWarning) {
        showError(`Lưu ý âm thanh: ${json.ttsWarning}`);
      }

      if (json.ttsAudioBase64) {
        setStatus('🔊 AI đang phản hồi...', 'speaking');
        playWavBase64(json.ttsAudioBase64);
      } else if (aiText) {
        speakFallbackBrowser(aiText);
      }

      setStatus('Sẵn sàng lượt tiếp theo', 'idle');
    } catch (err) {
      showError(err.message || 'Không thể kết nối AI.');
      setStatus('Có lỗi xảy ra', 'idle');
    } finally {
      studioState.isProcessingTurn = false;
      renderModeControls();
    }
  }

  async function analyzeLiveHistory() {
    if (studioState.history.length === 0) {
      showError('Hãy nói vài câu trước khi bấm phân tích nhé.');
      return;
    }
    showError('');
    setStatus('⏳ Đang tổng hợp lỗi & từ cần luyện đọc lại...', 'busy');
    quickAnalyzeSessionBtn.disabled = true;

    try {
      const { res, json } = await fetchJsonSafe('api/speak/analyze-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          history: studioState.history.slice(-20).map((m) => ({ role: m.role, text: m.text })),
          topic: studioState.topic,
          pendingDrills: studioState.drills.filter((d) => !d.completed),
        }),
      });
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Không phân tích được hội thoại.');
      }
      mergeStructuredFeedback(json.analysis);
      setStatus('✅ Đã cập nhật bảng sửa lỗi & từ cần đọc lại', 'idle');
    } catch (err) {
      showError(err.message || 'Lỗi phân tích hội thoại.');
    } finally {
      quickAnalyzeSessionBtn.disabled = false;
    }
  }

  async function sendQuickOrTextMessage(text) {
    const clean = String(text || '').trim();
    if (!clean) return;

    if (studioState.speakMode === 'live' && studioState.liveConnected && studioState.ws) {
      studioState.liveAiDraftIdx = -1;
      studioState.liveUserDraftIdx = -1;
      studioState.history.push({ role: 'user', text: clean, time: formatNowTime() });
      renderChatLog();
      studioState.ws.send(JSON.stringify({ type: 'text', text: clean }));
      setStatus('🤖 AI đang trả lời...', 'speaking');
      return;
    }

    if (studioState.speakMode === 'live' && !studioState.liveConnected) {
      // If user isn't in a Live call right now, use Turn Coach seamlessly!
      await submitTurnPayload({ text: clean });
      return;
    }

    await submitTurnPayload({ text: clean });
  }

  function practiceSpecificDrill(drill) {
    if (!drill || !drill.text) return;
    if (studioState.speakMode === 'live' && studioState.liveConnected && studioState.ws) {
      studioState.ws.send(
        JSON.stringify({
          type: 'text',
          text: `Tôi chuẩn bị đọc lại câu/từ "${drill.text}". Hãy lắng nghe và chấm xem tôi phát âm chuẩn chưa nhé.`,
        })
      );
      setStatus(`🎙️ Hãy đọc to: "${drill.text}"`, 'live');
      return;
    }
    setSpeakMode('turn');
    setStatus(`🎙️ Bấm nút Ghi âm và đọc to: "${drill.text}"`, 'idle');
    speakTextViaServerOrFallback(drill.text);
  }

  // ==================== EVENT LISTENERS ====================

  tabListenBtn.addEventListener('click', () => switchAppTab('listen'));
  tabSpeakBtn.addEventListener('click', () => switchAppTab('speak'));

  modeLiveBtn.addEventListener('click', () => setSpeakMode('live'));
  modeTurnBtn.addEventListener('click', () => setSpeakMode('turn'));

  topicInput.addEventListener('change', () => {
    studioState.topic = topicInput.value.trim() || 'Tự do (bất kỳ chủ đề nào)';
    saveState();
    if (studioState.liveConnected && studioState.ws) {
      studioState.ws.send(
        JSON.stringify({
          type: 'contextUpdate',
          topic: studioState.topic,
          focusWord: studioState.focusWord,
          pendingDrills: studioState.drills.filter((d) => !d.completed),
        })
      );
    }
  });

  topicChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const t = chip.dataset.topic || '';
      topicInput.value = t;
      topicInput.dispatchEvent(new Event('change'));
    });
  });

  voiceSelect.addEventListener('change', () => {
    studioState.voiceName = voiceSelect.value;
    saveState();
  });

  clearFocusWordBtn.addEventListener('click', () => {
    studioState.focusWord = '';
    renderFocusWord();
  });

  clearChatBtn.addEventListener('click', () => {
    stopLiveSession();
    stopTurnRecording(true);
    stopSpeakingAudio();
    studioState.history = [];
    studioState.understandability = null;
    studioState.corrections = [];
    studioState.drills = [];
    saveState();
    showError('');
    renderAll();
    setStatus('Đã làm mới cuộc trò chuyện', 'idle');
  });

  btnLiveToggle.addEventListener('click', () => {
    if (studioState.liveConnected || studioState.liveConnecting) {
      stopLiveSession();
    } else {
      startLiveSession();
    }
  });

  btnTurnRecord.addEventListener('click', () => {
    if (studioState.isRecordingTurn) {
      stopTurnRecording(false);
    } else {
      startTurnRecording();
    }
  });

  speakTextSendBtn.addEventListener('click', () => {
    const val = speakTextInput.value.trim();
    if (!val) return;
    speakTextInput.value = '';
    sendQuickOrTextMessage(val);
  });

  speakTextInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      speakTextSendBtn.click();
    }
  });

  quickCheckUnderstandBtn.addEventListener('click', () => {
    sendQuickOrTextMessage(
      'Liệu người nghe bản xứ có hiểu những gì tôi vừa nói không? Hãy tóm tắt lại ý tôi vừa nói bằng tiếng Việt nhé.'
    );
  });

  quickFixErrorsBtn.addEventListener('click', () => {
    sendQuickOrTextMessage(
      'Bạn có thể sửa lỗi phát âm, từ vựng và ngữ pháp các câu tôi đã nói, rồi yêu cầu tôi đọc lại các từ hoặc câu đó ở các lượt tiếp theo không?'
    );
  });

  quickAnalyzeSessionBtn.addEventListener('click', analyzeLiveHistory);

  function buildPlainTextScript() {
    const lines = [
      `BẢN SCRIPT LUYỆN NÓI TIẾNG ANH`,
      `Chủ đề: ${studioState.topic || 'Tự do'}`,
      `Số lượt thoại: ${studioState.history.length}`,
      `----------------------------------------`,
    ];
    studioState.history.forEach((msg, idx) => {
      const who = msg.role === 'user' ? 'Bạn' : 'Đối tác AI';
      const timeStr = msg.time ? ` [${msg.time}]` : '';
      lines.push(`#${idx + 1}${timeStr} ${who}: ${msg.text}`);
      if (Array.isArray(msg.turnCorrections) && msg.turnCorrections.length > 0) {
        const fixes = msg.turnCorrections
          .map((c) => `${c.wrong ? `${c.wrong} -> ` : ''}${c.correct}`)
          .join(' | ');
        lines.push(`   -> Gợi ý sửa: ${fixes}`);
      }
    });
    if (studioState.corrections.length > 0) {
      lines.push('', 'TỔNG HỢP LỖI ĐÃ SỬA:');
      studioState.corrections.forEach((c, i) => {
        lines.push(`${i + 1}. ${c.wrong || ''} -> ${c.correct} (${c.explanationVi || ''})`);
      });
    }
    if (studioState.drills.length > 0) {
      lines.push('', 'CÂU / TỪ CẦN LUYỆN ĐỌC LẠI:');
      studioState.drills.forEach((d, i) => {
        lines.push(`${i + 1}. [${d.completed ? 'Đã đạt' : 'Chờ đọc'}] ${d.text} — ${d.meaningVi || ''}`);
      });
    }
    return lines.join('\n');
  }

  function openScriptModal() {
    scriptModalMsg.textContent = '';
    scriptModalMeta.textContent = `Chủ đề: ${studioState.topic} • ${studioState.history.length} lượt thoại`;
    scriptModalContent.innerHTML = '';

    if (studioState.history.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'script-turn-body';
      empty.textContent = 'Chưa có lượt thoại nào. Hãy bắt đầu nói hoặc gửi tin nhắn để tạo bản script tự động.';
      scriptModalContent.appendChild(empty);
    } else {
      studioState.history.forEach((msg, idx) => {
        const row = document.createElement('div');
        row.className = 'script-turn-line';

        const head = document.createElement('div');
        head.className = `script-turn-head ${msg.role === 'user' ? 'user' : 'ai'}`;
        head.textContent = `#${idx + 1}${msg.time ? ` [${msg.time}]` : ''} ${msg.role === 'user' ? 'Bạn' : 'Đối tác AI'}`;

        const body = document.createElement('div');
        body.className = 'script-turn-body';
        body.textContent = msg.text;

        row.appendChild(head);
        row.appendChild(body);

        if (Array.isArray(msg.turnCorrections) && msg.turnCorrections.length > 0) {
          const fix = document.createElement('div');
          fix.className = 'script-turn-fix';
          fix.textContent =
            '✏️ Gợi ý sửa: ' +
            msg.turnCorrections
              .map((c) => `${c.wrong ? `"${c.wrong}" → ` : ''}"${c.correct}"`)
              .join(' • ');
          row.appendChild(fix);
        }

        scriptModalContent.appendChild(row);
      });
    }

    scriptModal.style.display = 'flex';
  }

  openScriptBtn.addEventListener('click', openScriptModal);

  scriptModal.addEventListener('click', (e) => {
    if (e.target === scriptModal) {
      scriptModal.style.display = 'none';
    }
  });

  btnCopyScript.addEventListener('click', async () => {
    const text = buildPlainTextScript();
    try {
      await navigator.clipboard.writeText(text);
      scriptModalMsg.textContent = '✅ Đã copy toàn bộ bản script!';
    } catch (_) {
      scriptModalMsg.textContent = 'Không tự copy được, hãy bôi đen nội dung ở trên để copy.';
    }
  });

  btnDownloadScript.addEventListener('click', () => {
    const text = buildPlainTextScript();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `speaking-script-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    scriptModalMsg.textContent = '✅ Đã tải xuống file script (.txt)!';
  });

  // Public bridge so app.js can jump into Speaking Studio with a vocab word
  window.SpeakingStudio = {
    openWithWord(wordObj) {
      if (wordObj && wordObj.word) {
        studioState.focusWord = wordObj.word;
        studioState.topic = `Thực hành giao tiếp dùng từ "${wordObj.word}"`;
      }
      switchAppTab('speak');
      renderAll();
    },
    switchTab: switchAppTab,
  };

  renderAll();
})();
