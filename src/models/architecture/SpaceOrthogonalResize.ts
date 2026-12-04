/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: SpaceOrthogonalResize.ts
 * Responsabilidad Única (SRP):
 * Cálculo de cotas principales ortogonales (Ancho x Largo) de un ambiente
 * cerrado y redimensionamiento paramétrico ortogonal preservando ángulos
 * rectos y rectangularidad topológica.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from './BuildingProject';
import type { Space } from './Space';
import type { WallVertex } from './Wall';

export interface SpaceOrthogonalDimensions {
  widthM: number;
  lengthM: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Calcula las dimensiones ortogonales principales (ancho en X y largo en Y)
 * de la envolvente de un ambiente arquitectónico.
 */
export function getSpaceOrthogonalDimensions(
  space: Space,
  projectOrVertices: BuildingProject | Map<string, WallVertex>
): SpaceOrthogonalDimensions {
  const verticesMap =
    projectOrVertices instanceof Map
      ? projectOrVertices
      : new Map(projectOrVertices.vertices.map((v) => [v.id, v]));
  const points = (space.boundaryVertexIds || [])
    .map((id) => verticesMap.get(id))
    .filter((v): v is WallVertex => Boolean(v));

  if (points.length === 0) {
    return { widthM: 0, lengthM: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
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
    widthM: Number((maxX - minX).toFixed(3)),
    lengthM: Number((maxY - minY).toFixed(3)),
    minX: Number(minX.toFixed(3)),
    maxX: Number(maxX.toFixed(3)),
    minY: Number(minY.toFixed(3)),
    maxY: Number(maxY.toFixed(3))
  };
}

export type SpaceResizePropagation = 'local' | 'push_neighbors';

/**
 * Redimensiona un ambiente ortogonalmente a lo largo de un eje ('width' en X o 'length' en Y),
 * desplazando rígidamente la pared perpendicular seleccionada y extendiendo los muros laterales
 * para mantener el recinto cerrado, ortogonal y rectangular sin deformar esquinas.
 *
 * Con `propagation = 'push_neighbors'`, desplaza solidariamente todo el semiespacio de vértices,
 * muros y elementos ubicados más allá del borde móvil para mantener intactas las medidas de los
 * ambientes adyacentes (ideal para ajustar esquemas rectangulares).
 */
export function resizeSpaceOrthogonal(params: {
  spaceId: string;
  project: BuildingProject;
  axis: 'width' | 'length';
  newDimensionM: number;
  direction?: 'positive' | 'negative' | 'center';
  propagation?: SpaceResizePropagation;
}): BuildingProject {
  const {
    spaceId,
    project,
    axis,
    newDimensionM,
    direction = 'positive',
    propagation = 'local'
  } = params;
  if (newDimensionM <= 0) return project;

  const space = project.spaces.find((s) => s.id === spaceId);
  if (!space || !space.boundaryVertexIds || space.boundaryVertexIds.length === 0) {
    return project;
  }

  const dims = getSpaceOrthogonalDimensions(space, project);
  const currentDim = axis === 'width' ? dims.widthM : dims.lengthM;
  if (currentDim <= 0) return project;

  const delta = newDimensionM - currentDim;
  if (Math.abs(delta) < 0.001) return project;

  const levelId = space.levelId;
  const verticesMap = new Map(project.vertices.map((v) => [v.id, { ...v }]));
  const TOLERANCE = 0.05; // Margen de 5 cm para agrupar vértices alineados en la arista

  // Vértices pertenecientes a muros del nivel activo (para no afectar nunca otros niveles)
  const levelVertexIds = new Set<string>(space.boundaryVertexIds);
  for (const w of project.walls) {
    if (w.levelId === levelId) {
      levelVertexIds.add(w.startVertexId);
      levelVertexIds.add(w.endVertexId);
    }
  }

  const computeShiftForCoord = (coord: number): number => {
    const minVal = axis === 'width' ? dims.minX : dims.minY;
    const maxVal = axis === 'width' ? dims.maxX : dims.maxY;

    if (direction === 'positive') {
      return coord >= maxVal - TOLERANCE ? delta : 0;
    }
    if (direction === 'negative') {
      return coord <= minVal + TOLERANCE ? -delta : 0;
    }
    // center
    const halfDelta = delta / 2;
    if (coord >= maxVal - TOLERANCE) return halfDelta;
    if (coord <= minVal + TOLERANCE) return -halfDelta;
    return 0;
  };

  if (propagation === 'push_neighbors') {
    for (const vId of levelVertexIds) {
      const v = verticesMap.get(vId);
      if (!v) continue;
      const shift = computeShiftForCoord(axis === 'width' ? v.x : v.y);
      if (shift !== 0) {
        if (axis === 'width') {
          v.x = Number((v.x + shift).toFixed(3));
        } else {
          v.y = Number((v.y + shift).toFixed(3));
        }
      }
    }
  } else {
    if (axis === 'width') {
      if (direction === 'positive') {
        for (const vId of space.boundaryVertexIds) {
          const v = verticesMap.get(vId);
          if (v && Math.abs(v.x - dims.maxX) <= TOLERANCE) {
            v.x = Number((v.x + delta).toFixed(3));
          }
        }
      } else if (direction === 'negative') {
        for (const vId of space.boundaryVertexIds) {
          const v = verticesMap.get(vId);
          if (v && Math.abs(v.x - dims.minX) <= TOLERANCE) {
            v.x = Number((v.x - delta).toFixed(3));
          }
        }
      } else if (direction === 'center') {
        const halfDelta = delta / 2;
        for (const vId of space.boundaryVertexIds) {
          const v = verticesMap.get(vId);
          if (v) {
            if (Math.abs(v.x - dims.maxX) <= TOLERANCE) {
              v.x = Number((v.x + halfDelta).toFixed(3));
            } else if (Math.abs(v.x - dims.minX) <= TOLERANCE) {
              v.x = Number((v.x - halfDelta).toFixed(3));
            }
          }
        }
      }
    } else {
      if (direction === 'positive') {
        for (const vId of space.boundaryVertexIds) {
          const v = verticesMap.get(vId);
          if (v && Math.abs(v.y - dims.maxY) <= TOLERANCE) {
            v.y = Number((v.y + delta).toFixed(3));
          }
        }
      } else if (direction === 'negative') {
        for (const vId of space.boundaryVertexIds) {
          const v = verticesMap.get(vId);
          if (v && Math.abs(v.y - dims.minY) <= TOLERANCE) {
            v.y = Number((v.y - delta).toFixed(3));
          }
        }
      } else if (direction === 'center') {
        const halfDelta = delta / 2;
        for (const vId of space.boundaryVertexIds) {
          const v = verticesMap.get(vId);
          if (v) {
            if (Math.abs(v.y - dims.maxY) <= TOLERANCE) {
              v.y = Number((v.y + halfDelta).toFixed(3));
            } else if (Math.abs(v.y - dims.minY) <= TOLERANCE) {
              v.y = Number((v.y - halfDelta).toFixed(3));
            }
          }
        }
      }
    }
  }

  const updatedVertices = project.vertices.map((v) => {
    const mod = verticesMap.get(v.id);
    return mod ? { ...v, x: mod.x, y: mod.y } : v;
  });

  if (propagation !== 'push_neighbors') {
    return {
      ...project,
      vertices: updatedVertices,
      meta: { ...project.meta, updatedAt: Date.now() }
    };
  }

  // En modo push_neighbors, trasladar solidariamente los nodos y elementos del nivel activo
  // que residen en el semiespacio empujado (sin alterar otros niveles).
  const shiftPoint = (pt: { x: number; y: number }) => {
    const shift = computeShiftForCoord(axis === 'width' ? pt.x : pt.y);
    if (shift === 0) return pt;
    return axis === 'width'
      ? { x: Number((pt.x + shift).toFixed(3)), y: pt.y }
      : { x: pt.x, y: Number((pt.y + shift).toFixed(3)) };
  };

  const updatedElements = project.electricalElements.map((el) => {
    if (el.levelId !== levelId) return el;
    const moved = shiftPoint(el);
    return moved === el ? el : { ...el, x: moved.x, y: moved.y };
  });

  const updatedPanels = (project.panels || []).map((p) => {
    if (p.levelId !== levelId || p.isPlaced === false) return p;
    const moved = shiftPoint(p);
    return moved === p ? p : { ...p, x: moved.x, y: moved.y };
  });

  const updatedColumns = (project.columns || []).map((col) => {
    if (col.levelId !== levelId) return col;
    const moved = shiftPoint(col);
    return moved === col ? col : { ...col, x: moved.x, y: moved.y };
  });

  const updatedBeams = (project.beams || []).map((b) => {
    if (b.levelId !== levelId) return b;
    const s = shiftPoint({ x: b.startX, y: b.startY });
    const e = shiftPoint({ x: b.endX, y: b.endY });
    if (s.x === b.startX && s.y === b.startY && e.x === b.endX && e.y === b.endY) return b;
    return { ...b, startX: s.x, startY: s.y, endX: e.x, endY: e.y };
  });

  return {
    ...project,
    vertices: updatedVertices,
    electricalElements: updatedElements,
    panels: updatedPanels,
    columns: updatedColumns,
    beams: updatedBeams,
    meta: { ...project.meta, updatedAt: Date.now() }
  };
}
