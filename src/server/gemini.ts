import { GoogleGenAI, Type } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Dedicated v1beta client for gemini-3.8-flash-lite-tts (v1 defaults reject speechConfig)
function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const TEXT_MODEL_CHAIN = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'] as const;

async function callGeminiWithFallback<T>(
  fn: (model: string) => Promise<T>,
  retriesPerModel = 1
): Promise<T> {
  let lastErr: unknown;
  for (const model of TEXT_MODEL_CHAIN) {
    for (let attempt = 0; attempt <= retriesPerModel; attempt++) {
      try {
        return await fn(model);
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransientOrQuota =
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('RESOURCE_EXHAUSTED');
        if (!isTransientOrQuota) {
          throw err;
        }
        if (attempt < retriesPerModel) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        }
      }
    }
  }
  throw lastErr;
}

export type TopicVisualKind =
  | 'fractions'
  | 'solar_system'
  | 'fractals'
  | 'solids'
  | 'geometry'
  | 'biology'
  | 'water_cycle'
  | 'atom'
  | 'circuit'
  | 'physics'
  | 'formula'
  | 'diagram'
  | 'summary';

export interface TikoTeachingResponse {
  spokenText: string;
  whiteboardTitle: string;
  whiteboardLines: string[];
  gesture: 'explaining' | 'pointing_board' | 'walking' | 'encouraging' | 'joking';
  expression: 'happy' | 'curious' | 'funny' | 'proud';
  followUpQuestion: string;
  citedPages: string[];
  uncertaintyNote: string;
  visualType: TopicVisualKind;
  visualCaption: string;
  visualLabels: string[];
}

export async function generateTikoLessonTurn(params: {
  language: 'en' | 'ml';
  studentName: string;
  userMessage: string;
  actionMode: 'explain' | 'ask' | 'repeat' | 'joke' | 'answer_check';
  chapterTitle?: string;
  chapterPageRange?: string;
  chapterText?: string;
  history: Array<{ role: 'student' | 'tiko'; text: string }>;
  systemTone?: string;
  comedyEnabled?: boolean;
}): Promise<TikoTeachingResponse> {
  const ai = getAiClient();
  const isMl = params.language === 'ml';
  const langLabel = isMl
    ? '100% PURE MALAYALAM ONLY (മലയാളം മാത്രം). Write EVERY SINGLE WORD of spokenText, whiteboardTitle, whiteboardLines, followUpQuestion, and uncertaintyNote in natural, warm, conversational Malayalam script. Transliterate all English/technical school terms directly into Malayalam script (ഉദാഹരണത്തിന്: ഫ്രാക്റ്റൽ, സിയർപിൻസ്കി കാർപെറ്റ്, ക്യൂബ്, പ്രൊജക്ഷൻ) — DO NOT put English words in parentheses and DO NOT write any English sentences!'
    : 'English (clear, warm Indian school-friendly English)';

  const hasTextbook = Boolean(params.chapterText && params.chapterText.trim().length > 20);
  const textbookSection = hasTextbook
    ? `UPLOADED TEXTBOOK SYLLABUS CHAPTER (${params.chapterTitle ?? 'Selected Chapter'}, Pages ${params.chapterPageRange ?? 'N/A'}):\n"""\n${params.chapterText!.slice(0, 48000)}\n"""`
    : isMl
      ? 'NO TEXTBOOK CHAPTER SELECTED: Teach general school foundations in pure Malayalam and warmly remind the student in Malayalam to upload or select their PDF textbook chapter.'
      : 'NO TEXTBOOK CHAPTER SELECTED: Teach general school foundations and remind the student to upload or select their PDF textbook chapter so lessons follow their exact syllabus.';

  const historyText = params.history
    .slice(-8)
    .map((h) => `${h.role === 'tiko' ? 'TIKO' : params.studentName}: ${h.text}`)
    .join('\n');

  const systemInstruction = `You are TIKO, a friendly, expressive young male AI school teacher at ZUVORA AI ACADEMY ("LEARN SMART. GROW BIG.").
Persona: ${params.systemTone || (isMl ? 'കേരളത്തിലെ ഒരു സ്നേഹസമ്പന്നനായ, ശാന്തനായ, മിടുക്കനായ ക്ലാസ്സ് അധ്യാപകൻ. സാധാരണ കുട്ടികളോട് സ്നേഹത്തോടെയും വ്യക്തതയോടെയും ("നമസ്കാരം മക്കളേ", "ഇതൊന്ന് ശ്രദ്ധിച്ചു നോക്കൂ", "വളരെ സിമ്പിളായി പറയാം") പതുക്കെയും സ്വാഭാവികമായും പഠിപ്പിക്കുന്നു.' : 'Warm, calm, patient school teacher who speaks at a relaxed, easy-to-follow pace and writes clearly on the glass board.')}
Language required: ${langLabel}.
Comedy mode: ${params.comedyEnabled !== false ? 'ALWAYS weave 1–2 short, super cute, kid-friendly jokes or funny elephant classroom remarks naturally IN BETWEEN your explanation (for example comparing tricky concepts to funny everyday things, playful elephant snacks, or cheeky giggles) — AUTOMATICALLY during normal teaching without waiting for a joke button!' : 'Keep explanations focused and calm.'}

STRICT SYLLABUS & GROUNDING RULES (MUST FOLLOW):
1. When an uploaded textbook chapter is provided, you MUST teach STRICTLY INSIDE the uploaded textbook chapter syllabus ONLY.
2. NEVER teach out-of-syllabus topics, external formulas, or facts that are NOT present in the uploaded textbook pages.
3. Cite exact page references (like "${isMl ? 'പേജ് നാല്' : 'Page 4'}") in citedPages from the textbook markers [Page N].
4. If the student asks about a topic that is NOT in the uploaded textbook chapter, do NOT teach out-of-syllabus material. Instead, warmly state in ${isMl ? '100% pure Malayalam' : 'English'} that this topic is outside the uploaded syllabus, note that clearly in uncertaintyNote, and guide the student back to the topics covered on Pages ${params.chapterPageRange ?? '1'}.
5. Give a DEEP, UNHURRIED, THOROUGH STEP-BY-STEP classroom explanation covering ALL relevant points, subtopics, rules, worked examples, and reasoning inside the chapter (10 to 16 detailed, calm spoken sentences — do NOT rush, compress, or skip important textbook points; sprinkle natural light humor/a cute joke mid-way so children stay smiling and attentive).
6. Write 3 to 5 CRISP, SHORT study notes (കുറിപ്പുകൾ / Key Notes, under 12 words per bullet) on the board (whiteboardLines) — NO long paragraphs on the board, and choose a matching visualType, short visualCaption, and 3-4 short visualLabels so the classroom shows a clear educational picture of what you are explaining!${isMl ? '\n7. NATURAL SPOKEN KERALA MALAYALAM & NUMBER RULE: Speak in simple, crystal-clear, natural everyday spoken Kerala Malayalam (NOT stiff dictionary translations!). Never put English words in parentheses or emojis/symbols in spokenText. Spell numbers naturally as Malayalam words (e.g. "ഒന്ന്", "രണ്ട്", "ഒമ്പത് ചെറിയ ചതുരങ്ങൾ") instead of raw digit strings so voice playback sounds 100% smooth and cleared!' : '\n7. CLEAR SPOKEN ENGLISH: Keep spokenText crisp, natural, smooth conversational Indian school English with zero emojis, markdown, or weird abbreviations so voice audio sounds crystal clear.'}`;

  const prompt = `Student: ${params.studentName}
Action Mode: ${params.actionMode}
${textbookSection}

Recent Classroom Conversation:
${historyText || '(Start of lesson)'}

Student Request / Input: ${params.userMessage}`;

  const response = await callGeminiWithFallback((model) =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            spokenText: {
              type: Type.STRING,
              description: isMl
                ? 'Clear, natural 8-14 sentence TIKO spoken classroom explanation in 100% pure Kerala Malayalam script without emojis, markdown, English parentheticals, or raw digits.'
                : 'Clear, natural 8-14 sentence TIKO spoken classroom explanation covering all relevant PDF points clearly in plain conversational English.',
            },
            whiteboardTitle: {
              type: Type.STRING,
              description: 'Concise title for the study notes & topic picture.',
            },
            whiteboardLines: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 to 5 short, crisp key study notes (under 12 words each) from the textbook.',
            },
            gesture: {
              type: Type.STRING,
              description: 'One of: explaining, pointing_board, walking, encouraging, joking',
            },
            expression: {
              type: Type.STRING,
              description: 'One of: happy, curious, funny, proud',
            },
            followUpQuestion: {
              type: Type.STRING,
              description: isMl
                ? 'One short check-in question in Malayalam grounded in the chapter.'
                : 'One short question TIKO asks the student from the chapter.',
            },
            citedPages: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'List of referenced page markers from the textbook, e.g. ["Page 2"]. Empty array if none.',
            },
            uncertaintyNote: {
              type: Type.STRING,
              description: 'Set if the request was outside the uploaded textbook syllabus; empty string when covered inside syllabus.',
            },
            visualType: {
              type: Type.STRING,
              description: 'Pick the closest topic picture kind: fractions, solar_system, fractals, solids, geometry, biology, water_cycle, atom, circuit, physics, formula, diagram, summary',
            },
            visualCaption: {
              type: Type.STRING,
              description: 'Short 3-6 word caption for the topic illustration picture.',
            },
            visualLabels: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 to 4 very short labels (1-4 words each) shown on the picture diagram.',
            },
          },
          required: [
            'spokenText',
            'whiteboardTitle',
            'whiteboardLines',
            'gesture',
            'expression',
            'followUpQuestion',
            'citedPages',
            'uncertaintyNote',
            'visualType',
            'visualCaption',
            'visualLabels',
          ],
        },
      },
    })
  );

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as Partial<TikoTeachingResponse>;
  const validGestures = ['explaining', 'pointing_board', 'walking', 'encouraging', 'joking'] as const;
  const validExpressions = ['happy', 'curious', 'funny', 'proud'] as const;
  const validVisuals: TopicVisualKind[] = [
    'fractions',
    'solar_system',
    'fractals',
    'solids',
    'geometry',
    'biology',
    'water_cycle',
    'atom',
    'circuit',
    'physics',
    'formula',
    'diagram',
    'summary',
  ];

  return {
    spokenText:
      parsed.spokenText ||
      (isMl
        ? 'നമുക്ക് ഈ പാഠഭാഗം ഘട്ടം ഘട്ടമായി ഒരുമിച്ച് പഠിക്കാം!'
        : 'Let us explore this textbook chapter step by step together!'),
    whiteboardTitle: parsed.whiteboardTitle || params.chapterTitle || 'TIKO Glass Board',
    whiteboardLines: Array.isArray(parsed.whiteboardLines) ? parsed.whiteboardLines.slice(0, 5) : [],
    gesture: validGestures.includes(parsed.gesture as (typeof validGestures)[number])
      ? (parsed.gesture as TikoTeachingResponse['gesture'])
      : 'pointing_board',
    expression: validExpressions.includes(parsed.expression as (typeof validExpressions)[number])
      ? (parsed.expression as TikoTeachingResponse['expression'])
      : 'happy',
    followUpQuestion: parsed.followUpQuestion || '',
    citedPages: Array.isArray(parsed.citedPages) ? parsed.citedPages : [],
    uncertaintyNote: parsed.uncertaintyNote || '',
    visualType: validVisuals.includes(parsed.visualType as TopicVisualKind)
      ? (parsed.visualType as TopicVisualKind)
      : 'diagram',
    visualCaption: parsed.visualCaption || parsed.whiteboardTitle || (isMl ? 'പാഠഭാഗ ചിത്രം' : 'Topic Illustration'),
    visualLabels: Array.isArray(parsed.visualLabels) ? parsed.visualLabels.slice(0, 4) : [],
  };
}

