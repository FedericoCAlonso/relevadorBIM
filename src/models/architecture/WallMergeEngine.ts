/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: WallMergeEngine.ts
 * Responsabilidad Única (SRP):
 * Fusión topológica y geométrica de muros y vértices cuando un ambiente se
 * traslada sobre o junto a muros existentes del mismo nivel:
 * 1. Soldadura de vértices coincidentes y alineación de aristas colineales.
 * 2. Partición mutua en empalmes en T (muros estáticos y trasladados).
 * 3. Fusión de muros superpuestos en un único muro compartido migrando
 *    aberturas, bocas, tableros y rutas de alzado sin duplicaciones.
 * 4. Limpieza de vértices huérfanos y segmentos degenerados.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from './BuildingProject';
import type { Vector2D, Wall, WallVertex } from './Wall';
import type { Opening } from './Opening';
import { splitWallAtDistance } from './WallSplitEngine';

const VERTEX_WELD_TOLERANCE_M = 0.08;
const COLLINEAR_PERP_TOLERANCE_M = 0.06;
const COLLINEAR_CROSS_SIN_TOLERANCE = 0.035; // ~2°
const MIN_OVERLAP_LENGTH_M = 0.05;
const SPLIT_END_MARGIN_M = 0.04;
const SPLIT_PERP_TOLERANCE_M = 0.025;
const OPENING_DUPLICATE_TOLERANCE_M = 0.15;
const MAX_SPLIT_ITERATIONS = 64;

