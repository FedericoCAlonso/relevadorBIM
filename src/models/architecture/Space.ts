/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: Space.ts
 * Ambientes y Espacios Funcionales (BIM IfcSpace).
 * Los ambientes son emergentes: habitan el volumen delimitado por las caras
 * de los muros del edificio.
 * Re-exporta geometría 2D (`polygonGeometry.ts`) y extracción planar
 * (`planarCycleDetection.ts`) como fachada limpia (SRP).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Vector2D, WallVertex } from './Wall';
import type { CeilingMaterialType } from './ceilingPlan';
import {
  SPACE_COVER_TYPE_OPTIONS,
  SPACE_SCOPE_OPTIONS,
  EXTERIOR_ZONE_PRESETS,
  type SpaceCoverTypeOption,
  type SpaceScopeOption,
  type ExteriorZonePreset
} from '../../config/architecturalConfig';
import {
  calculatePolygonArea,
  calculatePolygonPerimeter,
  calculatePolygonCentroid,
  isPointInPolygon,
  clipPolygonHalfPlane,
  getLineIntersectionWithPolygon
} from './polygonGeometry';
import { findEnclosedCycles } from './planarCycleDetection';

export {
  calculatePolygonArea,
  calculatePolygonPerimeter,
  calculatePolygonCentroid,
  isPointInPolygon,
  clipPolygonHalfPlane,
  getLineIntersectionWithPolygon,
  findEnclosedCycles
};

export type SpaceCategory =
  | 'living'
  | 'dormitorio'
  | 'cocina'
  | 'bano'
  | 'pasillo'
  | 'lavadero'
  | 'cochera'
  | 'escalera'
  | 'balcon'
  | 'aire_luz'
  | 'pleno'
  | 'exterior'
  | 'jardin'
  | 'patio'
  | 'terraza'
  | 'palier'
  | 'hall_comun'
  | 'sala_maquinas'
  | 'otro';

export type SpaceScope = 'privado' | 'comun';

export type SpaceCoverType = 'cubierto' | 'semicubierto' | 'descubierto' | 'vacio';

export type CeilingProjectionMode = 'total' | 'alero';

export interface CeilingProjection {
  mode: CeilingProjectionMode;
  overhangDepth?: number;   // Profundidad de alero en metros (default: 1.50)
  ceilingHeight?: number;   // Altura libre piso-techo del alero (si difiere de space.ceilingHeight)
  referenceWallId?: string; // ID del muro de fachada / apoyo desde donde proyecta el alero
  projectionLine?: [Vector2D, Vector2D]; // Línea explícita trazada por 2 clics o calculada
  invertSide?: boolean;     // Invertir cuál de los dos lados del corte es el techado vs descubierto
}

export interface Space {
  id: string;
  name: string;                // Ej: "Living Comedor", "Patio de Aire y Luz", "Pleno Técnico"
  category: SpaceCategory;
  scope?: SpaceScope;          // Ámbito de uso: 'privado' (unidad funcional) o 'comun' (consorcio / PH)
  levelId: string;             // Nivel/planta al que pertenece
  ceilingHeight: number;       // Altura libre piso-cielorraso en metros (default: 2.70)
  floorElevation: number;      // Desnivel del piso respecto al nivel de planta (default: 0.00)
  boundaryVertexIds: string[]; // Vértices ordenados que forman el perímetro interior
  wallIds: string[];           // IDs de los muros que lo rodean
  coverType?: SpaceCoverType;  // Tipo de cubierta: cubierto, semicubierto (balcón), descubierto o vacío
  ceilingProjection?: CeilingProjection; // Proyección de techo / alero para ambientes semicubiertos
  ceilingMaterial?: CeilingMaterialType; // Materialidad constructiva del cielorraso (losa, durlock, etc.)
  color?: string;              // Color tenue de relleno para identificación
}

export const ROOM_NAME_SUGGESTIONS: readonly string[] = [
  'Living Comedor',
  'Cocina',
  'Dormitorio 1',
  'Dormitorio 2',
  'Baño',
  'Lavadero',
  'Pasillo',
  'Palier',
  'Hall Común',
  'Balcón',
  'Quincho',
  'Galería',
  'Patio',
  'Patio Común',
  'Jardín',
  'Jardín Común',
  'Patio Aire y Luz',
  'Pleno Técnico',
  'Sala de Máquinas',
  'Terraza',
  'Cochera'
];

export const STANDARD_CEILING_HEIGHT_PRESETS: readonly number[] = [2.40, 2.60, 2.70, 2.80, 3.00];

