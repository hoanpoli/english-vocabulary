/**
 * AudioEngine — Phát âm thanh liên tục hỗ trợ tắt màn hình điện thoại khi lái xe.
 *
 * Chiến lược 2 lớp:
 * 1. Khi đã kết nối Google Apps Script: tải batch MP3 (Anh + Việt) qua `ttsBatch`,
 *    giải mã & ghép thành 1 file WAV liên tục duy nhất cho toàn bộ bài học của 1 từ
 *    (Từ mới -> Nghĩa tiếng Việt -> Các câu ví dụ EN/VI), lưu cache IndexedDB và phát
 *    qua thẻ <audio> chính + Media Session API. Vì cả từ là 1 track liên tục và từ kế tiếp
 *    được pre-build trước, điện thoại vẫn phát và tự chuyển từ ngay cả khi tắt màn hình.
 * 2. Dự phòng (khi chưa gắn Apps Script hoặc ngoại tuyến chưa cache): phát tuần tự trên
 *    chính thẻ <audio> đó bằng URL TTS trực tiếp (no-referrer) hoặc Web Speech API.
 */
class AudioEngine {
  constructor(audioEl) {
    this.audioEl = audioEl;
    this.audioCtx = null;
    this.memoryTracks = new Map(); // cacheKey -> { blobUrl, segments }
    this.inFlightBuilds = new Map(); // cacheKey -> Promise
    this.currentSegments = [];
    this.isPlaying = false;
    this.fallbackAbort = null;

    this.onStepChange = () => {};
    this.onWordEnded = () => {};
    this.onStateChange = () => {};
    this.onStatusNote = () => {};
    this.onLoadingChange = () => {};

    this.audioEl.addEventListener('timeupdate', () => this._handleTimeUpdate());
    this.audioEl.addEventListener('ended', () => {
      this.onStepChange(null);
      this.onWordEnded();
    });
    this.audioEl.addEventListener('play', () => {
      this.isPlaying = true;
      this._updateMediaSessionState('playing');
      this.onStateChange(true);
    });
    this.audioEl.addEventListener('pause', () => {
      // Ignore transient pause when switching tracks
      if (!this.audioEl.ended) {
        this.isPlaying = false;
        this._updateMediaSessionState('paused');
        this.onStateChange(false);
      }
    });
  }

  unlockAudio() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.audioCtx = new Ctx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  getSettingsSignature(settings) {
    return [
      settings.wordRepeats || 2,
      settings.pauseMs || 650,
      settings.speakExampleVi !== false ? 1 : 0,
      settings.speakMeaningPrefix === true ? 1 : 0,
      settings.recallMode ? 1 : 0,
      settings.repeatWordAtEnd !== false ? 1 : 0,
      settings.speakCollocations !== false ? 1 : 0,
      settings.speakWordFamily !== false ? 1 : 0,
    ].join('-');
  }

  getCacheKey(wordObj, settings) {
    const sig = this.getSettingsSignature(settings);
    const contentHash = [
      wordObj.word,
      wordObj.meaningVi,
      (wordObj.collocations || []).map((c) => `${c.en}~${c.vi}`).join(';'),
      (wordObj.wordFamily || []).map((f) => `${f.word}~${f.vi}`).join(';'),
      (wordObj.examples || []).map((e) => `${e.en}~${e.vi}~${e.audioUrl || ''}`).join(';'),
    ].join('|');
    return `${wordObj.id || wordObj.word}::${sig}::${simpleHash(contentHash)}`;
  }

