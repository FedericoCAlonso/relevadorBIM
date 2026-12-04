/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: SchematicBuilder.ts
 * Responsabilidad Única (SRP):
 * Motor puro para generación de plantas esquemáticas por precisión incremental:
 * 1. Resuelve la topología en árbol de ambientes rectangulares conectados
 *    (luces interiores exactas + muro compartido sin duplicados).
 * 2. Construye un grafo planar limpio de vértices y muros subdivididos en T.
 * 3. Inserta aberturas de paso automáticas sobre muros compartidos.
 * 4. Siembra bocas eléctricas rápidas (techo, pared y tablero).
 * 5. Opcionalmente genera canalizaciones presuntas listas para cotizar.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../architecture/BuildingProject';
import type { Space, SpaceCategory } from '../architecture/Space';
import { findEnclosedCycles, isPointInPolygon, resolveSpacePolygon } from '../architecture/Space';
import type { Vector2D, Wall, WallVertex } from '../architecture/Wall';
import { getWallLength, getWallVector } from '../architecture/Wall';
import type { Opening } from '../architecture/Opening';
import { weldAndMergeMovedSpace } from '../architecture/WallMergeEngine';
import type {
  ElectricalElement,
  Panel
} from '../electrical/ElectricalModel';
import { generateNextUniqueLabelInCircuit } from '../electrical/calculations';
import { AEA_CALCULATION_CONSTANTS } from '../electrical/electricalStandards';
import { generatePresumedConduits } from '../electrical/presumedConduitGenerator';
import {
  ARCHITECTURAL_SPACE_CONFIG,
  ARCHITECTURAL_WALL_CONFIG,
  SCHEMATIC_BUILDER_DEFAULTS,
  SCHEMATIC_QUICK_OUTLET_OPTIONS,
  type SchematicAlignment,
  type SchematicAttachSide
} from '../../config/architecturalConfig';

export interface SchematicQuickOutletItem {
  symbolId: string;
  count: number;
}

export interface SchematicRoomDraft {
  id: string;
  name: string;
  category: SpaceCategory;
  /** Ancho interior (luz libre en eje X) en metros */
  widthM: number;
  /** Largo interior (luz libre en eje Y) en metros */
  lengthM: number;
  wallThicknessM?: number;
  ceilingHeightM?: number;
  parentRoomId: string | null;
  attachSide: SchematicAttachSide;
  alignment: SchematicAlignment;
  offsetM: number;
  addDoor?: boolean;
  quickOutlets?: SchematicQuickOutletItem[];
}

export interface SharedEdgeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  orientation: 'horizontal' | 'vertical';
  lengthM: number;
}

export interface SolvedSchematicRoom {
  draftId: string;
  name: string;
  category: SpaceCategory;
  /** Rectángulo sobre ejes medios de muro (en coordenadas de mundo, Y crece hacia abajo) */
  x: number;
  y: number;
  axisWidthM: number;
  axisLengthM: number;
  /** Luces interiores libres declaradas por el usuario */
  innerWidthM: number;
  innerLengthM: number;
  wallThicknessM: number;
  ceilingHeightM: number;
  parentRoomId: string | null;
  attachSide: SchematicAttachSide;
  addDoor: boolean;
  sharedSegmentWithParent: SharedEdgeSegment | null;
  quickOutlets: SchematicQuickOutletItem[];
}

export interface SchematicOverlapPair {
  roomAId: string;
  roomBId: string;
  roomAName: string;
  roomBName: string;
  overlapAreaM2: number;
}

