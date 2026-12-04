/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: UnderlaySheet.ts (Patrón Estricto MVVM)
 * Entidad de dominio puro para láminas de fondo (planos en PNG, JPG, WebP o PDF)
 * utilizadas como calco métrico y referencia visual en el relevamiento.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type UnderlayInkFilterMode = 'original' | 'highlight_color' | 'dim_architecture';

export interface UnderlayInkFilterOption {
  readonly id: UnderlayInkFilterMode;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export const UNDERLAY_INK_FILTER_OPTIONS: readonly UnderlayInkFilterOption[] = [
  {
    id: 'original',
    label: 'Original',
    shortLabel: 'Orig.',
    description: 'Plano de fondo sin alterar colores ni contraste'
  },
  {
    id: 'highlight_color',
    label: 'Resaltar Color Eléctrico',
    shortLabel: 'Color',
    description: 'Realza trazos en color (rojo/azul/verde) y atenúa muros grises/negros'
  },
  {
    id: 'dim_architecture',
    label: 'Fondo Tenue',
    shortLabel: 'Tenue',
    description: 'Suaviza la arquitectura de fondo para priorizar el relevamiento encima'
  }
] as const;

export interface UnderlaySheet {
  id: string;
  levelId: string;           // Cada nivel o planta puede tener su propia lámina
  imageUrl: string;          // Data URL (PNG/JPEG/WebP) en base64
  fileName: string;          // Nombre del archivo original (ej. "planta-baja.png")
  fileType?: string;         // Tipo MIME (ej. "image/png", "application/pdf")
  widthPx: number;           // Ancho nativo de la imagen en píxeles
  heightPx: number;          // Alto nativo de la imagen en píxeles
  scaleMetersPerPx: number;  // Relación métrica calculada: metros por píxel (ej. 0.02 = 50px/metro)
  originWorldX: number;      // Coordenada métrica X de anclaje (por defecto 0.0)
  originWorldY: number;      // Coordenada métrica Y de anclaje (por defecto 0.0)
  opacity: number;           // Opacidad visual de la lámina (entre 0.05 y 1.0, por defecto 0.65)
  visible: boolean;          // Visibilidad activa de la lámina
  isCalibrated: boolean;     // Indica si el usuario ya calibró la escala con una cota real
  rotationDeg?: number;      // Giro angular opcional en grados
  pdfPageNumber?: number;    // Número de página importada cuando proviene de un PDF multipágina
  pdfTotalPages?: number;    // Total de páginas del PDF origen
  inkFilterMode?: UnderlayInkFilterMode; // Filtro visual para resaltar capa eléctrica vs arquitectura
}

export interface CropBoxPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type UnderlayRotationAngle = 0 | 90 | 180 | 270;

/**
 * Constantes por defecto para láminas de fondo
 */
export const UNDERLAY_CONSTANTS = {
  DEFAULT_SCALE_METERS_PER_PX: 0.02, // 1 metro = 50 píxeles por defecto
  DEFAULT_OPACITY: 0.65,
  MIN_OPACITY: 0.10,
  MAX_OPACITY: 1.0,
  OPACITY_PRESETS: [0.30, 0.65, 0.95] as const,
  MIN_DESKEW_ANGLE_DEG: 0.15,
  MAX_DESKEW_ANGLE_DEG: 25.0
} as const;

/**
 * Calcula el ángulo fino (en grados, sentido horario positivo en coordenadas SVG)
 * necesario para enderezar un plano de fondo tomando como referencia la línea
 * marcada entre `p1` y `p2` hacia el eje ortogonal (horizontal o vertical) más cercano.
 * Retorna 0 si el desvío es despreciable (< 0.15°) o supera el rango razonable (> 25°).
 */
export function calculateDeskewAngleDeg(
  p1: { x: number; y: number },
  p2: { x: number; y: number }
): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (Math.hypot(dx, dy) < 1e-4) return 0;

  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const nearestOrtho = Math.round(angleDeg / 90) * 90;
  let correction = nearestOrtho - angleDeg;

  while (correction > 180) correction -= 360;
  while (correction < -180) correction += 360;

  if (
    Math.abs(correction) < UNDERLAY_CONSTANTS.MIN_DESKEW_ANGLE_DEG ||
    Math.abs(correction) > UNDERLAY_CONSTANTS.MAX_DESKEW_ANGLE_DEG
  ) {
    return 0;
  }

  return Number(correction.toFixed(2));
}

/**
 * Calcula la escala en metros por píxel basándose en dos puntos medidos
 * sobre la lámina y la distancia real métrica informada por el usuario.
 *
 * @param p1 Primer punto de referencia { x, y } (en coordenadas métricas o de pantalla del lienzo)
 * @param p2 Segundo punto de referencia { x, y }
 * @param realDistanceM Distancia real conocida en metros (ej. 4.20)
 * @param currentScaleMetersPerPx Escala actual utilizada durante la medición
 * @returns Nueva escala calibrada (metros por píxel)
 */
export function calculateUnderlayScale(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  realDistanceM: number,
  currentScaleMetersPerPx: number = UNDERLAY_CONSTANTS.DEFAULT_SCALE_METERS_PER_PX
): number {
  if (realDistanceM <= 0 || !isFinite(realDistanceM)) {
    throw new Error('La distancia real debe ser un número positivo mayor a cero.');
  }

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const measuredDistanceWorld = Math.hypot(dx, dy);

  if (measuredDistanceWorld < 0.05) {
    throw new Error('Los dos puntos marcados están demasiado próximos entre sí para calibrar con precisión.');
  }

  // Si los puntos se tomaron en coordenadas de mundo métricas con la escala actual:
  // distPixels = measuredDistanceWorld / currentScaleMetersPerPx
  // newScale = realDistanceM / distPixels
  const distPixels = measuredDistanceWorld / currentScaleMetersPerPx;
  return Number((realDistanceM / distPixels).toFixed(6));
}

/**
 * Calcula el nuevo origen en coordenadas métricas del mundo tras recortar la lámina.
 * Garantiza que los elementos ya dibujados mantengan su alineación perfecta con el plano.
 */
export function calculateCroppedOrigin(
  currentOrigin: { x: number; y: number },
  cropBox: CropBoxPx,
  scaleMetersPerPx: number
): { x: number; y: number } {
  return {
    x: Number((currentOrigin.x + cropBox.x * scaleMetersPerPx).toFixed(4)),
    y: Number((currentOrigin.y + cropBox.y * scaleMetersPerPx).toFixed(4))
  };
}

/**
 * Calcula el nuevo origen métrico de anclaje tras rotar la lámina (90°, 180°, 270°),
 * preservando el centro geométrico del plano en el espacio de trabajo del usuario.
 */
export function calculateRotatedOrigin(
  currentOrigin: { x: number; y: number },
  currentWidthPx: number,
  currentHeightPx: number,
  rotationDeg: 90 | 180 | 270,
  scaleMetersPerPx: number
): { x: number; y: number } {
  const curW = currentWidthPx * scaleMetersPerPx;
  const curH = currentHeightPx * scaleMetersPerPx;
  const centerX = currentOrigin.x + curW / 2;
  const centerY = currentOrigin.y + curH / 2;

  if (rotationDeg === 180) {
    return currentOrigin;
  }

  // 90° horario o 270° antihorario intercambian los ejes métricos
  const newW = curH;
  const newH = curW;

  return {
    x: Number((centerX - newW / 2).toFixed(4)),
    y: Number((centerY - newH / 2).toFixed(4))
  };
}

