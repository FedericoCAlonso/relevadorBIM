import { describe, it, expect, beforeEach } from 'vitest';
import { translateSpace, detachSpaceBoundary } from '../SpaceMoveEngine';
import { createEmptyProject, type BuildingProject } from '../BuildingProject';
import { createDefaultLevel } from '../Level';
import type { Wall, WallVertex } from '../Wall';
import type { Space } from '../Space';
import type { Opening } from '../Opening';
import type { ElectricalElement } from '../../electrical/ElectricalModel';
import { useProjectStore } from '../../../viewmodels/useProjectStore';

function makeRectRoom(params: {
  prefix: string;
  spaceId: string;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  levelId?: string;
}): { vertices: WallVertex[]; walls: Wall[]; space: Space } {
  const { prefix, spaceId, name, x1, y1, x2, y2, levelId = 'lvl-1' } = params;
  const v1: WallVertex = { id: `${prefix}-v1`, x: x1, y: y1 };
  const v2: WallVertex = { id: `${prefix}-v2`, x: x2, y: y1 };
  const v3: WallVertex = { id: `${prefix}-v3`, x: x2, y: y2 };
  const v4: WallVertex = { id: `${prefix}-v4`, x: x1, y: y2 };

  const w1: Wall = { id: `${prefix}-w1`, levelId, startVertexId: v1.id, endVertexId: v2.id, thickness: 0.15, height: 2.6, justification: 'interior' };
  const w2: Wall = { id: `${prefix}-w2`, levelId, startVertexId: v2.id, endVertexId: v3.id, thickness: 0.15, height: 2.6, justification: 'interior' };
  const w3: Wall = { id: `${prefix}-w3`, levelId, startVertexId: v3.id, endVertexId: v4.id, thickness: 0.15, height: 2.6, justification: 'interior' };
  const w4: Wall = { id: `${prefix}-w4`, levelId, startVertexId: v4.id, endVertexId: v1.id, thickness: 0.15, height: 2.6, justification: 'interior' };

  const space: Space = {
    id: spaceId,
    name,
    category: 'living',
    levelId,
    ceilingHeight: 2.6,
    floorElevation: 0,
    boundaryVertexIds: [v1.id, v2.id, v3.id, v4.id],
    wallIds: [w1.id, w2.id, w3.id, w4.id]
  };

  return { vertices: [v1, v2, v3, v4], walls: [w1, w2, w3, w4], space };
}

function buildProject(rooms: Array<ReturnType<typeof makeRectRoom>>): BuildingProject {
  const base = createEmptyProject('Test Fusion');
  return {
    ...base,
    levels: [createDefaultLevel('lvl-1', 'PB')],
    activeLevelId: 'lvl-1',
    vertices: rooms.flatMap((r) => r.vertices),
    walls: rooms.flatMap((r) => r.walls),
    spaces: rooms.map((r) => r.space),
    openings: [],
    electricalElements: [],
    conduits: []
  };
}