export interface SolvedSchematicLayout {
  rooms: SolvedSchematicRoom[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  totalInnerAreaM2: number;
  totalQuickOutletsCount: number;
  overlaps: SchematicOverlapPair[];
}

export interface MaterializeSchematicParams {
  project: BuildingProject;
  levelId?: string;
  drafts: ReadonlyArray<SchematicRoomDraft>;
  anchorOffset?: Vector2D;
  generatePresumedConduits?: boolean;
  idPrefix?: string;
}

export interface MaterializeSchematicResult {
  project: BuildingProject;
  spacesCreated: number;
  outletsCreated: number;
  conduitsCreated: number;
}

function roundM(val: number): number {
  return Number(val.toFixed(3));
}

function clampDim(val: number): number {
  if (!Number.isFinite(val)) return SCHEMATIC_BUILDER_DEFAULTS.MIN_ROOM_DIM_M;
  return roundM(
    Math.min(
      SCHEMATIC_BUILDER_DEFAULTS.MAX_ROOM_DIM_M,
      Math.max(SCHEMATIC_BUILDER_DEFAULTS.MIN_ROOM_DIM_M, val)
    )
  );
}

function computeAlignedCoord(
  parentStart: number,
  parentSpan: number,
  childSpan: number,
  alignment: SchematicAlignment,
  offsetM: number
): number {
  if (alignment === 'center') {
    return roundM(parentStart + (parentSpan - childSpan) / 2 + offsetM);
  }
  if (alignment === 'end') {
    return roundM(parentStart + parentSpan - childSpan + offsetM);
  }
  return roundM(parentStart + offsetM);
}

/**
 * Resuelve la disposición geométrica 2D de una lista de ambientes rectangulares
 * conectados en árbol (sin ciclos) respetando luces interiores exactas.
 */
export function solveSchematicLayout(
  drafts: ReadonlyArray<SchematicRoomDraft>,
  anchorOffset: Vector2D = { x: 0, y: 0 }
): SolvedSchematicLayout {
  if (drafts.length === 0) {
    return {
      rooms: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      totalInnerAreaM2: 0,
      totalQuickOutletsCount: 0,
      overlaps: []
    };
  }

  const solvedById = new Map<string, SolvedSchematicRoom>();
  const pending = new Set(drafts.map((d) => d.id));
  const draftsById = new Map(drafts.map((d) => [d.id, d]));

  let currentRootMaxX = anchorOffset.x;

  const placeRoom = (draft: SchematicRoomDraft, parent: SolvedSchematicRoom | null) => {
    const innerWidthM = clampDim(draft.widthM);
    const innerLengthM = clampDim(draft.lengthM);
    const wallThicknessM =
      draft.wallThicknessM && draft.wallThicknessM > 0
        ? roundM(draft.wallThicknessM)
        : ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M;
    const ceilingHeightM =
      draft.ceilingHeightM && draft.ceilingHeightM > 0
        ? roundM(draft.ceilingHeightM)
        : ARCHITECTURAL_SPACE_CONFIG.DEFAULT_CEILING_HEIGHT_M;

    const axisWidthM = roundM(innerWidthM + wallThicknessM);
    const axisLengthM = roundM(innerLengthM + wallThicknessM);
    const offsetM = Number.isFinite(draft.offsetM) ? roundM(draft.offsetM) : 0;

    let x = roundM(anchorOffset.x);
    let y = roundM(anchorOffset.y);
    let sharedSegmentWithParent: SharedEdgeSegment | null = null;

    if (!parent) {
      if (solvedById.size > 0) {
        x = roundM(currentRootMaxX + SCHEMATIC_BUILDER_DEFAULTS.ROOT_GAP_X_M);
      }
      y = roundM(anchorOffset.y);
    } else {
      switch (draft.attachSide) {
        case 'east': {
          x = roundM(parent.x + parent.axisWidthM);
          y = computeAlignedCoord(parent.y, parent.axisLengthM, axisLengthM, draft.alignment, offsetM);
          const overlapStart = Math.max(parent.y, y);
          const overlapEnd = Math.min(parent.y + parent.axisLengthM, y + axisLengthM);
          if (overlapEnd - overlapStart > 0.05) {
            sharedSegmentWithParent = {
              x1: x,
              y1: roundM(overlapStart),
              x2: x,
              y2: roundM(overlapEnd),
              orientation: 'vertical',
              lengthM: roundM(overlapEnd - overlapStart)
            };
          }
          break;
        }
        case 'west': {
          x = roundM(parent.x - axisWidthM);
          y = computeAlignedCoord(parent.y, parent.axisLengthM, axisLengthM, draft.alignment, offsetM);
          const overlapStart = Math.max(parent.y, y);
          const overlapEnd = Math.min(parent.y + parent.axisLengthM, y + axisLengthM);
          if (overlapEnd - overlapStart > 0.05) {
            sharedSegmentWithParent = {
              x1: parent.x,
              y1: roundM(overlapStart),
              x2: parent.x,
              y2: roundM(overlapEnd),
              orientation: 'vertical',
              lengthM: roundM(overlapEnd - overlapStart)
            };
          }
          break;
        }
        case 'north': {
          x = computeAlignedCoord(parent.x, parent.axisWidthM, axisWidthM, draft.alignment, offsetM);
          y = roundM(parent.y - axisLengthM);
          const overlapStart = Math.max(parent.x, x);
          const overlapEnd = Math.min(parent.x + parent.axisWidthM, x + axisWidthM);
          if (overlapEnd - overlapStart > 0.05) {
            sharedSegmentWithParent = {
              x1: roundM(overlapStart),
              y1: parent.y,
              x2: roundM(overlapEnd),
              y2: parent.y,
              orientation: 'horizontal',
              lengthM: roundM(overlapEnd - overlapStart)
            };
          }
          break;
        }
        case 'south': {
          x = computeAlignedCoord(parent.x, parent.axisWidthM, axisWidthM, draft.alignment, offsetM);
          y = roundM(parent.y + parent.axisLengthM);
          const overlapStart = Math.max(parent.x, x);
          const overlapEnd = Math.min(parent.x + parent.axisWidthM, x + axisWidthM);
          if (overlapEnd - overlapStart > 0.05) {
            sharedSegmentWithParent = {
              x1: roundM(overlapStart),
              y1: y,
              x2: roundM(overlapEnd),
              y2: y,
              orientation: 'horizontal',
              lengthM: roundM(overlapEnd - overlapStart)
            };
          }
          break;
        }
      }
    }

    const solved: SolvedSchematicRoom = {
      draftId: draft.id,
      name: draft.name.trim() || 'Ambiente',
      category: draft.category,
      x,
      y,
      axisWidthM,
      axisLengthM,
      innerWidthM,
      innerLengthM,
      wallThicknessM,
      ceilingHeightM,
      parentRoomId: parent ? parent.draftId : null,
      attachSide: draft.attachSide,
      addDoor: Boolean(draft.addDoor && parent),
      sharedSegmentWithParent,
      quickOutlets: (draft.quickOutlets || []).filter((o) => o.count > 0)
    };

    solvedById.set(draft.id, solved);
    pending.delete(draft.id);
    currentRootMaxX = Math.max(currentRootMaxX, x + axisWidthM);
  };

  // Resolución iterativa topológica: coloca raíces primero y luego hijos cuyos padres ya existan.
  // Si queda un ciclo o referencia inválida, rompe colocando el primer pendiente como raíz.
  let guard = drafts.length + 2;
  while (pending.size > 0 && guard > 0) {
    guard -= 1;
    let progressed = false;

    for (const draft of drafts) {
      if (!pending.has(draft.id)) continue;
      const parentId = draft.parentRoomId;
      if (!parentId || !draftsById.has(parentId) || parentId === draft.id) {
        placeRoom(draft, null);
        progressed = true;
      } else if (solvedById.has(parentId)) {
        placeRoom(draft, solvedById.get(parentId)!);
        progressed = true;
      }
    }

    if (!progressed && pending.size > 0) {
      const firstId = pending.values().next().value as string;
      const forcedDraft = draftsById.get(firstId);
      if (forcedDraft) {
        placeRoom(forcedDraft, null);
      } else {
        pending.delete(firstId);
      }
    }
  }

  const rooms = drafts
    .map((d) => solvedById.get(d.id))
    .filter((r): r is SolvedSchematicRoom => Boolean(r));

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let totalInnerAreaM2 = 0;
  let totalQuickOutletsCount = 0;

  for (const r of rooms) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.axisWidthM);
    maxY = Math.max(maxY, r.y + r.axisLengthM);
    totalInnerAreaM2 += r.innerWidthM * r.innerLengthM;
    for (const q of r.quickOutlets) {
      totalQuickOutletsCount += q.count;
    }
  }

  const overlaps: SchematicOverlapPair[] = [];
  for (let i = 0; i < rooms.length; i++) {
    const a = rooms[i];
    for (let j = i + 1; j < rooms.length; j++) {
      const b = rooms[j];
      const ox = Math.min(a.x + a.axisWidthM, b.x + b.axisWidthM) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.axisLengthM, b.y + b.axisLengthM) - Math.max(a.y, b.y);
      if (ox > 0.05 && oy > 0.05) {
        const area = Number((ox * oy).toFixed(2));
        if (area > 0.05) {
          overlaps.push({
            roomAId: a.draftId,
            roomBId: b.draftId,
            roomAName: a.name,
            roomBName: b.name,
            overlapAreaM2: area
          });
        }
      }
    }
  }

  return {
    rooms,
    bounds: {
      minX: Number.isFinite(minX) ? roundM(minX) : 0,
      minY: Number.isFinite(minY) ? roundM(minY) : 0,
      maxX: Number.isFinite(maxX) ? roundM(maxX) : 0,
      maxY: Number.isFinite(maxY) ? roundM(maxY) : 0
    },
    totalInnerAreaM2: Number(totalInnerAreaM2.toFixed(2)),
    totalQuickOutletsCount,
    overlaps
  };
}

