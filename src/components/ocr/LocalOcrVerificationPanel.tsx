import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Columns,
  Eye,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  RotateCw,
  ScanLine,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type { Student } from '../../types.ts';
import { LiveCameraScanner } from './LiveCameraScanner.tsx';
import type {
  ColumnRole,
  GeometricTableAnalysisResult,
  OcrEngineOutput,
  RawGrayImage,
  VerifiedOcrRosterRow,
} from '../../utils/ocr/ocrTypes.ts';
import {
  grayToRgbaBuffer,
  MAX_OCR_FILE_SIZE_BYTES,
  MAX_OCR_IMAGE_DIMENSION_PX,
  rgbaToGrayImage,
  validateAndPlanOcrImageDimensions,
  validateUploadedImageMagicBytes,
} from '../../utils/ocr/imagePreprocessor.ts';
import { defaultLocalOcrRegistry } from '../../utils/ocr/localOcrEngine.ts';
import {
  createChallengingSkewedSampleGrayImage,
  createRealisticCameraSampleGrayImage,
  createReferenceSampleGrayImage,
  evaluateRosterOcrAccuracyMetrics,
  parseGroundTruthRosterText,
  reparseOcrWithColumnRoles,
  runLocalRosterOcrPipelineAsync,
  runRealisticCameraOcrBenchmarkSuite,
  terminateActiveOcrWorker,
  type RealisticCameraBenchmarkSuiteSummary,
  type RosterOcrAccuracyMetrics,
} from '../../utils/ocr/rosterOcrPipeline.ts';
import {
  applyOcrFieldSuggestion,
  bulkApproveReliableOcrRows,
  commitVerifiedOcrRosterAtomically,
  evaluateRosterReliability,
  runTargetedCellReReads,
  toggleOcrRowApproval,
  updateOcrRowIdentityField,
} from '../../utils/ocr/rosterReliability.ts';
import {
  compactToMaxWords,
  formatCompactError,
} from '../../utils/compactUiText.ts';

interface LocalOcrVerificationPanelProps {
  activeClassId: string;
  activeClassName: string;
  existingClassroomStudents: Student[];
  onCommitStudents: (createdStudents: Student[]) => void;
}

const COLUMN_ROLE_LABELS: Record<Exclude<ColumnRole, 'gender'>, string> = {
  sequence: 'Sıra',
  studentNumber: 'No',
  firstName: 'Ad',
  lastName: 'Soyad',
  fullName: 'Ad Soyad',
  auxiliary: 'Ek',
  ignore: 'Yoksay',
};

export const LocalOcrVerificationPanel: React.FC<
  LocalOcrVerificationPanelProps
