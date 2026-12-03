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
import { isWallSharedWithOtherSpaces } from './SpaceDeleteEngine';
import { weldAndMergeMovedSpace } from './WallMergeEngine';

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
  const exactMatches: Wall[] = [];
  for (const w of walls) {
    if (w.levelId !== levelId) continue;
    if (
      (w.startVertexId === vAId && w.endVertexId === vBId) ||
      (w.startVertexId === vBId && w.endVertexId === vAId)
    ) {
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
    const sameDir = primaryWall.startVertexId === vAId;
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

  const ptA = verticesMap.get(vAId);
  const ptB = verticesMap.get(vBId);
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
  const space = project.spaces.find((s) => s.id === spaceId);
  if (!space) return emptyResult;

  const otherSpaces = project.spaces.filter((s) => s.id !== spaceId);
  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const preferredWallIds = new Set(space.wallIds);

  // Recorrer estrictamente las aristas del polígono perimetral del ambiente
  // (evita clonar tramos largos de muros continuos en empalmes en T o duplicados)
  const bVerts = space.boundaryVertexIds.filter((id) => verticesMap.has(id));
  if (bVerts.length < 3) {
    return emptyResult;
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
  let needsCloneOrRebuild = false;

  for (let i = 0; i < bVerts.length; i++) {
    const vAId = bVerts[i];
    const vBId = bVerts[(i + 1) % bVerts.length];
    if (vAId === vBId) continue;

    const { primary, exactDuplicates } = findCoveringWallForEdge(
      vAId,
      vBId,
      space.levelId,
      project.walls,
      verticesMap,
      preferredWallIds
    );

    // Descartar muros duplicados apilados exclusivamente sobre esta arista del ambiente
    for (const dup of exactDuplicates) {
      if (!isWallSharedWithOtherSpaces(dup, otherSpaces)) {
        duplicateExclusiveWallIdsToDrop.add(dup.id);
        needsCloneOrRebuild = true;
      }
    }

    if (primary) {
      const sharedWithNeighbor = isWallSharedWithOtherSpaces(primary.wall, otherSpaces);
      const isExclusiveExact =
        primary.isExact && !sharedWithNeighbor && !exclusiveExactWallIds.has(primary.wall.id);

      if (isExclusiveExact) {
        exclusiveExactWallIds.add(primary.wall.id);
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
  const remainingExternalWalls = project.walls.filter(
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
    return emptyResult;
  }

  // Clonar vértices compartidos
  const vertexCloneMap = new Map<string, string>();
  const newVertices = [...project.vertices];

  for (const vId of sharedVertexIds) {
    const origV = verticesMap.get(vId);
    if (origV) {
      const clonedId = generateId('v-detach');
      newVertices.push({ id: clonedId, x: origV.x, y: origV.y });
      vertexCloneMap.set(vId, clonedId);
    }
  }

  const mapVertex = (vId: string): string => vertexCloneMap.get(vId) ?? vId;

  const newWalls = project.walls.filter((w) => !duplicateExclusiveWallIdsToDrop.has(w.id));
  const newOpenings = project.openings.filter((op) => !duplicateExclusiveWallIdsToDrop.has(op.wallId));
  const updatedSpaceWallIds: string[] = [];
  const clonedWallMappings = new Map<string, ClonedWallMapping>();

  for (const plan of edgePlans) {
    const mappedA = mapVertex(plan.vAId);
    const mappedB = mapVertex(plan.vBId);

    if (plan.cover && plan.isExclusiveExact) {
      const w = plan.cover.wall;
      const mappedStart = mapVertex(w.startVertexId);
      const mappedEnd = mapVertex(w.endVertexId);
      if (mappedStart !== w.startVertexId || mappedEnd !== w.endVertexId) {
        const idx = newWalls.findIndex((item) => item.id === w.id);
        if (idx !== -1) {
          newWalls[idx] = { ...w, startVertexId: mappedStart, endVertexId: mappedEnd };
        }
      }
      updatedSpaceWallIds.push(w.id);
      continue;
    }

    // Muro compartido o subsegmento de un muro continuo más largo: crear un muro desacoplado
    // de longitud EXACTA igual a la arista (mappedA -> mappedB), sin tramos sobrantes
    const sourceWall = plan.cover?.wall;
    const clonedWallId = generateId('w-detach');

    if (sourceWall && plan.cover) {
      const isExactSameDir = plan.cover.isExact && sourceWall.startVertexId === plan.vAId;
      const isExactReverseDir = plan.cover.isExact && sourceWall.startVertexId === plan.vBId;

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

      // Clonar únicamente aberturas que caen dentro de la arista desacoplada
      const openingsOnWall = project.openings.filter((op) => op.wallId === sourceWall.id);
      for (const op of openingsOnWall) {
        if (plan.cover.isExact) {
          newOpenings.push({
            ...op,
            id: generateId('op-detach'),
            wallId: clonedWallId
          });
        } else {
          const opMid = op.distanceAlongWall + op.width / 2;
          if (opMid >= segMin - 0.02 && opMid <= segMax + 0.02) {
            const segLen = Math.max(0.05, segMax - segMin);
            const relDist = reversed
              ? Math.max(0, segLen - (op.distanceAlongWall - segMin) - op.width)
              : Math.max(0, op.distanceAlongWall - segMin);
            newOpenings.push({
              ...op,
              id: generateId('op-detach'),
              wallId: clonedWallId,
              distanceAlongWall: roundM(relDist)
            });
          }
        }
      }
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

  const updatedSpaces: Space[] = project.spaces.map((s) => {
    if (s.id !== spaceId) return s;
    return {
      ...s,
      wallIds: updatedSpaceWallIds,
      boundaryVertexIds: updatedBoundaryVertexIds
    };
  });

  return {
    project: {
      ...project,
      vertices: newVertices,
      walls: newWalls,
      openings: newOpenings,
      spaces: updatedSpaces,
      meta: { ...project.meta, updatedAt: Date.now() }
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

  // 2. Mapear y trasladar los vértices del espacio
  const updatedVertices = detachedProject.vertices.map((v) => {
    if (spaceVertexIdsSet.has(v.id)) {
      return {
        ...v,
        x: roundM(v.x + delta.x),
        y: roundM(v.y + delta.y)
      };
    }
    return v;
  });

  // 3. Determinar polígono previo a la traslación para detectar elementos contenidos
  const initialVerticesMap = new Map(detachedProject.vertices.map((v) => [v.id, v]));
  const spacePolygon = resolveSpacePolygon(targetSpace, initialVerticesMap);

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
        x: roundM(el.x + delta.x),
        y: roundM(el.y + delta.y),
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
        x: roundM(panel.x + delta.x),
        y: roundM(panel.y + delta.y),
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
          x: roundM(wp.x + delta.x),
          y: roundM(wp.y + delta.y)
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
      { x: roundM(p1.x + delta.x), y: roundM(p1.y + delta.y) },
      { x: roundM(p2.x + delta.x), y: roundM(p2.y + delta.y) }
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
  return weldAndMergeMovedSpace({
    project: translatedProject,
    movedWallIds: movedWallIdsSet,
    levelId: targetSpace.levelId
  });
}
