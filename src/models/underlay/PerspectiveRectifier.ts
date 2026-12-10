/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO DE DOMINIO PURO: PerspectiveRectifier.ts
 * Responsabilidad Única (SRP):
 * Rectificación proyectiva 2D (Homografía de 4 esquinas / DLT) para convertir
 * fotografías de planos en papel o croquis tomados con cámara en láminas
 * ortogonales planas listas para calco y calibración métrica (`UnderlaySheet`).
 * 100% puro (sin dependencias DOM ni librerías externas).
 * ═══════════════════════════════════════════════════════════════════════════
 */

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Cuadrilátero ordenado en sentido horario desde esquina superior izquierda:
 * [Top-Left, Top-Right, Bottom-Right, Bottom-Left]
 */
export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];

/**
 * Matriz de homografía 3×3 en orden fila-mayor normalizada con h[8] = 1.
 */
export type HomographyMatrix = readonly [
  number, number, number,
  number, number, number,
  number, number, number
];

export type PlanEnhanceMode = 'original' | 'clean_document' | 'high_contrast_bw';

export interface PlanEnhanceOption {
  readonly id: PlanEnhanceMode;
  readonly label: string;
  readonly description: string;
}

export const PLAN_ENHANCE_OPTIONS: readonly PlanEnhanceOption[] = [
  {
    id: 'clean_document',
    label: 'Papel Limpio',
    description: 'Aclara el fondo del papel y realza trazos en tinta o lápiz'
  },
  {
    id: 'high_contrast_bw',
    label: 'B&N Técnico',
    description: 'Alto contraste en escala de grises para croquis a mano'
  },
  {
    id: 'original',
    label: 'Color Original',
    description: 'Preserva los colores exactos de la fotografía'
  }
] as const;

export const QUAD_CORNER_LABELS: readonly [string, string, string, string] = [
  'Sup. Izq.',
  'Sup. Der.',
  'Inf. Der.',
  'Inf. Izq.'
] as const;

export const PERSPECTIVE_RECTIFIER_CONFIG = {
  DEFAULT_CORNER_MARGIN_RATIO: 0.08,
  MAX_OUTPUT_DIMENSION_PX: 1800,
  MIN_OUTPUT_DIMENSION_PX: 64,
  MIN_QUAD_AREA_PX: 100,
  HANDLE_HIT_RADIUS_NORM: 0.09,
  OUTPUT_MIME_TYPE: 'image/png',
  ACCEPTED_IMAGE_MIME: 'image/*'
} as const;

/**
 * Genera el cuadrilátero inicial en coordenadas normalizadas [0..1] con margen uniforme.
 */
export function createDefaultNormalizedQuad(
  marginRatio: number = PERSPECTIVE_RECTIFIER_CONFIG.DEFAULT_CORNER_MARGIN_RATIO
): QuadCorners {
  const m = Math.max(0, Math.min(0.4, marginRatio));
  const far = 1 - m;
  return [
    { x: m, y: m },
    { x: far, y: m },
    { x: far, y: far },
    { x: m, y: far }
  ];
}

/**
 * Genera el cuadrilátero completo [0..1] (sin recorte de perspectiva).
 */
export function createFullFrameNormalizedQuad(): QuadCorners {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 }
  ];
}

/**
 * Convierte un cuadrilátero normalizado [0..1] a coordenadas de píxeles en la imagen origen.
 */
export function denormalizeQuad(
  normQuad: QuadCorners,
  widthPx: number,
  heightPx: number
): QuadCorners {
  const maxX = Math.max(1, widthPx - 1);
  const maxY = Math.max(1, heightPx - 1);
  return [
    { x: clamp01(normQuad[0].x) * maxX, y: clamp01(normQuad[0].y) * maxY },
    { x: clamp01(normQuad[1].x) * maxX, y: clamp01(normQuad[1].y) * maxY },
    { x: clamp01(normQuad[2].x) * maxX, y: clamp01(normQuad[2].y) * maxY },
    { x: clamp01(normQuad[3].x) * maxX, y: clamp01(normQuad[3].y) * maxY }
  ];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Verifica que el cuadrilátero [TL, TR, BR, BL] sea estrictamente convexo
 * y no auto-intersectado (evita inversiones degeneradas en la homografía).
 */
export function isConvexQuad(quad: QuadCorners): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const currentSign = cross > 0 ? 1 : -1;
    if (sign === 0) {
      sign = currentSign;
    } else if (sign !== currentSign) {
      return false;
    }
  }
  return true;
}