  buildLessonItems(wordObj, settings) {
    const items = [];
    const wordRepeats = Math.max(1, Math.min(3, Number(settings.wordRepeats || 2)));
    const basePause = Number(settings.pauseMs || 700);
    const recallPause = settings.recallMode ? 2500 : basePause;

    // 1. English word (repeated)
    for (let r = 0; r < wordRepeats; r++) {
      items.push({
        stepId: 'word',
        text: wordObj.word,
        lang: 'en',
        audioUrl: r === 0 && wordObj.audioUrl ? wordObj.audioUrl : '',
        pauseAfterMs: r === wordRepeats - 1 ? recallPause : 550,
      });
    }

    // 2. Vietnamese meaning (đọc trực tiếp nghĩa, chuyển ký hiệu (n)/(v)... sang tiếng Việt tự nhiên)
    if (wordObj.meaningVi) {
      const meaningChunks = this.formatMeaningChunksForSpeech(
        wordObj.meaningVi,
        settings.speakMeaningPrefix === true
      );
      meaningChunks.forEach((chunk, cIdx) => {
        items.push({
          stepId: 'meaning',
          text: chunk,
          lang: 'vi',
          audioUrl: '',
          pauseAfterMs: cIdx === meaningChunks.length - 1 ? basePause + 150 : 400,
        });
      });
    }

    // 2.5 Collocations (cụm từ đi kèm tự nhiên)
    const collocations =
      settings.speakCollocations !== false && Array.isArray(wordObj.collocations)
        ? wordObj.collocations.slice(0, 3)
        : [];
    collocations.forEach((col, idx) => {
      if (col && col.en) {
        items.push({
          stepId: `colloc-${idx}`,
          text: col.en,
          lang: 'en',
          audioUrl: '',
          pauseAfterMs: col.vi ? 450 : basePause,
        });
      }
      if (col && col.vi) {
        items.push({
          stepId: `colloc-${idx}`,
          text: col.vi,
          lang: 'vi',
          audioUrl: '',
          pauseAfterMs: basePause,
        });
      }
    });

    // 3. Example sentences (EN + VI) — ưu tiên giọng đọc người thật nếu có ex.audioUrl
    const examples = Array.isArray(wordObj.examples) ? wordObj.examples.slice(0, 4) : [];
    examples.forEach((ex, idx) => {
      if (ex && ex.en) {
        items.push({
          stepId: `example-${idx}`,
          text: ex.en,
          lang: 'en',
          audioUrl: ex.audioUrl || '',
          // Nghỉ ~0.85s sau câu tiếng Anh để kịp nhẩm theo (Shadowing) trước khi nghe nghĩa
          pauseAfterMs: settings.speakExampleVi !== false && ex.vi ? 850 : basePause + 300,
        });
      }
      if (settings.speakExampleVi !== false && ex && ex.vi) {
        items.push({
          stepId: `example-${idx}`,
          text: ex.vi,
          lang: 'vi',
          audioUrl: '',
          pauseAfterMs: basePause + 250,
        });
      }
    });

    // 3.5 Word Family (gia đình từ liên quan)
    const family =
      settings.speakWordFamily !== false && Array.isArray(wordObj.wordFamily)
        ? wordObj.wordFamily.slice(0, 3)
        : [];
    family.forEach((fam) => {
      if (fam && fam.word) {
        items.push({
          stepId: 'family',
          text: fam.word,
          lang: 'en',
          audioUrl: '',
          pauseAfterMs: fam.vi ? 350 : 500,
        });
      }
      if (fam && fam.vi) {
        items.push({
          stepId: 'family',
          text: fam.vi,
          lang: 'vi',
          audioUrl: '',
          pauseAfterMs: 550,
        });
      }
    });

    // 4. Final wrap-up English word repeat to reinforce pronunciation after context
    if (settings.repeatWordAtEnd !== false && (wordObj.meaningVi || examples.length > 0)) {
      items.push({
        stepId: 'word',
        text: wordObj.word,
        lang: 'en',
        audioUrl: wordObj.audioUrl || '',
        pauseAfterMs: 700,
      });
    }

    return items;
  }

  formatMeaningChunksForSpeech(rawMeaning, withPrefix) {
    const clean = String(rawMeaning || '')
      .replace(/\(n\)/gi, 'danh từ:')
      .replace(/\(v\)/gi, 'động từ:')
      .replace(/\(adj\)/gi, 'tính từ:')
      .replace(/\(adv\)/gi, 'trạng từ:')
      .replace(/\(prep\)/gi, 'giới từ:')
      .replace(/\(conj\)/gi, 'liên từ:')
      .replace(/\(pron\)/gi, 'đại từ:')
      .replace(/\(interj\)/gi, 'thán từ:')
      .replace(/\s*•\s*/g, '; ')
      .trim();

    const fullText = withPrefix ? `Nghĩa tiếng Việt: ${clean}` : clean;
    if (fullText.length <= 165) return [fullText];

    const parts = fullText.split(/;\s*/).filter(Boolean);
    const chunks = [];
    let current = '';
    for (const part of parts) {
      if ((current + '; ' + part).length > 165 && current) {
        chunks.push(current);
        current = part;
      } else {
        current = current ? `${current}; ${part}` : part;
      }
    }
    if (current) chunks.push(current);
    return chunks.length ? chunks : [fullText.slice(0, 180)];
  }

