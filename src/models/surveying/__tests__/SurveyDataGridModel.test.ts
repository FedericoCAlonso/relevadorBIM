import { describe, it, expect } from 'vitest';
import { createEmptyProject } from '../../architecture/BuildingProject';
import { createDefaultLevel } from '../../architecture/Level';
import {
  buildSpaceGridRows,
  buildElementGridRows,
  buildConduitGridRows,
  buildCircuitGridRows
} from '../surveyDataGridModel';

describe('surveyDataGridModel — Planilla Rápida de Relevamiento', () => {
  const buildFixture = () => {
    const project = createEmptyProject('Obra Planilla');
    const pb = project.levels[0];
    const pa = createDefaultLevel('lvl-pa', 'Planta Alta');
    pa.order = 1;
    pa.elevationZ = 3.0;
    project.levels.push(pa);
    project.activeLevelId = pb.id;

    project.vertices = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 4, y: 0 },
      { id: 'v3', x: 4, y: 3 },
      { id: 'v4', x: 0, y: 3 }
    ];
    project.spaces = [
      {
        id: 'sp-pb',
        name: 'Living',
        category: 'living',
        levelId: pb.id,
        ceilingHeight: 2.7,
        floorElevation: 0.15,
        boundaryVertexIds: ['v1', 'v2', 'v3', 'v4'],
        wallIds: []
      },
      {
        id: 'sp-pa',
        name: 'Dormitorio PA',
        category: 'dormitorio',
        levelId: pa.id,
        ceilingHeight: 2.6,
        floorElevation: 0,
        boundaryVertexIds: ['v1', 'v2', 'v3', 'v4'],
        wallIds: []
      }
    ];
    project.panels = [
      {
        id: 'pan-1',
        name: 'TP',
        type: 'principal',
        levelId: pb.id,
        spaceId: 'sp-pb',
        x: 0,
        y: 0,
        heightZ: 1.4,
        isPlaced: true,
        incomings: []
      }
    ];
    project.circuits = [
      {
        id: 'c1',
        panelId: 'pan-1',
        name: 'C1 Iluminación',
        type: 'IUG',
        voltageV: 220,
        color: '#2563eb',
        wireSectionBaseMM2: 1.5,
        breakerAmperageA: 10
      }
    ];
    project.electricalElements = [
      {
        id: 'el-1',
        levelId: pb.id,
        spaceId: 'sp-pb',
        x: 2,
        y: 1.5,
        heightZ: 2.7,
        symbolId: 'sym-planta-boca-techo',
        placement: 'ceiling',
        circuitId: 'c1',
        label: 'B1',
        returnRef: 'a'
      },
      {
        id: 'el-2',
        levelId: pb.id,
        spaceId: 'sp-pb',
        x: 0.5,
        y: 0,
        heightZ: 1.2,
        symbolId: 'sym-planta-llave-1',
        placement: 'wall',
        circuitId: 'c1',
        label: 'LL1',
        returnRef: 'a'
      },
      {
        id: 'el-pa',
        levelId: pa.id,
        spaceId: 'sp-pa',
        x: 2,
        y: 1,
        heightZ: 2.6,
        symbolId: 'sym-planta-boca-techo',
        placement: 'ceiling',
        circuitId: 'c1',
        label: 'B2'
      }
    ];
    project.conduits = [
      {
        id: 'cond-1',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'el-1',
        toElementId: 'el-2',
        fromLevelId: pb.id,
        toLevelId: pb.id,
        diameterMM: 19,
        material: 'cano_rigido_pvc',
        isVerticalRiser: false,
        verificationStatus: 'presumed',
        routingPlane: 'ceiling_slab',
        conductors: [
          { role: 'fase', sectionMM2: 1.5 },
          { role: 'retorno', sectionMM2: 1.5, reference: 'a' }
        ]
      }
    ];
    return project;
  };

  it('filtra ambientes, bocas y cañerías por alcance (nivel activo vs toda la obra) y búsqueda textual', () => {
    const project = buildFixture();

    const activeSpaces = buildSpaceGridRows(project, 'active', '');
    expect(activeSpaces).toHaveLength(1);
    expect(activeSpaces[0].name).toBe('Living');
    expect(activeSpaces[0].floorElevation).toBeCloseTo(0.15, 2);
    expect(activeSpaces[0].areaM2).toBeCloseTo(12, 2);

    const allSpaces = buildSpaceGridRows(project, 'all', '');
    expect(allSpaces).toHaveLength(2);
    expect(buildSpaceGridRows(project, 'all', 'dormitorio')).toHaveLength(1);

    const activeElements = buildElementGridRows(project, 'active', '');
    expect(activeElements).toHaveLength(2);
    expect(buildElementGridRows(project, 'all', '')).toHaveLength(3);
    expect(buildElementGridRows(project, 'active', 'll1')).toHaveLength(1);

    const conduits = buildConduitGridRows(project, 'active', '');
    expect(conduits).toHaveLength(1);
    expect(conduits[0].fromLabel).toBe('B1');
    expect(conduits[0].toLabel).toBe('LL1');
    expect(conduits[0].verificationStatus).toBe('presumed');
    expect(conduits[0].effectiveLengthM).toBeGreaterThan(2);

    const circuits = buildCircuitGridRows(project, '');
    expect(circuits).toHaveLength(1);
    expect(circuits[0].assignedElementsCount).toBe(3);
    expect(circuits[0].panelName).toBe('TP');
  });
});