export const STANDARD_FLOOR_ELEVATION_PRESETS: readonly number[] = [-0.20, -0.10, -0.05, 0.00, 0.15, 0.30];

export const STANDARD_OVERHANG_DEPTH_PRESETS: readonly number[] = [1.00, 1.50, 2.00, 2.50];

/**
 * Formatea la cota relativa de Nivel de Piso Terminado (NPT) respecto al nivel de planta.
 * Retorna null cuando el piso está al nivel nominal de la planta (±0.00 m).
 */
export function formatFloorElevationTag(floorElevation?: number): string | null {
  const val = floorElevation ?? 0;
  if (Math.abs(val) < 0.005) return null;
  const sign = val > 0 ? '+' : '';
  return `NPT ${sign}${val.toFixed(2)}m`;
}

export { SPACE_COVER_TYPE_OPTIONS, SPACE_SCOPE_OPTIONS, EXTERIOR_ZONE_PRESETS };
export type { SpaceCoverTypeOption, SpaceScopeOption, ExteriorZonePreset };

export function getSpaceCoverOption(coverType?: SpaceCoverType): SpaceCoverTypeOption {
  const match = SPACE_COVER_TYPE_OPTIONS.find((opt) => opt.id === coverType);
  return match || SPACE_COVER_TYPE_OPTIONS[0];
}

/**
 * Retorna true si el espacio representa un vacío arquitectónico (patio de aire y luz o hueco de losa).
 */
export function isSpaceVoid(space: Space): boolean {
  if (space.coverType) {
    return space.coverType === 'vacio';
  }
  return space.category === 'aire_luz';
}

/**
 * Retorna true si el espacio está a cielo abierto (patio descubierto, jardín, terraza descubierta).
 */
export function isSpaceOpenAir(space: Space): boolean {
  if (space.coverType) {
    return space.coverType === 'descubierto';
  }
  return (
    space.category === 'exterior' ||
    space.category === 'jardin' ||
    space.category === 'patio' ||
    space.category === 'terraza'
  );
}

/**
 * Retorna true si el ambiente corresponde a un espacio común (consorcio / PH / servicios generales).
 */
export function isSpaceCommon(space: Space): boolean {
  if (space.scope) {
    return space.scope === 'comun';
  }
  return space.category === 'palier' || space.category === 'hall_comun' || space.category === 'sala_maquinas';
}

/**
 * Retorna true si el espacio es semicubierto (galería, balcón con alero o porche).
 */
export function isSpaceSemiCovered(space: Space): boolean {
  if (space.coverType) {
    return space.coverType === 'semicubierto';
  }
  return space.category === 'balcon';
}

/**
 * Retorna true si el espacio es un pleno técnico o ducto de montantes verticales.
 */
export function isSpaceShaft(space: Space): boolean {
  return space.category === 'pleno';
}

export interface SpaceMetrics {
  areaM2: number;
  perimeterM: number;
  volumeM3: number;
  limitAreaM2?: number; // Superficie computable AEA 771 (m²)
  coveredAreaM2?: number; // Superficie semicubierta techada (m²)
  uncoveredAreaM2?: number; // Superficie a cielo abierto remanente (m²)
}

/**
 * Resuelve el polígono de puntos a partir de los IDs de vértices y el mapa de vértices.
 */
export function resolveSpacePolygon(
  space: Space,
  vertices: ReadonlyMap<string, Vector2D>
): Vector2D[] {
  const points: Vector2D[] = [];
  if (!space || !Array.isArray(space.boundaryVertexIds)) return points;
  for (const vId of space.boundaryVertexIds) {
    const v = vertices.get(vId);
    if (v) points.push({ x: v.x, y: v.y });
  }
  return points;
}

export interface CeilingProjectionResult {
  coveredAreaM2: number;
  uncoveredAreaM2: number;
  projectionLine?: [Vector2D, Vector2D]; // Línea del límite del alero en coordenadas métricas
  isPartial: boolean;
  coveredPolygon?: Vector2D[];
  uncoveredPolygon?: Vector2D[];
}

/**
 * Calcula la proyección geométrica del techo o alero para un recinto arquitectónico.
 * Si es semicubierto con alero paramétrico o línea de alero trazada, determina la línea de proyección normalizada (-- - --),
 * los subpolígonos cubierto y descubierto, y las superficies efectivas.
 */