const PREFERRED_AUTO_ATTACH_SIDES: readonly SchematicAttachSide[] = [
  'east',
  'south',
  'west',
  'north'
];

/**
 * Selecciona automáticamente el primer lado cardinal libre (sin superposición
 * con ambientes ya cargados) para apoyar un nuevo ambiente sobre `parentRoomId`.
 * Si todos los lados se superponen, devuelve el de menor área de solape.
 */
export function pickBestAttachSideForNewRoom(params: {
  drafts: ReadonlyArray<SchematicRoomDraft>;
  parentRoomId: string;
  widthM: number;
  lengthM: number;
  wallThicknessM?: number;
  alignment?: SchematicAlignment;
  offsetM?: number;
}): SchematicAttachSide {
  const {
    drafts,
    parentRoomId,
    widthM,
    lengthM,
    wallThicknessM,
    alignment = 'start',
    offsetM = 0
  } = params;

  const probeId = '__probe-side__';
  let bestSide: SchematicAttachSide = PREFERRED_AUTO_ATTACH_SIDES[0];
  let minOverlapArea = Infinity;

  for (const side of PREFERRED_AUTO_ATTACH_SIDES) {
    const probeDraft: SchematicRoomDraft = {
      id: probeId,
      name: probeId,
      category: 'living',
      widthM,
      lengthM,
      wallThicknessM,
      parentRoomId,
      attachSide: side,
      alignment,
      offsetM
    };
    const solved = solveSchematicLayout([...drafts, probeDraft]);
    const probeOverlaps = solved.overlaps.filter(
      (o) => o.roomAId === probeId || o.roomBId === probeId
    );
    if (probeOverlaps.length === 0) {
      return side;
    }
    const totalArea = probeOverlaps.reduce((acc, o) => acc + o.overlapAreaM2, 0);
    if (totalArea < minOverlapArea) {
      minOverlapArea = totalArea;
      bestSide = side;
    }
  }

  return bestSide;
}

