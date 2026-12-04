/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: planarCycleDetection.ts
 * Responsabilidad Única (SRP):
 * Extracción de caras planas cerradas de un grafo de muros mediante recorrido
 * angular de semiaristas (Half-Edge Planar Traversal, giro a la izquierda).
 * Garantiza ciclos antihorarios con área positiva > 0.05 m² sin falsos
 * ambientes compuestos ni perímetro exterior.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { ARCHITECTURAL_SPACE_CONFIG, CAD_SNAP_CONFIG } from '../../config';

function pointToSegmentDistance(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
): { dist: number; t: number; proj: { x: number; y: number } } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) {
    return { dist: Math.hypot(p.x - a.x, p.y - a.y), t: 0, proj: { x: a.x, y: a.y } };
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return { dist: Math.hypot(p.x - proj.x, p.y - proj.y), t, proj };
}

function segmentSegmentIntersection(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number }
): { x: number; y: number } | null {
  const dx1 = b.x - a.x;
  const dy1 = b.y - a.y;
  const dx2 = d.x - c.x;
  const dy2 = d.y - c.y;

  const det = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(det) < 1e-8) return null;

  const s = ((c.x - a.x) * dy2 - (c.y - a.y) * dx2) / det;
  const t = ((c.x - a.x) * dy1 - (c.y - a.y) * dx1) / det;

  if (s > 0.001 && s < 0.999 && t > 0.001 && t < 0.999) {
    return { x: a.x + s * dx1, y: a.y + s * dy1 };
  }
  return null;
}

/**
 * Detecta las caras interiores de un grafo plano de muros (Planar Straight-Line Graph)
 * utilizando el recorrido angular de semiaristas (Half-Edges / Left-hand rule).
 * Garantiza que:
 * 1. Cada recinto interior sea detectado exactamente una vez.
 * 2. NO se generen ambientes fantasma por uniones de ambientes adyacentes ni el perímetro exterior.
 * 3. Los vértices del ambiente queden estrictamente ordenados a lo largo de su perímetro.
 * 4. Soporta muros duplicados, superpuestos parcialmente, empalmes en T y cruces sin vértices previos.
 */
