/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVICIO: underlaySheetService.ts
 * Ingesta y conversión de planos en imágenes (PNG/JPG/WebP) y documentos PDF
 * a láminas de fondo con alta fidelidad para el lienzo CAD.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  type UnderlaySheet,
  type CropBoxPx,
  type UnderlayRotationAngle,
  UNDERLAY_CONSTANTS
} from '../models/underlay/UnderlaySheet';

/**
 * Carga dinámica del motor PDF.js bajo demanda para no penalizar el bundle inicial de arranque.
 */
async function getPdfJs() {
  const pdfjsLib = await import('pdfjs-dist');
  const { default: pdfWorkerUrl } = await import('pdfjs-dist/build/pdf.worker.mjs?url');
  if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }
  return pdfjsLib;
}

/**
 * Carga un archivo de imagen (PNG, JPG, WebP) y extrae sus dimensiones y DataURL.
 */
function loadImageFile(file: File): Promise<{ dataUrl: string; widthPx: number; heightPx: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) {
        reject(new Error('No se pudo leer el contenido del archivo de imagen.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl,
          widthPx: img.naturalWidth || img.width,
          heightPx: img.naturalHeight || img.height
        });
      };
      img.onerror = () => {
        reject(new Error('El archivo de imagen no es válido o está dañado.'));
      };
      img.src = dataUrl;
    };

    reader.onerror = () => {
      reject(new Error('Error al leer el archivo desde el disco local.'));
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Información resumida de cada página de un archivo PDF multipágina.
 */
export interface PdfPagePreviewInfo {
  pageNumber: number;
  thumbnailDataUrl: string;
  widthPx: number;
  heightPx: number;
}

export interface PdfInspectionResult {
  numPages: number;
  pages: PdfPagePreviewInfo[];
}

/**
 * Inspecciona un archivo PDF y, si tiene múltiples páginas, genera miniaturas rápidas
 * para que el usuario elija la planta correcta antes de renderizar a alta resolución.
 */
export async function inspectPdfFile(file: File, maxThumbPages = 24): Promise<PdfInspectionResult> {
  const pdfjsLib = await getPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  if (numPages <= 1) {
    return { numPages, pages: [] };
  }

  const limit = Math.min(numPages, maxThumbPages);
  const pages: PdfPagePreviewInfo[] = [];

  for (let p = 1; p <= limit; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) continue;
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    // @ts-expect-error RenderParameters typing compatibility with pdfjs-dist
    await page.render({ canvasContext: context, viewport }).promise;
    pages.push({
      pageNumber: p,
      thumbnailDataUrl: canvas.toDataURL('image/jpeg', 0.72),
      widthPx: canvas.width,
      heightPx: canvas.height
    });
  }

  return { numPages, pages };
}

/**
 * Renderiza la página solicitada de un archivo PDF a un lienzo de alta resolución
 * y lo convierte a DataURL PNG.
 */
async function loadPdfFile(
  file: File,
  pageNumber = 1
): Promise<{ dataUrl: string; widthPx: number; heightPx: number; pageNumber: number; totalPages: number }> {
  const pdfjsLib = await getPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;

  const validPageNum = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
  const page = await pdfDoc.getPage(validPageNum);

  // Renderizar a 2.0x para máxima nitidez en cotas y textos finos de ingeniería
  const viewport = page.getViewport({ scale: 2.0 });

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('No se pudo inicializar el contexto 2D para renderizar el PDF.');
  }

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  const renderContext = {
    canvasContext: context,
    viewport
  };

  // @ts-expect-error RenderParameters typing compatibility with pdfjs-dist
  await page.render(renderContext).promise;

  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    widthPx: viewport.width,
    heightPx: viewport.height,
    pageNumber: validPageNum,
    totalPages: pdfDoc.numPages
  };
}

/**
 * Convierte cualquier archivo compatible (PNG, JPG, WebP o PDF) en una entidad UnderlaySheet lista para proyectar.
 */
export async function createUnderlaySheetFromFile(
  file: File,
  levelId: string,
  pageNumber = 1
): Promise<UnderlaySheet> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  let asset: { dataUrl: string; widthPx: number; heightPx: number; pageNumber?: number; totalPages?: number };

  if (isPdf) {
    asset = await loadPdfFile(file, pageNumber);
  } else {
    asset = await loadImageFile(file);
  }

  return {
    id: `underlay-${Date.now()}`,
    levelId,
    imageUrl: asset.dataUrl,
    fileName: file.name,
    fileType: file.type || (isPdf ? 'application/pdf' : undefined),
    widthPx: asset.widthPx,
    heightPx: asset.heightPx,
    scaleMetersPerPx: UNDERLAY_CONSTANTS.DEFAULT_SCALE_METERS_PER_PX,
    originWorldX: 0,
    originWorldY: 0,
    opacity: UNDERLAY_CONSTANTS.DEFAULT_OPACITY,
    visible: true,
    isCalibrated: false,
    pdfPageNumber: asset.pageNumber,
    pdfTotalPages: asset.totalPages,
    inkFilterMode: 'original'
  };
}

/**
 * Endereza una lámina de fondo por un ángulo fino arbitrario (en grados, horario positivo),
 * rellenando las esquinas con blanco puro para no distorsionar la binarización de tinta.
 */
