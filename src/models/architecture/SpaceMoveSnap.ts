/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: SpaceMoveSnap.ts
 * Responsabilidad Única (SRP):
 * Motor geométrico puro de imantación rígida (borde-a-borde y esquina-a-esquina)
 * al trasladar un ambiente completo respecto a los muros estáticos del nivel.
 *
 * Garantiza que:
 * 1. Al acercar cualquier pared del ambiente en movimiento a una pared estática
 *    paralela (independientemente de qué punto base se haya elegido: centro,
 *    esquina o clic libre), el ambiente entero se imante rígidamente eje-con-eje
 *    sin deformar sus dimensiones interiores.
 * 2. Al aterrizar con paredes tocándose cara-con-cara (distancia <= suma de
 *    semiespesores + margen), se corrija rígidamente al eje compartido para que
 *    WallMergeEngine las fusione en una única medianera sin paredes paralelas.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Vector2D, Wall, WallVertex } from './Wall';
import type { Space } from './Space';
import { resolveSpacePolygon } from './Space';

export interface SpaceMoveSnapGuide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SpaceMoveSnapResult {
  snappedDelta: Vector2D;
  isSnapped: boolean;
  snapGuides: SpaceMoveSnapGuide[];
}

const PARALLEL_CROSS_SIN_TOLERANCE = 0.035; // ~2°
const MIN_FACING_OVERLAP_M = 0.15;
const WALL_CONTACT_EXTRA_MARGIN_M = 0.03;
const ALIGNED_AXIS_PERP_TOLERANCE_M = 0.08;
const DEFAULT_WALL_THICKNESS_M = 0.15;

function roundM(val: number): number {
  return Number(val.toFixed(3));
}

/**
 * Determina el subconjunto de muros estáticos del mismo nivel contra los cuales
 * puede imantarse un ambiente en movimiento (excluye únicamente los muros
 * exclusivos del propio ambiente; conserva medianeras compartidas con vecinos).
 */
