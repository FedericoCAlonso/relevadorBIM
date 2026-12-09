import { describe, it, expect, beforeEach } from 'vitest';
import { createEmptyProject, type BuildingProject } from '../BuildingProject';
import { calculatePolygonArea } from '../Space';
import {
  getChamferableCornerInfo,
  chamferWallCorner,
  sampleQuadraticBezierWallPoints,
  curveWallWithSagitta
} from '../WallGeometryTransformEngine';
import { useProjectStore } from '../../../viewmodels/useProjectStore';

function buildRectRoomProject(): BuildingProject {
  const project = createEmptyProject('Test Geometría');
  const levelId = project.activeLevelId;
  project.vertices = [
    { id: 'v1', x: 0, y: 0 },
    { id: 'v2', x: 4, y: 0 },
    { id: 'v3', x: 4, y: 3 },
    { id: 'v4', x: 0, y: 3 }
  ];
  project.walls = [
    { id: 'w-top', levelId, startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.8 },
    { id: 'w-right', levelId, startVertexId: 'v2', endVertexId: 'v3', thickness: 0.15, height: 2.8 },
    { id: 'w-bottom', levelId, startVertexId: 'v3', endVertexId: 'v4', thickness: 0.15, height: 2.8 },
    { id: 'w-left', levelId, startVertexId: 'v4', endVertexId: 'v1', thickness: 0.15, height: 2.8 }
  ];
  project.spaces = [
    {
      id: 'sp-1',
      name: 'Balcón',
      category: 'balcon',
      levelId,
      ceilingHeight: 2.7,
      floorElevation: -0.05,
      boundaryVertexIds: ['v1', 'v2', 'v3', 'v4'],
      wallIds: ['w-top', 'w-right', 'w-bottom', 'w-left']
    }
  ];
  return project;
}