export function computeCeilingProjection(
  space: Space,
  verticesMap: Map<string, { x: number; y: number }>,
  wallsMap?: Map<string, { id: string; startVertexId: string; endVertexId: string }>
): CeilingProjectionResult {
  const poly = resolveSpacePolygon(space, verticesMap);
  const totalArea = poly.length >= 3 ? calculatePolygonArea(poly) : 0;

  if (isSpaceVoid(space) || isSpaceOpenAir(space)) {
    return { coveredAreaM2: 0, uncoveredAreaM2: totalArea, isPartial: false };
  }

  if (!isSpaceSemiCovered(space)) {
    return { coveredAreaM2: totalArea, uncoveredAreaM2: 0, isPartial: false };
  }

  const proj = space.ceilingProjection;
  if (!proj || proj.mode === 'total') {
    return { coveredAreaM2: totalArea, uncoveredAreaM2: 0, isPartial: false };
  }

  // Caso A: Línea explícita trazada por 2 clics
  if (proj.projectionLine && proj.projectionLine.length === 2) {
    const [p1, p2] = proj.projectionLine;
    const cutLine = getLineIntersectionWithPolygon(poly, p1, p2) || [p1, p2];

    let coveredSide: 'positive' | 'negative' = proj.invertSide ? 'positive' : 'negative';

    if (proj.referenceWallId && wallsMap) {
      const refWall = wallsMap.get(proj.referenceWallId);
      if (refWall) {
        const v1 = verticesMap.get(refWall.startVertexId);
        const v2 = verticesMap.get(refWall.endVertexId);
        if (v1 && v2) {
          const midX = (v1.x + v2.x) / 2;
          const midY = (v1.y + v2.y) / 2;
          const dx = cutLine[1].x - cutLine[0].x;
          const dy = cutLine[1].y - cutLine[0].y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const dRef = (midX - cutLine[0].x) * nx + (midY - cutLine[0].y) * ny;
          coveredSide = dRef >= 0 ? 'positive' : 'negative';
          if (proj.invertSide) {
            coveredSide = coveredSide === 'positive' ? 'negative' : 'positive';
          }
        }
      }
    }

    const uncoveredSide = coveredSide === 'positive' ? 'negative' : 'positive';
    const coveredPoly = clipPolygonHalfPlane(poly, cutLine[0], cutLine[1], coveredSide);
    const uncoveredPoly = clipPolygonHalfPlane(poly, cutLine[0], cutLine[1], uncoveredSide);

    const covArea = coveredPoly.length >= 3 ? calculatePolygonArea(coveredPoly) : 0;
    const uncovArea = uncoveredPoly.length >= 3 ? calculatePolygonArea(uncoveredPoly) : totalArea - covArea;

    return {
      coveredAreaM2: Number(covArea.toFixed(2)),
      uncoveredAreaM2: Number(uncovArea.toFixed(2)),
      projectionLine: cutLine,
      isPartial: true,
      coveredPolygon: coveredPoly,
      uncoveredPolygon: uncoveredPoly
    };
  }

  // Caso B: proj.mode === 'alero' paramétrico por profundidad desde muro de apoyo
  const depth = Math.max(0.1, proj.overhangDepth ?? 1.50);

  let refWall: { id: string; startVertexId: string; endVertexId: string } | undefined;
  if (proj.referenceWallId && wallsMap) {
    refWall = wallsMap.get(proj.referenceWallId);
  }
  if (!refWall && wallsMap && space.wallIds && space.wallIds.length > 0) {
    let maxLen = -1;
    for (const wId of space.wallIds) {
      const w = wallsMap.get(wId);
      if (w) {
        const v1 = verticesMap.get(w.startVertexId);
        const v2 = verticesMap.get(w.endVertexId);
        if (v1 && v2) {
          const l = Math.hypot(v2.x - v1.x, v2.y - v1.y);
          if (l > maxLen) {
            maxLen = l;
            refWall = w;
          }
        }
      }
    }
  }

  if (!refWall || !verticesMap.has(refWall.startVertexId) || !verticesMap.has(refWall.endVertexId)) {
    const covered = Math.min(totalArea, totalArea * 0.5);
    return {
      coveredAreaM2: Number(covered.toFixed(2)),
      uncoveredAreaM2: Number((totalArea - covered).toFixed(2)),
      isPartial: true
    };
  }

  const v1 = verticesMap.get(refWall.startVertexId)!;
  const v2 = verticesMap.get(refWall.endVertexId)!;
  const dx = v2.x - v1.x;
  const dy = v2.y - v1.y;
  const wallLen = Math.hypot(dx, dy);
  if (wallLen < 1e-4) {
    return { coveredAreaM2: totalArea, uncoveredAreaM2: 0, isPartial: false };
  }

  const ux = dx / wallLen;
  const uy = dy / wallLen;

  let nx = -uy;
  let ny = ux;

  const centroid = calculatePolygonCentroid(poly);
  const midX = (v1.x + v2.x) / 2;
  const midY = (v1.y + v2.y) / 2;
  const toCentroidX = centroid.x - midX;
  const toCentroidY = centroid.y - midY;
  if (nx * toCentroidX + ny * toCentroidY < 0) {
    nx = -nx;
    ny = -ny;
  }

  const p1: Vector2D = {
    x: Number((v1.x + nx * depth).toFixed(3)),
    y: Number((v1.y + ny * depth).toFixed(3))
  };
  const p2: Vector2D = {
    x: Number((v2.x + nx * depth).toFixed(3)),
    y: Number((v2.y + ny * depth).toFixed(3))
  };

  const cutLine = getLineIntersectionWithPolygon(poly, p1, p2) || [p1, p2];

  const cdx = cutLine[1].x - cutLine[0].x;
  const cdy = cutLine[1].y - cutLine[0].y;
  const clen = Math.hypot(cdx, cdy) || 1;
  const cnx = -cdy / clen;
  const cny = cdx / clen;
  const dMidWall = (midX - cutLine[0].x) * cnx + (midY - cutLine[0].y) * cny;
  let coveredSide: 'positive' | 'negative' = dMidWall >= 0 ? 'positive' : 'negative';
  if (proj.invertSide) {
    coveredSide = coveredSide === 'positive' ? 'negative' : 'positive';
  }
  const uncoveredSide = coveredSide === 'positive' ? 'negative' : 'positive';

  const coveredPoly = clipPolygonHalfPlane(poly, cutLine[0], cutLine[1], coveredSide);
  const uncoveredPoly = clipPolygonHalfPlane(poly, cutLine[0], cutLine[1], uncoveredSide);

  let coveredArea = coveredPoly.length >= 3 ? calculatePolygonArea(coveredPoly) : Math.min(totalArea, wallLen * depth);
  let uncoveredArea = uncoveredPoly.length >= 3 ? calculatePolygonArea(uncoveredPoly) : Math.max(0, totalArea - coveredArea);

  coveredArea = Math.min(totalArea, Math.max(0, coveredArea));
  uncoveredArea = Math.min(totalArea, Math.max(0, uncoveredArea));

  return {
    coveredAreaM2: Number(coveredArea.toFixed(2)),
    uncoveredAreaM2: Number(uncoveredArea.toFixed(2)),
    projectionLine: cutLine,
    isPartial: true,
    coveredPolygon: coveredPoly,
    uncoveredPolygon: uncoveredPoly
  };
}

