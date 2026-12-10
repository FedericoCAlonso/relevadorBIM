/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRUEBAS UNITARIAS: CanvasLayerVisibility.test.ts
 * Cobertura del modelo puro de capas del lienzo CAD (toggles, presets,
 * conteo de capas ocultas) y sincronización bidireccional con `showDimensions`
 * en `useProjectStore`.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  CANVAS_LAYER_DEFINITIONS,
  createDefaultLayerVisibility,
  toggleCanvasLayerVisibility,
  setCanvasLayerVisibilityFlag,
  resolveCanvasLayerPreset,
  countHiddenCanvasLayers,
  detectMatchingCanvasLayerPreset
} from '../CanvasLayerVisibility';
import { useProjectStore } from '../../../viewmodels/useProjectStore';

describe('Modelo de Visibilidad de Capas del Lienzo CAD (CanvasLayerVisibility)', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
    useProjectStore.getState().resetCanvasLayers();
  });

  it('inicializa todas las capas visibles y sin capas ocultas', () => {
    const vis = createDefaultLayerVisibility();
    expect(CANVAS_LAYER_DEFINITIONS.every((d) => vis[d.id])).toBe(true);
    expect(countHiddenCanvasLayers(vis)).toBe(0);
    expect(detectMatchingCanvasLayerPreset(vis)).toBe('all');
  });

  it('alterna y cuenta capas ocultas incluyendo opcionalmente la lámina de fondo', () => {
    let vis = createDefaultLayerVisibility();
    vis = toggleCanvasLayerVisibility(vis, 'labels');
    vis = toggleCanvasLayerVisibility(vis, 'conduits');

    expect(vis.labels).toBe(false);
    expect(vis.conduits).toBe(false);
    expect(vis.electrical).toBe(true);
    expect(countHiddenCanvasLayers(vis)).toBe(2);
    expect(countHiddenCanvasLayers(vis, { hasUnderlay: true, isUnderlayVisible: false })).toBe(3);
    expect(countHiddenCanvasLayers(vis, { hasUnderlay: true, isUnderlayVisible: true })).toBe(2);
    expect(detectMatchingCanvasLayerPreset(vis)).toBeNull();
  });

  it('resuelve y detecta los presets rápidos (Eléctrica, Arquitectura, Limpio)', () => {
    const elec = resolveCanvasLayerPreset('electrical_only');
    expect(elec.electrical).toBe(true);
    expect(elec.conduits).toBe(true);
    expect(elec.dimensions).toBe(false);
    expect(elec.spaces).toBe(false);
    expect(detectMatchingCanvasLayerPreset(elec)).toBe('electrical_only');

    const arch = resolveCanvasLayerPreset('architecture_only');
    expect(arch.architecture).toBe(true);
    expect(arch.spaces).toBe(true);
    expect(arch.electrical).toBe(false);
    expect(arch.conduits).toBe(false);
    expect(detectMatchingCanvasLayerPreset(arch)).toBe('architecture_only');

    const clean = resolveCanvasLayerPreset('clean_plan');
    expect(clean.labels).toBe(false);
    expect(clean.dimensions).toBe(false);
    expect(clean.grid).toBe(false);
    expect(detectMatchingCanvasLayerPreset(clean)).toBe('clean_plan');
  });

  it('setCanvasLayerVisibilityFlag preserva identidad referencial si no cambia el valor', () => {
    const vis = createDefaultLayerVisibility();
    expect(setCanvasLayerVisibilityFlag(vis, 'grid', true)).toBe(vis);
    const hiddenGrid = setCanvasLayerVisibilityFlag(vis, 'grid', false);
    expect(hiddenGrid.grid).toBe(false);
    expect(vis.grid).toBe(true);
  });

  it('sincroniza bidireccionalmente showDimensions con layerVisibility.dimensions en el store sin ensuciar Undo', () => {
    const store = useProjectStore.getState();
    expect(store.showDimensions).toBe(true);
    expect(store.layerVisibility.dimensions).toBe(true);

    // 1. Toggle desde showDimensions legacy actualiza layerVisibility.dimensions
    store.toggleDimensions();
    expect(useProjectStore.getState().showDimensions).toBe(false);
    expect(useProjectStore.getState().layerVisibility.dimensions).toBe(false);

    // 2. Toggle desde layerVisibility actualiza showDimensions
    useProjectStore.getState().toggleCanvasLayer('dimensions');
    expect(useProjectStore.getState().showDimensions).toBe(true);
    expect(useProjectStore.getState().layerVisibility.dimensions).toBe(true);

    // 3. Aplicar preset Limpio apaga cotas, textos y grilla sincronizando showDimensions
    useProjectStore.getState().applyCanvasLayerPreset('clean_plan');
    const afterClean = useProjectStore.getState();
    expect(afterClean.showDimensions).toBe(false);
    expect(afterClean.layerVisibility.labels).toBe(false);
    expect(afterClean.layerVisibility.grid).toBe(false);

    // 4. Ningún cambio de visibilidad de capas debe generar entradas de Undo del proyecto
    expect(afterClean.undoStack).toHaveLength(0);

    // 5. Restablecer capas vuelve todo a visible
    useProjectStore.getState().resetCanvasLayers();
    expect(useProjectStore.getState().showDimensions).toBe(true);
    expect(countHiddenCanvasLayers(useProjectStore.getState().layerVisibility)).toBe(0);
  });
});
