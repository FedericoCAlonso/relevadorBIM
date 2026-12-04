/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: RelativeReferenceEngine.ts
 * Responsabilidad Única (SRP):
 * Motor geométrico puro para posicionamiento por Referencia Arbitraria
 * (`Ancla fija -> Objetivo móvil -> Distancia real`):
 * 1. Imanta el punto clicado a la referencia física más cercana (vértice,
 *    jamba de abertura, boca/tablero, columna, punto sobre muro o punto libre).
 * 2. Calcula el vector desplazamiento exacto según el modo de eje elegido
 *    ('auto' | 'x' | 'y' | 'along_wall' | 'direct').
 * 3. Aplica el ajuste sobre el BuildingProject dejando intacta el ancla.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../architecture/BuildingProject';
import type { Vector2D, Wall, WallVertex } from '../architecture/Wall';
import { getWallLength, getWallVector } from '../architecture/Wall';
import { getOpeningJambs } from '../architecture/Opening';
import { calculatePolygonCentroid, resolveSpacePolygon } from '../architecture/Space';
import { translateSpace } from '../architecture/SpaceMoveEngine';

export type ReferenceAnchorKind =
  | 'vertex'
  | 'opening_jamb'
  | 'element'
  | 'column'
  | 'wall'
  | 'point';

export interface ReferenceAnchor {
  kind: ReferenceAnchorKind;
  entityId: string | null;
  label: string;
  point: Vector2D;
}

export type RelativeTargetEntityType =
  | 'electrical_element'
  | 'panel'
  | 'opening'
  | 'space'
  | 'wall'
  | 'column';

export interface RelativeTargetRef {
  type: RelativeTargetEntityType;
  id: string;
}

export type RelativeAxisMode = 'auto' | 'x' | 'y' | 'along_wall' | 'direct';

export interface RelativeAxisModeOption {
  readonly id: RelativeAxisMode;
  readonly label: string;
  readonly shortLabel: string;
}

export const RELATIVE_AXIS_MODE_OPTIONS: readonly RelativeAxisModeOption[] = [
  { id: 'auto', label: 'Automático', shortLabel: 'Auto' },
  { id: 'along_wall', label: 'A lo largo del muro', shortLabel: 'Muro' },
  { id: 'x', label: 'Horizontal (X)', shortLabel: 'Eje X' },
  { id: 'y', label: 'Vertical (Y)', shortLabel: 'Eje Y' },
  { id: 'direct', label: 'Distancia libre', shortLabel: 'Libre' }
] as const;

export const RELATIVE_REFERENCE_SNAP_TOLERANCE_M = 0.45;

function roundM(val: number): number {
  return Number(val.toFixed(3));
}

function projectOntoSegment(
  p: Vector2D,
  a: Vector2D,
  b: Vector2D
): { point: Vector2D; dist: number; along: number; length: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-4) return null;
  const ux = dx / length;
  const uy = dy / length;
  const along = Math.max(0, Math.min(length, (p.x - a.x) * ux + (p.y - a.y) * uy));
  const point = { x: roundM(a.x + ux * along), y: roundM(a.y + uy * along) };
  return { point, dist: Math.hypot(p.x - point.x, p.y - point.y), along, length };
}

/**
 * Resuelve la referencia física más cercana a un clic en el lienzo
 * (vértice, jamba de puerta/ventana, boca/tablero, columna, muro o punto libre).
 */