function roundM(val: number): number {
  return Number(val.toFixed(3));
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}--${b}` : `${b}--${a}`;
}

function projectPointOnSegment(
  p: Vector2D,
  a: Vector2D,
  b: Vector2D
): { perpDist: number; alongM: number; len: number; proj: Vector2D } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return null;

  const ux = dx / len;
  const uy = dy / len;
  const vx = p.x - a.x;
  const vy = p.y - a.y;
  const alongM = vx * ux + vy * uy;
  const perpDist = Math.abs(vx * -uy + vy * ux);
  const proj: Vector2D = {
    x: roundM(a.x + alongM * ux),
    y: roundM(a.y + alongM * uy)
  };

  return { perpDist, alongM, len, proj };
}

function flipSideValue(side?: 'left' | 'right' | 'interior' | 'exterior'): 'left' | 'right' | 'interior' | 'exterior' | undefined {
  if (side === 'left') return 'right';
  if (side === 'right') return 'left';
  if (side === 'interior') return 'exterior';
  if (side === 'exterior') return 'interior';
  return side;
}

/**
 * Fusiona los vértices y muros de un ambiente recién trasladado contra la
 * geometría existente del mismo nivel, evitando muros duplicados, dobles
 * paredes y empalmes en T sin nodo topológico.
 */
export function weldAndMergeMovedSpace(params: {
  project: BuildingProject;
  movedWallIds: ReadonlySet<string>;
  levelId: string;
}): BuildingProject {
  const { levelId } = params;
  const trackedMovedWallIds = new Set<string>(params.movedWallIds);
  if (trackedMovedWallIds.size === 0) return params.project;

  // ── FASE 1: Soldadura de vértices y alineación colineal de muros trasladados ──
  const verticesMap = new Map<string, WallVertex>(
    params.project.vertices.map((v) => [v.id, { ...v }])
  );

  const levelWalls = params.project.walls.filter((w) => w.levelId === levelId);
  const movedWalls = levelWalls.filter((w) => trackedMovedWallIds.has(w.id));
  const staticWalls = levelWalls.filter((w) => !trackedMovedWallIds.has(w.id));

  if (staticWalls.length === 0) {
    return params.project;
  }

  const movedVertexIds = new Set<string>();
  for (const w of movedWalls) {
    movedVertexIds.add(w.startVertexId);
    movedVertexIds.add(w.endVertexId);
  }

  const staticVertexIds = new Set<string>();
  for (const w of staticWalls) {
    staticVertexIds.add(w.startVertexId);
    staticVertexIds.add(w.endVertexId);
  }

  // 1a. Alinear muros trasladados que quedaron paralelos y casi colineales con un muro estático
  // (ej: traslación con pequeño desfase perpendicular <= 6 cm)
  for (const mw of movedWalls) {
    const mStart = verticesMap.get(mw.startVertexId);
    const mEnd = verticesMap.get(mw.endVertexId);
    if (!mStart || !mEnd) continue;

    const mdx = mEnd.x - mStart.x;
    const mdy = mEnd.y - mStart.y;
    const mLen = Math.hypot(mdx, mdy);
    if (mLen < 0.05) continue;
    const mux = mdx / mLen;
    const muy = mdy / mLen;

    for (const sw of staticWalls) {
      const sStart = verticesMap.get(sw.startVertexId);
      const sEnd = verticesMap.get(sw.endVertexId);
      if (!sStart || !sEnd) continue;

      const sdx = sEnd.x - sStart.x;
      const sdy = sEnd.y - sStart.y;
      const sLen = Math.hypot(sdx, sdy);
      if (sLen < 0.05) continue;
      const sux = sdx / sLen;
      const suy = sdy / sLen;

      // Verificar paralelismo
      const crossSin = Math.abs(mux * suy - muy * sux);
      if (crossSin > COLLINEAR_CROSS_SIN_TOLERANCE) continue;

      const projStart = projectPointOnSegment(mStart, sStart, sEnd);
      const projEnd = projectPointOnSegment(mEnd, sStart, sEnd);
      if (!projStart || !projEnd) continue;

      if (projStart.perpDist > COLLINEAR_PERP_TOLERANCE_M || projEnd.perpDist > COLLINEAR_PERP_TOLERANCE_M) {
        continue;
      }

      // Verificar solapamiento longitudinal 1D
      const minT = Math.min(projStart.alongM, projEnd.alongM);
      const maxT = Math.max(projStart.alongM, projEnd.alongM);
      const overlap = Math.min(maxT, sLen) - Math.max(minT, 0);
      if (overlap < MIN_OVERLAP_LENGTH_M) continue;

      // Proyectar ambos extremos del muro trasladado exactamente sobre la recta del muro estático
      if (!staticVertexIds.has(mw.startVertexId)) {
        mStart.x = projStart.proj.x;
        mStart.y = projStart.proj.y;
      }
      if (!staticVertexIds.has(mw.endVertexId)) {
        mEnd.x = projEnd.proj.x;
        mEnd.y = projEnd.proj.y;
      }
      break;
    }
  }

  // 1b. Soldar vértices trasladados a vértices estáticos cercanos o proyectarlos sobre muros estáticos (empalme en T)
  const vertexRemap = new Map<string, string>();
  const staticVertexList = Array.from(staticVertexIds)
    .map((id) => verticesMap.get(id))
    .filter((v): v is WallVertex => Boolean(v));

  for (const mvId of movedVertexIds) {
    if (staticVertexIds.has(mvId)) continue;
    const mv = verticesMap.get(mvId);
    if (!mv) continue;

    let bestStaticId: string | null = null;
    let bestDist = VERTEX_WELD_TOLERANCE_M;

    for (const sv of staticVertexList) {
      const d = Math.hypot(mv.x - sv.x, mv.y - sv.y);
      if (d <= bestDist) {
        bestDist = d;
        bestStaticId = sv.id;
      }
    }

    if (bestStaticId) {
      vertexRemap.set(mvId, bestStaticId);
      continue;
    }

    // Si no coincide con una esquina estática, verificar si cae sobre el tramo interior de un muro estático
    let bestAxisProj: Vector2D | null = null;
    let bestAxisDist = COLLINEAR_PERP_TOLERANCE_M;
    let bestWall: Wall | null = null;
    let bestAlong = 0;
    let bestLen = 0;

    for (const sw of staticWalls) {
      const sStart = verticesMap.get(sw.startVertexId);
      const sEnd = verticesMap.get(sw.endVertexId);
      if (!sStart || !sEnd) continue;
      const p = projectPointOnSegment(mv, sStart, sEnd);
      if (!p) continue;
      if (p.alongM < -VERTEX_WELD_TOLERANCE_M || p.alongM > p.len + VERTEX_WELD_TOLERANCE_M) continue;
      if (p.perpDist <= bestAxisDist) {
        bestAxisDist = p.perpDist;
        bestAxisProj = p.proj;
        bestWall = sw;
        bestAlong = p.alongM;
        bestLen = p.len;
      }
    }

    if (bestAxisProj && bestWall) {
      if (bestAlong <= SPLIT_END_MARGIN_M) {
        vertexRemap.set(mvId, bestWall.startVertexId);
      } else if (bestAlong >= bestLen - SPLIT_END_MARGIN_M) {
        vertexRemap.set(mvId, bestWall.endVertexId);
      } else {
        mv.x = bestAxisProj.x;
        mv.y = bestAxisProj.y;
      }
    }
  }

  const resolveRemap = (id: string): string => vertexRemap.get(id) ?? id;

  // Aplicar remapeo de vértices y descartar muros degenerados de longitud nula
  let workingProject: BuildingProject = {
    ...params.project,
    vertices: Array.from(verticesMap.values()),
    walls: params.project.walls
      .map((w) => {
        if (w.levelId !== levelId) return w;
        const startVertexId = resolveRemap(w.startVertexId);
        const endVertexId = resolveRemap(w.endVertexId);
        if (startVertexId === w.startVertexId && endVertexId === w.endVertexId) return w;
        return { ...w, startVertexId, endVertexId };
      })
      .filter((w) => {
        if (w.levelId !== levelId) return true;
        if (w.startVertexId === w.endVertexId) {
          trackedMovedWallIds.delete(w.id);
          return false;
        }
        const v1 = verticesMap.get(w.startVertexId);
        const v2 = verticesMap.get(w.endVertexId);
        if (!v1 || !v2 || Math.hypot(v2.x - v1.x, v2.y - v1.y) < 0.02) {
          trackedMovedWallIds.delete(w.id);
          return false;
        }
        return true;
      }),
    spaces: params.project.spaces.map((s) => {
      if (s.levelId !== levelId) return s;
      const mapped = s.boundaryVertexIds.map(resolveRemap);
      // Remover consecutivos duplicados si hubo colapso de arista nula
      const cleaned: string[] = [];
      for (const vid of mapped) {
        if (cleaned.length === 0 || cleaned[cleaned.length - 1] !== vid) {
          cleaned.push(vid);
        }
      }
      if (cleaned.length > 1 && cleaned[0] === cleaned[cleaned.length - 1]) {
        cleaned.pop();
      }
      return { ...s, boundaryVertexIds: cleaned };
    })
  };

  // ── FASE 2: Partición mutua en T (dividir muros estáticos en vértices trasladados y viceversa) ──
  const splitGroupAgainstVertices = (targetMoved: boolean): void => {
    for (let iter = 0; iter < MAX_SPLIT_ITERATIONS; iter++) {
      const vMap = new Map(workingProject.vertices.map((v) => [v.id, v]));
      const currLevelWalls = workingProject.walls.filter((w) => w.levelId === levelId);
      const targetWalls = currLevelWalls.filter((w) =>
        targetMoved ? trackedMovedWallIds.has(w.id) : !trackedMovedWallIds.has(w.id)
      );
      const sourceWalls = currLevelWalls.filter((w) =>
        targetMoved ? !trackedMovedWallIds.has(w.id) : trackedMovedWallIds.has(w.id)
      );

      const sourceVertexIds = new Set<string>();
      for (const sw of sourceWalls) {
        sourceVertexIds.add(sw.startVertexId);
        sourceVertexIds.add(sw.endVertexId);
      }

      let didSplit = false;

      for (const tw of targetWalls) {
        const vStart = vMap.get(tw.startVertexId);
        const vEnd = vMap.get(tw.endVertexId);
        if (!vStart || !vEnd) continue;

        for (const svId of sourceVertexIds) {
          if (svId === tw.startVertexId || svId === tw.endVertexId) continue;
          const sv = vMap.get(svId);
          if (!sv) continue;

          const proj = projectPointOnSegment(sv, vStart, vEnd);
          if (!proj) continue;
          if (
            proj.perpDist <= SPLIT_PERP_TOLERANCE_M &&
            proj.alongM > SPLIT_END_MARGIN_M &&
            proj.alongM < proj.len - SPLIT_END_MARGIN_M
          ) {
            const splitRes = splitWallAtDistance({
              hostWallId: tw.id,
              distanceM: proj.alongM,
              fromVertexId: tw.startVertexId,
              project: workingProject
            });

            if (splitRes) {
              workingProject = splitRes.project;
              if (targetMoved) {
                trackedMovedWallIds.delete(tw.id);
                trackedMovedWallIds.add(splitRes.wall1.id);
                trackedMovedWallIds.add(splitRes.wall2.id);
              }
              // Asegurar que splitVertexId coincida exactamente con svId si difirió por redondeo
              if (splitRes.splitVertexId !== svId) {
                const remapSplit = (vid: string) => (vid === splitRes.splitVertexId ? svId : vid);
                workingProject = {
                  ...workingProject,
                  walls: workingProject.walls.map((w) => ({
                    ...w,
                    startVertexId: remapSplit(w.startVertexId),
                    endVertexId: remapSplit(w.endVertexId)
                  })),
                  spaces: workingProject.spaces.map((s) => ({
                    ...s,
                    boundaryVertexIds: s.boundaryVertexIds.map(remapSplit)
                  }))
                };
              }
              didSplit = true;
              break;
            }
          }
        }
        if (didSplit) break;
      }

      if (!didSplit) break;
    }
  };

  // Primero partir muros estáticos donde inciden vértices trasladados, luego partir muros trasladados donde inciden vértices estáticos
  splitGroupAgainstVertices(false);
  splitGroupAgainstVertices(true);

  // ── FASE 3: Fusión / deduplicación de muros coincidentes (mismo par de vértices en el nivel) ──
  const vMapFinal = new Map(workingProject.vertices.map((v) => [v.id, v]));
  const wallsByEdge = new Map<string, Wall[]>();

  for (const w of workingProject.walls) {
    if (w.levelId !== levelId) continue;
    const key = edgeKey(w.startVertexId, w.endVertexId);
    const list = wallsByEdge.get(key);
    if (list) list.push(w);
    else wallsByEdge.set(key, [w]);
  }

  const wallReplacementMap = new Map<string, { survivor: Wall; isReversed: boolean; lengthM: number }>();
  const removedWallIds = new Set<string>();

  for (const group of wallsByEdge.values()) {
    if (group.length < 2) continue;

    // Elegir muro sobreviviente: priorizar muro estático físico > muro estático > muro físico trasladado > primero
    const scoreWall = (w: Wall): number => {
      const isStatic = !trackedMovedWallIds.has(w.id);
      const isPhysical = w.wallType !== 'separator';
      return (isStatic ? 4 : 0) + (isPhysical ? 2 : 0);
    };

    const sorted = [...group].sort((a, b) => scoreWall(b) - scoreWall(a));
    const survivor = sorted[0];
    const sStart = vMapFinal.get(survivor.startVertexId);
    const sEnd = vMapFinal.get(survivor.endVertexId);
    const lengthM = sStart && sEnd ? Math.hypot(sEnd.x - sStart.x, sEnd.y - sStart.y) : 0;

    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      removedWallIds.add(dup.id);
      wallReplacementMap.set(dup.id, {
        survivor,
        isReversed: dup.startVertexId !== survivor.startVertexId,
        lengthM
      });
    }
  }

  if (removedWallIds.size > 0) {
    const survivingWalls = workingProject.walls.filter((w) => !removedWallIds.has(w.id));

    // Migrar aberturas desde muros duplicados hacia el muro sobreviviente evitando aberturas superpuestas
    const migratedOpenings: Opening[] = [];
    const existingOpeningsByWall = new Map<string, Opening[]>();

    for (const op of workingProject.openings) {
      if (!wallReplacementMap.has(op.wallId)) {
        migratedOpenings.push(op);
        const list = existingOpeningsByWall.get(op.wallId);
        if (list) list.push(op);
        else existingOpeningsByWall.set(op.wallId, [op]);
      }
    }

    for (const op of workingProject.openings) {
      const repl = wallReplacementMap.get(op.wallId);
      if (!repl) continue;

      const newDist = repl.isReversed
        ? roundM(Math.max(0, repl.lengthM - op.distanceAlongWall - op.width))
        : op.distanceAlongWall;

      const existingOnSurvivor = existingOpeningsByWall.get(repl.survivor.id) || [];
      const overlapsExisting = existingOnSurvivor.some((ex) => {
        const exStart = ex.distanceAlongWall;
        const exEnd = ex.distanceAlongWall + ex.width;
        const newEnd = newDist + op.width;
        return newDist < exEnd - OPENING_DUPLICATE_TOLERANCE_M && newEnd > exStart + OPENING_DUPLICATE_TOLERANCE_M;
      });

      if (!overlapsExisting) {
        const migrated: Opening = {
          ...op,
          wallId: repl.survivor.id,
          distanceAlongWall: newDist
        };
        migratedOpenings.push(migrated);
        existingOnSurvivor.push(migrated);
        existingOpeningsByWall.set(repl.survivor.id, existingOnSurvivor);
      }
    }

    // Migrar bocas eléctricas y tableros montados sobre muros fusionados
    const migrateNode = <T extends { wallId?: string | null; wallOffset?: number; side?: 'left' | 'right' | 'interior' | 'exterior' }>(
      node: T
    ): T => {
      if (!node.wallId) return node;
      const repl = wallReplacementMap.get(node.wallId);
      if (!repl) return node;

      const nextOffset =
        typeof node.wallOffset === 'number'
          ? repl.isReversed
            ? roundM(Math.max(0, repl.lengthM - node.wallOffset))
            : node.wallOffset
          : node.wallOffset;

      return {
        ...node,
        wallId: repl.survivor.id,
        wallOffset: nextOffset,
        side: repl.isReversed ? flipSideValue(node.side) : node.side
      };
    };

    const migratedElements = workingProject.electricalElements.map(migrateNode);
    const migratedPanels = workingProject.panels.map(migrateNode);

    const migratedConduits = workingProject.conduits.map((c) => {
      if (!c.elevationRoute) return c;
      const repl = wallReplacementMap.get(c.elevationRoute.wallId);
      if (!repl) return c;
      return {
        ...c,
        elevationRoute: {
          ...c.elevationRoute,
          wallId: repl.survivor.id,
          points: repl.isReversed
            ? c.elevationRoute.points.map((pt) => ({
                ...pt,
                u: roundM(Math.max(0, repl.lengthM - pt.u))
              }))
            : c.elevationRoute.points
        }
      };
    });

    const migratedSpaces = workingProject.spaces.map((s) => {
      if (s.levelId !== levelId) return s;
      const nextWallIds: string[] = [];
      for (const wId of s.wallIds) {
        const repl = wallReplacementMap.get(wId);
        const resolvedId = repl ? repl.survivor.id : wId;
        if (!nextWallIds.includes(resolvedId)) {
          nextWallIds.push(resolvedId);
        }
      }
      return { ...s, wallIds: nextWallIds };
    });

    workingProject = {
      ...workingProject,
      walls: survivingWalls,
      openings: migratedOpenings,
      electricalElements: migratedElements,
      panels: migratedPanels,
      conduits: migratedConduits,
      spaces: migratedSpaces
    };
  }

  // ── FASE 4: Limpieza de vértices huérfanos no referenciados por ningún muro ni ambiente ──
  const usedVertexIds = new Set<string>();
  for (const w of workingProject.walls) {
    usedVertexIds.add(w.startVertexId);
    usedVertexIds.add(w.endVertexId);
  }
  for (const s of workingProject.spaces) {
    for (const vId of s.boundaryVertexIds) {
      usedVertexIds.add(vId);
    }
  }

  return {
    ...workingProject,
    vertices: workingProject.vertices.filter((v) => usedVertexIds.has(v.id)),
    meta: { ...workingProject.meta, updatedAt: Date.now() }
  };
}

/**
 * Re-unifica pares de muros colineales adyacentes que concurren en un vértice
 * de grado 2 sin ningún muro perpendicular (cicatrices de empalmes en T
 * abandonados tras mover o separar un ambiente).
 * Preserva aberturas, bocas, tableros y rutas de alzado migrando sus offsets.
 */
export function mergeCollinearDegree2Walls(params: {
  project: BuildingProject;
  levelId: string;
}): BuildingProject {
  const { levelId } = params;
  let working = params.project;

  for (let iter = 0; iter < MAX_SPLIT_ITERATIONS; iter++) {
    const levelWalls = working.walls.filter((w) => w.levelId === levelId);
    const vMap = new Map(working.vertices.map((v) => [v.id, v]));

    // Contar incidencia de muros por vértice en el nivel
    const incident = new Map<string, Wall[]>();
    for (const w of levelWalls) {
      const a = incident.get(w.startVertexId);
      if (a) a.push(w);
      else incident.set(w.startVertexId, [w]);

      const b = incident.get(w.endVertexId);
      if (b) b.push(w);
      else incident.set(w.endVertexId, [w]);
    }

    let mergedOne = false;

    for (const [midVertexId, wallsAtV] of incident.entries()) {
      if (wallsAtV.length !== 2) continue;
      const [w1, w2] = wallsAtV;
      if (w1.id === w2.id) continue;

      // Solo fusionar muros del mismo tipo y espesor equivalente
      if ((w1.wallType ?? 'standard') !== (w2.wallType ?? 'standard')) continue;
      if (Math.abs(w1.thickness - w2.thickness) > 0.01) continue;
      if (Math.abs(w1.height - w2.height) > 0.05) continue;

      const outerAId = w1.startVertexId === midVertexId ? w1.endVertexId : w1.startVertexId;
      const outerBId = w2.startVertexId === midVertexId ? w2.endVertexId : w2.startVertexId;
      if (outerAId === outerBId) continue;

      const vMid = vMap.get(midVertexId);
      const vA = vMap.get(outerAId);
      const vB = vMap.get(outerBId);
      if (!vMid || !vA || !vB) continue;

      const d1x = vMid.x - vA.x;
      const d1y = vMid.y - vA.y;
      const len1 = Math.hypot(d1x, d1y);
      const d2x = vB.x - vMid.x;
      const d2y = vB.y - vMid.y;
      const len2 = Math.hypot(d2x, d2y);
      if (len1 < 0.02 || len2 < 0.02) continue;

      // Verificar colinealidad en el mismo sentido (vA -> vMid -> vB)
      const u1x = d1x / len1;
      const u1y = d1y / len1;
      const u2x = d2x / len2;
      const u2y = d2y / len2;
      const dot = u1x * u2x + u1y * u2y;
      const cross = Math.abs(u1x * u2y - u1y * u2x);
      if (dot < 0.998 || cross > COLLINEAR_CROSS_SIN_TOLERANCE) continue;

      // Construir muro fusionado orientado outerA -> outerB con ID de w1
      const w1WasReversed = w1.startVertexId === midVertexId;
      const w2WasReversed = w2.endVertexId === midVertexId;

      const mergedWall: Wall = {
        ...w1,
        startVertexId: outerAId,
        endVertexId: outerBId
      };

      const mapOffset = (wallId: string, offset: number): { offset: number; flipped: boolean } | null => {
        if (wallId === w1.id) {
          return {
            offset: roundM(w1WasReversed ? Math.max(0, len1 - offset) : offset),
            flipped: w1WasReversed
          };
        }
        if (wallId === w2.id) {
          return {
            offset: roundM(len1 + (w2WasReversed ? Math.max(0, len2 - offset) : offset)),
            flipped: w2WasReversed
          };
        }
        return null;
      };

      const nextWalls = working.walls
        .filter((w) => w.id !== w2.id)
        .map((w) => (w.id === w1.id ? mergedWall : w));

      const nextOpenings = working.openings.map((op) => {
        if (op.wallId !== w1.id && op.wallId !== w2.id) return op;
        const isW1 = op.wallId === w1.id;
        const rev = isW1 ? w1WasReversed : w2WasReversed;
        const segLen = isW1 ? len1 : len2;
        const baseOffset = isW1 ? 0 : len1;
        const newDist = rev
          ? roundM(baseOffset + Math.max(0, segLen - op.distanceAlongWall - op.width))
          : roundM(baseOffset + op.distanceAlongWall);
        return {
          ...op,
          wallId: w1.id,
          distanceAlongWall: newDist
        };
      });

      const migrateMounted = <T extends { wallId?: string | null; wallOffset?: number; side?: 'left' | 'right' | 'interior' | 'exterior' }>(
        node: T
      ): T => {
        if (!node.wallId || (node.wallId !== w1.id && node.wallId !== w2.id)) return node;
        const mapped = typeof node.wallOffset === 'number' ? mapOffset(node.wallId, node.wallOffset) : null;
        return {
          ...node,
          wallId: w1.id,
          wallOffset: mapped ? mapped.offset : node.wallOffset,
          side: mapped?.flipped ? flipSideValue(node.side) : node.side
        };
      };

      const nextConduits = working.conduits.map((c) => {
        if (!c.elevationRoute) return c;
        if (c.elevationRoute.wallId !== w1.id && c.elevationRoute.wallId !== w2.id) return c;
        const isW1 = c.elevationRoute.wallId === w1.id;
        const rev = isW1 ? w1WasReversed : w2WasReversed;
        const segLen = isW1 ? len1 : len2;
        const baseOffset = isW1 ? 0 : len1;
        return {
          ...c,
          elevationRoute: {
            ...c.elevationRoute,
            wallId: w1.id,
            points: c.elevationRoute.points.map((pt) => ({
              ...pt,
              u: roundM(baseOffset + (rev ? Math.max(0, segLen - pt.u) : pt.u))
            }))
          }
        };
      });

      const nextSpaces = working.spaces.map((s) => {
        if (s.levelId !== levelId) return s;
        const nextBoundary = s.boundaryVertexIds.filter((vid) => vid !== midVertexId);
        const nextWallIds: string[] = [];
        for (const wid of s.wallIds) {
          const resolved = wid === w2.id ? w1.id : wid;
          if (!nextWallIds.includes(resolved)) nextWallIds.push(resolved);
        }
        return { ...s, boundaryVertexIds: nextBoundary, wallIds: nextWallIds };
      });

      const usedOnOtherLevel = working.walls.some(
        (w) => w.levelId !== levelId && (w.startVertexId === midVertexId || w.endVertexId === midVertexId)
      );

      working = {
        ...working,
        vertices: usedOnOtherLevel
          ? working.vertices
          : working.vertices.filter((v) => v.id !== midVertexId),
        walls: nextWalls,
        openings: nextOpenings,
        electricalElements: working.electricalElements.map(migrateMounted),
        panels: (working.panels || []).map(migrateMounted),
        conduits: nextConduits,
        spaces: nextSpaces
      };

      mergedOne = true;
      break;
    }

    if (!mergedOne) break;
  }

  return working;
}
