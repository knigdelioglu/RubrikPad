import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  BoundingBox,
  ColumnRole,
  OcrCellReReadOutput,
  OcrEngineAdapter,
  OcrEngineOptions,
  OcrEngineOutput,
  OcrWordAlternative,
  OcrWordToken,
  Point2D,
  RawGrayImage,
} from './ocrTypes.ts';
import {
  cropGrayImageRegion,
  prepareImageForMlKit,
  upscaleGrayImageBilinear,
} from './imageUtils.ts';

export interface MlKitSymbolPayload {
  symbolIndex: number;
  text: string;
  confidence: number;
  angle: number;
  bbox: BoundingBox;
}

export interface MlKitElementPayload {
  elementIndex: number;
  text: string;
  confidence: number;
  angle: number;
  recognizedLanguage?: string;
  bbox: BoundingBox;
  cornerPoints?: Point2D[];
  symbols?: MlKitSymbolPayload[];
}

export interface MlKitLinePayload {
  lineIndex: number;
  text: string;
  confidence: number;
  angle: number;
  recognizedLanguage?: string;
  bbox: BoundingBox;
  cornerPoints?: Point2D[];
  elements: MlKitElementPayload[];
}

export interface MlKitBlockPayload {
  blockIndex: number;
  text: string;
  recognizedLanguage?: string;
  bbox: BoundingBox;
  cornerPoints?: Point2D[];
  lines: MlKitLinePayload[];
}

export interface MlKitRecognizeResponse {
  text: string;
  imageWidth: number;
  imageHeight: number;
  elapsedMs: number;
  isLocalOnly: true;
  blocks: MlKitBlockPayload[];
}

export interface MlKitCapabilitiesResponse {
  available: boolean;
  engineId: string;
  engineName: string;
  isLocalOnly: boolean;
  script: string;
}

export interface MlKitTextRecognitionPluginContract {
  getCapabilities(): Promise<MlKitCapabilitiesResponse>;
  recognizeText(options: {
    base64Image: string;
    rotationDegrees?: number;
  }): Promise<MlKitRecognizeResponse>;
}

export const MlKitTextRecognitionBridge =
  registerPlugin<MlKitTextRecognitionPluginContract>('MlKitTextRecognition');

