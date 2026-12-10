/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL FACADE: useProjectStore.ts
 * Responsabilidad Única (SRP):
 * Orquesta y unifica los slices modulares de Zustand (`historySlice`,
 * `selectionAndCatalogSlice`, `architectureSlice`, `electricalSlice`) bajo un
 * único contrato reactivo `useProjectStore` con total retrocompatibilidad.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { create } from 'zustand';
import {
  generateUniqueId,
  MAX_PROJECT_UNDO_STACK,
  type SelectedEntity,
  type ProjectHistoryEntry,
  type SelectByCriteriaParams,
  type ProjectStoreState
} from './store/storeTypes';
import { createHistorySlice, createHistoryWrappedSet } from './store/historySlice';
import { createSelectionAndCatalogSlice } from './store/selectionAndCatalogSlice';
import { createArchitectureSlice } from './store/architectureSlice';
import { createElectricalSlice } from './store/electricalSlice';
import { loadProjectFromIndexedDb } from '../services/projectStorageService';
import { migrateLoadedProject } from '../models/architecture/projectMigration';

export { generateUniqueId, MAX_PROJECT_UNDO_STACK };
export type { SelectedEntity, ProjectHistoryEntry, SelectByCriteriaParams, ProjectStoreState };

export const useProjectStore = create<ProjectStoreState>((rawSet, get) => {
  const set = createHistoryWrappedSet(rawSet);

  return {
    ...createHistorySlice(set, rawSet, get),
    ...createSelectionAndCatalogSlice(set, get),
    ...createArchitectureSlice(set, get),
    ...createElectricalSlice(set, get)
  };
});

/**
 * Hidrata el store desde IndexedDB al arranque de la aplicación para recuperar
 * obras íntegras (especialmente las que contienen planos Underlay PDF/PNG que
 * exceden la cuota de ~5 MB de `localStorage`).
 * No sobrescribe si el usuario ya realizó ediciones en la sesión actual.
 */
export async function hydrateProjectFromIndexedDb(): Promise<boolean> {
  try {
    const initialState = useProjectStore.getState();
    const initialProjectId = initialState.project.meta.id;
    const loaded = await loadProjectFromIndexedDb();
    if (!loaded) return false;

    const currentState = useProjectStore.getState();
    // Si el usuario ya realizó mutaciones o cambió de obra antes de completar la carga, no pisar
    if (currentState.undoStack.length > 0 || currentState.project.meta.id !== initialProjectId) {
      return false;
    }

    const current = currentState.project;
    const currentIsEmpty =
      current.walls.length === 0 &&
      current.electricalElements.length === 0 &&
      Object.keys(current.underlaySheets || {}).length === 0 &&
      (current.fieldPhotos?.length || 0) === 0;
    const loadedHasMoreUnderlays =
      Object.keys(loaded.underlaySheets || {}).length > Object.keys(current.underlaySheets || {}).length;
    const loadedHasMorePhotos =
      (loaded.fieldPhotos?.length || 0) > (current.fieldPhotos?.length || 0);
    const loadedIsNewer = (loaded.meta?.updatedAt || 0) > (current.meta?.updatedAt || 0);
    const sameProjectNeedsRichData =
      loaded.meta?.id === current.meta?.id &&
      (loadedHasMoreUnderlays || loadedHasMorePhotos || loadedIsNewer);

    if (currentIsEmpty || sameProjectNeedsRichData || loadedIsNewer) {
      const migrated = migrateLoadedProject(loaded);
      useProjectStore.setState({
        project: migrated,
        selectedEntity: null,
        selectedEntities: [],
        activeAnchorVertexId: null
      });
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined') {
  void hydrateProjectFromIndexedDb();
}
