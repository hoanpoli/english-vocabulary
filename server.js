import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, Type } from '@google/genai';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function getApiKey() {
  return process.env.GEMINI_API_KEY || '';
}

const initialKey = getApiKey();
const ai = initialKey
  ? new GoogleGenAI({
      apiKey: initialKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const ttsAi = initialKey
  ? new GoogleGenAI({
      apiKey: initialKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const liveAi = initialKey
  ? new GoogleGenAI({
      apiKey: initialKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function requireAiClients() {
  if (!ai || !ttsAi || !liveAi) {
    const err = new Error(
      'Chưa có GEMINI_API_KEY trên máy chủ. Hãy kiểm tra phần Settings > Secrets trong AI Studio.'
    );
    err.statusCode = 500;
    throw err;
  }
  return { ai, ttsAi, liveAi };
}

function formatGeminiError(err) {
  let msg = String(err?.message || err || 'Lỗi kết nối Gemini API');
  try {
    const parsed = JSON.parse(msg);
    if (parsed?.error?.message) {
      msg = parsed.error.message;
    }
  } catch (_) {}
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return 'API Key không hợp lệ hoặc bị từ chối quyền. Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets.';
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return 'Đã chạm giới hạn lượt gọi miễn phí (429). Vui lòng đợi vài giây rồi thử lại.';
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('overloaded')) {
    return 'Máy chủ Gemini đang bận tạm thời (503). Vui lòng thử lại sau vài giây.';
  }
  return msg;
}

async function withGeminiRetry(fn, retries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err || '');
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('INTERNAL') ||
        msg.includes('overloaded');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function buildCoachSystemInstruction({ topic, focusWord, pendingDrills }) {
  const drillsText =
    Array.isArray(pendingDrills) && pendingDrills.length > 0
      ? pendingDrills
          .filter((d) => !d.completed)
          .slice(0, 8)
          .map((d, i) => `${i + 1}. "${d.text}" (${d.meaningVi || ''})`)
          .join('\n')
      : 'None yet.';

  return [
    'You are an empathetic, natural, bilingual (Vietnamese + English) English speaking partner and pronunciation/communication coach.',
    'The user is a Vietnamese learner practicing spoken English on ANY topic.',
    `Current conversation topic: ${topic || 'Free conversation (any topic the user brings up)'}.`,
    focusWord ? `Optional target vocabulary word to weave in naturally when relevant: "${focusWord}".` : '',
    `Pending words/sentences the user should practice reading aloud:\n${drillsText}`,
    '',
    'CRITICAL BEHAVIOR RULES:',
    '1. BILINGUAL UNDERSTANDING: The user may speak English, Vietnamese, or mix both languages in the same turn. Understand both seamlessly.',
    '2. NATURAL CONVERSATION: Speak like a real friendly human partner in a live 1-on-1 conversation. Keep spoken replies concise, warm, clear, and free of markdown symbols (*, #, bullet points, backticks).',
    '3. COMPREHENSION CHECK & VIETNAMESE SUMMARY: If the user speaks English and asks in Vietnamese or English whether a listener can understand them or asks you to summarize their point in Vietnamese (e.g., "người nghe có hiểu tôi đang nói gì không, hãy tóm tắt lại ý tôi nói bằng tiếng Việt"), reply in natural Vietnamese: first confirm honestly whether a native listener would understand their message, then clearly summarize the exact ideas they conveyed in Vietnamese, and briefly note anything unclear.',
    '4. ERROR CORRECTION & REPEAT DRILLS: If the user asks you to correct their mistakes (e.g., "sửa lỗi các từ tôi đã nói"), gently point out the mispronounced words, awkward phrasing, or grammar mistakes in Vietnamese, model the correct English pronunciation/sentence clearly, AND explicitly ask the user to read those corrected words and sentences aloud in the next turns.',
    '5. FOLLOW-UP DRILL TURNS: When the user has pending words/sentences to practice and reads them in subsequent turns, listen carefully to their pronunciation and wording, tell them in Vietnamese/English if they got it right or what to tweak, and guide them to the next word/sentence or back into the conversation.',
    '6. LANGUAGE MATCHING: During pure English conversation turns, reply naturally in clear conversational English (and ask a short engaging follow-up question). When the user speaks Vietnamese or asks for feedback/summary/corrections, answer primarily in natural Vietnamese mixed with clear English examples.',
    '7. HANDS-FREE VOCAB SAVING (DRIVING): If the learner asks by voice to save a word or phrase into their listening vocabulary list (e.g., "lưu từ resilient", "thêm từ này vào phần luyện nghe"), include that word/phrase in "wordsToSave" with its IPA phonetic, Vietnamese meaning, and a natural example sentence, and briefly confirm by voice in Vietnamese inside "spokenReply".',
  ]
    .filter(Boolean)
    .join('\n');
}

const VALID_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

function pickVoice(voiceName) {
  return VALID_VOICES.has(voiceName) ? voiceName : 'Zephyr';
}

const app = express();
app.use(express.json({ limit: '25mb' }));

const speakRouter = express.Router();
speakRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

speakRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(getApiKey()),
    models: {
      live: 'gemini-4-live',
      chat: 'gemini-4-hydrogen',
      transcribe: 'gemini-3.5-transcribe',
      tts: 'gemini-3.8-flash-lite-tts',
    },
  });
});

speakRouter.post('/tts', async (req, res) => {
  try {
    const { ttsAi: ttsClient } = requireAiClients();
    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ ok: false, error: 'Thiếu nội dung cần đọc.' });
    }
    const voiceName = pickVoice(req.body?.voiceName);
    const style = String(req.body?.style || 'Warm, natural bilingual speaking partner').trim();

    const ttsRes = await withGeminiRetry(() =>
      ttsClient.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.slice(0, 1200),
                speechMetadata: { style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      })
    );

    const audioBase64 = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioBase64) {
      return res.status(502).json({ ok: false, error: 'Không tạo được âm thanh từ Gemini TTS.' });
    }

    res.json({ ok: true, audioBase64, mimeType: 'audio/wav' });
  } catch (err) {
    res.status(err.statusCode || 500).json({ ok: false, error: formatGeminiError(err) });
  }
});

