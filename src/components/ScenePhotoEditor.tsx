import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteScenePhoto,
  loadScenePhotos,
  uploadScenePhoto,
} from '../services/accidentService';
import {
  BLUEPRINT_LIMITS,
  type ScenePhoto,
  type UserProfile,
} from '../types/accident';

interface BlurRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ScenePhotoEditorProps {
  incidentId: string;
  caseCode: string;
  currentUser: UserProfile;
  canUpload: boolean;
}

function renderBlurredCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  rects: BlurRect[],
  activeRect: BlurRect | null
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const applyMosaicBlur = (r: BlurRect) => {
    const rx = Math.max(0, Math.round(r.x));
    const ry = Math.max(0, Math.round(r.y));
    const rw = Math.min(w - rx, Math.round(r.w));
    const rh = Math.min(h - ry, Math.round(r.h));
    if (rw < 4 || rh < 4) return;

    // Permanent pixelation mosaic + dark tint overlay so redacted faces/plates cannot be reversed
    const blockSize = Math.max(8, Math.round(Math.min(w, h) / 48));
    const tmpCanvas = document.createElement('canvas');
    const sw = Math.max(1, Math.floor(rw / blockSize));
    const sh = Math.max(1, Math.floor(rh / blockSize));
    tmpCanvas.width = sw;
    tmpCanvas.height = sh;
    const tctx = tmpCanvas.getContext('2d');
    if (!tctx) return;

    tctx.drawImage(canvas, rx, ry, rw, rh, 0, 0, sw, sh);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmpCanvas, 0, 0, sw, sh, rx, ry, rw, rh);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();
  };

  for (const r of rects) {
    applyMosaicBlur(r);
  }

  if (activeRect && activeRect.w > 2 && activeRect.h > 2) {
    ctx.save();
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.fillStyle = 'rgba(2, 132, 199, 0.18)';
    ctx.fillRect(activeRect.x, activeRect.y, activeRect.w, activeRect.h);
    ctx.strokeRect(activeRect.x, activeRect.y, activeRect.w, activeRect.h);
    ctx.restore();
  }
}

function exportCompressedJpeg(
  img: HTMLImageElement,
  rects: BlurRect[]
): string {
  const attempts: Array<{ maxW: number; quality: number }> = [
    { maxW: 900, quality: 0.72 },
    { maxW: 780, quality: 0.62 },
    { maxW: 640, quality: 0.52 },
    { maxW: 520, quality: 0.45 },
  ];

  for (const attempt of attempts) {
    const scale = Math.min(1, attempt.maxW / img.naturalWidth);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    outCanvas.height = Math.max(1, Math.round(img.naturalHeight * scale));

    // Scale blur rects relative to 900px preview baseline if needed
    const scaleX = outCanvas.width / img.naturalWidth;
    const scaleY = outCanvas.height / img.naturalHeight;
    const scaledRects = rects.map((r) => ({
      x: r.x * scaleX,
      y: r.y * scaleY,
      w: r.w * scaleX,
      h: r.h * scaleY,
    }));

    renderBlurredCanvas(outCanvas, img, scaledRects, null);
    const dataUrl = outCanvas.toDataURL('image/jpeg', attempt.quality);
    if (dataUrl.length <= BLUEPRINT_LIMITS.photoDataUrlMax - 5000) {
      return dataUrl;
    }
  }
  throw new Error('ขนาดไฟล์ภาพใหญ่เกินขีดจำกัด กรุณาลองเลือกภาพที่มีความละเอียดต่ำลง');
}

