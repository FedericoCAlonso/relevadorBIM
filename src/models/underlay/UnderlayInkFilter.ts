/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: UnderlayInkFilter.ts
 * Responsabilidad Única (SRP):
 * Filtrado cromático y de contraste sobre láminas de fondo (planos PDF/imagen)
 * para atenuar líneas negras/grises de arquitectura y resaltar trazos
 * eléctricos en color (rojo, azul, verde, magenta, cian).
 * Funciones puras sin dependencias de React ni del DOM.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { UnderlayInkFilterMode } from './UnderlaySheet';

export const UNDERLAY_INK_FILTER_CONSTANTS = {
  /** Diferencia mínima (max(R,G,B) - min(R,G,B)) para considerar un píxel como tinta cromática */
  CHROMA_THRESHOLD: 26,
  /** Mezcla hacia blanco de píxeles acromáticos (negro/gris) en modo highlight_color */
  NEUTRAL_ATTENUATION_BLEND: 0.78,
  /** Mezcla hacia blanco global en modo dim_architecture */
  DIM_BACKGROUND_BLEND: 0.52,
  /** Factor de refuerzo de saturación sobre tintas cromáticas */
  CHROMA_BOOST_FACTOR: 1.25
} as const;

/**
 * Aplica el modo de filtro de tinta sobre un búfer RGBA en memoria (para procesamiento
 * de píxeles, detección de patrones sobre capas coloreadas y pruebas unitarias).
 */
export function applyInkFilterToRgba(
  rgbaData: Uint8ClampedArray | Uint8Array,
  mode: UnderlayInkFilterMode
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgbaData.length);
  if (mode === 'original') {
    out.set(rgbaData);
    return out;
  }

  const {
    CHROMA_THRESHOLD,
    NEUTRAL_ATTENUATION_BLEND,
    DIM_BACKGROUND_BLEND,
    CHROMA_BOOST_FACTOR
  } = UNDERLAY_INK_FILTER_CONSTANTS;

  for (let i = 0; i < rgbaData.length; i += 4) {
    const r = rgbaData[i];
    const g = rgbaData[i + 1];
    const b = rgbaData[i + 2];
    const a = rgbaData[i + 3];

    if (mode === 'dim_architecture') {
      out[i] = Math.round(r + (255 - r) * DIM_BACKGROUND_BLEND);
      out[i + 1] = Math.round(g + (255 - g) * DIM_BACKGROUND_BLEND);
      out[i + 2] = Math.round(b + (255 - b) * DIM_BACKGROUND_BLEND);
      out[i + 3] = a;
      continue;
    }

    // highlight_color: distingue trazos cromáticos de líneas grises/negras de arquitectura
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;

    if (chroma >= CHROMA_THRESHOLD) {
      const lum = (r + g + b) / 3;
      out[i] = Math.max(0, Math.min(255, Math.round(lum + (r - lum) * CHROMA_BOOST_FACTOR)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(lum + (g - lum) * CHROMA_BOOST_FACTOR)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(lum + (b - lum) * CHROMA_BOOST_FACTOR)));
      out[i + 3] = a;
    } else {
      // Atenúa tinta neutra (muros, cotas negras, rayados grises) hacia el blanco
      out[i] = Math.round(r + (255 - r) * NEUTRAL_ATTENUATION_BLEND);
      out[i + 1] = Math.round(g + (255 - g) * NEUTRAL_ATTENUATION_BLEND);
      out[i + 2] = Math.round(b + (255 - b) * NEUTRAL_ATTENUATION_BLEND);
      out[i + 3] = a;
    }
  }

  return out;
}

/**
 * Devuelve el filtro CSS ligero para previsualización en tiempo real en el lienzo SVG.
 */
export function resolveUnderlayVisualFilterStyle(mode?: UnderlayInkFilterMode): string | undefined {
  if (mode === 'highlight_color') {
    return 'saturate(2.2) contrast(1.12) brightness(1.06)';
  }
  if (mode === 'dim_architecture') {
    return 'grayscale(0.75) brightness(1.18) contrast(0.82)';
  }
  return undefined;
}
