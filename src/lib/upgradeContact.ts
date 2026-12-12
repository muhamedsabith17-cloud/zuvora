import type { LanguageCode } from '../types';

export const DEFAULT_UPGRADE_NUMBER = '9656773532';

export function extractLocalDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return DEFAULT_UPGRADE_NUMBER;
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

export function normalizeWhatsAppDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return `91${DEFAULT_UPGRADE_NUMBER}`;
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildTelUpgradeUrl(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return `tel:+91${DEFAULT_UPGRADE_NUMBER}`;
  if (digits.length === 10) return `tel:+91${digits}`;
  return `tel:+${digits}`;
}

export function buildWhatsAppUpgradeUrl(params: {
  phone?: string;
  planName?: string;
  priceInr?: number;
  studentName?: string;
  studentEmail?: string;
  language?: LanguageCode;
}): string {
  const waDigits = normalizeWhatsAppDigits(params.phone);
  const planText = params.planName
    ? `${params.planName}${typeof params.priceInr === 'number' && params.priceInr > 0 ? ` (₹${params.priceInr}/month)` : ''}`
    : 'ZUVORA PRO Plan';

  const studentLine = params.studentName || params.studentEmail
    ? `\nStudent: ${params.studentName || 'Student'}${params.studentEmail ? ` (${params.studentEmail})` : ''}`
    : '';

  const text =
    params.language === 'ml'
      ? `നമസ്കാരം, എനിക്ക് ZUVORA AI ACADEMY അക്കൗണ്ട് ${planText}-ലേക്ക് അപ്ഗ്രേഡ് (Upgrade) ചെയ്യണം.${studentLine}`
      : `Hello ZUVORA Admin, I would like to upgrade my account to ${planText}.${studentLine}`;

  return `https://wa.me/${waDigits}?text=${encodeURIComponent(text)}`;
}