export function resolveNearestReferenceAnchor(params: {
  worldPos: Vector2D;
  project: BuildingProject;
  levelId?: string;
  excludeTarget?: RelativeTargetRef | null;
  toleranceM?: number;
}): ReferenceAnchor {
  const {
    worldPos,
    project,
    levelId = project.activeLevelId,
    excludeTarget = null,
    toleranceM = RELATIVE_REFERENCE_SNAP_TOLERANCE_M
  } = params;

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const levelWalls = project.walls.filter((w) => w.levelId === levelId);
  const levelWallIds = new Set(levelWalls.map((w) => w.id));

  let best: { anchor: ReferenceAnchor; score: number } | null = null;
  const consider = (anchor: ReferenceAnchor, dist: number, priorityBias = 0) => {
    if (dist > toleranceM) return;
    const score = dist + priorityBias;
    if (!best || score < best.score) {
      best = { anchor, score };
    }
  };

  // 1. Vértices / esquinas de muros del nivel (máxima prioridad)
  const levelVertexIds = new Set<string>();
  for (const w of levelWalls) {
    levelVertexIds.add(w.startVertexId);
    levelVertexIds.add(w.endVertexId);
  }
  for (const vId of levelVertexIds) {
    const v = verticesMap.get(vId);
    if (!v) continue;
    const d = Math.hypot(worldPos.x - v.x, worldPos.y - v.y);
    consider(
      { kind: 'vertex', entityId: v.id, label: 'Esquina de muro', point: { x: v.x, y: v.y } },
      d,
      -0.06
    );
  }

  // 2. Jambas de aberturas del nivel
  for (const op of project.openings) {
    if (!levelWallIds.has(op.wallId)) continue;
    if (excludeTarget?.type === 'opening' && excludeTarget.id === op.id) continue;
    const wall = levelWalls.find((w) => w.id === op.wallId);
    if (!wall) continue;
    const jambs = getOpeningJambs(op, wall, verticesMap);
    if (!jambs) continue;
    const d1 = Math.hypot(worldPos.x - jambs.jamb1.x, worldPos.y - jambs.jamb1.y);
    consider(
      { kind: 'opening_jamb', entityId: op.id, label: `Jamba (${op.label || op.type})`, point: jambs.jamb1 },
      d1,
      -0.04
    );
    const d2 = Math.hypot(worldPos.x - jambs.jamb2.x, worldPos.y - jambs.jamb2.y);
    consider(
      { kind: 'opening_jamb', entityId: op.id, label: `Jamba (${op.label || op.type})`, point: jambs.jamb2 },
      d2,
      -0.04
    );
  }

  // 3. Bocas eléctricas y tableros del nivel
  for (const el of project.electricalElements) {
    if (el.levelId !== levelId) continue;
    if (excludeTarget?.type === 'electrical_element' && excludeTarget.id === el.id) continue;
    const d = Math.hypot(worldPos.x - el.x, worldPos.y - el.y);
    consider(
      { kind: 'element', entityId: el.id, label: el.label || 'Boca', point: { x: el.x, y: el.y } },
      d,
      -0.03
    );
  }
  for (const panel of project.panels || []) {
    if (panel.levelId !== levelId || panel.isPlaced === false) continue;
    if (excludeTarget?.type === 'panel' && excludeTarget.id === panel.id) continue;
    const d = Math.hypot(worldPos.x - panel.x, worldPos.y - panel.y);
    consider(
      { kind: 'element', entityId: panel.id, label: panel.name, point: { x: panel.x, y: panel.y } },
      d,
      -0.03
    );
  }

  // 4. Columnas estructurales
  for (const col of project.columns || []) {
    if (col.levelId !== levelId) continue;
    if (excludeTarget?.type === 'column' && excludeTarget.id === col.id) continue;
    const d = Math.hypot(worldPos.x - col.x, worldPos.y - col.y);
    consider(
      { kind: 'column', entityId: col.id, label: col.description || 'Columna', point: { x: col.x, y: col.y } },
      d,
      -0.02
    );
  }

  // 5. Proyección sobre eje de muro
  for (const w of levelWalls) {
    if (excludeTarget?.type === 'wall' && excludeTarget.id === w.id) continue;
    const v1 = verticesMap.get(w.startVertexId);
    const v2 = verticesMap.get(w.endVertexId);
    if (!v1 || !v2) continue;
    const proj = projectOntoSegment(worldPos, v1, v2);
    if (!proj) continue;
    consider(
      { kind: 'wall', entityId: w.id, label: 'Muro de referencia', point: proj.point },
      proj.dist,
      0.02
    );
  }

  if (best) {
    return (best as { anchor: ReferenceAnchor; score: number }).anchor;
  }

  return {
    kind: 'point',
    entityId: null,
    label: 'Punto libre',
    point: { x: roundM(worldPos.x), y: roundM(worldPos.y) }
  };
}

/**
 * Obtiene el punto representativo (y muro anfitrión si aplica) del elemento objetivo.
 */