  async ensureWordTrack(wordObj, config, settings) {
    if (!config.apiUrl) return null;
    const cacheKey = this.getCacheKey(wordObj, settings);

    if (this.memoryTracks.has(cacheKey)) {
      return this.memoryTracks.get(cacheKey);
    }

    if (this.inFlightBuilds.has(cacheKey)) {
      return this.inFlightBuilds.get(cacheKey);
    }

    const buildPromise = (async () => {
      try {
        // Check IndexedDB first
        const cached = await window.DbCache.loadAudioTrack(cacheKey);
        if (cached && cached.blob) {
          const blobUrl = URL.createObjectURL(cached.blob);
          const track = { blobUrl, segments: cached.segments || [] };
          this.memoryTracks.set(cacheKey, track);
          return track;
        }

        const items = this.buildLessonItems(wordObj, settings);
        if (items.length === 0) return null;

        const ttsPayload = items.map((it) => ({
          text: it.text,
          lang: it.lang,
          audioUrl: it.audioUrl || '',
        }));

        const res = await fetch(config.apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'ttsBatch',
            token: config.apiToken || '',
            items: ttsPayload,
          }),
        });

        const json = await res.json();
        if (!json.ok || !Array.isArray(json.clips)) return null;

        this.unlockAudio();
        if (!this.audioCtx) return null;

        const targetRate = 24000;
        const decodedParts = [];
        for (let i = 0; i < items.length; i++) {
          const clip = json.clips[i];
          if (!clip || !clip.base64) continue;
          try {
            const bytes = base64ToArrayBuffer(clip.base64);
            const audioBuf = await this.audioCtx.decodeAudioData(bytes);
            const mono = mixToMonoAndResample(audioBuf, targetRate);
            decodedParts.push({
              stepId: items[i].stepId,
              samples: mono,
              pauseAfterMs: items[i].pauseAfterMs,
            });
          } catch (_) {}
        }

        if (decodedParts.length === 0) return null;

        const { wavBlob, segments } = stitchPartsToWav(decodedParts, targetRate);
        await window.DbCache.saveAudioTrack(cacheKey, wavBlob, segments);

        const blobUrl = URL.createObjectURL(wavBlob);
        const track = { blobUrl, segments };
        this.memoryTracks.set(cacheKey, track);
        return track;
      } catch (_) {
        return null;
      } finally {
        this.inFlightBuilds.delete(cacheKey);
      }
    })();

    this.inFlightBuilds.set(cacheKey, buildPromise);
    return buildPromise;
  }

  async preloadWord(wordObj, config, settings) {
    if (!wordObj || !config.apiUrl) return;
    await this.ensureWordTrack(wordObj, config, settings);
  }

  async precacheWords(words, config, settings, onProgress) {
    if (!config.apiUrl || !Array.isArray(words) || words.length === 0) return 0;
    const limit = Math.min(words.length, 15);
    let done = 0;
    for (let i = 0; i < limit; i++) {
      const track = await this.ensureWordTrack(words[i], config, settings);
      if (track) done++;
      if (onProgress) onProgress(i + 1, limit, done);
    }
    return done;
  }

  async playWord(wordObj, config, settings) {
    this.stopFallback();
    this.unlockAudio();
    this.updateMediaSessionMetadata(wordObj);

    const rate = Number(settings.playbackRate || 1.0);
    const cacheKey = this.getCacheKey(wordObj, settings);

    // Fast path: already built in memory! (Crucial for screen-off auto-advance)
    if (this.memoryTracks.has(cacheKey)) {
      const track = this.memoryTracks.get(cacheKey);
      this.onLoadingChange(false);
      this.onStatusNote('Sẵn sàng phát nền (tắt màn hình vẫn nghe)');
      this._playStitchedTrack(track, rate);
      return;
    }

    if (config.apiUrl) {
      this.onLoadingChange(true);
      this.onStatusNote('Đang tải & ghép âm thanh...');
      const track = await this.ensureWordTrack(wordObj, config, settings);
      this.onLoadingChange(false);
      if (track) {
        this.onStatusNote('Sẵn sàng phát nền (tắt màn hình vẫn nghe)');
        this._playStitchedTrack(track, rate);
        return;
      }
    }

    this.onLoadingChange(false);
    // Fallback mode (no Apps Script URL yet or offline uncached)
    this.onStatusNote('Đang phát chế độ dự phòng (kết nối Sheets để tối ưu tắt màn hình)');
    await this._playFallbackSequence(wordObj, settings);
  }

  _playStitchedTrack(track, rate) {
    this.currentSegments = track.segments || [];
    this.audioEl.src = track.blobUrl;
    this.audioEl.playbackRate = rate;
    this.audioEl.currentTime = 0;
    const playPromise = this.audioEl.play();
    if (playPromise && playPromise.catch) {
      playPromise.catch(() => {
        this.isPlaying = false;
        this.onStateChange(false);
      });
    }
  }

  async playSingleStep(wordObj, stepId, text, lang, audioUrl, settings) {
    this.stop();
    this.unlockAudio();
    this.onStepChange(stepId);
    const rate = Number(settings.playbackRate || 1.0);

    // If stitched track exists in memory, jump straight to that timestamp!
    const cacheKey = this.getCacheKey(wordObj, settings);
    if (this.memoryTracks.has(cacheKey)) {
      const track = this.memoryTracks.get(cacheKey);
      const seg = (track.segments || []).find((s) => s.stepId === stepId);
      if (seg) {
        this.currentSegments = track.segments;
        if (this.audioEl.src !== track.blobUrl) {
          this.audioEl.src = track.blobUrl;
        }
        this.audioEl.playbackRate = rate;
        this.audioEl.currentTime = seg.startSec;
        this.audioEl.play().catch(() => {});
        return;
      }
    }

    // Direct clip playback
    await this._playOneClipFallback(text, lang, audioUrl, rate);
    this.onStepChange(null);
  }

  async playExamplePair(wordObj, idx, ex, settings) {
    return this.playPairList(`example-${idx}`, [{ en: ex.en, vi: settings.speakExampleVi !== false ? ex.vi : '', audioUrl: ex.audioUrl || '' }], settings);
  }

  async playPairList(stepId, pairs, settings) {
    this.stop();
    this.unlockAudio();
    this.onStepChange(stepId);

    const token = { aborted: false };
    this.fallbackAbort = token;
    const rate = Number(settings.playbackRate || 1.0);

    for (const pair of pairs) {
      if (token.aborted) break;
      if (pair && pair.en) {
        await this._playOneClipFallback(pair.en, 'en', pair.audioUrl || '', rate, token);
      }
      if (!token.aborted && pair && pair.vi) {
        await sleepMs(400);
        if (!token.aborted) {
          await this._playOneClipFallback(pair.vi, 'vi', '', rate, token);
        }
      }
      if (!token.aborted && pairs.length > 1) {
        await sleepMs(450);
      }
    }
    if (!token.aborted) {
      this.onStepChange(null);
    }
  }

  pause() {
    this.stopFallback();
    if (!this.audioEl.paused) {
      this.audioEl.pause();
    }
    this.isPlaying = false;
    this.onStateChange(false);
  }

  resume(settings) {
    if (this.audioEl.src) {
      this.audioEl.playbackRate = Number((settings && settings.playbackRate) || 1.0);
      this.audioEl.play().catch(() => {});
      return true;
    }
    return false;
  }

  stop() {
    this.stopFallback();
    if (!this.audioEl.paused) {
      this.audioEl.pause();
    }
    this.currentSegments = [];
    this.onStepChange(null);
    this.isPlaying = false;
    this.onStateChange(false);
  }

  setPlaybackRate(rate) {
    this.audioEl.playbackRate = Number(rate || 1.0);
  }

  stopFallback() {
    if (this.fallbackAbort) {
      this.fallbackAbort.aborted = true;
      this.fallbackAbort = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  async _playFallbackSequence(wordObj, settings) {
    const token = { aborted: false };
    this.fallbackAbort = token;
    this.isPlaying = true;
    this.onStateChange(true);
    this._updateMediaSessionState('playing');

    const items = this.buildLessonItems(wordObj, settings);
    const rate = Number(settings.playbackRate || 1.0);

    for (const item of items) {
      if (token.aborted) return;
      this.onStepChange(item.stepId);
      await this._playOneClipFallback(item.text, item.lang, item.audioUrl, rate, token);
      if (token.aborted) return;
      await sleepMs(item.pauseAfterMs || 600);
    }

    if (!token.aborted) {
      this.onStepChange(null);
      this.isPlaying = false;
      this.onStateChange(false);
      this.onWordEnded();
    }
  }

  _playOneClipFallback(text, lang, audioUrl, rate, abortToken) {
    return new Promise((resolve) => {
      if (abortToken && abortToken.aborted) return resolve();

      const ttsUrl =
        audioUrl ||
        `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
          String(text || '').slice(0, 180)
        )}&tl=${lang === 'vi' ? 'vi' : 'en'}&client=tw-ob`;

      let settled = false;
      let timer = null;
      let checkAbort = null;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(checkAbort);
        resolve();
      };

      const fallbackAudio = new Audio();
      fallbackAudio.src = ttsUrl;
      fallbackAudio.playbackRate = rate;

      timer = setTimeout(() => {
        fallbackAudio.pause();
        speakViaSpeechSynthesis(text, lang, rate).then(done);
      }, 9000);

      let triedGoogleTts = !audioUrl;
      fallbackAudio.onended = () => done();
      fallbackAudio.onerror = () => {
        if (!triedGoogleTts) {
          triedGoogleTts = true;
          fallbackAudio.src = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
            String(text || '').slice(0, 180)
          )}&tl=${lang === 'vi' ? 'vi' : 'en'}&client=tw-ob`;
          fallbackAudio.play().catch(() => {
            clearTimeout(timer);
            speakViaSpeechSynthesis(text, lang, rate).then(done);
          });
          return;
        }
        clearTimeout(timer);
        speakViaSpeechSynthesis(text, lang, rate).then(done);
      };

      checkAbort = setInterval(() => {
        if (abortToken && abortToken.aborted) {
          fallbackAudio.pause();
          done();
        }
      }, 150);

      fallbackAudio
        .play()
        .catch(() => {
          clearTimeout(timer);
          speakViaSpeechSynthesis(text, lang, rate).then(done);
        });
    });
  }

  _handleTimeUpdate() {
    if (!this.currentSegments.length) return;
    const t = this.audioEl.currentTime;
    const active = this.currentSegments.find((s) => t >= s.startSec && t < s.endSec);
    this.onStepChange(active ? active.stepId : null);
  }

  updateMediaSessionMetadata(wordObj) {
    if (!('mediaSession' in navigator) || !wordObj) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${wordObj.word}${wordObj.phonetic ? ' ' + wordObj.phonetic : ''}`,
        artist: wordObj.meaningVi || 'DailyDictation Vocab',
        album: 'Luyện nghe tiếng Anh (Rảnh tay)',
        artwork: [
          { src: './icons/icon192.png', sizes: '192x192', type: 'image/png' },
          { src: './icons/icon512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    } catch (_) {}
  }

  _updateMediaSessionState(state) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch (_) {}
  }
}

function speakViaSpeechSynthesis(text, lang, rate) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || !text) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'vi' ? 'vi-VN' : 'en-US';
      utter.rate = Math.max(0.6, Math.min(1.5, Number(rate || 1.0)));
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    } catch (_) {
      resolve();
    }
  });
}

function sleepMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function mixToMonoAndResample(audioBuffer, targetRate) {
  const numChannels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const mono = new Float32Array(length);

  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i] / numChannels;
    }
  }

  if (audioBuffer.sampleRate === targetRate) {
    return mono;
  }

  const ratio = audioBuffer.sampleRate / targetRate;
  const newLength = Math.max(1, Math.round(length / ratio));
  const resampled = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(length - 1, i0 + 1);
    const frac = srcIdx - i0;
    resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return resampled;
}

function stitchPartsToWav(parts, sampleRate) {
  let totalSamples = 0;
  const segments = [];

  for (const part of parts) {
    const startSec = totalSamples / sampleRate;
    const pauseSamples = Math.round(((part.pauseAfterMs || 600) / 1000) * sampleRate);
    totalSamples += part.samples.length + pauseSamples;
    const endSec = (totalSamples - pauseSamples * 0.25) / sampleRate;
    segments.push({ stepId: part.stepId, startSec, endSec });
  }

  // Add trailing silence before auto-advancing to next word
  const trailingSamples = Math.round(0.9 * sampleRate);
  totalSamples += trailingSamples;

  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  let offset = 44;
  for (const part of parts) {
    const samples = part.samples;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
    const pauseSamples = Math.round(((part.pauseAfterMs || 600) / 1000) * sampleRate);
    offset += pauseSamples * 2; // Already zero-initialized
  }

  return {
    wavBlob: new Blob([buffer], { type: 'audio/wav' }),
    segments,
  };
}

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
  }
  return (h >>> 0).toString(36);
}

window.AudioEngine = AudioEngine;
