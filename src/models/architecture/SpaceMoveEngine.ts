/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: SpaceMoveEngine.ts
 * Responsabilidad Única:
 * Motor geométrico y topológico puro para reubicación y traslación de
 * ambientes completos (espacios arquitectónicos) con:
 * 1. Desacople exacto por aristas de perímetro (sin clonar tramos excedentes
 *    en empalmes en T ni arrastrar muros duplicados).
 * 2. Arrastre solidario de vértices, aberturas y elementos electromecánicos.
 * 3. Fusión topológica automática en destino vía WallMergeEngine cuando el
 *    ambiente aterriza sobre muros compartidos o empalmes en T.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from './BuildingProject';
import type { Vector2D, Wall, WallVertex } from './Wall';
import type { Space } from './Space';
import { isPointInPolygon, resolveSpacePolygon } from './Space';
import { weldAndMergeMovedSpace, mergeCollinearDegree2Walls } from './WallMergeEngine';
import { splitWallAtDistance } from './WallSplitEngine';
import {
  computeSpaceMoveRigidSnap,
  resolveSpaceWallThicknessM
} from './SpaceMoveSnap';

export type SpaceAnchorPreset = 'sw' | 'nw' | 'se' | 'ne' | 'center';

export interface SpaceAnchorOption {
  readonly id: SpaceAnchorPreset;
  readonly label: string;
  readonly shortLabel: string;
}

export const SPACE_ANCHOR_OPTIONS: readonly SpaceAnchorOption[] = [
  { id: 'sw', label: 'Esquina Sudoeste (SW)', shortLabel: 'SW' },
  { id: 'nw', label: 'Esquina Noroeste (NW)', shortLabel: 'NW' },
  { id: 'ne', label: 'Esquina Noreste (NE)', shortLabel: 'NE' },
  { id: 'se', label: 'Esquina Sudeste (SE)', shortLabel: 'SE' },
  { id: 'center', label: 'Centro del Ambiente', shortLabel: 'Centro' }
];

const EDGE_COLLINEAR_PERP_TOLERANCE_M = 0.08;
const EDGE_CONTAINMENT_MARGIN_M = 0.08;
const ENDPOINT_EXACT_TOLERANCE_M = 0.04;
const SEGMENT_OVERLAP_MIN_M = 0.05;
const MAX_PRE_SPLIT_ITERATIONS = 64;