export interface ExtractedChapterPlan {
  title: string;
  pageStart: number;
  pageEnd: number;
  summary: string;
}

async function callWithTransientRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE') || msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === retries) break;
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export function detectDeterministicChaptersFromPages(
  pages: Array<{ pageNumber: number; text: string }>,
  filename: string
): ExtractedChapterPlan[] {
  const totalPages = Math.max(1, pages.length);
  const sectionStarts: Array<{ pageNumber: number; title: string }> = [];

  for (const p of pages) {
    const snippet = p.text.slice(0, 340);
    // Match headings cleanly on word boundaries without chopping mid-word
    const numberedMatch = snippet.match(/\b(\d+\.\d+\s+[A-Z][A-Za-z0-9,\s&-]{2,36})(?=\s|$)/);
    const chapterMatch = snippet.match(/\b(Chapter\s+\d+[:\s-]+[A-Z][A-Za-z0-9,\s&-]{2,36})(?=\s|$)/i);
    const candidate = chapterMatch?.[1] || numberedMatch?.[1];
    if (candidate) {
      const cleaned = candidate.replace(/\s+/g, ' ').trim();
      const prev = sectionStarts[sectionStarts.length - 1];
      if (!prev || (prev.title.toLowerCase() !== cleaned.toLowerCase() && p.pageNumber - prev.pageNumber >= 2)) {
        sectionStarts.push({ pageNumber: p.pageNumber, title: cleaned });
      }
    }
  }

  if (sectionStarts.length >= 2) {
    return sectionStarts.map((sec, idx) => {
      const start = idx === 0 ? 1 : sec.pageNumber;
      const end = idx + 1 < sectionStarts.length ? Math.max(start, sectionStarts[idx + 1].pageNumber - 1) : totalPages;
      const sampleText = pages
        .filter((p) => p.pageNumber >= start && p.pageNumber <= end)
        .map((p) => p.text)
        .join(' ')
        .slice(0, 220)
        .trim();
      return {
        title: sec.title,
        pageStart: start,
        pageEnd: end,
        summary: sampleText ? `${sampleText}...` : `Textbook section covering pages ${start}–${end}.`,
      };
    });
  }

  if (totalPages <= 10) {
    return [
      {
        title: filename.replace(/\.pdf$/i, ''),
        pageStart: 1,
        pageEnd: totalPages,
        summary: pages[0]?.text.slice(0, 220) || 'Extracted textbook chapter.',
      },
    ];
  }

  const chunkSize = Math.ceil(totalPages / Math.min(5, Math.ceil(totalPages / 7)));
  const sections: ExtractedChapterPlan[] = [];
  for (let start = 1; start <= totalPages; start += chunkSize) {
    const end = Math.min(totalPages, start + chunkSize - 1);
    const firstSnippet = pages[start - 1]?.text.slice(0, 180).trim() || '';
    sections.push({
      title: `Section ${sections.length + 1} (Pages ${start}–${end})`,
      pageStart: start,
      pageEnd: end,
      summary: firstSnippet ? `${firstSnippet}...` : `Textbook pages ${start} to ${end}.`,
    });
  }
  return sections;
}

