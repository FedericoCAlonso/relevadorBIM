/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRUEBAS UNITARIAS: PerspectiveRectifier.test.ts
 * Cobertura matemática de la homografía proyectiva 2D (4 esquinas / DLT),
 * validación de convexidad, estimación de dimensiones, warp bilineal RGBA
 * y filtros de mejora tonal para planos fotografiados en papel.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect } from 'vitest';
import {
  createDefaultNormalizedQuad,
  createFullFrameNormalizedQuad,
  denormalizeQuad,
  isConvexQuad,
  computeQuadArea,
  computeRectifiedOutputDimensions,
  solveHomography,
  applyHomographyPoint,
  warpRgbaImageDataBilinear,
  type QuadCorners
} from '../PerspectiveRectifier';

describe('Rectificación Proyectiva de Planos por Cámara (PerspectiveRectifier)', () => {
  it('genera cuadriláteros normalizados válidos y los desnormaliza a píxeles', () => {
    const def = createDefaultNormalizedQuad(0.1);
    expect(isConvexQuad(def)).toBe(true);
    const px = denormalizeQuad(def, 1001, 501);
    expect(px[0]).toEqual({ x: 100, y: 50 });
    expect(px[2]).toEqual({ x: 900, y: 450 });
    expect(computeQuadArea(px)).toBeCloseTo(800 * 400, 4);

    const full = createFullFrameNormalizedQuad();
    expect(isConvexQuad(full)).toBe(true);
  });

  it('detecta cuadriláteros cruzados (no convexos) o colineales degenerados', () => {
    // Moño auto-intersectado (intercambia BR y BL)
    const bowtie: QuadCorners = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
      { x: 100, y: 100 }
    ];
    expect(isConvexQuad(bowtie)).toBe(false);

    // Puntos colineales
    const collinear: QuadCorners = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 50 }
    ];
    expect(isConvexQuad(collinear)).toBe(false);
  });

  it('estima dimensiones de salida respetando proporción y tope máximo', () => {
    const trap: QuadCorners = [
      { x: 100, y: 50 },
      { x: 900, y: 50 },
      { x: 1100, y: 650 },
      { x: 0, y: 650 }
    ];
    const dims = computeRectifiedOutputDimensions(trap, 2000);
    expect(dims.widthPx).toBe(1100);
    expect(dims.heightPx).toBeGreaterThanOrEqual(600);

    const capped = computeRectifiedOutputDimensions(trap, 550);
    expect(Math.max(capped.widthPx, capped.heightPx)).toBe(550);
  });

  it('resuelve la matriz de homografía exacta mapeando las 4 esquinas de un trapecio en perspectiva', () => {
    const dstRect: QuadCorners = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: 100 }
    ];
    const perspectiveQuad: QuadCorners = [
      { x: 45, y: 20 },
      { x: 175, y: 32 },
      { x: 210, y: 140 },
      { x: 15, y: 130 }
    ];

    const H = solveHomography(dstRect, perspectiveQuad);
    expect(H).not.toBeNull();

    for (let i = 0; i < 4; i++) {
      const mapped = applyHomographyPoint(H!, dstRect[i]);
      expect(mapped).not.toBeNull();
      expect(mapped!.x).toBeCloseTo(perspectiveQuad[i].x, 5);
      expect(mapped!.y).toBeCloseTo(perspectiveQuad[i].y, 5);
    }
  });

  it('rectifica correctamente una región interior mediante interpolación bilineal', () => {
    const srcW = 40;
    const srcH = 40;
    const src = new Uint8ClampedArray(srcW * srcH * 4);

    // Fondo negro afuera, rectángulo azul puro dentro de [10..30, 10..30]
    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const idx = (y * srcW + x) * 4;
        const inside = x >= 10 && x <= 30 && y >= 10 && y <= 30;
        src[idx] = inside ? 20 : 0;
        src[idx + 1] = inside ? 90 : 0;
        src[idx + 2] = inside ? 220 : 0;
        src[idx + 3] = 255;
      }
    }

    const quad: QuadCorners = [
      { x: 11, y: 11 },
      { x: 29, y: 11 },
      { x: 29, y: 29 },
      { x: 11, y: 29 }
    ];

    const warped = warpRgbaImageDataBilinear(src, srcW, srcH, quad, 20, 20, 'original');
    expect(warped).not.toBeNull();

    // El centro del plano rectificado debe conservar el color azul exacto de la región
    const centerIdx = (10 * 20 + 10) * 4;
    expect(warped![centerIdx]).toBe(20);
    expect(warped![centerIdx + 1]).toBe(90);
    expect(warped![centerIdx + 2]).toBe(220);
    expect(warped![centerIdx + 3]).toBe(255);
  });

  it('aplica mejora Papel Limpio (aclara fondo grisáceo y preserva tinta) y B&N Técnico', () => {
    const w = 20;
    const h = 20;
    const src = new Uint8ClampedArray(w * h * 4);

    // Mitad izquierda: papel gris sombra (200, 200, 198). Mitad derecha: trazo rojo (210, 30, 30)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (x < 10) {
          src[idx] = 200;
          src[idx + 1] = 200;
          src[idx + 2] = 198;
        } else {
          src[idx] = 210;
          src[idx + 1] = 30;
          src[idx + 2] = 30;
        }
        src[idx + 3] = 255;
      }
    }

    const fullQuad: QuadCorners = [
      { x: 0, y: 0 },
      { x: w - 1, y: 0 },
      { x: w - 1, y: h - 1 },
      { x: 0, y: h - 1 }
    ];

    const clean = warpRgbaImageDataBilinear(src, w, h, fullQuad, w, h, 'clean_document');
    expect(clean).not.toBeNull();
    const paperIdx = (10 * w + 3) * 4;
    const inkIdx = (10 * w + 15) * 4;
    // El papel sombreado se aclara hacia blanco
    expect(clean![paperIdx]).toBeGreaterThan(235);
    // La tinta roja sigue siendo predominantemente roja
    expect(clean![inkIdx]).toBeGreaterThan(200);
    expect(clean![inkIdx + 1]).toBeLessThan(50);

    const bw = warpRgbaImageDataBilinear(src, w, h, fullQuad, w, h, 'high_contrast_bw');
    expect(bw).not.toBeNull();
    // Papel blanco, trazo oscuro y en escala de grises (R === G === B)
    expect(bw![paperIdx]).toBe(255);
    expect(bw![inkIdx]).toBe(bw![inkIdx + 1]);
    expect(bw![inkIdx + 1]).toBe(bw![inkIdx + 2]);
    expect(bw![inkIdx]).toBeLessThan(80);
  });

  it('retorna null al intentar rectificar un cuadrilátero cruzado', () => {
    const src = new Uint8ClampedArray(20 * 20 * 4);
    const badQuad: QuadCorners = [
      { x: 0, y: 0 },
      { x: 19, y: 0 },
      { x: 0, y: 19 },
      { x: 19, y: 19 }
    ];
    expect(warpRgbaImageDataBilinear(src, 20, 20, badQuad, 20, 20)).toBeNull();
  });
});