let idSeq = 0;
function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(++idSeq).toString(36)}-${Math.random().toString(36).substring(2, 5)}`;
}

function roundM(val: number): number {
  return Number(val.toFixed(3));
}

interface WallSegmentCoverage {
  wall: Wall;
  isExact: boolean;
  tA: number;
  tB: number;
  wallLen: number;
}

function canonicalSpaceVertexKey(space: Space): string | null {
  if (!space.boundaryVertexIds || space.boundaryVertexIds.length < 3) return null;
  return [...new Set(space.boundaryVertexIds)].sort().join('|');
}

/**
 * Determina geométrica y topológicamente si una arista (ptA <-> ptB) está
 * compartida con el perímetro real de algún otro ambiente del mismo nivel.
 * Evita falsos positivos de `other.wallIds` cuando un muro continuo compartido
 * acaba de ser particionado.
 */
function isSegmentSharedWithOtherSpaces(params: {
  wall: Wall;
  ptA: Vector2D;
  ptB: Vector2D;
  vAId: string;
  vBId: string;
  otherSpaces: Space[];
  verticesMap: Map<string, WallVertex>;
}): boolean {
  const { wall, ptA, ptB, vAId, vBId, otherSpaces, verticesMap } = params;
  const dx = ptB.x - ptA.x;
  const dy = ptB.y - ptA.y;
  const len = Math.hypot(dx, dy);
  if (len < SEGMENT_OVERLAP_MIN_M) return false;
  const ux = dx / len;
  const uy = dy / len;

  for (const other of otherSpaces) {
    if (other.levelId !== wall.levelId) continue;
    const vIds = other.boundaryVertexIds;
    if (!vIds || vIds.length < 2) {
      if (other.wallIds.includes(wall.id)) return true;
      continue;
    }

    const n = vIds.length;
    for (let i = 0; i < n; i++) {
      const oAId = vIds[i];
      const oBId = vIds[(i + 1) % n];
      if (
        (oAId === vAId && oBId === vBId) ||
        (oAId === vBId && oBId === vAId) ||
        (oAId === wall.startVertexId && oBId === wall.endVertexId) ||
        (oAId === wall.endVertexId && oBId === wall.startVertexId)
      ) {
        return true;
      }

      const q1 = verticesMap.get(oAId);
      const q2 = verticesMap.get(oBId);
      if (!q1 || !q2) continue;

      const perp1 = Math.abs((q1.x - ptA.x) * -uy + (q1.y - ptA.y) * ux);
      const perp2 = Math.abs((q2.x - ptA.x) * -uy + (q2.y - ptA.y) * ux);
      if (perp1 > EDGE_COLLINEAR_PERP_TOLERANCE_M || perp2 > EDGE_COLLINEAR_PERP_TOLERANCE_M) {
        continue;
      }

      const t1 = (q1.x - ptA.x) * ux + (q1.y - ptA.y) * uy;
      const t2 = (q2.x - ptA.x) * ux + (q2.y - ptA.y) * uy;
      const overlapStart = Math.max(0, Math.min(t1, t2));
      const overlapEnd = Math.min(len, Math.max(t1, t2));
      if (overlapEnd - overlapStart > SEGMENT_OVERLAP_MIN_M) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Particiona previamente cualquier muro continuo del nivel que cubra como
 * supersegmento una arista del espacio a mover (p. ej. tras superposición o
 * empalmes en T sin dividir). Así los tramos exclusivos pasan a ser muros
 * exactos que se trasladan con el ambiente en lugar de quedar atrás clonados.
 */
function preSplitCoveringWallsForSpace(
  spaceId: string,
  project: BuildingProject
): BuildingProject {
  const space = project.spaces.find((s) => s.id === spaceId);
  if (!space || !Array.isArray(space.boundaryVertexIds) || space.boundaryVertexIds.length < 3) {
    return project;
  }

  const bVerts = space.boundaryVertexIds;
  let working = project;

  for (let iter = 0; iter < MAX_PRE_SPLIT_ITERATIONS; iter++) {
    const verticesMap = new Map(working.vertices.map((v) => [v.id, v]));
    let didSplit = false;

    for (let i = 0; i < bVerts.length; i++) {
      const vAId = bVerts[i];
      const vBId = bVerts[(i + 1) % bVerts.length];
      if (vAId === vBId) continue;

      const ptA = verticesMap.get(vAId);
      const ptB = verticesMap.get(vBId);
      if (!ptA || !ptB) continue;
      if (Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y) < SEGMENT_OVERLAP_MIN_M) continue;

      for (const w of working.walls) {
        if (w.levelId !== space.levelId) continue;
        const pStart = verticesMap.get(w.startVertexId);
        const pEnd = verticesMap.get(w.endVertexId);
        if (!pStart || !pEnd) continue;

        const wallLen = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
        if (wallLen <= 0.10) continue;

        const ux = (pEnd.x - pStart.x) / wallLen;
        const uy = (pEnd.y - pStart.y) / wallLen;

        const tA = (ptA.x - pStart.x) * ux + (ptA.y - pStart.y) * uy;
        const perpA = Math.abs((ptA.x - pStart.x) * -uy + (ptA.y - pStart.y) * ux);
        const tB = (ptB.x - pStart.x) * ux + (ptB.y - pStart.y) * uy;
        const perpB = Math.abs((ptB.x - pStart.x) * -uy + (ptB.y - pStart.y) * ux);

        if (
          perpA > EDGE_COLLINEAR_PERP_TOLERANCE_M ||
          perpB > EDGE_COLLINEAR_PERP_TOLERANCE_M ||
          Math.min(tA, tB) < -EDGE_CONTAINMENT_MARGIN_M ||
          Math.max(tA, tB) > wallLen + EDGE_CONTAINMENT_MARGIN_M
        ) {
          continue;
        }

        const segMin = Math.max(0, Math.min(wallLen, Math.min(tA, tB)));
        const segMax = Math.max(0, Math.min(wallLen, Math.max(tA, tB)));
        const needsMinSplit = segMin > ENDPOINT_EXACT_TOLERANCE_M;
        const needsMaxSplit = segMax < wallLen - ENDPOINT_EXACT_TOLERANCE_M;

        if (!needsMinSplit && !needsMaxSplit) continue;

        const splitDist = needsMinSplit ? segMin : segMax;
        const splitRes = splitWallAtDistance({
          hostWallId: w.id,
          distanceM: splitDist,
          fromVertexId: w.startVertexId,
          project: working
        });

        if (splitRes) {
          working = splitRes.project;
          didSplit = true;
          break;
        }
      }

      if (didSplit) break;
    }

    if (!didSplit) break;
  }

  return working;
}

/**
 * Encuentra el muro del mismo nivel que coincide exactamente o cubre como
 * supersegmento colineal la arista dirigida (vA -> vB) de un ambiente.
 */
function findCoveringWallForEdge(
  vAId: string,
  vBId: string,
  levelId: string,
  walls: Wall[],
  verticesMap: Map<string, WallVertex>,
  preferredWallIds: ReadonlySet<string>
): { primary: WallSegmentCoverage | null; exactDuplicates: Wall[] } {
  const ptA = verticesMap.get(vAId);
  const ptB = verticesMap.get(vBId);
  const exactMatches: Wall[] = [];

  for (const w of walls) {
    if (w.levelId !== levelId) continue;
    const exactById =
      (w.startVertexId === vAId && w.endVertexId === vBId) ||
      (w.startVertexId === vBId && w.endVertexId === vAId);

    let exactByGeom = false;
    if (!exactById && ptA && ptB) {
      const pStart = verticesMap.get(w.startVertexId);
      const pEnd = verticesMap.get(w.endVertexId);
      if (pStart && pEnd) {
        const sameGeom =
          Math.hypot(pStart.x - ptA.x, pStart.y - ptA.y) <= ENDPOINT_EXACT_TOLERANCE_M &&
          Math.hypot(pEnd.x - ptB.x, pEnd.y - ptB.y) <= ENDPOINT_EXACT_TOLERANCE_M;
        const revGeom =
          Math.hypot(pStart.x - ptB.x, pStart.y - ptB.y) <= ENDPOINT_EXACT_TOLERANCE_M &&
          Math.hypot(pEnd.x - ptA.x, pEnd.y - ptA.y) <= ENDPOINT_EXACT_TOLERANCE_M;
        exactByGeom = sameGeom || revGeom;
      }
    }

    if (exactById || exactByGeom) {
      exactMatches.push(w);
    }
  }

  if (exactMatches.length > 0) {
    // Priorizar muros que ya estaban en space.wallIds y físicos sobre separadores
    exactMatches.sort((a, b) => {
      const scoreA = (preferredWallIds.has(a.id) ? 2 : 0) + (a.wallType !== 'separator' ? 1 : 0);
      const scoreB = (preferredWallIds.has(b.id) ? 2 : 0) + (b.wallType !== 'separator' ? 1 : 0);
      return scoreB - scoreA;
    });
    const primaryWall = exactMatches[0];
    const pStart = verticesMap.get(primaryWall.startVertexId);
    const pEnd = verticesMap.get(primaryWall.endVertexId);
    const len = pStart && pEnd ? Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) : 0;
    const sameDir =
      primaryWall.startVertexId === vAId ||
      (Boolean(pStart && ptA) &&
        Math.hypot(pStart!.x - ptA!.x, pStart!.y - ptA!.y) <= ENDPOINT_EXACT_TOLERANCE_M);
    return {
      primary: {
        wall: primaryWall,
        isExact: true,
        tA: sameDir ? 0 : len,
        tB: sameDir ? len : 0,
        wallLen: len
      },
      exactDuplicates: exactMatches.slice(1)
    };
  }

  if (!ptA || !ptB) return { primary: null, exactDuplicates: [] };

  let bestCover: WallSegmentCoverage | null = null;
  let bestScore = -1;

  for (const w of walls) {
    if (w.levelId !== levelId) continue;
    const pStart = verticesMap.get(w.startVertexId);
    const pEnd = verticesMap.get(w.endVertexId);
    if (!pStart || !pEnd) continue;

    const dx = pEnd.x - pStart.x;
    const dy = pEnd.y - pStart.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) continue;

    const ux = dx / len;
    const uy = dy / len;

    const tA = (ptA.x - pStart.x) * ux + (ptA.y - pStart.y) * uy;
    const perpA = Math.abs((ptA.x - pStart.x) * -uy + (ptA.y - pStart.y) * ux);
    const tB = (ptB.x - pStart.x) * ux + (ptB.y - pStart.y) * uy;
    const perpB = Math.abs((ptB.x - pStart.x) * -uy + (ptB.y - pStart.y) * ux);

    if (
      perpA <= EDGE_COLLINEAR_PERP_TOLERANCE_M &&
      perpB <= EDGE_COLLINEAR_PERP_TOLERANCE_M &&
      Math.min(tA, tB) >= -EDGE_CONTAINMENT_MARGIN_M &&
      Math.max(tA, tB) <= len + EDGE_CONTAINMENT_MARGIN_M
    ) {
      const score = (preferredWallIds.has(w.id) ? 4 : 0) + (w.wallType !== 'separator' ? 2 : 0) - (perpA + perpB);
      if (score > bestScore) {
        bestScore = score;
        bestCover = {
          wall: w,
          isExact: false,
          tA: Math.max(0, Math.min(len, tA)),
          tB: Math.max(0, Math.min(len, tB)),
          wallLen: len
        };
      }
    }
  }

  return { primary: bestCover, exactDuplicates: [] };
}

/**
 * Calcula las coordenadas métricas de los puntos de anclaje estándar (presets)
 * de un espacio arquitectónico en base a su envolvente poligonal.
 */
export function getSpaceAnchorPresets(
  spaceId: string,
  project: BuildingProject
): Record<SpaceAnchorPreset, Vector2D> {
  const zeroPreset: Record<SpaceAnchorPreset, Vector2D> = {
    sw: { x: 0, y: 0 },
    nw: { x: 0, y: 0 },
    se: { x: 0, y: 0 },
    ne: { x: 0, y: 0 },
    center: { x: 0, y: 0 }
  };

  const space = project.spaces.find((s) => s.id === spaceId);
  if (!space || !Array.isArray(space.boundaryVertexIds) || space.boundaryVertexIds.length === 0) {
    return zeroPreset;
  }

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const points = space.boundaryVertexIds
    .map((id) => verticesMap.get(id))
    .filter((v): v is WallVertex => Boolean(v));

  if (points.length === 0) {
    return zeroPreset;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  return {
    nw: { x: roundM(minX), y: roundM(minY) },
    ne: { x: roundM(maxX), y: roundM(minY) },
    sw: { x: roundM(minX), y: roundM(maxY) },
    se: { x: roundM(maxX), y: roundM(maxY) },
    center: {
      x: roundM((minX + maxX) / 2),
      y: roundM((minY + maxY) / 2)
    }
  };
}

interface ClonedWallMapping {
  newWallId: string;
  tStart: number;
  tEnd: number;
  reversed: boolean;
}

interface DetachInternalResult {
  project: BuildingProject;
  clonedWallMappings: Map<string, ClonedWallMapping>;
}

function detachSpaceBoundaryInternal(
  spaceId: string,
  project: BuildingProject
): DetachInternalResult {
  const emptyResult: DetachInternalResult = { project, clonedWallMappings: new Map() };
  if (!project.spaces.some((s) => s.id === spaceId)) return emptyResult;

  // 0. Particionar previamente muros continuos que cubran aristas del espacio
  // para poder separar y trasladar tramos exclusivos sin dejar copias ni muros colgando
  const workingProject = preSplitCoveringWallsForSpace(spaceId, project);
  const space = workingProject.spaces.find((s) => s.id === spaceId);
  if (!space) return { project: workingProject, clonedWallMappings: new Map() };

  const targetPolyKey = canonicalSpaceVertexKey(space);
  const duplicateSpaceIds = new Set<string>();
  const otherSpaces = workingProject.spaces.filter((s) => {
    if (s.id === spaceId) return false;
    if (
      targetPolyKey &&
      s.levelId === space.levelId &&
      canonicalSpaceVertexKey(s) === targetPolyKey
    ) {
      duplicateSpaceIds.add(s.id);
      return false;
    }
    return true;
  });

  const verticesMap = new Map(workingProject.vertices.map((v) => [v.id, v]));
  const preferredWallIds = new Set(space.wallIds);

  // Recorrer estrictamente las aristas del polígono perimetral del ambiente
  // (evita clonar tramos largos de muros continuos en empalmes en T o duplicados)
  const bVerts = space.boundaryVertexIds.filter((id) => verticesMap.has(id));
  if (bVerts.length < 3) {
    return { project: workingProject, clonedWallMappings: new Map() };
  }

  interface EdgePlan {
    vAId: string;
    vBId: string;
    cover: WallSegmentCoverage | null;
    isExclusiveExact: boolean;
  }

  const edgePlans: EdgePlan[] = [];
  const exclusiveExactWallIds = new Set<string>();
  const duplicateExclusiveWallIdsToDrop = new Set<string>();
  let needsCloneOrRebuild = duplicateSpaceIds.size > 0 || workingProject !== project;

  for (let i = 0; i < bVerts.length; i++) {
    const vAId = bVerts[i];
    const vBId = bVerts[(i + 1) % bVerts.length];
    if (vAId === vBId) continue;

    const ptA = verticesMap.get(vAId);
    const ptB = verticesMap.get(vBId);
    if (!ptA || !ptB) continue;

    const { primary, exactDuplicates } = findCoveringWallForEdge(
      vAId,
      vBId,
      space.levelId,
      workingProject.walls,
      verticesMap,
      preferredWallIds
    );

    const sharedWithNeighbor = primary
      ? isSegmentSharedWithOtherSpaces({
          wall: primary.wall,
          ptA,
          ptB,
          vAId,
          vBId,
          otherSpaces,
          verticesMap
        })
      : false;

    // Descartar muros duplicados apilados exclusivamente sobre esta arista del ambiente
    for (const dup of exactDuplicates) {
      if (!sharedWithNeighbor) {
        duplicateExclusiveWallIdsToDrop.add(dup.id);
        needsCloneOrRebuild = true;
      }
    }

    if (primary) {
      const isExclusiveExact =
        primary.isExact && !sharedWithNeighbor && !exclusiveExactWallIds.has(primary.wall.id);

      if (isExclusiveExact) {
        exclusiveExactWallIds.add(primary.wall.id);
        // Si el muro exacto usa vértices distintos (mismas coords) a los del polígono, reasignarlos limpiamente
        if (
          !(
            (primary.wall.startVertexId === vAId && primary.wall.endVertexId === vBId) ||
            (primary.wall.startVertexId === vBId && primary.wall.endVertexId === vAId)
          )
        ) {
          needsCloneOrRebuild = true;
        }
      } else {
        needsCloneOrRebuild = true;
      }

      edgePlans.push({ vAId, vBId, cover: primary, isExclusiveExact });
    } else {
      needsCloneOrRebuild = true;
      edgePlans.push({ vAId, vBId, cover: null, isExclusiveExact: false });
    }
  }

  // Determinar vértices compartidos con otros espacios o con cualquier muro que permanecerá estático
  const remainingExternalWalls = workingProject.walls.filter(
    (w) => !exclusiveExactWallIds.has(w.id) && !duplicateExclusiveWallIdsToDrop.has(w.id)
  );
  const sharedVertexIds = new Set<string>();

  for (const vId of bVerts) {
    if (otherSpaces.some((s) => s.boundaryVertexIds.includes(vId))) {
      sharedVertexIds.add(vId);
    } else if (remainingExternalWalls.some((w) => w.startVertexId === vId || w.endVertexId === vId)) {
      sharedVertexIds.add(vId);
    }
  }

  // Fast-path: espacio completamente independiente sin duplicados ni subsegmentos
  if (!needsCloneOrRebuild && sharedVertexIds.size === 0) {
    return { project: workingProject, clonedWallMappings: new Map() };
  }

  // Clonar vértices compartidos
  const vertexCloneMap = new Map<string, string>();
  const newVertices = [...workingProject.vertices];

  for (const vId of sharedVertexIds) {
    const origV = verticesMap.get(vId);
    if (origV) {
      const clonedId = generateId('v-detach');
      newVertices.push({ id: clonedId, x: origV.x, y: origV.y });
      vertexCloneMap.set(vId, clonedId);
    }
  }

  const mapVertex = (vId: string): string => vertexCloneMap.get(vId) ?? vId;

  const newWalls = workingProject.walls.filter((w) => !duplicateExclusiveWallIdsToDrop.has(w.id));
  const newOpenings = workingProject.openings.filter((op) => !duplicateExclusiveWallIdsToDrop.has(op.wallId));
  const updatedSpaceWallIds: string[] = [];
  const clonedWallMappings = new Map<string, ClonedWallMapping>();

  for (const plan of edgePlans) {
    const mappedA = mapVertex(plan.vAId);
    const mappedB = mapVertex(plan.vBId);

    if (plan.cover && plan.isExclusiveExact) {
      const w = plan.cover.wall;
      const sameDir = plan.cover.tA <= plan.cover.tB;
      const nextStartId = sameDir ? mappedA : mappedB;
      const nextEndId = sameDir ? mappedB : mappedA;
      if (nextStartId !== w.startVertexId || nextEndId !== w.endVertexId) {
        const idx = newWalls.findIndex((item) => item.id === w.id);
        if (idx !== -1) {
          newWalls[idx] = { ...w, startVertexId: nextStartId, endVertexId: nextEndId };
        }
      }
      updatedSpaceWallIds.push(w.id);
      continue;
    }

    // Muro compartido con un vecino: el original (junto con sus aberturas) permanece
    // en el ambiente vecino y se crea un muro limpio desacoplado de longitud EXACTA
    // igual a la arista (mappedA -> mappedB), sin clonar puertas/ventanas compartidas
    const sourceWall = plan.cover?.wall;
    const clonedWallId = generateId('w-detach');

    if (sourceWall && plan.cover) {
      const isExactSameDir = plan.cover.isExact && plan.cover.tA <= plan.cover.tB;
      const isExactReverseDir = plan.cover.isExact && plan.cover.tA > plan.cover.tB;

      const startId = isExactReverseDir ? mappedB : mappedA;
      const endId = isExactReverseDir ? mappedA : mappedB;

      const clonedWall: Wall = {
        ...sourceWall,
        id: clonedWallId,
        startVertexId: startId,
        endVertexId: endId
      };
      newWalls.push(clonedWall);
      updatedSpaceWallIds.push(clonedWallId);

      const segMin = Math.min(plan.cover.tA, plan.cover.tB);
      const segMax = Math.max(plan.cover.tA, plan.cover.tB);
      const reversed = plan.cover.isExact ? false : plan.cover.tA > plan.cover.tB;

      clonedWallMappings.set(sourceWall.id, {
        newWallId: clonedWallId,
        tStart: segMin,
        tEnd: segMax,
        reversed: !isExactSameDir && !isExactReverseDir ? reversed : false
      });
    } else {
      // Fallback defensivo: arista sin muro cubriente previo
      const fallbackWall: Wall = {
        id: clonedWallId,
        levelId: space.levelId,
        startVertexId: mappedA,
        endVertexId: mappedB,
        thickness: 0.15,
        height: space.ceilingHeight || 2.7
      };
      newWalls.push(fallbackWall);
      updatedSpaceWallIds.push(clonedWallId);
    }
  }

  const updatedBoundaryVertexIds = bVerts.map(mapVertex);

  const updatedSpaces: Space[] = workingProject.spaces
    .filter((s) => !duplicateSpaceIds.has(s.id))
    .map((s) => {
      if (s.id !== spaceId) return s;
      return {
        ...s,
        wallIds: updatedSpaceWallIds,
        boundaryVertexIds: updatedBoundaryVertexIds
      };
    });

  const originalVertexIds = new Set(project.vertices.map((v) => v.id));
  const referencedVertexIds = new Set<string>();
  for (const w of newWalls) {
    referencedVertexIds.add(w.startVertexId);
    referencedVertexIds.add(w.endVertexId);
  }
  for (const s of updatedSpaces) {
    for (const vid of s.boundaryVertexIds) {
      referencedVertexIds.add(vid);
    }
  }
  const cleanedVertices = newVertices.filter(
    (v) => originalVertexIds.has(v.id) || referencedVertexIds.has(v.id)
  );

  return {
    project: {
      ...workingProject,
      vertices: cleanedVertices,
      walls: newWalls,
      openings: newOpenings,
      spaces: updatedSpaces,
      meta: { ...workingProject.meta, updatedAt: Date.now() }
    },
    clonedWallMappings
  };
}

/**
 * Desacopla la envolvente de un espacio de cualquier muro o vértice compartido
 * con otros recintos antes de moverlo, clonando estrictamente las aristas
 * compartidas del recinto para no deformar vecinos ni generar tramos sobrantes.
 */
export function detachSpaceBoundary(
  spaceId: string,
  project: BuildingProject
): BuildingProject {
  return detachSpaceBoundaryInternal(spaceId, project).project;
}

/**
 * Traslada un espacio arquitectónico completo por un vector delta (dx, dy).
 * 1. Desacopla limpiamente muros/vértices compartidos en el origen.
 * 2. Traslada solidariamente vértices, bocas, tableros, waypoints y aleros.
 * 3. Fusiona automáticamente vértices y muros superpuestos en el destino
 *    para compartir paredes limpiamente sin generar muros extra.
 */
export function translateSpace(params: {
  spaceId: string;
  delta: Vector2D;
  project: BuildingProject;
}): BuildingProject {
  const { spaceId, delta, project } = params;

  if (Math.abs(delta.x) < 1e-4 && Math.abs(delta.y) < 1e-4) {
    return project;
  }

  // 1. Asegurar independencia topológica respecto a recintos adyacentes
  const { project: detachedProject, clonedWallMappings } = detachSpaceBoundaryInternal(spaceId, project);
  const targetSpace = detachedProject.spaces.find((s) => s.id === spaceId);
  if (!targetSpace) return detachedProject;

  const movedWallIdsSet = new Set(targetSpace.wallIds);
  const spaceWalls = detachedProject.walls.filter((w) => movedWallIdsSet.has(w.id));
  const spaceVertexIdsSet = new Set([
    ...targetSpace.boundaryVertexIds,
    ...spaceWalls.map((w) => w.startVertexId),
    ...spaceWalls.map((w) => w.endVertexId)
  ]);

  // 2. Determinar polígono previo y aplicar snap rígido de contacto pared-a-pared
  // para que si el ambiente aterriza tocando cara-con-cara una pared vecina (espesor
  // combinado <= ~18 cm), se alinee eje-con-eje sin deformarse ni dejar doble pared
  const initialVerticesMap = new Map(detachedProject.vertices.map((v) => [v.id, v]));
  const spacePolygon = resolveSpacePolygon(targetSpace, initialVerticesMap);
  const staticLevelWalls = detachedProject.walls.filter(
    (w) => w.levelId === targetSpace.levelId && !movedWallIdsSet.has(w.id)
  );
  const landingSnap = computeSpaceMoveRigidSnap({
    movingPoly: spacePolygon,
    movingWallThicknessM: resolveSpaceWallThicknessM(targetSpace, spaceWalls),
    rawDelta: delta,
    staticWalls: staticLevelWalls,
    verticesMap: initialVerticesMap,
    edgeSnapToleranceM: 0.08,
    cornerSnapToleranceM: 0.10,
    useWallContactTolerance: true,
    allowFreeCornerSnap: false
  });
  const effectiveDelta = landingSnap.snappedDelta;

  // 3. Mapear y trasladar los vértices del espacio
  const updatedVertices = detachedProject.vertices.map((v) => {
    if (spaceVertexIdsSet.has(v.id)) {
      return {
        ...v,
        x: roundM(v.x + effectiveDelta.x),
        y: roundM(v.y + effectiveDelta.y)
      };
    }
    return v;
  });

  const movedElementIds = new Set<string>();

  const rebindClonedWall = <T extends { wallId?: string | null; wallOffset?: number }>(node: T): T => {
    if (!node.wallId) return node;
    const mapping = clonedWallMappings.get(node.wallId);
    if (!mapping) return node;
    let nextOffset = node.wallOffset;
    if (typeof node.wallOffset === 'number' && mapping.tEnd > mapping.tStart) {
      const segLen = mapping.tEnd - mapping.tStart;
      nextOffset = mapping.reversed
        ? roundM(Math.max(0, Math.min(segLen, mapping.tEnd - node.wallOffset)))
        : roundM(Math.max(0, Math.min(segLen, node.wallOffset - mapping.tStart)));
    }
    return {
      ...node,
      wallId: mapping.newWallId,
      wallOffset: nextOffset
    };
  };

  // 4. Trasladar elementos eléctricos contenidos o asociados al espacio (exclusivamente del mismo nivel)
  const updatedElectricalElements = detachedProject.electricalElements.map((el) => {
    const isSameLevel = !el.levelId || el.levelId === targetSpace.levelId;
    const isInside =
      el.spaceId === spaceId ||
      (isSameLevel && spacePolygon.length >= 3 && isPointInPolygon({ x: el.x, y: el.y }, spacePolygon));

    if (isInside) {
      movedElementIds.add(el.id);
      return rebindClonedWall({
        ...el,
        x: roundM(el.x + effectiveDelta.x),
        y: roundM(el.y + effectiveDelta.y),
        spaceId
      });
    }
    return el;
  });

  // 5. Trasladar tableros eléctricos contenidos o asociados al espacio (exclusivamente del mismo nivel)
  const updatedPanels = detachedProject.panels.map((panel) => {
    const isSameLevel = !panel.levelId || panel.levelId === targetSpace.levelId;
    const isInside =
      panel.spaceId === spaceId ||
      (isSameLevel && spacePolygon.length >= 3 && isPointInPolygon({ x: panel.x, y: panel.y }, spacePolygon));

    if (isInside) {
      movedElementIds.add(panel.id);
      return rebindClonedWall({
        ...panel,
        x: roundM(panel.x + effectiveDelta.x),
        y: roundM(panel.y + effectiveDelta.y),
        spaceId
      });
    }
    return panel;
  });

  // 6. Trasladar waypoints de conductos que conectan elementos que se movieron juntos
  const updatedConduits = detachedProject.conduits.map((c) => {
    if (
      c.waypoints &&
      c.waypoints.length > 0 &&
      movedElementIds.has(c.fromElementId) &&
      movedElementIds.has(c.toElementId)
    ) {
      return {
        ...c,
        waypoints: c.waypoints.map((wp) => ({
          ...wp,
          x: roundM(wp.x + effectiveDelta.x),
          y: roundM(wp.y + effectiveDelta.y)
        }))
      };
    }
    return c;
  });

  // 7. Trasladar línea de proyección de techo / alero si existe
  let updatedSpaces = detachedProject.spaces;
  if (targetSpace.ceilingProjection?.projectionLine) {
    const [p1, p2] = targetSpace.ceilingProjection.projectionLine;
    const updatedProjectionLine: [Vector2D, Vector2D] = [
      { x: roundM(p1.x + effectiveDelta.x), y: roundM(p1.y + effectiveDelta.y) },
      { x: roundM(p2.x + effectiveDelta.x), y: roundM(p2.y + effectiveDelta.y) }
    ];
    updatedSpaces = updatedSpaces.map((s) =>
      s.id === spaceId
        ? {
            ...s,
            ceilingProjection: {
              ...s.ceilingProjection!,
              projectionLine: updatedProjectionLine
            }
          }
        : s
    );
  }

  const translatedProject: BuildingProject = {
    ...detachedProject,
    vertices: updatedVertices,
    spaces: updatedSpaces,
    electricalElements: updatedElectricalElements,
    panels: updatedPanels,
    conduits: updatedConduits,
    meta: { ...detachedProject.meta, updatedAt: Date.now() }
  };

  // 8. Fusión topológica automática en destino: soldar vértices, partir empalmes en T
  // y fusionar muros colineales superpuestos en un único muro compartido sin paredes extra
  const weldedProject = weldAndMergeMovedSpace({
    project: translatedProject,
    movedWallIds: movedWallIdsSet,
    levelId: targetSpace.levelId
  });

  // 9. Limpiar cicatrices de empalmes en T abandonados (re-unificar muros colineales de grado 2)
  return mergeCollinearDegree2Walls({
    project: weldedProject,
    levelId: targetSpace.levelId
  });
}
