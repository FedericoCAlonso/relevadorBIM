/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVICIO: planCameraService.ts
 * Responsabilidad Única (SRP):
 * Adapta fotografías de planos en papel / croquis capturadas por la cámara
 * del dispositivo a buffers Canvas 2D, ejecuta la rectificación proyectiva
 * pura (`PerspectiveRectifier`) y empaqueta el resultado como `File` PNG
 * compatible con el flujo de ingesta y calibración de `UnderlaySheet`.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { loadImageElementFromFile } from './cameraImageService';
import {
  PERSPECTIVE_RECTIFIER_CONFIG,
  computeRectifiedOutputDimensions,
  denormalizeQuad,
  warpRgbaImageDataBilinear,
  type PlanEnhanceMode,
  type QuadCorners
} from '../models/underlay/PerspectiveRectifier';

export interface LoadedPlanPhotoPreview {
  previewDataUrl: string;
  widthPx: number;
  heightPx: number;
  fileName: string;
}

const MAX_WORKING_SOURCE_PX = 2400;

/**
 * Decodifica una foto capturada de un plano en papel y genera un canvas de trabajo
 * acotado para edición fluida de esquinas y rectificación sin agotar memoria en móvil.
 */
export async function preparePlanPhotoForRectification(
  file: File
): Promise<LoadedPlanPhotoPreview> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('La captura de plano requiere un entorno de navegador.');
  }

  const img = await loadImageElementFromFile(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  const longest = Math.max(naturalW, naturalH);
  const scale = longest > MAX_WORKING_SOURCE_PX ? MAX_WORKING_SOURCE_PX / longest : 1;
  const workW = Math.max(1, Math.round(naturalW * scale));
  const workH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = workW;
  canvas.height = workH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto gráfico para leer la fotografía.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, workW, workH);

  return {
    previewDataUrl: canvas.toDataURL('image/jpeg', 0.9),
    widthPx: workW,
    heightPx: workH,
    fileName: file.name || `plano_camara_${Date.now()}.jpg`
  };
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo decodificar la vista previa del plano.'));
    img.src = dataUrl;
  });
}

function canvasToPngFile(canvas: HTMLCanvasElement, baseFileName: string): Promise<File> {
  const sanitizedBase = baseFileName.replace(/\.[^.]+$/, '') || 'plano_camara';
  const targetName = `${sanitizedBase}_rectificado.png`;

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo generar la imagen rectificada del plano.'));
          return;
        }
        resolve(new File([blob], targetName, { type: PERSPECTIVE_RECTIFIER_CONFIG.OUTPUT_MIME_TYPE }));
      },
      PERSPECTIVE_RECTIFIER_CONFIG.OUTPUT_MIME_TYPE
    );
  });
}

/**
 * Rectifica la región delimitada por `normalizedQuad` en la foto del plano
 * y devuelve un `File` PNG listo para inyectar en `useUnderlaySheetViewModel.handleLoadFile`.
 */
export async function rectifyPlanPhotoToFile(params: {
  sourceDataUrl: string;
  normalizedQuad: QuadCorners;
  enhanceMode: PlanEnhanceMode;
  originalFileName: string;
}): Promise<File> {
  const { sourceDataUrl, normalizedQuad, enhanceMode, originalFileName } = params;
  const img = await loadImageFromDataUrl(sourceDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) {
    throw new Error('No se pudo inicializar el buffer origen de rectificación.');
  }
  srcCtx.drawImage(img, 0, 0, srcW, srcH);
  const srcImageData = srcCtx.getImageData(0, 0, srcW, srcH);

  const srcQuadPx = denormalizeQuad(normalizedQuad, srcW, srcH);
  const { widthPx: outW, heightPx: outH } = computeRectifiedOutputDimensions(srcQuadPx);

  const warpedBytes = warpRgbaImageDataBilinear(
    srcImageData.data,
    srcW,
    srcH,
    srcQuadPx,
    outW,
    outH,
    enhanceMode
  );

  if (!warpedBytes) {
    throw new Error(
      'Las 4 esquinas seleccionadas no forman un cuadrilátero válido. Ajustá los vértices sin cruzar los lados.'
    );
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('No se pudo inicializar el lienzo destino de rectificación.');
  }

  const outImageData = outCtx.createImageData(outW, outH);
  outImageData.data.set(warpedBytes);
  outCtx.putImageData(outImageData, 0, 0);

  return canvasToPngFile(outCanvas, originalFileName);
}
