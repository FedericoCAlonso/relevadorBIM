import { describe, it, expect, beforeEach } from 'vitest';
import { translateSpace } from '../SpaceMoveEngine';
import { mergeCollinearDegree2Walls } from '../WallMergeEngine';
import { createEmptyProject, type BuildingProject } from '../BuildingProject';
import { createDefaultLevel } from '../Level';
import type { Wall, WallVertex } from '../Wall';
import type { Space } from '../Space';
import type { Opening } from '../Opening';
import { useProjectStore } from '../../../viewmodels/useProjectStore';

function buildRectWalls(params: {
  prefix: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  levelId?: string;
}): { vertices: WallVertex[]; walls: Wall[] } {
  const { prefix, x1, y1, x2, y2, levelId = 'level-pb' } = params;
  const v1: WallVertex = { id: `${prefix}-v1`, x: x1, y: y1 };
  const v2: WallVertex = { id: `${prefix}-v2`, x: x2, y: y1 };
  const v3: WallVertex = { id: `${prefix}-v3`, x: x2, y: y2 };
  const v4: WallVertex = { id: `${prefix}-v4`, x: x1, y: y2 };
  const walls: Wall[] = [
    { id: `${prefix}-w1`, levelId, startVertexId: v1.id, endVertexId: v2.id, thickness: 0.15, height: 2.7 },
    { id: `${prefix}-w2`, levelId, startVertexId: v2.id, endVertexId: v3.id, thickness: 0.15, height: 2.7 },
    { id: `${prefix}-w3`, levelId, startVertexId: v3.id, endVertexId: v4.id, thickness: 0.15, height: 2.7 },
    { id: `${prefix}-w4`, levelId, startVertexId: v4.id, endVertexId: v1.id, thickness: 0.15, height: 2.7 }
  ];
  return { vertices: [v1, v2, v3, v4], walls };
}