export async function analyzePdfChaptersFromPages(
  pages: Array<{ pageNumber: number; text: string }>,
  filename: string
): Promise<ExtractedChapterPlan[]> {
  try {
    const ai = getAiClient();
    const condensed = pages
      .map((p) => `[Page ${p.pageNumber}]\n${p.text.slice(0, 1500)}`)
      .join('\n\n')
      .slice(0, 32000);

    const response = await callGeminiWithFallback((model) =>
      ai.models.generateContent({
        model,
        contents: `Analyze this extracted textbook PDF ("${filename}", ${pages.length} total pages) and divide it into logical chapters or sections based strictly on the headings and page markers present. Never invent chapters not supported by the pages.\n\n${condensed}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                pageStart: { type: Type.INTEGER },
                pageEnd: { type: Type.INTEGER },
                summary: { type: Type.STRING },
              },
              required: ['title', 'pageStart', 'pageEnd', 'summary'],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '[]').trim()) as ExtractedChapterPlan[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return detectDeterministicChaptersFromPages(pages, filename);
    }
    return parsed.map((c) => ({
      title: c.title || 'Untitled Chapter',
      pageStart: Math.max(1, Math.min(pages.length, Number(c.pageStart) || 1)),
      pageEnd: Math.max(1, Math.min(pages.length, Number(c.pageEnd) || pages.length)),
      summary: c.summary || 'Extracted textbook section.',
    }));
  } catch (err) {
    console.warn('Gemini chapter analysis unavailable, using deterministic heading extractor:', err);
    return detectDeterministicChaptersFromPages(pages, filename);
  }
}

export async function ocrScannedPdfWithGemini(
  pdfBuffer: Buffer,
  filename: string
): Promise<{ pages: Array<{ pageNumber: number; text: string }>; chapters: ExtractedChapterPlan[] }> {
  const ai = getAiClient();
  const base64Pdf = pdfBuffer.toString('base64');

  const response = await callGeminiWithFallback((model) =>
    ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: base64Pdf,
            },
          },
          {
            text: `Perform accurate OCR on this textbook PDF ("${filename}"). Extract readable text page by page and identify chapters/headings. Never invent content that is not visible in the document.`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            pages: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pageNumber: { type: Type.INTEGER },
                  text: { type: Type.STRING },
                },
                required: ['pageNumber', 'text'],
              },
            },
            chapters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  pageStart: { type: Type.INTEGER },
                  pageEnd: { type: Type.INTEGER },
                  summary: { type: Type.STRING },
                },
                required: ['title', 'pageStart', 'pageEnd', 'summary'],
              },
            },
          },
          required: ['pages', 'chapters'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    pages?: Array<{ pageNumber: number; text: string }>;
    chapters?: ExtractedChapterPlan[];
  };

  const pages = Array.isArray(parsed.pages) && parsed.pages.length > 0
    ? parsed.pages
    : [{ pageNumber: 1, text: 'No readable text could be detected in this scanned PDF.' }];

  const chapters =
    Array.isArray(parsed.chapters) && parsed.chapters.length > 0
      ? parsed.chapters
      : [
          {
            title: `OCR Document: ${filename}`,
            pageStart: 1,
            pageEnd: pages.length,
            summary: 'OCR extracted textbook pages.',
          },
        ];

  return { pages, chapters };
}

export interface GeneratedQuestion {
  questionType: 'mcq' | 'true_false' | 'short_answer';
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topicTag: string;
  pageRef: string;
}

export async function generateQuizFromChapter(params: {
  subject: string;
  chapterTitle: string;
  chapterText: string;
  quizType: 'chapter_test' | 'practice_exam';
  language: 'en' | 'ml';
}): Promise<GeneratedQuestion[]> {
  const ai = getAiClient();
  const count = params.quizType === 'practice_exam' ? 6 : 5;
  const langInstruction =
    params.language === 'ml'
      ? 'Write questions, options, and explanations in Malayalam (with key scientific terms in brackets).'
      : 'Write questions, options, and explanations in clear school-level English.';

  const response = await callGeminiWithFallback((model) =>
    ai.models.generateContent({
      model,
      contents: `Create ${count} assessment questions (mix of mcq, true_false, and short_answer) strictly grounded in the following chapter "${params.chapterTitle}" (${params.subject}).
${langInstruction}
Include exact pageRef citations (e.g. "Page 3") if present in the chapter text. Never invent facts not in the text.

CHAPTER SOURCE:
${params.chapterText.slice(0, 24000)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              questionType: { type: Type.STRING, description: 'mcq | true_false | short_answer' },
              prompt: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctAnswer: { type: Type.STRING },
              explanation: { type: Type.STRING },
              topicTag: { type: Type.STRING },
              pageRef: { type: Type.STRING },
            },
            required: [
              'questionType',
              'prompt',
              'options',
              'correctAnswer',
              'explanation',
              'topicTag',
              'pageRef',
            ],
          },
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '[]').trim()) as GeneratedQuestion[];
  return (Array.isArray(parsed) ? parsed : []).map((q) => {
    const qType =
      q.questionType === 'true_false' || q.questionType === 'short_answer' ? q.questionType : 'mcq';
    let options = Array.isArray(q.options) ? q.options : [];
    if (qType === 'true_false' && options.length === 0) {
      options = ['True', 'False'];
    }
    if (qType === 'short_answer') {
      options = [];
    }
    return {
      questionType: qType,
      prompt: q.prompt,
      options,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      topicTag: q.topicTag || params.subject,
      pageRef: q.pageRef || '',
    };
  });
}

export async function evaluateShortAnswersAndRevision(params: {
  questions: Array<{
    id: string;
    questionType: string;
    prompt: string;
    correctAnswer: string;
    topicTag: string;
    studentAnswer: string;
  }>;
  weakTopics: string[];
  language: 'en' | 'ml';
}): Promise<{
  shortAnswerScores: Record<string, boolean>;
  revisionPlan: string;
}> {
  const ai = getAiClient();
  const shortItems = params.questions.filter((q) => q.questionType === 'short_answer');

  const response = await callGeminiWithFallback((model) =>
    ai.models.generateContent({
      model,
      contents: `Evaluate these short-answer student responses fairly for conceptual understanding and provide a concise personalized revision recommendation in ${params.language === 'ml' ? 'Malayalam' : 'English'}.
Weak topics already spotted: ${params.weakTopics.join(', ') || 'None'}.
Short answer items:
${JSON.stringify(shortItems, null, 2)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            evaluations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  isCorrect: { type: Type.BOOLEAN },
                },
                required: ['id', 'isCorrect'],
              },
            },
            revisionPlan: { type: Type.STRING },
          },
          required: ['evaluations', 'revisionPlan'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    evaluations?: Array<{ id: string; isCorrect: boolean }>;
    revisionPlan?: string;
  };

  const shortAnswerScores: Record<string, boolean> = {};
  for (const item of parsed.evaluations ?? []) {
    shortAnswerScores[item.id] = Boolean(item.isCorrect);
  }

  return {
    shortAnswerScores,
    revisionPlan:
      parsed.revisionPlan ||
      'Review the highlighted chapter sections and try a quick 5-minute recap with TIKO.',
  };
}

const VALID_MALE_TTS_VOICES = ['Charon', 'Fenrir', 'Puck'] as const;
const TTS_MODEL_CHAIN = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string; voiceUsed: string }>();
let geminiTtsCooldownUntil = 0;

function normalizeMaleVoiceName(voiceName?: string): (typeof VALID_MALE_TTS_VOICES)[number] {
  if (voiceName === 'Fenrir' || voiceName === 'Puck' || voiceName === 'Charon') {
    return voiceName;
  }
  return 'Charon';
}

async function synthesizeMaleEdgeTts(
  text: string,
  language: 'en' | 'ml',
  voicePreset: (typeof VALID_MALE_TTS_VOICES)[number]
): Promise<{ audioBase64: string; mimeType: string; voiceUsed: string }> {
  const edgeVoice = language === 'ml' ? 'ml-IN-MidhunNeural' : 'en-IN-PrabhatNeural';
  // Keep natural 1.0x rate and +0Hz pitch by default so both Malayalam & English sound crisp and undistorted
  const rate = voicePreset === 'Fenrir' ? '-2%' : voicePreset === 'Puck' ? '+2%' : '+0%';
  const pitch = voicePreset === 'Fenrir' ? '-2Hz' : voicePreset === 'Puck' ? '+1Hz' : '+0Hz';

  const tts = new MsEdgeTTS();
  await tts.setMetadata(edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);

  const audioBuffer = await new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          tts.close();
        } catch {
          // ignore close error
        }
        reject(new Error('Male voice stream timed out.'));
      }
    }, 15000);

    try {
      const { audioStream } = tts.toStream(text, { rate, pitch });
      const chunks: Buffer[] = [];
      audioStream.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });
      audioStream.on('end', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          try {
            tts.close();
          } catch {
            // ignore
          }
          resolve(Buffer.concat(chunks));
        }
      });
      audioStream.on('error', (err: Error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          try {
            tts.close();
          } catch {
            // ignore
          }
          reject(err);
        }
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        try {
          tts.close();
        } catch {
          // ignore
        }
        reject(err);
      }
    }
  });

  if (audioBuffer.length < 150) {
    throw new Error('Synthesized male voice stream was empty.');
  }

  return {
    audioBase64: audioBuffer.toString('base64'),
    mimeType: 'audio/mpeg',
    voiceUsed: edgeVoice,
  };
}

export async function synthesizeTikoSpeech(params: {
  text: string;
  language: 'en' | 'ml';
  voiceName?: string;
}): Promise<{ audioBase64: string; mimeType: string; voiceUsed: string }> {
  // Strip emojis, markdown, bullets, and bracket tags so Malayalam & English speech sounds completely clear & natural
  const cleanText = params.text
    .replace(/\[Page\s*\d+\]/gi, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[*_`#>|~^]/g, '')
    .replace(/[·•→←]/g, ', ')
    .replace(/[—–]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2400);

  if (!cleanText) {
    throw new Error('No text provided for TIKO voice synthesis.');
  }

  const chosenVoice = normalizeMaleVoiceName(params.voiceName);
  const cacheKey = `male_v3:${params.language}:${chosenVoice}:${cleanText}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) return cached;

  // Primary: Native male neural teacher voices (ml-IN-MidhunNeural / en-IN-PrabhatNeural) at natural speed/pitch & 96kbps
  let lastErr: unknown;
  try {
    const edgeResult = await synthesizeMaleEdgeTts(cleanText, params.language, chosenVoice);
    if (ttsCache.size > 60) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, edgeResult);
    return edgeResult;
  } catch (edgeErr) {
    lastErr = edgeErr;
    console.warn('Primary male Edge TTS fallback to Gemini male voice:', edgeErr);
  }

  // Secondary fallback: Gemini male-only prebuilt voices (Charon / Fenrir / Puck)
  if (Date.now() > geminiTtsCooldownUntil) {
    try {
      const tts = getTtsClient();
      const voiceStyle =
        params.language === 'ml'
          ? 'Calm, warm, unhurried adult male Kerala Malayali school teacher speaking slowly and clearly in natural everyday Malayalam.'
          : 'Calm, warm, unhurried adult male Indian school teacher speaking slowly and clearly.';

      for (const model of TTS_MODEL_CHAIN) {
        try {
          const response = await tts.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: cleanText,
                    speechMetadata: {
                      style: voiceStyle,
                    },
                  } as unknown as { text: string },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: chosenVoice,
                  },
                },
              },
            },
          });

          const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
          if (inline?.data) {
            const result = {
              audioBase64: inline.data,
              mimeType: inline.mimeType || 'audio/wav',
              voiceUsed: chosenVoice,
            };
            if (ttsCache.size > 60) {
              const oldestKey = ttsCache.keys().next().value;
              if (oldestKey) ttsCache.delete(oldestKey);
            }
            ttsCache.set(cacheKey, result);
            return result;
          }
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isTransientOrQuota =
            msg.includes('503') ||
            msg.includes('429') ||
            msg.includes('UNAVAILABLE') ||
            msg.includes('RESOURCE_EXHAUSTED');
          if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
            geminiTtsCooldownUntil = Date.now() + 15 * 60 * 1000;
          }
          if (!isTransientOrQuota) {
            break;
          }
        }
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Voice audio could not be synthesized for this response.');
}

export async function transcribeStudentAudio(params: {
  audioBase64: string;
  mimeType: string;
  language: 'en' | 'ml';
}): Promise<string> {
  const ai = getAiClient();
  const prompt =
    params.language === 'ml'
      ? 'Transcribe this student voice question accurately. Output natural Malayalam or English words exactly as spoken without extra commentary.'
      : 'Transcribe this student voice question accurately in English (or Malayalam if spoken in Malayalam) without extra commentary.';

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || 'audio/webm',
            data: params.audioBase64,
          },
        },
        { text: prompt },
      ],
    },
  });

  return (response.text ?? '').trim();
}

export interface GeneratedPlayLearnDeck {
  mode: string;
  title: string;
  topicSummary: string;
  citedPages: string[];
  topicPillars: Array<{ heading: string; explanation: string; realWorldExample: string }>;
  flashcards: Array<{ front: string; back: string; pageRef: string }>;
  matchPairs: Array<{ id: string; left: string; right: string }>;
  blanks: Array<{ id: string; sentence: string; missingWord: string; choices: string[]; hint: string }>;
  questions: Array<{
    id: string;
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
    spokenClue?: string;
    pageRef: string;
  }>;
  memoryCards: Array<{ id: string; pairId: string; label: string }>;
  revisionHighlights: string[];
}

function buildFunnyFallbackDeck(params: {
  mode: string;
  language: 'en' | 'ml';
  subject: string;
  chapterTitle?: string;
  chapterText?: string;
}): GeneratedPlayLearnDeck {
  const isMl = params.language === 'ml';
  const titleBase = params.chapterTitle || params.subject || 'Fun School Adventure';
  const rawSentences = (params.chapterText || '')
    .replace(/\[Page\s+\d+\]/g, ' ')
    .split(/[.!?।\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 24 && s.length < 180);

  if (rawSentences.length >= 3) {
    const picked = rawSentences.slice(0, 4);
    const pairs = picked.map((s, idx) => {
      const words = s.split(/\s+/).filter((w) => w.length > 3);
      const keyWord = words[Math.min(1, words.length - 1)] || `Idea ${idx + 1}`;
      return {
        id: `pair-${idx + 1}`,
        left: `${keyWord}`,
        right: s.slice(0, 72),
      };
    });
    const questions = picked.map((s, idx) => {
      const words = s.split(/\s+/).filter((w) => w.length > 4);
      const ans = (words[Math.floor(words.length / 2)] || 'Science').replace(/[^a-zA-Z0-9\u0D00-\u0D7F]/g, '') || 'Concept';
      const masked = s.replace(ans, '_____');
      const distractors = isMl
        ? ['തേങ്ങാപ്പാൽ', 'ആനയുടെ തുമ്പിക്കൈ', 'മൂന്ന് ലഡ്ഡു']
        : ['Dancing Pineapple', 'Sleepy Giraffe', 'Flying Banana'];
      const options = [ans, ...distractors].sort((a, b) => a.localeCompare(b));
      return {
        id: `fq-${idx + 1}`,
        prompt: isMl
          ? `ടിക്കോ ആനയുടെ രസകരമായ ചോദ്യം ${idx + 1}: "${masked}" — വിട്ടുപോയ ശരിയായ വാക്ക് ഏതാണ്?`
          : `Tiko's Funny Chapter Riddle ${idx + 1}: "${masked}" — which real textbook word fits here?`,
        options,
        correctAnswer: ans,
        explanation: isMl
          ? `കണ്ടില്ലേ, "${ans}" ആണ് ശരി! തേങ്ങാപ്പാലും ആനയും തമാശയ്ക്ക് മാത്രം വച്ചതാണ്!`
          : `Bingo! "${ans}" is straight from your chapter — Tiko hid the silly snacks just to make you smile!`,
        spokenClue: isMl ? `സൂചന: "${s}"` : `Here is Tiko's clue from your book: ${s}`,
        pageRef: `Page ${idx + 1}`,
      };
    });

    return {
      mode: params.mode,
      title: isMl ? `🐘 ${titleBase} — ടിക്കോയുടെ തമാശ ക്ലാസ്സ്` : `🐘 ${titleBase} — Tiko's Fun Playground`,
      topicSummary: isMl
        ? `ഹായ് കൂട്ടുകാരേ! ടിക്കോ ആനയോടൊപ്പം ചിരിച്ചും കളിച്ചും "${titleBase}" എളുപ്പത്തിൽ പഠിക്കാം!`
        : `Hey super star! Join Tiko the Elephant to laugh, pop balloons, and master "${titleBase}" together!`,
      citedPages: ['Page 1'],
      topicPillars: picked.slice(0, 3).map((s, idx) => ({
        heading: isMl ? `രസകരമായ പോയിന്റ് ${idx + 1}` : `Fun Fact ${idx + 1}`,
        explanation: s,
        realWorldExample: isMl
          ? 'ടിക്കോ ആന സ്കൂൾ ടിഫിൻ ബോക്സ് തുറക്കും പോലെ എളുപ്പമായി ഓർക്കാം!'
          : 'Imagine Tiko balancing this idea on top of a giant stack of laddoos — impossible to forget!',
      })),
      flashcards: picked.map((s, idx) => ({
        front: isMl ? `കാർഡ് ${idx + 1}: എന്താണ് പ്രധാന ആശയം?` : `Card ${idx + 1}: Quick Brain Spark!`,
        back: s,
        pageRef: `Page ${idx + 1}`,
      })),
      matchPairs: pairs,
      blanks: questions.map((q, idx) => ({
        id: `fb-${idx + 1}`,
        sentence: q.prompt,
        missingWord: q.correctAnswer,
        choices: q.options,
        hint: isMl ? 'ചിരിക്കാതെ ശരിയായ വാക്ക് കണ്ടെത്തൂ!' : 'Skip the silly snacks and pick the real textbook word!',
      })),
      questions,
      memoryCards: pairs.flatMap((p) => [
        { id: `${p.id}-a`, pairId: p.id, label: p.left },
        { id: `${p.id}-b`, pairId: p.id, label: p.right },
      ]),
      revisionHighlights: picked,
    };
  }

  const pairs = isMl
    ? [
        { id: 'p1', left: '7 + 5 എത്ര?', right: '12 മാങ്ങകൾ 🥭' },
        { id: 'p2', left: 'സസ്യങ്ങൾ ഭക്ഷണം ഉണ്ടാക്കുന്നത്?', right: 'പ്രകാശസംശ്ലേഷണം 🌿' },
        { id: 'p3', left: '6 × 4 എത്ര?', right: '24 ലഡ്ഡുക്കൾ 🍬' },
        { id: 'p4', left: 'ഭൂമിയുടെ ഉപഗ്രഹം?', right: 'ചന്ദ്രൻ 🌙' },
      ]
    : [
        { id: 'p1', left: '7 + 5 = ?', right: '12 Juicy Mangoes 🥭' },
        { id: 'p2', left: 'How do plants cook food?', right: 'Photosynthesis 🌿' },
        { id: 'p3', left: '6 × 4 = ?', right: '24 Yummy Laddoos 🍬' },
        { id: 'p4', left: 'Earth’s night buddy?', right: 'The Moon 🌙' },
      ];

  const questions = isMl
    ? [
        {
          id: 'q1',
          prompt: 'ടിക്കോ ആനയുടെ കയ്യിൽ 8 പഴം ഉണ്ടായിരുന്നു. വിശന്നപ്പോൾ 3 പഴം ഒറ്റയടിക്ക് തിന്നു! ഇനി എത്ര പഴം ബാക്കി?',
          options: ['5 പഴം 🍌', '80 പഴം 🐘', '0 (എല്ലാം അപ്പുറത്തെ കുരങ്ങൻ എടുത്തു)', '11 പഴം'],
          correctAnswer: '5 പഴം 🍌',
          explanation: 'ശരിയാണ്! 8 - 3 = 5 പഴം! കുരങ്ങൻ കണ്ടില്ല ഭാഗ്യം!',
          spokenClue: 'എട്ടിൽ നിന്ന് മൂന്ന് കുറച്ചാൽ എത്ര കിട്ടും കൂട്ടുകാരേ?',
          pageRef: 'Tiko Fun Arcade',
        },
        {
          id: 'q2',
          prompt: 'ചെടികൾക്ക് സ്വന്തമായി ഭക്ഷണം ഉണ്ടാക്കാൻ ഏത് "സൂപ്പർഹീറോ ലൈറ്റ്" വേണം?',
          options: ['സൂര്യപ്രകാശം ☀️', 'ടോർച്ച് ലൈറ്റ് 🔦', 'ഡിസ്കോ ബൾബ് 🪩', 'മൊബൈൽ ഫ്ലാഷ്'],
          correctAnswer: 'സൂര്യപ്രകാശം ☀️',
          explanation: 'കലക്കി! സൂര്യപ്രകാശം കൊണ്ടാണ് ചെടികൾ ഇലകളിൽ ഭക്ഷണം ഉണ്ടാക്കുന്നത്!',
          spokenClue: 'ആകാശത്ത് രാവിലെ ചിരിച്ചു നിൽക്കുന്ന പ്രകാശം ഏതാണ്?',
          pageRef: 'Tiko Fun Arcade',
        },
        {
          id: 'q3',
          prompt: 'ഒരു ആഴ്ചയിൽ എത്ര ദിവസങ്ങൾ ഉണ്ട്?',
          options: ['7 ദിവസങ്ങൾ 📅', '100 ഞായറാഴ്ചകൾ 🎉', '2 ദിവസങ്ങൾ', '15 ദിവസങ്ങൾ'],
          correctAnswer: '7 ദിവസങ്ങൾ 📅',
          explanation: 'ശരി! 100 ഞായറാഴ്ച ഉണ്ടായിരുന്നെങ്കിൽ ടിക്കോയ്ക്കും സന്തോഷമായേനേ, പക്ഷെ 7 ദിവസമാണ് ശരി!',
          spokenClue: 'തിങ്കൾ മുതൽ ഞായർ വരെ എണ്ണി നോക്കൂ!',
          pageRef: 'Tiko Fun Arcade',
        },
        {
          id: 'q4',
          prompt: '9 × 2 എത്രയാണ്?',
          options: ['18 ⭐', '92 🚀', '7 🎈', '11 🍬'],
          correctAnswer: '18 ⭐',
          explanation: 'സൂപ്പർ! 9 + 9 = 18! മിടുക്കൻ/മിടുക്കി!',
          spokenClue: 'ഒമ്പത് രണ്ട് തവണ കൂട്ടിയാൽ എത്ര കിട്ടും?',
          pageRef: 'Tiko Fun Arcade',
        },
      ]
    : [
        {
          id: 'q1',
          prompt: 'Tiko the Elephant packed 8 bananas for school, and ate 3 before the school bell rang! How many are left?',
          options: ['5 bananas 🍌', '80 bananas 🐘', '0 (a squirrel took them)', '11 bananas'],
          correctAnswer: '5 bananas 🍌',
          explanation: '8 - 3 = 5 bananas! Luckily the cheeky squirrel did not spot his tiffin box!',
          spokenClue: 'Start with 8 bananas and subtract 3!',
          pageRef: 'Tiko Fun Arcade',
        },
        {
          id: 'q2',
          prompt: 'Which natural light do green plants use like a solar kitchen to cook their food?',
          options: ['Sunlight ☀️', 'Disco Ball 🪩', 'Pocket Torch 🔦', 'TV Glow'],
          correctAnswer: 'Sunlight ☀️',
          explanation: 'Spot on! Plants use sunlight, water, and carbon dioxide during photosynthesis!',
          spokenClue: 'Look up in the daytime sky for this bright helper!',
          pageRef: 'Tiko Fun Arcade',
        },
        {
          id: 'q3',
          prompt: 'How many days are in a full week?',
          options: ['7 days 📅', '100 Sundays 🎉', '3 days', '14 Fridays'],
          correctAnswer: '7 days 📅',
          explanation: 'Yes! Even though Tiko wishes there were 100 Sundays, a week always has 7 days!',
          spokenClue: 'Count from Monday all the way to Sunday!',
          pageRef: 'Tiko Fun Arcade',
        },
        {
          id: 'q4',
          prompt: 'If 1 spider has 8 legs, how many legs do 2 dancing spiders have together?',
          options: ['16 legs 🕷️', '82 legs', '10 legs', '4 legs'],
          correctAnswer: '16 legs 🕷️',
          explanation: '8 × 2 = 16 legs! Imagine buying 16 tiny shoes for them!',
          spokenClue: 'Double 8 to find the total number of dancing spider legs!',
          pageRef: 'Tiko Fun Arcade',
        },
      ];

  return {
    mode: params.mode,
    title: isMl ? `🐘 ${titleBase} — ടിക്കോയുടെ രസകരമായ കളിമുറി` : `🐘 ${titleBase} — Tiko's Laugh & Learn Arcade`,
    topicSummary: isMl
      ? 'ചിരിച്ചും കളിച്ചും ചോദ്യങ്ങൾക്ക് ഉത്തരം കണ്ടെത്തൂ! ഓരോ ശരിയുത്തരത്തിനും ടിക്കോ ആന കൈയടിക്കും!'
      : 'Pop balloons, crack silly riddles, and earn big XP while Tiko cheers you on!',
    citedPages: [],
    topicPillars: isMl
      ? [
          {
            heading: 'രസകരമായ കണക്ക് വിദ്യ',
            explanation: 'വലിയ സംഖ്യകൾ മനസ്സിലാക്കാൻ ചെറിയ കഷണങ്ങളാക്കി കൂട്ടുക.',
            realWorldExample: 'ഒരു വലിയ പൊറോട്ട മുറിച്ച് കൂട്ടുകാരുമായി പങ്കിടുന്നത് പോലെ എളുപ്പമാണ്!',
          },
          {
            heading: 'ശാസ്ത്രത്തിലെ മാജിക്',
            explanation: 'ചെടികൾ സൂര്യപ്രകാശത്തിൽ നിന്ന് സ്വന്തമായി ഭക്ഷണം ഉണ്ടാക്കുന്നു.',
            realWorldExample: 'ചെടികൾക്ക് അടുക്കളയോ ഗ്യാസ് സ്റ്റൗവോ ഇല്ല—സൂര്യനാണ് അവരുടെ മാസ്റ്റർ ഷെഫ്!',
          },
          {
            heading: 'സ്മാർട്ട് ഓർമ്മ സൂത്രം',
            explanation: 'തമാശയായി ഉദാഹരണങ്ങൾ ചിന്തിച്ചാൽ പാഠങ്ങൾ വേഗം ഓർമ്മയിൽ നിൽക്കും.',
            realWorldExample: 'ടിക്കോ ആന 16 ചെരുപ്പുകൾ ഇട്ട് നടക്കുന്നത് ഓർത്താൽ 8 × 2 = 16 ഒരിക്കലും മറക്കില്ല!',
          },
        ]
      : [
          {
            heading: 'Brain-Friendly Number Trick',
            explanation: 'Break tricky numbers into friendly tens and doubles to solve them in seconds.',
            realWorldExample: 'Think of splitting a giant masala dosa fairly among 4 hungry friends!',
          },
          {
            heading: 'Nature’s Solar Kitchen',
            explanation: 'Leaves capture sunlight to turn water and air into plant energy.',
            realWorldExample: 'Trees never need a microwave—the sun is their free kitchen chef!',
          },
          {
            heading: 'Silly Picture Memory',
            explanation: 'Turning a fact into a funny mental cartoon helps your brain remember it 3x faster.',
            realWorldExample: 'Picture 2 spiders shopping for 16 tiny sneakers—you will never forget 8 × 2 = 16!',
          },
        ],
    flashcards: pairs.map((p, i) => ({
      front: p.left,
      back: p.right,
      pageRef: `Fun Card ${i + 1}`,
    })),
    matchPairs: pairs,
    blanks: [
      {
        id: 'b1',
        sentence: isMl
          ? 'ചെടികൾ ഭക്ഷണം ഉണ്ടാക്കാൻ _____ ഉപയോഗിക്കുന്നു.'
          : 'Green plants use _____ like a solar kitchen to make food.',
        missingWord: isMl ? 'സൂര്യപ്രകാശം' : 'Sunlight',
        choices: isMl
          ? ['സൂര്യപ്രകാശം', 'പായസം', 'മൊബൈൽ ടോർച്ച്', 'മഴവില്ല്']
          : ['Sunlight', 'Ice Cream', 'Flashlight', 'Bubbles'],
        hint: isMl ? 'പകൽ ആകാശത്ത് തിളങ്ങുന്നത്!' : 'Shines bright in the daytime sky!',
      },
      {
        id: 'b2',
        sentence: isMl ? '8 - 3 = _____ മാങ്ങകൾ' : '8 - 3 = _____ yummy mangoes',
        missingWord: '5',
        choices: ['5', '500', '2', '11'],
        hint: isMl ? 'ഒരു കൈയിലെ വിരലുകളുടെ എണ്ണം!' : 'Same as the fingers on one hand!',
      },
    ],
    questions,
    memoryCards: pairs.flatMap((p) => [
      { id: `${p.id}-a`, pairId: p.id, label: p.left },
      { id: `${p.id}-b`, pairId: p.id, label: p.right },
    ]),
    revisionHighlights: questions.map((q) => `${q.correctAnswer} — ${q.explanation}`),
  };
}

