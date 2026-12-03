/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRUEBAS DE REGRESIÓN (OLA 1 — P0 AUDITORÍA): AuditP0Regressions.test.ts
 * Verifica correcciones críticas de integridad de datos, cálculos, persistencia,
 * drag a 60 fps, símbolos y NLP.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { useProjectStore, hydrateProjectFromIndexedDb } from '../useProjectStore';
import { distributeCeilingBoxesInStore } from '../useCeilingPlanViewModel';
import { computeElectricalReport } from '../useElectricalReportViewModel';
import { translateSpace } from '../../models/architecture/SpaceMoveEngine';
import { createEmptyProject, type BuildingProject } from '../../models/architecture/BuildingProject';
import { migrateLoadedProject } from '../../models/architecture/projectMigration';
import {
  getPlantaSymbolCategories,
  getSymbolById,
  normalizeSymbolId
} from '../../models/electrical/symbolsLib';
import { parseNaturalLanguageFast } from '../../services/nlp/FastPatternParser';
import { executeNaturalLanguageIntent } from '../../services/nlp/naturalLanguageTranslator';
import {
  saveProjectToIndexedDb,
  loadProjectFromIndexedDb,
  deleteProjectFromIndexedDb,
  PROJECTS_STORE,
  APP_STATE_STORE
} from '../../services/projectStorageService';
import {
  saveProjectToLocalStorage,
  loadProjectFromLocalStorage,
  clearProjectFromLocalStorage
} from '../../services/projectBackupService';
import { cloneProject } from '../store/historySlice';

function createMockMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    }
  };
}

function setupMockIdb() {
  const stores = new Map<string, Map<string, unknown>>([
    [PROJECTS_STORE, new Map()],
    [APP_STATE_STORE, new Map()]
  ]);

  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
    },
    transaction: () => {
      const tx = {
        objectStore: (name: string) => {
          const data = stores.get(name)!;
          return {
            put: (value: Record<string, unknown>) => {
              const key =
                name === PROJECTS_STORE
                  ? (value.meta as { id: string }).id
                  : (value.key as string);
              data.set(key, value);
              const req = { onsuccess: null as (() => void) | null };
              setTimeout(() => req.onsuccess?.(), 0);
              return req;
            },
            get: (key: string) => {
              const req = {
                result: data.get(key) ?? null,
                onsuccess: null as (() => void) | null,
                onerror: null as (() => void) | null
              };
              setTimeout(() => req.onsuccess?.(), 0);
              return req;
            },
            getAll: () => {
              const req = {
                result: Array.from(data.values()),
                onsuccess: null as (() => void) | null,
                onerror: null as (() => void) | null
              };
              setTimeout(() => req.onsuccess?.(), 0);
              return req;
            },
            delete: (key: string) => {
              data.delete(key);
              const req = { onsuccess: null as (() => void) | null };
              setTimeout(() => req.onsuccess?.(), 0);
              return req;
            }
          };
        },
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null
      };
      setTimeout(() => tx.oncomplete?.(), 2);
      return tx;
    }
  };

  (globalThis as unknown as { indexedDB: unknown }).indexedDB = {
    open: () => {
      const req = {
        result: db,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onupgradeneeded: null as (() => void) | null
      };
      setTimeout(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      }, 0);
      return req;
    }
  };
}

