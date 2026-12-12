import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDF_UPLOAD_DIR } from './db.ts';
import { analyzePdfChaptersFromPages, ocrScannedPdfWithGemini } from './gemini.ts';

const GEMINI_INLINE_OCR_LIMIT_BYTES = 18 * 1024 * 1024;
const RANGE_STREAM_THRESHOLD_BYTES = 50 * 1024 * 1024;

function resolveConfinedPdfPath(filePathOrName: string): string {
  const baseDir = path.resolve(PDF_UPLOAD_DIR);
  const resolved = path.resolve(baseDir, path.basename(filePathOrName));
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

class NodeFileRangeTransport extends pdfjsLib.PDFDataRangeTransport {
  private fd: number | null;

  constructor(filePath: string, length: number, initialData: Uint8Array) {
    super(length, initialData, false);
    this.fd = fs.openSync(filePath, 'r');
  }

  requestDataRange(begin: number, end: number) {
    if (this.fd === null) return;
    const size = Math.max(0, end - begin);
    if (size === 0) {
      this.onDataRange(begin, new Uint8Array(0));
      return;
    }
    const buf = Buffer.allocUnsafe(size);
    const bytesRead = fs.readSync(this.fd, buf, 0, size, begin);
    this.onDataRange(begin, new Uint8Array(buf.buffer, buf.byteOffset, bytesRead));
  }

  closeHandle() {
    if (this.fd !== null) {
      try {
        fs.closeSync(this.fd);
      } catch {
        // ignore close errors
      }
      this.fd = null;
    }
  }

  override abort() {
    this.closeHandle();
    super.abort();
  }
}

export function generatePdfStorageFilename(): string {
  return `${crypto.randomUUID()}.pdf`;
}

export function validatePdfFile(filePath: string, originalName: string, mimeType: string): number {
  const resolved = resolveConfinedPdfPath(filePath);
  const lower = originalName.toLowerCase();
  if (!lower.endsWith('.pdf') && mimeType !== 'application/pdf') {
    throw new Error('Only PDF files (.pdf) are permitted.');
  }
  const stats = fs.statSync(resolved);
  if (stats.size === 0) {
    throw new Error('Uploaded PDF file is empty.');
  }

  // Validate magic bytes %PDF- using a 5-byte file descriptor read (supports multi-GB files)
  const fd = fs.openSync(resolved, 'r');
  try {
    const headerBuf = Buffer.alloc(5);
    const bytesRead = fs.readSync(fd, headerBuf, 0, 5, 0);
    const header = headerBuf.subarray(0, bytesRead).toString('ascii');
    if (!header.startsWith('%PDF-')) {
      throw new Error('Invalid PDF signature. Please upload a valid textbook PDF.');
    }
  } finally {
    fs.closeSync(fd);
  }

  return stats.size;
}

export function deletePdfSafely(storageFilename: string) {
  const resolved = resolveConfinedPdfPath(storageFilename);
  if (fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

export async function extractPdfPagesAndChaptersFromFile(
  storageFilename: string,
  originalName: string,
  fileSizeBytes: number
) {
  const resolved = resolveConfinedPdfPath(storageFilename);
  let transport: NodeFileRangeTransport | null = null;
  let pdfDoc: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']> | null = null;

  let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

  try {
    if (fileSizeBytes > RANGE_STREAM_THRESHOLD_BYTES) {
      const initialLen = Math.min(65536, fileSizeBytes);
      const initialBuf = Buffer.allocUnsafe(initialLen);
      const fd = fs.openSync(resolved, 'r');
      let readBytes = 0;
      try {
        readBytes = fs.readSync(fd, initialBuf, 0, initialLen, 0);
      } finally {
        fs.closeSync(fd);
      }
      transport = new NodeFileRangeTransport(
        resolved,
        fileSizeBytes,
        new Uint8Array(initialBuf.buffer, initialBuf.byteOffset, readBytes)
      );
      loadingTask = pdfjsLib.getDocument({
        range: transport,
        rangeChunkSize: 65536,
        useSystemFonts: true,
      });
      pdfDoc = await loadingTask.promise;
    } else {
      const fileBuf = fs.readFileSync(resolved);
      loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(fileBuf.buffer, fileBuf.byteOffset, fileBuf.byteLength),
        useSystemFonts: true,
      });
      pdfDoc = await loadingTask.promise;
    }

    const pageCount = pdfDoc.numPages;
    const pages: Array<{ pageNumber: number; text: string }> = [];
    let totalChars = 0;

    for (let i = 1; i <= Math.min(pageCount, 80); i++) {
      const page = await pdfDoc.getPage(i);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      const text = strings.join(' ').replace(/\s+/g, ' ').trim();
      totalChars += text.length;
      pages.push({ pageNumber: i, text });
    }

    const avgCharsPerPage = totalChars / Math.max(1, pages.length);
    let isScanned = false;
    let finalPages = pages;
    let chapters;

    if (avgCharsPerPage < 50) {
      isScanned = true;
      if (fileSizeBytes <= GEMINI_INLINE_OCR_LIMIT_BYTES) {
        const fileBuf = fs.readFileSync(resolved);
        const ocrResult = await ocrScannedPdfWithGemini(fileBuf, originalName);
        finalPages = ocrResult.pages;
        chapters = ocrResult.chapters;
      } else {
        const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(1);
        finalPages = [
          {
            pageNumber: 1,
            text: `Scanned PDF "${originalName}" (${sizeMb} MB, ${pageCount} pages) saved in your ZUVORA library. Ask TIKO questions about any topic from this textbook.`,
          },
        ];
        chapters = [
          {
            title: `Scanned Textbook (${pageCount} pages · ${sizeMb} MB)`,
            pageStart: 1,
            pageEnd: Math.max(1, pageCount),
            summary: `Full ${sizeMb} MB scanned PDF stored securely. Upload individual scanned chapters under 18 MB for deep page-by-page image OCR, or study directly with TIKO.`,
          },
        ];
      }
    } else {
      chapters = await analyzePdfChaptersFromPages(finalPages, originalName);
    }

    const structuredChapters = chapters.map((ch, idx) => {
      const chapterPages = finalPages.filter(
        (p) => p.pageNumber >= ch.pageStart && p.pageNumber <= ch.pageEnd
      );
      const extractedText = chapterPages
        .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
        .join('\n\n');

      return {
        chapterIndex: idx + 1,
        title: ch.title,
        pageStart: ch.pageStart,
        pageEnd: ch.pageEnd,
        summary: ch.summary,
        extractedText:
          extractedText ||
          finalPages.map((p) => `[Page ${p.pageNumber}]\n${p.text}`).join('\n\n'),
      };
    });

    return {
      pageCount,
      isScanned,
      chapters: structuredChapters,
    };
  } finally {
    if (pdfDoc) {
      try {
        await pdfDoc.cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // ignore cleanup errors
      }
    }
    transport?.closeHandle();
  }
}
