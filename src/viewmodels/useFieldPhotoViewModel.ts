/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL: useFieldPhotoViewModel.ts (Patrón Estricto MVVM)
 * Responsabilidad Única (SRP):
 * Orquesta la captura con cámara / selección de galería, compresión offline,
 * edición de epígrafes y eliminación de fotografías de campo vinculadas a una
 * entidad específica del proyecto BIM (Boca, Tablero o Ambiente).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useMemo, useCallback } from 'react';
import { useProjectStore } from './useProjectStore';
import { compressFieldPhotoFile } from '../services/cameraImageService';
import {
  FIELD_PHOTO_CONFIG,
  FIELD_PHOTO_TARGET_META,
  FIELD_PHOTO_CAPTION_PRESETS,
  getFieldPhotosForTarget,
  type FieldPhotoTargetType
} from '../models/surveying/FieldPhoto';

export function useFieldPhotoViewModel(
  targetType: FieldPhotoTargetType,
  targetId: string,
  levelId?: string
) {
  const {
    project,
    addFieldPhoto,
    updateFieldPhotoCaption,
    deleteFieldPhoto
  } = useProjectStore();

  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const photos = useMemo(
    () => getFieldPhotosForTarget(project.fieldPhotos, targetType, targetId),
    [project.fieldPhotos, targetType, targetId]
  );

  const targetMeta = FIELD_PHOTO_TARGET_META[targetType];
  const captionPresets = FIELD_PHOTO_CAPTION_PRESETS[targetType];
  const canAddMore = photos.length < FIELD_PHOTO_CONFIG.MAX_PHOTOS_PER_TARGET;
  const resolvedLevelId = levelId || project.activeLevelId;

  const captureFromFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;

      const remainingSlots = Math.max(
        0,
        FIELD_PHOTO_CONFIG.MAX_PHOTOS_PER_TARGET - photos.length
      );
      if (remainingSlots <= 0) {
        setErrorMessage(
          `Máximo de ${FIELD_PHOTO_CONFIG.MAX_PHOTOS_PER_TARGET} fotos por ${targetMeta.label.toLowerCase()}.`
        );
        return;
      }

      const filesToProcess = Array.from(fileList).slice(0, remainingSlots);
      setIsProcessing(true);
      setErrorMessage(null);

      try {
        for (const file of filesToProcess) {
          const compressed = await compressFieldPhotoFile(file);
          addFieldPhoto({
            targetType,
            targetId,
            levelId: resolvedLevelId,
            caption: '',
            imageDataUrl: compressed.imageDataUrl,
            thumbnailDataUrl: compressed.thumbnailDataUrl,
            mimeType: compressed.mimeType,
            widthPx: compressed.widthPx,
            heightPx: compressed.heightPx,
            sizeBytes: compressed.sizeBytes
          });
        }
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Error al procesar la fotografía de campo.'
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [addFieldPhoto, photos.length, resolvedLevelId, targetId, targetMeta.label, targetType]
  );

  const updateCaption = useCallback(
    (photoId: string, caption: string) => {
      updateFieldPhotoCaption(photoId, caption);
    },
    [updateFieldPhotoCaption]
  );

  const removePhoto = useCallback(
    (photoId: string) => {
      deleteFieldPhoto(photoId);
    },
    [deleteFieldPhoto]
  );

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    photos,
    photoCount: photos.length,
    maxPhotos: FIELD_PHOTO_CONFIG.MAX_PHOTOS_PER_TARGET,
    acceptedMime: FIELD_PHOTO_CONFIG.ACCEPTED_IMAGE_MIME,
    targetMeta,
    captionPresets,
    canAddMore,
    isProcessing,
    errorMessage,
    clearError,
    captureFromFiles,
    updateCaption,
    removePhoto
  };
}