export function resolveTargetReferenceInfo(
  target: RelativeTargetRef,
  project: BuildingProject
): { point: Vector2D; hostWall: Wall | null; label: string } | null {
  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));

  if (target.type === 'electrical_element') {
    const el = project.electricalElements.find((e) => e.id === target.id);
    if (!el) return null;
    const hostWall = el.wallId ? project.walls.find((w) => w.id === el.wallId) ?? null : null;
    return { point: { x: el.x, y: el.y }, hostWall, label: el.label || 'Boca' };
  }

  if (target.type === 'panel') {
    const panel = (project.panels || []).find((p) => p.id === target.id);
    if (!panel) return null;
    const hostWall = panel.wallId ? project.walls.find((w) => w.id === panel.wallId) ?? null : null;
    return { point: { x: panel.x, y: panel.y }, hostWall, label: panel.name };
  }

  if (target.type === 'opening') {
    const op = project.openings.find((o) => o.id === target.id);
    if (!op) return null;
    const wall = project.walls.find((w) => w.id === op.wallId);
    if (!wall) return null;
    const v1 = verticesMap.get(wall.startVertexId);
    const len = getWallLength(wall, verticesMap);
    if (!v1 || len < 1e-4) return null;
    const vec = getWallVector(wall, verticesMap);
    return {
      point: {
        x: roundM(v1.x + (vec.x / len) * op.distanceAlongWall),
        y: roundM(v1.y + (vec.y / len) * op.distanceAlongWall)
      },
      hostWall: wall,
      label: op.label || (op.type === 'door' ? 'Puerta' : op.type === 'window' ? 'Ventana' : 'Vano')
    };
  }

  if (target.type === 'space') {
    const space = project.spaces.find((s) => s.id === target.id);
    if (!space) return null;
    const poly = resolveSpacePolygon(space, verticesMap);
    if (poly.length < 3) return null;
    return {
      point: calculatePolygonCentroid(poly),
      hostWall: null,
      label: space.name
    };
  }

  if (target.type === 'wall') {
    const wall = project.walls.find((w) => w.id === target.id);
    if (!wall) return null;
    const v1 = verticesMap.get(wall.startVertexId);
    const v2 = verticesMap.get(wall.endVertexId);
    if (!v1 || !v2) return null;
    return {
      point: { x: roundM((v1.x + v2.x) / 2), y: roundM((v1.y + v2.y) / 2) },
      hostWall: null,
      label: 'Muro'
    };
  }

  if (target.type === 'column') {
    const col = (project.columns || []).find((c) => c.id === target.id);
    if (!col) return null;
    return { point: { x: col.x, y: col.y }, hostWall: null, label: col.description || 'Columna' };
  }

  return null;
}

/**
 * Calcula la distancia actual entre ancla y objetivo según el modo de eje activo.
 */
export function measureCurrentRelativeDistance(params: {
  anchorPoint: Vector2D;
  targetPoint: Vector2D;
  axisMode: RelativeAxisMode;
  hostWall?: Wall | null;
  verticesMap?: Map<string, WallVertex>;
}): number {
  const { anchorPoint, targetPoint, axisMode, hostWall, verticesMap } = params;
  const resolvedMode = resolveEffectiveAxisMode(axisMode, anchorPoint, targetPoint, hostWall);

  if (resolvedMode === 'along_wall' && hostWall && verticesMap) {
    const len = getWallLength(hostWall, verticesMap);
    if (len > 1e-4) {
      const vec = getWallVector(hostWall, verticesMap);
      const ux = vec.x / len;
      const uy = vec.y / len;
      const projDelta = (targetPoint.x - anchorPoint.x) * ux + (targetPoint.y - anchorPoint.y) * uy;
      return roundM(Math.abs(projDelta));
    }
  }

  if (resolvedMode === 'x') return roundM(Math.abs(targetPoint.x - anchorPoint.x));
  if (resolvedMode === 'y') return roundM(Math.abs(targetPoint.y - anchorPoint.y));
  return roundM(Math.hypot(targetPoint.x - anchorPoint.x, targetPoint.y - anchorPoint.y));
}

export function resolveEffectiveAxisMode(
  axisMode: RelativeAxisMode,
  anchorPoint: Vector2D,
  targetPoint: Vector2D,
  hostWall?: Wall | null
): Exclude<RelativeAxisMode, 'auto'> {
  if (axisMode !== 'auto') return axisMode;
  if (hostWall) return 'along_wall';
  const dx = Math.abs(targetPoint.x - anchorPoint.x);
  const dy = Math.abs(targetPoint.y - anchorPoint.y);
  if (dx > 0.01 && dy <= dx * 0.25) return 'x';
  if (dy > 0.01 && dx <= dy * 0.25) return 'y';
  return 'direct';
}

/**
 * Calcula el vector desplazamiento (dx, dy) para ubicar el objetivo exactamente
 * a `targetDistanceM` metros del ancla fija.
 */