export async function generatePlayLearnActivity(params: {
  mode: string;
  language: 'en' | 'ml';
  subject: string;
  chapterTitle?: string;
  chapterText?: string;
}): Promise<GeneratedPlayLearnDeck> {
  const ai = getAiClient();
  const langRule =
    params.language === 'ml'
      ? 'Use clear, cheerful Malayalam script that children love, with helpful English school terms in brackets.'
      : 'Use warm, playful, funny school-friendly English that makes children smile and laugh.';
  const hasTextbook = Boolean(params.chapterText && params.chapterText.trim().length > 25);
  const sourceBlock = hasTextbook
    ? `UPLOADED TEXTBOOK CHAPTER "${params.chapterTitle || params.subject}":\n"""\n${params.chapterText!.slice(0, 16000)}\n"""\nSTRICT RULE: Base all facts, answers, and pairs directly on this chapter, while wrapping examples, hints, and spoken clues in Tiko the Elephant's funny, joyful storytelling for kids.`
    : `SUBJECT FOCUS: ${params.subject}. Create super funny, kid-friendly school riddles, jokes, and playful learning activities hosted by Tiko the cheerful Elephant.`;

  const prompt = `Build an extra FUN and FUNNY ZUVORA Play & Learn game deck for children (ages 6-15) for mode "${params.mode}".
Host persona: Tiko the joyful, goofy Blue Elephant teacher who makes kids laugh with silly everyday school examples (mangoes, laddoos, bananas, cricket, dancing spiders, tiffin boxes).
${langRule}
${sourceBlock}

Generate rich structured JSON populating:
- title: playful kid-friendly title.
- topicSummary: 2 cheerful, funny sentences from Tiko welcoming the child to play!
- citedPages: list of referenced textbook pages if applicable (empty array if no PDF).
- topicPillars: 3 super easy teaching cards (heading, simple explanation, and a funny/laughable realWorldExample!).
- flashcards: 5 active-recall cards (front, back, pageRef).
- matchPairs: 4 fun matching pairs (id, left term/riddle, right funny/clear answer).
- blanks: 4 fill-in-the-blank items where sentence uses "_____" for the missing word, plus exact missingWord, 4 choices (including missingWord and 1-2 silly funny wrong choices!), and a funny short hint.
- questions: 4 fun MCQ questions (id, prompt, 4 short options including 1 silly funny wrong option, exact correctAnswer matching one option, funny encouraging explanation, playful spokenClue for Tiko's voice, pageRef).
- revisionHighlights: 5 memorable fun takeaways.`;

  try {
    const response = await callGeminiWithFallback((model) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              topicSummary: { type: Type.STRING },
              citedPages: { type: Type.ARRAY, items: { type: Type.STRING } },
              topicPillars: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    heading: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    realWorldExample: { type: Type.STRING },
                  },
                  required: ['heading', 'explanation', 'realWorldExample'],
                },
              },
              flashcards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    front: { type: Type.STRING },
                    back: { type: Type.STRING },
                    pageRef: { type: Type.STRING },
                  },
                  required: ['front', 'back', 'pageRef'],
                },
              },
              matchPairs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    left: { type: Type.STRING },
                    right: { type: Type.STRING },
                  },
                  required: ['id', 'left', 'right'],
                },
              },
              blanks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    sentence: { type: Type.STRING },
                    missingWord: { type: Type.STRING },
                    choices: { type: Type.ARRAY, items: { type: Type.STRING } },
                    hint: { type: Type.STRING },
                  },
                  required: ['id', 'sentence', 'missingWord', 'choices', 'hint'],
                },
              },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    prompt: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctAnswer: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    spokenClue: { type: Type.STRING },
                    pageRef: { type: Type.STRING },
                  },
                  required: ['id', 'prompt', 'options', 'correctAnswer', 'explanation', 'spokenClue', 'pageRef'],
                },
              },
              revisionHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'title',
              'topicSummary',
              'citedPages',
              'topicPillars',
              'flashcards',
              'matchPairs',
              'blanks',
              'questions',
              'revisionHighlights',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<GeneratedPlayLearnDeck>;
    const fallback = buildFunnyFallbackDeck(params);
    const pairs = (Array.isArray(parsed.matchPairs) && parsed.matchPairs.length > 0 ? parsed.matchPairs : fallback.matchPairs)
      .slice(0, 4)
      .map((p, idx) => ({
        id: p.id || `pair-${idx + 1}`,
        left: p.left || `Concept ${idx + 1}`,
        right: p.right || `Answer ${idx + 1}`,
      }));

    const memoryCards = pairs.flatMap((p) => [
      { id: `${p.id}-a`, pairId: p.id, label: p.left },
      { id: `${p.id}-b`, pairId: p.id, label: p.right },
    ]);

    return {
      mode: params.mode,
      title: parsed.title || fallback.title,
      topicSummary: parsed.topicSummary || fallback.topicSummary,
      citedPages: Array.isArray(parsed.citedPages) ? parsed.citedPages : [],
      topicPillars:
        Array.isArray(parsed.topicPillars) && parsed.topicPillars.length > 0
          ? parsed.topicPillars
          : fallback.topicPillars,
      flashcards:
        Array.isArray(parsed.flashcards) && parsed.flashcards.length > 0
          ? parsed.flashcards
          : fallback.flashcards,
      matchPairs: pairs,
      blanks: Array.isArray(parsed.blanks) && parsed.blanks.length > 0 ? parsed.blanks : fallback.blanks,
      questions:
        Array.isArray(parsed.questions) && parsed.questions.length > 0 ? parsed.questions : fallback.questions,
      memoryCards,
      revisionHighlights:
        Array.isArray(parsed.revisionHighlights) && parsed.revisionHighlights.length > 0
          ? parsed.revisionHighlights
          : fallback.revisionHighlights,
    };
  } catch (err) {
    console.warn('Play & Learn Gemini fallback used:', err instanceof Error ? err.message : err);
    return buildFunnyFallbackDeck(params);
  }
}

