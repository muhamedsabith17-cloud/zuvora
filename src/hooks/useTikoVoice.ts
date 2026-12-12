import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, getStudentToken } from '../lib/api';
import type { LanguageCode } from '../types';

export type TikoVoiceName = 'Zephyr' | 'Puck' | 'Kore' | 'Charon' | 'Fenrir';

export function splitIntoSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [cleaned];
}

export function splitIntoSpeechChunks(text: string, maxChars = 1450): Array<{ text: string; startSentence: number; sentenceCount: number }> {
  const sentences = splitIntoSentences(text);
  if (sentences.length === 0) return [];

  const chunks: Array<{ text: string; startSentence: number; sentenceCount: number }> = [];
  let buf: string[] = [];
  let bufLen = 0;
  let startIdx = 0;

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    if (buf.length > 0 && bufLen + s.length + 1 > maxChars) {
      chunks.push({
        text: buf.join(' '),
        startSentence: startIdx,
        sentenceCount: buf.length,
      });
      buf = [s];
      bufLen = s.length;
      startIdx = i;
    } else {
      buf.push(s);
      bufLen += (buf.length > 1 ? 1 : 0) + s.length;
    }
  }
  if (buf.length > 0) {
    chunks.push({
      text: buf.join(' '),
      startSentence: startIdx,
      sentenceCount: buf.length,
    });
  }
  return chunks;
}