/**
 * Calcula las métricas BIM del ambiente (superficie útil, perímetro, volumen interior y superficie límite AEA).
 */
export function calculateSpaceMetrics(
  space: Space,
  verticesMap: Map<string, WallVertex>,
  wallsMap?: Map<string, { id: string; startVertexId: string; endVertexId: string }>
): SpaceMetrics {
  const poly = resolveSpacePolygon(space, verticesMap);
  const areaM2 = poly.length >= 3 ? calculatePolygonArea(poly) : 0;
  const perimeterM = poly.length >= 2 ? calculatePolygonPerimeter(poly) : 0;

  const isVoid = isSpaceVoid(space);
  const isOpenAir = isSpaceOpenAir(space);
  const volumeM3 = (isVoid || isOpenAir) ? 0 : Number((areaM2 * (space.ceilingHeight || 2.70)).toFixed(2));

  let coveredAreaM2 = isVoid || isOpenAir ? 0 : areaM2;
  let uncoveredAreaM2 = isVoid || isOpenAir ? areaM2 : 0;
  let limitAreaM2 = areaM2;

  if (isVoid || isOpenAir) {
    limitAreaM2 = 0;
  } else if (isSpaceSemiCovered(space)) {
    const proj = computeCeilingProjection(space, verticesMap, wallsMap);
    coveredAreaM2 = proj.coveredAreaM2;
    uncoveredAreaM2 = proj.uncoveredAreaM2;
    limitAreaM2 = Number((coveredAreaM2 * 0.50).toFixed(2));
  }

  return {
    areaM2,
    perimeterM,
    volumeM3,
    limitAreaM2: Number(limitAreaM2.toFixed(2)),
    coveredAreaM2: Number(coveredAreaM2.toFixed(2)),
    uncoveredAreaM2: Number(uncoveredAreaM2.toFixed(2))
  };
}