const TURKISH_ROSTER_LEXICON: readonly string[] = [
  'ADI', 'SOYADI', 'NO', 'OKUL', 'SIRA', 'SINIF', 'CİNSİYET', 'KIZ', 'ERKEK', 'AÇIKLAMA',
  'AHMET', 'ALİ', 'AYŞE', 'ARDA', 'ASLI', 'BARIŞ', 'BERK', 'BURAK', 'BÜŞRA', 'CAN', 'CEM',
  'DEFNE', 'DENİZ', 'DİLA', 'DOĞA', 'ECE', 'EDA', 'EFE', 'ELİF', 'EMİR', 'EMRE', 'ENES',
  'EREN', 'ESRA', 'EYLÜL', 'FATMA', 'FURKAN', 'GAMZE', 'GÖKÇE', 'GÖKHAN', 'GÜL', 'GÜNEŞ',
  'HAKAN', 'HALİL', 'HASAN', 'HİLAL', 'HÜSEYİN', 'İBRAHİM', 'İREM', 'İSMAİL', 'KAAN',
  'KADİR', 'KEMAL', 'KEREM', 'KÜBRA', 'LEVENT', 'MEHMET', 'MELİS', 'MELİKE', 'MERT',
  'MERVE', 'MUHAMMED', 'MURAT', 'MUSTAFA', 'NAZ', 'NECATİ', 'NİSA', 'NUR', 'OĞUZ', 'ONUR',
  'ORHAN', 'OSMAN', 'ÖMER', 'ÖZGE', 'ÖZGÜR', 'PELİN', 'RABİA', 'SELİN', 'SEMİH', 'SERKAN',
  'SEVGİ', 'SILA', 'SİNAN', 'SÜLEYMAN', 'ŞEYMA', 'TARIK', 'TOLGA', 'TUĞBA', 'UĞUR', 'UMUT',
  'YAĞMUR', 'YASİN', 'YAVUZ', 'YUNUS', 'YUSUF', 'ZEYNEP', 'ZİŞAN',
  'AKIN', 'ARSLAN', 'ASLAN', 'ATMACA', 'AYDIN', 'BAŞ', 'BAYRAK', 'BULUT', 'ÇELİK', 'ÇETİN',
  'ÇİÇEK', 'DEMİR', 'DOĞAN', 'ERDOĞAN', 'GÜLER', 'GÜN', 'GÜNDÜZ', 'GÜNEŞ', 'IŞIK', 'KARA',
  'KARACA', 'KAYA', 'KILIÇ', 'KOÇ', 'KORKMAZ', 'KURT', 'ÖZ', 'ÖZDEMİR', 'ÖZTÜRK', 'POLAT',
  'SAĞLAM', 'SARI', 'ŞAHİN', 'ŞEN', 'TAŞ', 'TEKİN', 'TOPRAK', 'TUNÇ', 'TURAN', 'ÜNAL',
  'YALÇIN', 'YAVUZ', 'YILDIRIM', 'YILMAZ', 'YÜCEL',
];

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(buf: Uint8Array): number {
  let a = 1, b = 0;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32(arr: Uint8Array, off: number, val: number): void {
  arr[off] = (val >>> 24) & 0xff;
  arr[off + 1] = (val >>> 16) & 0xff;
  arr[off + 2] = (val >>> 8) & 0xff;
  arr[off + 3] = val & 0xff;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2] + chars[((b0 & 3) << 4) | (b1 >> 4)]
      + (i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=')
      + (i + 2 < bytes.length ? chars[b2 & 63] : '=');
  }
  return out;
}

/** Pure TS uncompressed grayscale PNG encoder for the Capacitor ML Kit bridge. */
export function encodeGrayImageToPngBase64(image: RawGrayImage): string {
  const { width, height, data } = image;
  const raw = new Uint8Array(height * (1 + width));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width)] = 0;
    raw.set(data.subarray(y * width, y * width + width), y * (1 + width) + 1);
  }
  const blockCount = Math.max(1, Math.ceil(raw.length / 65535));
  const zlib = new Uint8Array(2 + blockCount * 5 + raw.length + 4);
  zlib[0] = 0x78; zlib[1] = 0x01;
  let z = 2, src = 0;
  for (let b = 0; b < blockCount; b++) {
    const len = Math.min(65535, raw.length - src);
    const nlen = (~len) & 0xffff;
    zlib[z++] = b === blockCount - 1 ? 1 : 0;
    zlib[z++] = len & 0xff; zlib[z++] = (len >>> 8) & 0xff;
    zlib[z++] = nlen & 0xff; zlib[z++] = (nlen >>> 8) & 0xff;
    zlib.set(raw.subarray(src, src + len), z);
    z += len; src += len;
  }
  writeU32(zlib, z, adler32(raw));
  const png = new Uint8Array(8 + 25 + 12 + zlib.length + 12);
  let p = 0;
  png.set([137, 80, 78, 71, 13, 10, 26, 10], p); p += 8;
  writeU32(png, p, 13); p += 4;
  const ihdr = p;
  png.set([73, 72, 68, 82], p); p += 4;
  writeU32(png, p, width); p += 4; writeU32(png, p, height); p += 4;
  png[p++] = 8; png[p++] = 0; png[p++] = 0; png[p++] = 0; png[p++] = 0;
  writeU32(png, p, crc32(png.subarray(ihdr, p))); p += 4;
  writeU32(png, p, zlib.length); p += 4;
  const idat = p;
  png.set([73, 68, 65, 84], p); p += 4;
  png.set(zlib, p); p += zlib.length;
  writeU32(png, p, crc32(png.subarray(idat, p))); p += 4;
  writeU32(png, p, 0); p += 4;
  const iend = p;
  png.set([73, 69, 78, 68], p); p += 4;
  writeU32(png, p, crc32(png.subarray(iend, p)));
  return bytesToBase64(png);
}