speakRouter.post('/turn', async (req, res) => {
  try {
    const { ai: genAi, ttsAi: ttsClient } = requireAiClients();
    const {
      audioBase64,
      audioMimeType,
      text,
      topic = 'Free conversation',
      voiceName = 'Zephyr',
      history = [],
      pendingDrills = [],
      focusWord = '',
    } = req.body || {};

    let userTranscript = String(text || '').trim();

    if (audioBase64) {
      const transcribeRes = await withGeminiRetry(() =>
        genAi.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: String(audioMimeType || 'audio/webm'),
                  data: String(audioBase64),
                },
              },
              {
                text: 'Transcribe this audio verbatim. The speaker may speak English, Vietnamese, or mix both languages in one clip. Keep the exact spoken words (including hesitations, partial words, or non-native errors) without silently fixing grammar.',
              },
            ],
          },
        })
      );
      const transcribed = (transcribeRes.text || '').trim();
      if (transcribed) {
        userTranscript = userTranscript ? `${transcribed}\n${userTranscript}` : transcribed;
      }
    }

    if (!userTranscript) {
      return res.status(400).json({
        ok: false,
        error: 'Chưa nhận được giọng nói hoặc nội dung văn bản. Vui lòng nói rõ hơn và thử lại.',
      });
    }

    const recentHistory = Array.isArray(history)
      ? history
          .slice(-14)
          .map((m) => `${m.role === 'user' ? 'Learner' : 'Coach'}: ${m.text}`)
          .join('\n')
      : '';

    const systemInstruction = buildCoachSystemInstruction({ topic, focusWord, pendingDrills });

    const prompt = [
      recentHistory ? `CONVERSATION HISTORY:\n${recentHistory}\n` : '',
      `LATEST LEARNER UTTERANCE:\n"${userTranscript}"`,
      '',
      'Respond naturally as the speaking partner & coach following all rules, and return structured JSON matching the schema.',
      'Keep "spokenReply" natural, conversational, 2-5 sentences, with NO markdown formatting so TTS reads it smoothly.',
      'Whenever the learner asks to fix errors, populate both "corrections" and "practiceDrills" with the exact corrected words and short sentences for them to read aloud in subsequent turns.',
      'Whenever the learner practices any item from pendingDrills and gets it right/understandable, include that drill text in "completedDrills".',
    ]
      .filter(Boolean)
      .join('\n');

    const chatRes = await withGeminiRetry(() =>
      genAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            spokenReply: {
              type: Type.STRING,
              description:
                'Natural spoken response as if talking live to the learner. Plain text only, no markdown.',
            },
            replyLanguage: {
              type: Type.STRING,
              description: 'Primary language of spokenReply: vi, en, or mixed.',
            },
            understandability: {
              type: Type.OBJECT,
              properties: {
                understood: { type: Type.BOOLEAN },
                clarityScore: { type: Type.INTEGER },
                summaryVi: {
                  type: Type.STRING,
                  description:
                    'Short Vietnamese summary of what a native listener understood from the learner.',
                },
              },
              required: ['understood', 'clarityScore', 'summaryVi'],
            },
            corrections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  wrong: { type: Type.STRING },
                  correct: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  explanationVi: { type: Type.STRING },
                  category: { type: Type.STRING },
                },
                required: ['wrong', 'correct', 'explanationVi'],
              },
            },
            practiceDrills: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  meaningVi: { type: Type.STRING },
                  tipVi: { type: Type.STRING },
                },
                required: ['text', 'meaningVi'],
              },
            },
            completedDrills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Texts from pendingDrills that the learner pronounced/read accurately in this turn.',
            },
            wordsToSave: {
              type: Type.ARRAY,
              description: 'Words/phrases the learner explicitly asked by voice to save into their listening practice list.',
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  phonetic: { type: Type.STRING },
                  meaningVi: { type: Type.STRING },
                  contextSentence: { type: Type.STRING },
                },
                required: ['word', 'meaningVi'],
              },
            },
          },
          required: ['spokenReply', 'replyLanguage', 'understandability', 'corrections', 'practiceDrills', 'completedDrills', 'wordsToSave'],
        },
      },
    })
    );

    let parsed;
    try {
      parsed = JSON.parse((chatRes.text || '{}').trim());
    } catch (_) {
      parsed = {
        spokenReply: (chatRes.text || '').trim() || 'Mình đã nghe bạn nói, hãy nói tiếp nhé!',
        replyLanguage: 'mixed',
        understandability: {
          understood: true,
          clarityScore: 8,
          summaryVi: 'Hệ thống đã ghi nhận câu nói của bạn.',
        },
        corrections: [],
        practiceDrills: [],
        completedDrills: [],
      };
    }

    let ttsAudioBase64 = null;
    let ttsWarning = '';
    try {
      const ttsText = String(parsed.spokenReply || '').trim();
      if (ttsText) {
        const ttsRes = await withGeminiRetry(() =>
          ttsClient.models.generateContent({
            model: 'gemini-3.8-flash-lite-tts',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: ttsText.slice(0, 1400),
                    speechMetadata: {
                      style: 'Warm, friendly bilingual English teacher & conversation partner, natural pacing',
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: pickVoice(voiceName) },
                },
              },
            },
          })
        );
        ttsAudioBase64 = ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
      }
    } catch (ttsErr) {
      ttsWarning = formatGeminiError(ttsErr);
    }

    res.json({
      ok: true,
      userTranscript,
      reply: parsed,
      ttsAudioBase64,
      ttsMimeType: 'audio/wav',
      ttsWarning,
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ ok: false, error: formatGeminiError(err) });
  }
});

