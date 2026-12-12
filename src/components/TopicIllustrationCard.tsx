import type { LanguageCode, TopicVisualType } from '../types';

interface TopicIllustrationCardProps {
  visualType?: TopicVisualType;
  caption?: string;
  labels?: string[];
  language: LanguageCode;
  dark?: boolean;
  compact?: boolean;
}

function getDefaultCaption(visualType: TopicVisualType, language: LanguageCode): string {
  const isMl = language === 'ml';
  switch (visualType) {
    case 'fractions':
      return isMl ? 'ഭിന്നസംഖ്യാ ഭാഗങ്ങളുടെ ചിത്രം' : 'Equal Parts & Fractions';
    case 'solar_system':
      return isMl ? 'സൗരയൂഥവും ഗ്രഹപഥങ്ങളും' : 'Solar System & Orbits';
    case 'fractals':
      return isMl ? 'സ്വയം-സമാന ഫ്രാക്റ്റൽ പാറ്റേൺ' : 'Self-Similar Fractal Pattern';
    case 'solids':
      return isMl ? 'ത്രിമാന രൂപങ്ങളും വശങ്ങളും' : '3D Solids & Projections';
    case 'geometry':
      return isMl ? 'ജ്യാമിതീയ രൂപങ്ങളും കോണുകളും' : 'Shapes, Angles & Circles';
    case 'biology':
      return isMl ? 'ജീവകോശവും ഭാഗങ്ങളും' : 'Living Cell & Organelles';
    case 'water_cycle':
      return isMl ? 'പ്രകൃതിയിലെ ജലചക്രം' : 'The Water Cycle';
    case 'atom':
      return isMl ? 'ആറ്റത്തിന്റെ ഘടനയും ഓർബിറ്റുകളും' : 'Atomic Structure & Electrons';
    case 'circuit':
      return isMl ? 'വൈദ്യുത സർക്യൂട്ട് ചിത്രം' : 'Electric Circuit Flow';
    case 'physics':
      return isMl ? 'ബലവും ഊർജ്ജവും പ്രകാശവും' : 'Force, Waves & Light';
    case 'formula':
      return isMl ? 'പ്രധാന സമവാക്യവും നിയമവും' : 'Core Rule & Formula';
    case 'summary':
      return isMl ? 'പ്രധാന പാഠസംഗ്രഹം' : 'Key Takeaways Summary';
    default:
      return isMl ? 'പാഠഭാഗ ആശയ ചിത്രം' : 'Concept Flow Diagram';
  }
}