function asciiFoldTurkish(s: string): string {
  return s
    .replace(/Ç/g, 'C').replace(/Ğ/g, 'G').replace(/İ/g, 'I')
    .replace(/Ö/g, 'O').replace(/Ş/g, 'S').replace(/Ü/g, 'U');
}

function normalizeConfidence(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw <= 1 ? Math.round(raw * 100) : Math.round(Math.min(100, raw));
}

/** Normalizes Turkish ML Kit tokens without artificially inflating confidence. */
export function normalizeMlKitTurkishToken(
  rawText: string,
  rawConfidence: number,
  roleHint?: ColumnRole
): { text: string; confidence: number; alternatives: OcrWordAlternative[] } {
  const alternatives: OcrWordAlternative[] = [];
  const stripped = rawText
    .normalize('NFC')
    .replace(/^[|[\](){}_—–\-.,:;!'"`~]+/, '')
    .replace(/[|[\](){}_—–\-.,:;!'"`~]+$/, '')
    .trim();
  if (!stripped) return { text: '', confidence: 0, alternatives };

  const upper = stripped
    .replace(/i\u0307/g, 'i').replace(/I\u0307/g, 'İ')
    .replace(/i/g, 'İ').replace(/ı/g, 'I')
    .toLocaleUpperCase('tr-TR').replace(/I\u0307/g, 'İ');

  const baseConf = normalizeConfidence(rawConfidence);
  const digitCount = (upper.match(/[0-9]/g) || []).length;
  const lookalikeCount = (upper.match(/[0-9OÖDIİLl|SŞBZ]/g) || []).length;
  const isNumeric =
    roleHint === 'studentNumber' || roleHint === 'sequence' ||
    (digitCount >= 1 && lookalikeCount === upper.length && upper.length <= 6 &&
      (digitCount >= Math.ceil(upper.length * 0.5) || upper.length <= 2));

  if (isNumeric) {
    const digits = upper
      .replace(/[OÖD]/g, '0').replace(/[IİLl|]/g, '1')
      .replace(/[SŞ]/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
    if (/^\d+$/.test(digits)) {
      if (digits !== upper) {
        alternatives.push({ text: upper, confidence: Math.max(0, baseConf - 8), reason: 'Harf/rakam benzerliği' });
      }
      return { text: digits, confidence: digits !== upper ? Math.max(0, baseConf - 3) : baseConf, alternatives };
    }
  }

  if (upper.length >= 2 && /[A-ZÇĞİÖŞÜ]/.test(upper)) {
    if (TURKISH_ROSTER_LEXICON.includes(upper)) return { text: upper, confidence: baseConf, alternatives };
    const folded = asciiFoldTurkish(upper);
    const match = TURKISH_ROSTER_LEXICON.find((w) => asciiFoldTurkish(w) === folded);
    if (match && match !== upper) {
      alternatives.push({ text: upper, confidence: baseConf, reason: 'Ham ML Kit okuması' });
      return { text: match, confidence: baseConf > 0 ? Math.max(1, baseConf - 2) : 0, alternatives };
    }
  }

  return { text: upper, confidence: baseConf, alternatives };
}

/** Converts ML Kit `Blocks -> Lines -> Elements -> Symbols` into calibrated `OcrWordToken[]`. */
export function convertMlKitResponseToWordTokens(
  response: MlKitRecognizeResponse,
  verticalGridLinesX: number[] = []
): OcrWordToken[] {
  const tokens: OcrWordToken[] = [];
  let seq = 1;
  const crossedGrid = (xA: number, xB: number) =>
    verticalGridLinesX.some((vx) => vx > Math.min(xA, xB) + 1 && vx < Math.max(xA, xB) - 1);

  for (const block of response.blocks || []) {
    for (const line of block.lines || []) {
      for (const elem of line.elements || []) {
        const rawElemConf = normalizeConfidence(elem.confidence);
        const symbols = elem.symbols || [];
        const parts: Array<{ text: string; bbox: BoundingBox; confidence: number; symbolConfidences: number[] }> = [];

        if (symbols.length >= 2) {
          let cur: MlKitSymbolPayload[] = [];
          const flush = () => {
            if (cur.length === 0) return;
            const symConfs = cur.map((s) => normalizeConfidence(s.confidence));
            const avg = symConfs.reduce((a, b) => a + b, 0) / symConfs.length;
            const conf = rawElemConf > 0 && avg > 0 ? Math.min(rawElemConf, avg) : avg || rawElemConf;
            parts.push({
              text: cur.map((s) => s.text).join(''),
              bbox: {
                x0: Math.min(...cur.map((s) => s.bbox.x0)),
                y0: Math.min(...cur.map((s) => s.bbox.y0)),
                x1: Math.max(...cur.map((s) => s.bbox.x1)),
                y1: Math.max(...cur.map((s) => s.bbox.y1)),
              },
              confidence: conf,
              symbolConfidences: symConfs,
            });
            cur = [];
          };
          for (let i = 0; i < symbols.length; i++) {
            const sym = symbols[i];
            if (sym.text === '|' || sym.text === '¦') { flush(); continue; }
            if (
              /^[.,:)\-/]$/.test(sym.text) && cur.length >= 1 && cur.length <= 2 &&
              cur.every((c) => /^\d$/.test(c.text)) && i + 1 < symbols.length && /^\d$/.test(symbols[i + 1].text)
            ) { flush(); continue; }
            if (cur.length > 0) {
              const prev = cur[cur.length - 1];
              const gap = sym.bbox.x0 - prev.bbox.x1;
              const h = Math.max(8, prev.bbox.y1 - prev.bbox.y0);
              const isSeqToNum = cur.length <= 2 && cur.every((c) => /^\d$/.test(c.text)) && /^\d$/.test(sym.text);
              if (crossedGrid(prev.bbox.x1, sym.bbox.x0) || gap > h * (isSeqToNum ? 0.36 : 0.85)) flush();
            }
            cur.push(sym);
          }
          flush();
        } else {
          const text = (elem.text || '').trim();
          const m = text.match(/^(\d{1,2})(?:\s*[.|¦,:)\-/]\s*|\s+)(\d{2,6})$/);
          const segs = m ? [m[1], m[2]] : text.split(/[|¦]+/).filter(Boolean);
          if (segs.length <= 1) {
            parts.push({ text: elem.text, bbox: elem.bbox, confidence: rawElemConf, symbolConfidences: [] });
          } else {
            const w = Math.max(1, elem.bbox.x1 - elem.bbox.x0);
            const len = Math.max(1, elem.text.length);
            let off = 0;
            for (const seg of segs) {
              const x0 = Math.round(elem.bbox.x0 + (off / len) * w);
              const x1 = Math.round(elem.bbox.x0 + ((off + seg.length) / len) * w);
              parts.push({ text: seg, bbox: { x0, y0: elem.bbox.y0, x1: Math.max(x0 + 4, x1), y1: elem.bbox.y1 }, confidence: rawElemConf, symbolConfidences: [] });
              off += seg.length + 1;
            }
          }
        }

        for (const sub of parts) {
          const m = sub.text.trim().match(/^(\d{1,2})\s*[.,:)\-/]\s*(\d{2,6})$/);
          const items = m ? [m[1], m[2]] : [sub.text];
          items.forEach((rawItem, idx) => {
            const norm = normalizeMlKitTurkishToken(rawItem, sub.confidence);
            if (!norm.text) return;
            const totalW = Math.max(1, sub.bbox.x1 - sub.bbox.x0);
            const bbox = items.length === 1
              ? sub.bbox
              : {
                  x0: idx === 0 ? sub.bbox.x0 : Math.round(sub.bbox.x0 + totalW * 0.42),
                  y0: sub.bbox.y0,
                  x1: idx === 0 ? Math.round(sub.bbox.x0 + totalW * 0.38) : sub.bbox.x1,
                  y1: sub.bbox.y1,
                };
            tokens.push({
              id: `mlkit-tok-${seq++}`,
              text: norm.text,
              confidence: norm.confidence,
              bbox,
              baselineY: bbox.y1,
              skewDeg: line.angle || 0,
              blockIndex: block.blockIndex,
              lineIndex: line.lineIndex,
              elementIndex: elem.elementIndex,
              symbolConfidences: sub.symbolConfidences,
              alternatives: norm.alternatives,
            });
          });
        }
      }
    }
  }
  return tokens;
}

export function isNativeMlKitAvailable(): boolean {
  try {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/** Android native Google ML Kit v2 adapter (on-device, offline, KVKK-safe). */
export class CapacitorMlKitOcrEngine implements OcrEngineAdapter {
  public readonly engineId = 'google-mlkit-android-v2';
  public readonly engineName = 'Google ML Kit v2';
  public readonly isLocalOnly = true as const;
  private customBridge?: MlKitTextRecognitionPluginContract;

  constructor(customBridge?: MlKitTextRecognitionPluginContract) {
    this.customBridge = customBridge;
  }

  public isNativeAndroidAvailable(): boolean {
    return Boolean(this.customBridge) || isNativeMlKitAvailable();
  }

  public async recognizeImage(image: RawGrayImage, options: OcrEngineOptions = {}): Promise<OcrEngineOutput> {
    if (!this.isNativeAndroidAvailable()) {
      throw new Error('Kamera tarama yalnızca Android cihazda çalışır. Excel veya metin aktarımı kullanın.');
    }
    const preprocessing = prepareImageForMlKit(image, options.preprocessing);
    const base64Image = encodeGrayImageToPngBase64(preprocessing.grayImage);
    const bridge = this.customBridge ?? MlKitTextRecognitionBridge;
    const response = await bridge.recognizeText({ base64Image, rotationDegrees: 0 });
    return {
      engineId: this.engineId,
      engineName: this.engineName,
      requestedEngineId: this.engineId,
      requestedEngineName: this.engineName,
      fallbackOccurred: false,
      isLocalOnly: true,
      words: convertMlKitResponseToWordTokens(response),
      preprocessing,
    };
  }

  public async recognizeCellRegion(
    image: RawGrayImage,
    bbox: BoundingBox,
    roleHint: ColumnRole
  ): Promise<OcrCellReReadOutput> {
    if (!this.isNativeAndroidAvailable()) return { text: '', confidence: 0, alternatives: [] };
    const pad = 6;
    const x0 = Math.max(0, Math.floor(bbox.x0 - pad));
    const y0 = Math.max(0, Math.floor(bbox.y0 - pad));
    const w = Math.max(1, Math.min(image.width - x0, Math.ceil(bbox.x1 + pad) - x0 + 1));
    const h = Math.max(1, Math.min(image.height - y0, Math.ceil(bbox.y1 + pad) - y0 + 1));
    const upscaled = upscaleGrayImageBilinear(cropGrayImageRegion(image, x0, y0, w, h), 2);
    const bridge = this.customBridge ?? MlKitTextRecognitionBridge;
    const res = await bridge.recognizeText({ base64Image: encodeGrayImageToPngBase64(upscaled), rotationDegrees: 0 });
    const tokens = convertMlKitResponseToWordTokens(res);
    if (tokens.length === 0) return { text: '', confidence: 0, alternatives: [] };
    const norm = tokens.map((t) => normalizeMlKitTurkishToken(t.text, t.confidence, roleHint));
    return {
      text: norm.map((p) => p.text).filter(Boolean).join(' ').trim(),
      confidence: Math.round(norm.reduce((s, p) => s + p.confidence, 0) / norm.length),
      alternatives: norm.flatMap((p) => p.alternatives),
    };
  }
}

export const defaultMlKitOcrEngine = new CapacitorMlKitOcrEngine();
