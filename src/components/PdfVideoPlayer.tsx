import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  pickPreferredVoice,
  splitIntoSentences,
  splitIntoSpeechChunks,
  useTikoVoice,
} from '../hooks/useTikoVoice';
import { apiFetch } from '../lib/api';
import type { LanguageCode, PdfChapter, PdfVideoScene, PdfVideoScript, TikoTurn } from '../types';
import { TikoAvatar } from './TikoAvatar';
import { TopicIllustrationCard } from './TopicIllustrationCard';

interface PdfVideoPlayerProps {
  chapter: PdfChapter;
  language: LanguageCode;
  onLanguageChange?: (lang: LanguageCode) => void;
  voiceDefault?: boolean;
  supportedVoiceLanguages?: LanguageCode[];
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function PdfVideoPlayer({
  chapter,
  language,
  onLanguageChange,
  voiceDefault = true,
  supportedVoiceLanguages = ['en', 'ml'],
}: PdfVideoPlayerProps) {
  const isMl = language === 'ml';
  const [script, setScript] = useState<PdfVideoScript | null>(null);
  const [loadingScript, setLoadingScript] = useState(true);
  const [scriptError, setScriptError] = useState('');
  const [topicIdx, setTopicIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [muted, setMuted] = useState(!voiceDefault);
  const [autoContinue, setAutoContinue] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [topicProgress, setTopicProgress] = useState(0);
  const [voiceNote, setVoiceNote] = useState('');

  // Inline Interactive Doubt Assistant inside the PDF Classroom
  const [doubtInput, setDoubtInput] = useState('');
  const [doubtLoading, setDoubtLoading] = useState(false);
  const [doubtReply, setDoubtReply] = useState<TikoTurn | null>(null);
  const [doubtError, setDoubtError] = useState('');
  const doubtVoice = useTikoVoice({
    language,
    defaultEnabled: voiceDefault,
    supportedLanguages: supportedVoiceLanguages,
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const createdUrlsRef = useRef<string[]>([]);
  const playingRef = useRef(false);
  const playTokenRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const keepAliveTimerRef = useRef<number | null>(null);
  const timerStartRef = useRef<number>(0);

  // Refs synced immediately so changing speed/mute never interrupts active TTS speech!
  const mutedRef = useRef(muted);
  const speedRef = useRef(speed);
  const topicIdxRef = useRef(topicIdx);
  const autoContinueRef = useRef(autoContinue);
  const transitionTimerRef = useRef<number | null>(null);
  mutedRef.current = muted;
  speedRef.current = speed;
  topicIdxRef.current = topicIdx;
  autoContinueRef.current = autoContinue;

  const topics: PdfVideoScene[] = useMemo(() => script?.scenes ?? [], [script]);
  const currentTopic = topics[topicIdx] ?? null;

  const clearSpeechKeepAlive = useCallback(() => {
    if (keepAliveTimerRef.current !== null) {
      window.clearInterval(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
  }, []);

  const stopAllPlayback = useCallback(() => {
    playTokenRef.current += 1;
    playingRef.current = false;
    setPlaying(false);
    setLoadingAudio(false);
    clearSpeechKeepAlive();

    if (audioRef.current) {
      audioRef.current.ontimeupdate = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, [clearSpeechKeepAlive]);

  // Cleanup cached audio blob URLs on unmount
  useEffect(() => {
    return () => {
      stopAllPlayback();
      for (const url of createdUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      createdUrlsRef.current = [];
      audioUrlCacheRef.current.clear();
    };
  }, [stopAllPlayback]);

  // Load deep full-chapter breakdown when chapter or language changes
  useEffect(() => {
    let cancelled = false;
    stopAllPlayback();
    doubtVoice.stopPlayback();
    setDoubtReply(null);
    setDoubtError('');
    setTopicIdx(0);
    setTopicProgress(0);
    setLoadingScript(true);
    setScriptError('');
    setVoiceNote('');

    apiFetch<{ script: PdfVideoScript }>(`/api/pdfs/chapters/${chapter.id}/video-script`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    })
      .then((res) => {
        if (!cancelled) {
          setScript(res.script);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setScriptError(
            err instanceof Error
              ? err.message
              : language === 'ml'
                ? 'ഈ PDF പാഠഭാഗം തയ്യാറാക്കാൻ കഴിഞ്ഞില്ല.'
                : 'Could not build full-chapter explanation for this PDF.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingScript(false);
      });

    return () => {
      cancelled = true;
    };
  }, [chapter.id, language, stopAllPlayback]);

  // Sync live audio rate, pitch preservation & volume smoothly without restarting playback
  useEffect(() => {
    if (audioRef.current) {
      const audio = audioRef.current as HTMLAudioElement & { webkitPreservesPitch?: boolean };
      audio.preservesPitch = true;
      audio.webkitPreservesPitch = true;
      audio.playbackRate = speed;
      audio.muted = muted;
      audio.volume = muted ? 0 : 0.96;
    }
  }, [speed, muted]);

  const fetchChunkAudioUrl = useCallback(
    (cacheKey: string, text: string): Promise<string | null> => {
      if (!supportedVoiceLanguages.includes(language)) return Promise.resolve(null);
      const existing = audioUrlCacheRef.current.get(cacheKey);
      if (existing) return existing;

      const promise = apiFetch<{ audioBase64: string; mimeType: string }>('/api/voice/tts', {
        method: 'POST',
        body: JSON.stringify({
          text,
          language,
          voiceName: 'Charon',
        }),
      })
        .then((res) => {
          const url = base64ToBlobUrl(res.audioBase64, res.mimeType || 'audio/wav');
          createdUrlsRef.current.push(url);
          return url;
        })
        .catch((err) => {
          audioUrlCacheRef.current.delete(cacheKey);
          throw err;
        });

      audioUrlCacheRef.current.set(cacheKey, promise);
      return promise;
    },
    [language, supportedVoiceLanguages]
  );

  // Start uninterrupted playback from a topic index using chunked TTS + background pre-fetching
  const startPlaybackAt = useCallback(
    async (targetIdx: number) => {
      if (!topics[targetIdx]) {
        stopAllPlayback();
        return;
      }

      doubtVoice.stopPlayback();
      clearSpeechKeepAlive();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const token = ++playTokenRef.current;
      playingRef.current = true;
      setPlaying(true);
      setTopicIdx(targetIdx);
      setTopicProgress(0);
      setVoiceNote('');

      const topic = topics[targetIdx];
      const chunks = splitIntoSpeechChunks(topic.narration, 950);
      const sentences = splitIntoSentences(topic.narration);

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const audio = audioRef.current as HTMLAudioElement & { webkitPreservesPitch?: boolean };
      audio.pause();
      audio.preservesPitch = true;
      audio.webkitPreservesPitch = true;
      audio.playbackRate = speedRef.current;
      audio.muted = mutedRef.current;
      audio.volume = mutedRef.current ? 0 : 0.96;

      const finishTopicAndAdvance = () => {
        if (token !== playTokenRef.current) return;
        setTopicProgress(1);
        if (!autoContinueRef.current) {
          stopAllPlayback();
          return;
        }
        if (targetIdx + 1 < topics.length) {
          transitionTimerRef.current = window.setTimeout(() => {
            if (token !== playTokenRef.current || !playingRef.current) return;
            startPlaybackAt(targetIdx + 1);
          }, 2200);
        } else {
          stopAllPlayback();
        }
      };

      const startVisualTimerFallback = () => {
        const estimatedSec = Math.max(45, topic.durationSec || 55, sentences.length * 6);
        const durationMs = (estimatedSec * 1000) / speedRef.current;
        timerStartRef.current = performance.now();

        const tick = (now: number) => {
          if (token !== playTokenRef.current || !playingRef.current) return;
          const elapsed = now - timerStartRef.current;
          const pct = Math.min(1, elapsed / durationMs);
          setTopicProgress(pct);
          if (pct >= 1) {
            finishTopicAndAdvance();
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      };

      const speakViaSentenceChain = (fromSentenceIdx: number) => {
        if (token !== playTokenRef.current) return;
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          startVisualTimerFallback();
          return;
        }

        const preferredVoice = pickPreferredVoice(language);
        if (language === 'ml' && !preferredVoice) {
          clearSpeechKeepAlive();
          setVoiceNote(
            'ഈ ഡിവൈസിൽ മലയാളം ബ്രൗസർ ശബ്ദം ലഭ്യമല്ല — ബോർഡിലെ കുറിപ്പുകളും ചിത്രവും തുടരുന്നു.'
          );
          startVisualTimerFallback();
          return;
        }

        window.speechSynthesis.cancel();
        clearSpeechKeepAlive();
        keepAliveTimerRef.current = window.setInterval(() => {
          if (token !== playTokenRef.current) {
            clearSpeechKeepAlive();
            return;
          }
          if (playingRef.current && window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        }, 4500);

        const nextSentence = (sIdx: number) => {
          if (token !== playTokenRef.current || !playingRef.current) return;
          if (sIdx >= sentences.length) {
            clearSpeechKeepAlive();
            finishTopicAndAdvance();
            return;
          }

          const startedAt = performance.now();
          let didStart = false;
          const utter = new SpeechSynthesisUtterance(sentences[sIdx]);
          utter.lang = language === 'ml' ? 'ml-IN' : 'en-IN';
          if (preferredVoice) utter.voice = preferredVoice;
          utter.rate = speedRef.current;
          utter.volume = mutedRef.current ? 0 : 0.96;

          utter.onstart = () => {
            if (token !== playTokenRef.current) return;
            didStart = true;
            setTopicProgress(Math.min(0.96, sIdx / Math.max(1, sentences.length)));
          };
          utter.onend = () => {
            if (token !== playTokenRef.current) return;
            setTopicProgress(Math.min(1, (sIdx + 1) / Math.max(1, sentences.length)));
            nextSentence(sIdx + 1);
          };
          utter.onerror = () => {
            if (token !== playTokenRef.current) return;
            if (!didStart && performance.now() - startedAt < 350) {
              clearSpeechKeepAlive();
              startVisualTimerFallback();
              return;
            }
            nextSentence(sIdx + 1);
          };

          window.speechSynthesis.speak(utter);
        };

        nextSentence(fromSentenceIdx);
      };

      if (mutedRef.current || !supportedVoiceLanguages.includes(language) || chunks.length === 0) {
        startVisualTimerFallback();
        return;
      }

      let prefetchedNextTopic = false;

      const playChunkAt = async (cIdx: number) => {
        if (token !== playTokenRef.current || !playingRef.current) return;
        if (cIdx >= chunks.length) {
          finishTopicAndAdvance();
          return;
        }

        const chunk = chunks[cIdx];
        const key = `${chapter.id}:${language}:${topic.sceneNumber}:${cIdx}`;
        if (cIdx === 0) setLoadingAudio(true);

        if (cIdx + 1 < chunks.length) {
          fetchChunkAudioUrl(
            `${chapter.id}:${language}:${topic.sceneNumber}:${cIdx + 1}`,
            chunks[cIdx + 1].text
          ).catch(() => {});
        }

        try {
          const url = await fetchChunkAudioUrl(key, chunk.text);
          if (token !== playTokenRef.current || !playingRef.current) return;
          setLoadingAudio(false);

          if (!url) {
            speakViaSentenceChain(chunk.startSentence);
            return;
          }

          audio.src = url;
          audio.currentTime = 0;
          audio.preservesPitch = true;
          audio.webkitPreservesPitch = true;
          audio.playbackRate = speedRef.current;
          audio.muted = mutedRef.current;
          audio.volume = mutedRef.current ? 0 : 0.96;

          audio.ontimeupdate = () => {
            if (token !== playTokenRef.current || !audio.duration) return;
            const localPct = audio.currentTime / audio.duration;
            const overallTopicPct = (cIdx + localPct) / chunks.length;
            setTopicProgress(Math.min(1, overallTopicPct));

            if (!prefetchedNextTopic && overallTopicPct >= 0.7 && targetIdx + 1 < topics.length) {
              prefetchedNextTopic = true;
              const nextTopic = topics[targetIdx + 1];
              const nextChunks = splitIntoSpeechChunks(nextTopic.narration, 950);
              if (nextChunks[0]) {
                fetchChunkAudioUrl(
                  `${chapter.id}:${language}:${nextTopic.sceneNumber}:0`,
                  nextChunks[0].text
                ).catch(() => {});
              }
            }
          };
          audio.onended = () => {
            if (token !== playTokenRef.current) return;
            playChunkAt(cIdx + 1);
          };
          audio.onerror = () => {
            if (token !== playTokenRef.current) return;
            speakViaSentenceChain(chunk.startSentence);
          };

          await audio.play();
        } catch (err) {
          if (token !== playTokenRef.current) return;
          setLoadingAudio(false);
          const isAutoplayBlocked =
            err instanceof Error &&
            (err.name === 'NotAllowedError' || err.message.toLowerCase().includes('interact with the document'));
          if (isAutoplayBlocked) {
            setVoiceNote(
              language === 'ml'
                ? 'ബ്രൗസർ സ്വയമേവ ശബ്ദം തടഞ്ഞു — പ്ലേ ബട്ടൺ അമർത്തൂ.'
                : 'Audio paused by browser — press Play to hear the teacher.'
            );
            startVisualTimerFallback();
          } else {
            speakViaSentenceChain(chunk.startSentence);
          }
        }
      };

      playChunkAt(0);
    },
    [chapter.id, clearSpeechKeepAlive, doubtVoice, fetchChunkAudioUrl, language, stopAllPlayback, supportedVoiceLanguages, topics]
  );

  function handlePlayPause() {
    if (playing) {
      stopAllPlayback();
    } else {
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const nextStart = topicProgress >= 0.99 && topicIdx === topics.length - 1 ? 0 : topicIdx;
      startPlaybackAt(nextStart);
    }
  }

  function handleToggleMute() {
    const nextMuted = !muted;
    setMuted(nextMuted);
    mutedRef.current = nextMuted;
    if (playing) {
      if (!nextMuted && !audioRef.current?.src) {
        // Switched from muted visual mode to voiced mode — start voicing current topic cleanly!
        startPlaybackAt(topicIdxRef.current);
      } else if (nextMuted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  }

  async function askLiveDoubt(questionText: string) {
    if (!questionText.trim() || doubtLoading) return;
    stopAllPlayback();
    setDoubtError('');
    setDoubtLoading(true);
    setDoubtInput('');

    const topicCtx = currentTopic
      ? isMl
        ? `ഇപ്പോൾ പഠിക്കുന്ന ഭാഗം: "${currentTopic.title}" (${currentTopic.pageRef}). വിദ്യാർത്ഥിയുടെ സംശയം: ${questionText.trim()}`
        : `Currently studying "${currentTopic.title}" (${currentTopic.pageRef}). Student question: ${questionText.trim()}`
      : questionText.trim();

    try {
      const res = await apiFetch<{ reply: TikoTurn }>('/api/classroom/teach', {
        method: 'POST',
        body: JSON.stringify({
          message: topicCtx,
          language,
          chapterId: chapter.id,
          actionMode: 'ask',
          history: [],
        }),
      });
      setDoubtReply(res.reply);
      const spoken = res.reply.followUpQuestion
        ? `${res.reply.spokenText} ${res.reply.followUpQuestion}`
        : res.reply.spokenText;
      doubtVoice.speak(spoken, language);
    } catch (err) {
      setDoubtError(
        err instanceof Error
          ? err.message
          : isMl
            ? 'സംശയത്തിന് മറുപടി തരാൻ ഇപ്പോൾ സാധിച്ചില്ല.'
            : 'Could not get an answer right now.'
      );
    } finally {
      setDoubtLoading(false);
    }
  }

  function handleDoubtSubmit(e: FormEvent) {
    e.preventDefault();
    askLiveDoubt(doubtInput);
  }

  const totalProgressPct =
    topics.length > 0 ? Math.round(((topicIdx + topicProgress) / topics.length) * 100) : 0;

  const totalPointsCount = useMemo(
    () => topics.reduce((sum, item) => sum + item.boardBullets.length, 0),
    [topics]
  );

  const totalMinutes = useMemo(() => {
    const totalSec = topics.reduce(
      (sum, item) => sum + Math.max(45, item.durationSec || 55),
      0
    );
    return Math.max(1, Math.round(totalSec / Math.max(0.5, speed) / 60));
  }, [topics, speed]);

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              {isMl
                ? `PDF വീഡിയോ ക്ലാസ്സ് · ഏകദേശം ${totalMinutes} മിനിറ്റ്`
                : `PDF Video Lesson · ~${totalMinutes} min full lesson`}
            </p>
            <h3 className="font-display text-sm font-bold text-slate-950">{chapter.title}</h3>
          </div>
          {onLanguageChange && (
            <div className="flex rounded-lg bg-slate-200/70 p-1">
              <button
                onClick={() => onLanguageChange('en')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  language === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                English
              </button>
              <button
                onClick={() => onLanguageChange('ml')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  language === 'ml' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                മലയാളം
              </button>
            </div>
          )}
        </div>

        {/* 16:9 Stage: Walking & Pointing Elephant Teacher beside Notes + Topic Picture */}
        <div className="relative bg-slate-950">
          {loadingScript ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-2 text-white">
              <Loader2 className="h-7 w-7 animate-spin text-blue-400" />
              <p className="text-xs text-slate-300">
                {isMl
                  ? 'PDF പാഠത്തിലെ കുറിപ്പുകളും ചിത്രങ്ങളും തയ്യാറാക്കുന്നു...'
                  : 'Preparing key study notes and topic pictures...'}
              </p>
            </div>
          ) : scriptError ? (
            <div className="flex aspect-video flex-col items-center justify-center p-6 text-center text-white">
              <p className="text-sm font-semibold text-red-300">{scriptError}</p>
            </div>
          ) : (
            <div className="relative grid bg-slate-950 md:grid-cols-12">
              {/* Open Classroom Elephant Teacher walking & pointing with a stick */}
              <div className="flex items-center justify-center bg-gradient-to-br from-white via-slate-50 to-sky-50/40 md:col-span-5">
                <TikoAvatar
                  compact
                  gesture={playing ? 'pointing_board' : 'encouraging'}
                  expression={playing ? 'happy' : 'curious'}
                  isSpeaking={(playing && !muted && !loadingAudio) || doubtVoice.isSpeaking}
                  isWalking={playing || doubtVoice.isSpeaking}
                  language={language}
                  whiteboardTitle={currentTopic?.title || chapter.title}
                  whiteboardLines={currentTopic?.boardBullets || []}
                />
              </div>

              {/* Right Stage: Smart Board with Short Key Notes + Visual Topic Picture (No Transcript Wall) */}
              <div className="relative flex flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-5 text-white md:col-span-7">
                {currentTopic && (
                  <>
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5 text-xs">
                        <span className="font-semibold text-sky-400">{currentTopic.pageRef}</span>
                        <span className="text-slate-300">
                          {isMl ? 'കുറിപ്പുകളും പാഠചിത്രവും' : 'Key Notes & Picture'}
                        </span>
                      </div>

                      <h4 className="font-display mb-4 text-base font-bold text-white sm:text-lg">
                        {currentTopic.title}
                      </h4>

                      <div className="grid gap-4 sm:grid-cols-12 sm:items-start">
                        <div className="sm:col-span-6">
                          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                            {isMl ? 'പ്രധാന കുറിപ്പുകൾ' : 'Key Study Notes'}
                          </p>
                          <ul className="space-y-2 text-xs leading-relaxed text-slate-100 sm:text-sm">
                            {currentTopic.boardBullets.slice(0, 5).map((pt, bIdx) => (
                              <li key={bIdx} className="flex items-start gap-2.5">
                                <span className="font-mono-num mt-0.5 text-xs font-bold text-sky-400">
                                  {String(bIdx + 1).padStart(2, '0')}.
                                </span>
                                <span>{pt}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="sm:col-span-6">
                          <TopicIllustrationCard
                            dark
                            visualType={currentTopic.visualType}
                            caption={currentTopic.visualCaption || currentTopic.title}
                            labels={currentTopic.visualLabels}
                            language={language}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-400">
                      <span>
                        {playing
                          ? isMl
                            ? 'ടിക്കോ നടന്ന് ചിത്രം ചൂണ്ടിക്കാണിച്ചു പഠിപ്പിക്കുന്നു...'
                            : 'TIKO is walking, pointing & explaining aloud...'
                          : isMl
                            ? 'കേൾക്കാൻ പ്ലേ അമർത്തൂ'
                            : 'Press Play to hear the lesson'}
                      </span>
                      <span className="font-mono-num text-sky-300">{totalProgressPct}%</span>
                    </div>
                  </>
                )}
              </div>

              {/* Click-to-play overlay when paused */}
              {!playing && !loadingAudio && !doubtLoading && (
                <button
                  onClick={handlePlayPause}
                  className="absolute inset-0 flex items-center justify-center bg-slate-950/35 transition-colors hover:bg-slate-950/20"
                  aria-label="Play Full Chapter Video Explanation"
                >
                  <span className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-sky-600 px-6 py-3 text-sm font-semibold text-white shadow-lg hover:bg-sky-500">
                    <Play className="h-4 w-4 fill-current" />
                    {isMl
                      ? 'മുഴുവൻ പാഠവും മലയാളത്തിൽ കേൾക്കുക / കാണുക'
                      : 'Play Full Deep Chapter Explanation'}
                  </span>
                </button>
              )}

              {loadingAudio && (
                <div className="pointer-events-none absolute top-4 right-4 flex items-center gap-2 rounded-lg bg-slate-900/90 px-3 py-1.5 text-xs text-sky-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {isMl ? 'മലയാളം ശബ്ദം തയ്യാറാക്കുന്നു...' : 'Preparing teacher voice...'}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Continuous Video Player Controls */}
        <div className="space-y-2 border-t border-slate-800 bg-slate-900 px-4 py-3 text-xs text-white">
          <div className="flex items-center gap-3">
            <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 font-mono-num text-[11px] text-sky-300">
              {currentTopic?.pageRef ||
                (isMl
                  ? `പേജുകൾ ${chapter.page_start}-${chapter.page_end}`
                  : `Pages ${chapter.page_start}-${chapter.page_end}`)}
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full bg-sky-500 transition-all"
                style={{ width: `${totalProgressPct}%` }}
              />
            </div>
            <span className="font-mono-num text-[11px] text-slate-300">{totalProgressPct}%</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                onClick={handlePlayPause}
                disabled={loadingScript || topics.length === 0}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 font-semibold text-white hover:bg-sky-500 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? (isMl ? 'നിർത്തുക' : 'Pause') : isMl ? 'കേൾക്കുക' : 'Play'}
              </button>
              <button
                onClick={() => startPlaybackAt(0)}
                disabled={topics.length === 0}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                title={isMl ? 'ആദ്യം മുതൽ തുടങ്ങുക' : 'Restart from beginning'}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isMl ? 'ആദ്യം മുതൽ' : 'Restart'}
              </button>
              {currentTopic && (
                <span className="hidden text-xs text-slate-300 sm:inline">
                  · {currentTopic.title}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setAutoContinue((a) => !a)}
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-lg border px-3 py-1.5 whitespace-nowrap shrink-0 ${
                  autoContinue
                    ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200'
                    : 'border-slate-700 text-slate-300'
                }`}
                title={
                  isMl
                    ? 'ഒരു ഭാഗം കഴിഞ്ഞ് സ്വയമേവ അടുത്തതിലേക്ക് പോകുക'
                    : 'Automatically continue to next part'
                }
              >
                {autoContinue
                  ? isMl
                    ? 'തുടർച്ച സജീവം'
                    : 'Auto-Continue'
                  : isMl
                    ? 'ഭാഗം കഴിയുമ്പോൾ നിർത്തും'
                    : 'Manual Step'}
              </button>
              <button
                onClick={handleToggleMute}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5 text-red-400" /> : <Volume2 className="h-3.5 w-3.5 text-sky-400" />}
                {muted ? (isMl ? 'ശബ്ദം ഓഫാണ്' : 'Muted') : isMl ? 'മലയാളം ശബ്ദം' : 'Voice'}
              </button>
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-mono-num text-xs text-white"
              >
                <option value={0.75}>0.75x</option>
                <option value={0.9}>0.9x</option>
                <option value={1}>1x</option>
                <option value={1.15}>1.15x</option>
                <option value={1.3}>1.3x</option>
              </select>
            </div>
          </div>

          {voiceNote && <p className="text-[11px] text-amber-300">{voiceNote}</p>}
        </div>
      </div>

      {/* Interactive Live Doubt Solver right inside the Video Classroom */}
      {!loadingScript && !scriptError && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-purple-700" />
              <h4 className="font-display text-sm font-bold text-slate-950">
                {isMl
                  ? 'ക്ലാസ്സിനിടയിൽ സംശയം ഉണ്ടോ? ടിക്കോയോട് ചോദിക്കൂ'
                  : 'Have a Doubt Right Now? Ask TIKO Live'}
              </h4>
            </div>
            {doubtReply && (
              <button
                onClick={() => {
                  doubtVoice.stopPlayback();
                  startPlaybackAt(topicIdx);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Play className="h-3 w-3 fill-current" />
                {isMl ? 'ക്ലാസ്സ് തുടരുക' : 'Resume Lesson'}
              </button>
            )}
          </div>

          <div className="mb-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={doubtLoading}
              onClick={() =>
                askLiveDoubt(
                  isMl
                    ? 'ഈ ഭാഗം കൂടുതൽ എളുപ്പമുള്ള ഒരു ഉദാഹരണം ഉപയോഗിച്ച് ഒരിക്കൽ കൂടി മലയാളത്തിൽ പറഞ്ഞു തരാമോ?'
                    : 'Can you explain this section again with a simple step-by-step example?'
                )
              }
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              {isMl ? 'ഉദാഹരണം തരൂ' : 'Give Simple Example'}
            </button>
            <button
              type="button"
              disabled={doubtLoading}
              onClick={() =>
                askLiveDoubt(
                  isMl
                    ? 'ഇത് വളരെ ലളിതമായി, ചെറിയ കുട്ടികൾക്ക് മനസ്സിലാകുന്ന പോലെ ഒന്നുകൂടി പറഞ്ഞു തരൂ.'
                    : 'Simplify this concept in easy words for me.'
                )
              }
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              {isMl ? 'ലളിതമായി പറയൂ' : 'Simplify This'}
            </button>
            <button
              type="button"
              disabled={doubtLoading}
              onClick={() =>
                askLiveDoubt(
                  isMl
                    ? 'ഈ ഭാഗത്ത് നിന്ന് പരീക്ഷയ്ക്ക് വരാൻ സാധ്യതയുള്ള ഒരു ചെറിയ ചോദ്യം എന്നോട് ചോദിക്കാമോ?'
                    : 'Ask me one quick practice question from this section.'
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100 disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" />
              {isMl ? 'ചോദ്യം ചോദിക്കൂ' : 'Quiz Me on This'}
            </button>
          </div>

          <form onSubmit={handleDoubtSubmit} className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                doubtVoice.startVoiceRecording((transcript) => {
                  setDoubtInput(transcript);
                })
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                doubtVoice.isRecording
                  ? 'border-red-500 bg-red-50 text-red-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {doubtVoice.isRecording ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {doubtVoice.isRecording
                ? isMl
                  ? 'നിർത്തുക'
                  : 'Stop'
                : isMl
                  ? 'സംസാരിക്കൂ'
                  : 'Speak'}
            </button>
            <input
              type="text"
              value={doubtInput}
              onChange={(e) => setDoubtInput(e.target.value)}
              placeholder={
                isMl
                  ? 'നിങ്ങളുടെ സംശയം മലയാളത്തിൽ ടൈപ്പ് ചെയ്യൂ...'
                  : 'Type your doubt about this chapter...'
              }
              className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={doubtLoading || !doubtInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {isMl ? 'ചോദിക്കുക' : 'Ask'}
            </button>
          </form>

          {doubtLoading && (
            <p className="mt-3 text-xs text-slate-500">
              {isMl
                ? 'ടിക്കോ നിങ്ങളുടെ സംശയത്തിനുള്ള മലയാളം മറുപടി തയ്യാറാക്കുന്നു...'
                : 'TIKO is preparing your answer...'}
            </p>
          )}
          {doubtError && <p className="mt-2 text-xs text-red-600">{doubtError}</p>}

          {doubtReply && (
            <div className="mt-3 rounded-lg border border-purple-200 bg-purple-50/50 p-3.5 text-xs leading-relaxed text-slate-800 sm:text-sm">
              <div className="mb-2 flex items-center justify-between font-semibold text-purple-900">
                <span>{doubtReply.whiteboardTitle || (isMl ? 'ടിക്കോയുടെ കുറിപ്പും ചിത്രവും' : 'TIKO Notes & Picture')}</span>
                <button
                  onClick={() => doubtVoice.speak(doubtReply.spokenText, language)}
                  className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {isMl ? 'വീണ്ടും കേൾക്കുക' : 'Listen'}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-12 sm:items-start">
                <div className="sm:col-span-7">
                  {doubtReply.whiteboardLines.length > 0 ? (
                    <ul className="space-y-1 text-xs text-slate-800 sm:text-sm">
                      {doubtReply.whiteboardLines.slice(0, 5).map((note, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-purple-700">{idx + 1}.</span>
                          <span>{note}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-600">
                      {isMl ? 'കേൾക്കാൻ മുകളിലെ ബട്ടൺ അമർത്തൂ.' : 'Tap Listen above to hear the answer.'}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-5">
                  <TopicIllustrationCard
                    compact
                    dark={false}
                    visualType={doubtReply.visualType}
                    caption={doubtReply.visualCaption || doubtReply.whiteboardTitle}
                    labels={doubtReply.visualLabels}
                    language={language}
                  />
                </div>
              </div>
              {doubtReply.followUpQuestion && (
                <p className="mt-2 font-semibold text-purple-800">{doubtReply.followUpQuestion}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Chapter Key Notes & Topic Visual Breakdown (No Spoken Transcript Paragraphs) */}
      {!loadingScript && !scriptError && topics.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-blue-600" />
              <div>
                <h4 className="font-display text-base font-bold text-slate-950">
                  {isMl
                    ? 'പാഠത്തിലെ പ്രധാന കുറിപ്പുകളും ചിത്രങ്ങളും'
                    : 'Chapter Key Study Notes & Topic Visuals'}
                </h4>
                <p className="text-xs text-slate-500">
                  {isMl
                    ? `${topics.length} ഭാഗങ്ങൾ · ${totalPointsCount} കുറിപ്പുകൾ · ഏതെങ്കിലും ഭാഗത്ത് ക്ലിക്ക് ചെയ്താൽ ടിക്കോ പഠിപ്പിക്കും.`
                    : `${topics.length} sections · ${totalPointsCount} key notes from ${chapter.title} (Pages ${chapter.page_start}–${chapter.page_end}).`}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {topics.map((topic, idx) => {
              const isActive = idx === topicIdx;
              return (
                <div
                  key={topic.sceneNumber}
                  className={`rounded-xl border p-4 transition-colors ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/40'
                      : 'border-slate-200 bg-slate-50/40 hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                          {topic.pageRef}
                        </span>
                        {isActive && playing && (
                          <span className="text-[11px] font-semibold text-blue-700">
                            {isMl ? '· ഇപ്പോൾ പഠിപ്പിക്കുന്നു' : '· Now Explaining'}
                          </span>
                        )}
                      </div>
                      <h5 className="font-display mt-1.5 text-sm font-bold text-slate-950">
                        {topic.title}
                      </h5>
                    </div>

                    <button
                      onClick={() => startPlaybackAt(idx)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      {isMl ? 'ഇവിടെ നിന്നും കേൾക്കുക' : 'Explain with TIKO'}
                    </button>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-12 sm:items-start">
                    <div className="sm:col-span-7">
                      {topic.boardBullets.length > 0 && (
                        <ul className="space-y-1.5 border-l-2 border-blue-200 pl-3 text-xs leading-relaxed text-slate-800 sm:text-sm">
                          {topic.boardBullets.slice(0, 5).map((pt, bIdx) => (
                            <li key={bIdx} className="flex items-start gap-2">
                              <span className="font-mono-num mt-0.5 text-[11px] font-bold text-blue-700">
                                {bIdx + 1}.
                              </span>
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="sm:col-span-5">
                      <TopicIllustrationCard
                        compact
                        dark={false}
                        visualType={topic.visualType}
                        caption={topic.visualCaption || topic.title}
                        labels={topic.visualLabels}
                        language={language}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
