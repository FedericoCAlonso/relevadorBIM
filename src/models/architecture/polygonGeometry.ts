/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: polygonGeometry.ts
 * Responsabilidad Única (SRP):
 * Operaciones geométricas puras sobre polígonos 2D (área por Shoelace,
 * perímetro, centroide, pertenencia Ray Casting, recorte Sutherland-Hodgman
 * e intersección recta-polígono).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Vector2D } from './Wall';

/**
 * Calcula la superficie de un polígono cerrado 2D mediante la fórmula de Gauss (Shoelace).
 */
export function calculatePolygonArea(polygon: Vector2D[]): number {
  const n = polygon.length;
  if (n < 3) return 0;

  let sum = 0;
  for (let i = 0; i < n; i++) {
    const current = polygon[i];
    const next = polygon[(i + 1) % n];
    sum += current.x * next.y - next.x * current.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Calcula el perímetro de un polígono 2D cerrado en metros.
 */
export function calculatePolygonPerimeter(polygon: Vector2D[]): number {
  const n = polygon.length;
  if (n < 2) return 0;

  let perimeter = 0;
  for (let i = 0; i < n; i++) {
    const current = polygon[i];
    const next = polygon[(i + 1) % n];
    perimeter += Math.hypot(next.x - current.x, next.y - current.y);
  }
  return perimeter;
}

/**
 * Calcula el centroide (centro de masa) geométrico de un polígono 2D.
 * Ideal para posicionar la etiqueta de nombre de ambiente o el centro de iluminación.
 */
export function calculatePolygonCentroid(polygon: Vector2D[]): Vector2D {
  const n = polygon.length;
  if (n === 0) return { x: 0, y: 0 };
  if (n < 3) {
    const sumX = polygon.reduce((acc, p) => acc + p.x, 0);
    const sumY = polygon.reduce((acc, p) => acc + p.y, 0);
    return { x: sumX / n, y: sumY / n };
  }

  let signedArea = 0;
  let cx = 0;
  let cy = 0;

  for (let i = 0; i < n; i++) {
    const p0 = polygon[i];
    const p1 = polygon[(i + 1) % n];
    const a = p0.x * p1.y - p1.x * p0.y;
    signedArea += a;
    cx += (p0.x + p1.x) * a;
    cy += (p0.y + p1.y) * a;
  }

  signedArea *= 0.5;
  if (Math.abs(signedArea) < 1e-6) {
    const sumX = polygon.reduce((acc, p) => acc + p.x, 0);
    const sumY = polygon.reduce((acc, p) => acc + p.y, 0);
    return { x: sumX / n, y: sumY / n };
  }

  cx /= 6 * signedArea;
  cy /= 6 * signedArea;

  return { x: cx, y: cy };
}

/**
 * Determina si un punto 2D se encuentra contenido dentro de un polígono cerrado (Ray Casting).
 */
export function isPointInPolygon(point: Vector2D, polygon: Vector2D[]): boolean {
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y;
    const xj = polygon[j].x, yj = polygon[j].y;
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Recorta un polígono 2D simple contra un semiplano delimitado por una recta dirigida (P1 -> P2).
 * Retorna las coordenadas de los vértices del subpolígono resultante (Sutherland-Hodgman).
 */
export function clipPolygonHalfPlane(
  polygon: Vector2D[],
  lineP1: Vector2D,
  lineP2: Vector2D,
  keepSide: 'positive' | 'negative'
): Vector2D[] {
  const n = polygon.length;
  if (n < 3) return [];

  const dx = lineP2.x - lineP1.x;
  const dy = lineP2.y - lineP1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-5) return polygon;

  const nx = -dy / len;
  const ny = dx / len;

  const dist = (p: Vector2D) => (p.x - lineP1.x) * nx + (p.y - lineP1.y) * ny;
  const isInside = (d: number) => (keepSide === 'positive' ? d >= -1e-5 : d <= 1e-5);

  const output: Vector2D[] = [];

  for (let i = 0; i < n; i++) {
    const cur = polygon[i];
    const next = polygon[(i + 1) % n];

    const dCur = dist(cur);
    const dNext = dist(next);

    const curInside = isInside(dCur);
    const nextInside = isInside(dNext);

    if (curInside) {
      output.push({ x: Number(cur.x.toFixed(3)), y: Number(cur.y.toFixed(3)) });
      if (!nextInside) {
        const t = dCur / (dCur - dNext);
        output.push({
          x: Number((cur.x + t * (next.x - cur.x)).toFixed(3)),
          y: Number((cur.y + t * (next.y - cur.y)).toFixed(3))
        });
      }
    } else if (nextInside) {
      const t = dCur / (dCur - dNext);
      output.push({
        x: Number((cur.x + t * (next.x - cur.x)).toFixed(3)),
        y: Number((cur.y + t * (next.y - cur.y)).toFixed(3))
      });
    }
  }

  return output;
}

/**
 * Encuentra el segmento de intersección entre una recta infinita (P1, P2) y el perímetro de un polígono.
 */
export function getLineIntersectionWithPolygon(
  polygon: Vector2D[],
  lineP1: Vector2D,
  lineP2: Vector2D
): [Vector2D, Vector2D] | null {
  const n = polygon.length;
  if (n < 3) return null;

  const dx = lineP2.x - lineP1.x;
  const dy = lineP2.y - lineP1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-5) return null;

  const nx = -dy / len;
  const ny = dx / len;

  const dist = (p: Vector2D) => (p.x - lineP1.x) * nx + (p.y - lineP1.y) * ny;
  const intersections: Vector2D[] = [];

  for (let i = 0; i < n; i++) {
    const cur = polygon[i];
    const next = polygon[(i + 1) % n];
    const dCur = dist(cur);
    const dNext = dist(next);

    if (Math.abs(dCur) < 1e-5) {
      intersections.push({ x: Number(cur.x.toFixed(3)), y: Number(cur.y.toFixed(3)) });
    } else if (dCur * dNext < 0) {
      const t = dCur / (dCur - dNext);
      intersections.push({
        x: Number((cur.x + t * (next.x - cur.x)).toFixed(3)),
        y: Number((cur.y + t * (next.y - cur.y)).toFixed(3))
      });
    }
  }

  const unique: Vector2D[] = [];
  for (const pt of intersections) {
    if (!unique.some((u) => Math.hypot(u.x - pt.x, u.y - pt.y) < 1e-3)) {
      unique.push(pt);
    }
  }

  if (unique.length >= 2) {
    unique.sort((a, b) => {
      const projA = (a.x - lineP1.x) * dx + (a.y - lineP1.y) * dy;
      const projB = (b.x - lineP1.x) * dx + (b.y - lineP1.y) * dy;
      return projA - projB;
    });
    return [unique[0], unique[unique.length - 1]];
  }

  return null;
}
