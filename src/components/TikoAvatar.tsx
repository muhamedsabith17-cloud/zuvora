import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { motion } from 'motion/react';
import type { LanguageCode, TopicVisualType } from '../types';
import { TopicIllustrationCard } from './TopicIllustrationCard';

export type TikoGesture = 'explaining' | 'pointing_board' | 'walking' | 'encouraging' | 'joking';
export type TikoExpression = 'happy' | 'curious' | 'funny' | 'proud';

export interface AvatarDriverConfig {
  mode: 'built-in-3d-svg' | 'external-stream';
  externalStreamUrl?: string;
}

interface TikoAvatarProps {
  gesture: TikoGesture;
  expression: TikoExpression;
  isSpeaking: boolean;
  isWalking: boolean;
  language: LanguageCode;
  caption?: string;
  whiteboardTitle?: string;
  whiteboardLines?: string[];
  visualType?: TopicVisualType;
  visualCaption?: string;
  visualLabels?: string[];
  driver?: AvatarDriverConfig;
  compact?: boolean;
  onPlayVoice?: () => void;
}

const TEACHER_ELEPHANT_SRC = '/assets/aistudio/image_4dd9b68c.png';

export function TikoAvatar({
  gesture,
  expression,
  isSpeaking,
  isWalking,
  language,
  caption,
  whiteboardTitle,
  whiteboardLines = [],
  visualType = 'diagram',
  visualCaption,
  visualLabels = [],
  driver = { mode: 'built-in-3d-svg' },
  compact = false,
  onPlayVoice,
}: TikoAvatarProps) {
  const [portraitFailed, setPortraitFailed] = useState(false);
  const isMl = language === 'ml';

  if (driver.mode === 'external-stream' && driver.externalStreamUrl) {
    return (
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-white">
        <video
          src={driver.externalStreamUrl}
          autoPlay
          playsInline
          className="h-72 w-full object-cover"
        />
        <div className="border-t border-slate-800 px-4 py-2 text-xs text-slate-300">
          External Streaming Teacher Connected
        </div>
      </div>
    );
  }

  const writingActive =
    isSpeaking || isWalking || gesture === 'pointing_board' || gesture === 'explaining' || gesture === 'walking';
  const activeStride = isSpeaking || isWalking;

  const statusLabel = isSpeaking
    ? isMl
      ? 'നടന്ന് സ്റ്റിക്ക് ചൂണ്ടി പഠിപ്പിക്കുന്നു'
      : 'Walking & pointing while teaching'
    : writingActive
      ? isMl
        ? 'ബോർഡിലെ ചിത്രം ചൂണ്ടിക്കാണിക്കുന്നു'
        : 'Pointing to board & picture'
      : isMl
        ? 'ക്ലാസ്സിലേക്ക് തയ്യാർ'
        : 'Ready in classroom';

  return (
    <div
      className={
        compact
          ? 'relative w-full text-slate-900'
          : 'relative overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-sky-50/40 text-slate-900'
      }
    >
      <div
        className={`relative grid gap-5 ${
          compact ? 'grid-cols-1 p-4' : 'p-4 sm:p-6 lg:grid-cols-12 lg:items-stretch'
        }`}
      >
        {/* Left: Open Classroom Floor with Walking Elephant Teacher & Pointer Stick */}
        <div
          className={`relative flex flex-col items-center justify-between overflow-visible ${
            compact ? 'py-2' : 'lg:col-span-5 min-h-[320px] py-2'
          }`}
        >
          <div className="flex w-full items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-900">
              {isMl ? 'ടിക്കോ · അധ്യാപകൻ' : 'TIKO · Teacher'}
            </span>
            <span>
              {expression === 'funny' || gesture === 'joking'
                ? isMl
                  ? 'തമാശയോടെ പഠിക്കാം'
                  : 'Playful Class'
                : isMl
                  ? 'മലയാളം'
                  : 'English'}
            </span>
          </div>

          {/* Animated Walking Elephant + Pointer Stick anchored to hand */}
          <div className="relative my-3 flex w-full flex-1 flex-col items-center justify-center overflow-visible">
            <motion.div
              animate={
                activeStride
                  ? {
                      x: [-20, 20, -20],
                      y: [0, -7, 0, -7, 0],
                      rotate: [-1.8, 1.8, -1.8],
                    }
                  : {
                      x: [-8, 8, -8],
                      y: [0, -3, 0],
                      rotate: [-0.8, 0.8, -0.8],
                    }
              }
              transition={{
                duration: activeStride ? 3.4 : 4.8,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="relative inline-flex items-center justify-center will-change-transform"
            >
              {!portraitFailed ? (
                <img
                  src={TEACHER_ELEPHANT_SRC}
                  alt={
                    isMl
                      ? 'നടന്ന് സ്റ്റിക്ക് ചൂണ്ടി പഠിപ്പിക്കുന്ന ആന അധ്യാപകൻ'
                      : 'Elephant teacher walking and pointing with a stick'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => setPortraitFailed(true)}
                  className="h-52 w-auto max-w-full object-contain mix-blend-multiply sm:h-60"
                />
              ) : (
                <div className="flex h-48 w-48 flex-col items-center justify-center text-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-900 font-display text-2xl font-bold text-sky-300">
                    T
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-900">
                    {isMl ? 'ടിക്കോ അധ്യാപകൻ' : 'TIKO Teacher'}
                  </p>
                </div>
              )}

              {/* Teacher Pointer Stick held in the elephant's pointing hand toward the board */}
              <motion.svg
                viewBox="0 0 110 70"
                aria-hidden="true"
                animate={
                  writingActive
                    ? { rotate: [-14, 10, -8, 6, -14] }
                    : { rotate: [-6, 4, -6] }
                }
                transition={{
                  duration: writingActive ? 2.1 : 3.2,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
                style={{ originX: '10%', originY: '82%' }}
                className="pointer-events-none absolute right-[-26px] bottom-[28%] z-20 h-16 w-24 drop-shadow-sm sm:right-[-32px] sm:h-[72px] sm:w-28"
              >
                {/* Wooden handle held in hand */}
                <line
                  x1="10"
                  y1="58"
                  x2="94"
                  y2="12"
                  stroke="#78350f"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
                <line
                  x1="10"
                  y1="58"
                  x2="94"
                  y2="12"
                  stroke="#d97706"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                {/* Grip collar */}
                <circle cx="12" cy="57" r="4.5" fill="#1e293b" />
                {/* Glowing pointer tip aiming at the board & topic visual */}
                <circle cx="96" cy="11" r="6" fill="#fde047" fillOpacity="0.4" />
                <circle cx="96" cy="11" r="3.5" fill="#facc15" stroke="#b45309" strokeWidth="1" />
              </motion.svg>
            </motion.div>

            {/* Walking Floor Shadow */}
            <motion.div
              aria-hidden="true"
              animate={
                activeStride
                  ? { x: [-20, 20, -20], scaleX: [0.95, 1.06, 0.92, 1.06, 0.95] }
                  : { x: [-8, 8, -8], scaleX: [0.97, 1.02, 0.97] }
              }
              transition={{
                duration: activeStride ? 3.4 : 4.8,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="mt-1 h-3 w-36 rounded-full bg-slate-900/15 blur-[2px]"
            />
          </div>

          <div className="flex w-full items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <div className="flex h-5 items-end gap-0.5" aria-hidden="true">
                {[0.55, 1, 0.7, 0.9, 0.5].map((ratio, idx) => (
                  <span
                    key={idx}
                    className={`w-1 rounded-sm bg-sky-600 transition-all duration-150 ${
                      isSpeaking ? 'animate-pulse' : 'opacity-35'
                    }`}
                    style={{ height: isSpeaking ? `${Math.round(ratio * 18)}px` : '5px' }}
                  />
                ))}
              </div>
              <span className="text-xs font-medium text-slate-700">{statusLabel}</span>
            </div>

            {onPlayVoice && !compact && (
              <button
                type="button"
                onClick={onPlayVoice}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-3.5 w-3.5" />
                {isMl ? 'ശബ്ദം കേൾക്കൂ' : 'Hear Teacher'}
              </button>
            )}
          </div>
        </div>

        {/* Right: Smart Board with Short Key Notes + Topic Picture (No Spoken Text Wall) */}
        {!compact && (
          <div className="relative flex min-h-[320px] flex-col justify-between rounded-xl bg-slate-950 p-5 text-slate-100 lg:col-span-7">
            <div>
              <div className="mb-3.5 flex items-center justify-between gap-4 border-b border-slate-800 pb-2.5 text-xs">
                <span className="font-display text-sm font-semibold text-white truncate">
                  {whiteboardTitle || (isMl ? 'സ്മാർട്ട് ക്ലാസ്സ് ബോർഡ്' : 'Smart Classroom Board')}
                </span>
                <span className="shrink-0 text-sky-300">
                  {isMl ? 'കുറിപ്പുകളും ചിത്രവും' : 'Key Notes & Picture'}
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-12 md:items-start">
                <div className="md:col-span-6">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    {isMl ? 'പ്രധാന കുറിപ്പുകൾ' : 'Key Notes'}
                  </p>
                  {whiteboardLines.length > 0 ? (
                    <ul className="max-h-56 space-y-2 overflow-y-auto pr-1 text-xs leading-relaxed text-slate-100 sm:text-sm">
                      {whiteboardLines.slice(0, 5).map((line, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <span className="font-mono-num mt-0.5 shrink-0 text-xs font-semibold text-sky-400">
                            {String(i + 1).padStart(2, '0')}.
                          </span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {caption ||
                        (isMl
                          ? 'ഇടതുവശത്ത് നിന്ന് ഒരു പാഠഭാഗം തിരഞ്ഞെടുക്കൂ. പ്രധാന കുറിപ്പുകളും ചിത്രവും ഇവിടെ തെളിയും.'
                          : 'Select a chapter or ask a question below to see concise study notes and topic visuals.')}
                    </p>
                  )}
                </div>

                <div className="md:col-span-6">
                  <TopicIllustrationCard
                    dark
                    visualType={visualType}
                    caption={visualCaption || whiteboardTitle}
                    labels={visualLabels}
                    language={language}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
              <span>
                {isMl
                  ? 'പാഠപുസ്തക സിലബസ് · കുറിപ്പുകളും ചിത്രങ്ങളും'
                  : 'Syllabus Key Notes & Topic Visuals'}
              </span>
              <span className="font-mono-num text-slate-300">
                {whiteboardLines.length > 0
                  ? `${Math.min(5, whiteboardLines.length)} ${isMl ? 'കുറിപ്പുകൾ' : 'notes'}`
                  : isMl
                    ? 'തയ്യാർ'
                    : 'Ready'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