describe('WallGeometryTransformEngine — Chaflán de esquina y Curvatura Bézier por flecha', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. getChamferableCornerInfo detecta esquinas de 2 muros no colineales y descarta empalmes en T', () => {
    const project = buildRectRoomProject();
    const vMap = new Map(project.vertices.map((v) => [v.id, v]));

    const infoV2 = getChamferableCornerInfo({
      vertexId: 'v2',
      levelId: project.activeLevelId,
      walls: project.walls,
      verticesMap: vMap
    });
    expect(infoV2.canChamfer).toBe(true);
    expect(infoV2.maxDistanceM).toBeCloseTo(2.9, 2);

    // Agregar un tercer muro en v2 -> deja de ser esquina simple
    project.vertices.push({ id: 'v5', x: 6, y: 0 });
    project.walls.push({
      id: 'w-extra',
      levelId: project.activeLevelId,
      startVertexId: 'v2',
      endVertexId: 'v5',
      thickness: 0.15,
      height: 2.8
    });
    const infoT = getChamferableCornerInfo({
      vertexId: 'v2',
      levelId: project.activeLevelId,
      walls: project.walls,
      verticesMap: new Map(project.vertices.map((v) => [v.id, v]))
    });
    expect(infoT.canChamfer).toBe(false);
  });

  it('2. chamferWallCorner achaflana la esquina, actualiza el polígono del ambiente y reduce su área exactamente en d²/2', () => {
    const project = buildRectRoomProject();
    project.openings = [
      {
        id: 'op-1',
        wallId: 'w-right',
        type: 'door',
        distanceAlongWall: 1.2,
        width: 0.8,
        height: 2.0,
        sill: 0,
        swing: 'left_in'
      }
    ];

    const res = chamferWallCorner({
      vertexId: 'v2',
      chamferDistanceM: 0.6,
      project
    });

    expect(res).not.toBeNull();
    expect(res!.effectiveDistanceM).toBeCloseTo(0.6, 3);
    expect(res!.project.walls).toHaveLength(5);
    expect(res!.project.vertices.some((v) => v.id === 'v2')).toBe(false);

    // El área del rectángulo 4×3 = 12 m² debe perder un triángulo rectángulo 0.6×0.6/2 = 0.18 m² -> 11.82 m²
    const space = res!.project.spaces[0];
    expect(space.boundaryVertexIds).toHaveLength(5);
    expect(space.wallIds).toContain(res!.chamferWallId);
    const vMap = new Map(res!.project.vertices.map((v) => [v.id, v]));
    const poly = space.boundaryVertexIds.map((id) => vMap.get(id)!);
    expect(calculatePolygonArea(poly)).toBeCloseTo(11.82, 2);

    // La abertura en w-right (cuyo startVertexId era v2) debe haberse desplazado -0.6m
    const op = res!.project.openings[0];
    expect(op.distanceAlongWall).toBeCloseTo(0.6, 2);
  });

  it('3. sampleQuadraticBezierWallPoints alcanza exactamente la flecha central solicitada (positiva y negativa)', () => {
    const ptsPos = sampleQuadraticBezierWallPoints({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.5, 6);
    expect(ptsPos).toHaveLength(7);
    // Punto medio exacto (índice 3 de 0..6): x=2, y=+0.5
    expect(ptsPos[3].x).toBeCloseTo(2.0, 3);
    expect(ptsPos[3].y).toBeCloseTo(0.5, 3);

    const ptsNeg = sampleQuadraticBezierWallPoints({ x: 0, y: 0 }, { x: 4, y: 0 }, -0.45, 4);
    expect(ptsNeg).toHaveLength(5);
    expect(ptsNeg[2].x).toBeCloseTo(2.0, 3);
    expect(ptsNeg[2].y).toBeCloseTo(-0.45, 3);
  });

  it('4. curveWallWithSagitta reemplaza un muro por poligonal curva, preserva el recinto y redistribuye aberturas', () => {
    const project = buildRectRoomProject();
    project.openings = [
      {
        id: 'op-win',
        wallId: 'w-bottom',
        type: 'window',
        distanceAlongWall: 1.5,
        width: 1.0,
        height: 1.1,
        sill: 1.0,
        swing: 'none'
      }
    ];

    // En w-bottom (v3=(4,3) -> v4=(0,3)), la normal izquierda (-dy, dx) = (0, -1) apunta hacia el interior (-Y),
    // por lo que sagittaM = -0.6 abomba el balcón hacia afuera (+Y) ensanchando el centro
    const res = curveWallWithSagitta({
      wallId: 'w-bottom',
      sagittaM: -0.6,
      segments: 6,
      project
    });

    expect(res).not.toBeNull();
    expect(res!.createdWallIds).toHaveLength(6);
    expect(res!.createdVertexIds).toHaveLength(5);
    expect(res!.project.walls).toHaveLength(9); // 3 originales + 6 curvos

    // El balcón ensanchado hacia afuera debe tener mayor superficie que 12 m²
    const space = res!.project.spaces[0];
    expect(space.boundaryVertexIds).toHaveLength(9); // 4 originales + 5 intermedios
    const vMap = new Map(res!.project.vertices.map((v) => [v.id, v]));
    const poly = space.boundaryVertexIds.map((id) => vMap.get(id)!);
    const area = calculatePolygonArea(poly);
    // Área extra de una parábola de base 4m y flecha 0.6m ≈ (2/3) * 4 * 0.6 = 1.6 m² -> ~13.55 m²
    expect(area).toBeGreaterThan(13.3);
    expect(area).toBeLessThan(13.7);

    // La abertura fue reubicada a uno de los tramos curvos
    expect(res!.createdWallIds).toContain(res!.project.openings[0].wallId);
  });

  it('5. Store actions chamferCornerVertex y curveWallBySagitta soportan Undo atómico', () => {
    const seeded = buildRectRoomProject();
    useProjectStore.getState().loadProject(seeded);

    const chfId = useProjectStore.getState().chamferCornerVertex('v1', 0.5);
    expect(chfId).not.toBeNull();
    expect(useProjectStore.getState().project.walls).toHaveLength(5);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.walls).toHaveLength(4);

    const curvedIds = useProjectStore.getState().curveWallBySagitta('w-top', -0.4, 4);
    expect(curvedIds).toHaveLength(4);
    expect(useProjectStore.getState().project.walls).toHaveLength(7);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.walls).toHaveLength(4);
  });
});
