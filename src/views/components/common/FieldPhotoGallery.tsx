/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTE DE VISTA: FieldPhotoGallery.tsx (Patrón Estricto MVVM)
 * Responsabilidad Única (SRP):
 * Captura fotográfica directa con cámara trasera (`capture="environment"`)
 * o galería, tira de miniaturas, edición de epígrafe y visor Lightbox
 * para evidencia de campo vinculada a Bocas, Tableros y Ambientes.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2, X, Loader2, Maximize2 } from 'lucide-react';
import { useFieldPhotoViewModel } from '../../../viewmodels/useFieldPhotoViewModel';
import {
  formatPhotoByteSize,
  type FieldPhotoAttachment,
  type FieldPhotoTargetType
} from '../../../models/surveying/FieldPhoto';
import { confirmAction } from '../../../viewmodels/useDialogStore';

interface FieldPhotoGalleryProps {
  targetType: FieldPhotoTargetType;
  targetId: string;
  levelId?: string;
  compact?: boolean;
}

export const FieldPhotoGallery: React.FC<FieldPhotoGalleryProps> = React.memo(
  ({ targetType, targetId, levelId, compact = true }) => {
    const {
      photos,
      maxPhotos,
      acceptedMime,
      targetMeta,
      captionPresets,
      canAddMore,
      isProcessing,
      errorMessage,
      clearError,
      captureFromFiles,
      updateCaption,
      removePhoto
    } = useFieldPhotoViewModel(targetType, targetId, levelId);

    const cameraInputRef = useRef<HTMLInputElement | null>(null);
    const galleryInputRef = useRef<HTMLInputElement | null>(null);
    const [activeLightboxPhotoId, setActiveLightboxPhotoId] = useState<string | null>(null);

    const activePhoto: FieldPhotoAttachment | null =
      activeLightboxPhotoId ? photos.find((p) => p.id === activeLightboxPhotoId) || null : null;

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      await captureFromFiles(files);
      e.target.value = '';
    };

    const handleDeletePhoto = async (photo: FieldPhotoAttachment) => {
      const ok = await confirmAction({
        title: 'Eliminar fotografía',
        message: 'Se quitará esta foto de evidencia del relevamiento.',
        confirmLabel: 'Eliminar'
      });
      if (ok) {
        if (activeLightboxPhotoId === photo.id) {
          setActiveLightboxPhotoId(null);
        }
        removePhoto(photo.id);
      }
    };

    return (
      <div className="space-y-2">
        {/* Inputs nativos ocultos: cámara trasera y galería */}
        <input
          ref={cameraInputRef}
          type="file"
          accept={acceptedMime}
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept={acceptedMime}
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Botonera de Captura */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!canAddMore || isProcessing}
            onClick={() => cameraInputRef.current?.click()}
            className="py-1.5 px-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {isProcessing ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Camera size={13} />
            )}
            <span>Sacar Foto</span>
          </button>

          <button
            type="button"
            disabled={!canAddMore || isProcessing}
            onClick={() => galleryInputRef.current?.click()}
            className="py-1.5 px-2 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-300 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <ImagePlus size={13} />
            <span>Galería</span>
          </button>
        </div>

        {errorMessage && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-rose-50 border border-rose-200 rounded-lg text-[11px] text-rose-700">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearError}
              className="text-rose-500 hover:text-rose-800 cursor-pointer"
              aria-label="Cerrar error"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* Galería de Miniaturas */}
        {photos.length === 0 ? (
          <p className="text-[11px] text-slate-400 text-center py-1.5">
            Sin fotos de evidencia todavía ({photos.length}/{maxPhotos}).
          </p>
        ) : (
          <div className={`grid gap-1.5 ${compact ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-4'}`}>
            {photos.map((photo) => (
              <div
                key={photo.id}
                className="group relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100 aspect-square"
              >
                <button
                  type="button"
                  onClick={() => setActiveLightboxPhotoId(photo.id)}
                  className="w-full h-full block cursor-pointer focus:outline-none"
                  title={photo.caption || 'Ampliar fotografía'}
                >
                  <img
                    src={photo.thumbnailDataUrl || photo.imageDataUrl}
                    alt={photo.caption || `Foto de ${targetMeta.label}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                    <Maximize2
                      size={14}
                      className="text-white opacity-0 group-hover:opacity-100 drop-shadow transition-opacity"
                    />
                  </span>
                </button>

                {photo.caption && (
                  <div className="absolute bottom-0 inset-x-0 bg-slate-900/75 text-white text-[9px] px-1.5 py-0.5 truncate pointer-events-none">
                    {photo.caption}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleDeletePhoto(photo)}
                  aria-label="Eliminar fotografía"
                  className="absolute top-1 right-1 p-1 bg-slate-900/70 hover:bg-rose-600 text-white rounded-md opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Visor Lightbox y Edición de Epígrafe */}
        {activePhoto && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Vista ampliada de fotografía de campo"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveLightboxPhotoId(null);
            }}
            className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-[70]"
          >
            <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 bg-slate-50">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Evidencia Fotográfica · {targetMeta.label}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {activePhoto.widthPx}×{activePhoto.heightPx}px ·{' '}
                    {formatPhotoByteSize(activePhoto.sizeBytes)} ·{' '}
                    {new Date(activePhoto.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDeletePhoto(activePhoto)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                    title="Eliminar foto"
                  >
                    <Trash2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveLightboxPhotoId(null)}
                    aria-label="Cerrar vista ampliada"
                    className="p-1.5 text-slate-500 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-950 flex items-center justify-center overflow-hidden min-h-[220px]">
                <img
                  src={activePhoto.imageDataUrl}
                  alt={activePhoto.caption || `Evidencia de ${targetMeta.label}`}
                  className="max-w-full max-h-[58vh] object-contain"
                />
              </div>

              <div className="p-3.5 bg-slate-50 border-t border-slate-200 space-y-2">
                <label className="block text-[10px] font-bold uppercase text-slate-500">
                  Epígrafe / Nota de foto
                </label>
                <input
                  type="text"
                  value={activePhoto.caption}
                  onChange={(e) => updateCaption(activePhoto.id, e.target.value)}
                  placeholder={targetMeta.captionPlaceholder}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="flex flex-wrap gap-1">
                  {captionPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateCaption(activePhoto.id, preset)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-medium border cursor-pointer transition-colors ${
                        activePhoto.caption === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
FieldPhotoGallery.displayName = 'FieldPhotoGallery';