/**
 * Calcula el área del cuadrilátero en unidades cuadradas (píxeles²).
 */
export function computeQuadArea(quad: QuadCorners): number {
  let area2 = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    area2 += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area2) * 0.5;
}

/**
 * Estima las dimensiones de salida óptimas (ancho × alto en píxeles) para el plano
 * rectificado a partir de las aristas opuestas del cuadrilátero marcado, respetando
 * el tope máximo de resolución para mantener agilidad en dispositivos móviles.
 */
export function computeRectifiedOutputDimensions(
  quadPx: QuadCorners,
  maxDimensionPx: number = PERSPECTIVE_RECTIFIER_CONFIG.MAX_OUTPUT_DIMENSION_PX
): { widthPx: number; heightPx: number } {
  const [tl, tr, br, bl] = quadPx;
  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const bottomW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  let width = Math.max(PERSPECTIVE_RECTIFIER_CONFIG.MIN_OUTPUT_DIMENSION_PX, Math.max(topW, bottomW));
  let height = Math.max(PERSPECTIVE_RECTIFIER_CONFIG.MIN_OUTPUT_DIMENSION_PX, Math.max(leftH, rightH));

  const longest = Math.max(width, height);
  if (longest > maxDimensionPx) {
    const scale = maxDimensionPx / longest;
    width *= scale;
    height *= scale;
  }

  return {
    widthPx: Math.max(PERSPECTIVE_RECTIFIER_CONFIG.MIN_OUTPUT_DIMENSION_PX, Math.round(width)),
    heightPx: Math.max(PERSPECTIVE_RECTIFIER_CONFIG.MIN_OUTPUT_DIMENSION_PX, Math.round(height))
  };
}

/**
 * Resuelve un sistema lineal 8×8 mediante eliminación Gaussiana con pivoteo parcial.
 */
function solveLinearSystem8x8(matrix: number[][], rhs: number[]): number[] | null {
  const n = 8;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row++) {
      const candidate = Math.abs(aug[row][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = row;
      }
    }

    if (maxAbs < 1e-10) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivotVal = aug[col][col];
    for (let j = col; j <= n; j++) {
      aug[col][j] /= pivotVal;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (Math.abs(factor) < 1e-14) continue;
      for (let j = col; j <= n; j++) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row[n]);
}

/**
 * Calcula la matriz de homografía proyectiva 3×3 que mapea los 4 puntos `src`
 * exactamente sobre los 4 puntos `dst`:
 *   u = (h0*x + h1*y + h2) / (h6*x + h7*y + 1)
 *   v = (h3*x + h4*y + h5) / (h6*x + h7*y + 1)
 */
export function solveHomography(src: QuadCorners, dst: QuadCorners): HomographyMatrix | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const x = src[i].x;
    const y = src[i].y;
    const u = dst[i].x;
    const v = dst[i].y;

    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem8x8(A, b);
  if (!h) return null;

  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Proyecta un punto 2D utilizando una matriz de homografía 3×3.
 */
export function applyHomographyPoint(H: HomographyMatrix, p: Point2D): Point2D | null {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-9) return null;
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w
  };
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

/**
 * Aplica mejora tonal opcional para fotografías de planos en papel / croquis.
 */
