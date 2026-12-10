/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVICIO: cameraImageService.ts
 * Responsabilidad Única (SRP):
 * Decodificación, redimensionado y compresión en cliente de fotografías
 * capturadas con la cámara del dispositivo o seleccionadas desde galería,
 * generando versión de archivo liviana (~100-150 KB) y miniatura rápida.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  FIELD_PHOTO_CONFIG,
  computeConstrainedPhotoDimensions,
  estimateDataUrlByteSize
} from '../models/surveying/FieldPhoto';

export interface CompressedFieldPhotoAsset {
  imageDataUrl: string;
  thumbnailDataUrl: string;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
}

/**
 * Carga un archivo `File` de imagen a un elemento `HTMLImageElement` decodificado.
 */
export function loadImageElementFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen capturada. Verificá el formato del archivo.'));
    };
    img.src = objectUrl;
  });
}

function renderResizedDataUrl(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  mimeType: string,
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto gráfico 2D para comprimir la foto.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  return canvas.toDataURL(mimeType, quality);
}

/**
 * Comprime una imagen proveniente de la cámara o galería a una versión optimizada
 * para almacenamiento offline en IndexedDB y genera su miniatura.
 */
export async function compressFieldPhotoFile(file: File): Promise<CompressedFieldPhotoAsset> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('El procesamiento de imágenes requiere un entorno de navegador.');
  }

  const img = await loadImageElementFromFile(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  const fullDims = computeConstrainedPhotoDimensions(
    naturalW,
    naturalH,
    FIELD_PHOTO_CONFIG.MAX_FULL_DIMENSION_PX
  );
  const thumbDims = computeConstrainedPhotoDimensions(
    naturalW,
    naturalH,
    FIELD_PHOTO_CONFIG.MAX_THUMB_DIMENSION_PX
  );

  const mimeType = FIELD_PHOTO_CONFIG.OUTPUT_MIME_TYPE;
  const imageDataUrl = renderResizedDataUrl(
    img,
    fullDims.widthPx,
    fullDims.heightPx,
    mimeType,
    FIELD_PHOTO_CONFIG.FULL_JPEG_QUALITY
  );
  const thumbnailDataUrl = renderResizedDataUrl(
    img,
    thumbDims.widthPx,
    thumbDims.heightPx,
    mimeType,
    FIELD_PHOTO_CONFIG.THUMB_JPEG_QUALITY
  );

  return {
    imageDataUrl,
    thumbnailDataUrl,
    mimeType,
    widthPx: fullDims.widthPx,
    heightPx: fullDims.heightPx,
    sizeBytes: estimateDataUrlByteSize(imageDataUrl)
  };
}