describe('SpaceMoveOverlapAndSplit — Superposición, recorte en L y separación limpia', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. Al mover un ambiente superpuesto sobre muros continuos sin partir (caso voz), NO deja una copia fantasma en el origen', () => {
    // Escenario real reportado:
    // Room A (0,0)-(4,4) y Room B superpuesto en su mitad derecha (2,0)-(4,4) con muros continuos sin partir
    const roomA = buildRectWalls({ prefix: 'a', x1: 0, y1: 0, x2: 4, y2: 4 });
    const roomB = buildRectWalls({ prefix: 'b', x1: 2, y1: 0, x2: 4, y2: 4 });

    const base = createEmptyProject('Superpuestos');
    const store = useProjectStore.getState();
    store.loadProject({
      ...base,
      levels: [createDefaultLevel('level-pb', 'PB')],
      activeLevelId: 'level-pb',
      vertices: [...roomA.vertices, ...roomB.vertices],
      walls: [...roomA.walls, ...roomB.walls],
      spaces: [],
      openings: [],
      electricalElements: [],
      conduits: []
    });

    store.autoDetectSpaces();
    let proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);

    // Identificar el sub-recinto derecho (2,0)-(4,4) cuyo techo/piso está cubierto por los muros largos de A
    const vMapBefore = new Map(proj.vertices.map((v) => [v.id, v]));
    const rightSpace = proj.spaces.find((sp) => {
      const xs = sp.boundaryVertexIds.map((id) => vMapBefore.get(id)!.x);
      return Math.min(...xs) >= 1.9;
    })!;
    expect(rightSpace).toBeDefined();

    // Mover el recinto derecho +6m hacia el Este para separarlo
    store.moveSpace(rightSpace.id, { x: 6, y: 0 });
    proj = useProjectStore.getState().project;

    // Debe haber exactamente 2 ambientes (el izquierdo en 0..2 y el movido en 8..10) — CERO copia en 2..4
    expect(proj.spaces).toHaveLength(2);

    const vMapAfter = new Map(proj.vertices.map((v) => [v.id, v]));
    const ranges = proj.spaces
      .map((sp) => {
        const xs = sp.boundaryVertexIds.map((id) => vMapAfter.get(id)!.x);
        return { minX: Math.min(...xs), maxX: Math.max(...xs) };
      })
      .sort((a, b) => a.minX - b.minX);

    expect(ranges[0].minX).toBeCloseTo(0, 2);
    expect(ranges[0].maxX).toBeCloseTo(2, 2);
    expect(ranges[1].minX).toBeCloseTo(8, 2);
    expect(ranges[1].maxX).toBeCloseTo(10, 2);
  });

  it('2. Recorte en L: Baño superpuesto en esquina de Cocina se separa dejando Cocina en L limpia y sin ambiente fantasma en la muesca', () => {
    // Living (0,0)-(4,4), Cocina (4,0)-(7,4), y Baño (4,0)-(6,2) anclado dentro de Cocina
    const living = buildRectWalls({ prefix: 'liv', x1: 0, y1: 0, x2: 4, y2: 4 });
    const cocina = buildRectWalls({ prefix: 'coc', x1: 4, y1: 0, x2: 7, y2: 4 });
    const bano = buildRectWalls({ prefix: 'ban', x1: 4, y1: 0, x2: 6, y2: 2 });

    const base = createEmptyProject('Recorte L');
    const store = useProjectStore.getState();
    store.loadProject({
      ...base,
      levels: [createDefaultLevel('level-pb', 'PB')],
      activeLevelId: 'level-pb',
      vertices: [...living.vertices, ...cocina.vertices, ...bano.vertices],
      walls: [...living.walls, ...cocina.walls, ...bano.walls],
      spaces: [],
      openings: [],
      electricalElements: [],
      conduits: []
    });

    store.autoDetectSpaces();
    let proj = useProjectStore.getState().project;
    // Living + Baño (4..6, 0..2) + Cocina en L (6 vértices)
    expect(proj.spaces).toHaveLength(3);

    const vMap = new Map(proj.vertices.map((v) => [v.id, v]));
    const banoSpace = proj.spaces.find((sp) => {
      const pts = sp.boundaryVertexIds.map((id) => vMap.get(id)!);
      const minX = Math.min(...pts.map((p) => p.x));
      const maxX = Math.max(...pts.map((p) => p.x));
      const maxY = Math.max(...pts.map((p) => p.y));
      return minX >= 3.9 && maxX <= 6.1 && maxY <= 2.1;
    })!;
    expect(banoSpace).toBeDefined();

    // Sacar el Baño de la muesca llevándolo lejos (+10m en X)
    store.moveSpace(banoSpace.id, { x: 10, y: 0 });
    proj = useProjectStore.getState().project;

    // Siguen existiendo exactamente 3 ambientes: Living, Cocina en L, y Baño en x=14..16 (nunca 4)
    expect(proj.spaces).toHaveLength(3);

    const vMapAfter = new Map(proj.vertices.map((v) => [v.id, v]));
    const movedBano = proj.spaces.find((sp) => {
      const xs = sp.boundaryVertexIds.map((id) => vMapAfter.get(id)!.x);
      return Math.min(...xs) >= 13.9;
    });
    expect(movedBano).toBeDefined();

    // No debe quedar ningún muro cerrando el borde superior de la muesca (4,0)-(6,0)
    const wallClosingNotch = proj.walls.some((w) => {
      const a = vMapAfter.get(w.startVertexId);
      const b = vMapAfter.get(w.endVertexId);
      if (!a || !b) return false;
      const isY0 = Math.abs(a.y) < 0.05 && Math.abs(b.y) < 0.05;
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      return isY0 && minX < 5.9 && maxX > 4.1;
    });
    expect(wallClosingNotch).toBe(false);
  });

  it('3. Al separar un ambiente adyacente, NO clona la puerta de la pared compartida y re-unifica cicatrices colineales en el vecino', () => {
    // Living (0,0)-(4,6) con muro derecho partido en 3 tramos por un Baño adosado en (4,1)-(7,4)
    const base = createEmptyProject('Limpieza T y Puerta');
    const vertices: WallVertex[] = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 4, y: 0 },
      { id: 'v3', x: 4, y: 1 },
      { id: 'v4', x: 4, y: 4 },
      { id: 'v5', x: 4, y: 6 },
      { id: 'v6', x: 0, y: 6 },
      { id: 'v7', x: 7, y: 1 },
      { id: 'v8', x: 7, y: 4 }
    ];
    const walls: Wall[] = [
      { id: 'w-top', levelId: 'level-pb', startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.7 },
      { id: 'w-e1', levelId: 'level-pb', startVertexId: 'v2', endVertexId: 'v3', thickness: 0.15, height: 2.7 },
      { id: 'w-e-shared', levelId: 'level-pb', startVertexId: 'v3', endVertexId: 'v4', thickness: 0.15, height: 2.7 },
      { id: 'w-e3', levelId: 'level-pb', startVertexId: 'v4', endVertexId: 'v5', thickness: 0.15, height: 2.7 },
      { id: 'w-bot', levelId: 'level-pb', startVertexId: 'v5', endVertexId: 'v6', thickness: 0.15, height: 2.7 },
      { id: 'w-left', levelId: 'level-pb', startVertexId: 'v6', endVertexId: 'v1', thickness: 0.15, height: 2.7 },
      { id: 'w-b1', levelId: 'level-pb', startVertexId: 'v3', endVertexId: 'v7', thickness: 0.15, height: 2.7 },
      { id: 'w-b2', levelId: 'level-pb', startVertexId: 'v7', endVertexId: 'v8', thickness: 0.15, height: 2.7 },
      { id: 'w-b3', levelId: 'level-pb', startVertexId: 'v8', endVertexId: 'v4', thickness: 0.15, height: 2.7 }
    ];
    const sharedDoor: Opening = {
      id: 'op-shared-1',
      wallId: 'w-e-shared',
      type: 'door',
      width: 0.8,
      height: 2.05,
      sill: 0,
      distanceAlongWall: 1.0,
      swing: 'left_in'
    };
    const spaces: Space[] = [
      {
        id: 'sp-living',
        name: 'Living',
        category: 'living',
        levelId: 'level-pb',
        ceilingHeight: 2.7,
        floorElevation: 0,
        boundaryVertexIds: ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'],
        wallIds: ['w-top', 'w-e1', 'w-e-shared', 'w-e3', 'w-bot', 'w-left']
      },
      {
        id: 'sp-bano',
        name: 'Baño',
        category: 'bano',
        levelId: 'level-pb',
        ceilingHeight: 2.7,
        floorElevation: 0,
        boundaryVertexIds: ['v3', 'v7', 'v8', 'v4'],
        wallIds: ['w-b1', 'w-b2', 'w-b3', 'w-e-shared']
      }
    ];

    const project: BuildingProject = {
      ...base,
      levels: [createDefaultLevel('level-pb', 'PB')],
      activeLevelId: 'level-pb',
      vertices,
      walls,
      openings: [sharedDoor],
      spaces,
      electricalElements: [],
      conduits: []
    };

    // Separar Baño hacia la derecha (+5m)
    const moved = translateSpace({ spaceId: 'sp-bano', delta: { x: 5, y: 0 }, project });

    // 1. La puerta NO debe haberse duplicado (solo queda 1 puerta en Living, nunca 2)
    expect(moved.openings).toHaveLength(1);
    const living = moved.spaces.find((s) => s.id === 'sp-living')!;
    expect(living.wallIds).toContain(moved.openings[0].wallId);
    // Su distancia acumulada sobre el muro este re-unificado (4,0)->(4,6) es 1.0 + 1.0 = 2.0m
    expect(moved.openings[0].distanceAlongWall).toBeCloseTo(2.0, 2);

    // 2. El muro este del Living (antes dividido en 3 tramos w-e1, w-e-shared, w-e3) se re-unificó en 1 solo muro
    expect(living.wallIds).toHaveLength(4);
    expect(moved.walls).toHaveLength(8); // 4 de Living + 4 de Baño
  });

  it('4. mergeCollinearDegree2Walls preserva intactos los muros de otros niveles', () => {
    const base = createEmptyProject('Multinivel Colineal');
    const project: BuildingProject = {
      ...base,
      levels: [
        createDefaultLevel('level-pb', 'PB'),
        createDefaultLevel('level-pa', 'PA', 2.8)
      ],
      activeLevelId: 'level-pb',
      vertices: [
        { id: 'pb-1', x: 0, y: 0 },
        { id: 'pb-2', x: 2, y: 0 },
        { id: 'pb-3', x: 5, y: 0 },
        { id: 'pa-1', x: 0, y: 0 },
        { id: 'pa-2', x: 2, y: 0 },
        { id: 'pa-3', x: 5, y: 0 }
      ],
      walls: [
        { id: 'w-pb-1', levelId: 'level-pb', startVertexId: 'pb-1', endVertexId: 'pb-2', thickness: 0.15, height: 2.7 },
        { id: 'w-pb-2', levelId: 'level-pb', startVertexId: 'pb-2', endVertexId: 'pb-3', thickness: 0.15, height: 2.7 },
        { id: 'w-pa-1', levelId: 'level-pa', startVertexId: 'pa-1', endVertexId: 'pa-2', thickness: 0.15, height: 2.7 },
        { id: 'w-pa-2', levelId: 'level-pa', startVertexId: 'pa-2', endVertexId: 'pa-3', thickness: 0.15, height: 2.7 }
      ],
      spaces: [],
      openings: [],
      electricalElements: [],
      conduits: []
    };

    const merged = mergeCollinearDegree2Walls({ project, levelId: 'level-pb' });
    expect(merged.walls.filter((w) => w.levelId === 'level-pb')).toHaveLength(1);
    expect(merged.walls.filter((w) => w.levelId === 'level-pa')).toHaveLength(2);
  });

  it('5. Ciclo completo (pegar -> despegar -> volver a pegar tocándose cara-a-cara -> separar): fusiona sin paredes paralelas y no deja copia en L', () => {
    const store = useProjectStore.getState();

    // Paso 1: Generar dos ambientes con pared compartida (Living 4x4 + Cocina 3x4)
    store.applySchematicDrafts({
      drafts: [
        {
          id: 'r1',
          name: 'Living',
          category: 'living',
          widthM: 4.0,
          lengthM: 4.0,
          wallThicknessM: 0.15,
          parentRoomId: null,
          attachSide: 'east',
          alignment: 'start',
          offsetM: 0
        },
        {
          id: 'r2',
          name: 'Cocina',
          category: 'cocina',
          widthM: 3.0,
          lengthM: 4.0,
          wallThicknessM: 0.15,
          parentRoomId: 'r1',
          attachSide: 'east',
          alignment: 'start',
          offsetM: 0
        }
      ],
      generatePresumedConduits: false
    });

    let proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(7);

    // Paso 2: Despegar Cocina +2m hacia el Este
    const cocinaStep2 = proj.spaces.find((s) => s.name === 'Cocina')!;
    store.moveSpace(cocinaStep2.id, { x: 2.0, y: 0 });
    proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(8);
    expect(proj.vertices).toHaveLength(8);

    // Paso 3A: Volver a pegar Cocina dejándola tocándose cara-a-cara (15 cm entre ejes y 4 cm desfasada en Y)
    const cocinaStep3a = proj.spaces.find((s) => s.name === 'Cocina')!;
    store.moveSpace(cocinaStep3a.id, { x: -1.85, y: 0.04 });
    proj = useProjectStore.getState().project;

    // Debe haberse imantado rígidamente eje-con-eje y fusionado en 1 sola medianera (7 muros, 6 vértices, 2 ambientes)
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(7);
    expect(proj.vertices).toHaveLength(6);

    // Paso 4A: Volver a separar Cocina (+3m al Este): NO debe quedar ninguna copia ni L residual
    const cocinaStep4a = proj.spaces.find((s) => s.name === 'Cocina')!;
    store.moveSpace(cocinaStep4a.id, { x: 3.0, y: 0 });
    proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(8);
    expect(proj.vertices).toHaveLength(8);

    // Paso 3B: Volver a pegar Cocina pisando 10 cm sobre la pared de Living y desfasada 6 cm en Y (caso que antes dejaba L de 2 muros)
    const cocinaStep3b = proj.spaces.find((s) => s.name === 'Cocina')!;
    store.moveSpace(cocinaStep3b.id, { x: -3.10, y: 0.06 });
    proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(7);
    expect(proj.vertices).toHaveLength(6);

    // Paso 4B: Separar nuevamente (+2.5m al Este): exactamente 8 muros (4 + 4), cero restos en L
    const cocinaStep4b = proj.spaces.find((s) => s.name === 'Cocina')!;
    store.moveSpace(cocinaStep4b.id, { x: 2.5, y: 0 });
    proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(8);
    expect(proj.vertices).toHaveLength(8);
  });
});