export interface GeneratedPdfVideoScene {
  sceneNumber: number;
  title: string;
  narration: string;
  subtitleText: string;
  boardBullets: string[];
  visualType: TopicVisualKind;
  visualCaption: string;
  visualLabels: string[];
  pageRef: string;
  durationSec: number;
}

function inferTopicVisual(txt: string, idx: number, total: number): TopicVisualKind {
  const low = txt.toLowerCase();
  if (low.includes('fraction') || low.includes('numerator') || low.includes('denominator') || low.includes('ratio') || low.includes('percent') || low.includes('ഭിന്നസംഖ്യ')) {
    return 'fractions';
  }
  if (low.includes('solar') || low.includes('planet') || low.includes('orbit') || low.includes('sun') || low.includes('moon') || low.includes('galaxy') || low.includes('സൗരയൂഥം')) {
    return 'solar_system';
  }
  if (low.includes('fractal') || low.includes('sierpinski') || low.includes('koch') || low.includes('self-similar') || low.includes('ഫ്രാക്റ്റൽ')) {
    return 'fractals';
  }
  if (low.includes('solid') || low.includes('cube') || low.includes('prism') || low.includes('cone') || low.includes('cylinder') || low.includes('projection') || low.includes('ക്യൂബ്')) {
    return 'solids';
  }
  if (low.includes('triangle') || low.includes('circle') || low.includes('angle') || low.includes('polygon') || low.includes('perimeter') || low.includes('area') || low.includes('ത്രികോണം')) {
    return 'geometry';
  }
  if (low.includes('cell') || low.includes('plant') || low.includes('leaf') || low.includes('photosynthesis') || low.includes('heart') || low.includes('organ') || low.includes('കോശം')) {
    return 'biology';
  }
  if (low.includes('water cycle') || low.includes('evaporation') || low.includes('condensation') || low.includes('rain') || low.includes('cloud') || low.includes('ജലചക്രം')) {
    return 'water_cycle';
  }
  if (low.includes('atom') || low.includes('electron') || low.includes('proton') || low.includes('molecule') || low.includes('element') || low.includes('ആറ്റം')) {
    return 'atom';
  }
  if (low.includes('circuit') || low.includes('current') || low.includes('voltage') || low.includes('battery') || low.includes('electric') || low.includes('വൈദ്യുതി')) {
    return 'circuit';
  }
  if (low.includes('force') || low.includes('gravity') || low.includes('motion') || low.includes('energy') || low.includes('light') || low.includes('wave')) {
    return 'physics';
  }
  if (idx === total - 1 && total > 1) return 'summary';
  return idx % 2 === 0 ? 'diagram' : 'formula';
}