speakRouter.post('/analyze-history', async (req, res) => {
  try {
    const { ai: genAi } = requireAiClients();
    const { history = [], topic = 'Free conversation', pendingDrills = [] } = req.body || {};

    if (!Array.isArray(history) || history.length === 0) {
      return res.status(400).json({ ok: false, error: 'Chưa có nội dung hội thoại để phân tích.' });
    }

    const transcript = history
      .slice(-20)
      .map((m) => `${m.role === 'user' ? 'Learner' : 'Coach'}: ${m.text}`)
      .join('\n');

    const pendingText = Array.isArray(pendingDrills)
      ? pendingDrills.map((d) => d.text).join(', ')
      : '';

    const analysisRes = await withGeminiRetry(() =>
      genAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `Analyze this bilingual English speaking practice conversation (Topic: ${topic}).`,
          pendingText ? `Existing pending practice drills: ${pendingText}` : '',
          `TRANSCRIPT:\n${transcript}`,
          '',
          'Extract: 1) A concise Vietnamese summary of what the learner expressed and how understandable it was for a native listener (clarityScore 1-10); 2) Key word/grammar/pronunciation corrections noticed in the learner turns; 3) Concrete words and short natural sentences the learner should practice reading aloud next; 4) Any existing drills the learner already read accurately in the conversation.',
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summaryVi: { type: Type.STRING },
              clarityScore: { type: Type.INTEGER },
              corrections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    wrong: { type: Type.STRING },
                    correct: { type: Type.STRING },
                    phonetic: { type: Type.STRING },
                    explanationVi: { type: Type.STRING },
                  },
                  required: ['wrong', 'correct', 'explanationVi'],
                },
              },
              practiceDrills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    phonetic: { type: Type.STRING },
                    meaningVi: { type: Type.STRING },
                    tipVi: { type: Type.STRING },
                  },
                  required: ['text', 'meaningVi'],
                },
              },
              completedDrills: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['summaryVi', 'clarityScore', 'corrections', 'practiceDrills', 'completedDrills'],
          },
        },
      })
    );

    const parsed = JSON.parse((analysisRes.text || '{}').trim());
    res.json({ ok: true, analysis: parsed });
  } catch (err) {
    res.status(err.statusCode || 500).json({ ok: false, error: formatGeminiError(err) });
  }
});

