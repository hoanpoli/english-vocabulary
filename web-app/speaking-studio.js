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

  const modeHandsFreeBtn = document.getElementById('btn-speak-mode-handsfree');
  const modeLiveBtn = document.getElementById('btn-speak-mode-live');
  const modeTurnBtn = document.getElementById('btn-speak-mode-turn');

  const chatLogEl = document.getElementById('speak-chat-log');
  const speakStatusEl = document.getElementById('speak-status-badge');
  const speakErrorEl = document.getElementById('speak-error-banner');
  const openScriptBtn = document.getElementById('btn-speak-script');
  const openAddWordBtn = document.getElementById('btn-speak-add-word');
  const clearChatBtn = document.getElementById('btn-speak-clear');

  const scriptModal = document.getElementById('modal-speak-script');
  const scriptModalMeta = document.getElementById('script-modal-meta');
  const scriptModalContent = document.getElementById('script-modal-content');
  const btnCopyScript = document.getElementById('btn-copy-script');
  const btnDownloadScript = document.getElementById('btn-download-script');
  const scriptModalMsg = document.getElementById('script-modal-msg');

  const quickSaveModal = document.getElementById('modal-speak-quick-save');
  const quickSaveForm = document.getElementById('quick-save-form');
  const quickSaveChipsWrap = document.getElementById('quick-save-chips-wrap');
  const quickSaveChipsEl = document.getElementById('quick-save-chips');
  const quickSaveWordInput = document.getElementById('quick-save-word');
  const quickSaveMeaningInput = document.getElementById('quick-save-meaning');
  const quickSaveContextInput = document.getElementById('quick-save-context');
  const quickSavePriorityChk = document.getElementById('quick-save-priority');
  const btnQuickSaveStay = document.getElementById('btn-quick-save-stay');
  const btnQuickSaveListen = document.getElementById('btn-quick-save-listen');
  const quickSaveMsg = document.getElementById('quick-save-msg');

  const quickCheckUnderstandBtn = document.getElementById('btn-quick-understand');
  const quickFixErrorsBtn = document.getElementById('btn-quick-fix');
  const quickAnalyzeSessionBtn = document.getElementById('btn-quick-analyze');

  const feedbackCard = document.getElementById('speak-feedback-card');
  const clarityBadge = document.getElementById('speak-clarity-badge');
  const summaryViEl = document.getElementById('speak-summary-vi');
  const correctionsListEl = document.getElementById('speak-corrections-list');
  const drillsListEl = document.getElementById('speak-drills-list');

  const handsFreeControlsWrap = document.getElementById('speak-handsfree-controls');
  const btnHandsFreeToggle = document.getElementById('btn-handsfree-toggle');
  const btnPocketBlackout = document.getElementById('btn-pocket-blackout');
  const handsFreeMeterWrap = document.getElementById('speak-handsfree-meter');
  const handsFreeBar = document.getElementById('speak-handsfree-bar');

  const pocketOverlay = document.getElementById('pocket-blackout-overlay');
  const pocketStatusEl = document.getElementById('pocket-blackout-status');
  const btnPocketUnlock = document.getElementById('btn-pocket-unlock');
  const pocketUnlockProgress = document.getElementById('pocket-unlock-progress');

  const liveControlsWrap = document.getElementById('speak-live-controls');
  const turnControlsWrap = document.getElementById('speak-turn-controls');
  const btnLiveToggle = document.getElementById('btn-live-toggle');
  const btnTurnRecord = document.getElementById('btn-turn-record');
  const speakTextInput = document.getElementById('speak-text-input');
  const speakTextSendBtn = document.getElementById('btn-speak-text-send');

  const speakAudioPlayer = document.getElementById('speak-audio-player');

  const saved = loadSavedState();
  const initialMode = ['handsfree', 'live', 'turn'].includes(saved.speakMode) ? saved.speakMode : 'handsfree';
  const studioState = {
    activeTab: 'listen', // 'listen' | 'speak'
    speakMode: initialMode, // 'handsfree' | 'live' | 'turn'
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
    liveDesired: false,
    liveReconnectAttempts: 0,
    liveReconnectTimer: null,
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
    // Runtime Hands-Free Driving Loop (continuous VAD + 16kHz PCM WAV)
    handsFreeActive: false,
    handsFreePaused: false,
    handsFreeVadState: 'idle', // 'idle' | 'calibrating' | 'listening' | 'speaking' | 'processing' | 'paused_ai'
    handsFreeStream: null,
    handsFreeCtx: null,
    handsFreeProcessor: null,
    handsFreeWakeLock: null,
    handsFreeResumeTimer: null,
    handsFreeNoiseFloor: 0.012,
    handsFreeCalibSamples: [],
    handsFreePreBuffer: [],
    handsFreeCandidateChunks: [],
    handsFreeSpeechChunks: [],
    handsFreeSpeechMs: 0,
    handsFreeSilenceMs: 0,
    handsFreeVoiceActive: false,
    handsFreeLastMeterAt: 0,
    cueAudioCtx: null,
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
    if (pocketStatusEl) {
      pocketStatusEl.textContent = text;
    }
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
      stopHandsFreeSession();
      stopLiveSession();
      stopTurnRecording(true);
      stopSpeakingAudio();
    }
  }

  function setSpeakMode(mode) {
    if (studioState.speakMode === mode) return;
    stopHandsFreeSession();
    stopLiveSession();
    stopTurnRecording(true);
    studioState.speakMode = mode;
    saveState();
    renderModeControls();
  }

  function renderModeControls() {
    const mode = studioState.speakMode;
    const isHandsFree = mode === 'handsfree';
    const isLive = mode === 'live';
    const isTurn = mode === 'turn';

    if (modeHandsFreeBtn) modeHandsFreeBtn.classList.toggle('active', isHandsFree);
    modeLiveBtn.classList.toggle('active', isLive);
    modeTurnBtn.classList.toggle('active', isTurn);

    if (handsFreeControlsWrap) handsFreeControlsWrap.style.display = isHandsFree ? 'flex' : 'none';
    liveControlsWrap.style.display = isLive ? 'flex' : 'none';
    turnControlsWrap.style.display = isTurn ? 'flex' : 'none';

    if (isHandsFree && btnHandsFreeToggle) {
      if (studioState.handsFreeActive) {
        if (studioState.handsFreePaused) {
          btnHandsFreeToggle.textContent = '▶ Tiếp tục Rảnh tay (đang tạm dừng)';
        } else if (studioState.handsFreeVadState === 'processing') {
          btnHandsFreeToggle.textContent = '⏳ AI đang xử lý... (Chạm để dừng)';
        } else if (studioState.handsFreeVadState === 'paused_ai') {
          btnHandsFreeToggle.textContent = '🔊 AI đang nói... (Chạm để dừng)';
        } else if (studioState.handsFreeVadState === 'speaking') {
          btnHandsFreeToggle.textContent = '🎙️ Đang thu giọng nói... (Chạm để dừng)';
        } else {
          btnHandsFreeToggle.textContent = '⏹ Dừng Rảnh tay (Đang tự động nghe)';
        }
        btnHandsFreeToggle.classList.add('recording');
        if (handsFreeMeterWrap) handsFreeMeterWrap.style.display = 'block';
      } else {
        btnHandsFreeToggle.textContent = '🏍️ Bắt đầu Rảnh tay liên tục (1 chạm)';
        btnHandsFreeToggle.classList.remove('recording');
        if (handsFreeMeterWrap) handsFreeMeterWrap.style.display = 'none';
        if (handsFreeBar) handsFreeBar.style.width = '0%';
      }
      btnHandsFreeToggle.disabled = false;
    } else if (isLive) {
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
        const saveTurnBtn = document.createElement('button');
        saveTurnBtn.type = 'button';
        saveTurnBtn.className = 'chat-replay-btn';
        saveTurnBtn.title = 'Chọn từ trong câu này để lưu vào Luyện nghe';
        saveTurnBtn.textContent = '＋ Lưu từ';
        saveTurnBtn.addEventListener('click', () => {
          const turnSuggestions = Array.isArray(msg.turnCorrections)
            ? msg.turnCorrections.map((c) => c.correct).filter(Boolean)
            : [];
          openQuickSaveModal({
            sourceText: msg.text,
            suggestions: turnSuggestions,
          });
        });
        headerActions.appendChild(saveTurnBtn);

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

        const cActions = document.createElement('div');
        cActions.className = 'correction-actions';

        const cHearBtn = document.createElement('button');
        cHearBtn.type = 'button';
        cHearBtn.className = 'mini-pill';
        cHearBtn.textContent = '🔊 Nghe mẫu';
        cHearBtn.addEventListener('click', () => speakTextViaServerOrFallback(c.correct));

        const alreadySaved =
          Boolean(c.savedToVocab) ||
          Boolean(window.ddVocabApi && typeof window.ddVocabApi.hasWord === 'function' && window.ddVocabApi.hasWord(c.correct));
        const cSaveBtn = document.createElement('button');
        cSaveBtn.type = 'button';
        cSaveBtn.className = 'mini-pill';
        cSaveBtn.textContent = alreadySaved ? '✓ Đã lưu từ' : '＋ Lưu vào Luyện nghe';
        cSaveBtn.disabled = alreadySaved;
        cSaveBtn.addEventListener('click', async () => {
          if (!window.ddVocabApi || typeof window.ddVocabApi.saveWordFromSpeaking !== 'function') return;
          cSaveBtn.disabled = true;
          cSaveBtn.textContent = '⏳ Đang lưu...';
          const saved = await window.ddVocabApi.saveWordFromSpeaking({
            word: c.correct,
            phonetic: c.phonetic || '',
            meaningVi: '',
            tipVi: c.explanationVi || '',
            contextSentence: c.correct,
            priority: true,
          });
          if (saved) {
            c.savedToVocab = true;
            saveState();
            cSaveBtn.textContent = '✓ Đã lưu từ';
            setStatus(`✅ Đã thêm "${c.correct}" vào Luyện nghe`, 'speaking');
          } else {
            cSaveBtn.disabled = false;
            cSaveBtn.textContent = '＋ Lưu vào Luyện nghe';
          }
        });

        cActions.appendChild(cHearBtn);
        cActions.appendChild(cSaveBtn);

        item.appendChild(top);
        item.appendChild(exp);
        item.appendChild(cActions);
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

  const SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function unlockSpeakingAudio() {
    if (studioState._audioUnlocked) return;
    studioState._audioUnlocked = true;
    try {
      const prevSrc = speakAudioPlayer.src;
      if (!prevSrc) {
        speakAudioPlayer.src = SILENT_WAV_DATA_URI;
        const p = speakAudioPlayer.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            speakAudioPlayer.pause();
            speakAudioPlayer.removeAttribute('src');
          }).catch(() => {
            studioState._audioUnlocked = false;
          });
        }
      }
    } catch (_) {
      studioState._audioUnlocked = false;
    }
  }

  function createAudioContextSafe(desiredRate) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      return desiredRate ? new Ctx({ sampleRate: desiredRate }) : new Ctx();
    } catch (_) {
      return new Ctx();
    }
  }

  async function acquireSpeakWakeLock() {
    if (!('wakeLock' in navigator) || studioState.handsFreeWakeLock) return;
    try {
      studioState.handsFreeWakeLock = await navigator.wakeLock.request('screen');
      studioState.handsFreeWakeLock.addEventListener('release', () => {
        studioState.handsFreeWakeLock = null;
      });
    } catch (_) {}
  }

  function releaseSpeakWakeLock() {
    if (studioState.handsFreeWakeLock) {
      try {
        studioState.handsFreeWakeLock.release();
      } catch (_) {}
      studioState.handsFreeWakeLock = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (studioState.handsFreeActive || studioState.liveConnected)) {
      acquireSpeakWakeLock();
    }
  });

  function playCueTone(kind) {
    try {
      if (!studioState.cueAudioCtx || studioState.cueAudioCtx.state === 'closed') {
        studioState.cueAudioCtx = createAudioContextSafe();
      }
      const ctx = studioState.cueAudioCtx;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const playBeep = (freq, startOffset, durationSec, peakGain = 0.08) => {
        const now = ctx.currentTime + startOffset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + durationSec + 0.02);
      };

      if (kind === 'ready') {
        playBeep(587.33, 0, 0.09, 0.075);
        playBeep(880, 0.085, 0.11, 0.08);
      } else if (kind === 'sent') {
        playBeep(698.46, 0, 0.085, 0.065);
      } else if (kind === 'saved') {
        playBeep(783.99, 0, 0.08, 0.075);
        playBeep(1046.5, 0.08, 0.14, 0.08);
      } else if (kind === 'error') {
        playBeep(329.63, 0, 0.16, 0.07);
      }
    } catch (_) {}
  }

  function setupSpeakMediaSession() {
    if (!('mediaSession' in navigator)) return;
    try {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Luyện nói AI — Chế độ Rảnh tay',
          artist: studioState.topic || 'DailyDictation',
          album: 'Luyện nói song ngữ khi lái xe',
        });
      }
      navigator.mediaSession.setActionHandler('play', () => {
        if (studioState.handsFreeActive && studioState.handsFreePaused) {
          studioState.handsFreePaused = false;
          resumeHandsFreeListeningAfterAi(120);
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (studioState.handsFreeActive) {
          studioState.handsFreePaused = !studioState.handsFreePaused;
          if (studioState.handsFreePaused) {
            stopSpeakingAudio();
            studioState.handsFreeVadState = 'idle';
            setStatus('⏸️ Đã tạm dừng Rảnh tay (bấm tai nghe để nói tiếp)', 'idle');
            playCueTone('error');
          } else {
            resumeHandsFreeListeningAfterAi(150);
          }
          renderModeControls();
        } else if (studioState.liveConnected) {
          stopLiveSession();
        }
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        if (studioState.handsFreeActive) {
          stopSpeakingAudio();
          studioState.handsFreePaused = false;
          resumeHandsFreeListeningAfterAi(150);
        }
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        stopHandsFreeSession();
        stopLiveSession();
      });
    } catch (_) {}
  }

  function clearSpeakMediaSession() {
    if (!('mediaSession' in navigator)) return;
    ['play', 'pause', 'nexttrack', 'stop'].forEach((act) => {
      try {
        navigator.mediaSession.setActionHandler(act, null);
      } catch (_) {}
    });
  }

  function stopSpeakingAudio() {
    if (!speakAudioPlayer.paused) {
      speakAudioPlayer.pause();
    }
    speakAudioPlayer.onended = null;
    speakAudioPlayer.onerror = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    stopLiveAudioPlayback();
  }

  function playWavBase64(base64, onDone) {
    if (!base64) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    stopSpeakingAudio();
    let finished = false;
    let safetyTimer = null;
    const finishOnce = (blocked = false) => {
      if (finished) return;
      finished = true;
      if (safetyTimer) clearTimeout(safetyTimer);
      if (typeof onDone === 'function') onDone(blocked);
    };

    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      speakAudioPlayer.src = url;
      speakAudioPlayer.onended = () => {
        URL.revokeObjectURL(url);
        finishOnce(false);
      };
      speakAudioPlayer.onerror = () => {
        URL.revokeObjectURL(url);
        finishOnce(true);
      };
      safetyTimer = setTimeout(() => {
        finishOnce(false);
      }, 30000);
      speakAudioPlayer.play().catch(() => {
        URL.revokeObjectURL(url);
        showError('🔊 Trình duyệt di động tạm chặn tự phát âm thanh — hãy bấm "🔊 Nghe lại" ngay trên câu trả lời của AI.');
        finishOnce(true);
      });
    } catch (_) {
      finishOnce(true);
    }
  }

  function speakFallbackBrowser(text, onDone) {
    if (!('speechSynthesis' in window) || !text) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const hasViChars = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(text);
    utter.lang = hasViChars ? 'vi-VN' : 'en-US';
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      if (typeof onDone === 'function') onDone();
    };
    utter.onend = done;
    utter.onerror = done;
    setTimeout(done, 25000);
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
      studioState.outputAudioCtx = createAudioContextSafe(24000);
    }
    const ctx = studioState.outputAudioCtx;
    if (!ctx) return;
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

  async function startLiveSession(isReconnect = false) {
    if (studioState.liveConnected || studioState.liveConnecting) return;
    showError('');
    stopSpeakingAudio();
    unlockSpeakingAudio();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('Trình duyệt không hỗ trợ micro trực tiếp. Hãy chuyển sang chế độ "Rảnh tay" hoặc "Từng lượt".');
      return;
    }

    if (studioState.liveReconnectTimer) {
      clearTimeout(studioState.liveReconnectTimer);
      studioState.liveReconnectTimer = null;
    }
    if (!isReconnect) {
      studioState.liveReconnectAttempts = 0;
    }
    studioState.liveDesired = true;
    studioState.liveConnecting = true;
    renderModeControls();
    setStatus(isReconnect ? '🔄 Đang tự kết nối lại Live...' : 'Đang kiểm tra kết nối & xin quyền micro...', 'busy');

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

      const inCtx = createAudioContextSafe(16000);
      const outCtx = createAudioContextSafe(24000);
      if (!inCtx || !outCtx) {
        throw new Error('Trình duyệt không hỗ trợ Web Audio API.');
      }
      studioState.inputAudioCtx = inCtx;
      studioState.outputAudioCtx = outCtx;
      if (inCtx.state === 'suspended') await inCtx.resume();
      if (outCtx.state === 'suspended') await outCtx.resume();

      const wsUrl = new URL('live', window.location.href);
      wsUrl.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(wsUrl.toString());
      studioState.ws = ws;

      let opened = false;
      let everReady = false;
      const fallbackToHandsFreeMode = (reasonMsg) => {
        stopLiveSession();
        setSpeakMode('handsfree');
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
          everReady = true;
          studioState.liveReconnectAttempts = 0;
          studioState.liveConnecting = false;
          studioState.liveConnected = true;
          acquireSpeakWakeLock();
          setupSpeakMediaSession();
          playCueTone('ready');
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
            stopLiveSession(studioState.liveDesired && everReady);
          }
        }
      };

      ws.onerror = () => {
        if (!opened || (studioState.liveConnecting && !everReady)) {
          fallbackToHandsFreeMode(
            'Không thể mở WebSocket Live trên kết nối hiện tại — đã tự chuyển sang chế độ "🏍️ Rảnh tay" ổn định trên 4G để bạn nói chuyện ngay.'
          );
        }
      };

      ws.onclose = (ev) => {
        if (studioState.liveConnecting && !opened && !isReconnect) {
          fallbackToHandsFreeMode(
            `Không thể mở WebSocket Live (mã ${ev?.code || 1006}) — đã tự chuyển sang chế độ "🏍️ Rảnh tay" để bạn nói chuyện ngay.`
          );
          return;
        }
        if (studioState.liveDesired && everReady && studioState.liveReconnectAttempts < 3) {
          studioState.liveReconnectAttempts += 1;
          stopLiveSession(true);
          setStatus(`🔄 Mạng chập chờn — tự kết nối lại Live (${studioState.liveReconnectAttempts}/3)...`, 'busy');
          studioState.liveReconnectTimer = setTimeout(() => {
            if (studioState.liveDesired && studioState.activeTab === 'speak' && studioState.speakMode === 'live') {
              startLiveSession(true);
            }
          }, 1500);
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

  function stopLiveSession(keepDesired = false) {
    if (!keepDesired) {
      studioState.liveDesired = false;
      studioState.liveReconnectAttempts = 0;
      if (studioState.liveReconnectTimer) {
        clearTimeout(studioState.liveReconnectTimer);
        studioState.liveReconnectTimer = null;
      }
    }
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
        studioState.ws.onclose = null;
        studioState.ws.onerror = null;
        studioState.ws.close();
      } catch (_) {}
      studioState.ws = null;
    }

    if (!keepDesired && !studioState.handsFreeActive) {
      releaseSpeakWakeLock();
      clearSpeakMediaSession();
      setStatus('Sẵn sàng trò chuyện', 'idle');
    }
    renderModeControls();
    saveState();
  }

  // ==================== MOTORBIKE CONTINUOUS HANDS-FREE MODE (VAD + 16kHz WAV) ====================

  function downsampleTo16kInt16(float32Array, sourceRate) {
    let samples = float32Array;
    if (sourceRate && sourceRate !== 16000) {
      const ratio = sourceRate / 16000;
      const newLen = Math.max(1, Math.round(float32Array.length / ratio));
      const down = new Float32Array(newLen);
      for (let i = 0; i < newLen; i++) {
        const start = Math.floor(i * ratio);
        const end = Math.min(float32Array.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
        let sum = 0;
        for (let j = start; j < end; j++) sum += float32Array[j];
        down[i] = sum / (end - start);
      }
      samples = down;
    }

    const int16 = new Int16Array(samples.length);
    let sqSum = 0;
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      sqSum += clamped * clamped;
      int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    const rms = Math.sqrt(sqSum / Math.max(1, samples.length));
    return { int16, rms, durationMs: (int16.length / 16000) * 1000 };
  }

  function encodeInt16ChunksToWavBase64(chunks, sampleRate = 16000) {
    let totalSamples = 0;
    for (const c of chunks) totalSamples += c.length;
    const dataByteLen = totalSamples * 2;
    const buffer = new ArrayBuffer(44 + dataByteLen);
    const view = new DataView(buffer);

    const writeAscii = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + dataByteLen, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, 'data');
    view.setUint32(40, dataByteLen, true);

    const pcmOut = new Int16Array(buffer, 44, totalSamples);
    let offset = 0;
    for (const c of chunks) {
      pcmOut.set(c, offset);
      offset += c.length;
    }

    const bytes = new Uint8Array(buffer);
    let binary = '';
    const block = 0x8000;
    for (let i = 0; i < bytes.length; i += block) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + block));
    }
    return btoa(binary);
  }

  function resetHandsFreeUtteranceBuffers() {
    studioState.handsFreePreBuffer = [];
    studioState.handsFreeCandidateChunks = [];
    studioState.handsFreeSpeechChunks = [];
    studioState.handsFreeSpeechMs = 0;
    studioState.handsFreeSilenceMs = 0;
    studioState.handsFreeVoiceActive = false;
  }

  function resumeHandsFreeListeningAfterAi(delayMs = 350) {
    if (!studioState.handsFreeActive || studioState.handsFreePaused) return;
    if (studioState.handsFreeResumeTimer) {
      clearTimeout(studioState.handsFreeResumeTimer);
    }
    studioState.handsFreeResumeTimer = setTimeout(() => {
      studioState.handsFreeResumeTimer = null;
      if (!studioState.handsFreeActive || studioState.handsFreePaused) return;
      resetHandsFreeUtteranceBuffers();
      studioState.handsFreeVadState = 'listening';
      setStatus('🏍️ Đang chờ bạn nói... (Tự động ngắt khi dừng nói)', 'live');
      playCueTone('ready');
      renderModeControls();
    }, delayMs);
  }

  async function finalizeHandsFreeUtterance() {
    const chunks = studioState.handsFreeSpeechChunks;
    const totalMs = studioState.handsFreeSpeechMs;
    resetHandsFreeUtteranceBuffers();

    if (!studioState.handsFreeActive || chunks.length === 0 || totalMs < 550) {
      if (studioState.handsFreeActive && !studioState.handsFreePaused) {
        studioState.handsFreeVadState = 'listening';
        setStatus('🏍️ Đang chờ bạn nói...', 'live');
        renderModeControls();
      }
      return;
    }

    studioState.handsFreeVadState = 'processing';
    renderModeControls();
    playCueTone('sent');
    const wavBase64 = encodeInt16ChunksToWavBase64(chunks, 16000);
    await submitTurnPayload({
      audioBase64: wavBase64,
      audioMimeType: 'audio/wav',
      isHandsFree: true,
    });
  }

  async function startHandsFreeSession() {
    if (studioState.handsFreeActive) return;
    showError('');
    stopSpeakingAudio();
    stopLiveSession();
    stopTurnRecording(true);
    unlockSpeakingAudio();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('Trình duyệt không hỗ trợ micro trực tiếp. Bạn có thể nhập câu bên dưới để trò chuyện.');
      return;
    }

    setStatus('⏳ Đang mở micro & đo tiếng ồn môi trường...', 'busy');

    try {
      const { res: healthRes, json: health } = await fetchJsonSafe('api/speak/health');
      if (!healthRes.ok || !health.ok) {
        throw new Error(health?.error || 'Máy chủ AI chưa sẵn sàng.');
      }
      if (!health.hasGeminiKey) {
        throw new Error('Chưa có GEMINI_API_KEY trên máy chủ.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const ctx = createAudioContextSafe(16000);
      if (!ctx) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('Trình duyệt không hỗ trợ Web Audio API.');
      }
      if (ctx.state === 'suspended') await ctx.resume();

      studioState.handsFreeStream = stream;
      studioState.handsFreeCtx = ctx;
      studioState.handsFreeActive = true;
      studioState.handsFreePaused = false;
      studioState.handsFreeVadState = 'calibrating';
      studioState.handsFreeCalibSamples = [];
      studioState.handsFreeNoiseFloor = 0.012;
      resetHandsFreeUtteranceBuffers();

      await acquireSpeakWakeLock();
      setupSpeakMediaSession();

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);
      studioState.handsFreeProcessor = { processor, source, silentGain };

      const calibStartAt = Date.now();

      processor.onaudioprocess = (e) => {
        if (!studioState.handsFreeActive) return;
        const { int16, rms, durationMs } = downsampleTo16kInt16(
          e.inputBuffer.getChannelData(0),
          ctx.sampleRate
        );

        const nowMs = Date.now();
        if (handsFreeBar && nowMs - studioState.handsFreeLastMeterAt > 65) {
          studioState.handsFreeLastMeterAt = nowMs;
          const pct =
            studioState.handsFreeVadState === 'paused_ai' || studioState.handsFreeVadState === 'processing'
              ? 8
              : Math.min(100, Math.round(rms * 580));
          handsFreeBar.style.width = `${pct}%`;
        }

        if (
          studioState.handsFreePaused ||
          studioState.handsFreeVadState === 'processing' ||
          studioState.handsFreeVadState === 'paused_ai'
        ) {
          return;
        }

        if (studioState.handsFreeVadState === 'calibrating') {
          studioState.handsFreeCalibSamples.push(rms);
          if (nowMs - calibStartAt >= 500) {
            const sorted = studioState.handsFreeCalibSamples.slice().sort((a, b) => a - b);
            const median = sorted[Math.floor(sorted.length / 2)] || 0.012;
            studioState.handsFreeNoiseFloor = Math.max(0.008, Math.min(0.08, median * 1.25));
            studioState.handsFreeVadState = 'listening';
            setStatus('🏍️ Đang chờ bạn nói... (Tự động nhận giọng nói)', 'live');
            playCueTone('ready');
            renderModeControls();
          }
          return;
        }

        const startThresh = Math.max(0.018, Math.min(0.14, studioState.handsFreeNoiseFloor * 2.35));
        const keepThresh = Math.max(0.013, Math.min(0.1, studioState.handsFreeNoiseFloor * 1.75));

        if (!studioState.handsFreeVoiceActive) {
          // Rolling ~500ms pre-buffer (max 8000 samples @ 16kHz) so first word is never clipped
          studioState.handsFreePreBuffer.push(int16);
          let preSamples = 0;
          for (const c of studioState.handsFreePreBuffer) preSamples += c.length;
          while (preSamples > 8000 && studioState.handsFreePreBuffer.length > 1) {
            preSamples -= studioState.handsFreePreBuffer.shift().length;
          }

          if (rms >= startThresh) {
            studioState.handsFreeCandidateChunks.push(int16);
            studioState.handsFreeSpeechMs += durationMs;
            if (studioState.handsFreeSpeechMs >= 180) {
              studioState.handsFreeVoiceActive = true;
              studioState.handsFreeVadState = 'speaking';
              studioState.handsFreeSpeechChunks = [
                ...studioState.handsFreePreBuffer,
                ...studioState.handsFreeCandidateChunks,
              ];
              studioState.handsFreePreBuffer = [];
              studioState.handsFreeCandidateChunks = [];
              studioState.handsFreeSilenceMs = 0;
              setStatus('🎙️ Đang nghe bạn nói... (Dừng nói 1.3s AI sẽ trả lời)', 'live');
              renderModeControls();
            }
          } else {
            // Smoothly track quiet road/engine background noise floor
            studioState.handsFreeNoiseFloor = studioState.handsFreeNoiseFloor * 0.985 + rms * 0.015;
            if (studioState.handsFreeCandidateChunks.length > 0) {
              studioState.handsFreeSilenceMs += durationMs;
              if (studioState.handsFreeSilenceMs > 140) {
                studioState.handsFreeCandidateChunks = [];
                studioState.handsFreeSpeechMs = 0;
                studioState.handsFreeSilenceMs = 0;
              }
            }
          }
        } else {
          studioState.handsFreeSpeechChunks.push(int16);
          studioState.handsFreeSpeechMs += durationMs;
          if (rms >= keepThresh) {
            studioState.handsFreeSilenceMs = 0;
          } else {
            studioState.handsFreeSilenceMs += durationMs;
          }

          if (studioState.handsFreeSilenceMs >= 1350 || studioState.handsFreeSpeechMs >= 22000) {
            finalizeHandsFreeUtterance();
          }
        }
      };

      setStatus('🎧 Đang hiệu chỉnh tiếng ồn nền...', 'busy');
      renderModeControls();
    } catch (err) {
      showError(
        err && err.name === 'NotAllowedError'
          ? 'Bạn chưa cấp quyền Micro. Hãy bật quyền Micro để dùng chế độ Rảnh tay.'
          : err?.message || `Không mở được Rảnh tay: ${err}`
      );
      stopHandsFreeSession();
    }
  }

  function stopHandsFreeSession() {
    studioState.handsFreeActive = false;
    studioState.handsFreePaused = false;
    studioState.handsFreeVadState = 'idle';
    if (studioState.handsFreeResumeTimer) {
      clearTimeout(studioState.handsFreeResumeTimer);
      studioState.handsFreeResumeTimer = null;
    }
    resetHandsFreeUtteranceBuffers();

    if (studioState.handsFreeProcessor) {
      try {
        studioState.handsFreeProcessor.processor.disconnect();
        studioState.handsFreeProcessor.source.disconnect();
        studioState.handsFreeProcessor.silentGain.disconnect();
      } catch (_) {}
      studioState.handsFreeProcessor = null;
    }

    if (studioState.handsFreeStream) {
      studioState.handsFreeStream.getTracks().forEach((t) => t.stop());
      studioState.handsFreeStream = null;
    }

    if (studioState.handsFreeCtx) {
      studioState.handsFreeCtx.close().catch(() => {});
      studioState.handsFreeCtx = null;
    }

    if (!studioState.liveConnected) {
      releaseSpeakWakeLock();
      clearSpeakMediaSession();
      setStatus('Sẵn sàng trò chuyện', 'idle');
    }
    exitPocketBlackout();
    renderModeControls();
  }

  function enterPocketBlackout() {
    if (!pocketOverlay) return;
    pocketOverlay.style.display = 'flex';
    pocketOverlay.setAttribute('aria-hidden', 'false');
    if (pocketStatusEl) {
      pocketStatusEl.textContent = speakStatusEl.textContent || '🏍️ Đang chờ bạn nói...';
    }
    acquireSpeakWakeLock();
  }

  function exitPocketBlackout() {
    if (!pocketOverlay) return;
    pocketOverlay.style.display = 'none';
    pocketOverlay.setAttribute('aria-hidden', 'true');
    if (pocketUnlockProgress) pocketUnlockProgress.style.width = '0%';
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

        const mimeType = (recorder.mimeType || chunks[0]?.type || preferredMime || 'audio/mp4').split(';')[0];
        const blob = new Blob(chunks, { type: mimeType });
        const base64 = await blobToBase64(blob);
        await submitTurnPayload({ audioBase64: base64, audioMimeType: mimeType });
      };

      recorder.start(250);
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

  async function submitTurnPayload({ audioBase64 = '', audioMimeType = '', text = '', isHandsFree = false }) {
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

      // Auto-save any vocabulary requested by voice ("lưu từ X vào luyện nghe")
      const wordsToSave = Array.isArray(json.reply?.wordsToSave) ? json.reply.wordsToSave : [];
      if (
        wordsToSave.length > 0 &&
        window.ddVocabApi &&
        typeof window.ddVocabApi.saveWordFromSpeaking === 'function'
      ) {
        for (const item of wordsToSave.slice(0, 3)) {
          if (!item || !item.word) continue;
          try {
            await window.ddVocabApi.saveWordFromSpeaking({
              word: item.word,
              phonetic: item.phonetic || '',
              meaningVi: item.meaningVi || '',
              contextSentence: item.contextSentence || '',
              priority: true,
            });
            playCueTone('saved');
          } catch (_) {}
        }
      }

      mergeStructuredFeedback(json.reply);
      saveState();
      renderChatLog();

      if (json.ttsWarning) {
        showError(`Lưu ý âm thanh: ${json.ttsWarning}`);
      }

      const afterAiSpeaks = () => {
        if (isHandsFree && studioState.handsFreeActive) {
          resumeHandsFreeListeningAfterAi(380);
        } else {
          setStatus('Sẵn sàng lượt tiếp theo', 'idle');
        }
      };

      if (json.ttsAudioBase64) {
        if (isHandsFree && studioState.handsFreeActive) {
          studioState.handsFreeVadState = 'paused_ai';
        }
        setStatus('🔊 AI đang phản hồi...', 'speaking');
        playWavBase64(json.ttsAudioBase64, afterAiSpeaks);
      } else if (aiText) {
        if (isHandsFree && studioState.handsFreeActive) {
          studioState.handsFreeVadState = 'paused_ai';
        }
        setStatus('🔊 AI đang phản hồi...', 'speaking');
        speakFallbackBrowser(aiText, afterAiSpeaks);
      } else {
        afterAiSpeaks();
      }
    } catch (err) {
      showError(err.message || 'Không thể kết nối AI.');
      if (isHandsFree && studioState.handsFreeActive) {
        playCueTone('error');
        setStatus('⚠️ Mạng gián đoạn — tự nghe lại sau 2 giây...', 'busy');
        resumeHandsFreeListeningAfterAi(1800);
      } else {
        setStatus('Có lỗi xảy ra', 'idle');
      }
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

  if (modeHandsFreeBtn) {
    modeHandsFreeBtn.addEventListener('click', () => setSpeakMode('handsfree'));
  }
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
    stopHandsFreeSession();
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

  if (btnHandsFreeToggle) {
    btnHandsFreeToggle.addEventListener('click', () => {
      if (studioState.handsFreeActive) {
        if (studioState.handsFreePaused) {
          studioState.handsFreePaused = false;
          resumeHandsFreeListeningAfterAi(120);
        } else {
          stopHandsFreeSession();
        }
      } else {
        startHandsFreeSession();
      }
    });
  }

  if (btnPocketBlackout) {
    btnPocketBlackout.addEventListener('click', async () => {
      unlockSpeakingAudio();
      if (!studioState.handsFreeActive) {
        await startHandsFreeSession();
      }
      if (studioState.handsFreeActive) {
        enterPocketBlackout();
      }
    });
  }

  if (btnPocketUnlock) {
    let holdTimer = null;
    let holdStart = 0;
    const HOLD_MS = 1200;

    const cancelHold = () => {
      if (holdTimer) {
        clearInterval(holdTimer);
        holdTimer = null;
      }
      if (pocketUnlockProgress) pocketUnlockProgress.style.width = '0%';
    };

    const startHold = (e) => {
      e.preventDefault();
      cancelHold();
      holdStart = Date.now();
      holdTimer = setInterval(() => {
        const elapsed = Date.now() - holdStart;
        const pct = Math.min(100, Math.round((elapsed / HOLD_MS) * 100));
        if (pocketUnlockProgress) pocketUnlockProgress.style.width = `${pct}%`;
        if (elapsed >= HOLD_MS) {
          cancelHold();
          exitPocketBlackout();
        }
      }, 45);
    };

    btnPocketUnlock.addEventListener('pointerdown', startHold);
    btnPocketUnlock.addEventListener('pointerup', cancelHold);
    btnPocketUnlock.addEventListener('pointercancel', cancelHold);
    btnPocketUnlock.addEventListener('pointerleave', cancelHold);
  }

  btnLiveToggle.addEventListener('click', () => {
    if (studioState.liveConnected || studioState.liveConnecting) {
      stopLiveSession();
    } else {
      startLiveSession();
    }
  });

  btnTurnRecord.addEventListener('click', () => {
    unlockSpeakingAudio();
    if (studioState.isRecordingTurn) {
      stopTurnRecording(false);
    } else {
      startTurnRecording();
    }
  });

  speakTextSendBtn.addEventListener('click', () => {
    unlockSpeakingAudio();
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
    unlockSpeakingAudio();
    sendQuickOrTextMessage(
      'Liệu người nghe bản xứ có hiểu những gì tôi vừa nói không? Hãy tóm tắt lại ý tôi vừa nói bằng tiếng Việt nhé.'
    );
  });

  quickFixErrorsBtn.addEventListener('click', () => {
    unlockSpeakingAudio();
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

  const STOP_WORDS_EN = new Set([
    'i', 'a', 'an', 'the', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being',
    'to', 'of', 'in', 'on', 'at', 'for', 'from', 'by', 'with', 'as', 'it', 'its',
    'he', 'she', 'they', 'we', 'you', 'me', 'my', 'your', 'our', 'their', 'his', 'her',
    'this', 'that', 'these', 'those', 'and', 'or', 'but', 'so', 'if', 'not', 'no', 'yes',
    'do', 'does', 'did', 'have', 'has', 'had', 'can', 'will', 'would', 'could', 'should',
    'what', 'when', 'where', 'why', 'how', 'who', 'ok', 'hi', 'hello', 'ai',
  ]);

  function extractEnglishCandidates(text) {
    const clean = String(text || '');
    const tokens = clean.match(/[A-Za-z][A-Za-z'’-]{1,30}/g) || [];
    const seen = new Set();
    const out = [];
    for (const raw of tokens) {
      const normalized = raw.replace(/’/g, "'").replace(/^'+|'+$/g, '');
      const lower = normalized.toLowerCase();
      if (normalized.length < 2 || STOP_WORDS_EN.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      out.push(normalized);
      if (out.length >= 18) break;
    }
    return out;
  }

  function renderQuickSaveChips(candidates) {
    quickSaveChipsEl.innerHTML = '';
    if (!candidates.length) {
      quickSaveChipsWrap.style.display = 'none';
      return;
    }
    quickSaveChipsWrap.style.display = 'block';
    candidates.forEach((phrase) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      const exists = Boolean(
        window.ddVocabApi && typeof window.ddVocabApi.hasWord === 'function' && window.ddVocabApi.hasWord(phrase)
      );
      chip.className = `quick-save-chip${exists ? ' saved' : ''}`;
      chip.textContent = exists ? `✓ ${phrase}` : phrase;
      chip.addEventListener('click', () => {
        quickSaveWordInput.value = phrase;
        quickSaveChipsEl.querySelectorAll('.quick-save-chip').forEach((el) => el.classList.remove('active'));
        chip.classList.add('active');
        quickSaveMsg.textContent = '';
      });
      quickSaveChipsEl.appendChild(chip);
    });
  }

  function openQuickSaveModal({ prefillWord = '', prefillMeaning = '', sourceText = '', suggestions = [] } = {}) {
    let selectedText = '';
    try {
      selectedText = (window.getSelection && window.getSelection().toString().trim()) || '';
    } catch (_) {}

    const fallbackSource =
      sourceText ||
      studioState.history
        .slice(-4)
        .map((m) => m.text || '')
        .join(' ');

    const combined = [];
    const seen = new Set();
    const pushCandidate = (s) => {
      const val = String(s || '').trim();
      const key = val.toLowerCase();
      if (!val || val.length > 60 || seen.has(key)) return;
      seen.add(key);
      combined.push(val);
    };

    if (selectedText && /[A-Za-z]/.test(selectedText)) pushCandidate(selectedText);
    (suggestions || []).forEach(pushCandidate);
    (studioState.corrections || []).slice(0, 4).forEach((c) => pushCandidate(c.correct));
    extractEnglishCandidates(fallbackSource).forEach(pushCandidate);

    const initialWord =
      prefillWord ||
      (selectedText && /[A-Za-z]/.test(selectedText) && selectedText.length <= 45 ? selectedText : '') ||
      combined[0] ||
      '';

    quickSaveWordInput.value = initialWord;
    quickSaveMeaningInput.value = prefillMeaning || '';
    quickSaveContextInput.value = sourceText ? sourceText.slice(0, 260) : '';
    quickSavePriorityChk.checked = true;
    quickSaveMsg.textContent = '';

    renderQuickSaveChips(combined.slice(0, 18));
    quickSaveModal.style.display = 'flex';
  }

  async function handleQuickSaveSubmit(jumpToListen) {
    const word = quickSaveWordInput.value.trim();
    if (!word) {
      quickSaveMsg.textContent = 'Vui lòng nhập hoặc chạm chọn một từ/cụm từ tiếng Anh.';
      quickSaveWordInput.focus();
      return;
    }
    if (!window.ddVocabApi || typeof window.ddVocabApi.saveWordFromSpeaking !== 'function') {
      quickSaveMsg.textContent = 'Chức năng lưu từ chưa sẵn sàng.';
      return;
    }

    btnQuickSaveStay.disabled = true;
    btnQuickSaveListen.disabled = true;
    quickSaveMsg.textContent = '⏳ Đang tra phiên âm, dịch nghĩa & lưu...';

    const saved = await window.ddVocabApi.saveWordFromSpeaking({
      word,
      meaningVi: quickSaveMeaningInput.value.trim(),
      contextSentence: quickSaveContextInput.value.trim(),
      priority: quickSavePriorityChk.checked,
    });

    btnQuickSaveStay.disabled = false;
    btnQuickSaveListen.disabled = false;

    if (!saved) {
      quickSaveMsg.textContent = 'Không lưu được từ này. Vui lòng thử lại.';
      return;
    }

    setStatus(`✅ Đã lưu "${word}" vào Luyện nghe`, 'speaking');

    if (jumpToListen && typeof window.ddVocabApi.jumpToWord === 'function') {
      quickSaveModal.style.display = 'none';
      window.ddVocabApi.jumpToWord(saved.id || word);
      return;
    }

    quickSaveMsg.textContent = saved.alreadyExisted
      ? `✅ Đã cập nhật ngữ cảnh cho "${word}" trong Luyện nghe!`
      : `✅ Đã thêm "${word}" vào mục Luyện nghe!`;

    quickSaveChipsEl.querySelectorAll('.quick-save-chip').forEach((chip) => {
      const raw = chip.textContent.replace(/^✓\s*/, '').trim().toLowerCase();
      if (raw === word.toLowerCase()) {
        chip.classList.add('saved');
        chip.textContent = `✓ ${word}`;
      }
    });

    setTimeout(() => {
      if (quickSaveModal.style.display === 'flex') {
        quickSaveModal.style.display = 'none';
      }
    }, 900);
  }

  if (openAddWordBtn) {
    openAddWordBtn.addEventListener('click', () => {
      const lastMsg = studioState.history[studioState.history.length - 1];
      openQuickSaveModal({ sourceText: lastMsg ? lastMsg.text : '' });
    });
  }

  quickSaveModal.addEventListener('click', (e) => {
    if (e.target === quickSaveModal) {
      quickSaveModal.style.display = 'none';
    }
  });

  quickSaveForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleQuickSaveSubmit(false);
  });

  btnQuickSaveListen.addEventListener('click', () => {
    handleQuickSaveSubmit(true);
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