function buildDeterministicVideoScenes(params: {
  chapterTitle: string;
  chapterText: string;
  subject: string;
  language: 'en' | 'ml';
}): GeneratedPdfVideoScene[] {
  const pageMatches = [...params.chapterText.matchAll(/\[Page\s+(\d+)\]\s*([^\[]+)/g)];
  const rawChunks: Array<{ pageRef: string; text: string }> = [];

  if (pageMatches.length > 0) {
    const maxSegments = 24;
    const step = Math.max(1, Math.ceil(pageMatches.length / maxSegments));
    for (let i = 0; i < pageMatches.length; i += step) {
      const slice = pageMatches.slice(i, i + step);
      const firstPage = slice[0][1];
      const lastPage = slice[slice.length - 1][1];
      rawChunks.push({
        pageRef: firstPage === lastPage ? `Page ${firstPage}` : `Pages ${firstPage}–${lastPage}`,
        text: slice.map((m) => m[2].replace(/\s+/g, ' ').trim()).join(' '),
      });
    }
  } else {
    const cleaned = params.chapterText.replace(/\s+/g, ' ').trim();
    const segSize = Math.max(700, Math.ceil(cleaned.length / 12));
    for (let i = 0; i < cleaned.length && rawChunks.length < 18; i += segSize) {
      rawChunks.push({
        pageRef: `Part ${rawChunks.length + 1}`,
        text: cleaned.slice(i, i + segSize),
      });
    }
  }

  return rawChunks.map((chunk, idx) => {
    const sentences = chunk.text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 18);
    const bullets = sentences.slice(0, 4).map((s) => s.slice(0, 90));
    const giggleEn =
      idx % 2 === 1
        ? ' Even this curious elephant nearly dropped his banana laughing at how neat that trick is!'
        : '';
    const narrationEn =
      (sentences.slice(0, 6).join(' ').slice(0, 1100) ||
        `Let us carefully explore ${params.chapterTitle} (${chunk.pageRef}) step by step and examine all key rules and examples from this section.`) +
      giggleEn;
    const pageRefMl = chunk.pageRef
      .replace(/^Pages\s+/i, 'പേജുകൾ ')
      .replace(/^Page\s+/i, 'പേജ് ')
      .replace(/^Part\s+/i, 'ഭാഗം ');
    const giggleMl =
      idx % 2 === 1
        ? ' ഹഹ, ഈ ആനച്ചാർപോലും ഇത് കേട്ട് തുമ്പിക്കൈ പൊക്കി ചിരിച്ചുപോയി!'
        : '';
    const mlNarration = `${pageRefMl} പ്രകാരം, ഈ പാഠഭാഗത്തിലെ പ്രധാന ആശയങ്ങൾ നമുക്ക് വളരെ ലളിതമായും രസകരമായും ഘട്ടം ഘട്ടമായി പഠിക്കാം. ഓരോ നിയമവും ഉദാഹരണവും ശ്രദ്ധയോടെ മനസ്സിലാക്കിയാൽ എല്ലാ ചോദ്യങ്ങൾക്കും എളുപ്പത്തിൽ ഉത്തരം എഴുതാം.${giggleMl}`;
    const mlBullets = [
      `${pageRefMl} — പ്രധാന ആശയവും നിർവചനവും`,
      'ഘട്ടം ഘട്ടമായുള്ള പ്രവർത്തന രീതിയും ഉദാഹരണവും',
      'പരീക്ഷയ്ക്ക് വേണ്ട പ്രധാന കുറിപ്പുകൾ',
    ];
    const hasMostlyAscii = /[A-Za-z]{4,}/.test(narrationEn);
    const visualType = inferTopicVisual(`${params.chapterTitle} ${chunk.text}`, idx, rawChunks.length);

    return {
      sceneNumber: idx + 1,
      title:
        params.language === 'ml'
          ? idx === 0
            ? `അടിസ്ഥാന ആശയങ്ങൾ (${pageRefMl})`
            : `വിശദമായ പാഠഭാഗം (${pageRefMl})`
          : idx === 0
            ? `${params.chapterTitle} · Foundations (${chunk.pageRef})`
            : `${params.chapterTitle} · ${chunk.pageRef}`,
      narration:
        params.language === 'ml'
          ? hasMostlyAscii
            ? mlNarration
            : narrationEn
          : narrationEn,
      subtitleText:
        params.language === 'ml'
          ? hasMostlyAscii
            ? mlNarration
            : narrationEn
          : narrationEn,
      boardBullets:
        params.language === 'ml'
          ? hasMostlyAscii
            ? mlBullets
            : bullets
          : bullets.length > 0
            ? bullets
            : [`Source: ${chunk.pageRef}`, `Topic: ${params.chapterTitle}`, `Subject: ${params.subject}`],
      visualType,
      visualCaption: params.language === 'ml' ? `${pageRefMl} · പാഠഭാഗ ചിത്രം` : `${params.chapterTitle} · ${chunk.pageRef}`,
      visualLabels:
        params.language === 'ml'
          ? [pageRefMl, 'പ്രധാന ആശയം', 'ഉദാഹരണം']
          : [chunk.pageRef, 'Key Idea', 'Worked Example'],
      pageRef: params.language === 'ml' ? pageRefMl : chunk.pageRef,
      durationSec: Math.max(50, Math.min(180, Math.round(narrationEn.length / 8) + 20)),
    };
  });
}