function enhancePlanPixel(
  r: number,
  g: number,
  b: number,
  mode: PlanEnhanceMode
): [number, number, number] {
  if (mode === 'original') {
    return [clampByte(r), clampByte(g), clampByte(b)];
  }

  const luma = 0.299 * r + 0.587 * g + 0.114 * b;

  if (mode === 'high_contrast_bw') {
    // Curva sigmoide linealizada: empuja el papel (>185) a blanco puro y acentúa líneas (<130)
    const normalized = (luma - 95) / 95;
    const stretched = clampByte(normalized * 255);
    return [stretched, stretched, stretched];
  }

  // 'clean_document': aclara sombras de papel preservando tintas de color (rojo/azul/verde)
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const chroma = maxC - minC;

  // Fondo neutro claro (papel con sombra suave) → empujar hacia blanco
  if (chroma < 26 && luma > 155) {
    const boost = Math.min(1, (luma - 155) / 55);
    const outR = r + (255 - r) * boost;
    const outG = g + (255 - g) * boost;
    const outB = b + (255 - b) * boost;
    return [clampByte(outR), clampByte(outG), clampByte(outB)];
  }

  // Trazos y tintas: ligero aumento de contraste sin destruir color
  const contrast = 1.18;
  return [
    clampByte((r - 128) * contrast + 128),
    clampByte((g - 128) * contrast + 128),
    clampByte((b - 128) * contrast + 128)
  ];
}

/**
 * Ejecuta la rectificación proyectiva inversa con interpolación bilineal sobre un buffer RGBA.
 * Mapea el rectángulo destino `(outW × outH)` desde las 4 esquinas `srcQuadPx` de la imagen origen.
 */
export function warpRgbaImageDataBilinear(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  srcQuadPx: QuadCorners,
  outW: number,
  outH: number,
  enhanceMode: PlanEnhanceMode = 'original'
): Uint8ClampedArray | null {
  if (srcW < 2 || srcH < 2 || outW < 2 || outH < 2) return null;
  if (!isConvexQuad(srcQuadPx)) return null;
  if (computeQuadArea(srcQuadPx) < PERSPECTIVE_RECTIFIER_CONFIG.MIN_QUAD_AREA_PX) return null;

  const dstRect: QuadCorners = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 }
  ];

  // Homografía inversa: destino (plano rectificado) -> origen (foto en perspectiva)
  const Hinv = solveHomography(dstRect, srcQuadPx);
  if (!Hinv) return null;

  const outData = new Uint8ClampedArray(outW * outH * 4);
  const h0 = Hinv[0], h1 = Hinv[1], h2 = Hinv[2];
  const h3 = Hinv[3], h4 = Hinv[4], h5 = Hinv[5];
  const h6 = Hinv[6], h7 = Hinv[7], h8 = Hinv[8];
  const maxSrcX = srcW - 1;
  const maxSrcY = srcH - 1;

  for (let y = 0; y < outH; y++) {
    const rowU = h1 * y + h2;
    const rowV = h4 * y + h5;
    const rowW = h7 * y + h8;
    const rowOffset = y * outW * 4;

    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + rowW;
      const dstIdx = rowOffset + x * 4;

      if (Math.abs(denom) < 1e-9) {
        outData[dstIdx] = 255;
        outData[dstIdx + 1] = 255;
        outData[dstIdx + 2] = 255;
        outData[dstIdx + 3] = 255;
        continue;
      }

      const sx = (h0 * x + rowU) / denom;
      const sy = (h3 * x + rowV) / denom;

      if (sx < 0 || sy < 0 || sx > maxSrcX || sy > maxSrcY) {
        outData[dstIdx] = 255;
        outData[dstIdx + 1] = 255;
        outData[dstIdx + 2] = 255;
        outData[dstIdx + 3] = 255;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 < maxSrcX ? x0 + 1 : maxSrcX;
      const y1 = y0 < maxSrcY ? y0 + 1 : maxSrcY;
      const fx = sx - x0;
      const fy = sy - y0;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      const r = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      const g = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      const b = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;

      const [er, eg, eb] = enhancePlanPixel(r, g, b, enhanceMode);
      outData[dstIdx] = er;
      outData[dstIdx + 1] = eg;
      outData[dstIdx + 2] = eb;
      outData[dstIdx + 3] = 255;
    }
  }

  return outData;
}
