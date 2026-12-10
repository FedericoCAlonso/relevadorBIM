/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL: usePlanCameraCaptureViewModel.ts (Patrón Estricto MVVM)
 * Responsabilidad Única (SRP):
 * Orquesta el flujo de captura de plano en papel / croquis con cámara,
 * manipulación de las 4 esquinas proyectivas, selección del filtro tonal
 * y rectificación final a `File` PNG para ingesta como `UnderlaySheet`.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useCallback, useMemo } from 'react';
import {
  PLAN_ENHANCE_OPTIONS,
  QUAD_CORNER_LABELS,
  PERSPECTIVE_RECTIFIER_CONFIG,
  createDefaultNormalizedQuad,
  createFullFrameNormalizedQuad,
  isConvexQuad,
  type PlanEnhanceMode,
  type Point2D,
  type QuadCorners
} from '../models/underlay/PerspectiveRectifier';
import {
  preparePlanPhotoForRectification,
  rectifyPlanPhotoToFile,
  type LoadedPlanPhotoPreview
} from '../services/planCameraService';

export function usePlanCameraCaptureViewModel(
  onPlanReady: (file: File) => void | Promise<void>,
  onClose: () => void
) {
  const [photo, setPhoto] = useState<LoadedPlanPhotoPreview | null>(null);
  const [quad, setQuad] = useState<QuadCorners>(() => createDefaultNormalizedQuad());
  const [enhanceMode, setEnhanceMode] = useState<PlanEnhanceMode>('clean_document');
  const [isLoadingPhoto, setIsLoadingPhoto] = useState(false);
  const [isRectifying, setIsRectifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isQuadValid = useMemo(() => isConvexQuad(quad), [quad]);

  const reset = useCallback(() => {
    setPhoto(null);
    setQuad(createDefaultNormalizedQuad());
    setEnhanceMode('clean_document');
    setIsLoadingPhoto(false);
    setIsRectifying(false);
    setErrorMessage(null);
  }, []);

  const loadPhotoFile = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    setIsLoadingPhoto(true);
    setErrorMessage(null);
    try {
      const prepared = await preparePlanPhotoForRectification(file);
      setPhoto(prepared);
      setQuad(createDefaultNormalizedQuad());
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Error al cargar la foto del plano.'
      );
    } finally {
      setIsLoadingPhoto(false);
    }
  }, []);

  const updateCorner = useCallback((cornerIndex: number, nextPoint: Point2D) => {
    if (cornerIndex < 0 || cornerIndex > 3) return;
    const clamped: Point2D = {
      x: Math.max(0, Math.min(1, nextPoint.x)),
      y: Math.max(0, Math.min(1, nextPoint.y))
    };
    setQuad((prev) => {
      const copy: QuadCorners = [prev[0], prev[1], prev[2], prev[3]];
      copy[cornerIndex] = clamped;
      return copy;
    });
  }, []);

  const resetDefaultQuad = useCallback(() => {
    setQuad(createDefaultNormalizedQuad());
  }, []);

  const useFullFrameQuad = useCallback(() => {
    setQuad(createFullFrameNormalizedQuad());
  }, []);

  const confirmRectification = useCallback(async () => {
    if (!photo) return;
    if (!isQuadValid) {
      setErrorMessage(
        'Las 4 esquinas forman un polígono cruzado. Reordená los vértices para encerrar el plano.'
      );
      return;
    }

    setIsRectifying(true);
    setErrorMessage(null);
    try {
      const rectifiedFile = await rectifyPlanPhotoToFile({
        sourceDataUrl: photo.previewDataUrl,
        normalizedQuad: quad,
        enhanceMode,
        originalFileName: photo.fileName
      });
      await onPlanReady(rectifiedFile);
      reset();
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Error al rectificar la perspectiva del plano.'
      );
    } finally {
      setIsRectifying(false);
    }
  }, [enhanceMode, isQuadValid, onClose, onPlanReady, photo, quad, reset]);

  return {
    photo,
    quad,
    enhanceMode,
    setEnhanceMode,
    enhanceOptions: PLAN_ENHANCE_OPTIONS,
    cornerLabels: QUAD_CORNER_LABELS,
    acceptedMime: PERSPECTIVE_RECTIFIER_CONFIG.ACCEPTED_IMAGE_MIME,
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
  };
}
