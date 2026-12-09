import { describe, it, expect, beforeEach } from 'vitest';
import { createEmptyProject } from '../../architecture/BuildingProject';
import {
  generatePresumedConduits,
  recalculatePresumedConduits,
  parseReturnRefs,
  propagateSwitchReturnsOnConduits
} from '../presumedConduitGenerator';
import { resolveConduitVisualSpec } from '../electricalCanvasModel';
import { generarComputoCotizador } from '../../../services/cotizadorBridge';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import type { ElectricalElement, Panel, Circuit, Conduit } from '../ElectricalModel';

function makeElement(overrides: Partial<ElectricalElement> & { id: string }): ElectricalElement {
  return {
    levelId: 'level-1',
    spaceId: 'espacio-principal',
    x: 0,
    y: 0,
    heightZ: 2.7,
    symbolId: 'sym-planta-boca-techo',
    placement: 'ceiling',
    circuitId: 'c1',
    ...overrides
  };
}

function makePanel(overrides: Partial<Panel> & { id: string }): Panel {
  return {
    name: 'Tablero Principal (TP)',
    type: 'principal',
    levelId: 'level-1',
    spaceId: 'espacio-principal',
    x: 0,
    y: 0,
    heightZ: 1.4,
    incomings: [],
    isThreePhase: false,
    mainBreakerAmperageA: 32,
    mainDifferentialAmperageA: 40,
    isPlaced: true,
    ...overrides
  };
}

function makeCircuit(overrides: Partial<Circuit> & { id: string }): Circuit {
  return {
    panelId: 'panel-1',
    name: 'C1 - IUG',
    type: 'IUG',
    voltageV: 220,
    wireSectionBaseMM2: 1.5,
    breakerAmperageA: 10,
    color: '#2563eb',
    ...overrides
  };
}