interface RawOrthoSegment {
  orientation: 'horizontal' | 'vertical';
  fixedCoord: number; // y para horizontal, x para vertical
  start: number;
  end: number;
  thickness: number;
  height: number;
}

function buildCleanPlanarWallGraph(
  rooms: ReadonlyArray<SolvedSchematicRoom>,
  levelId: string,
  idPrefix: string
): { vertices: WallVertex[]; walls: Wall[] } {
  const rawSegments: RawOrthoSegment[] = [];
  const xCoords = new Set<number>();
  const yCoords = new Set<number>();

  for (const r of rooms) {
    const x1 = roundM(r.x);
    const x2 = roundM(r.x + r.axisWidthM);
    const y1 = roundM(r.y);
    const y2 = roundM(r.y + r.axisLengthM);

    xCoords.add(x1);
    xCoords.add(x2);
    yCoords.add(y1);
    yCoords.add(y2);

    rawSegments.push(
      { orientation: 'horizontal', fixedCoord: y1, start: x1, end: x2, thickness: r.wallThicknessM, height: r.ceilingHeightM },
      { orientation: 'horizontal', fixedCoord: y2, start: x1, end: x2, thickness: r.wallThicknessM, height: r.ceilingHeightM },
      { orientation: 'vertical', fixedCoord: x1, start: y1, end: y2, thickness: r.wallThicknessM, height: r.ceilingHeightM },
      { orientation: 'vertical', fixedCoord: x2, start: y1, end: y2, thickness: r.wallThicknessM, height: r.ceilingHeightM }
    );
  }

  const sortedXs = Array.from(xCoords).sort((a, b) => a - b);
  const sortedYs = Array.from(yCoords).sort((a, b) => a - b);

  const vertexKey = (x: number, y: number) => `${roundM(x).toFixed(3)},${roundM(y).toFixed(3)}`;
  const verticesByKey = new Map<string, WallVertex>();
  let vSeq = 0;

  const getOrCreateVertex = (x: number, y: number): WallVertex => {
    const rx = roundM(x);
    const ry = roundM(y);
    const k = vertexKey(rx, ry);
    const existing = verticesByKey.get(k);
    if (existing) return existing;
    vSeq += 1;
    const v: WallVertex = { id: `${idPrefix}-v-${vSeq}`, x: rx, y: ry };
    verticesByKey.set(k, v);
    return v;
  };

  const wallsByEdgeKey = new Map<string, Wall>();
  let wSeq = 0;

  for (const seg of rawSegments) {
    const splits = seg.orientation === 'horizontal' ? sortedXs : sortedYs;
    const cutPoints = splits.filter((c) => c >= seg.start - 0.002 && c <= seg.end + 0.002);

    for (let i = 0; i < cutPoints.length - 1; i++) {
      const a = cutPoints[i];
      const b = cutPoints[i + 1];
      if (b - a < 0.02) continue;

      const v1 =
        seg.orientation === 'horizontal'
          ? getOrCreateVertex(a, seg.fixedCoord)
          : getOrCreateVertex(seg.fixedCoord, a);
      const v2 =
        seg.orientation === 'horizontal'
          ? getOrCreateVertex(b, seg.fixedCoord)
          : getOrCreateVertex(seg.fixedCoord, b);

      const eKey = v1.id < v2.id ? `${v1.id}--${v2.id}` : `${v2.id}--${v1.id}`;
      const existingWall = wallsByEdgeKey.get(eKey);
      if (existingWall) {
        existingWall.thickness = Math.max(existingWall.thickness, seg.thickness);
        existingWall.height = Math.max(existingWall.height, seg.height);
        continue;
      }

      wSeq += 1;
      wallsByEdgeKey.set(eKey, {
        id: `${idPrefix}-w-${wSeq}`,
        levelId,
        startVertexId: v1.id,
        endVertexId: v2.id,
        thickness: seg.thickness,
        height: seg.height,
        justification: 'center'
      });
    }
  }

  return {
    vertices: Array.from(verticesByKey.values()),
    walls: Array.from(wallsByEdgeKey.values())
  };
}