export function findEnclosedCycles(
  walls: Array<{ id: string; startVertexId: string; endVertexId: string }>,
  verticesMap?: Map<string, { x: number; y: number }> | Array<{ id: string; x: number; y: number }>
): {
  vertexIds: string[];
  wallIds: string[];
}[] {
  if (!verticesMap) {
    return findCyclesTopologicalFallback(walls);
  }

  // 1. Mapa de coordenadas inicial
  const vMap = new Map<string, { x: number; y: number }>();
  if (verticesMap instanceof Map) {
    for (const [id, coord] of verticesMap.entries()) {
      vMap.set(id, { x: Number(coord.x.toFixed(4)), y: Number(coord.y.toFixed(4)) });
    }
  } else {
    for (const v of verticesMap) {
      vMap.set(v.id, { x: Number(v.x.toFixed(4)), y: Number(v.y.toFixed(4)) });
    }
  }

  const CORNER_SNAP_TOLERANCE = CAD_SNAP_CONFIG.VERTEX_TOLERANCE_M;
  const T_JUNCTION_TOLERANCE = CAD_SNAP_CONFIG.WALL_SLIDE_TOLERANCE_M;

  // Unificación previa de esquinas dentro de la tolerancia de snap (Union-Find seguro sin ciclos)
  const vertexRemap = new Map<string, string>();
  const getRootVertex = (id: string): string => {
    let curr = id;
    const seen = new Set<string>();
    while (vertexRemap.has(curr) && !seen.has(curr)) {
      seen.add(curr);
      curr = vertexRemap.get(curr)!;
    }
    return curr;
  };
  const unionVertices = (fromId: string, toId: string): void => {
    const rootFrom = getRootVertex(fromId);
    const rootTo = getRootVertex(toId);
    if (rootFrom === rootTo) return;
    vertexRemap.set(rootFrom, rootTo);
  };

  const vEntries = Array.from(vMap.entries());
  for (let i = 0; i < vEntries.length; i++) {
    const [idA, ptA] = vEntries[i];
    for (let j = i + 1; j < vEntries.length; j++) {
      const [idB, ptB] = vEntries[j];
      const rootA = getRootVertex(idA);
      const rootB = getRootVertex(idB);
      if (rootA === rootB) continue;

      const directWall = walls.find(
        (w) =>
          (w.startVertexId === idA && w.endVertexId === idB) ||
          (w.startVertexId === idB && w.endVertexId === idA)
      );
      const dist = Math.hypot(ptA.x - ptB.x, ptA.y - ptB.y);
      if (dist <= CORNER_SNAP_TOLERANCE && (!directWall || dist < 0.05)) {
        unionVertices(rootB, rootA);
        ptB.x = ptA.x;
        ptB.y = ptA.y;
      }
    }
  }

  let virtualVertexCounter = 0;
  function getOrCreateVertexId(pt: { x: number; y: number }): string {
    for (const [id, coord] of vMap.entries()) {
      if (Math.hypot(coord.x - pt.x, coord.y - pt.y) < 0.04) {
        return getRootVertex(id);
      }
    }
    const newId = `v_node_${++virtualVertexCounter}`;
    const rounded = { x: Number(pt.x.toFixed(4)), y: Number(pt.y.toFixed(4)) };
    vMap.set(newId, rounded);
    if (verticesMap instanceof Map) {
      verticesMap.set(newId, rounded);
    }
    return newId;
  }

  // 2. Recolectar segmentos válidos
  interface Segment {
    wallId: string;
    p1: { x: number; y: number };
    p2: { x: number; y: number };
    v1Id: string;
    v2Id: string;
  }
  const segments: Segment[] = [];
  for (const w of walls) {
    const v1Id = getRootVertex(w.startVertexId);
    const v2Id = getRootVertex(w.endVertexId);
    if (v1Id === v2Id) continue;
    const p1 = vMap.get(v1Id);
    const p2 = vMap.get(v2Id);
    if (!p1 || !p2) continue;
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 0.01) continue;
    segments.push({ wallId: w.id, p1, p2, v1Id, v2Id });
  }

  // 3. Planarización: Detectar puntos de corte e intersecciones
  const splitPointsPerSegment = new Map<number, { x: number; y: number }[]>();
  for (let i = 0; i < segments.length; i++) {
    splitPointsPerSegment.set(i, []);
  }

  // a) Intersecciones X entre segmentos de pared
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const s1 = segments[i];
      const s2 = segments[j];
      const inter = segmentSegmentIntersection(s1.p1, s1.p2, s2.p1, s2.p2);
      if (inter) {
        splitPointsPerSegment.get(i)!.push(inter);
        splitPointsPerSegment.get(j)!.push(inter);
      }
    }
  }

  // b) T-junctions y empalmes parciales con tolerancia normativa
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    for (const [vId, pt] of vMap.entries()) {
      const segV1Root = getRootVertex(s.v1Id);
      const segV2Root = getRootVertex(s.v2Id);
      if (segV1Root === segV2Root) break;

      const rootVId = getRootVertex(vId);
      if (rootVId === segV1Root || rootVId === segV2Root) continue;

      const { dist, t, proj } = pointToSegmentDistance(pt, s.p1, s.p2);
      const len = Math.hypot(s.p2.x - s.p1.x, s.p2.y - s.p1.y);
      const distFromStart = t * len;
      const distFromEnd = (1 - t) * len;
      const distFromEnds = Math.min(distFromStart, distFromEnd);

      if (dist <= T_JUNCTION_TOLERANCE) {
        if (distFromEnds < CORNER_SNAP_TOLERANCE) {
          const targetRoot = distFromStart < distFromEnd ? segV1Root : segV2Root;
          const targetCoord = vMap.get(targetRoot);
          if (targetCoord && rootVId !== targetRoot) {
            pt.x = targetCoord.x;
            pt.y = targetCoord.y;
            unionVertices(rootVId, targetRoot);
            if (verticesMap instanceof Map && verticesMap.has(vId)) {
              const orig = verticesMap.get(vId)!;
              orig.x = targetCoord.x;
              orig.y = targetCoord.y;
            }
          }
        } else {
          pt.x = Number(proj.x.toFixed(4));
          pt.y = Number(proj.y.toFixed(4));
          if (verticesMap instanceof Map && verticesMap.has(vId)) {
            const orig = verticesMap.get(vId)!;
            orig.x = pt.x;
            orig.y = pt.y;
          }
          splitPointsPerSegment.get(i)!.push(proj);
        }
      }
    }
  }

  // 4. Subdividir segmentos en aristas atómicas y fusionar aristas superpuestas/coincidentes
  interface AtomicEdge {
    v1: string;
    v2: string;
    wallIds: string[];
  }
  const atomicEdgesMap = new Map<string, AtomicEdge>();

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const sV1 = getRootVertex(s.v1Id);
    const sV2 = getRootVertex(s.v2Id);
    if (sV1 === sV2) continue;

    const p1 = vMap.get(sV1)!;
    const p2 = vMap.get(sV2)!;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) continue;

    const uniquePoints: { pt: { x: number; y: number }; t: number; id: string }[] = [
      { pt: p1, t: 0, id: sV1 },
      { pt: p2, t: 1, id: sV2 }
    ];

    const pts = splitPointsPerSegment.get(i) || [];
    for (const p of pts) {
      const t = ((p.x - p1.x) * dx + (p.y - p1.y) * dy) / lenSq;
      if (t > 0.005 && t < 0.995) {
        const id = getOrCreateVertexId(p);
        uniquePoints.push({ pt: p, t, id });
      }
    }

    uniquePoints.sort((a, b) => a.t - b.t);

    const cleanChain: string[] = [];
    for (const item of uniquePoints) {
      const rootId = getRootVertex(item.id);
      if (cleanChain.length === 0 || cleanChain[cleanChain.length - 1] !== rootId) {
        cleanChain.push(rootId);
      }
    }

    for (let k = 0; k < cleanChain.length - 1; k++) {
      const idA = cleanChain[k];
      const idB = cleanChain[k + 1];
      if (idA === idB) continue;

      const key = idA < idB ? `${idA}--${idB}` : `${idB}--${idA}`;
      const existing = atomicEdgesMap.get(key);
      if (existing) {
        if (!existing.wallIds.includes(s.wallId)) {
          existing.wallIds.push(s.wallId);
        }
      } else {
        atomicEdgesMap.set(key, { v1: idA, v2: idB, wallIds: [s.wallId] });
      }
    }
  }

  // 5. Construir Half-Edges en el Grafo Plano
  interface HalfEdge {
    from: string;
    to: string;
    wallIds: string[];
    angle: number;
    visited: boolean;
  }

  const outgoing = new Map<string, HalfEdge[]>();
  const halfEdges: HalfEdge[] = [];

  for (const edge of atomicEdgesMap.values()) {
    const p1 = vMap.get(edge.v1);
    const p2 = vMap.get(edge.v2);
    if (!p1 || !p2) continue;

    if (!outgoing.has(edge.v1)) outgoing.set(edge.v1, []);
    if (!outgoing.has(edge.v2)) outgoing.set(edge.v2, []);

    const angle1 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const angle2 = Math.atan2(p1.y - p2.y, p1.x - p2.x);

    const he1: HalfEdge = { from: edge.v1, to: edge.v2, wallIds: edge.wallIds, angle: angle1, visited: false };
    const he2: HalfEdge = { from: edge.v2, to: edge.v1, wallIds: edge.wallIds, angle: angle2, visited: false };

    outgoing.get(edge.v1)!.push(he1);
    outgoing.get(edge.v2)!.push(he2);
    halfEdges.push(he1, he2);
  }

  for (const list of outgoing.values()) {
    list.sort((a, b) => a.angle - b.angle);
  }

  // 6. Extracción de Caras Planas mediante Giro a la Izquierda
  const cycles: { vertexIds: string[]; wallIds: string[] }[] = [];

  for (const he of halfEdges) {
    if (he.visited) continue;

    const faceEdges: HalfEdge[] = [];
    let curr: HalfEdge | undefined = he;

    while (curr && !curr.visited) {
      curr.visited = true;
      faceEdges.push(curr);

      const nextVertex = curr.to;
      const outList = outgoing.get(nextVertex);
      if (!outList || outList.length === 0) break;

      const revIdx = outList.findIndex((e) => e.to === curr!.from);
      if (revIdx === -1) break;

      const nextIdx = (revIdx - 1 + outList.length) % outList.length;
      curr = outList[nextIdx];
    }

    let cycleEdges: HalfEdge[] = [];
    if (curr === he) {
      cycleEdges = faceEdges;
    } else if (curr) {
      const loopStartIdx = faceEdges.findIndex((e) => e === curr);
      if (loopStartIdx !== -1) {
        cycleEdges = faceEdges.slice(loopStartIdx);
      }
    }

    if (cycleEdges.length >= 3) {
      const poly = cycleEdges.map((e) => vMap.get(e.from)!);
      let signedArea = 0;
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const p1 = poly[i];
        const p2 = poly[(i + 1) % n];
        signedArea += p1.x * p2.y - p2.x * p1.y;
      }
      signedArea /= 2;

      // Solo caras cerradas en orientación antihoraria con área positiva > 0.05 m²
      if (signedArea > ARCHITECTURAL_SPACE_CONFIG.MINIMUM_DETECTABLE_AREA_M2) {
        const uniqueWallIds: string[] = [];
        for (const e of cycleEdges) {
          for (const wid of e.wallIds) {
            if (!uniqueWallIds.includes(wid)) {
              uniqueWallIds.push(wid);
            }
          }
        }

        const cycleVertexIds = cycleEdges.map((e) => e.from);
        const cycleKey = [...cycleVertexIds].sort().join('--');
        const alreadyFound = cycles.some(
          (c) => [...c.vertexIds].sort().join('--') === cycleKey
        );

        if (!alreadyFound) {
          cycles.push({
            vertexIds: cycleVertexIds,
            wallIds: uniqueWallIds
          });
        }
      }
    }
  }

  return cycles;
}