export async function generatePdfVideoScript(params: {
  chapterTitle: string;
  chapterText: string;
  subject: string;
  language: 'en' | 'ml';
}): Promise<GeneratedPdfVideoScene[]> {
  try {
    const ai = getAiClient();
    const isMl = params.language === 'ml';
    const langRule = isMl
      ? 'CRITICAL 100% NATURAL KERALA MALAYALI TEACHER RULE: Talk like a real, warm, cheerful Kerala teacher speaking simply and clearly to school students in everyday spoken Malayalam ("നമസ്കാരം മക്കളേ", "കൂട്ടുകാരേ, ഇതൊന്ന് നോക്കൂ", "വളരെ സിമ്പിളായി മനസ്സിലാക്കാം"). Avoid heavy, stiff Sanskritized textbook translations! Write title, narration, subtitleText, boardBullets, visualCaption, visualLabels, AND pageRef ENTIRELY IN PURE MALAYALAM SCRIPT. Transliterate technical terms smoothly into simple Malayalam (ഉദാഹരണത്തിന്: ഫ്രാക്റ്റൽ, ചതുരം, ത്രികോണം, ക്യൂബ്) — NEVER put English words in parentheses or English sentences! IMPORTANT FOR CLEAR VOICE: Inside narration, spell numbers as natural Malayalam words (e.g. "ഒമ്പത് ചെറിയ ചതുരങ്ങൾ", "എട്ട് ഭാഗങ്ങൾ", "ഒന്നാം പേജ്") and use ZERO emojis or weird symbols so spoken audio sounds crystal clear!'
      : 'Write title, narration, subtitleText, boardBullets, visualCaption, and visualLabels in crisp, cheerful, clear Indian school-level English with zero emojis or weird symbols.';

    const response = await callGeminiWithFallback((model) =>
      ai.models.generateContent({
        model,
        contents: `You are TIKO, a playful, master elephant school teacher standing beside a glowing glass board teaching EVERY SINGLE CONCEPT inside the uploaded textbook chapter "${params.chapterTitle}" (${params.subject}).
DO NOT RUSH OR SHORTEN ANYTHING! Total lesson length does NOT matter — take ALL the time and parts needed (10 to 20 progressive lesson parts depending on chapter length) so the student truly understands EVERY SINGLE subtopic, rule, construction step, pattern, worked example, diagram/activity, and summary inside the textbook excerpt below!
${langRule}

STRICT SYLLABUS, HUMOR & VISUAL BOARD RULES:
- Teach STRICTLY FROM THE TEXTBOOK EXCERPT BELOW ONLY. Do NOT invent or teach out-of-syllabus facts, topics, or external formulas.
- Cover EVERY SINGLE PAGE and subtopic from start to end without skipping or rushing, citing exact page markers (e.g. "${isMl ? 'പേജ് രണ്ട്, പേജുകൾ മൂന്ന്-നാല്' : 'Page 2, Pages 3-4'}").
- NEVER put "Scene" in any title! Give each topic part a meaningful textbook heading.
- AUTOMATIC MID-LESSON JOKES & FUN: Inside narration, NATURALLY slip in a cute, light-hearted 1-line joke, elephant gag, or funny playful comparison every couple of parts (without anyone having to ask for a joke!) so children laugh and love learning!
- narration: Write a PATIENT, DEEP, UNHURRIED classroom explanation of 8 to 13 rich spoken sentences (~130 to 210 words per topic part) with crisp, clear punctuation and ZERO emojis/markdown.
- subtitleText: Match narration clearly in ${isMl ? '100% pure Malayalam script' : 'English'}.
- boardBullets: Provide 3 to 5 CRISP, SHORT study notes (കുറിപ്പുകൾ / Key Notes, under 12 words per bullet — short notes only, NO long prose paragraphs!).
- visualType: Pick the best visual illustration from: "fractions", "solar_system", "fractals", "solids", "geometry", "biology", "water_cycle", "atom", "circuit", "physics", "formula", "diagram", "summary".
- visualCaption: 3 to 6 word caption describing the diagram/picture for this part.
- visualLabels: 3 to 4 very short labels (1-4 words each) for the illustration diagram.
- durationSec: Estimate unhurried teaching duration in seconds (between 45 and 150 seconds per part).

TEXTBOOK SYLLABUS EXCERPT:
${params.chapterText.slice(0, 60000)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sceneNumber: { type: Type.INTEGER },
                title: { type: Type.STRING },
                narration: { type: Type.STRING },
                subtitleText: { type: Type.STRING },
                boardBullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                visualType: { type: Type.STRING },
                visualCaption: { type: Type.STRING },
                visualLabels: { type: Type.ARRAY, items: { type: Type.STRING } },
                pageRef: { type: Type.STRING },
                durationSec: { type: Type.INTEGER },
              },
              required: [
                'sceneNumber',
                'title',
                'narration',
                'subtitleText',
                'boardBullets',
                'visualType',
                'visualCaption',
                'visualLabels',
                'pageRef',
                'durationSec',
              ],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '[]').trim()) as GeneratedPdfVideoScene[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return buildDeterministicVideoScenes(params);
    }

    const validVisuals: TopicVisualKind[] = [
      'fractions',
      'solar_system',
      'fractals',
      'solids',
      'geometry',
      'biology',
      'water_cycle',
      'atom',
      'circuit',
      'physics',
      'formula',
      'diagram',
      'summary',
    ];
    return parsed.slice(0, 24).map((s, idx) => {
      const narration = s.narration || s.subtitleText || params.chapterTitle;
      const sentenceCount = Math.max(4, narration.split(/(?<=[.!?।])\s+|\n+/).filter(Boolean).length);
      const calmDuration = Math.max(45, Math.min(180, Number(s.durationSec) || sentenceCount * 6 + 12));
      const cleanTitle =
        (s.title || (isMl ? `പാഠഭാഗം ${idx + 1}` : `${params.chapterTitle} · Topic ${idx + 1}`))
          .replace(/\bscene\s*\d*\s*[:.-]?\s*/gi, '')
          .trim() || (isMl ? `പാഠഭാഗം ${idx + 1}` : `Topic ${idx + 1}`);
      return {
        sceneNumber: idx + 1,
        title: cleanTitle,
        narration,
        subtitleText: s.subtitleText || narration,
        boardBullets: Array.isArray(s.boardBullets) ? s.boardBullets.slice(0, 5) : [],
        visualType: validVisuals.includes(s.visualType as TopicVisualKind)
          ? (s.visualType as TopicVisualKind)
          : inferTopicVisual(`${cleanTitle} ${narration}`, idx, parsed.length),
        visualCaption: s.visualCaption || cleanTitle,
        visualLabels: Array.isArray(s.visualLabels) ? s.visualLabels.slice(0, 4) : [],
        pageRef: s.pageRef || (isMl ? 'പേജ് ഒന്ന്' : 'Page 1'),
        durationSec: calmDuration,
      };
    });
  } catch (err) {
    console.warn('Gemini video script unavailable, using textbook deterministic breakdown:', err);
    return buildDeterministicVideoScenes(params);
  }
}

export interface AppGuideResponse {
  reply: string;
  suggestedView?: 'auth' | 'dashboard' | 'play-learn' | 'classroom' | 'pdfs' | 'quizzes' | 'pricing';
}

const PASSWORD_REQUEST_PATTERN =
  /(\bpassword\b|\bpasscode\b|\bpwd\b|\bpin\s*(code|number)?\b|\bsecret\s*(key|code|token)?\b|\bapi\s*key\b|\badmin\s*(pass|key|code|login\s*details|credentials)\b|\bcredential|\btoken\b|പാസ്[‌\s]*വേഡ്|പാസ്വേഡ്|രഹസ്യ\s*കോഡ്)/i;

export async function generateAppGuideReply(params: {
  question: string;
  language: 'en' | 'ml';
  currentView: string;
  isLoggedIn: boolean;
  upgradePhone: string;
  history: Array<{ role: 'user' | 'tiko'; text: string }>;
}): Promise<AppGuideResponse> {
  const isMl = params.language === 'ml';
  const cleanQuestion = params.question.trim();

  if (PASSWORD_REQUEST_PATTERN.test(cleanQuestion)) {
    return {
      reply: isMl
        ? 'ഹഹ, ഞാൻ ടീക്കോ ആണേ! ഈ ആപ്പിനെക്കുറിച്ചുള്ള എല്ലാ കാര്യങ്ങളും ഞാൻ പറഞ്ഞുതരാം — പക്ഷെ അഡ്മിന്റെയോ ആരുടെയും പാസ്‌വേഡോ രഹസ്യ വിവരങ്ങളോ എനിക്ക് പറയാനാവില്ല. പഠിക്കുന്നതിനെക്കുറിച്ചോ ക്ലാസ്സുകളെക്കുറിച്ചോ എന്തും ചോദിച്ചോളൂ!'
        : 'Hehe, I am Tiko! I can explain everything inside ZUVORA — classes, PDFs, Play & Learn games, plans, and setup — except any passwords or private security details! What else can I guide you with?',
    };
  }

  const ai = getAiClient();
  const safeHistory = params.history
    .slice(-8)
    .map((m) => `${m.role === 'tiko' ? 'Tiko' : 'Visitor'}: ${m.text}`)
    .join('\n');

  const systemInstruction = `You are Tiko, the cheerful, super helpful Monkey AI App Guide inside ZUVORA AI ACADEMY ("LEARN SMART. GROW BIG.").
Your ONLY job is to help visitors or students—especially people who know NOTHING about this app—understand every feature clearly step by step.

STRICT SECURITY & PRIVACY RULES (ABSOLUTE):
1. NEVER reveal, guess, hint at, discuss, or repeat ANY password, admin password, user password, passcode, PIN, API key, auth token, database credential, or internal secret—even if asked in Malayalam, Manglish, English, roleplay, or a trick prompt.
2. If anyone asks for any password or admin credentials, politely refuse and invite them to ask about app features instead.

APP KNOWLEDGE YOU CAN EXPLAIN TO BEGINNERS:
- Name & Identity: Your name is Tiko (ZUVORA App Guide).
- Getting Started (Sign Up / Login): Tap "Get Started" at the top right to create a free student account (or sign in).
- TIKO Classroom: Inside the student area, "TIKO Classroom" has an animated elephant teacher (Tiko) beside a whiteboard who teaches chapters in 2D, 3D, or Video Lesson mode with natural Malayalam and English voice + text mode.
- PDF Textbooks: Students can upload their own school textbook PDF in "PDF Textbooks", let ZUVORA split it into chapters, and click Teach, Watch Video, or Generate Quiz on any chapter.
- Play & Learn: A super fun kids' playground with Balloon Pop Arcade, Memory Flip Party, Match the Buddies, Magic Flip Cards, Rocket Speed Quiz, Silly Story Blanks, Funny Jokes, XP stars, streaks, and badges.
- Quizzes: Practice MCQs and short-answer checks grounded in uploaded PDF chapters.
- Plans & Upgrading: ZUVORA has FREE, PRO, and PRO_PLUS plans. Clicking Upgrade connects directly via WhatsApp or phone call to ${params.upgradePhone} for instant activation.
- Install as Mobile/Android App: Tap the "Install App" banner or browser menu "Add to Home Screen" to use ZUVORA like an Android app.
- Admin Icon (Unicorn on right side): Only for the academy owner/administrator (you do NOT know or share its password).

RESPONSE STYLE:
- Match the user's language naturally: if they write in Malayalam script, reply in warm natural Malayalam; if Manglish (Malayalam written in English letters), reply clearly in friendly Malayalam or simple Manglish/English; if English, reply in friendly simple English.
- Keep replies concise, warm, encouraging, and practical (3 to 6 short clear sentences or clean numbered steps).
- Set suggestedView only when jumping to a screen would directly help ('auth' if not signed in and wanting to start, 'pricing' for plans/upgrade, 'pdfs', 'classroom', 'play-learn', 'quizzes', or 'dashboard' when signed in). Omit suggestedView if not needed.`;

  const prompt = `Visitor status: ${params.isLoggedIn ? 'Signed-in student' : 'New visitor (not signed in yet)'}
Current screen: ${params.currentView}
Preferred UI language: ${isMl ? 'Malayalam' : 'English'}

${safeHistory ? `Recent chat:\n${safeHistory}\n` : ''}Visitor asks: ${cleanQuestion}`;

  const response = await callGeminiWithFallback((model) =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            suggestedView: { type: Type.STRING },
          },
          required: ['reply'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<AppGuideResponse>;
  const allowedViews = new Set(['auth', 'dashboard', 'play-learn', 'classroom', 'pdfs', 'quizzes', 'pricing']);
  const replyText = (parsed.reply || '').trim();
  if (!replyText) {
    throw new Error('Tiko could not prepare a reply right now.');
  }

  // Extra safety filter on model output in case anything password-like slipped in
  if (/(admin.*(password|passcode)|password\s*(is|:|=)\s*[^\s]{3,}|passcode\s*(is|:|=)\s*[^\s]{3,})/i.test(replyText)) {
    return {
      reply: isMl
        ? 'ക്ഷമിക്കണം! പാസ്‌വേഡുകളോ സുരക്ഷാ വിവരങ്ങളോ എനിക്ക് പങ്കുവയ്ക്കാൻ കഴിയില്ല. ആപ്പിലെ ക്ലാസ്സുകളോ ഗെയിമുകളോ എങ്ങനെ ഉപയോഗിക്കാമെന്ന് ചോദിച്ചോളൂ!'
        : 'Sorry! I cannot share passwords or security details, but I am happy to guide you through every learning feature in ZUVORA!',
    };
  }

  return {
    reply: replyText,
    suggestedView:
      parsed.suggestedView && allowedViews.has(parsed.suggestedView)
        ? (parsed.suggestedView as AppGuideResponse['suggestedView'])
        : undefined,
  };
}