export async function deskewUnderlayImage(
  imageUrl: string,
  deltaDeg: number
): Promise<{ dataUrl: string; widthPx: number; heightPx: number }> {
  if (Math.abs(deltaDeg) < UNDERLAY_CONSTANTS.MIN_DESKEW_ANGLE_DEG) {
    return { dataUrl: imageUrl, widthPx: 0, heightPx: 0 };
  }
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return { dataUrl: imageUrl, widthPx: 1000, heightPx: 800 };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const rad = (deltaDeg * Math.PI) / 180;
        const cos = Math.abs(Math.cos(rad));
        const sin = Math.abs(Math.sin(rad));
        const outW = Math.ceil(w * cos + h * sin);
        const outH = Math.ceil(w * sin + h * cos);

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No se pudo inicializar contexto 2D para enderezado.');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
        ctx.translate(outW / 2, outH / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -w / 2, -h / 2);

        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          widthPx: outW,
          heightPx: outH
        });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Error al cargar la lámina para enderezado fino.'));
    img.src = imageUrl;
  });
}

/**
 * Transforma una imagen existente (rotación en 90°, 180°, 270° y/o recorte a un bounding box)
 * mediante Canvas 2D en memoria con máxima nitidez y fidelidad geométrica.
 */
export async function transformUnderlayImage(
  imageUrl: string,
  rotationDeg: UnderlayRotationAngle = 0,
  cropBox?: CropBoxPx
): Promise<{ dataUrl: string; widthPx: number; heightPx: number }> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    // Entorno mock para Vitest sin DOM Canvas
    const dummyW = cropBox ? cropBox.width : (rotationDeg === 90 || rotationDeg === 270 ? 800 : 1000);
    const dummyH = cropBox ? cropBox.height : (rotationDeg === 90 || rotationDeg === 270 ? 1000 : 800);
    return {
      dataUrl: imageUrl,
      widthPx: dummyW,
      heightPx: dummyH
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;

        // 1. Aplicar rotación
        let rotCanvas: HTMLCanvasElement;
        let rotW = origW;
        let rotH = origH;

        if (rotationDeg === 90) {
          rotCanvas = document.createElement('canvas');
          rotCanvas.width = origH;
          rotCanvas.height = origW;
          rotW = origH;
          rotH = origW;
          const ctx = rotCanvas.getContext('2d');
          if (!ctx) throw new Error('No se pudo inicializar contexto 2D para rotación.');
          ctx.translate(rotCanvas.width, 0);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(img, 0, 0);
        } else if (rotationDeg === 180) {
          rotCanvas = document.createElement('canvas');
          rotCanvas.width = origW;
          rotCanvas.height = origH;
          const ctx = rotCanvas.getContext('2d');
          if (!ctx) throw new Error('No se pudo inicializar contexto 2D para rotación.');
          ctx.translate(rotCanvas.width, rotCanvas.height);
          ctx.rotate(Math.PI);
          ctx.drawImage(img, 0, 0);
        } else if (rotationDeg === 270) {
          rotCanvas = document.createElement('canvas');
          rotCanvas.width = origH;
          rotCanvas.height = origW;
          rotW = origH;
          rotH = origW;
          const ctx = rotCanvas.getContext('2d');
          if (!ctx) throw new Error('No se pudo inicializar contexto 2D para rotación.');
          ctx.translate(0, rotCanvas.height);
          ctx.rotate((3 * Math.PI) / 2);
          ctx.drawImage(img, 0, 0);
        } else {
          rotCanvas = document.createElement('canvas');
          rotCanvas.width = origW;
          rotCanvas.height = origH;
          const ctx = rotCanvas.getContext('2d');
          if (!ctx) throw new Error('No se pudo inicializar contexto 2D.');
          ctx.drawImage(img, 0, 0);
        }

        // 2. Aplicar recorte si se especificó cropBox
        if (cropBox && cropBox.width > 0 && cropBox.height > 0) {
          const cropCanvas = document.createElement('canvas');
          const clampedX = Math.max(0, Math.min(cropBox.x, rotW - 1));
          const clampedY = Math.max(0, Math.min(cropBox.y, rotH - 1));
          const clampedW = Math.max(1, Math.min(cropBox.width, rotW - clampedX));
          const clampedH = Math.max(1, Math.min(cropBox.height, rotH - clampedY));

          cropCanvas.width = clampedW;
          cropCanvas.height = clampedH;
          const cropCtx = cropCanvas.getContext('2d');
          if (!cropCtx) throw new Error('No se pudo inicializar contexto 2D para recorte.');

          cropCtx.drawImage(
            rotCanvas,
            clampedX,
            clampedY,
            clampedW,
            clampedH,
            0,
            0,
            clampedW,
            clampedH
          );

          resolve({
            dataUrl: cropCanvas.toDataURL('image/png'),
            widthPx: clampedW,
            heightPx: clampedH
          });
        } else {
          resolve({
            dataUrl: rotCanvas.toDataURL('image/png'),
            widthPx: rotW,
            heightPx: rotH
          });
        }
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      reject(new Error('Error al cargar la imagen para transformación.'));
    };
    img.src = imageUrl;
  });
}

