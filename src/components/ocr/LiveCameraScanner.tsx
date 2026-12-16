import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  CheckCircle2,
  FlipHorizontal,
  Focus,
  Maximize2,
  Minimize2,
  RefreshCw,
  ScanLine,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { RawGrayImage } from '../../utils/ocr/ocrTypes.ts';
import {
  analyzeLiveScanFrameReadiness,
  cropGrayImageRegion,
  grayToRgbaBuffer,
  MAX_OCR_IMAGE_DIMENSION_PX,
  rgbaToGrayImage,
  validateAndPlanOcrImageDimensions,
  type LiveScanFrameReadiness,
} from '../../utils/ocr/imagePreprocessor.ts';
import { createRealisticCameraSampleGrayImage } from '../../utils/ocr/rosterOcrPipeline.ts';

interface LiveCameraScannerProps {
  onCaptureScannedImage: (grayImage: RawGrayImage, sourceLabel: string) => void;
  onClose: () => void;
  disabled?: boolean;
}

export const LiveCameraScanner: React.FC<LiveCameraScannerProps> = ({
  onCaptureScannedImage,
  onClose,
  disabled = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const simBaseImageRef = useRef<RawGrayImage | null>(null);

  const [cameraMode, setCameraMode] = useState<'hardware' | 'simulation'>(
    'hardware'
  );
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment'
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanCropMode, setScanCropMode] = useState<'full_table' | 'tight_rows'>(
    'full_table'
  );
  const [autoScanEnabled, setAutoScanEnabled] = useState(false);
  const [steadyReadyTicks, setSteadyReadyTicks] = useState(0);
  const [readiness, setReadiness] = useState<LiveScanFrameReadiness>({
    contrastScore: 0,
    sharpnessScore: 0,
    estimatedRowCount: 0,
    isReadyToScan: false,
    statusLabel: '...',
  });

  const stopHardwareStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startSimulationCamera = useCallback(
    (reason?: string) => {
      stopHardwareStream();
      if (!simBaseImageRef.current) {
        simBaseImageRef.current = createRealisticCameraSampleGrayImage();
      }
      setCameraMode('simulation');
      setCameraActive(true);
      if (reason) {
        setCameraError(reason);
      }
    },
    [stopHardwareStream]
  );

  const cameraSessionRef = useRef<number>(0);

  const startHardwareCamera = useCallback(
    async (targetFacing: 'environment' | 'user') => {
      const sessionId = ++cameraSessionRef.current;
      stopHardwareStream();
      setCameraError(null);
      setCameraActive(false);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (sessionId !== cameraSessionRef.current) return;
        startSimulationCamera('Simülasyon');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });

        if (sessionId !== cameraSessionRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        if (sessionId !== cameraSessionRef.current) {
          stopHardwareStream();
          return;
        }
        setCameraMode('hardware');
        setCameraActive(true);
      } catch {
        if (sessionId !== cameraSessionRef.current) return;
        startSimulationCamera('Simülasyon');
      }
    },
    [stopHardwareStream, startSimulationCamera]
  );

  useEffect(() => {
    void startHardwareCamera(facingMode);
    return () => {
      cameraSessionRef.current += 1;
      stopHardwareStream();
    };
  }, [facingMode, startHardwareCamera, stopHardwareStream]);

  useEffect(() => {
    if (cameraMode !== 'simulation' || !cameraActive) return;
    const canvas = simCanvasRef.current;
    const baseImg =
      simBaseImageRef.current || createRealisticCameraSampleGrayImage();
    simBaseImageRef.current = baseImg;
    if (!canvas) return;

    canvas.width = baseImg.width;
    canvas.height = baseImg.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgba = grayToRgbaBuffer(baseImg);
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(rgba), baseImg.width, baseImg.height),
      0,
      0
    );
  }, [cameraMode, cameraActive]);

  const extractCurrentFrameGray = useCallback((): RawGrayImage | null => {
    const marginXRatio = scanCropMode === 'tight_rows' ? 0.06 : 0.02;
    const marginYRatio = scanCropMode === 'tight_rows' ? 0.08 : 0.02;

    if (cameraMode === 'simulation') {
      const base =
        simBaseImageRef.current || createRealisticCameraSampleGrayImage();
      simBaseImageRef.current = base;
      const cx0 = Math.round(base.width * marginXRatio);
      const cy0 = Math.round(base.height * marginYRatio);
      const cw = Math.round(base.width * (1 - marginXRatio * 2));
      const ch = Math.round(base.height * (1 - marginYRatio * 2));
      return cropGrayImageRegion(base, cx0, cy0, cw, ch);
    }

    const video = videoRef.current;
    if (!video || video.videoWidth < 32 || video.videoHeight < 32) {
      return null;
    }

    const rawW = video.videoWidth;
    const rawH = video.videoHeight;
    const plan = validateAndPlanOcrImageDimensions(
      rawW,
      rawH,
      undefined,
      MAX_OCR_IMAGE_DIMENSION_PX
    );

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = plan.targetWidth;
    tempCanvas.height = plan.targetHeight;
    const ctx = tempCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, plan.targetWidth, plan.targetHeight);
    const cx0 = Math.round(plan.targetWidth * marginXRatio);
    const cy0 = Math.round(plan.targetHeight * marginYRatio);
    const cw = Math.max(
      64,
      Math.round(plan.targetWidth * (1 - marginXRatio * 2))
    );
    const ch = Math.max(
      64,
      Math.round(plan.targetHeight * (1 - marginYRatio * 2))
    );

    const imgData = ctx.getImageData(cx0, cy0, cw, ch);
    return rgbaToGrayImage(imgData.data, cw, ch);
  }, [cameraMode, scanCropMode]);

  const handleCaptureAndScan = useCallback(() => {
    const captured = extractCurrentFrameGray();
    if (!captured) return;
    stopHardwareStream();
    onCaptureScannedImage(captured, 'Kamera');
  }, [extractCurrentFrameGray, stopHardwareStream, onCaptureScannedImage]);

  useEffect(() => {
    if (!cameraActive || disabled) return;

    let ticks = 0;
    let captureTimer: number | null = null;

    const timer = window.setInterval(() => {
      const frame = extractCurrentFrameGray();
      if (!frame) return;

      const report = analyzeLiveScanFrameReadiness(frame);
      setReadiness(report);

      if (autoScanEnabled && report.isReadyToScan) {
        ticks += 1;
        setSteadyReadyTicks(ticks);
        if (ticks >= 3 && captureTimer === null) {
          ticks = 0;
          setSteadyReadyTicks(0);
          captureTimer = window.setTimeout(() => {
            captureTimer = null;
            handleCaptureAndScan();
          }, 60);
        }
      } else {
        ticks = 0;
        setSteadyReadyTicks(0);
      }
    }, 450);

    return () => {
      window.clearInterval(timer);
      if (captureTimer !== null) {
        window.clearTimeout(captureTimer);
      }
    };
  }, [
    cameraActive,
    disabled,
    autoScanEnabled,
    extractCurrentFrameGray,
    handleCaptureAndScan,
  ]);

  return (
    <div
      data-testid="live-camera-scanner-panel"
      className="border border-[#3D362D] bg-[#151310] text-[#F2ECE1] rounded-[6px] overflow-hidden shadow-[var(--shadow-float)] space-y-2.5 p-3"
    >
      {/* Top Scanner Controls */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2E2922]">
        <div className="flex items-center gap-2">
          <ScanLine className="w-4 h-4 text-[#DF5E46]" />
          <span className="text-xs font-semibold tracking-wide text-[#F2ECE1]">
            Kamera
          </span>
          {cameraError && (
            <button
              type="button"
              onClick={() => startHardwareCamera(facingMode)}
              aria-label="Yeniden dene"
              className="px-2 py-0.5 rounded-[3px] bg-[#27231D] hover:bg-[#342F27] border border-[#3D362D] text-[11px] font-medium text-[#C5BBAB] inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              {cameraError}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) =>
                prev === 'environment' ? 'user' : 'environment'
              )
            }
            aria-label="Kamera değiştir"
            className="w-8 h-8 rounded-[4px] bg-[#27231D] hover:bg-[#342F27] border border-[#3D362D] text-[#E9E1D2] flex items-center justify-center cursor-pointer"
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              setScanCropMode((prev) =>
                prev === 'full_table' ? 'tight_rows' : 'full_table'
              )
            }
            aria-label="Çerçeve"
            className="w-8 h-8 rounded-[4px] bg-[#27231D] hover:bg-[#342F27] border border-[#3D362D] text-[#E9E1D2] flex items-center justify-center cursor-pointer"
          >
            {scanCropMode === 'full_table' ? (
              <Minimize2 className="w-3.5 h-3.5 text-[#DF5E46]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-[#E2A94B]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSteadyReadyTicks(0);
              setAutoScanEnabled((prev) => !prev);
            }}
            aria-pressed={autoScanEnabled}
            aria-label="Otomatik"
            className={`px-2.5 h-8 rounded-[4px] text-xs font-semibold flex items-center gap-1 cursor-pointer border transition-colors ${
              autoScanEnabled
                ? 'bg-[#B53924] text-[#FAF6EE] border-[#DF5E46]'
                : 'bg-[#27231D] text-[#C5BBAB] border-[#3D362D] hover:bg-[#342F27]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Oto
          </button>

          <button
            type="button"
            onClick={() => {
              stopHardwareStream();
              onClose();
            }}
            aria-label="Kapat"
            className="w-8 h-8 rounded-[4px] bg-[#27231D] hover:bg-[#7A2020] border border-[#3D362D] text-[#E9E1D2] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Viewfinder */}
      <div className="relative bg-[#0C0B09] rounded-[4px] overflow-hidden border border-[#2E2922] min-h-[240px] max-h-[400px] flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-auto max-h-[380px] object-contain ${
            cameraMode === 'hardware' ? 'block' : 'hidden'
          }`}
        />

        <canvas
          ref={simCanvasRef}
          data-testid="live-camera-viewfinder-canvas"
          className={`w-full h-auto max-h-[380px] object-contain ${
            cameraMode === 'simulation' ? 'block' : 'hidden'
          }`}
        />

        <div
          className={`pointer-events-none absolute transition-all duration-200 border-2 rounded-[3px] ${
            readiness.isReadyToScan
              ? 'border-[#5CB68D] shadow-[0_0_0_9999px_rgba(12,11,9,0.52)]'
              : 'border-[#C5BBAB]/70 shadow-[0_0_0_9999px_rgba(12,11,9,0.52)]'
          } ${
            scanCropMode === 'tight_rows'
              ? 'inset-x-[6%] inset-y-[8%]'
              : 'inset-x-[2.5%] inset-y-[3%]'
          }`}
        >
          <div className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-[3px] border-l-[3px] border-[#DF5E46]" />
          <div className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-[3px] border-r-[3px] border-[#DF5E46]" />
          <div className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-[3px] border-l-[3px] border-[#DF5E46]" />
          <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-[3px] border-r-[3px] border-[#DF5E46]" />

          <div className="grid grid-cols-12 border-b border-[#C5BBAB]/30 bg-[#151310]/80 text-[10px] font-mono-num text-[#F2ECE1] px-2 py-1">
            <div className="col-span-2">#</div>
            <div className="col-span-3 border-l border-[#C5BBAB]/30 pl-2">
              No
            </div>
            <div className="col-span-4 border-l border-[#C5BBAB]/30 pl-2">
              Ad
            </div>
            <div className="col-span-3 border-l border-[#C5BBAB]/30 pl-2">
              Soyad
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Shutter Bar */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1.5 text-xs font-mono-num">
          {readiness.isReadyToScan ? (
            <CheckCircle2 className="w-4 h-4 text-[#5CB68D]" />
          ) : (
            <Focus className="w-4 h-4 text-[#E2A94B]" />
          )}
          {autoScanEnabled && readiness.isReadyToScan && (
            <span className="text-[#5CB68D] font-semibold">
              {steadyReadyTicks}/3
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {cameraMode === 'hardware' && (
            <button
              type="button"
              onClick={() => startSimulationCamera()}
              aria-label="Örnek"
              className="px-2.5 py-2 rounded-[4px] bg-[#27231D] hover:bg-[#342F27] border border-[#3D362D] text-[#F2ECE1] text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#E2A94B]" />
              Örnek
            </button>
          )}

          <button
            type="button"
            onClick={handleCaptureAndScan}
            disabled={disabled || !cameraActive}
            data-testid="capture-and-scan-roster-btn"
            className="ink-btn-stamp px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Camera className="w-4 h-4 stroke-[2.2]" />
            Tara
          </button>
        </div>
      </div>
    </div>
  );
};