> = ({
  activeClassId,
  existingClassroomStudents,
  onCommitStudents,
}) => {
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [sourceGrayImage, setSourceGrayImage] = useState<RawGrayImage | null>(
    null
  );
  const [manualRotation, setManualRotation] = useState<0 | 90 | 180 | 270>(0);

  const [ocrOutput, setOcrOutput] = useState<OcrEngineOutput | null>(null);
  const [tableAnalysis, setTableAnalysis] =
    useState<GeometricTableAnalysisResult | null>(null);
  const [rows, setRows] = useState<VerifiedOcrRosterRow[]>([]);
  const [benchmarkSummary, setBenchmarkSummary] =
    useState<RealisticCameraBenchmarkSuiteSummary | null>(null);
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);

  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [manualColumnRoles, setManualColumnRoles] = useState<
    Record<number, ColumnRole>
  >({});

  const [inspectedRowId, setInspectedRowId] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1.35);
  const [showFullPhotoOverlay, setShowFullPhotoOverlay] = useState(false);
  const [showLiveCameraScanner, setShowLiveCameraScanner] = useState(false);

  const [activeEngineId, setActiveEngineId] = useState<string>(
    () => defaultLocalOcrRegistry.getActiveEngine().engineId
  );
  const [showGroundTruthHarness, setShowGroundTruthHarness] = useState(false);
  const [groundTruthInput, setGroundTruthInput] = useState<string>(
    '245 | AYŞE NUR | ÇELİK | K\n246 | MEHMET | DEMİR | E\n247 | ÖMER FARUK | ŞAHİN | E\n248 | ZEYNEP | GÜNEŞ | K'
  );
  const [customPhotoAccuracy, setCustomPhotoAccuracy] =
    useState<RosterOcrAccuracyMetrics | null>(null);

  const rowCropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullPhotoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipelineRunIdRef = useRef<number>(0);

  const inspectedRow =
    rows.find((r) => r.rowId === inspectedRowId) || rows[0] || null;

  useEffect(() => {
    return () => {
      terminateActiveOcrWorker();
    };
  }, []);

  useEffect(() => {
    if (rows.length > 0 && ocrOutput) {
      setRows((prev) =>
        evaluateRosterReliability(
          prev,
          ocrOutput.words,
          existingClassroomStudents
        )
      );
    }
  }, [existingClassroomStudents]);

  useEffect(() => {
    const canvas = rowCropCanvasRef.current;
    if (!canvas || !ocrOutput || !inspectedRow) return;

    const procImg = ocrOutput.preprocessing.grayImage;
    if (procImg.width <= 0 || procImg.height <= 0) return;

    const padX = 24;
    const padY = 14;
    const rawRx0 = Math.max(0, Math.floor(inspectedRow.rowBbox.x0 - padX));
    const rawRy0 = Math.max(0, Math.floor(inspectedRow.rowBbox.y0 - padY));
    const rx1 = Math.min(
      procImg.width - 1,
      Math.ceil(inspectedRow.rowBbox.x1 + padX)
    );
    const ry1 = Math.min(
      procImg.height - 1,
      Math.ceil(inspectedRow.rowBbox.y1 + padY)
    );

    const cropW = Math.min(procImg.width, Math.max(40, rx1 - rawRx0 + 1));
    const cropH = Math.min(procImg.height, Math.max(24, ry1 - rawRy0 + 1));
    const rx0 = Math.max(0, Math.min(rawRx0, procImg.width - cropW));
    const ry0 = Math.max(0, Math.min(rawRy0, procImg.height - cropH));

    const displayW = Math.round(cropW * zoomScale);
    const displayH = Math.round(cropH * zoomScale);
    canvas.width = displayW;
    canvas.height = displayH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = cropW;
    tempCanvas.height = cropH;
    const tempCtx = tempCanvas.getContext('2d');
    if (tempCtx) {
      const cropRgba = new Uint8ClampedArray(cropW * cropH * 4);
      for (let y = 0; y < cropH; y++) {
        const sy = Math.min(procImg.height - 1, Math.max(0, ry0 + y));
        const rowOffset = sy * procImg.width;
        for (let x = 0; x < cropW; x++) {
          const sx = Math.min(procImg.width - 1, Math.max(0, rx0 + x));
          const val = procImg.data[rowOffset + sx] ?? 255;
          const p = (y * cropW + x) * 4;
          cropRgba[p] = val;
          cropRgba[p + 1] = val;
          cropRgba[p + 2] = val;
          cropRgba[p + 3] = 255;
        }
      }
      tempCtx.putImageData(new ImageData(cropRgba, cropW, cropH), 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tempCanvas, 0, 0, displayW, displayH);

      const drawCellBox = (
        box: { x0: number; y0: number; x1: number; y1: number } | undefined,
        strokeColor: string,
        label: string
      ) => {
        if (!box) return;
        const bx = (box.x0 - rx0 - 3) * zoomScale;
        const by = (box.y0 - ry0 - 3) * zoomScale;
        const bw = (box.x1 - box.x0 + 6) * zoomScale;
        const bh = (box.y1 - box.y0 + 6) * zoomScale;

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);

        ctx.fillStyle = strokeColor;
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(label, Math.max(2, bx), Math.max(10, by - 3));
      };

      drawCellBox(inspectedRow.cellBboxes.studentNumber, '#B53924', 'No');
      drawCellBox(inspectedRow.cellBboxes.firstName, '#245B43', 'Ad');
      drawCellBox(inspectedRow.cellBboxes.lastName, '#1A1714', 'Soyad');
    }
  }, [ocrOutput, inspectedRow, zoomScale]);

  useEffect(() => {
    const canvas = fullPhotoCanvasRef.current;
    if (!canvas || !ocrOutput || !tableAnalysis || !showFullPhotoOverlay)
      return;

    const procImg = ocrOutput.preprocessing.grayImage;
    canvas.width = procImg.width;
    canvas.height = procImg.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rgba = grayToRgbaBuffer(procImg);
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(rgba), procImg.width, procImg.height),
      0,
      0
    );

    for (const col of tableAnalysis.columns) {
      ctx.strokeStyle = 'rgba(181, 57, 36, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(col.x0, 8, col.x1 - col.x0, procImg.height - 16);
      ctx.setLineDash([]);
    }

    for (const r of rows) {
      const isSelected = r.rowId === inspectedRow?.rowId;
      ctx.strokeStyle =
        r.rowKind === 'missing_gap_candidate'
          ? '#966011'
          : isSelected
          ? '#B53924'
          : 'rgba(77, 70, 61, 0.45)';
      ctx.lineWidth = isSelected ? 2.5 : 1.2;
      ctx.strokeRect(
        r.rowBbox.x0 - 4,
        r.rowBbox.y0 - 4,
        r.rowBbox.x1 - r.rowBbox.x0 + 8,
        r.rowBbox.y1 - r.rowBbox.y0 + 8
      );
    }
  }, [ocrOutput, tableAnalysis, rows, inspectedRow, showFullPhotoOverlay]);

  const executePipelineOnGrayImage = async (
    grayImg: RawGrayImage,
    rotationDeg: 0 | 90 | 180 | 270 = 0
  ) => {
    const runId = ++pipelineRunIdRef.current;
    setOcrLoading(true);
    setOcrError(null);
    try {
      const res = await runLocalRosterOcrPipelineAsync(
        grayImg,
        existingClassroomStudents,
        {
          preprocessing:
            rotationDeg !== 0
              ? { manualRotationDeg: rotationDeg, autoOrient: false }
              : { autoOrient: true },
        }
      );

      if (runId !== pipelineRunIdRef.current) return;

      setSourceGrayImage(grayImg);
      setOcrOutput(res.ocrOutput);
      setActiveEngineId(res.ocrOutput.engineId);
      setTableAnalysis(res.tableAnalysis);
      setRows(res.verifiedRows);
      setInspectedRowId(res.verifiedRows[0]?.rowId ?? null);

      const initialRoleMap: Record<number, ColumnRole> = {};
      res.tableAnalysis.columns.forEach((c) => {
        initialRoleMap[c.columnIndex] = c.role;
      });
      setManualColumnRoles(initialRoleMap);
      setShowColumnMapper(res.tableAnalysis.headerlessRecoveryRequired);

      if (res.verifiedRows.length === 0) {
        setOcrError('Satır yok');
      }
    } catch (err) {
      if (
        runId !== pipelineRunIdRef.current ||
        (err instanceof Error && err.message === 'OCR_WORKER_CANCELLED')
      ) {
        return;
      }
      setOcrError(formatCompactError(err instanceof Error ? err.message : null, 'Hata'));
    } finally {
      if (runId === pipelineRunIdRef.current) {
        setOcrLoading(false);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError(null);

    if (file.size > MAX_OCR_FILE_SIZE_BYTES) {
      setOcrError('Boyut');
      e.target.value = '';
      return;
    }

    setOcrLoading(true);
    let objectUrl: string | null = null;
    let bitmap: ImageBitmap | null = null;

    try {
      const headerBuffer = await file.slice(0, 12).arrayBuffer();
      const magicCheck = validateUploadedImageMagicBytes(
        new Uint8Array(headerBuffer),
        file.type
      );
      if (!magicCheck.valid) {
        setOcrError('Format');
        setOcrLoading(false);
        return;
      }

      let drawSource: CanvasImageSource;
      let rawWidth = 0;
      let rawHeight = 0;

      if (typeof createImageBitmap === 'function') {
        try {
          bitmap = await createImageBitmap(file, {
            imageOrientation: 'from-image',
          } as ImageBitmapOptions);
          drawSource = bitmap;
          rawWidth = bitmap.width;
          rawHeight = bitmap.height;
        } catch {
          bitmap = null;
        }
      }

      if (!bitmap) {
        objectUrl = URL.createObjectURL(file);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = objectUrl!;
        });
        drawSource = img;
        rawWidth = img.naturalWidth || img.width;
        rawHeight = img.naturalHeight || img.height;
      }

      const maxRawSide = Math.max(rawWidth, rawHeight);
      const preScaleRatio =
        maxRawSide > MAX_OCR_IMAGE_DIMENSION_PX
          ? MAX_OCR_IMAGE_DIMENSION_PX / maxRawSide
          : 1;
      const plannedInputWidth = Math.max(
        1,
        Math.round(rawWidth * preScaleRatio)
      );
      const plannedInputHeight = Math.max(
        1,
        Math.round(rawHeight * preScaleRatio)
      );

      const dimensionPlan = validateAndPlanOcrImageDimensions(
        plannedInputWidth,
        plannedInputHeight,
        file.size,
        MAX_OCR_IMAGE_DIMENSION_PX
      );

      if (!dimensionPlan.valid) {
        setOcrError('Boyut');
        setOcrLoading(false);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = dimensionPlan.targetWidth;
      canvas.height = dimensionPlan.targetHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Hata');
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(
        drawSource!,
        0,
        0,
        dimensionPlan.targetWidth,
        dimensionPlan.targetHeight
      );
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const gray = rgbaToGrayImage(
        imgData.data,
        imgData.width,
        imgData.height
      );

      setManualRotation(0);
      await executePipelineOnGrayImage(gray, 0);
    } catch {
      setOcrError('Hata');
      setOcrLoading(false);
    } finally {
      if (bitmap && typeof bitmap.close === 'function') {
        try {
          bitmap.close();
        } catch {
          // ignore
        }
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      e.target.value = '';
    }
  };

  const handleLoadReferenceSample = async () => {
    const sample = createReferenceSampleGrayImage();
    setManualRotation(0);
    await executePipelineOnGrayImage(sample, 0);
  };

  const handleLoadChallengingSample = async () => {
    const sample = createChallengingSkewedSampleGrayImage();
    setManualRotation(0);
    await executePipelineOnGrayImage(sample, 0);
  };

  const handleLoadRealisticCameraSample = async () => {
    const sample = createRealisticCameraSampleGrayImage();
    setManualRotation(0);
    await executePipelineOnGrayImage(sample, 0);
  };

  const handleRunRealisticBenchmarkSuite = async () => {
    setBenchmarkRunning(true);
    setOcrError(null);
    try {
      const summary = await runRealisticCameraOcrBenchmarkSuite();
      setBenchmarkSummary(summary);
      const sample = createRealisticCameraSampleGrayImage();
      setManualRotation(0);
      await executePipelineOnGrayImage(sample, 0);
    } catch {
      setOcrError('Hata');
    } finally {
      setBenchmarkRunning(false);
    }
  };

  const handleRotate90 = async () => {
    if (!sourceGrayImage) return;
    const nextRot = (((manualRotation + 90) % 360) as 0 | 90 | 180 | 270);
    setManualRotation(nextRot);
    await executePipelineOnGrayImage(sourceGrayImage, nextRot);
  };

  const handleColumnRoleChange = (colIndex: number, newRole: ColumnRole) => {
    if (!ocrOutput) return;
    const nextRoles = {
      ...manualColumnRoles,
      [colIndex]: newRole,
    };
    setManualColumnRoles(nextRoles);

    const reparsed = reparseOcrWithColumnRoles(
      ocrOutput,
      nextRoles,
      !tableAnalysis?.headerDetected,
      existingClassroomStudents
    );
    setTableAnalysis(reparsed.tableAnalysis);
    setRows(reparsed.verifiedRows);
  };

  const handleReReadSingleRow = async (rowId: string) => {
    if (!ocrOutput) return;
    const target = rows.find((r) => r.rowId === rowId);
    if (!target) return;

    const engine = defaultLocalOcrRegistry.getActiveEngine();
    const [reReadRow] = await runTargetedCellReReads(
      [{ ...target, reliabilityLevel: 'review_required', reReadAttempted: false }],
      ocrOutput.preprocessing.grayImage,
      engine
    );
    setRows((prev) =>
      evaluateRosterReliability(
        prev.map((r) => (r.rowId === rowId ? reReadRow : r)),
        ocrOutput.words,
        existingClassroomStudents
      )
    );
  };

  const handleDeleteCandidateRow = (rowId: string) => {
    if (!ocrOutput) return;
    const filtered = rows
      .filter((r) => r.rowId !== rowId)
      .map((r, i) => ({ ...r, rowIndex: i + 1 }));
    setRows(
      evaluateRosterReliability(
        filtered,
        ocrOutput.words,
        existingClassroomStudents
      )
    );
  };

  const handleAtomicCommit = () => {
    setOcrError(null);
    const result = commitVerifiedOcrRosterAtomically(
      approvedRows,
      activeClassId,
      existingClassroomStudents
    );
    if (!result.ok) {
      setOcrError(formatCompactError(result.error, 'Hata'));
      return;
    }
    onCommitStudents(result.createdStudents);
    setRows([]);
    setOcrOutput(null);
    setTableAnalysis(null);
    setSourceGrayImage(null);
  };

  const highReliabilityCount = rows.filter(
    (r) => r.reliabilityLevel === 'high'
  ).length;
  const approvedCount = rows.filter((r) => r.approvedByTeacher).length;
  const approvedRows = rows.filter((r) => r.approvedByTeacher);
  const canCommitApprovedRows =
    approvedRows.length > 0 &&
    approvedRows.every((r) => r.validationErrors.length === 0);

  const handleEngineChange = async (newEngineId: string) => {
    defaultLocalOcrRegistry.setActiveEngine(newEngineId);
    setActiveEngineId(newEngineId);
    if (sourceGrayImage) {
      await executePipelineOnGrayImage(sourceGrayImage, manualRotation);
    }
  };

  const handleEvaluateUploadedPhotoGroundTruth = () => {
    const parsedGt = parseGroundTruthRosterText(groundTruthInput);
    if (parsedGt.length === 0) {
      setOcrError('Satır yok');
      return;
    }
    setOcrError(null);
    const metrics = evaluateRosterOcrAccuracyMetrics(rows, parsedGt);
    setCustomPhotoAccuracy(metrics);
  };

  return (
    <div className="space-y-3">
      {/* Engine Selector */}
      <div className="flex items-center justify-between gap-2">
        <select
          id="ocr-engine-selector"
          aria-label="OCR Motoru"
          value={activeEngineId}
          onChange={(e) => handleEngineChange(e.target.value)}
          disabled={ocrLoading}
          className="ink-input flex-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
        >
          {defaultLocalOcrRegistry.listAdapters().map((adapter) => (
            <option key={adapter.engineId} value={adapter.engineId}>
              {compactToMaxWords(adapter.engineName, 3)}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setShowGroundTruthHarness((prev) => !prev)}
          data-testid="toggle-ground-truth-harness-btn"
          className={`px-2.5 py-1.5 rounded-[4px] border text-xs font-semibold cursor-pointer transition-colors ${
            showGroundTruthHarness
              ? 'bg-[var(--ink-primary)] text-[var(--paper-sheet)] border-[var(--ink-primary)]'
              : 'bg-[var(--paper-sheet)] text-[var(--ink-secondary)] border-[var(--ink-rule-strong)] hover:bg-[var(--paper-recessed)]'
          }`}
        >
          Test
        </button>
      </div>

      {/* Ground-Truth Harness */}
      {showGroundTruthHarness && (
        <div
          data-testid="ground-truth-harness-panel"
          className="folio-inset p-3 space-y-2"
        >
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleEvaluateUploadedPhotoGroundTruth}
              disabled={rows.length === 0}
              data-testid="run-ground-truth-eval-btn"
              className="ink-btn-primary px-3 py-1.5 disabled:opacity-40 text-xs font-semibold cursor-pointer font-mono-num"
            >
              Doğrula ({rows.length})
            </button>
          </div>

          <textarea
            aria-label="Referans"
            rows={3}
            value={groundTruthInput}
            onChange={(e) => setGroundTruthInput(e.target.value)}
            placeholder="No Ad Soyad"
            className="ink-input w-full p-2 text-xs font-mono-num"
          />

          {customPhotoAccuracy && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono-num font-semibold text-[var(--ink-primary)]">
              <span>%{customPhotoAccuracy.characterAccuracyPercent}</span>
              <span>No %{customPhotoAccuracy.studentNumberExactMatchRate}</span>
              <span>Ad %{customPhotoAccuracy.rowIdentityMatchRate}</span>
            </div>
          )}
        </div>
      )}

      {/* Primary Camera + Upload + Compact Samples */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setShowLiveCameraScanner((prev) => !prev)}
          disabled={ocrLoading}
          data-testid="open-live-camera-scanner-btn"
          className="ink-btn-primary py-3.5 px-3 flex flex-col items-center justify-center gap-1 cursor-pointer"
        >
          <ScanLine className="w-5 h-5 text-[#DF5E46]" />
          <span className="text-xs font-semibold">
            {showLiveCameraScanner ? 'Kapat' : 'Kamera'}
          </span>
        </button>

        <label className="border border-dashed border-[var(--ink-rule-strong)] hover:border-[var(--accent-stamp)] rounded-[4px] py-3.5 px-3 bg-[var(--paper-recessed)]/65 hover:bg-[var(--paper-recessed)] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors">
          <input
            type="file"
            accept="image/*,.jpg,.jpeg,.png,.webp,.bmp,.heic,.heif"
            onChange={handleFileUpload}
            className="hidden"
            disabled={ocrLoading}
          />
          {ocrLoading ? (
            <Loader2 className="w-5 h-5 text-[var(--accent-stamp)] animate-spin" />
          ) : (
            <Camera className="w-5 h-5 text-[var(--accent-stamp)]" />
          )}
          <span className="text-xs font-semibold text-[var(--ink-primary)]">
            {ocrLoading ? '...' : 'Yükle'}
          </span>
        </label>
      </div>

      {/* Quick Sample Presets */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={handleLoadReferenceSample}
          disabled={ocrLoading || benchmarkRunning}
          className="ink-btn-secondary py-1.5 px-2 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <FileSpreadsheet className="w-3 h-3 text-[var(--accent-stamp)] shrink-0" />
          Tablo
        </button>
        <button
          type="button"
          onClick={handleLoadRealisticCameraSample}
          disabled={ocrLoading || benchmarkRunning}
          className="ink-btn-secondary py-1.5 px-2 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Camera className="w-3 h-3 text-[var(--accent-stamp)] shrink-0" />
          Foto
        </button>
        <button
          type="button"
          onClick={handleLoadChallengingSample}
          disabled={ocrLoading || benchmarkRunning}
          className="ink-btn-secondary py-1.5 px-2 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Sparkles className="w-3 h-3 text-[var(--ink-secondary)] shrink-0" />
          Eğik
        </button>
        <button
          type="button"
          onClick={handleRunRealisticBenchmarkSuite}
          disabled={ocrLoading || benchmarkRunning}
          className="ink-btn-secondary py-1.5 px-2 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          {benchmarkRunning ? (
            <Loader2 className="w-3 h-3 text-[var(--accent-stamp)] animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-3 h-3 text-[var(--accent-pine)] shrink-0" />
          )}
          Test
        </button>
      </div>

      {/* Live Camera */}
      {showLiveCameraScanner && (
        <LiveCameraScanner
          disabled={ocrLoading}
          onClose={() => setShowLiveCameraScanner(false)}
          onCaptureScannedImage={async (capturedGray) => {
            setShowLiveCameraScanner(false);
            setManualRotation(0);
            await executePipelineOnGrayImage(capturedGray, 0);
          }}
        />
      )}

      {/* Benchmark Summary */}
      {benchmarkSummary && (
        <div className="folio-inset p-3 space-y-2 text-xs font-mono-num">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-[var(--accent-pine)]">
              <span>%{benchmarkSummary.averageCharacterAccuracyPercent}</span>
              <span>%{benchmarkSummary.averageRowIdentityMatchRate}</span>
            </div>
            <button
              type="button"
              onClick={() => setBenchmarkSummary(null)}
              aria-label="Kapat"
              className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {benchmarkSummary.scenarios.map((sc) => (
              <div
                key={sc.scenarioId}
                className="folio-flat px-2.5 py-1.5 flex items-center justify-between text-[11px]"
              >
                <span className="font-sans font-semibold text-[var(--ink-primary)] truncate">
                  {compactToMaxWords(sc.title, 3)}
                </span>
                <span className="font-semibold text-[var(--accent-stamp)] shrink-0 ml-1">
                  %{sc.accuracy.characterAccuracyPercent}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {ocrError && (
        <div
          role="alert"
          className="ink-notice-carmine flex items-center gap-2 text-xs px-3 py-2 font-semibold"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{ocrError}</span>
        </div>
      )}

      {ocrOutput?.fallbackOccurred && (
        <div
          role="status"
          data-testid="mlkit-fallback-alert"
          className="ink-notice-ochre flex items-center gap-2 text-xs px-3 py-2 font-semibold"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">{compactToMaxWords(ocrOutput.engineName, 3)}</span>
        </div>
      )}

      {/* Image Tools */}
      {ocrOutput && tableAnalysis && (
        <div className="folio-inset p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              data-testid="actual-running-ocr-engine"
              className="flex items-center gap-1.5 text-[11px] font-mono-num font-semibold text-[var(--ink-secondary)]"
            >
              <span>{compactToMaxWords(ocrOutput.engineName, 3)}</span>
              {tableAnalysis.surnameOrderAlignmentApplied && (
                <span
                  data-testid="surname-order-alignment-badge"
                  className="px-1.5 py-0.5 rounded-[3px] bg-[var(--paper-sheet)] border border-[var(--ink-rule)] text-[var(--accent-stamp)]"
                >
                  {tableAnalysis.surnameOrderAlignmentPairs?.length ?? 0}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRotate90}
                aria-label="90 derece döndür"
                className="ink-btn-secondary px-2 py-1 text-xs font-mono-num font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                {manualRotation}°
              </button>

              <button
                type="button"
                onClick={() => setShowColumnMapper(!showColumnMapper)}
                className={`px-2 py-1 rounded-[4px] border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  showColumnMapper || tableAnalysis.headerlessRecoveryRequired
                    ? 'bg-[var(--accent-ochre-soft)] border-[var(--accent-ochre-rule)] text-[var(--accent-ochre)]'
                    : 'bg-[var(--paper-sheet)] border-[var(--ink-rule-strong)] text-[var(--ink-secondary)] hover:bg-[var(--paper-hover)]'
                }`}
              >
                <Columns className="w-3.5 h-3.5" />
                Sütun
              </button>

              <button
                type="button"
                onClick={() => setShowFullPhotoOverlay(!showFullPhotoOverlay)}
                aria-label="Harita"
                className={`p-1.5 rounded-[4px] border cursor-pointer transition-colors ${
                  showFullPhotoOverlay
                    ? 'bg-[var(--ink-primary)] border-[var(--ink-primary)] text-[var(--paper-sheet)]'
                    : 'bg-[var(--paper-sheet)] border-[var(--ink-rule-strong)] text-[var(--ink-secondary)] hover:bg-[var(--paper-hover)]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {(showColumnMapper || tableAnalysis.headerlessRecoveryRequired) && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[var(--paper-sheet)] border border-[var(--accent-ochre-rule)] rounded-[4px] p-2.5">
              {tableAnalysis.columns
                .filter((col) => col.role !== 'gender')
                .map((col) => (
                  <div
                    key={col.columnIndex}
                    className="folio-inset p-1.5 space-y-1"
                  >
                    <div className="text-[10px] font-mono-num font-semibold text-[var(--ink-muted)] truncate">
                      #{col.columnIndex + 1} {compactToMaxWords(col.headerText, 2)}
                    </div>
                    <select
                      aria-label={`${col.columnIndex + 1} Sütun`}
                      value={manualColumnRoles[col.columnIndex] ?? col.role}
                      onChange={(e) =>
                        handleColumnRoleChange(
                          col.columnIndex,
                          e.target.value as ColumnRole
                        )
                      }
                      className="ink-input w-full px-1.5 py-1 text-xs font-semibold"
                    >
                      {Object.entries(COLUMN_ROLE_LABELS).map(
                        ([roleKey, label]) => (
                          <option key={roleKey} value={roleKey}>
                            {label}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                ))}
            </div>
          )}

          {showFullPhotoOverlay && (
            <div className="folio-flat p-2 overflow-x-auto">
              <canvas
                ref={fullPhotoCanvasRef}
                className="max-w-full h-auto rounded-[2px]"
              />
            </div>
          )}

          {inspectedRow && (
            <div className="folio-flat p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono-num font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <ZoomIn className="w-3.5 h-3.5 text-[var(--accent-stamp)]" />#
                  {inspectedRow.rowIndex}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    id="ocr-row-zoom-slider"
                    aria-label="Yakınlaştır"
                    type="range"
                    min="1"
                    max="2.2"
                    step="0.15"
                    value={zoomScale}
                    onChange={(e) => setZoomScale(Number(e.target.value))}
                    className="w-20 accent-[var(--accent-stamp)] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => handleReReadSingleRow(inspectedRow.rowId)}
                    aria-label="Yeniden oku"
                    className="ink-btn-secondary p-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-[var(--paper-recessed)] border border-[var(--ink-rule)] rounded-[3px] p-1.5 flex items-center justify-center">
                <canvas
                  ref={rowCropCanvasRef}
                  data-testid="ocr-row-crop-canvas"
                  className="max-w-full h-auto rounded-[2px] bg-[#FAF6EE]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Verification Table */}
      {rows.length > 0 && (
        <div className="folio-flat p-3 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--ink-rule)]">
            <span className="text-xs font-mono-num font-semibold text-[var(--accent-stamp)]">
              {approvedCount}/{rows.length}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const res = bulkApproveReliableOcrRows(
                    rows,
                    ocrOutput?.words ?? [],
                    existingClassroomStudents
                  );
                  setRows(res.rows);
                }}
                disabled={highReliabilityCount === 0}
                className="ink-btn-secondary px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 flex items-center gap-1 cursor-pointer font-mono-num"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-pine)]" />
                Onayla ({highReliabilityCount})
              </button>

              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setOcrOutput(null);
                  setTableAnalysis(null);
                  setSourceGrayImage(null);
                  setOcrError(null);
                }}
                aria-label="Temizle"
                className="ink-btn-secondary p-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
            {rows.map((row) => {
              const isInspected = inspectedRow?.rowId === row.rowId;
              const isGapCandidate = row.rowKind === 'missing_gap_candidate';

              return (
                <div
                  key={row.rowId}
                  onClick={() => setInspectedRowId(row.rowId)}
                  className={`p-2.5 rounded-[4px] border transition-colors space-y-2 ${
                    isGapCandidate
                      ? 'bg-[var(--accent-ochre-soft)] border-[var(--accent-ochre-rule)]'
                      : row.validationErrors.length > 0
                      ? 'bg-[var(--accent-carmine-soft)] border-[var(--accent-carmine-rule)]'
                      : row.approvedByTeacher
                      ? 'bg-[var(--accent-pine-soft)] border-[var(--accent-pine-rule)]'
                      : isInspected
                      ? 'bg-[var(--paper-recessed)] border-[var(--ink-primary)] border-l-[3px] border-l-[var(--accent-stamp)]'
                      : 'bg-[var(--paper-sheet)] border-[var(--ink-rule)] hover:border-[var(--ink-rule-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] font-mono-num">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        #{row.rowIndex}
                      </span>
                      <span
                        className={`font-semibold ${
                          row.reliabilityLevel === 'high'
                            ? 'text-[var(--accent-pine)]'
                            : row.reliabilityLevel === 'review_required'
                            ? 'text-[var(--accent-ochre)]'
                            : 'text-[var(--accent-carmine)]'
                        }`}
                      >
                        %{row.confidence}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedRowId(row.rowId);
                        }}
                        aria-label="Yakınlaştır"
                        className="ink-btn-secondary p-1.5 cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={row.validationErrors.length > 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRows((prev) =>
                            toggleOcrRowApproval(
                              prev,
                              row.rowId,
                              ocrOutput?.words ?? [],
                              existingClassroomStudents
                            )
                          );
                        }}
                        aria-label={row.approvedByTeacher ? 'Onaylı' : 'Onayla'}
                        className={`px-2 py-1 rounded-[4px] text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                          row.approvedByTeacher
                            ? 'ink-btn-pine'
                            : row.validationErrors.length > 0
                            ? 'bg-[var(--paper-recessed)] text-[var(--ink-faint)] border border-[var(--ink-rule)] cursor-not-allowed'
                            : 'ink-btn-primary'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCandidateRow(row.rowId);
                        }}
                        aria-label="Sil"
                        className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--accent-carmine)] rounded-[3px] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-1.5">
                    <input
                      type="text"
                      aria-label={`${row.rowIndex} No`}
                      value={row.studentNumber}
                      placeholder="No"
                      onChange={(e) =>
                        setRows((prev) =>
                          updateOcrRowIdentityField(
                            prev,
                            row.rowId,
                            'studentNumber',
                            e.target.value,
                            ocrOutput?.words ?? [],
                            existingClassroomStudents
                          )
                        )
                      }
                      className={`ink-input col-span-3 px-2 py-1 text-xs font-mono-num font-semibold ${
                        !row.studentNumber ||
                        row.uncertaintyFlags.includes('DUPLICATE_STUDENT_NUMBER')
                          ? 'border-[var(--accent-carmine)]'
                          : ''
                      }`}
                    />

                    <input
                      type="text"
                      aria-label={`${row.rowIndex} Ad`}
                      value={row.firstName}
                      placeholder="Ad"
                      onChange={(e) =>
                        setRows((prev) =>
                          updateOcrRowIdentityField(
                            prev,
                            row.rowId,
                            'firstName',
                            e.target.value,
                            ocrOutput?.words ?? [],
                            existingClassroomStudents
                          )
                        )
                      }
                      className={`ink-input col-span-5 px-2 py-1 text-xs font-medium ${
                        row.firstName.trim().length < 2
                          ? 'border-[var(--accent-carmine)]'
                          : ''
                      }`}
                    />

                    <input
                      type="text"
                      aria-label={`${row.rowIndex} Soyad`}
                      value={row.lastName}
                      placeholder="Soyad"
                      onChange={(e) =>
                        setRows((prev) =>
                          updateOcrRowIdentityField(
                            prev,
                            row.rowId,
                            'lastName',
                            e.target.value,
                            ocrOutput?.words ?? [],
                            existingClassroomStudents
                          )
                        )
                      }
                      className={`ink-input col-span-4 px-2 py-1 text-xs font-medium ${
                        row.lastName.trim().length < 2
                          ? 'border-[var(--accent-carmine)]'
                          : ''
                      }`}
                    />
                  </div>

                  {row.suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {row.suggestions.map((sug) => (
                        <button
                          key={sug.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRows((prev) =>
                              applyOcrFieldSuggestion(
                                prev,
                                row.rowId,
                                sug.id,
                                ocrOutput?.words ?? [],
                                existingClassroomStudents
                              )
                            );
                          }}
                          className="ink-notice-ochre px-2 py-0.5 text-[11px] font-semibold cursor-pointer hover:opacity-85"
                        >
                          {compactToMaxWords(sug.suggestedText, 3)}
                        </button>
                      ))}
                    </div>
                  )}

                  {row.validationErrors.length > 0 && (
                    <div className="text-[11px] font-semibold text-[var(--accent-carmine)] flex flex-wrap items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      {row.validationErrors.map((err, eIdx) => (
                        <span
                          key={eIdx}
                          className="px-1.5 py-0.5 rounded-[2px] border border-[var(--accent-carmine-rule)]"
                        >
                          {formatCompactError(err)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleAtomicCommit}
            disabled={!canCommitApprovedRows}
            className="ink-btn-stamp w-full py-2.5 px-4 text-xs font-semibold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            Kaydet ({approvedCount})
          </button>
        </div>
      )}
    </div>
  );
};