function findWallContainingPoint(
  point: Vector2D,
  levelWalls: ReadonlyArray<Wall>,
  verticesMap: Map<string, WallVertex>
): { wall: Wall; distanceAlongWall: number; wallLength: number } | null {
  let best: { wall: Wall; distanceAlongWall: number; wallLength: number; perp: number } | null = null;

  for (const wall of levelWalls) {
    const v1 = verticesMap.get(wall.startVertexId);
    const v2 = verticesMap.get(wall.endVertexId);
    if (!v1 || !v2) continue;
    const len = getWallLength(wall, verticesMap);
    if (len < 0.05) continue;
    const vec = getWallVector(wall, verticesMap);
    const ux = vec.x / len;
    const uy = vec.y / len;
    const vx = point.x - v1.x;
    const vy = point.y - v1.y;
    const along = vx * ux + vy * uy;
    const perp = Math.abs(vx * -uy + vy * ux);

    if (perp <= 0.08 && along >= -0.02 && along <= len + 0.02) {
      if (!best || perp < best.perp) {
        best = { wall, distanceAlongWall: roundM(Math.max(0, Math.min(len, along))), wallLength: len, perp };
      }
    }
  }

  return best ? { wall: best.wall, distanceAlongWall: best.distanceAlongWall, wallLength: best.wallLength } : null;
}

/**
 * Calcula un desplazamiento automático en X para no superponer el nuevo esquema
 * si el nivel ya tiene muros dibujados previamente.
 */
export function computeAutoAnchorForLevel(
  project: BuildingProject,
  levelId: string
): Vector2D {
  const levelWalls = project.walls.filter((w) => w.levelId === levelId);
  if (levelWalls.length === 0) return { x: 0, y: 0 };

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  let maxX = -Infinity;
  let minY = Infinity;

  for (const w of levelWalls) {
    const v1 = verticesMap.get(w.startVertexId);
    const v2 = verticesMap.get(w.endVertexId);
    if (v1) {
      maxX = Math.max(maxX, v1.x);
      minY = Math.min(minY, v1.y);
    }
    if (v2) {
      maxX = Math.max(maxX, v2.x);
      minY = Math.min(minY, v2.y);
    }
  }

  if (!Number.isFinite(maxX) || !Number.isFinite(minY)) return { x: 0, y: 0 };
  return { x: roundM(maxX + SCHEMATIC_BUILDER_DEFAULTS.ROOT_GAP_X_M), y: roundM(minY) };
}

/**
 * Materializa la planilla de ambientes esquemáticos dentro de un BuildingProject:
 * crea muros unificados, ambientes cerrados, puertas de paso, bocas rápidas y
 * opcionalmente canalizaciones presuntas.
 */
