import { describe, it, expect, beforeEach } from 'vitest';
import {
  useDialogStore,
  confirmAction,
  promptText,
  notifyMessage
} from '../useDialogStore';
import {
  calculatePolygonArea,
  calculatePolygonCentroid,
  isPointInPolygon
} from '../../models/architecture/polygonGeometry';
import { findEnclosedCycles } from '../../models/architecture/planarCycleDetection';
import * as SpaceFacade from '../../models/architecture/Space';

describe('Evolución post-auditoría: Diálogos MVVM y Modularización SRP', () => {
  beforeEach(() => {
    useDialogStore.getState().clearAll();
  });

  it('useDialogStore resuelve confirmAction y encola múltiples diálogos sin pisarlos', async () => {
    const p1 = confirmAction({
      title: 'Eliminar ambiente',
      message: '¿Continuar?'
    });
    const p2 = promptText({
      title: 'Nuevo relevamiento',
      defaultValue: 'Obra A'
    });

    expect(useDialogStore.getState().activeDialog?.title).toBe('Eliminar ambiente');
    expect(useDialogStore.getState().queue).toHaveLength(1);

    useDialogStore.getState().resolveActiveDialog(true);
    await expect(p1).resolves.toBe(true);

    // El segundo diálogo pasa automáticamente a activo
    expect(useDialogStore.getState().activeDialog?.title).toBe('Nuevo relevamiento');
    useDialogStore.getState().resolveActiveDialog('Obra B');
    await expect(p2).resolves.toBe('Obra B');
    expect(useDialogStore.getState().activeDialog).toBeNull();
  });

  it('useDialogStore gestiona toasts no bloqueantes y permite descartarlos', () => {
    const id = notifyMessage('Proyecto cargado', 'success', 0);
    expect(useDialogStore.getState().toasts).toHaveLength(1);
    expect(useDialogStore.getState().toasts[0].message).toBe('Proyecto cargado');

    useDialogStore.getState().dismissToast(id);
    expect(useDialogStore.getState().toasts).toHaveLength(0);
  });

  it('Space.ts re-exporta polygonGeometry y planarCycleDetection manteniendo compatibilidad total', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 0, y: 3 }
    ];

    expect(calculatePolygonArea(square)).toBe(12);
    expect(SpaceFacade.calculatePolygonArea(square)).toBe(12);
    expect(calculatePolygonCentroid(square)).toEqual({ x: 2, y: 1.5 });
    expect(isPointInPolygon({ x: 1, y: 1 }, square)).toBe(true);
    expect(isPointInPolygon({ x: 5, y: 5 }, square)).toBe(false);

    const vertices = new Map([
      ['v1', { x: 0, y: 0 }],
      ['v2', { x: 4, y: 0 }],
      ['v3', { x: 4, y: 3 }],
      ['v4', { x: 0, y: 3 }]
    ]);
    const walls = [
      { id: 'w1', startVertexId: 'v1', endVertexId: 'v2' },
      { id: 'w2', startVertexId: 'v2', endVertexId: 'v3' },
      { id: 'w3', startVertexId: 'v3', endVertexId: 'v4' },
      { id: 'w4', startVertexId: 'v4', endVertexId: 'v1' }
    ];

    const cycles = findEnclosedCycles(walls, vertices);
    expect(cycles).toHaveLength(1);
    expect(SpaceFacade.findEnclosedCycles(walls, vertices)).toHaveLength(1);
  });
});
