import type { PreprocessingOptions, PreprocessingResult, RawGrayImage } from './ocrTypes.ts';

export const MAX_OCR_FILE_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_OCR_IMAGE_DIMENSION_PX = 3200;
export const MAX_OCR_RAW_MEGAPIXELS = 25;

export interface OcrImageDimensionPlan {
  valid: boolean;
  error?: string;
  originalWidth: number;
  originalHeight: number;
  targetWidth: number;
  targetHeight: number;
  downscaleFactor: number;
  wasDownscaled: boolean;
}

export interface LiveScanFrameReadiness {
  contrastScore: number;
  sharpnessScore: number;
  estimatedRowCount: number;
  isReadyToScan: boolean;
  statusLabel: string;
}

const ALLOWED_FTYP_BRANDS = new Set([
  'heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'avif', 'avis',
]);

/** Verifies magic bytes match PNG, JPEG, WEBP, BMP, GIF, or HEIC/AVIF while blocking SVG/XML/HTML/video. */
export function validateUploadedImageMagicBytes(
  headerBytes: Uint8Array,
  mimeType?: string
): { valid: boolean; detectedFormat?: 'png' | 'jpeg' | 'webp'; error?: string } {
  const mime = (mimeType || '').trim().toLowerCase();
  if (mime.includes('svg') || mime.includes('xml') || mime.includes('html')) {
    return {
      valid: false,
      error: 'Güvenlik nedeniyle SVG/XML dosyaları kabul edilmez. PNG, JPEG veya WEBP seçin.',
    };
  }
  if (!headerBytes || headerBytes.byteLength < 4) {
    return { valid: false, error: 'Görsel dosyası boş veya geçersiz başlık içeriyor.' };
  }
  const b = headerBytes;
  if (
    b.byteLength >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e &&
    b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return { valid: true, detectedFormat: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { valid: true, detectedFormat: 'jpeg' };
  }
  if (
    b.byteLength >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 &&
    b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return { valid: true, detectedFormat: 'webp' };
  if (b.byteLength >= 6 && b[0] === 0x42 && b[1] === 0x4d) {
    return { valid: true, detectedFormat: 'png' };
  }
  if (b.byteLength >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) {
    return { valid: true, detectedFormat: 'png' };
  }
  if (b.byteLength >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (ALLOWED_FTYP_BRANDS.has(brand)) return { valid: true, detectedFormat: 'jpeg' };
  }
  return {
    valid: false,
    error: 'Geçersiz görsel formatı: PNG, JPEG veya WEBP bekleniyor.',
  };
}

/** Validates file size & pixel dimensions and computes a proportional downscale plan. */
export function validateAndPlanOcrImageDimensions(
  width: number,
  height: number,
  fileSizeBytes?: number,
  maxDimensionPx: number = MAX_OCR_IMAGE_DIMENSION_PX
): OcrImageDimensionPlan {
  if (typeof fileSizeBytes === 'number' && fileSizeBytes > MAX_OCR_FILE_SIZE_BYTES) {
    const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Dosya çok büyük (${sizeMb} MB). En fazla 15 MB yükleyin.`,
      originalWidth: width, originalHeight: height,
      targetWidth: width, targetHeight: height, downscaleFactor: 1, wasDownscaled: false,
    };
  }
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    return {
      valid: false, error: 'Görsel boyutları geçersiz.',
      originalWidth: width, originalHeight: height,
      targetWidth: 0, targetHeight: 0, downscaleFactor: 1, wasDownscaled: false,
    };
  }
  const megapixels = (width * height) / 1_000_000;
  if (megapixels > MAX_OCR_RAW_MEGAPIXELS) {
    return {
      valid: false,
      error: `Çözünürlük çok yüksek (${megapixels.toFixed(1)} MP). En fazla ${MAX_OCR_RAW_MEGAPIXELS} MP seçin.`,
      originalWidth: width, originalHeight: height,
      targetWidth: width, targetHeight: height, downscaleFactor: 1, wasDownscaled: false,
    };
  }
  const maxSide = Math.max(width, height);
  if (maxSide > maxDimensionPx && maxDimensionPx > 0) {
    const scale = maxDimensionPx / maxSide;
    return {
      valid: true,
      originalWidth: width, originalHeight: height,
      targetWidth: Math.max(1, Math.round(width * scale)),
      targetHeight: Math.max(1, Math.round(height * scale)),
      downscaleFactor: Number(scale.toFixed(3)),
      wasDownscaled: true,
    };
  }
  return {
    valid: true, originalWidth: width, originalHeight: height,
    targetWidth: width, targetHeight: height, downscaleFactor: 1, wasDownscaled: false,
  };
}

export function rgbaToGrayImage(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): RawGrayImage {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = (rgba[p + 3] ?? 255) < 16
      ? 255
      : Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
  }
  return { width, height, data };
}

export function grayToRgbaBuffer(image: RawGrayImage): Uint8ClampedArray {
  const out = new Uint8ClampedArray(image.width * image.height * 4);
  for (let i = 0, p = 0; i < image.data.length; i++, p += 4) {
    const v = image.data[i];
    out[p] = v; out[p + 1] = v; out[p + 2] = v; out[p + 3] = 255;
  }
  return out;
}

export function cropGrayImageRegion(
  source: RawGrayImage,
  cropX0: number,
  cropY0: number,
  cropWidth: number,
  cropHeight: number
): RawGrayImage {
  const x0 = Math.max(0, Math.min(source.width - 1, Math.round(cropX0)));
  const y0 = Math.max(0, Math.min(source.height - 1, Math.round(cropY0)));
  const w = Math.max(1, Math.min(source.width - x0, Math.round(cropWidth)));
  const h = Math.max(1, Math.min(source.height - y0, Math.round(cropHeight)));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    out.set(source.data.subarray((y0 + y) * source.width + x0, (y0 + y) * source.width + x0 + w), y * w);
  }
  return { width: w, height: h, data: out };
}

export function resizeGrayImageBilinear(image: RawGrayImage, targetWidth: number, targetHeight: number): RawGrayImage {
  const tw = Math.max(1, Math.round(targetWidth));
  const th = Math.max(1, Math.round(targetHeight));
  const out = new Uint8Array(tw * th);
  const scaleX = image.width / tw;
  const scaleY = image.height / th;
  for (let y = 0; y < th; y++) {
    const sy = Math.min(image.height - 1, y * scaleY);
    const y0 = Math.floor(sy);
    const y1 = Math.min(image.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(image.width - 1, x * scaleX);
      const x0 = Math.floor(sx);
      const x1 = Math.min(image.width - 1, x0 + 1);
      const fx = sx - x0;
      const top = image.data[y0 * image.width + x0] * (1 - fx) + image.data[y0 * image.width + x1] * fx;
      const bot = image.data[y1 * image.width + x0] * (1 - fx) + image.data[y1 * image.width + x1] * fx;
      out[y * tw + x] = Math.round(top * (1 - fy) + bot * fy);
    }
  }
  return { width: tw, height: th, data: out };
}

export function upscaleGrayImageBilinear(image: RawGrayImage, factor = 2): RawGrayImage {
  if (factor <= 1) return image;
  return resizeGrayImageBilinear(image, image.width * factor, image.height * factor);
}

export function rotateGrayImage90n(image: RawGrayImage, rotationDeg: 0 | 90 | 180 | 270): RawGrayImage {
  if (rotationDeg === 0) return image;
  const { width, height, data } = image;
  const out = new Uint8Array(width * height);
  if (rotationDeg === 180) {
    for (let i = 0; i < data.length; i++) out[i] = data[data.length - 1 - i];
    return { width, height, data: out };
  }
  const nw = height;
  const nh = width;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = rotationDeg === 90 ? height - 1 - y : y;
      const ny = rotationDeg === 90 ? x : width - 1 - x;
      out[ny * nw + nx] = data[y * width + x];
    }
  }
  return { width: nw, height: nh, data: out };
}

/** Minimal ML Kit preprocessing: optional manual rotation + max-dimension cap. */
export function prepareImageForMlKit(
  image: RawGrayImage,
  options: PreprocessingOptions = {}
): PreprocessingResult {
  const rot = options.manualRotationDeg ?? 0;
  const rotated = rotateGrayImage90n(image, rot);
  const maxDim = options.targetMaxDimension ?? 2048;
  const plan = validateAndPlanOcrImageDimensions(rotated.width, rotated.height, undefined, maxDim);
  const grayImage = plan.wasDownscaled
    ? resizeGrayImageBilinear(rotated, plan.targetWidth, plan.targetHeight)
    : rotated;
  const emptyMask = new Uint8Array(0);
  return {
    grayImage,
    binaryImage: { width: grayImage.width, height: grayImage.height, mask: emptyMask },
    gridLinesRemovedMask: { width: grayImage.width, height: grayImage.height, mask: emptyMask },
    diagnostics: {
      originalWidth: image.width, originalHeight: image.height,
      processedWidth: grayImage.width, processedHeight: grayImage.height,
      appliedRotationDeg: rot, detectedSkewDeg: 0, perspectiveRectified: false,
      upscaleFactor: 1, downscaleFactor: plan.downscaleFactor,
      contrastScore: computeQuickContrast(grayImage),
      horizontalGridLinesY: [], verticalGridLinesX: [], qualityWarnings: [],
    },
  };
}

function computeQuickContrast(image: RawGrayImage): number {
  const { data } = image;
  if (data.length === 0) return 0;
  let min = 255, max = 0;
  const step = Math.max(1, Math.floor(data.length / 2000));
  for (let i = 0; i < data.length; i += step) {
    const v = data[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return Math.round(((max - min) / 255) * 100);
}

/** Lightweight frame readiness indicator for the Android live camera viewfinder. */
export function analyzeLiveScanFrameReadiness(frame: RawGrayImage): LiveScanFrameReadiness {
  const { width, height, data } = frame;
  if (width < 32 || height < 32) {
    return {
      contrastScore: 0, sharpnessScore: 0, estimatedRowCount: 0,
      isReadyToScan: false, statusLabel: 'Kamera bekleniyor',
    };
  }
  const contrastScore = computeQuickContrast(frame);
  let gradSum = 0, edgeCount = 0;
  const sy = Math.max(1, Math.floor(height / 120));
  const sx = Math.max(1, Math.floor(width / 160));
  for (let y = 2; y < height - 2; y += sy) {
    for (let x = 2; x < width - 2; x += sx) {
      const mag = Math.abs(data[y * width + x + 1] - data[y * width + x - 1])
        + Math.abs(data[(y + 1) * width + x] - data[(y - 1) * width + x]);
      if (mag >= 14) { gradSum += mag; edgeCount++; }
    }
  }
  const sharpnessScore = edgeCount >= 8 ? Math.min(100, Math.round((gradSum / edgeCount) * 0.65)) : 0;
  const estimatedRowCount = sharpnessScore >= 18 && contrastScore >= 25 ? Math.max(3, Math.round(height / 60)) : 0;
  const isReadyToScan = contrastScore >= 20 && sharpnessScore >= 18;
  const statusLabel = isReadyToScan
    ? 'Taramaya hazır'
    : contrastScore < 20
    ? 'Işık düşük'
    : 'Kamerayı sabitleyin';
  return { contrastScore, sharpnessScore, estimatedRowCount, isReadyToScan, statusLabel };
}
