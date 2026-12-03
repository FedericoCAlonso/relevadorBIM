/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRUEBAS DE REGRESIÓN (OLA 2 — P1 AUDITORÍA): AuditP1Regressions.test.ts
 * Verifica unificación métrica de cañerías, física eléctrica, aislamiento
 * multinivel, limpieza de referencias huérfanas, exportadores DXF/CSV y
 * fuente única de configuración.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { useProjectStore } from '../useProjectStore';
import { createEmptyProject } from '../../models/architecture/BuildingProject';
import { resolveConduitEffectiveLengthM } from '../../models/electrical/conduitMetrics';
import {
  calculateVoltageDropPercent,
  calculateConduitOccupancyFactor
} from '../../models/electrical/electricalPhysics';
import { calculateCorrectedAmpacity } from '../../models/electrical/cableManufacturerCatalog';
import { computeElectricalReport } from '../useElectricalReportViewModel';
import { splitWallAtDistance } from '../../models/architecture/WallSplitEngine';
import { deleteSpaceFromProject } from '../../models/architecture/SpaceDeleteEngine';
import { exportProjectToDxf } from '../../services/dxfExportService';
import {
  extractDetailedMaterialItems,
  exportProjectToFlexibleCsv,
  escapeCsvCell
} from '../../services/materialExportService';
import { generarComputoCotizador, exportComputoToCsv } from '../../services/cotizadorBridge';
import {
  AEA_CONDUCTOR_COLORS as CONFIG_COLORS,
  AEA_NORMALIZED_PIPE_BEND_RADIUS_M
} from '../../config/aeaStandardsConfig';
import {
  AEA_CONDUCTOR_COLORS as MODEL_COLORS,
  NORMALIZED_PIPE_BEND_RADIUS_M
} from '../../models/electrical/electricalStandards';