export function TopicIllustrationCard({
  visualType = 'diagram',
  caption,
  labels = [],
  language,
  dark = true,
  compact = false,
}: TopicIllustrationCardProps) {
  const displayCaption = caption?.trim() || getDefaultCaption(visualType, language);
  const strokeMain = dark ? '#38bdf8' : '#0284c7';
  const strokeAccent = dark ? '#facc15' : '#d97706';
  const strokeViolet = dark ? '#c084fc' : '#7c3aed';
  const strokeEmerald = dark ? '#34d399' : '#059669';
  const textFill = dark ? '#e2e8f0' : '#0f172a';
  const mutedFill = dark ? '#94a3b8' : '#475569';

  return (
    <div
      className={`rounded-xl border transition-colors ${
        dark
          ? 'border-sky-500/25 bg-slate-900/80 text-slate-100'
          : 'border-sky-200/80 bg-gradient-to-br from-sky-50/70 via-white to-indigo-50/60 text-slate-900'
      } ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={`text-[11px] font-semibold tracking-wide ${
            dark ? 'text-sky-300' : 'text-sky-700'
          }`}
        >
          {language === 'ml' ? 'പാഠചിത്രം' : 'Topic Visual'}
        </span>
        <span
          className={`truncate text-xs font-medium ${
            dark ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          {displayCaption}
        </span>
      </div>

      <div className="flex items-center justify-center">
        <svg
          viewBox="0 0 280 170"
          className={`w-full ${compact ? 'h-28' : 'h-40 sm:h-44'} overflow-visible`}
          role="img"
          aria-label={displayCaption}
        >
          {visualType === 'fractions' && (
            <g>
              {/* Whole circle divided in 4 equal slices with 2 shaded */}
              <circle cx="84" cy="84" r="52" fill={dark ? '#0f172a' : '#f8fafc'} stroke={strokeMain} strokeWidth="2.5" />
              <path d="M84,84 L84,32 A52,52 0 0,1 136,84 Z" fill={strokeMain} fillOpacity="0.45" />
              <path d="M84,84 L136,84 A52,52 0 0,1 84,136 Z" fill={strokeAccent} fillOpacity="0.45" />
              <line x1="32" y1="84" x2="136" y2="84" stroke={strokeMain} strokeWidth="2" />
              <line x1="84" y1="32" x2="84" y2="136" stroke={strokeMain} strokeWidth="2" />
              {/* Equivalent Fraction Bar */}
              <rect x="162" y="42" width="96" height="24" rx="4" fill={dark ? '#0f172a' : '#fff'} stroke={strokeViolet} strokeWidth="2" />
              <rect x="162" y="42" width="48" height="24" rx="4" fill={strokeMain} fillOpacity="0.55" />
              <rect x="162" y="84" width="96" height="24" rx="4" fill={dark ? '#0f172a' : '#fff'} stroke={strokeEmerald} strokeWidth="2" />
              <rect x="162" y="84" width="48" height="24" rx="4" fill={strokeEmerald} fillOpacity="0.5" />
              <line x1="186" y1="84" x2="186" y2="108" stroke={strokeEmerald} strokeWidth="1.5" />
              <line x1="210" y1="84" x2="210" y2="108" stroke={strokeEmerald} strokeWidth="1.5" />
              <line x1="234" y1="84" x2="234" y2="108" stroke={strokeEmerald} strokeWidth="1.5" />
              <text x="210" y="135" textAnchor="middle" fill={textFill} fontSize="14" fontWeight="700">
                1/2 = 2/4
              </text>
            </g>
          )}

          {visualType === 'solar_system' && (
            <g>
              <ellipse cx="140" cy="86" rx="115" ry="52" fill="none" stroke={strokeMain} strokeOpacity="0.35" strokeDasharray="4 4" />
              <ellipse cx="140" cy="86" rx="82" ry="37" fill="none" stroke={strokeViolet} strokeOpacity="0.45" />
              <ellipse cx="140" cy="86" rx="52" ry="23" fill="none" stroke={strokeEmerald} strokeOpacity="0.55" />
              <circle cx="140" cy="86" r="20" fill="#fbbf24" stroke="#f59e0b" strokeWidth="3" />
              <circle cx="192" cy="86" r="6" fill="#38bdf8" />
              <circle cx="72" cy="64" r="8" fill="#34d399" />
              <circle cx="238" cy="112" r="10" fill="#fb7185" />
              <ellipse cx="238" cy="112" rx="17" ry="5" fill="none" stroke="#fde047" strokeWidth="1.5" transform="rotate(-18 238 112)" />
            </g>
          )}

          {visualType === 'fractals' && (
            <g stroke={strokeMain} strokeWidth="2" fill="none">
              <polygon points="140,18 60,150 220,150" fill={strokeMain} fillOpacity="0.1" />
              <polygon points="100,84 180,84 140,150" fill={dark ? '#0f172a' : '#ffffff'} stroke={strokeAccent} />
              <polygon points="120,51 160,51 140,84" fill={dark ? '#0f172a' : '#ffffff'} stroke={strokeViolet} />
              <polygon points="80,117 120,117 100,150" fill={dark ? '#0f172a' : '#ffffff'} stroke={strokeViolet} />
              <polygon points="160,117 200,117 180,150" fill={dark ? '#0f172a' : '#ffffff'} stroke={strokeViolet} />
            </g>
          )}

          {visualType === 'solids' && (
            <g>
              {/* Isometric 3D Cube */}
              <polygon points="85,38 135,58 85,78 35,58" fill={strokeMain} fillOpacity="0.35" stroke={strokeMain} strokeWidth="2" />
              <polygon points="35,58 85,78 85,134 35,114" fill={strokeMain} fillOpacity="0.2" stroke={strokeMain} strokeWidth="2" />
              <polygon points="85,78 135,58 135,114 85,134" fill={strokeViolet} fillOpacity="0.3" stroke={strokeMain} strokeWidth="2" />
              {/* Cylinder */}
              <ellipse cx="206" cy="52" rx="34" ry="12" fill={strokeEmerald} fillOpacity="0.35" stroke={strokeEmerald} strokeWidth="2" />
              <path d="M172,52 L172,122 A34,12 0 0,0 240,122 L240,52" fill={strokeEmerald} fillOpacity="0.18" stroke={strokeEmerald} strokeWidth="2" />
              <ellipse cx="206" cy="122" rx="34" ry="12" fill="none" stroke={strokeEmerald} strokeWidth="1.5" strokeDasharray="3 3" />
            </g>
          )}

          {visualType === 'geometry' && (
            <g>
              <polygon points="105,28 42,138 168,138" fill={strokeMain} fillOpacity="0.16" stroke={strokeMain} strokeWidth="2.5" />
              <path d="M58,138 A18,18 0 0,0 53,121" fill="none" stroke={strokeAccent} strokeWidth="2" />
              <line x1="105" y1="28" x2="105" y2="138" stroke={strokeViolet} strokeWidth="1.8" strokeDasharray="4 4" />
              <circle cx="212" cy="90" r="42" fill={strokeEmerald} fillOpacity="0.15" stroke={strokeEmerald} strokeWidth="2.5" />
              <line x1="212" y1="90" x2="254" y2="90" stroke={strokeAccent} strokeWidth="2.5" />
              <circle cx="212" cy="90" r="3.5" fill={strokeAccent} />
            </g>
          )}

          {visualType === 'biology' && (
            <g>
              {/* Glowing Living Cell */}
              <path
                d="M140,22 C205,22 246,52 246,88 C246,128 202,152 140,152 C74,152 36,125 36,86 C36,48 76,22 140,22 Z"
                fill={strokeEmerald}
                fillOpacity="0.18"
                stroke={strokeEmerald}
                strokeWidth="3"
              />
              <circle cx="140" cy="86" r="28" fill={strokeViolet} fillOpacity="0.45" stroke={strokeViolet} strokeWidth="2.5" />
              <circle cx="146" cy="82" r="9" fill={strokeAccent} fillOpacity="0.8" />
              <ellipse cx="82" cy="70" rx="16" ry="9" fill={strokeMain} fillOpacity="0.45" transform="rotate(-22 82 70)" />
              <ellipse cx="198" cy="108" rx="17" ry="9" fill={strokeMain} fillOpacity="0.45" transform="rotate(18 198 108)" />
              <circle cx="192" cy="58" r="7" fill={strokeAccent} fillOpacity="0.7" />
              <circle cx="88" cy="116" r="8" fill={strokeAccent} fillOpacity="0.7" />
            </g>
          )}

          {visualType === 'water_cycle' && (
            <g>
              <circle cx="46" cy="40" r="18" fill="#fbbf24" />
              {/* Cloud */}
              <path
                d="M148,54 C148,38 164,28 180,34 C190,22 214,24 222,40 C236,42 242,64 224,68 L152,68 C140,68 140,54 148,54 Z"
                fill={dark ? '#e2e8f0' : '#bae6fd'}
                stroke={strokeMain}
                strokeWidth="2"
              />
              {/* Ocean / Water */}
              <path
                d="M28,136 Q70,124 112,136 T196,136 T256,136 L256,154 L28,154 Z"
                fill={strokeMain}
                fillOpacity="0.45"
                stroke={strokeMain}
                strokeWidth="2"
              />
              {/* Evaporation Up Arrows */}
              <path d="M74,118 C68,98 82,82 76,66" fill="none" stroke={strokeAccent} strokeWidth="2.5" strokeDasharray="4 3" />
              <polygon points="76,60 70,70 82,70" fill={strokeAccent} />
              {/* Rain Drops */}
              <line x1="168" y1="78" x2="164" y2="108" stroke={strokeMain} strokeWidth="2.5" strokeLinecap="round" />
              <line x1="190" y1="80" x2="186" y2="112" stroke={strokeMain} strokeWidth="2.5" strokeLinecap="round" />
              <line x1="212" y1="78" x2="208" y2="108" stroke={strokeMain} strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )}

          {visualType === 'atom' && (
            <g>
              <ellipse cx="140" cy="86" rx="92" ry="30" fill="none" stroke={strokeMain} strokeWidth="2" transform="rotate(28 140 86)" />
              <ellipse cx="140" cy="86" rx="92" ry="30" fill="none" stroke={strokeViolet} strokeWidth="2" transform="rotate(-28 140 86)" />
              <ellipse cx="140" cy="86" rx="92" ry="30" fill="none" stroke={strokeEmerald} strokeWidth="2" transform="rotate(90 140 86)" />
              <circle cx="134" cy="82" r="9" fill="#fb7185" />
              <circle cx="146" cy="82" r="9" fill={strokeMain} />
              <circle cx="140" cy="92" r="9" fill={strokeAccent} />
              <circle cx="218" cy="128" r="5" fill={strokeMain} />
              <circle cx="62" cy="128" r="5" fill={strokeViolet} />
              <circle cx="140" cy="18" r="5" fill={strokeEmerald} />
            </g>
          )}

          {visualType === 'circuit' && (
            <g>
              <rect x="46" y="42" width="188" height="90" rx="14" fill="none" stroke={strokeMain} strokeWidth="3" />
              {/* Battery Left */}
              <rect x="34" y="66" width="24" height="42" rx="4" fill={dark ? '#0f172a' : '#fff'} stroke={strokeAccent} strokeWidth="2.5" />
              <line x1="39" y1="78" x2="53" y2="78" stroke={strokeAccent} strokeWidth="3" />
              <line x1="42" y1="94" x2="50" y2="94" stroke={strokeAccent} strokeWidth="2" />
              {/* Glowing Bulb Top */}
              <circle cx="140" cy="42" r="18" fill="#fde047" fillOpacity="0.85" stroke="#eab308" strokeWidth="2.5" />
              <path d="M132,42 Q140,30 148,42" fill="none" stroke="#854d0e" strokeWidth="2" />
              {/* Switch Bottom */}
              <circle cx="122" cy="132" r="4" fill={strokeEmerald} />
              <circle cx="158" cy="132" r="4" fill={strokeEmerald} />
              <line x1="122" y1="132" x2="155" y2="122" stroke={strokeEmerald} strokeWidth="3" />
            </g>
          )}

          {visualType === 'physics' && (
            <g>
              {/* Wave & Prism */}
              <path
                d="M30,88 Q62,36 94,88 T158,88 T222,88 T254,88"
                fill="none"
                stroke={strokeMain}
                strokeWidth="3.5"
              />
              <line x1="28" y1="88" x2="254" y2="88" stroke={mutedFill} strokeWidth="1.5" strokeDasharray="4 4" />
              <polygon points="140,30 105,134 175,134" fill={strokeViolet} fillOpacity="0.16" stroke={strokeViolet} strokeWidth="2" />
              <line x1="168" y1="76" x2="246" y2="54" stroke={strokeAccent} strokeWidth="2.5" />
              <line x1="168" y1="84" x2="246" y2="74" stroke={strokeEmerald} strokeWidth="2.5" />
            </g>
          )}

          {visualType === 'formula' && (
            <g>
              <rect x="34" y="30" width="212" height="106" rx="14" fill={strokeViolet} fillOpacity="0.14" stroke={strokeViolet} strokeWidth="2.5" />
              <text x="140" y="76" textAnchor="middle" fill={strokeAccent} fontSize="22" fontWeight="700" fontFamily="monospace">
                y = f(x) · Δ
              </text>
              <line x1="72" y1="94" x2="208" y2="94" stroke={strokeMain} strokeWidth="2" strokeOpacity="0.6" />
              <text x="140" y="116" textAnchor="middle" fill={textFill} fontSize="13" fontWeight="600">
                {language === 'ml' ? 'ഘട്ടം → ഉദാഹരണം → ഉത്തരം' : 'Rule → Step → Result'}
              </text>
            </g>
          )}

          {visualType === 'summary' && (
            <g>
              <circle cx="140" cy="84" r="54" fill={strokeEmerald} fillOpacity="0.15" stroke={strokeEmerald} strokeWidth="2.5" />
              <polygon
                points="140,36 153,66 186,69 161,91 169,124 140,106 111,124 119,91 94,69 127,66"
                fill={strokeAccent}
                fillOpacity="0.45"
                stroke={strokeAccent}
                strokeWidth="2.5"
              />
            </g>
          )}

          {visualType === 'diagram' && (
            <g>
              <rect x="26" y="56" width="64" height="44" rx="10" fill={strokeMain} fillOpacity="0.2" stroke={strokeMain} strokeWidth="2" />
              <rect x="108" y="28" width="64" height="44" rx="10" fill={strokeViolet} fillOpacity="0.22" stroke={strokeViolet} strokeWidth="2" />
              <rect x="108" y="96" width="64" height="44" rx="10" fill={strokeEmerald} fillOpacity="0.22" stroke={strokeEmerald} strokeWidth="2" />
              <rect x="190" y="56" width="64" height="44" rx="10" fill={strokeAccent} fillOpacity="0.24" stroke={strokeAccent} strokeWidth="2" />
              <path d="M90,74 L108,52 M90,82 L108,118 M172,52 L190,74 M172,118 L190,82" stroke={textFill} strokeOpacity="0.65" strokeWidth="2" />
            </g>
          )}
        </svg>
      </div>

      {labels.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {labels.slice(0, 4).map((lbl, idx) => (
            <span
              key={idx}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                dark
                  ? 'bg-slate-800 text-sky-200 border border-slate-700'
                  : 'bg-white text-sky-900 border border-sky-200'
              }`}
            >
              {lbl}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