export function computeRelativeMoveDelta(params: {
  anchorPoint: Vector2D;
  targetPoint: Vector2D;
  targetDistanceM: number;
  axisMode: RelativeAxisMode;
  hostWall?: Wall | null;
  verticesMap?: Map<string, WallVertex>;
}): Vector2D {
  const { anchorPoint, targetPoint, targetDistanceM, axisMode, hostWall, verticesMap } = params;
  if (!Number.isFinite(targetDistanceM) || targetDistanceM < 0) return { x: 0, y: 0 };

  const mode = resolveEffectiveAxisMode(axisMode, anchorPoint, targetPoint, hostWall);
  const rawDx = targetPoint.x - anchorPoint.x;
  const rawDy = targetPoint.y - anchorPoint.y;

  if (mode === 'along_wall' && hostWall && verticesMap) {
    const len = getWallLength(hostWall, verticesMap);
    if (len > 1e-4) {
      const vec = getWallVector(hostWall, verticesMap);
      const ux = vec.x / len;
      const uy = vec.y / len;
      const currentProj = rawDx * ux + rawDy * uy;
      const sign = currentProj < -1e-4 ? -1 : 1;
      const desiredProj = sign * targetDistanceM;
      const diff = desiredProj - currentProj;
      return { x: roundM(ux * diff), y: roundM(uy * diff) };
    }
  }

  if (mode === 'x') {
    const sign = rawDx < -1e-4 ? -1 : 1;
    const desiredX = anchorPoint.x + sign * targetDistanceM;
    return { x: roundM(desiredX - targetPoint.x), y: 0 };
  }

  if (mode === 'y') {
    const sign = rawDy < -1e-4 ? -1 : 1;
    const desiredY = anchorPoint.y + sign * targetDistanceM;
    return { x: 0, y: roundM(desiredY - targetPoint.y) };
  }

  // direct
  const currentDist = Math.hypot(rawDx, rawDy);
  if (currentDist < 1e-4) {
    return { x: roundM(targetDistanceM), y: 0 };
  }
  const ux = rawDx / currentDist;
  const uy = rawDy / currentDist;
  return {
    x: roundM(anchorPoint.x + ux * targetDistanceM - targetPoint.x),
    y: roundM(anchorPoint.y + uy * targetDistanceM - targetPoint.y)
  };
}

/**
 * Aplica el posicionamiento por referencia arbitraria sobre el BuildingProject,
 * manteniendo el ancla inmóvil y desplazando únicamente el objetivo.
 */