describe('Auditoría P1 — Regresiones de Dominio, Multinivel y Exportadores (Ola 2)', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. resolveConduitEffectiveLengthM unifica additionalLengthM y ceilingHeightM entre reporte, CSV y cotizador', () => {
    const project = createEmptyProject('Obra Techo Alto');
    const levelId = project.activeLevelId;
    const circuit = project.circuits[0];

    project.spaces.push({
      id: 'sp-doble-altura',
      levelId,
      name: 'Hall Doble Altura',
      category: 'living',
      wallIds: [],
      boundaryVertexIds: [],
      ceilingHeight: 4.2,
      floorElevation: 0
    });

    project.electricalElements.push(
      {
        id: 'el-a',
        symbolId: 'sym-planta-toma',
        levelId,
        spaceId: 'sp-doble-altura',
        placement: 'wall',
        x: 0,
        y: 0,
        heightZ: 0.3,
        circuitId: circuit.id
      },
      {
        id: 'el-b',
        symbolId: 'sym-planta-toma',
        levelId,
        spaceId: 'sp-doble-altura',
        placement: 'wall',
        x: 3,
        y: 0,
        heightZ: 0.3,
        circuitId: circuit.id
      }
    );

    project.conduits.push({
      id: 'c-unif',
      fromElementId: 'el-a',
      toElementId: 'el-b',
      fromLevelId: levelId,
      toLevelId: levelId,
      diameterMM: 19,
      material: 'cano_rigido_pvc',
      routingPlane: 'ceiling_slab',
      additionalLengthM: 2.0,
      circuitId: circuit.id,
      circuitIds: [circuit.id],
      isVerticalRiser: false,
      conductors: [{ role: 'fase', sectionMM2: 2.5 }]
    });

    const levelsMap = new Map(project.levels.map((l) => [l.id, l]));
    const expectedLen = resolveConduitEffectiveLengthM({
      conduit: project.conduits[0],
      fromElement: project.electricalElements[0],
      toElement: project.electricalElements[1],
      levelsMap,
      spaces: project.spaces
    });
    // Planta 3m + subida (4.2-0.3=3.9) + bajada (3.9) + extra 2.0 = 12.8 * 1.10 = 14.08 m
    expect(expectedLen).toBeCloseTo(14.08, 2);

    const report = computeElectricalReport(project);
    const reportRow = report.reportRows.find((r) => r.circuitId === circuit.id);
    expect(reportRow?.lengthM).toBeCloseTo(expectedLen, 2);

    const items = extractDetailedMaterialItems(project);
    const conduitItem = items.find((i) => i.id === 'c-unif');
    expect(conduitItem?.quantity).toBeCloseTo(expectedLen, 2);

    const computo = generarComputoCotizador(project);
    expect(computo.cañeriasPorDiametro['Ø19 mm']).toBeCloseTo(Number(expectedLen.toFixed(1)), 1);
  });

  it('2. Física eléctrica: límite ΔV configurable, ocupación 53%/31%/35% + bandejas y ampacidad sin fallback a 1.5mm²', () => {
    // ΔV = ~3.8%: no cumple límite 3% (iluminación) pero sí límite 5% (tomas/FM)
    const vDropLighting = calculateVoltageDropPercent({
      currentA: 15,
      lengthM: 38,
      sectionMM2: 2.5,
      maxAllowedPercent: 3.0
    });
    const vDropPower = calculateVoltageDropPercent({
      currentA: 15,
      lengthM: 38,
      sectionMM2: 2.5,
      maxAllowedPercent: 5.0
    });
    expect(vDropLighting.deltaVPercent).toBeGreaterThan(3.0);
    expect(vDropLighting.deltaVPercent).toBeLessThan(5.0);
    expect(vDropLighting.isCompliant).toBe(false);
    expect(vDropPower.isCompliant).toBe(true);

    // Ocupación: 1 conductor -> 53%, 2 -> 31%, 3 -> 35%
    expect(
      calculateConduitOccupancyFactor({
        conduitDiameterMM: 19,
        conductors: [{ role: 'fase', sectionMM2: 2.5 }]
      }).maxAllowedPercent
    ).toBe(53);
    expect(
      calculateConduitOccupancyFactor({
        conduitDiameterMM: 19,
        conductors: [
          { role: 'fase', sectionMM2: 2.5 },
          { role: 'neutro', sectionMM2: 2.5 }
        ]
      }).maxAllowedPercent
    ).toBe(31);
    expect(
      calculateConduitOccupancyFactor({
        conduitDiameterMM: 19,
        conductors: [
          { role: 'fase', sectionMM2: 2.5 },
          { role: 'neutro', sectionMM2: 2.5 },
          { role: 'pe', sectionMM2: 2.5 }
        ]
      }).maxAllowedPercent
    ).toBe(35);

    // Ampacidad para 70 mm² no debe caer a 1.5 mm² (15A)
    const amp70 = calculateCorrectedAmpacity({ sectionMM2: 70, method: 'B2' });
    expect(amp70.baseAmpacityA).toBeGreaterThan(80);
  });

  it('3. splitWallAtDistance migra wallId/wallOffset de bocas y tableros montados en el muro partido', () => {
    const project = createEmptyProject('Split Muro');
    const lvl = project.activeLevelId;
    project.vertices = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 6, y: 0 }
    ];
    project.walls = [
      { id: 'w-host', levelId: lvl, startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.7 }
    ];
    project.electricalElements = [
      {
        id: 'el-left',
        symbolId: 'sym-planta-toma',
        levelId: lvl,
        spaceId: 'sp1',
        placement: 'wall',
        wallId: 'w-host',
        wallOffset: 1.0,
        x: 1.0,
        y: 0,
        heightZ: 0.3
      },
      {
        id: 'el-right',
        symbolId: 'sym-planta-toma',
        levelId: lvl,
        spaceId: 'sp1',
        placement: 'wall',
        wallId: 'w-host',
        wallOffset: 4.5,
        x: 4.5,
        y: 0,
        heightZ: 0.3
      }
    ];
    project.panels[0].wallId = 'w-host';
    project.panels[0].wallOffset = 5.0;
    project.panels[0].x = 5.0;
    project.panels[0].y = 0;

    const split = splitWallAtDistance({
      hostWallId: 'w-host',
      distanceM: 3.0,
      fromVertexId: 'v1',
      project
    })!;

    expect(split).not.toBeNull();
    const elLeft = split.project.electricalElements.find((e) => e.id === 'el-left')!;
    const elRight = split.project.electricalElements.find((e) => e.id === 'el-right')!;
    const panel = split.project.panels[0];

    expect(elLeft.wallId).toBe(split.wall1.id);
    expect(elLeft.wallOffset).toBeCloseTo(1.0, 2);

    expect(elRight.wallId).toBe(split.wall2.id);
    expect(elRight.wallOffset).toBeCloseTo(1.5, 2);

    expect(panel.wallId).toBe(split.wall2.id);
    expect(panel.wallOffset).toBeCloseTo(2.0, 2);
  });

  it('4. Limpieza de referencias huérfanas y aislamiento multinivel (deleteSpace, deleteWall, deleteCircuit, setActiveLevel)', () => {
    const project = createEmptyProject('Multinivel');
    const pbId = project.activeLevelId;
    const paId = 'level-pa';
    project.levels.push({
      id: paId,
      name: 'Planta Alta',
      elevationZ: 2.8,
      floorToFloorHeight: 2.8,
      slabThickness: 0.2,
      order: 1
    });
    project.vertices = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 4, y: 0 },
      { id: 'v3', x: 4, y: 3 },
      { id: 'v4', x: 0, y: 3 }
    ];
    project.walls = [
      { id: 'w1', levelId: pbId, startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.7 },
      { id: 'w2', levelId: pbId, startVertexId: 'v2', endVertexId: 'v3', thickness: 0.15, height: 2.7 },
      { id: 'w3', levelId: pbId, startVertexId: 'v3', endVertexId: 'v4', thickness: 0.15, height: 2.7 },
      { id: 'w4', levelId: pbId, startVertexId: 'v4', endVertexId: 'v1', thickness: 0.15, height: 2.7 }
    ];
    project.spaces = [
      {
        id: 'sp-pb',
        levelId: pbId,
        name: 'PB',
        category: 'living',
        wallIds: ['w1', 'w2', 'w3', 'w4'],
        boundaryVertexIds: ['v1', 'v2', 'v3', 'v4'],
        ceilingHeight: 2.7,
        floorElevation: 0
      },
      {
        id: 'sp-pa',
        levelId: paId,
        name: 'PA',
        category: 'dormitorio',
        wallIds: [],
        boundaryVertexIds: [],
        ceilingHeight: 2.7,
        floorElevation: 0
      }
    ];
    project.panels[0].spaceId = 'sp-pb';
    project.panels[0].wallId = 'w1';

    // Borrar sp-pb no debe reasignar el panel a sp-pa (otra planta) y debe limpiar su wallId
    const delRes = deleteSpaceFromProject('sp-pb', project);
    expect(delRes.project.panels[0].spaceId).toBe('');
    expect(delRes.project.panels[0].wallId).toBeNull();

    // setActiveLevel no debe ensuciar undoStack ni conservar selectedEntities
    useProjectStore.getState().loadProject(project);
    useProjectStore.setState({ selectedEntities: [{ type: 'wall', id: 'w1' }] });
    useProjectStore.getState().setActiveLevel(paId);
    expect(useProjectStore.getState().undoStack).toHaveLength(0);
    expect(useProjectStore.getState().selectedEntities).toHaveLength(0);

    // deleteWall desvincula wallId de elementos montados
    useProjectStore.getState().setActiveLevel(pbId);
    useProjectStore.getState().addElectricalElement({
      id: 'el-mounted',
      symbolId: 'sym-planta-toma',
      levelId: pbId,
      spaceId: 'sp-pb',
      placement: 'wall',
      wallId: 'w1',
      wallOffset: 1.5,
      x: 1.5,
      y: 0,
      heightZ: 0.3,
      circuitId: project.circuits[0].id,
      passingCircuitIds: [project.circuits[1].id]
    });
    useProjectStore.getState().deleteWall('w1');
    const afterWallDel = useProjectStore
      .getState()
      .project.electricalElements.find((e) => e.id === 'el-mounted')!;
    expect(afterWallDel.wallId).toBeNull();

    // deleteCircuit limpia passingCircuitIds y circuitOverrides
    const c2Id = project.circuits[1].id;
    useProjectStore.getState().updateCircuitCalculationOverride(c2Id, { customLengthM: 25 });
    useProjectStore.getState().deleteCircuit(c2Id);
    const elAfterCircDel = useProjectStore
      .getState()
      .project.electricalElements.find((e) => e.id === 'el-mounted')!;
    expect(elAfterCircDel.passingCircuitIds || []).not.toContain(c2Id);
    expect(
      useProjectStore.getState().project.electricalSettings?.circuitOverrides?.[c2Id]
    ).toBeUndefined();
  });

  it('5. DXF exporta aberturas en ARQ_ABERTURAS, respeta elevationZ multinivel, waypoints y sanitiza saltos de línea', () => {
    const project = createEmptyProject('Obra DXF');
    const paId = 'level-pa';
    project.levels.push({
      id: paId,
      name: 'Planta Alta',
      elevationZ: 3.0,
      floorToFloorHeight: 2.8,
      slabThickness: 0.2,
      order: 1
    });
    project.vertices = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 5, y: 0 }
    ];
    project.walls = [
      { id: 'w-pa', levelId: paId, startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.7 }
    ];
    project.openings = [
      {
        id: 'op-1',
        wallId: 'w-pa',
        type: 'door',
        width: 0.9,
        height: 2.05,
        sill: 0,
        distanceAlongWall: 1.0,
        swing: 'left_in',
        label: 'Puerta\nPrincipal'
      }
    ];
    project.electricalElements = [
      {
        id: 'e1',
        symbolId: 'sym-planta-toma',
        levelId: paId,
        spaceId: 'sp1',
        placement: 'wall',
        x: 1,
        y: 0,
        heightZ: 0.3
      },
      {
        id: 'e2',
        symbolId: 'sym-planta-toma',
        levelId: paId,
        spaceId: 'sp1',
        placement: 'wall',
        x: 4,
        y: 2,
        heightZ: 0.3
      }
    ];
    project.conduits = [
      {
        id: 'c-wp',
        fromElementId: 'e1',
        toElementId: 'e2',
        fromLevelId: paId,
        toLevelId: paId,
        diameterMM: 19,
        material: 'cano_rigido_pvc',
        waypoints: [{ x: 4, y: 0 }],
        isVerticalRiser: false,
        conductors: []
      }
    ];

    const dxf = exportProjectToDxf(project);
    // Abertura exportada en ARQ_ABERTURAS con salto de línea sanitizado
    expect(dxf).toContain('ARQ_ABERTURAS\n10\n1\n');
    expect(dxf).toContain('Puerta Principal 0.90m');
    expect(dxf).not.toContain('Puerta\nPrincipal');
    // Cota Z de Planta Alta (3.0 + 0.3 = 3.3)
    expect(dxf).toContain('\n30\n3.3\n');
    // Cañería con 1 waypoint genera 2 entidades LINE en ELEC_CANERIAS
    const conduitLines = dxf.match(/LINE\n8\nELEC_CANERIAS/g) || [];
    expect(conduitLines.length).toBe(2);
  });

  it('6. Exportadores CSV usan catálogo de bandejas, mitigan Formula Injection y respetan includeMeasurements', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1+2')).toBe('"\'+1+2"');
    expect(escapeCsvCell('Normal; Texto')).toBe('"Normal; Texto"');

    const project = createEmptyProject('=Malicioso');
    const lvl = project.activeLevelId;
    project.electricalElements.push(
      {
        id: 'b1',
        symbolId: 'sym-planta-boca-pared',
        levelId: lvl,
        spaceId: 'sp1',
        placement: 'wall',
        x: 0,
        y: 0,
        heightZ: 2.2,
        attributes: [{ key: 'PAT', value: '4.5 ohm' }]
      },
      {
        id: 'b2',
        symbolId: 'sym-terminal-referencia',
        levelId: lvl,
        spaceId: 'sp1',
        placement: 'wall',
        x: 3,
        y: 0,
        heightZ: 2.2,
        isTerminalReference: true
      }
    );
    project.conduits.push({
      id: 'c-tray',
      fromElementId: 'b1',
      toElementId: 'b2',
      fromLevelId: lvl,
      toLevelId: lvl,
      diameterMM: 200,
      material: 'bandeja_perforada_50',
      isVerticalRiser: false,
      conductors: []
    });

    const items = extractDetailedMaterialItems(project);
    const trayItem = items.find((i) => i.id === 'c-tray')!;
    expect(trayItem.sizeOrSection).toContain('200');
    expect(trayItem.sizeOrSection).not.toContain('Ø');

    const csvNoMeas = exportProjectToFlexibleCsv(project, {
      format: 'commercial',
      includeMeasurements: false
    });
    expect(csvNoMeas).toContain('"\'=Malicioso"');
    expect(csvNoMeas).not.toContain('5. MEDICIONES DE CAMPO');

    const computo = generarComputoCotizador(project);
    // sym-planta-boca-pared clasificada como iluminación y terminal-referencia excluido
    expect(computo.bocasPorTipo['IUG (Iluminación)']).toBe(1);
    expect(computo.bocasPorTipo['OTRO']).toBeUndefined();
    const cotCsv = exportComputoToCsv(computo);
    expect(cotCsv).toContain('"\'=Malicioso"');
  });

  it('7. Fuente única de constantes entre src/config/aeaStandardsConfig y electricalStandards', () => {
    expect(MODEL_COLORS).toBe(CONFIG_COLORS);
    expect(NORMALIZED_PIPE_BEND_RADIUS_M).toBe(AEA_NORMALIZED_PIPE_BEND_RADIUS_M);
  });
});