function findCyclesTopologicalFallback(
  walls: Array<{ id: string; startVertexId: string; endVertexId: string }>
): { vertexIds: string[]; wallIds: string[] }[] {
  const adj = new Map<string, Array<{ to: string; wallId: string }>>();

  for (const w of walls) {
    if (!adj.has(w.startVertexId)) adj.set(w.startVertexId, []);
    if (!adj.has(w.endVertexId)) adj.set(w.endVertexId, []);
    adj.get(w.startVertexId)!.push({ to: w.endVertexId, wallId: w.id });
    adj.get(w.endVertexId)!.push({ to: w.startVertexId, wallId: w.id });
  }

  const cycles: { vertexIds: string[]; wallIds: string[] }[] = [];
  const visitedPaths = new Set<string>();

  function dfs(
    start: string,
    current: string,
    visited: string[],
    usedWalls: string[]
  ) {
    if (visited.length > 12) return;

    const neighbors = adj.get(current) || [];
    for (const { to, wallId } of neighbors) {
      if (usedWalls.length > 0 && wallId === usedWalls[usedWalls.length - 1]) continue;

      if (to === start && visited.length >= 3) {
        const sortedKey = [...visited].sort().join('-');
        if (!visitedPaths.has(sortedKey)) {
          visitedPaths.add(sortedKey);
          cycles.push({
            vertexIds: [...visited],
            wallIds: [...usedWalls, wallId]
          });
        }
        continue;
      }

      if (!visited.includes(to)) {
        dfs(start, to, [...visited, to], [...usedWalls, wallId]);
      }
    }
  }

  for (const vId of adj.keys()) {
    dfs(vId, vId, [vId], []);
  }

  return cycles;
}