export function materializeSchematicIntoProject(
  params: MaterializeSchematicParams
): MaterializeSchematicResult {
  const {
    project,
    levelId = project.activeLevelId,
    drafts,
    generatePresumedConduits: shouldGeneratePresumed = false,
    idPrefix = `sch-${Date.now().toString(36)}`
  } = params;

  if (drafts.length === 0) {
    return { project, spacesCreated: 0, outletsCreated: 0, conduitsCreated: 0 };
  }

  const anchorOffset = params.anchorOffset ?? computeAutoAnchorForLevel(project, levelId);
  const solved = solveSchematicLayout(drafts, anchorOffset);
  if (solved.rooms.length === 0) {
    return { project, spacesCreated: 0, outletsCreated: 0, conduitsCreated: 0 };
  }

  const hadExistingWalls = project.walls.some((w) => w.levelId === levelId);
  const graph = buildCleanPlanarWallGraph(solved.rooms, levelId, idPrefix);

  let nextProject: BuildingProject = {
    ...project,
    vertices: [...project.vertices, ...graph.vertices],
    walls: [...project.walls, ...graph.walls],
    meta: { ...project.meta, updatedAt: Date.now() }
  };

  if (hadExistingWalls) {
    nextProject = weldAndMergeMovedSpace({
      project: nextProject,
      movedWallIds: new Set(graph.walls.map((w) => w.id)),
      levelId
    });
  }

  // Detección planar en el nivel activo preservando ambientes de otros niveles y los existentes
  const otherLevelSpaces = nextProject.spaces.filter((s) => s.levelId !== levelId);
  const existingLevelSpaces = nextProject.spaces.filter((s) => s.levelId === levelId);
  const levelWalls = nextProject.walls.filter((w) => w.levelId === levelId);
  const cycles = findEnclosedCycles(levelWalls, nextProject.vertices);

  const verticesMap = new Map(nextProject.vertices.map((v) => [v.id, v]));
  const claimedExistingSpaceIds = new Set<string>();
  const claimedRoomDraftIds = new Set<string>();
  const spaceByDraftId = new Map<string, Space>();
  let spacesCreated = 0;

  const resolvedLevelSpaces: Space[] = cycles.map((cycle, idx) => {
    const cyclePoly = cycle.vertexIds
      .map((id) => verticesMap.get(id))
      .filter((v): v is WallVertex => Boolean(v));

    // 1. Verificar si corresponde a alguno de los ambientes recién generados por centroide
    const matchedRoom = solved.rooms.find((r) => {
      if (claimedRoomDraftIds.has(r.draftId)) return false;
      const center = {
        x: r.x + r.axisWidthM / 2,
        y: r.y + r.axisLengthM / 2
      };
      return cyclePoly.length >= 3 && isPointInPolygon(center, cyclePoly);
    });

    if (matchedRoom) {
      claimedRoomDraftIds.add(matchedRoom.draftId);
      spacesCreated += 1;
      const sp: Space = {
        id: `${idPrefix}-space-${spacesCreated}`,
        name: matchedRoom.name,
        category: matchedRoom.category,
        levelId,
        ceilingHeight: matchedRoom.ceilingHeightM,
        floorElevation: 0.0,
        boundaryVertexIds: cycle.vertexIds,
        wallIds: cycle.wallIds
      };
      spaceByDraftId.set(matchedRoom.draftId, sp);
      return sp;
    }

    // 2. Preservar ambientes existentes del nivel
    const existing = existingLevelSpaces.find(
      (s) =>
        !claimedExistingSpaceIds.has(s.id) &&
        s.boundaryVertexIds.length === cycle.vertexIds.length &&
        cycle.vertexIds.every((id) => s.boundaryVertexIds.includes(id))
    );
    if (existing) {
      claimedExistingSpaceIds.add(existing.id);
      return {
        ...existing,
        boundaryVertexIds: cycle.vertexIds,
        wallIds: cycle.wallIds
      };
    }

    return {
      id: `${idPrefix}-space-extra-${idx + 1}`,
      name: `Ambiente ${existingLevelSpaces.length + idx + 1}`,
      category: 'living',
      levelId,
      ceilingHeight: ARCHITECTURAL_SPACE_CONFIG.DEFAULT_CEILING_HEIGHT_M,
      floorElevation: 0.0,
      boundaryVertexIds: cycle.vertexIds,
      wallIds: cycle.wallIds
    };
  });

  // 3. Insertar puertas automáticas sobre muros compartidos entre padre e hijo
  const newOpenings: Opening[] = [];
  let doorSeq = 0;

  for (const room of solved.rooms) {
    if (!room.addDoor || !room.sharedSegmentWithParent) continue;
    const seg = room.sharedSegmentWithParent;
    if (seg.lengthM < SCHEMATIC_BUILDER_DEFAULTS.MIN_SHARED_EDGE_FOR_DOOR_M) continue;

    const midPt = { x: (seg.x1 + seg.x2) / 2, y: (seg.y1 + seg.y2) / 2 };
    const hit = findWallContainingPoint(midPt, levelWalls, verticesMap);
    if (!hit) continue;

    const doorWidth = Math.min(
      SCHEMATIC_BUILDER_DEFAULTS.DEFAULT_DOOR_WIDTH_M,
      roundM(hit.wallLength - 0.12)
    );
    if (doorWidth < 0.5) continue;

    doorSeq += 1;
    newOpenings.push({
      id: `${idPrefix}-door-${doorSeq}`,
      wallId: hit.wall.id,
      type: 'door',
      width: doorWidth,
      height: SCHEMATIC_BUILDER_DEFAULTS.DEFAULT_DOOR_HEIGHT_M,
      sill: 0,
      distanceAlongWall: roundM(
        Math.max(doorWidth / 2 + 0.05, Math.min(hit.wallLength - doorWidth / 2 - 0.05, hit.distanceAlongWall))
      ),
      swing: 'left_in'
    });
  }

  // 4. Sembrar bocas rápidas y tableros por ambiente
  const outletDefsById = new Map(SCHEMATIC_QUICK_OUTLET_OPTIONS.map((o) => [o.symbolId, o]));
  const newElements: ElectricalElement[] = [];
  const nextPanels: Panel[] = [...(nextProject.panels || [])];
  const allElementsSnapshot: ElectricalElement[] = [...nextProject.electricalElements];
  let outletSeq = 0;

  const findPreferredCircuitId = (preferredType: 'IUG' | 'TUG' | 'TUE' | null): string | null => {
    if (!preferredType) return null;
    const found = nextProject.circuits.find((c) => c.type === preferredType);
    return found ? found.id : null;
  };

  for (const room of solved.rooms) {
    if (room.quickOutlets.length === 0) continue;
    const space = spaceByDraftId.get(room.draftId);
    const spaceId = space?.id ?? 'espacio-principal';

    // Separar bocas de techo vs. pared/tablero
    const ceilingSymbols: string[] = [];
    const wallSymbols: string[] = [];

    for (const item of room.quickOutlets) {
      const def = outletDefsById.get(item.symbolId);
      const count = Math.max(0, Math.floor(item.count));
      for (let i = 0; i < count; i++) {
        if (def?.placement === 'ceiling') {
          ceilingSymbols.push(item.symbolId);
        } else {
          wallSymbols.push(item.symbolId);
        }
      }
    }

    // 4A. Bocas de techo en grilla centrada dentro del recinto
    if (ceilingSymbols.length > 0) {
      const cols = Math.ceil(Math.sqrt(ceilingSymbols.length));
      const rows = Math.ceil(ceilingSymbols.length / cols);
      const innerMinX = room.x + room.wallThicknessM / 2;
      const innerMinY = room.y + room.wallThicknessM / 2;

      ceilingSymbols.forEach((symbolId, idx) => {
        const def = outletDefsById.get(symbolId);
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = roundM(innerMinX + ((col + 0.5) / cols) * room.innerWidthM);
        const cy = roundM(innerMinY + ((row + 0.5) / rows) * room.innerLengthM);
        const circuitId = findPreferredCircuitId(def?.preferredCircuitType ?? 'IUG');
        const label = generateNextUniqueLabelInCircuit(
          def?.defaultPrefix ?? 'B',
          circuitId,
          allElementsSnapshot
        );

        outletSeq += 1;
        const el: ElectricalElement = {
          id: `${idPrefix}-el-${outletSeq}`,
          levelId,
          spaceId,
          x: cx,
          y: cy,
          heightZ: room.ceilingHeightM,
          symbolId,
          placement: 'ceiling',
          circuitId,
          label,
          status: 'proyectado',
          powerW: AEA_CALCULATION_CONSTANTS.DEFAULT_POWER_CENTRO_LUZ_W,
          phases: 1,
          attributes: []
        };
        newElements.push(el);
        allElementsSnapshot.push(el);
      });
    }

    // 4B. Bocas de pared y tableros repartidos sobre los muros perimetrales del recinto
    if (wallSymbols.length > 0) {
      const roomWallIds = space?.wallIds ?? [];
      const roomWalls = roomWallIds
        .map((id) => levelWalls.find((w) => w.id === id))
        .filter((w): w is Wall => Boolean(w));

      // Construir slots disponibles a lo largo del perímetro interior del ambiente
      const candidateSlots: Array<{
        x: number;
        y: number;
        wallId: string;
        wallOffset: number;
        rotation: number;
      }> = [];

      const poly = space ? resolveSpacePolygon(space, verticesMap) : [];

      for (const wall of roomWalls) {
        const v1 = verticesMap.get(wall.startVertexId);
        const v2 = verticesMap.get(wall.endVertexId);
        if (!v1 || !v2) continue;
        const len = getWallLength(wall, verticesMap);
        if (len < 0.6) continue;

        const vec = getWallVector(wall, verticesMap);
        const ux = vec.x / len;
        const uy = vec.y / len;
        const angleDeg = (Math.atan2(uy, ux) * 180) / Math.PI;

        // Normal apuntando hacia adentro del recinto
        let nx = -uy;
        let ny = ux;
        const midX = (v1.x + v2.x) / 2;
        const midY = (v1.y + v2.y) / 2;
        if (poly.length >= 3 && !isPointInPolygon({ x: midX + nx * 0.1, y: midY + ny * 0.1 }, poly)) {
          nx = -nx;
          ny = -ny;
        }

        const margin = Math.min(SCHEMATIC_BUILDER_DEFAULTS.WALL_OUTLET_EDGE_MARGIN_M, len * 0.25);
        const wallOpenings = [...nextProject.openings, ...newOpenings].filter((o) => o.wallId === wall.id);
        const slotsPerWall = Math.max(1, Math.min(3, Math.floor((len - margin * 2) / 0.9) + 1));

        for (let sIdx = 0; sIdx < slotsPerWall; sIdx++) {
          const frac = (sIdx + 1) / (slotsPerWall + 1);
          const distAlong = roundM(margin + frac * (len - margin * 2));

          // Evitar colisión con puertas en ese muro
          const hitsOpening = wallOpenings.some(
            (op) => Math.abs(op.distanceAlongWall - distAlong) < op.width / 2 + 0.18
          );
          if (hitsOpening) continue;

          const offsetInside = wall.thickness / 2;
          candidateSlots.push({
            x: roundM(v1.x + ux * distAlong + nx * offsetInside),
            y: roundM(v1.y + uy * distAlong + ny * offsetInside),
            wallId: wall.id,
            wallOffset: distAlong,
            rotation: Math.round(angleDeg)
          });
        }
      }

      wallSymbols.forEach((symbolId, idx) => {
        const def = outletDefsById.get(symbolId);
        const slot =
          candidateSlots.length > 0
            ? candidateSlots[idx % candidateSlots.length]
            : {
                x: roundM(room.x + room.wallThicknessM),
                y: roundM(room.y + room.wallThicknessM + 0.4 * (idx + 1)),
                wallId: '',
                wallOffset: 0,
                rotation: 0
              };

        if (def?.isPanel) {
          const unplacedPanel = nextPanels.find((p) => p.isPlaced === false);
          if (unplacedPanel) {
            const panelIdx = nextPanels.indexOf(unplacedPanel);
            nextPanels[panelIdx] = {
              ...unplacedPanel,
              levelId,
              spaceId,
              x: slot.x,
              y: slot.y,
              heightZ: def.defaultHeightZ,
              wallId: slot.wallId || null,
              wallOffset: slot.wallOffset,
              rotation: slot.rotation,
              symbolId,
              isPlaced: true
            };
          } else {
            outletSeq += 1;
            nextPanels.push({
              id: `${idPrefix}-panel-${outletSeq}`,
              name: nextPanels.length === 0 ? 'Tablero Principal (TP)' : `Tablero Seccional (TS${nextPanels.length})`,
              type: nextPanels.length === 0 ? 'principal' : 'seccional',
              levelId,
              spaceId,
              x: slot.x,
              y: slot.y,
              heightZ: def.defaultHeightZ,
              wallId: slot.wallId || null,
              wallOffset: slot.wallOffset,
              rotation: slot.rotation,
              symbolId,
              isPlaced: true,
              incomings: []
            });
          }
          return;
        }

        const circuitId = findPreferredCircuitId(def?.preferredCircuitType ?? null);
        const label = generateNextUniqueLabelInCircuit(
          def?.defaultPrefix ?? 'B',
          circuitId,
          allElementsSnapshot
        );
        const powerW = symbolId.includes('toma')
          ? AEA_CALCULATION_CONSTANTS.DEFAULT_POWER_TOMA_W
          : symbolId.includes('boca-pared')
          ? AEA_CALCULATION_CONSTANTS.DEFAULT_POWER_APLIQUE_W
          : 0;

        outletSeq += 1;
        const el: ElectricalElement = {
          id: `${idPrefix}-el-${outletSeq}`,
          levelId,
          spaceId,
          x: slot.x,
          y: slot.y,
          heightZ: def?.defaultHeightZ ?? 0.3,
          wallId: slot.wallId || null,
          wallOffset: slot.wallOffset,
          rotation: slot.rotation,
          symbolId,
          placement: 'wall',
          circuitId,
          label,
          status: 'proyectado',
          powerW,
          phases: 1,
          attributes: []
        };
        newElements.push(el);
        allElementsSnapshot.push(el);
      });
    }
  }

  nextProject = {
    ...nextProject,
    spaces: [...otherLevelSpaces, ...resolvedLevelSpaces],
    openings: [...nextProject.openings, ...newOpenings],
    electricalElements: [...nextProject.electricalElements, ...newElements],
    panels: nextPanels
  };

  let conduitsCreated = 0;
  if (shouldGeneratePresumed) {
    const presumedResult = generatePresumedConduits({
      project: nextProject,
      levelId,
      idPrefix: `${idPrefix}-cond`
    });
    if (presumedResult.newConduits.length > 0) {
      conduitsCreated = presumedResult.newConduits.length;
      nextProject = {
        ...nextProject,
        conduits: [...nextProject.conduits, ...presumedResult.newConduits]
      };
    }
  }

  return {
    project: nextProject,
    spacesCreated,
    outletsCreated: newElements.length,
    conduitsCreated
  };
}
