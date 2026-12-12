import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, FileCode2, QrCode, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { LanguageCode } from '../types';

interface PWAInstallButtonProps {
  language?: LanguageCode;
}

function getAndroidInstallUrl(): string {
  if (typeof window === 'undefined') return '/';
  const origin = window.location.origin;
  return origin.includes('://ais-dev-') ? origin.replace('://ais-dev-', '://ais-pre-') : origin;
}

export function PWAInstallButton({ language = 'en' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<'phone' | 'apk'>('phone');
  const [dismissed, setDismissed] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const isMl = language === 'ml';

  const androidUrl = getAndroidInstallUrl();

  useEffect(() => {
    if (!showGuide) return;
    QRCode.toDataURL(androidUrl, {
      width: 192,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [showGuide, androidUrl]);

  if (isInstalled) {
    return null;
  }

  async function handleInstallClick() {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  }

  function handleCopyUrl() {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(androidUrl).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  function handleDownloadCapacitorConfig() {
    const config = {
      appId: 'com.zuvora.academy',
      appName: 'ZUVORA AI Academy',
      webDir: 'dist',
      server: {
        url: androidUrl,
        cleartext: false,
      },
      android: {
        allowMixedContent: false,
        backgroundColor: '#0f172a',
      },
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'capacitor.config.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      {!dismissed && (
        <div className="border-b border-slate-200 bg-slate-900 text-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <div className="flex items-center gap-2.5 text-xs">
              <Smartphone className="h-4 w-4 shrink-0 text-sky-400" />
              <span className="font-medium text-slate-100">
                {isMl
                  ? 'ഇത് നിങ്ങളുടെ ആൻഡ്രോയിഡ് ഫോണിൽ നേരിട്ട് ആപ്പായി ഇൻസ്റ്റാൾ ചെയ്യാം (QR കോഡ് / 1-ടാപ്പ്)'
                  : 'Install ZUVORA as an Android App on your phone via 1-tap or QR scan'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleInstallClick}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                {isMl ? 'ആൻഡ്രോയിഡ് ആപ്പ്' : 'Get Android App'}
              </button>
              <button
                onClick={() => setDismissed(true)}
                aria-label={isMl ? 'അടയ്ക്കുക' : 'Dismiss install banner'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-950">
                  {isIOS
                    ? isMl
                      ? 'ഫോണിൽ ആപ്പായി ഇൻസ്റ്റാൾ ചെയ്യൂ'
                      : 'Install ZUVORA Mobile App'
                    : isMl
                      ? 'ആൻഡ്രോയിഡ് ആപ്പ് ആക്കാനും ഇൻസ്റ്റാൾ ചെയ്യാനും'
                      : 'Install ZUVORA as an Android App'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isMl
                    ? 'നിങ്ങളുടെ ആൻഡ്രോയിഡ് ഫോണിൽ ഫുൾ-സ്ക്രീൻ ആപ്പ് പോലെ ഉപയോഗിക്കാം'
                    : 'Runs full-screen on Android with home screen icon & offline lessons'}
                </p>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!isIOS && (
              <div className="mt-4 flex rounded-lg bg-slate-100 p-1">
                <button
                  onClick={() => setActiveTab('phone')}
                  className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === 'phone' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {isMl ? 'ഫോണിൽ ഇൻസ്റ്റാൾ (QR)' : 'Install on Phone'}
                </button>
                <button
                  onClick={() => setActiveTab('apk')}
                  className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === 'apk' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  {isMl ? 'APK ഫയൽ ഉണ്ടാക്കാൻ' : 'Export APK / Studio'}
                </button>
              </div>
            )}

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-700">
                <li>
                  1. {isMl ? 'സഫാരി ബ്രൗസറിന്റെ താഴെയുള്ള Share ബട്ടൺ അമർത്തുക.' : 'Tap the Share icon in the Safari toolbar.'}
                </li>
                <li>
                  2. {isMl ? 'താഴേക്ക് സ്ക്രോൾ ചെയ്ത് Add to Home Screen തിരഞ്ഞെടുക്കുക.' : 'Scroll down and tap Add to Home Screen.'}
                </li>
                <li>
                  3. {isMl ? 'Add അമർത്തിയാൽ ZUVORA ആപ്പ് ഫോണിൽ ലഭിക്കും.' : 'Tap Add to launch ZUVORA as an app.'}
                </li>
              </ol>
            ) : activeTab === 'phone' ? (
              <div className="mt-4 space-y-4 text-sm leading-relaxed text-slate-700">
                {isInIframe && (
                  <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
                    {isMl
                      ? 'താഴെയുള്ള QR കോഡ് നിങ്ങളുടെ ആൻഡ്രോയിഡ് ഫോൺ ക്യാമറ ഉപയോഗിച്ച് സ്കാൻ ചെയ്ത് Chrome-ൽ തുറക്കൂ.'
                      : 'Scan this QR code with your Android phone camera to open directly in Chrome and install in 1 tap.'}
                  </p>
                )}

                <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row">
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="Android App QR Code"
                      className="h-36 w-36 shrink-0 rounded-lg border border-slate-200 bg-white p-1.5"
                    />
                  )}
                  <ol className="space-y-2 text-xs leading-relaxed text-slate-700">
                    <li>
                      <strong>1.</strong>{' '}
                      {isMl
                        ? 'ആൻഡ്രോയിഡ് ഫോണിൽ QR സ്കാൻ ചെയ്യുക അല്ലെങ്കിൽ ലിങ്ക് കോപ്പി ചെയ്ത് Chrome-ൽ തുറക്കുക.'
                        : 'Scan the QR code or open the link in Chrome on your Android phone.'}
                    </li>
                    <li>
                      <strong>2.</strong>{' '}
                      {isMl
                        ? 'Chrome-ൽ വലതുവശത്തുള്ള മെനു (⋮) ടാപ്പ് ചെയ്യുക.'
                        : 'Tap Chrome menu (⋮) in the top right.'}
                    </li>
                    <li>
                      <strong>3.</strong>{' '}
                      {isMl
                        ? '"Install app" അല്ലെങ്കിൽ "Add to Home screen" തിരഞ്ഞെടുത്താൽ ഉടൻ ആപ്പ് ഇൻസ്റ്റാൾ ആകും!'
                        : 'Tap "Install app" or "Add to Home screen" to install ZUVORA on your phone.'}
                    </li>
                  </ol>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
                <p>
                  {isMl
                    ? 'പ്ലേ സ്റ്റോറിലോ വാട്സ്ആപ്പിലോ പങ്കിടാൻ ഒരു APK ഫയൽ വേണമെങ്കിൽ താഴെ പറയുന്ന രണ്ട് വഴികളിലൊന്ന് ഉപയോഗിക്കാം:'
                    : 'To package this live app into a standalone signed .apk or Play Store .aab file:'}
                </p>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    {isMl ? 'വഴി 1: PWABuilder (ഏറ്റവും എളുപ്പം, കോഡിംഗ് വേണ്ട)' : 'Option 1: PWABuilder (No code needed)'}
                  </p>
                  <p>
                    {isMl
                      ? 'താഴെയുള്ള ആപ്പ് ലിങ്ക് കോപ്പി ചെയ്ത് pwabuilder.com തുറന്ന് പേസ്റ്റ് ചെയ്താൽ ഉടൻ Android APK ഡൗൺലോഡ് ചെയ്യാം.'
                      : 'Copy the live app link below, paste it into pwabuilder.com, and click Package for Stores -> Android to download your APK.'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="font-semibold text-slate-900">
                    {isMl ? 'വഴി 2: Android Studio / Capacitor Config' : 'Option 2: Android Studio / Capacitor Wrapper'}
                  </p>
                  <p>
                    {isMl
                      ? 'നിങ്ങളുടെ Android Studio പ്രൊജക്റ്റിലേക്ക് തയ്യാറാക്കിയ capacitor.config.json ഡൗൺലോഡ് ചെയ്യാം:'
                      : 'Download pre-configured capacitor.config.json (com.zuvora.academy) pointing to your live app:'}
                  </p>
                  <button
                    onClick={handleDownloadCapacitorConfig}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {isMl ? 'capacitor.config.json ഡൗൺലോഡ്' : 'Download capacitor.config.json'}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                onClick={handleCopyUrl}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied
                  ? isMl
                    ? 'ലിങ്ക് കോപ്പി ചെയ്തു!'
                    : 'Link Copied!'
                  : isMl
                    ? 'ആപ്പ് ലിങ്ക് കോപ്പി ചെയ്യൂ'
                    : 'Copy Android App Link'}
              </button>
              <button
                onClick={() => setShowGuide(false)}
                className="min-h-[42px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {isMl ? 'അടയ്ക്കുക' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ language = 'en' }: { language?: LanguageCode }) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg md:bottom-4">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>
        {language === 'ml'
          ? 'ഓഫ്‌ലൈൻ മോഡ് — സേവ് ചെയ്ത പാഠങ്ങൾ ലഭ്യമാണ്'
          : 'Offline Mode — Cached lessons remain available'}
      </span>
    </div>
  );
}
