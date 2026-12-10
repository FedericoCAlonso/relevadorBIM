/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: PlanCameraCaptureModal.tsx (Patrón Estricto MVVM)
 * Responsabilidad Única (SRP):
 * Modal interactivo para fotografiar un plano en papel o croquis con cámara,
 * ajustar las 4 esquinas del área útil con arrastre táctil/mouse y aplicar
 * rectificación proyectiva antes de ingresarlo como lámina de calco (`Underlay`).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useRef, useState, useCallback } from 'react';
import {
  Camera,
  ImagePlus,
  X,
  Check,
  Maximize,
  RotateCcw,
  Loader2,
  ScanLine
} from 'lucide-react';
import { usePlanCameraCaptureViewModel } from '../../../viewmodels/usePlanCameraCaptureViewModel';

interface PlanCameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPlanReady: (file: File) => void | Promise<void>;
}

export const PlanCameraCaptureModal: React.FC<PlanCameraCaptureModalProps> = ({
  isOpen,
  onClose,
  onPlanReady
}) => {
  const {
    photo,
    quad,
    enhanceMode,
    setEnhanceMode,
    enhanceOptions,
    cornerLabels,
    acceptedMime,
    isQuadValid,
    isLoadingPhoto,
    isRectifying,
    errorMessage,
    setErrorMessage,
    loadPhotoFile,
    updateCorner,
    resetDefaultQuad,
    useFullFrameQuad,
    confirmRectification,
    reset
  } = usePlanCameraCaptureViewModel(onPlanReady, onClose);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [draggingCornerIndex, setDraggingCornerIndex] = useState<number | null>(null);

  const handleClose = useCallback(() => {
    if (isRectifying) return;
    reset();
    onClose();
  }, [isRectifying, onClose, reset]);

  const clientToNormalizedPoint = useCallback((clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height
    };
  }, []);

  const handleCornerPointerDown = (index: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDraggingCornerIndex(index);
  };

  const handleCornerPointerMove = (index: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingCornerIndex !== index) return;
    const norm = clientToNormalizedPoint(e.clientX, e.clientY);
    if (norm) {
      updateCorner(index, norm);
    }
  };

  const handleCornerPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (draggingCornerIndex !== null) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setDraggingCornerIndex(null);
    }
  };

  if (!isOpen) return null;

  const polygonPointsAttr = quad
    .map((pt) => `${(pt.x * 100).toFixed(2)},${(pt.y * 100).toFixed(2)}`)
    .join(' ');

  const maskPathD = `M 0 0 H 100 V 100 H 0 Z M ${(quad[0].x * 100).toFixed(2)} ${(quad[0].y * 100).toFixed(2)} L ${(quad[1].x * 100).toFixed(2)} ${(quad[1].y * 100).toFixed(2)} L ${(quad[2].x * 100).toFixed(2)} ${(quad[2].y * 100).toFixed(2)} L ${(quad[3].x * 100).toFixed(2)} ${(quad[3].y * 100).toFixed(2)} Z`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fotografiar plano o croquis como calco"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[60]"
    >
      <div className="bg-white w-full sm:max-w-2xl max-h-[94vh] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-sky-600 text-white rounded-xl shadow-xs">
              <ScanLine size={18} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm leading-tight">
                Fotografiar Plano / Croquis → Calco
              </h3>
              <p className="text-[11px] text-slate-500">
                {photo
                  ? 'Arrastrá las 4 esquinas para enderezar la perspectiva antes de calibrar'
                  : 'Capturá un plano en papel o croquis desde la cámara o galería'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isRectifying}
            aria-label="Cerrar captura de plano"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Inputs nativos ocultos */}
        <input
          ref={cameraInputRef}
          type="file"
          accept={acceptedMime}
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void loadPhotoFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept={acceptedMime}
          className="hidden"
          onChange={(e) => {
            void loadPhotoFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {errorMessage && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-rose-500 hover:text-rose-800 cursor-pointer"
                aria-label="Descartar aviso"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {!photo ? (
            <div className="py-8 px-4 bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center">
                {isLoadingPhoto ? (
                  <Loader2 size={24} className="animate-spin" />
                ) : (
                  <Camera size={24} />
                )}
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <p className="text-sm font-bold text-slate-800">
                  Digitalizá un plano en papel o croquis
                </p>
                <p className="text-xs text-slate-500">
                  Sacá la foto desde arriba con buena luz. En el paso siguiente vas a marcar las 4
                  esquinas para eliminar la inclinación y calibrar la escala en 2 clics.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isLoadingPhoto}
                  onClick={() => cameraInputRef.current?.click()}
                  className="w-full sm:w-auto px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Camera size={16} />
                  <span>Abrir Cámara</span>
                </button>
                <button
                  type="button"
                  disabled={isLoadingPhoto}
                  onClick={() => galleryInputRef.current?.click()}
                  className="w-full sm:w-auto px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ImagePlus size={16} />
                  <span>Elegir de Galería</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Barra rápida de ajuste de esquinas */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-600 font-medium">
                  {isQuadValid
                    ? 'Alineá los 4 vértices con las esquinas del plano.'
                    : 'Atención: los lados del cuadrilátero están cruzados.'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={useFullFrameQuad}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize size={12} />
                    <span>Foto entera</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetDefaultQuad}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Restablecer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Camera size={12} />
                    <span>Otra foto</span>
                  </button>
                </div>
              </div>

              {/* Lienzo interactivo con las 4 esquinas */}
              <div className="bg-slate-950 rounded-2xl p-2 flex items-center justify-center overflow-hidden select-none">
                <div
                  ref={stageRef}
                  className="relative inline-block max-w-full touch-none"
                >
                  <img
                    src={photo.previewDataUrl}
                    alt="Vista previa del plano capturado"
                    draggable={false}
                    className="block max-h-[48vh] max-w-full w-auto h-auto rounded-lg pointer-events-none select-none"
                  />

                  {/* Máscara y polígono del cuadrilátero */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <path
                      d={maskPathD}
                      fillRule="evenodd"
                      className="fill-slate-900/50"
                    />
                    <polygon
                      points={polygonPointsAttr}
                      fill="none"
                      strokeWidth="0.7"
                      strokeDasharray="2 1"
                      className={isQuadValid ? 'stroke-sky-400' : 'stroke-rose-500'}
                    />
                  </svg>

                  {/* 4 Manijas táctiles arrastrables */}
                  {quad.map((pt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`Esquina ${idx + 1}: ${cornerLabels[idx]}`}
                      onPointerDown={(e) => handleCornerPointerDown(idx, e)}
                      onPointerMove={(e) => handleCornerPointerMove(idx, e)}
                      onPointerUp={handleCornerPointerUp}
                      onPointerCancel={handleCornerPointerUp}
                      style={{
                        left: `${pt.x * 100}%`,
                        top: `${pt.y * 100}%`
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-[11px] font-extrabold text-white cursor-grab active:cursor-grabbing touch-none transition-transform ${
                        draggingCornerIndex === idx ? 'scale-125' : ''
                      } ${isQuadValid ? 'bg-sky-600' : 'bg-rose-600'}`}
                      title={cornerLabels[idx]}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selector de mejora tonal */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Mejora visual del plano
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {enhanceOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEnhanceMode(opt.id)}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                        enhanceMode === opt.id
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                      <div
                        className={`text-[10px] leading-tight mt-0.5 line-clamp-2 ${
                          enhanceMode === opt.id ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Pie de acciones */}
        {photo && (
          <div className="p-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isRectifying}
              onClick={handleClose}
              className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl font-bold text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isRectifying || !isQuadValid}
              onClick={() => void confirmRectification()}
              className="flex-1 py-2.5 px-4 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {isRectifying ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Rectificando perspectiva...</span>
                </>
              ) : (
                <>
                  <Check size={15} />
                  <span>Rectificar y Cargar como Calco</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