describe('SpaceMoveFusion — Fusión de paredes compartidas y cero muros extra', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. Al mover un ambiente contra la pared de otro (misma longitud), fusiona en 1 sola pared compartida sin muros duplicados', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'Living', x1: 0, y1: 0, x2: 4, y2: 4 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'Dormitorio', x1: 6, y1: 0, x2: 9, y2: 4 });
    const project = buildProject([roomA, roomB]);

    // Trasladar Dormitorio 2m a la izquierda para compartir pared x=4
    const moved = translateSpace({ spaceId: 'sp-b', delta: { x: -2, y: 0 }, project });

    // Debe haber exactamente 7 muros (4 + 4 - 1 fusionado) y 6 vértices (4 + 4 - 2 soldados)
    expect(moved.walls).toHaveLength(7);
    expect(moved.vertices).toHaveLength(6);

    const spA = moved.spaces.find((s) => s.id === 'sp-a')!;
    const spB = moved.spaces.find((s) => s.id === 'sp-b')!;
    // Ambos comparten el muro este original de Living ('a-w2')
    expect(spA.wallIds).toContain('a-w2');
    expect(spB.wallIds).toContain('a-w2');
    expect(moved.walls.some((w) => w.id === 'b-w4')).toBe(false);
  });

  it('2. Al mover un ambiente más corto sobre el tramo medio de un muro largo (empalme en T), parte el muro anfitrión y fusiona sin duplicar', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'Living', x1: 0, y1: 0, x2: 4, y2: 6 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'Baño', x1: 6, y1: 1, x2: 9, y2: 4 });
    const project = buildProject([roomA, roomB]);

    const moved = translateSpace({ spaceId: 'sp-b', delta: { x: -2, y: 0 }, project });

    // En x=4 el muro de 6m se divide en 3 segmentos: (4,0)-(4,1), (4,1)-(4,4) [compartido], (4,4)-(4,6)
    // Total muros: 3 otros de A + 3 tramos en x=4 + 3 otros de B = 9 muros (nunca 10)
    expect(moved.walls).toHaveLength(9);

    // Verificar que no existan dos muros con el mismo par de vértices
    const edgeKeys = moved.walls.map((w) =>
      w.startVertexId < w.endVertexId
        ? `${w.startVertexId}--${w.endVertexId}`
        : `${w.endVertexId}--${w.startVertexId}`
    );
    expect(new Set(edgeKeys).size).toBe(moved.walls.length);
  });

  it('3. Al mover un ambiente más largo sobre una pared más corta existente, parte el muro movido y fusiona el tramo común', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'Baño', x1: 0, y1: 1, x2: 4, y2: 4 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'Living', x1: 6, y1: 0, x2: 9, y2: 6 });
    const project = buildProject([roomA, roomB]);

    const moved = translateSpace({ spaceId: 'sp-b', delta: { x: -2, y: 0 }, project });

    // 3 otros de A + 1 muro compartido (4,1)-(4,4) + 2 extensiones de B (4,0)-(4,1) y (4,4)-(4,6) + 3 otros de B = 9 muros
    expect(moved.walls).toHaveLength(9);
    expect(moved.walls.some((w) => w.id === 'a-w2')).toBe(true);
  });

  it('4. Solapamiento escalonado (staggered): divide ambos muros y fusiona únicamente el segmento superpuesto', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'A', x1: 0, y1: 0, x2: 4, y2: 4 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'B', x1: 6, y1: 2, x2: 9, y2: 6 });
    const project = buildProject([roomA, roomB]);

    const moved = translateSpace({ spaceId: 'sp-b', delta: { x: -2, y: 0 }, project });

    // En x=4 deben quedar exactamente 3 tramos: (4,0)-(4,2), (4,2)-(4,4) compartido, (4,4)-(4,6)
    // Total: 3 otros de A + 3 tramos en x=4 + 3 otros de B = 9 muros
    expect(moved.walls).toHaveLength(9);
    const edgeKeys = moved.walls.map((w) =>
      w.startVertexId < w.endVertexId
        ? `${w.startVertexId}--${w.endVertexId}`
        : `${w.endVertexId}--${w.startVertexId}`
    );
    expect(new Set(edgeKeys).size).toBe(9);
  });

  it('5. Al desacoplar un ambiente adosado en T a un muro continuo largo (sin partir), NO clona el muro largo entero ni dibuja una pared extra', () => {
    // Living (0,0)-(10,4) con muro continuo w1 (0,0)->(10,0)
    // Balcón (2,0)-(6,-2) detectado con nodos virtuales v_t1(2,0) y v_t2(6,0) y wallIds=['w1', ...]
    const base = createEmptyProject('Test T-Detach');
    const vertices: WallVertex[] = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 10, y: 0 },
      { id: 'v3', x: 10, y: 4 },
      { id: 'v4', x: 0, y: 4 },
      { id: 'v_t1', x: 2, y: 0 },
      { id: 'v_t2', x: 6, y: 0 },
      { id: 'v_b1', x: 6, y: -2 },
      { id: 'v_b2', x: 2, y: -2 }
    ];
    const walls: Wall[] = [
      { id: 'w1', levelId: 'lvl-1', startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.6 },
      { id: 'w2', levelId: 'lvl-1', startVertexId: 'v2', endVertexId: 'v3', thickness: 0.15, height: 2.6 },
      { id: 'w3', levelId: 'lvl-1', startVertexId: 'v3', endVertexId: 'v4', thickness: 0.15, height: 2.6 },
      { id: 'w4', levelId: 'lvl-1', startVertexId: 'v4', endVertexId: 'v1', thickness: 0.15, height: 2.6 },
      { id: 'wb1', levelId: 'lvl-1', startVertexId: 'v_t2', endVertexId: 'v_b1', thickness: 0.15, height: 2.6 },
      { id: 'wb2', levelId: 'lvl-1', startVertexId: 'v_b1', endVertexId: 'v_b2', thickness: 0.15, height: 2.6 },
      { id: 'wb3', levelId: 'lvl-1', startVertexId: 'v_b2', endVertexId: 'v_t1', thickness: 0.15, height: 2.6 }
    ];
    const spaces: Space[] = [
      {
        id: 'sp-living',
        name: 'Living',
        category: 'living',
        levelId: 'lvl-1',
        ceilingHeight: 2.6,
        floorElevation: 0,
        boundaryVertexIds: ['v1', 'v_t1', 'v_t2', 'v2', 'v3', 'v4'],
        wallIds: ['w1', 'w2', 'w3', 'w4']
      },
      {
        id: 'sp-balcon',
        name: 'Balcón',
        category: 'balcon',
        levelId: 'lvl-1',
        ceilingHeight: 2.6,
        floorElevation: 0,
        boundaryVertexIds: ['v_t1', 'v_t2', 'v_b1', 'v_b2'],
        wallIds: ['w1', 'wb1', 'wb2', 'wb3']
      }
    ];

    const project: BuildingProject = {
      ...base,
      levels: [createDefaultLevel('lvl-1', 'PB')],
      activeLevelId: 'lvl-1',
      vertices,
      walls,
      spaces
    };

    const detached = detachSpaceBoundary('sp-balcon', project);
    const balcon = detached.spaces.find((s) => s.id === 'sp-balcon')!;
    expect(balcon.wallIds).toHaveLength(4);

    // Ninguna pared del balcón desacoplado puede medir 10m; su ancho máximo es 4m
    const vMap = new Map(detached.vertices.map((v) => [v.id, v]));
    for (const wId of balcon.wallIds) {
      const w = detached.walls.find((item) => item.id === wId)!;
      const p1 = vMap.get(w.startVertexId)!;
      const p2 = vMap.get(w.endVertexId)!;
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      expect(len).toBeLessThanOrEqual(4.01);
    }
  });

  it('6. Migra aberturas y bocas eléctricas al muro sobreviviente durante la fusión sin duplicar puertas coincidentes', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'Living', x1: 0, y1: 0, x2: 4, y2: 4 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'Dormitorio', x1: 6, y1: 0, x2: 9, y2: 4 });
    const project = buildProject([roomA, roomB]);

    // Puerta en pared izquierda de Dormitorio (b-w4: (6,4)->(6,0), longitud 4m, a 0.5m de (6,4) con ancho 0.8m -> y=2.7..3.5)
    const doorB: Opening = {
      id: 'op-b1',
      wallId: 'b-w4',
      type: 'door',
      width: 0.8,
      height: 2.05,
      sill: 0,
      distanceAlongWall: 0.5,
      swing: 'left_in'
    };

    const swB: ElectricalElement = {
      id: 'el-sw-b',
      levelId: 'lvl-1',
      spaceId: 'sp-b',
      symbolId: 'sym-planta-llave-1p',
      placement: 'wall',
      wallId: 'b-w4',
      wallOffset: 1.0,
      side: 'left',
      x: 6.1,
      y: 3.0,
      heightZ: 1.1
    };

    project.openings = [doorB];
    project.electricalElements = [swB];

    const moved = translateSpace({ spaceId: 'sp-b', delta: { x: -2, y: 0 }, project });

    // La puerta migró al muro sobreviviente 'a-w2' (4,0)->(4,4) con distancia invertida: 4 - 0.5 - 0.8 = 2.7m
    expect(moved.openings).toHaveLength(1);
    expect(moved.openings[0].wallId).toBe('a-w2');
    expect(moved.openings[0].distanceAlongWall).toBeCloseTo(2.7, 2);

    // La llave migró a 'a-w2' con offset invertido (4 - 1.0 = 3.0m) y lado invertido ('right')
    const movedSw = moved.electricalElements.find((e) => e.id === 'el-sw-b')!;
    expect(movedSw.wallId).toBe('a-w2');
    expect(movedSw.wallOffset).toBeCloseTo(3.0, 2);
    expect(movedSw.side).toBe('right');
  });

  it('7. Flujo completo en Store: mover ambiente de un lado al otro de una casa con autoDetectSpaces y Undo atómico', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'Living', x1: 0, y1: 0, x2: 4, y2: 4 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'Cocina', x1: 6, y1: 0, x2: 9, y2: 4 });
    const initial = buildProject([roomA, roomB]);

    const store = useProjectStore.getState();
    store.loadProject(initial);

    // Paso 1: Pegar Cocina al lado Este de Living (delta x = -2)
    store.moveSpace('sp-b', { x: -2, y: 0 });
    let proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(7);
    expect(proj.spaces.map((s) => s.name).sort()).toEqual(['Cocina', 'Living']);

    // Paso 2: Mover Cocina desde el lado Este hacia el lado Oeste de Living (delta x = -7)
    const cocinaId = proj.spaces.find((s) => s.name === 'Cocina')!.id;
    store.moveSpace(cocinaId, { x: -7, y: 0 });
    proj = useProjectStore.getState().project;

    // Sigue habiendo exactamente 2 ambientes y 7 muros (0 paredes extra)
    expect(proj.spaces).toHaveLength(2);
    expect(proj.walls).toHaveLength(7);
    expect(proj.vertices).toHaveLength(6);
    expect(proj.spaces.map((s) => s.name).sort()).toEqual(['Cocina', 'Living']);

    // Undo restaura exactamente el estado anterior (Cocina en lado Este)
    useProjectStore.getState().undo();
    proj = useProjectStore.getState().project;
    expect(proj.walls).toHaveLength(7);
    expect(proj.spaces).toHaveLength(2);
  });

  it('8. Fusión con pequeño desfase perpendicular (3 cm) al aterrizar contra una pared compartida', () => {
    const roomA = makeRectRoom({ prefix: 'a', spaceId: 'sp-a', name: 'Living', x1: 0, y1: 0, x2: 4, y2: 4 });
    const roomB = makeRectRoom({ prefix: 'b', spaceId: 'sp-b', name: 'Estudio', x1: 6, y1: 0, x2: 9, y2: 4 });
    const project = buildProject([roomA, roomB]);

    // Aterriza a x = 4.03 (3cm de desfase)
    const moved = translateSpace({ spaceId: 'sp-b', delta: { x: -1.97, y: 0 }, project });

    // Debe soldarse limpiamente a x=4 y fusionarse en 7 muros (sin doble pared paralela)
    expect(moved.walls).toHaveLength(7);
    expect(moved.vertices).toHaveLength(6);
  });
});