export const ScenePhotoEditor: React.FC<ScenePhotoEditorProps> = ({
  incidentId,
  caseCode,
  currentUser,
  canUpload,
}) => {
  const [photos, setPhotos] = useState<ScenePhoto[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [lightboxPhoto, setLightboxPhoto] = useState<ScenePhoto | null>(null);

  // Editor state
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [blurRects, setBlurRects] = useState<BlurRect[]>([]); // stored in natural image coordinates
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [activeRect, setActiveRect] = useState<BlurRect | null>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingPhotos(true);
    loadScenePhotos(incidentId)
      .then((res) => {
        if (active) setPhotos(res);
      })
      .catch(() => {
        if (active) setPhotos([]);
      })
      .finally(() => {
        if (active) setLoadingPhotos(false);
      });
    return () => {
      active = false;
    };
  }, [incidentId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImg) return;

    const maxPreviewW = 860;
    const scale = Math.min(1, maxPreviewW / sourceImg.naturalWidth);
    canvas.width = Math.max(1, Math.round(sourceImg.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceImg.naturalHeight * scale));

    const toPreview = (r: BlurRect): BlurRect => ({
      x: r.x * scale,
      y: r.y * scale,
      w: r.w * scale,
      h: r.h * scale,
    });

    renderBlurredCanvas(
      canvas,
      sourceImg,
      blurRects.map(toPreview),
      activeRect ? toPreview(activeRect) : null
    );
  }, [sourceImg, blurRects, activeRect]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setSourceImg(img);
        setBlurRects([]);
        setActiveRect(null);
        setCaption('ภาพจุดเกิดเหตุ (ตรวจสอบและเบลอ PDPA แล้ว)');
      };
      img.onerror = () => setErrorMsg('ไม่สามารถเปิดไฟล์รูปภาพได้');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const getNaturalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !sourceImg) return null;
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * sourceImg.naturalWidth;
    const ny = ((e.clientY - rect.top) / rect.height) * sourceImg.naturalHeight;
    return { x: nx, y: ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getNaturalPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(pt);
    setActiveRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStart) return;
    const pt = getNaturalPoint(e);
    if (!pt) return;
    setActiveRect({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      w: Math.abs(pt.x - dragStart.x),
      h: Math.abs(pt.y - dragStart.y),
    });
  };

  const handlePointerUp = () => {
    if (activeRect && activeRect.w > 10 && activeRect.h > 10 && blurRects.length < 50) {
      setBlurRects((prev) => [...prev, activeRect]);
    }
    setDragStart(null);
    setActiveRect(null);
  };

  const handleSavePhoto = async () => {
    if (!sourceImg) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const jpegDataUrl = exportCompressedJpeg(sourceImg, blurRects);
      const saved = await uploadScenePhoto(
        incidentId,
        caseCode,
        caption,
        jpegDataUrl,
        blurRects.length,
        currentUser
      );
      setPhotos((prev) => [saved, ...prev]);
      setSourceImg(null);
      setBlurRects([]);
      setCaption('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดภาพได้');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (photo: ScenePhoto) => {
    setErrorMsg(null);
    try {
      await deleteScenePhoto(incidentId, photo.id);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถลบภาพได้');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Camera className="h-3.5 w-3.5 text-sky-600" />
          <span>ภาพถ่ายจุดเกิดเหตุพร้อมเครื่องมือเบลอข้อมูลส่วนบุคคล (PDPA)</span>
        </h4>
        {canUpload && !sourceImg && (
          <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
            <Upload className="h-3.5 w-3.5" />
            <span>เลือก / ถ่ายภาพจุดเกิดเหตุ</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Interactive Canvas PDPA Blur Editor */}
      {sourceImg && (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3.5 dark:border-sky-900/60 dark:bg-sky-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>ลากเมาส์หรือนิ้วบนภาพเพื่อเบลอใบหน้า / ทะเบียนรถ (เบลอแล้ว {blurRects.length} จุด)</span>
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={blurRects.length === 0}
                onClick={() => setBlurRects((p) => p.slice(0, -1))}
                className="inline-flex min-h-[32px] items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>ย้อนกลับ</span>
              </button>
              <button
                type="button"
                disabled={blurRects.length === 0}
                onClick={() => setBlurRects([])}
                className="inline-flex min-h-[32px] items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>ล้างจุดเบลอ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceImg(null);
                  setBlurRects([]);
                }}
                className="inline-flex min-h-[32px] items-center rounded border border-red-200 bg-white px-2.5 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-400"
              >
                ยกเลิก
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-300 bg-slate-900 dark:border-slate-700">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="block max-h-[360px] w-full cursor-crosshair touch-none object-contain"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.photoCaptionMax}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="คำอธิบายภาพ เช่น สภาพทางโค้งและร่องรอยการชน"
              className="min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => void handleSavePhoto()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>{uploading ? 'กำลังบันทึกภาพ...' : 'บันทึกภาพที่เบลอแล้วขึ้นคลาวด์'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Saved Scene Photos Gallery */}
      {loadingPhotos ? (
        <p className="text-xs text-slate-500">กำลังโหลดภาพถ่ายจุดเกิดเหตุ...</p>
      ) : photos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          ยังไม่มีภาพถ่ายจุดเกิดเหตุสำหรับเคสนี้ (ภาพทั้งหมดจะถูกเบลอใบหน้าและทะเบียนรถก่อนจัดเก็บบนคลาวด์)
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {photos.map((photo) => {
            const canDel = currentUser.role === 'admin' || photo.reportedBy === currentUser.uid;
            return (
              <div
                key={photo.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"
              >
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(photo)}
                  className="block w-full overflow-hidden bg-slate-900"
                >
                  <img
                    src={photo.imageDataUrl}
                    alt={photo.caption}
                    className="h-40 w-full object-cover transition-transform hover:scale-[1.02]"
                  />
                </button>
                <div className="flex items-start justify-between gap-2 p-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {photo.caption}
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                      เบลอข้อมูลส่วนบุคคล {photo.blurCount} จุดแล้ว
                    </p>
                  </div>
                  {canDel && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(photo)}
                      className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      aria-label="ลบภาพถ่าย"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxPhoto && (
        <div
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-3xl overflow-hidden rounded-xl border border-slate-700 bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-200">
              <span>{lightboxPhoto.caption}</span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxPhoto.imageDataUrl}
              alt={lightboxPhoto.caption}
              className="max-h-[78vh] w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