export function collectStaticWallsForSpaceMove(params: {
  movingSpace: Space;
  levelWalls: ReadonlyArray<Wall>;
  levelSpaces: ReadonlyArray<Space>;
}): Wall[] {
  const { movingSpace, levelWalls, levelSpaces } = params;
  const movingWallIds = new Set(movingSpace.wallIds);
  const otherSpaces = levelSpaces.filter(
    (s) => s.id !== movingSpace.id && s.levelId === movingSpace.levelId
  );

  const isOwnedByOtherSpace = (w: Wall): boolean => {
    for (const s of otherSpaces) {
      if (s.wallIds.includes(w.id)) return true;
      const bv = s.boundaryVertexIds;
      for (let i = 0; i < bv.length; i++) {
        const a = bv[i];
        const b = bv[(i + 1) % bv.length];
        if (
          (w.startVertexId === a && w.endVertexId === b) ||
          (w.startVertexId === b && w.endVertexId === a)
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const isBoundaryEdgeOfMoving = (w: Wall): boolean => {
    if (movingWallIds.has(w.id)) return true;
    const bv = movingSpace.boundaryVertexIds;
    for (let i = 0; i < bv.length; i++) {
      const a = bv[i];
      const b = bv[(i + 1) % bv.length];
      if (
        (w.startVertexId === a && w.endVertexId === b) ||
        (w.startVertexId === b && w.endVertexId === a)
      ) {
        return true;
      }
    }
    return false;
  };

  return levelWalls.filter((w) => {
    if (w.levelId !== movingSpace.levelId) return false;
    if (isOwnedByOtherSpace(w)) return true;
    return !isBoundaryEdgeOfMoving(w);
  });
}

/**
 * Calcula el espesor característico de los muros de un ambiente.
 */
export function resolveSpaceWallThicknessM(
  space: Space,
  levelWalls: ReadonlyArray<Wall>
): number {
  const idSet = new Set(space.wallIds);
  let maxT = 0;
  for (const w of levelWalls) {
    if (idSet.has(w.id) && w.thickness > maxT) {
      maxT = w.thickness;
    }
  }
  return maxT > 0 ? maxT : DEFAULT_WALL_THICKNESS_M;
}

/**
 * Resuelve la imantación rígida de un polígono de ambiente al trasladarse por `rawDelta`
 * contra los muros estáticos del nivel.
 *
 * Fase 1: Alineación eje-con-eje de la arista paralela más cercana con solapamiento real.
 * Fase 2: Alineación longitudinal secundaria de esquinas o muros perpendiculares sin romper Fase 1.
 * Fase 3 (opcional si no hubo Fase 1): Imantación 2D esquina-a-esquina.
 */
export function computeSpaceMoveRigidSnap(params: {
  movingPoly: ReadonlyArray<Vector2D>;
  movingWallThicknessM?: number;
  rawDelta: Vector2D;
  staticWalls: ReadonlyArray<Wall>;
  verticesMap: Map<string, WallVertex>;
  edgeSnapToleranceM: number;
  cornerSnapToleranceM: number;
  useWallContactTolerance?: boolean;
  allowFreeCornerSnap?: boolean;
}): SpaceMoveSnapResult {
  const {
    movingPoly,
    movingWallThicknessM = DEFAULT_WALL_THICKNESS_M,
    rawDelta,
    staticWalls,
    verticesMap,
    edgeSnapToleranceM,
    cornerSnapToleranceM,
    useWallContactTolerance = true,
    allowFreeCornerSnap = true
  } = params;

  if (movingPoly.length < 3 || staticWalls.length === 0) {
    return {
      snappedDelta: { x: roundM(rawDelta.x), y: roundM(rawDelta.y) },
      isSnapped: false,
      snapGuides: []
    };
  }

  interface StaticSeg {
    wall: Wall;
    a: Vector2D;
    b: Vector2D;
    len: number;
    ux: number;
    uy: number;
    nx: number;
    ny: number;
  }

  const staticSegs: StaticSeg[] = [];
  const staticVertById = new Map<string, Vector2D>();

  for (const sw of staticWalls) {
    const a = verticesMap.get(sw.startVertexId);
    const b = verticesMap.get(sw.endVertexId);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) continue;
    const ux = dx / len;
    const uy = dy / len;
    staticSegs.push({
      wall: sw,
      a,
      b,
      len,
      ux,
      uy,
      nx: -uy,
      ny: ux
    });
    staticVertById.set(sw.startVertexId, a);
    staticVertById.set(sw.endVertexId, b);
  }

  if (staticSegs.length === 0) {
    return {
      snappedDelta: { x: roundM(rawDelta.x), y: roundM(rawDelta.y) },
      isSnapped: false,
      snapGuides: []
    };
  }

  const staticVerts = Array.from(staticVertById.values());
  const poly0 = movingPoly.map((p) => ({
    x: p.x + rawDelta.x,
    y: p.y + rawDelta.y
  }));

  // ── FASE 1: Mejor imantación paralela pared-a-pared ──
  interface EdgeSnapCandidate {
    seg: StaticSeg;
    perpDist: number;
    signedPerp: number;
    overlap: number;
  }

  let bestEdgeSnap: EdgeSnapCandidate | null = null;

  for (let i = 0; i < poly0.length; i++) {
    const mA = poly0[i];
    const mB = poly0[(i + 1) % poly0.length];
    const mdx = mB.x - mA.x;
    const mdy = mB.y - mA.y;
    const mLen = Math.hypot(mdx, mdy);
    if (mLen < 0.05) continue;
    const mux = mdx / mLen;
    const muy = mdy / mLen;
    const midX = (mA.x + mB.x) / 2;
    const midY = (mA.y + mB.y) / 2;

    for (const seg of staticSegs) {
      const crossSin = Math.abs(mux * seg.uy - muy * seg.ux);
      if (crossSin > PARALLEL_CROSS_SIN_TOLERANCE) continue;

      const tA = (mA.x - seg.a.x) * seg.ux + (mA.y - seg.a.y) * seg.uy;
      const tB = (mB.x - seg.a.x) * seg.ux + (mB.y - seg.a.y) * seg.uy;
      const overlap = Math.min(Math.max(tA, tB), seg.len) - Math.max(Math.min(tA, tB), 0);
      if (overlap < MIN_FACING_OVERLAP_M) continue;

      const signedPerp = (midX - seg.a.x) * seg.nx + (midY - seg.a.y) * seg.ny;
      const perpDist = Math.abs(signedPerp);

      const contactTol = useWallContactTolerance
        ? (movingWallThicknessM + seg.wall.thickness) / 2 + WALL_CONTACT_EXTRA_MARGIN_M
        : 0;
      const pairTol = Math.max(edgeSnapToleranceM, contactTol);
      if (perpDist > pairTol) continue;

      if (
        !bestEdgeSnap ||
        perpDist < bestEdgeSnap.perpDist - 0.005 ||
        (Math.abs(perpDist - bestEdgeSnap.perpDist) <= 0.005 && overlap > bestEdgeSnap.overlap)
      ) {
        bestEdgeSnap = { seg, perpDist, signedPerp, overlap };
      }
    }
  }

  let corrX = 0;
  let corrY = 0;
  let isSnapped = false;
  const snapGuides: SpaceMoveSnapGuide[] = [];

  if (bestEdgeSnap) {
    corrX = -bestEdgeSnap.signedPerp * bestEdgeSnap.seg.nx;
    corrY = -bestEdgeSnap.signedPerp * bestEdgeSnap.seg.ny;
    isSnapped = true;
    snapGuides.push({
      x1: bestEdgeSnap.seg.a.x,
      y1: bestEdgeSnap.seg.a.y,
      x2: bestEdgeSnap.seg.b.x,
      y2: bestEdgeSnap.seg.b.y
    });

    // ── FASE 2: Alineación longitudinal a lo largo del eje imantado (esquinas y muros perpendiculares) ──
    const poly1 = poly0.map((p) => ({ x: p.x + corrX, y: p.y + corrY }));
    const { ux, uy, nx, ny } = bestEdgeSnap.seg;

    let bestLongShift: number | null = null;
    let bestLongAbs = cornerSnapToleranceM + 1e-6;
    let secondGuide: SpaceMoveSnapGuide | null = null;

    // 2a. Alinear esquinas del ambiente que ya quedaron sobre el eje del muro estático con vértices estáticos
    for (const p of poly1) {
      for (const sv of staticVerts) {
        const perpDiff = Math.abs((sv.x - p.x) * nx + (sv.y - p.y) * ny);
        if (perpDiff > ALIGNED_AXIS_PERP_TOLERANCE_M) continue;
        const alongDiff = (sv.x - p.x) * ux + (sv.y - p.y) * uy;
        const absAlong = Math.abs(alongDiff);
        if (absAlong < bestLongAbs) {
          bestLongAbs = absAlong;
          bestLongShift = alongDiff;
          secondGuide = null;
        }
      }
    }

    // 2b. Alinear aristas perpendiculares del ambiente con muros estáticos perpendiculares cercanos
    for (let i = 0; i < poly1.length; i++) {
      const mA = poly1[i];
      const mB = poly1[(i + 1) % poly1.length];
      const mdx = mB.x - mA.x;
      const mdy = mB.y - mA.y;
      const mLen = Math.hypot(mdx, mdy);
      if (mLen < 0.05) continue;
      const mux = mdx / mLen;
      const muy = mdy / mLen;

      // Solo aristas aproximadamente perpendiculares al muro de Fase 1
      if (Math.abs(mux * ux + muy * uy) > PARALLEL_CROSS_SIN_TOLERANCE) continue;

      const midX = (mA.x + mB.x) / 2;
      const midY = (mA.y + mB.y) / 2;

      for (const seg of staticSegs) {
        if (Math.abs(mux * seg.uy - muy * seg.ux) > PARALLEL_CROSS_SIN_TOLERANCE) continue;

        // Verificar que la arista y el muro estático estén adyacentes o solapados a lo largo de su dirección común
        const tA = (mA.x - seg.a.x) * seg.ux + (mA.y - seg.a.y) * seg.uy;
        const tB = (mB.x - seg.a.x) * seg.ux + (mB.y - seg.a.y) * seg.uy;
        const gap = Math.max(0, Math.min(tA, tB) - seg.len, -Math.max(tA, tB));
        if (gap > cornerSnapToleranceM) continue;

        // Desplazamiento requerido a lo largo de (ux, uy) para quedar colineal con `seg`
        const alongDiff = (seg.a.x - midX) * ux + (seg.a.y - midY) * uy;
        const absAlong = Math.abs(alongDiff);
        if (absAlong < bestLongAbs) {
          bestLongAbs = absAlong;
          bestLongShift = alongDiff;
          secondGuide = { x1: seg.a.x, y1: seg.a.y, x2: seg.b.x, y2: seg.b.y };
        }
      }
    }

    if (bestLongShift !== null) {
      corrX += bestLongShift * ux;
      corrY += bestLongShift * uy;
      if (secondGuide) {
        snapGuides.push(secondGuide);
      }
    }
  } else if (allowFreeCornerSnap) {
    // ── FASE 3: Imantación libre 2D esquina-a-esquina si no hubo contacto pared-a-pared ──
    let bestCornerDist = cornerSnapToleranceM + 1e-6;
    let bestDx = 0;
    let bestDy = 0;
    let snappedCorner = false;

    for (const p of poly0) {
      for (const sv of staticVerts) {
        const d = Math.hypot(sv.x - p.x, sv.y - p.y);
        if (d < bestCornerDist) {
          bestCornerDist = d;
          bestDx = sv.x - p.x;
          bestDy = sv.y - p.y;
          snappedCorner = true;
        }
      }
    }

    if (snappedCorner) {
      corrX = bestDx;
      corrY = bestDy;
      isSnapped = true;
    }
  }

  return {
    snappedDelta: {
      x: roundM(rawDelta.x + corrX),
      y: roundM(rawDelta.y + corrY)
    },
    isSnapped,
    snapGuides
  };
}

/**
 * Helper de alto nivel para `cadViewportModel.ts`: dado el cursor en coordenadas
 * de mundo y el punto base del ambiente que se está moviendo, devuelve la posición
 * imantada del cursor y las guías visuales de pared compartida.
 */
export function resolveInteractiveSpaceMoveSnap(params: {
  movingSpace: Space;
  movingBasePoint: Vector2D;
  rawCursorPos: Vector2D;
  activeLevelWalls: ReadonlyArray<Wall>;
  activeLevelSpaces: ReadonlyArray<Space>;
  verticesMap: Map<string, WallVertex>;
  snapToleranceM: number;
}): {
  snappedCursorPos: Vector2D;
  isSnapped: boolean;
  snapGuides: SpaceMoveSnapGuide[];
} {
  const {
    movingSpace,
    movingBasePoint,
    rawCursorPos,
    activeLevelWalls,
    activeLevelSpaces,
    verticesMap,
    snapToleranceM
  } = params;

  const movingPoly = resolveSpacePolygon(movingSpace, verticesMap);
  const staticWalls = collectStaticWallsForSpaceMove({
    movingSpace,
    levelWalls: activeLevelWalls,
    levelSpaces: activeLevelSpaces
  });

  if (movingPoly.length < 3 || staticWalls.length === 0) {
    return {
      snappedCursorPos: rawCursorPos,
      isSnapped: false,
      snapGuides: []
    };
  }

  const movingWallThicknessM = resolveSpaceWallThicknessM(movingSpace, activeLevelWalls);
  const rawDelta = {
    x: rawCursorPos.x - movingBasePoint.x,
    y: rawCursorPos.y - movingBasePoint.y
  };

  const snap = computeSpaceMoveRigidSnap({
    movingPoly,
    movingWallThicknessM,
    rawDelta,
    staticWalls,
    verticesMap,
    edgeSnapToleranceM: snapToleranceM,
    cornerSnapToleranceM: snapToleranceM,
    useWallContactTolerance: true,
    allowFreeCornerSnap: true
  });

  return {
    snappedCursorPos: {
      x: roundM(movingBasePoint.x + snap.snappedDelta.x),
      y: roundM(movingBasePoint.y + snap.snappedDelta.y)
    },
    isSnapped: snap.isSnapped,
    snapGuides: snap.snapGuides
  };
}