describe('PresumedConduitGenerator & Canalizaciones Presuntas', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('genera un árbol de canalizaciones presuntas desde el tablero en modo PDF-first sin muros', () => {
    const project = createEmptyProject('Obra PDF');
    project.walls = [];
    project.spaces = [];
    project.panels = [makePanel({ id: 'panel-1', x: 0, y: 0 })];
    project.circuits = [makeCircuit({ id: 'c1' })];
    project.electricalElements = [
      makeElement({ id: 'b1', x: 2, y: 0 }),
      makeElement({ id: 'b2', x: 5, y: 0 }),
      makeElement({ id: 'b3', x: 5, y: 3 })
    ];

    const result = generatePresumedConduits({ project, levelId: 'level-1' });

    // 4 nodos (1 tablero + 3 bocas) => árbol mínimo de 3 tramos
    expect(result.newConduits).toHaveLength(3);
    for (const c of result.newConduits) {
      expect(c.verificationStatus).toBe('presumed');
      expect(c.circuitId).toBe('c1');
      expect(c.conductors.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('recalcula únicamente los tramos presuntos sin tocar ni duplicar tramos verificados ni otros niveles', () => {
    const project = createEmptyProject('Mixto');
    project.panels = [makePanel({ id: 'panel-1', x: 0, y: 0 })];
    project.circuits = [makeCircuit({ id: 'c1' })];
    project.electricalElements = [
      makeElement({ id: 'b1', x: 2, y: 0 }),
      makeElement({ id: 'b2', x: 4, y: 0 }),
      makeElement({ id: 'b3', x: 6, y: 0 })
    ];

    const verifiedConduit: Conduit = {
      id: 'cond-verified-1',
      circuitId: 'c1',
      circuitIds: ['c1'],
      fromElementId: 'panel-1',
      toElementId: 'b1',
      fromLevelId: 'level-1',
      toLevelId: 'level-1',
      diameterMM: 22,
      material: 'hierro_semipesado_rs',
      isVerticalRiser: false,
      verificationStatus: 'verified',
      conductors: []
    };

    const oldPresumedConduit: Conduit = {
      id: 'cond-old-presumed',
      circuitId: 'c1',
      circuitIds: ['c1'],
      fromElementId: 'panel-1',
      toElementId: 'b3',
      fromLevelId: 'level-1',
      toLevelId: 'level-1',
      diameterMM: 19,
      material: 'hierro_semipesado_rs',
      isVerticalRiser: false,
      verificationStatus: 'presumed',
      conductors: []
    };

    const otherLevelPresumed: Conduit = {
      id: 'cond-other-level',
      circuitId: 'c1',
      circuitIds: ['c1'],
      fromElementId: 'pa-1',
      toElementId: 'pa-2',
      fromLevelId: 'level-2',
      toLevelId: 'level-2',
      diameterMM: 19,
      material: 'hierro_semipesado_rs',
      isVerticalRiser: false,
      verificationStatus: 'presumed',
      conductors: []
    };

    project.conduits = [verifiedConduit, oldPresumedConduit, otherLevelPresumed];

    const recalc = recalculatePresumedConduits({ project, levelId: 'level-1' });

    // Se preservan el verificado y el de level-2, se descarta el viejo presunto de level-1
    expect(recalc.keptConduits.map((c) => c.id)).toEqual(['cond-verified-1', 'cond-other-level']);
    // Faltan conectar b2 y b3 al componente {panel-1, b1} => exactamente 2 nuevos tramos presuntos
    expect(recalc.generatedConduits).toHaveLength(2);
    expect(recalc.generatedConduits.every((c) => c.verificationStatus === 'presumed')).toBe(true);
    // Ninguno duplica la arista panel-1 <-> b1
    const duplicatesVerified = recalc.generatedConduits.some(
      (c) =>
        (c.fromElementId === 'panel-1' && c.toElementId === 'b1') ||
        (c.fromElementId === 'b1' && c.toElementId === 'panel-1')
    );
    expect(duplicatesVerified).toBe(false);
  });

  it('aplica estilo visual punteado y sufijo (Pres.) en resolveConduitVisualSpec para tramos presuntos', () => {
    const circuits = [makeCircuit({ id: 'c1' })];

    const presumedVisual = resolveConduitVisualSpec(
      {
        material: 'hierro_semipesado_rs',
        diameterMM: 19,
        routingPlane: 'ceiling_slab',
        circuitId: 'c1',
        verificationStatus: 'presumed'
      },
      circuits,
      false
    );

    const verifiedVisual = resolveConduitVisualSpec(
      {
        material: 'hierro_semipesado_rs',
        diameterMM: 19,
        routingPlane: 'ceiling_slab',
        circuitId: 'c1',
        verificationStatus: 'verified'
      },
      circuits,
      false
    );

    expect(presumedVisual.isPresumed).toBe(true);
    expect(presumedVisual.strokeDasharray).not.toBe('none');
    expect(presumedVisual.strokeOpacity).toBeLessThan(1);
    expect(presumedVisual.labelText).toContain('(Pres.)');

    expect(verifiedVisual.isPresumed).toBe(false);
    expect(verifiedVisual.strokeDasharray).toBe('none');
    expect(verifiedVisual.strokeOpacity).toBe(1);
    expect(verifiedVisual.labelText).not.toContain('(Pres.)');
  });

  it('desglosa verificados vs presuntos en el cómputo y permite excluir presuntos', () => {
    const project = createEmptyProject('Cómputo Presunto');
    project.panels = [makePanel({ id: 'panel-1', x: 0, y: 0, heightZ: 1.4 })];
    project.circuits = [makeCircuit({ id: 'c1', wireSectionBaseMM2: 2.5 })];
    project.electricalElements = [
      makeElement({ id: 'b1', x: 3, y: 0, heightZ: 1.4 }),
      makeElement({ id: 'b2', x: 6, y: 0, heightZ: 1.4 })
    ];
    project.conduits = [
      {
        id: 'c-real',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'panel-1',
        toElementId: 'b1',
        fromLevelId: 'level-1',
        toLevelId: 'level-1',
        diameterMM: 19,
        material: 'hierro_semipesado_rs',
        isVerticalRiser: false,
        verificationStatus: 'verified',
        manualLengthM: 5,
        conductors: [{ role: 'fase', sectionMM2: 2.5 }]
      },
      {
        id: 'c-pres',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'b1',
        toElementId: 'b2',
        fromLevelId: 'level-1',
        toLevelId: 'level-1',
        diameterMM: 19,
        material: 'hierro_semipesado_rs',
        isVerticalRiser: false,
        verificationStatus: 'presumed',
        manualLengthM: 7,
        conductors: [{ role: 'fase', sectionMM2: 2.5 }]
      }
    ];

    const withPresumed = generarComputoCotizador(project, undefined, { includePresumed: true });
    expect(withPresumed.tramosVerificadosCount).toBe(1);
    expect(withPresumed.tramosPresuntosCount).toBe(1);
    expect(withPresumed.cañeriasVerificadasMetros).toBe(5);
    expect(withPresumed.cañeriasPresuntasMetros).toBe(7);
    expect(withPresumed.cañeriasPorDiametro['Ø19 mm']).toBe(12);
    expect(withPresumed.conductoresPorSeccionM['2.5 mm²']).toBe(12);

    const withoutPresumed = generarComputoCotizador(project, undefined, { includePresumed: false });
    expect(withoutPresumed.tramosPresuntosCount).toBe(1);
    expect(withoutPresumed.cañeriasPorDiametro['Ø19 mm']).toBe(5);
    expect(withoutPresumed.conductoresPorSeccionM['2.5 mm²']).toBe(5);
  });

  it('soporta replacePresumedConduits, clearPresumedConduits y selectByCriteria en el store', () => {
    const store = useProjectStore.getState();
    store.addElectricalElement(makeElement({ id: 'e1', x: 1, y: 1 }));
    store.addElectricalElement(makeElement({ id: 'e2', x: 3, y: 1 }));
    store.addConduit({
      id: 'c-real',
      circuitId: 'c1',
      fromElementId: 'e1',
      toElementId: 'e2',
      fromLevelId: 'level-1',
      toLevelId: 'level-1',
      diameterMM: 19,
      material: 'hierro_semipesado_rs',
      isVerticalRiser: false,
      verificationStatus: 'verified',
      conductors: []
    });

    store.replacePresumedConduits({
      levelId: 'level-1',
      newConduits: [
        {
          id: 'c-pres-1',
          circuitId: 'c1',
          fromElementId: 'e1',
          toElementId: 'e2',
          fromLevelId: 'level-1',
          toLevelId: 'level-1',
          diameterMM: 19,
          material: 'hierro_semipesado_rs',
          isVerticalRiser: false,
          verificationStatus: 'presumed',
          conductors: []
        }
      ]
    });

    expect(useProjectStore.getState().project.conduits).toHaveLength(2);

    useProjectStore.getState().selectByCriteria({ verificationStatus: 'presumed' });
    expect(useProjectStore.getState().selectedEntities).toEqual([{ type: 'conduit', id: 'c-pres-1' }]);

    useProjectStore.getState().clearPresumedConduits({ levelId: 'level-1' });
    const finalConduits = useProjectStore.getState().project.conduits;
    expect(finalConduits).toHaveLength(1);
    expect(finalConduits[0].id).toBe('c-real');
  });

  it('parseReturnRefs normaliza códigos simples y múltiples sin duplicados', () => {
    expect(parseReturnRefs('a')).toEqual(['a']);
    expect(parseReturnRefs('A, b / a + C')).toEqual(['a', 'b', 'c']);
    expect(parseReturnRefs('')).toEqual([]);
    expect(parseReturnRefs(undefined)).toEqual([]);
  });

  it('propaga retornos de efecto (returnRef) a través de cajas intermedias y puentes de combinación', () => {
    const circuits = [makeCircuit({ id: 'c1', wireSectionBaseMM2: 1.5 })];
    const elements: ElectricalElement[] = [
      makeElement({
        id: 'sw-a',
        symbolId: 'sym-planta-interruptor-1',
        placement: 'wall',
        heightZ: 1.2,
        circuitId: 'c1',
        returnRef: 'a'
      }),
      makeElement({
        id: 'box-mid',
        symbolId: 'sym-planta-boca-techo',
        circuitId: 'c1'
      }),
      makeElement({
        id: 'light-a',
        symbolId: 'sym-planta-boca-techo',
        circuitId: 'c1',
        returnRef: 'a'
      }),
      makeElement({
        id: 'comb-1',
        symbolId: 'sym-planta-interruptor-combinacion',
        placement: 'wall',
        heightZ: 1.2,
        circuitId: 'c1',
        returnRef: 'b'
      }),
      makeElement({
        id: 'comb-2',
        symbolId: 'sym-planta-interruptor-combinacion',
        placement: 'wall',
        heightZ: 1.2,
        circuitId: 'c1',
        returnRef: 'b'
      })
    ];

    const conduits: Conduit[] = [
      {
        id: 'c-1',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'sw-a',
        toElementId: 'box-mid',
        fromLevelId: 'level-1',
        toLevelId: 'level-1',
        diameterMM: 19,
        material: 'hierro_semipesado_rs',
        isVerticalRiser: false,
        conductors: [
          { role: 'fase', sectionMM2: 1.5, circuitId: 'c1' },
          { role: 'pe', sectionMM2: 2.5, circuitId: 'c1' }
        ]
      },
      {
        id: 'c-2',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'box-mid',
        toElementId: 'light-a',
        fromLevelId: 'level-1',
        toLevelId: 'level-1',
        diameterMM: 19,
        material: 'hierro_semipesado_rs',
        isVerticalRiser: false,
        conductors: [
          { role: 'fase', sectionMM2: 1.5, circuitId: 'c1' },
          { role: 'neutro', sectionMM2: 1.5, circuitId: 'c1' },
          { role: 'pe', sectionMM2: 2.5, circuitId: 'c1' }
        ]
      },
      {
        id: 'c-3',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'comb-1',
        toElementId: 'box-mid',
        fromLevelId: 'level-1',
        toLevelId: 'level-1',
        diameterMM: 19,
        material: 'hierro_semipesado_rs',
        isVerticalRiser: false,
        conductors: [{ role: 'fase', sectionMM2: 1.5, circuitId: 'c1' }]
      },
      {
        id: 'c-4',
        circuitId: 'c1',
        circuitIds: ['c1'],
        fromElementId: 'box-mid',
        toElementId: 'comb-2',
        fromLevelId: 'level-1',
        toLevelId: 'level-1',
        diameterMM: 19,
        material: 'hierro_semipesado_rs',
        isVerticalRiser: false,
        conductors: [{ role: 'fase', sectionMM2: 1.5, circuitId: 'c1' }]
      }
    ];

    const res = propagateSwitchReturnsOnConduits({
      conduits,
      elements,
      circuits,
      levelId: 'level-1',
      circuitId: 'c1'
    });

    const c1 = res.updatedConduits.find((c) => c.id === 'c-1')!;
    const c2 = res.updatedConduits.find((c) => c.id === 'c-2')!;
    const c3 = res.updatedConduits.find((c) => c.id === 'c-3')!;
    const c4 = res.updatedConduits.find((c) => c.id === 'c-4')!;

    expect(c1.conductors.some((w) => w.role === 'retorno' && w.reference === 'a')).toBe(true);
    expect(c2.conductors.some((w) => w.role === 'retorno' && w.reference === 'a')).toBe(true);
    expect(c3.conductors.some((w) => w.role === 'retorno' && w.reference === 'b1')).toBe(true);
    expect(c3.conductors.some((w) => w.role === 'retorno' && w.reference === 'b2')).toBe(true);
    expect(c4.conductors.some((w) => w.role === 'retorno' && w.reference === 'b1')).toBe(true);
    expect(c4.conductors.some((w) => w.role === 'retorno' && w.reference === 'b2')).toBe(true);
    expect(res.addedReturnsCount).toBe(6);
  });

  it('batchAssignCircuitAndGenerateConduits asigna circuito, conecta solo bocas seleccionadas y propaga retornos en 1 paso Undo', () => {
    const store = useProjectStore.getState();
    const circuitId = store.project.circuits[0].id;
    const panelId = store.project.panels[0].id;
    store.updatePanel(panelId, { x: 0, y: 0, isPlaced: true, levelId: store.project.activeLevelId });

    store.addElectricalElement(
      makeElement({
        id: 'sel-sw',
        levelId: store.project.activeLevelId,
        spaceId: 'sp-living',
        symbolId: 'sym-planta-interruptor-1',
        placement: 'wall',
        x: 2,
        y: 0,
        heightZ: 1.2,
        circuitId: null,
        returnRef: 'a'
      })
    );
    store.addElectricalElement(
      makeElement({
        id: 'sel-l1',
        levelId: store.project.activeLevelId,
        spaceId: 'sp-living',
        symbolId: 'sym-planta-boca-techo',
        x: 5,
        y: 0,
        circuitId: null,
        returnRef: 'a'
      })
    );
    store.addElectricalElement(
      makeElement({
        id: 'sel-l2',
        levelId: store.project.activeLevelId,
        spaceId: 'sp-living',
        symbolId: 'sym-planta-boca-techo',
        x: 6,
        y: 0,
        circuitId: null,
        returnRef: 'a'
      })
    );
    // Boca NO seleccionada: no debe asignarse ni cablearse
    store.addElectricalElement(
      makeElement({
        id: 'other-boca',
        levelId: store.project.activeLevelId,
        symbolId: 'sym-planta-boca-techo',
        x: 1,
        y: 1,
        circuitId: null
      })
    );

    const result = useProjectStore.getState().batchAssignCircuitAndGenerateConduits({
      elementIds: ['sel-sw', 'sel-l1', 'sel-l2'],
      circuitId,
      verificationStatus: 'verified',
      connectToPanel: true
    });

    const stateAfter = useProjectStore.getState().project;
    expect(result.createdConduitsCount).toBe(3); // panel + 3 bocas = 3 tramos
    expect(stateAfter.electricalElements.find((e) => e.id === 'sel-sw')?.circuitId).toBe(circuitId);
    expect(stateAfter.electricalElements.find((e) => e.id === 'sel-l2')?.circuitId).toBe(circuitId);
    expect(stateAfter.electricalElements.find((e) => e.id === 'other-boca')?.circuitId).toBeNull();
    expect(stateAfter.conduits.every((c) => c.verificationStatus === 'verified')).toBe(true);
    // El tramo entre sel-l1 y sel-l2 debe llevar retorno 'a' propagado desde sel-sw
    const l1ToL2 = stateAfter.conduits.find(
      (c) =>
        (c.fromElementId === 'sel-l1' && c.toElementId === 'sel-l2') ||
        (c.fromElementId === 'sel-l2' && c.toElementId === 'sel-l1')
    );
    expect(l1ToL2).toBeDefined();
    expect(l1ToL2!.conductors.some((w) => w.role === 'retorno' && w.reference === 'a')).toBe(true);

    // Undo revierte asignación + cañerías en un único paso
    useProjectStore.getState().undo();
    const stateUndone = useProjectStore.getState().project;
    expect(stateUndone.conduits).toHaveLength(0);
    expect(stateUndone.electricalElements.find((e) => e.id === 'sel-sw')?.circuitId).toBeNull();
  });
});