describe('Auditoría P0 — Regresiones Críticas (Ola 1)', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: Storage }).localStorage = createMockMemoryStorage();
    clearProjectFromLocalStorage();
    useProjectStore.getState().resetProject();
  });

  it('1. distributeCeilingBoxesInStore no borra bocas de techo de otros ambientes de la misma planta', () => {
    const base = createEmptyProject('Casa Dos Ambientes');
    const levelId = base.activeLevelId;
    base.vertices = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 4, y: 0 },
      { id: 'v3', x: 4, y: 4 },
      { id: 'v4', x: 0, y: 4 },
      { id: 'v5', x: 8, y: 0 },
      { id: 'v6', x: 8, y: 4 }
    ];
    base.spaces = [
      {
        id: 'space-living',
        levelId,
        name: 'Living',
        category: 'living',
        wallIds: [],
        boundaryVertexIds: ['v1', 'v2', 'v3', 'v4'],
        ceilingHeight: 2.7,
        floorElevation: 0
      },
      {
        id: 'space-cocina',
        levelId,
        name: 'Cocina',
        category: 'cocina',
        wallIds: [],
        boundaryVertexIds: ['v2', 'v5', 'v6', 'v3'],
        ceilingHeight: 2.7,
        floorElevation: 0
      }
    ];
    base.electricalElements = [
      {
        id: 'boca-living-old',
        symbolId: 'sym-planta-boca-techo',
        levelId,
        spaceId: 'space-living',
        placement: 'ceiling',
        x: 2,
        y: 2,
        heightZ: 2.7
      },
      {
        id: 'boca-cocina-keep',
        symbolId: 'sym-planta-boca-techo',
        levelId,
        spaceId: 'space-cocina',
        placement: 'ceiling',
        x: 6,
        y: 2,
        heightZ: 2.7
      }
    ];

    useProjectStore.getState().loadProject(base);

    distributeCeilingBoxesInStore('space-living', [{ x: 1.5, y: 2 }, { x: 2.5, y: 2 }], true);

    const els = useProjectStore.getState().project.electricalElements;
    expect(els.some((e) => e.id === 'boca-living-old')).toBe(false);
    expect(els.some((e) => e.id === 'boca-cocina-keep')).toBe(true);
    expect(els.filter((e) => e.spaceId === 'space-living')).toHaveLength(2);
  });

  it('2. computeElectricalReport resuelve cañerías conectadas a Tableros (panelsMap) y computa longitud real', () => {
    const project = createEmptyProject('Reporte Tablero');
    const panel = project.panels[0];
    panel.x = 0;
    panel.y = 0;
    panel.heightZ = 1.4;
    panel.isPlaced = true;

    const circuit = project.circuits[0];
    project.electricalElements.push({
      id: 'boca-1',
      symbolId: 'sym-planta-toma',
      levelId: project.activeLevelId,
      spaceId: 'espacio-principal',
      placement: 'wall',
      x: 5,
      y: 3,
      heightZ: 0.3,
      circuitId: circuit.id
    });
    project.conduits.push({
      id: 'cond-panel-boca',
      fromElementId: panel.id,
      toElementId: 'boca-1',
      fromLevelId: project.activeLevelId,
      toLevelId: project.activeLevelId,
      diameterMM: 19,
      material: 'cano_rigido_pvc',
      routingPlane: 'wall',
      circuitId: circuit.id,
      circuitIds: [circuit.id],
      isVerticalRiser: false,
      conductors: []
    });

    const report = computeElectricalReport(project);
    const row = report.reportRows.find((r) => r.circuitId === circuit.id);
    expect(row).toBeDefined();
    expect(row!.lengthM).toBeGreaterThan(8);
    expect(row!.deltaVPercent).toBeGreaterThan(0);
  });

  it('3. translateSpace no traslada ni reasigna bocas ni tableros ubicados en otra planta', () => {
    const project = createEmptyProject('Dúplex');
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
      { id: 'v3', x: 4, y: 4 },
      { id: 'v4', x: 0, y: 4 }
    ];
    project.walls = [
      { id: 'w1', levelId: pbId, startVertexId: 'v1', endVertexId: 'v2', thickness: 0.15, height: 2.7 },
      { id: 'w2', levelId: pbId, startVertexId: 'v2', endVertexId: 'v3', thickness: 0.15, height: 2.7 },
      { id: 'w3', levelId: pbId, startVertexId: 'v3', endVertexId: 'v4', thickness: 0.15, height: 2.7 },
      { id: 'w4', levelId: pbId, startVertexId: 'v4', endVertexId: 'v1', thickness: 0.15, height: 2.7 }
    ];
    project.spaces = [
      {
        id: 'space-pb',
        levelId: pbId,
        name: 'Living PB',
        category: 'living',
        wallIds: ['w1', 'w2', 'w3', 'w4'],
        boundaryVertexIds: ['v1', 'v2', 'v3', 'v4'],
        ceilingHeight: 2.7,
        floorElevation: 0
      }
    ];
    project.electricalElements = [
      {
        id: 'boca-pb',
        symbolId: 'sym-planta-toma',
        levelId: pbId,
        spaceId: 'space-pb',
        placement: 'wall',
        x: 2,
        y: 2,
        heightZ: 0.3
      },
      {
        id: 'boca-pa',
        symbolId: 'sym-planta-toma',
        levelId: paId,
        spaceId: 'space-pa',
        placement: 'wall',
        x: 2,
        y: 2,
        heightZ: 0.3
      }
    ];
    project.panels.push({
      id: 'panel-pa',
      name: 'TS Planta Alta',
      type: 'seccional',
      levelId: paId,
      spaceId: 'space-pa',
      x: 2,
      y: 1,
      heightZ: 1.4,
      isPlaced: true,
      symbolId: 'sym-planta-ts',
      isThreePhase: false,
      incomings: []
    });

    const moved = translateSpace({ project, spaceId: 'space-pb', delta: { x: 3, y: 0 } });
    const bocaPb = moved.electricalElements.find((e) => e.id === 'boca-pb')!;
    const bocaPa = moved.electricalElements.find((e) => e.id === 'boca-pa')!;
    const panelPa = moved.panels.find((p) => p.id === 'panel-pa')!;

    expect(bocaPb.x).toBe(5);
    expect(bocaPa.x).toBe(2);
    expect(bocaPa.spaceId).toBe('space-pa');
    expect(panelPa.x).toBe(2);
    expect(panelPa.spaceId).toBe('space-pa');
  });

  it('4. Catálogo de símbolos de planta incluye Cajas de Pase y normaliza IDs legacy', () => {
    const plantaCategories = getPlantaSymbolCategories();
    expect(plantaCategories.some((c) => c.id === 'cajas_pase')).toBe(true);
    expect(plantaCategories.some((c) => c.id === 'unifilar')).toBe(false);

    expect(normalizeSymbolId('sym-planta-tablero-principal')).toBe('sym-planta-tp');
    expect(normalizeSymbolId('sym-planta-tablero-seccional')).toBe('sym-planta-ts');
    expect(normalizeSymbolId('sym-planta-aplique')).toBe('sym-planta-boca-pared');

    expect(getSymbolById('sym-planta-tablero-principal')?.id).toBe('sym-planta-tp');
    expect(getSymbolById('sym-planta-aplique')?.id).toBe('sym-planta-boca-pared');
  });

  it('5. migrateLoadedProject soporta JSON parcial, preserva tableros en x=0 y rescata el.isPanel', () => {
    const partialLegacy = {
      meta: { id: 'legacy-1', name: 'Legacy', createdAt: 1, updatedAt: 1 },
      activeLevelId: 'level-1',
      levels: [{ id: 'level-1', name: 'PB', elevationZ: 0, height: 2.7 }],
      panels: [
        {
          id: 'p-axis-x0',
          name: 'TP en eje X=0',
          type: 'principal',
          levelId: 'level-1',
          spaceId: 'espacio-principal',
          x: 0,
          y: 3.5,
          heightZ: 1.4,
          symbolId: 'sym-planta-tablero-principal',
          isThreePhase: false
        }
      ],
      electricalElements: [
        {
          id: 'el-orphan-panel',
          symbolId: 'sym-planta-tablero-seccional',
          levelId: 'level-1',
          spaceId: 'espacio-principal',
          placement: 'wall',
          x: 2,
          y: 1,
          heightZ: 1.5,
          isPanel: true,
          label: 'TS Cocina'
        }
      ]
    } as unknown as BuildingProject;

    const migrated = migrateLoadedProject(partialLegacy);
    expect(Array.isArray(migrated.walls)).toBe(true);
    expect(Array.isArray(migrated.circuits)).toBe(true);

    const pAxis = migrated.panels.find((p) => p.id === 'p-axis-x0')!;
    expect(pAxis.isPlaced).toBe(true);
    expect(pAxis.symbolId).toBe('sym-planta-tp');

    const rescued = migrated.panels.find((p) => p.name === 'TS Cocina');
    expect(rescued).toBeDefined();
    expect(rescued?.symbolId).toBe('sym-planta-ts');
    expect(migrated.electricalElements).toHaveLength(0);
  });

  it('6. IndexedDB no devuelve otro proyecto para ID inexistente, limpia localStorage al borrar e hidrata al arranque', async () => {
    setupMockIdb();

    const p1 = createEmptyProject('Obra Uno');
    p1.meta.id = 'obra-1';
    p1.underlaySheets = {
      [p1.activeLevelId]: {
        id: 'sheet-1',
        levelId: p1.activeLevelId,
        fileName: 'plano.png',
        fileType: 'image/png',
        imageUrl: 'data:image/png;base64,AAA',
        widthPx: 100,
        heightPx: 100,
        scaleMetersPerPx: 0.01,
        originWorldX: 0,
        originWorldY: 0,
        rotationDeg: 0,
        opacity: 0.5,
        visible: true,
        isCalibrated: true
      }
    };
    await saveProjectToIndexedDb(p1);

    // Pedir un ID inexistente NO debe devolver obra-1 desde localStorage
    const missing = await loadProjectFromIndexedDb('obra-inexistente');
    expect(missing).toBeNull();

    // Simular arranque con localStorage sin el underlay (ej. cuota excedida) e hidratación desde IndexedDB
    const stripped = { ...p1, underlaySheets: {}, meta: { ...p1.meta, updatedAt: 1 } };
    saveProjectToLocalStorage(stripped);
    useProjectStore.setState({ project: stripped, undoStack: [] });

    const hydrated = await hydrateProjectFromIndexedDb();
    expect(hydrated).toBe(true);
    expect(Object.keys(useProjectStore.getState().project.underlaySheets || {})).toHaveLength(1);

    // Al borrar obra-1 de IndexedDB, debe limpiarse también localStorage para evitar resurrección
    await deleteProjectFromIndexedDb('obra-1');
    expect(loadProjectFromLocalStorage()).toBeNull();
  });

  it('7. Drag de vértice con skipHistory + commitWallVertexDrag consolida en 1 solo paso Undo', () => {
    const store = useProjectStore.getState();
    const w = store.addWallFromAnchor({
      startCoord: { x: 0, y: 0 },
      lengthM: 4,
      angleDeg: 0
    })!;
    const undoBeforeDrag = useProjectStore.getState().undoStack.length;
    const preDragSnapshot = cloneProject(useProjectStore.getState().project);

    // Simular 60 frames de arrastre
    for (let i = 1; i <= 60; i++) {
      useProjectStore.getState().updateVertexPosition(
        w.endVertexId,
        { x: 4 + i * 0.05, y: 0 },
        { skipHistory: true }
      );
    }
    expect(useProjectStore.getState().undoStack.length).toBe(undoBeforeDrag);

    // Commit final atómico
    useProjectStore.getState().commitWallVertexDrag({
      wallId: w.wall.id,
      draggedVertexId: w.endVertexId,
      newPos: { x: 7, y: 0 },
      draggedEnd: 'end',
      oldLength: 4,
      initialProjectSnapshot: preDragSnapshot
    });

    expect(useProjectStore.getState().undoStack.length).toBe(undoBeforeDrag + 1);

    // Un único undo restaura exactamente x = 4
    useProjectStore.getState().undo();
    const restoredVertex = useProjectStore
      .getState()
      .project.vertices.find((v) => v.id === w.endVertexId);
    expect(restoredVertex?.x).toBe(4);
  });

  it('8. NLP no confunde "patio" con PAT ni "unipolar" con unir, y preserva nombres/Undo al adosar 3.er ambiente', () => {
    const patioIntent = parseNaturalLanguageFast('pone un toma a 1.20 en el patio');
    expect(patioIntent?.action).not.toBe('record_measurement');

    const unipolarIntent = parseNaturalLanguageFast('agrega un cable unipolar de 2.5 en pared');
    expect(unipolarIntent?.action).not.toBe('connect_conduit');

    // Crear 2 ambientes y luego adosar un 3.º con muro compartido más corto (dispara splitWallAtDistance)
    const r1 = executeNaturalLanguageIntent({
      action: 'create_space',
      name: 'Living',
      dimensions: { widthM: 5, lengthM: 4 }
    });
    expect(r1.success).toBe(true);

    const r2 = executeNaturalLanguageIntent({
      action: 'create_space',
      name: 'Cocina',
      dimensions: { widthM: 3, lengthM: 4 },
      relativeTo: { targetSpaceName: 'Living', sharedWall: 'este' }
    });
    expect(r2.success).toBe(true);

    const undoCountBeforeThird = useProjectStore.getState().undoStack.length;
    const r3 = executeNaturalLanguageIntent({
      action: 'create_space',
      name: 'Baño',
      dimensions: { widthM: 2, lengthM: 2 },
      relativeTo: { targetSpaceName: 'Living', sharedWall: 'sur' }
    });
    expect(r3.success).toBe(true);

    const spaces = useProjectStore.getState().project.spaces;
    const names = spaces.map((s) => s.name);
    expect(names).toContain('Living');
    expect(names).toContain('Cocina');
    expect(names).toContain('Baño');
    // El historial Undo previo no se destruyó tras el split
    expect(useProjectStore.getState().undoStack.length).toBe(undoCountBeforeThird + 1);
  });
});
