/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: WallGeometryTransformEngine.ts
 * Responsabilidad Única (SRP):
 * Transformaciones geométricas y topológicas puras sobre el grafo de muros:
 *   1. Chaflán de esquina / ochava (`chamferWallCorner`): recorta dos muros
 *      incidentes en un vértice y crea un muro diagonal recto de enlace.
 *   2. Curvatura de muro por flecha central (`curveWallWithSagitta`): reemplaza
 *      un muro recto por una poligonal discreta muestreada sobre una curva
 *      Bézier cuadrática con flecha exacta `sagittaM` (ideal para balcones
 *      curvos y frentes redondeados sin complejizar el grafo planar).
 *
 * Funciones puras sin dependencias de React ni Zustand.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from './BuildingProject';
import type { Vector2D, Wall, WallVertex } from './Wall';
import type { Opening } from './Opening';
import type { Space } from './Space';

export const CHAMFER_SIZE_PRESETS_M: readonly number[] = [0.30, 0.50, 0.80, 1.00] as const;
export const WALL_CURVE_SAGITTA_PRESETS_M: readonly number[] = [0.25, 0.40, 0.60, 0.90] as const;
export const WALL_CURVE_SEGMENTS_OPTIONS: readonly number[] = [4, 6, 8, 12] as const;
export const DEFAULT_WALL_CURVE_SEGMENTS = 6;
export const MIN_REMAINING_WALL_LENGTH_M = 0.10;
export const MIN_CHAMFER_DISTANCE_M = 0.05;
export const MIN_WALL_CURVE_SAGITTA_M = 0.05;
export const MIN_CORNER_CROSS_SIN = 0.05;

export interface ChamferCornerResult {
  project: BuildingProject;
  chamferWallId: string;
  vertex1Id: string;
  vertex2Id: string;
  effectiveDistanceM: number;
}

export interface CurveWallResult {
  project: BuildingProject;
  createdWallIds: string[];
  createdVertexIds: string[];
  appliedSagittaM: number;
}

export interface ChamferableCornerInfo {
  vertexId: string;
  canChamfer: boolean;
  maxDistanceM: number;
}