export function applyRelativeReferencePosition(params: {
  project: BuildingProject;
  target: RelativeTargetRef;
  anchorPoint: Vector2D;
  targetDistanceM: number;
  axisMode?: RelativeAxisMode;
}): BuildingProject {
  const { project, target, anchorPoint, targetDistanceM, axisMode = 'auto' } = params;
  if (!Number.isFinite(targetDistanceM) || targetDistanceM < 0) return project;

  const info = resolveTargetReferenceInfo(target, project);
  if (!info) return project;

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const delta = computeRelativeMoveDelta({
    anchorPoint,
    targetPoint: info.point,
    targetDistanceM,
    axisMode,
    hostWall: info.hostWall,
    verticesMap
  });

  if (Math.abs(delta.x) < 1e-4 && Math.abs(delta.y) < 1e-4) {
    return project;
  }

  if (target.type === 'electrical_element') {
    const el = project.electricalElements.find((e) => e.id === target.id);
    if (!el) return project;
    let nextX = roundM(el.x + delta.x);
    let nextY = roundM(el.y + delta.y);
    let nextWallOffset = el.wallOffset;

    if (info.hostWall) {
      const v1 = verticesMap.get(info.hostWall.startVertexId);
      const v2 = verticesMap.get(info.hostWall.endVertexId);
      if (v1 && v2) {
        const len = getWallLength(info.hostWall, verticesMap);
        const vec = getWallVector(info.hostWall, verticesMap);
        if (len > 1e-4) {
          const ux = vec.x / len;
          const uy = vec.y / len;
          const projAlong = (nextX - v1.x) * ux + (nextY - v1.y) * uy;
          const clampedAlong = Math.max(0.05, Math.min(len - 0.05, projAlong));
          const perpX = el.x - (v1.x + ux * ((el.x - v1.x) * ux + (el.y - v1.y) * uy));
          const perpY = el.y - (v1.y + uy * ((el.x - v1.x) * ux + (el.y - v1.y) * uy));
          nextX = roundM(v1.x + ux * clampedAlong + perpX);
          nextY = roundM(v1.y + uy * clampedAlong + perpY);
          nextWallOffset = roundM(clampedAlong);
        }
      }
    }

    return {
      ...project,
      electricalElements: project.electricalElements.map((item) =>
        item.id === target.id
          ? { ...item, x: nextX, y: nextY, wallOffset: nextWallOffset }
          : item
      ),
      meta: { ...project.meta, updatedAt: Date.now() }
    };
  }

  if (target.type === 'panel') {
    const panel = (project.panels || []).find((p) => p.id === target.id);
    if (!panel) return project;
    let nextX = roundM(panel.x + delta.x);
    let nextY = roundM(panel.y + delta.y);
    let nextWallOffset = panel.wallOffset;

    if (info.hostWall) {
      const v1 = verticesMap.get(info.hostWall.startVertexId);
      const len = getWallLength(info.hostWall, verticesMap);
      const vec = getWallVector(info.hostWall, verticesMap);
      if (v1 && len > 1e-4) {
        const ux = vec.x / len;
        const uy = vec.y / len;
        const projAlong = (nextX - v1.x) * ux + (nextY - v1.y) * uy;
        const clampedAlong = Math.max(0.05, Math.min(len - 0.05, projAlong));
        const perpX = panel.x - (v1.x + ux * ((panel.x - v1.x) * ux + (panel.y - v1.y) * uy));
        const perpY = panel.y - (v1.y + uy * ((panel.x - v1.x) * ux + (panel.y - v1.y) * uy));
        nextX = roundM(v1.x + ux * clampedAlong + perpX);
        nextY = roundM(v1.y + uy * clampedAlong + perpY);
        nextWallOffset = roundM(clampedAlong);
      }
    }

    return {
      ...project,
      panels: (project.panels || []).map((p) =>
        p.id === target.id
          ? { ...p, x: nextX, y: nextY, wallOffset: nextWallOffset }
          : p
      ),
      meta: { ...project.meta, updatedAt: Date.now() }
    };
  }

  if (target.type === 'opening') {
    const op = project.openings.find((o) => o.id === target.id);
    if (!op || !info.hostWall) return project;
    const v1 = verticesMap.get(info.hostWall.startVertexId);
    const len = getWallLength(info.hostWall, verticesMap);
    if (!v1 || len < 1e-4) return project;
    const vec = getWallVector(info.hostWall, verticesMap);
    const ux = vec.x / len;
    const uy = vec.y / len;
    const nextPtX = info.point.x + delta.x;
    const nextPtY = info.point.y + delta.y;
    const rawAlong = (nextPtX - v1.x) * ux + (nextPtY - v1.y) * uy;
    const minAlong = Math.min(len / 2, op.width / 2);
    const maxAlong = Math.max(len / 2, len - op.width / 2);
    const clampedAlong = roundM(Math.max(minAlong, Math.min(maxAlong, rawAlong)));

    return {
      ...project,
      openings: project.openings.map((o) =>
        o.id === target.id ? { ...o, distanceAlongWall: clampedAlong } : o
      ),
      meta: { ...project.meta, updatedAt: Date.now() }
    };
  }

  if (target.type === 'space') {
    return translateSpace({
      spaceId: target.id,
      delta,
      project
    });
  }

  if (target.type === 'wall') {
    const wall = project.walls.find((w) => w.id === target.id);
    if (!wall) return project;
    const movedVertexIds = new Set([wall.startVertexId, wall.endVertexId]);
    return {
      ...project,
      vertices: project.vertices.map((v) =>
        movedVertexIds.has(v.id)
          ? { ...v, x: roundM(v.x + delta.x), y: roundM(v.y + delta.y) }
          : v
      ),
      electricalElements: project.electricalElements.map((el) =>
        el.wallId === wall.id
          ? { ...el, x: roundM(el.x + delta.x), y: roundM(el.y + delta.y) }
          : el
      ),
      panels: (project.panels || []).map((p) =>
        p.wallId === wall.id
          ? { ...p, x: roundM(p.x + delta.x), y: roundM(p.y + delta.y) }
          : p
      ),
      meta: { ...project.meta, updatedAt: Date.now() }
    };
  }

  if (target.type === 'column') {
    return {
      ...project,
      columns: (project.columns || []).map((c) =>
        c.id === target.id
          ? { ...c, x: roundM(c.x + delta.x), y: roundM(c.y + delta.y) }
          : c
      ),
      meta: { ...project.meta, updatedAt: Date.now() }
    };
  }

  return project;
}