export function pickPreferredVoice(lang: LanguageCode): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  const maleMatcher = (v: SpeechSynthesisVoice) => /midhun|prabhat|ravi|rishi|male|daniel|david|george/i.test(v.name);
  if (lang === 'ml') {
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('ml') && maleMatcher(v)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('ml-in')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('ml')) ||
      voices.find((v) => v.name.toLowerCase().includes('malayalam')) ||
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in' && maleMatcher(v)) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en') && maleMatcher(v)) ||
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    null
  );
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function useTikoVoice(options: {
  language: LanguageCode;
  defaultEnabled?: boolean;
  supportedLanguages?: LanguageCode[];
}) {
  const { language, defaultEnabled = true, supportedLanguages = ['en', 'ml'] } = options;

  const [voiceEnabled, setVoiceEnabled] = useState(defaultEnabled);
  const [textOnlyMode, setTextOnlyMode] = useState(!defaultEnabled);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [volume, setVolume] = useState<number>(0.96);
  const [voiceName, setVoiceName] = useState<TikoVoiceName>('Charon');
  const [voiceError, setVoiceError] = useState('');
  const [currentText, setCurrentText] = useState('');
  const [activeSentenceIndex, setActiveSentenceIndex] = useState<number>(-1);
  const [isRecording, setIsRecording] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const requestSeqRef = useRef(0);
  const usingSpeechSynthRef = useRef(false);
  const keepAliveTimerRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const speedRef = useRef(speed);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    speedRef.current = speed;
    volumeRef.current = volume;
    mutedRef.current = muted;
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
      audioRef.current.preservesPitch = true;
      (audioRef.current as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
      audioRef.current.volume = muted ? 0 : volume;
      audioRef.current.muted = muted;
    }
  }, [speed, volume, muted]);

  // Warm voice list in browsers where speechSynthesis.getVoices() loads async
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  const sentences = useMemo(() => splitIntoSentences(currentText), [currentText]);

  const clearKeepAlive = useCallback(() => {
    if (keepAliveTimerRef.current !== null) {
      window.clearInterval(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    requestSeqRef.current += 1;
    usingSpeechSynthRef.current = false;
    pausedRef.current = false;
    clearKeepAlive();

    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    for (const u of objectUrlsRef.current) {
      URL.revokeObjectURL(u);
    }
    objectUrlsRef.current = [];

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setPaused(false);
    setIsLoadingAudio(false);
    setActiveSentenceIndex(-1);
  }, [clearKeepAlive]);

  useEffect(() => {
    return () => {
      stopPlayback();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [stopPlayback]);

  const speakViaBrowserFallback = useCallback(
    (sentenceList: string[], startIdx: number, lang: LanguageCode, seq: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsSpeaking(false);
        return;
      }

      const preferredVoice = pickPreferredVoice(lang);
      if (lang === 'ml' && !preferredVoice) {
        usingSpeechSynthRef.current = false;
        clearKeepAlive();
        setIsSpeaking(false);
        setActiveSentenceIndex(-1);
        setVoiceError(
          'ഈ ഡിവൈസിൽ മലയാളം ബ്രൗസർ ശബ്ദം ഇൻസ്റ്റാൾ ചെയ്തിട്ടില്ല, കൂടാതെ ഇന്നത്തെ AI ശബ്ദ പരിധി പൂർത്തിയായി — താഴെയുള്ള മലയാളം പാഠം വായിച്ച് പഠിക്കാം.'
        );
        return;
      }

      usingSpeechSynthRef.current = true;
      window.speechSynthesis.cancel();

      // Chrome workaround: gentle keep-alive prevents long SpeechSynthesis pauses after ~15s
      clearKeepAlive();
      keepAliveTimerRef.current = window.setInterval(() => {
        if (seq !== requestSeqRef.current) {
          clearKeepAlive();
          return;
        }
        if (!pausedRef.current && window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      }, 4500);

      const speakSentenceAt = (idx: number) => {
        if (seq !== requestSeqRef.current) return;
        if (idx >= sentenceList.length) {
          usingSpeechSynthRef.current = false;
          clearKeepAlive();
          setIsSpeaking(false);
          setPaused(false);
          setActiveSentenceIndex(-1);
          return;
        }

        const startedAt = performance.now();
        let didStart = false;
        const utter = new SpeechSynthesisUtterance(sentenceList[idx]);
        utter.lang = lang === 'ml' ? 'ml-IN' : 'en-IN';
        if (preferredVoice) utter.voice = preferredVoice;
        utter.rate = speedRef.current;
        utter.volume = mutedRef.current ? 0 : volumeRef.current;

        utter.onstart = () => {
          if (seq !== requestSeqRef.current) return;
          didStart = true;
          setIsSpeaking(true);
          setPaused(false);
          setActiveSentenceIndex(idx);
        };
        utter.onend = () => {
          if (seq !== requestSeqRef.current) return;
          speakSentenceAt(idx + 1);
        };
        utter.onerror = () => {
          if (seq !== requestSeqRef.current) return;
          if (!didStart && performance.now() - startedAt < 350) {
            // Browser has no voice engine for this language — stop retrying rapidly and inform user cleanly
            usingSpeechSynthRef.current = false;
            clearKeepAlive();
            setIsSpeaking(false);
            setActiveSentenceIndex(-1);
            setVoiceError(
              lang === 'ml'
                ? 'ഇപ്പോൾ AI ശബ്ദവും ബ്രൗസർ മലയാളം ശബ്ദവും ലഭ്യമല്ല — താഴെയുള്ള മലയാളം വരികൾ വായിച്ച് പഠിക്കൂ.'
                : 'AI voice limit reached and browser voice is unavailable right now. Continue reading below.'
            );
            return;
          }
          speakSentenceAt(idx + 1);
        };

        setActiveSentenceIndex(idx);
        setIsSpeaking(true);
        window.speechSynthesis.speak(utter);
      };

      speakSentenceAt(startIdx);
    },
    [clearKeepAlive]
  );

  const fetchChunkUrl = useCallback(
    async (chunkText: string, lang: LanguageCode, selectedVoice: TikoVoiceName): Promise<string> => {
      const res = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/voice/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: chunkText,
          language: lang,
          voiceName: selectedVoice,
        }),
      });
      const blob = base64ToBlob(res.audioBase64, res.mimeType || 'audio/wav');
      const url = URL.createObjectURL(blob);
      objectUrlsRef.current.push(url);
      return url;
    },
    []
  );

  const speak = useCallback(
    async (text: string, overrideLang?: LanguageCode) => {
      const lang = overrideLang ?? language;
      setCurrentText(text);
      setVoiceError('');

      if (textOnlyMode || !voiceEnabled) {
        stopPlayback();
        return;
      }

      if (!supportedLanguages.includes(lang)) {
        setVoiceError(
          lang === 'ml'
            ? 'അഡ്മിൻ ക്രമീകരണത്തിൽ മലയാളം ശബ്ദം ഇപ്പോൾ ഓഫാണ്. ടെക്സ്റ്റ് മോഡിൽ പഠിക്കാം.'
            : 'AI Voice for English is currently turned off in Admin settings. Using Text-Only mode.'
        );
        return;
      }

      stopPlayback();
      const seq = ++requestSeqRef.current;
      const chunks = splitIntoSpeechChunks(text, 950);
      const allSentences = splitIntoSentences(text);
      if (chunks.length === 0) return;

      // Ensure a persistent Audio element exists
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }

      const activeVoice: TikoVoiceName = voiceName === 'Zephyr' || voiceName === 'Kore' ? 'Charon' : voiceName;
      const prefetchedUrls = new Map<number, Promise<string>>();
      const getOrFetchChunk = (idx: number) => {
        if (!prefetchedUrls.has(idx)) {
          prefetchedUrls.set(idx, fetchChunkUrl(chunks[idx].text, lang, activeVoice));
        }
        return prefetchedUrls.get(idx)!;
      };

      const playChunkAt = async (chunkIdx: number) => {
        if (seq !== requestSeqRef.current) return;
        if (chunkIdx >= chunks.length) {
          setIsSpeaking(false);
          setPaused(false);
          setActiveSentenceIndex(-1);
          return;
        }

        const chunk = chunks[chunkIdx];
        if (chunkIdx === 0) setIsLoadingAudio(true);

        // Pre-fetch next chunk immediately in parallel so there is ZERO pause between chunks!
        if (chunkIdx + 1 < chunks.length) {
          getOrFetchChunk(chunkIdx + 1).catch(() => {});
        }

        try {
          const url = await getOrFetchChunk(chunkIdx);
          if (seq !== requestSeqRef.current) return;
          setIsLoadingAudio(false);

          const audio = audioRef.current || new Audio();
          audioRef.current = audio;
          audio.src = url;
          audio.playbackRate = speedRef.current;
          audio.preservesPitch = true;
          (audio as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
          audio.volume = mutedRef.current ? 0 : volumeRef.current;
          audio.muted = mutedRef.current;

          audio.onplay = () => {
            if (seq !== requestSeqRef.current) return;
            setIsSpeaking(true);
            setPaused(false);
            setActiveSentenceIndex(chunk.startSentence);
          };
          audio.ontimeupdate = () => {
            if (seq !== requestSeqRef.current || !audio.duration) return;
            const progress = audio.currentTime / audio.duration;
            const localIdx = Math.min(
              chunk.sentenceCount - 1,
              Math.floor(progress * chunk.sentenceCount)
            );
            setActiveSentenceIndex(chunk.startSentence + localIdx);
          };
          audio.onended = () => {
            if (seq !== requestSeqRef.current) return;
            playChunkAt(chunkIdx + 1);
          };
          audio.onerror = () => {
            if (seq !== requestSeqRef.current) return;
            // Fallback seamlessly from current sentence rather than stopping mid-talk
            speakViaBrowserFallback(allSentences, chunk.startSentence, lang, seq);
          };

          await audio.play();
        } catch (err) {
          if (seq !== requestSeqRef.current) return;
          setIsLoadingAudio(false);
          const isAutoplayBlocked =
            err instanceof Error &&
            (err.name === 'NotAllowedError' || err.message.toLowerCase().includes('interact with the document'));

          if (!isAutoplayBlocked && typeof window !== 'undefined' && 'speechSynthesis' in window) {
            speakViaBrowserFallback(allSentences, chunk.startSentence, lang, seq);
            return;
          }

          setIsSpeaking(false);
          setVoiceError(
            isAutoplayBlocked
              ? lang === 'ml'
                ? 'ബ്രൗസർ സ്വയമേവ ശബ്ദം തടഞ്ഞു — കേൾക്കാൻ Replay അല്ലെങ്കിൽ "പാഠഭാഗം ആഴത്തിൽ പഠിപ്പിക്കുക" ക്ലിക്ക് ചെയ്യൂ.'
                : 'Browser blocked automatic voice playback — click Replay or Teach Chapter to start TIKO AI voice.'
              : lang === 'ml'
                ? 'ശബ്ദം തയ്യാറാക്കാൻ തടസ്സമുണ്ട്. നിങ്ങൾക്ക് താഴെ മലയാളത്തിൽ വായിച്ചു പഠിക്കാം.'
                : 'AI voice unavailable right now. Continue with Text-Only mode.'
          );
        }
      };

      playChunkAt(0);
    },
    [
      fetchChunkUrl,
      language,
      speakViaBrowserFallback,
      stopPlayback,
      supportedLanguages,
      textOnlyMode,
      voiceEnabled,
      voiceName,
    ]
  );

  const togglePauseResume = useCallback(() => {
    if (usingSpeechSynthRef.current && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (pausedRef.current) {
        pausedRef.current = false;
        window.speechSynthesis.resume();
        setPaused(false);
        setIsSpeaking(true);
      } else {
        pausedRef.current = true;
        window.speechSynthesis.pause();
        setPaused(true);
        setIsSpeaking(false);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio || !audio.src) return;
    if (pausedRef.current) {
      pausedRef.current = false;
      audio.play().catch(() => {});
      setPaused(false);
      setIsSpeaking(true);
    } else {
      pausedRef.current = true;
      audio.pause();
      setPaused(true);
      setIsSpeaking(false);
    }
  }, []);

  const replay = useCallback(() => {
    if (!currentText) return;
    speak(currentText);
  }, [currentText, speak]);

  const startVoiceRecording = useCallback(
    async (onTranscript: (text: string) => void) => {
      setVoiceError('');
      if (isRecording && recorderRef.current) {
        recorderRef.current.stop();
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setVoiceError(
          language === 'ml'
            ? 'ഈ ബ്രൗസറിൽ മൈക്രോഫോൺ ലഭ്യമല്ല. ദയവായി ടൈപ്പ് ചെയ്ത് ചോദിക്കൂ.'
            : 'Microphone capture is unavailable in this browser. Please type your question.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        recorder.onstop = async () => {
          setIsRecording(false);
          stream.getTracks().forEach((t) => t.stop());
          const audioBlob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          if (audioBlob.size < 400) return;

          try {
            const form = new FormData();
            form.append('audio', audioBlob, 'question.webm');
            form.append('language', language);
            const token = getStudentToken();
            const resp = await fetch('/api/voice/stt', {
              method: 'POST',
              headers: token ? { Authorization: `Bearer ${token}` } : {},
              body: form,
            });
            const data = (await resp.json()) as { transcript?: string; error?: string };
            if (resp.ok && data.transcript) {
              onTranscript(data.transcript);
            } else {
              setVoiceError(
                data.error ||
                  (language === 'ml'
                    ? 'ശബ്ദം മനസ്സിലാക്കാനായില്ല. ഒരിക്കൽ കൂടി ശ്രമിക്കൂ.'
                    : 'Could not transcribe speech. Please try again or type.')
              );
            }
          } catch {
            setVoiceError(
              language === 'ml'
                ? 'മൈക്രോഫോൺ അയയ്ക്കാൻ കഴിഞ്ഞില്ല. ടൈപ്പ് ചെയ്ത് ചോദിക്കൂ.'
                : 'Microphone upload failed. Please type your question.'
            );
          }
        };

        recorder.start();
        setIsRecording(true);
      } catch {
        setVoiceError(
          language === 'ml'
            ? 'മൈക്രോഫോൺ അനുമതി ലഭ്യമല്ല.'
            : 'Microphone permission denied or unavailable.'
        );
        setIsRecording(false);
      }
    },
    [isRecording, language]
  );

  return {
    voiceEnabled,
    setVoiceEnabled: (v: boolean) => {
      setVoiceEnabled(v);
      setTextOnlyMode(!v);
      if (!v) stopPlayback();
    },
    textOnlyMode,
    setTextOnlyMode: (v: boolean) => {
      setTextOnlyMode(v);
      setVoiceEnabled(!v);
      if (v) stopPlayback();
    },
    muted,
    setMuted,
    paused,
    isSpeaking,
    isLoadingAudio,
    isRecording,
    speed,
    setSpeed,
    volume,
    setVolume,
    voiceName,
    setVoiceName,
    voiceError,
    sentences,
    activeSentenceIndex,
    speak,
    stopPlayback,
    togglePauseResume,
    replay,
    startVoiceRecording,
  };
}