let transformSeq = 0;
function makeTransformId(prefix: string): string {
  transformSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${transformSeq.toString(36)}-${Math.random()
    .toString(36)
    .substring(2, 5)}`;
}

/**
 * Evalúa si un vértice de un muro forma una esquina válida de 2 muros no colineales
 * y calcula la distancia máxima admisible de chaflán.
 */
export function getChamferableCornerInfo(params: {
  vertexId: string;
  levelId: string;
  walls: ReadonlyArray<Wall>;
  verticesMap: Map<string, WallVertex>;
}): ChamferableCornerInfo {
  const { vertexId, levelId, walls, verticesMap } = params;
  const incident = walls.filter(
    (w) =>
      w.levelId === levelId &&
      (w.startVertexId === vertexId || w.endVertexId === vertexId)
  );
  if (incident.length !== 2) {
    return { vertexId, canChamfer: false, maxDistanceM: 0 };
  }

  const vCorner = verticesMap.get(vertexId);
  const [w1, w2] = incident;
  const other1Id = w1.startVertexId === vertexId ? w1.endVertexId : w1.startVertexId;
  const other2Id = w2.startVertexId === vertexId ? w2.endVertexId : w2.startVertexId;
  const v1 = verticesMap.get(other1Id);
  const v2 = verticesMap.get(other2Id);
  if (!vCorner || !v1 || !v2) {
    return { vertexId, canChamfer: false, maxDistanceM: 0 };
  }

  const len1 = Math.hypot(v1.x - vCorner.x, v1.y - vCorner.y);
  const len2 = Math.hypot(v2.x - vCorner.x, v2.y - vCorner.y);
  if (len1 <= MIN_REMAINING_WALL_LENGTH_M + MIN_CHAMFER_DISTANCE_M || len2 <= MIN_REMAINING_WALL_LENGTH_M + MIN_CHAMFER_DISTANCE_M) {
    return { vertexId, canChamfer: false, maxDistanceM: 0 };
  }

  const u1x = (v1.x - vCorner.x) / len1;
  const u1y = (v1.y - vCorner.y) / len1;
  const u2x = (v2.x - vCorner.x) / len2;
  const u2y = (v2.y - vCorner.y) / len2;
  const sinAngle = Math.abs(u1x * u2y - u1y * u2x);
  if (sinAngle < MIN_CORNER_CROSS_SIN) {
    return { vertexId, canChamfer: false, maxDistanceM: 0 };
  }

  const maxDistanceM = Number(
    Math.max(0, Math.min(len1, len2) - MIN_REMAINING_WALL_LENGTH_M).toFixed(2)
  );
  return {
    vertexId,
    canChamfer: maxDistanceM >= MIN_CHAMFER_DISTANCE_M,
    maxDistanceM
  };
}

/**
 * Achaflana (ochava) una esquina formada por exactamente dos muros incidentes
 * en `vertexId`, acortando ambos muros en `chamferDistanceM` y creando el tramo
 * diagonal entre los dos nuevos vértices. Preserva aberturas y actualiza ambientes.
 */
export function chamferWallCorner(params: {
  vertexId: string;
  chamferDistanceM: number;
  project: BuildingProject;
  levelId?: string;
}): ChamferCornerResult | null {
  const { vertexId, chamferDistanceM, project, levelId = project.activeLevelId } = params;
  if (!Number.isFinite(chamferDistanceM) || chamferDistanceM < MIN_CHAMFER_DISTANCE_M) {
    return null;
  }

  const incident = project.walls.filter(
    (w) =>
      w.levelId === levelId &&
      (w.startVertexId === vertexId || w.endVertexId === vertexId)
  );
  if (incident.length !== 2) return null;

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const vCorner = verticesMap.get(vertexId);
  const [w1, w2] = incident;
  const other1Id = w1.startVertexId === vertexId ? w1.endVertexId : w1.startVertexId;
  const other2Id = w2.startVertexId === vertexId ? w2.endVertexId : w2.startVertexId;
  const vOther1 = verticesMap.get(other1Id);
  const vOther2 = verticesMap.get(other2Id);
  if (!vCorner || !vOther1 || !vOther2) return null;

  const len1 = Math.hypot(vOther1.x - vCorner.x, vOther1.y - vCorner.y);
  const len2 = Math.hypot(vOther2.x - vCorner.x, vOther2.y - vCorner.y);
  const u1 = { x: (vOther1.x - vCorner.x) / len1, y: (vOther1.y - vCorner.y) / len1 };
  const u2 = { x: (vOther2.x - vCorner.x) / len2, y: (vOther2.y - vCorner.y) / len2 };

  if (Math.abs(u1.x * u2.y - u1.y * u2.x) < MIN_CORNER_CROSS_SIN) {
    return null;
  }

  const maxAllowed = Math.min(len1, len2) - MIN_REMAINING_WALL_LENGTH_M;
  if (maxAllowed < MIN_CHAMFER_DISTANCE_M) return null;
  const d = Number(Math.min(chamferDistanceM, maxAllowed).toFixed(3));

  const newV1: WallVertex = {
    id: makeTransformId('v-chf'),
    x: Number((vCorner.x + u1.x * d).toFixed(3)),
    y: Number((vCorner.y + u1.y * d).toFixed(3))
  };
  const newV2: WallVertex = {
    id: makeTransformId('v-chf'),
    x: Number((vCorner.x + u2.x * d).toFixed(3)),
    y: Number((vCorner.y + u2.y * d).toFixed(3))
  };

  const updatedW1: Wall = {
    ...w1,
    startVertexId: w1.startVertexId === vertexId ? newV1.id : w1.startVertexId,
    endVertexId: w1.endVertexId === vertexId ? newV1.id : w1.endVertexId
  };
  const updatedW2: Wall = {
    ...w2,
    startVertexId: w2.startVertexId === vertexId ? newV2.id : w2.startVertexId,
    endVertexId: w2.endVertexId === vertexId ? newV2.id : w2.endVertexId
  };

  const chamferWallId = makeTransformId('w-chf');
  const chamferWall: Wall = {
    id: chamferWallId,
    levelId,
    startVertexId: newV1.id,
    endVertexId: newV2.id,
    thickness: w1.thickness,
    height: w1.height,
    wallType: w1.wallType,
    justification: w1.justification,
    isBearing: w1.isBearing
  };

  const updatedWalls = project.walls
    .map((w) => {
      if (w.id === w1.id) return updatedW1;
      if (w.id === w2.id) return updatedW2;
      return w;
    })
    .concat([chamferWall]);

  const vertexStillUsedElsewhere = updatedWalls.some(
    (w) => w.startVertexId === vertexId || w.endVertexId === vertexId
  );
  const updatedVertices = (
    vertexStillUsedElsewhere
      ? project.vertices
      : project.vertices.filter((v) => v.id !== vertexId)
  ).concat([newV1, newV2]);

  // Ajustar offsets de aberturas hospedadas en los muros acortados
  const updatedOpenings: Opening[] = project.openings.map((op) => {
    if (op.wallId === w1.id) {
      const nextLen = len1 - d;
      const shifted = w1.startVertexId === vertexId ? op.distanceAlongWall - d : op.distanceAlongWall;
      const clamped = Math.max(0, Math.min(Math.max(0, nextLen - op.width), shifted));
      return { ...op, distanceAlongWall: Number(clamped.toFixed(3)) };
    }
    if (op.wallId === w2.id) {
      const nextLen = len2 - d;
      const shifted = w2.startVertexId === vertexId ? op.distanceAlongWall - d : op.distanceAlongWall;
      const clamped = Math.max(0, Math.min(Math.max(0, nextLen - op.width), shifted));
      return { ...op, distanceAlongWall: Number(clamped.toFixed(3)) };
    }
    return op;
  });

  // Actualizar el perímetro de los ambientes que contenían el vértice achaflanado
  const updatedSpaces: Space[] = project.spaces.map((sp) => {
    if (sp.levelId !== levelId) return sp;
    const idx = sp.boundaryVertexIds.indexOf(vertexId);
    if (idx === -1) return sp;

    const count = sp.boundaryVertexIds.length;
    const prevId = sp.boundaryVertexIds[(idx - 1 + count) % count];
    const nextId = sp.boundaryVertexIds[(idx + 1) % count];

    let replacement: [string, string];
    if (prevId === other1Id && nextId === other2Id) {
      replacement = [newV1.id, newV2.id];
    } else if (prevId === other2Id && nextId === other1Id) {
      replacement = [newV2.id, newV1.id];
    } else {
      replacement = [newV1.id, newV2.id];
    }

    const nextBoundary = [...sp.boundaryVertexIds];
    nextBoundary.splice(idx, 1, replacement[0], replacement[1]);
    const nextWallIds = sp.wallIds.includes(chamferWallId)
      ? sp.wallIds
      : [...sp.wallIds, chamferWallId];

    return {
      ...sp,
      boundaryVertexIds: nextBoundary,
      wallIds: nextWallIds
    };
  });

  return {
    project: {
      ...project,
      vertices: updatedVertices,
      walls: updatedWalls,
      openings: updatedOpenings,
      spaces: updatedSpaces,
      meta: { ...project.meta, updatedAt: Date.now() }
    },
    chamferWallId,
    vertex1Id: newV1.id,
    vertex2Id: newV2.id,
    effectiveDistanceM: d
  };
}

/**
 * Muestrea `segments + 1` puntos sobre una curva Bézier cuadrática entre `p0` y `p2`
 * cuya flecha máxima en el punto medio (`t = 0.5`) es exactamente `sagittaM` metros
 * a lo largo de la normal izquierda unitaria (negativa = hacia la derecha).
 */
export function sampleQuadraticBezierWallPoints(
  p0: Vector2D,
  p2: Vector2D,
  sagittaM: number,
  segments: number = DEFAULT_WALL_CURVE_SEGMENTS
): Vector2D[] {
  const n = Math.max(3, Math.min(24, Math.round(segments)));
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return [p0, p2];

  const nx = -dy / len;
  const ny = dx / len;
  const midX = (p0.x + p2.x) / 2;
  const midY = (p0.y + p2.y) / 2;
  // Para que B(0.5) = M + sagittaM * N, el punto de control es P1 = M + 2 * sagittaM * N
  const ctrlX = midX + 2 * sagittaM * nx;
  const ctrlY = midY + 2 * sagittaM * ny;

  const points: Vector2D[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const omt = 1 - t;
    const x = omt * omt * p0.x + 2 * omt * t * ctrlX + t * t * p2.x;
    const y = omt * omt * p0.y + 2 * omt * t * ctrlY + t * t * p2.y;
    points.push({
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3))
    });
  }
  return points;
}

/**
 * Deforma un muro recto en una poligonal curva mediante Bézier cuadrática definida
 * por su flecha máxima central (`sagittaM`, positiva hacia la izquierda del muro,
 * negativa hacia la derecha). Preserva topología de ambientes y redistribuye aberturas.
 */
export function curveWallWithSagitta(params: {
  wallId: string;
  sagittaM: number;
  segments?: number;
  project: BuildingProject;
}): CurveWallResult | null {
  const { wallId, sagittaM, segments = DEFAULT_WALL_CURVE_SEGMENTS, project } = params;
  if (!Number.isFinite(sagittaM) || Math.abs(sagittaM) < MIN_WALL_CURVE_SAGITTA_M) {
    return null;
  }

  const hostWall = project.walls.find((w) => w.id === wallId);
  if (!hostWall) return null;

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const vStart = verticesMap.get(hostWall.startVertexId);
  const vEnd = verticesMap.get(hostWall.endVertexId);
  if (!vStart || !vEnd) return null;

  const wallLen = Math.hypot(vEnd.x - vStart.x, vEnd.y - vStart.y);
  if (wallLen < 0.30) return null;

  const n = Math.max(3, Math.min(24, Math.round(segments)));
  const sampled = sampleQuadraticBezierWallPoints(vStart, vEnd, sagittaM, n);

  const interiorVertices: WallVertex[] = sampled.slice(1, -1).map((pt) => ({
    id: makeTransformId('v-crv'),
    x: pt.x,
    y: pt.y
  }));

  const vertexChainIds = [
    hostWall.startVertexId,
    ...interiorVertices.map((v) => v.id),
    hostWall.endVertexId
  ];

  const createdWalls: Wall[] = [];
  const segLengths: number[] = [];
  for (let i = 0; i < n; i++) {
    const pA = sampled[i];
    const pB = sampled[i + 1];
    segLengths.push(Math.hypot(pB.x - pA.x, pB.y - pA.y));
    createdWalls.push({
      ...hostWall,
      id: makeTransformId('w-crv'),
      startVertexId: vertexChainIds[i],
      endVertexId: vertexChainIds[i + 1]
    });
  }

  const updatedWalls = project.walls
    .filter((w) => w.id !== wallId)
    .concat(createdWalls);
  const updatedVertices = project.vertices.concat(interiorVertices);

  // Redistribuir aberturas hospedadas en el muro original al tramo correspondiente
  const updatedOpenings: Opening[] = project.openings.map((op) => {
    if (op.wallId !== wallId) return op;
    const centerFrac = Math.max(
      0,
      Math.min(0.999, (op.distanceAlongWall + op.width / 2) / wallLen)
    );
    const targetIdx = Math.min(n - 1, Math.floor(centerFrac * n));
    const targetWall = createdWalls[targetIdx];
    const segLen = segLengths[targetIdx] || 0.2;
    const clampedWidth = Math.min(op.width, Math.max(0.15, segLen - 0.04));
    const centeredOffset = Math.max(0, (segLen - clampedWidth) / 2);
    return {
      ...op,
      wallId: targetWall.id,
      width: Number(clampedWidth.toFixed(3)),
      distanceAlongWall: Number(centeredOffset.toFixed(3))
    };
  });

  // Actualizar perímetros de ambientes que contenían a hostWall
  const interiorIdsForward = interiorVertices.map((v) => v.id);
  const interiorIdsReversed = [...interiorIdsForward].reverse();
  const createdWallIds = createdWalls.map((w) => w.id);

  const updatedSpaces: Space[] = project.spaces.map((sp) => {
    if (!sp.wallIds.includes(wallId)) return sp;

    const hostWallIdx = sp.wallIds.indexOf(wallId);
    const nextWallIds = [...sp.wallIds];
    nextWallIds.splice(hostWallIdx, 1, ...createdWallIds);

    const nextBoundary = [...sp.boundaryVertexIds];
    const sIdx = nextBoundary.indexOf(hostWall.startVertexId);
    const eIdx = nextBoundary.indexOf(hostWall.endVertexId);
    if (sIdx !== -1 && eIdx !== -1) {
      const count = nextBoundary.length;
      if ((sIdx + 1) % count === eIdx) {
        nextBoundary.splice(sIdx + 1, 0, ...interiorIdsForward);
      } else if ((eIdx + 1) % count === sIdx) {
        nextBoundary.splice(eIdx + 1, 0, ...interiorIdsReversed);
      }
    }

    return {
      ...sp,
      wallIds: nextWallIds,
      boundaryVertexIds: nextBoundary
    };
  });

  return {
    project: {
      ...project,
      vertices: updatedVertices,
      walls: updatedWalls,
      openings: updatedOpenings,
      spaces: updatedSpaces,
      meta: { ...project.meta, updatedAt: Date.now() }
    },
    createdWallIds,
    createdVertexIds: interiorIdsForward,
    appliedSagittaM: Number(sagittaM.toFixed(3))
  };
}