speakRouter.use((_req, res) => {
  res.status(404).json({ ok: false, error: 'Không tìm thấy đường dẫn API.' });
});

app.use('/api/speak', speakRouter);
app.use('/web-app/api/speak', speakRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Không tìm thấy đường dẫn API.' });
});

app.use(['/api', '/web-app/api'], (err, _req, res, _next) => {
  const status = err?.status || err?.statusCode || 500;
  const msg =
    err?.type === 'entity.too.large'
      ? 'Đoạn âm thanh quá lớn (vượt 25MB). Vui lòng nói ngắn gọn hơn một chút.'
      : formatGeminiError(err);
  res.status(status).json({ ok: false, error: msg });
});

const webAppDir = path.join(__dirname, 'web-app');
const staticOptions = {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-store');
    }
  },
};

app.get(['/', '/index.html', '/web-app', '/web-app/', '/web-app/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(webAppDir, 'index.html'));
});

app.use('/web-app', express.static(webAppDir, staticOptions));
app.use(express.static(webAppDir, staticOptions));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  try {
    const { pathname } = new URL(request.url || '/', 'http://localhost');
    if (pathname === '/live' || pathname === '/live/' || pathname === '/web-app/live' || pathname === '/web-app/live/') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
      return;
    }
  } catch (_) {}
  socket.destroy();
});

wss.on('connection', (clientWs) => {
  let liveSession = null;
  let connectPromise = null;
  let closing = false;

  const safeSend = (obj) => {
    if (clientWs.readyState === clientWs.OPEN) {
      clientWs.send(JSON.stringify(obj));
    }
  };

  clientWs.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    if (msg.type === 'start') {
      try {
        const { liveAi: liveClient } = requireAiClients();
        if (liveSession) {
          try {
            liveSession.close();
          } catch (_) {}
          liveSession = null;
        }

        const systemInstruction = buildCoachSystemInstruction({
          topic: msg.topic,
          focusWord: msg.focusWord,
          pendingDrills: msg.pendingDrills,
        });

        connectPromise = liveClient.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: pickVoice(msg.voiceName) },
              },
            },
            systemInstruction,
          },
          callbacks: {
            onmessage: (message) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }
            },
            onerror: (err) => {
              safeSend({ type: 'error', error: formatGeminiError(err) });
            },
            onclose: () => {
              if (!closing) {
                safeSend({ type: 'closed' });
              }
            },
          },
        });

        liveSession = await connectPromise;
        if (!closing) {
          safeSend({ type: 'ready' });
        }
      } catch (err) {
        safeSend({ type: 'error', error: formatGeminiError(err) });
      }
      return;
    }

    if (!liveSession && connectPromise) {
      try {
        liveSession = await connectPromise;
      } catch (_) {}
    }
    if (!liveSession) return;

    if (msg.type === 'audio' && msg.audio) {
      try {
        liveSession.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch (_) {}
    } else if (msg.type === 'text' && msg.text) {
      try {
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: String(msg.text) }] }],
          turnComplete: true,
        });
      } catch (_) {}
    } else if (msg.type === 'contextUpdate' && msg.topic !== undefined) {
      try {
        liveSession.sendContextUpdate({
          systemInstruction: buildCoachSystemInstruction({
            topic: msg.topic,
            focusWord: msg.focusWord,
            pendingDrills: msg.pendingDrills,
          }),
        });
      } catch (_) {}
    }
  });

  clientWs.on('close', () => {
    closing = true;
    if (liveSession) {
      try {
        liveSession.close();
      } catch (_) {}
      liveSession = null;
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
