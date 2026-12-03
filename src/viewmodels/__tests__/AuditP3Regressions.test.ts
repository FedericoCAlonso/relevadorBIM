/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRUEBAS DE REGRESIÓN (OLA 4 — P3 AUDITORÍA): AuditP3Regressions.test.ts
 * Verifica helpers polimórficos LSP y soporte multi-suscriptor BLE sin fugas.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect, vi } from 'vitest';
import {
  getSpatialNodeDisplayName,
  getSpatialNodeCircuitId,
  type ElectricalElement,
  type Panel
} from '../../models/electrical/ElectricalModel';
import { laserBluetoothService } from '../../services/laserBluetoothService';

describe('Auditoría P3 — LSP e Higiene de Servicios (Ola 4)', () => {
  it('1. getSpatialNodeDisplayName y getSpatialNodeCircuitId funcionan polimórficamente para Bocas y Tableros', () => {
    const boca: ElectricalElement = {
      id: 'b1',
      symbolId: 'sym-planta-toma',
      levelId: 'lvl-1',
      spaceId: 'sp-1',
      placement: 'wall',
      x: 1,
      y: 2,
      heightZ: 0.3,
      label: 'TUG-1',
      circuitId: 'circ-1'
    };

    const panel: Panel = {
      id: 'p1',
      name: 'TSG Principal',
      type: 'principal',
      levelId: 'lvl-1',
      spaceId: 'sp-1',
      x: 0,
      y: 0,
      heightZ: 1.4,
      isThreePhase: false,
      incomings: []
    };

    expect(getSpatialNodeDisplayName(boca)).toBe('TUG-1');
    expect(getSpatialNodeDisplayName(panel)).toBe('TSG Principal');
    expect(getSpatialNodeDisplayName(null, 'Sin asignar')).toBe('Sin asignar');

    expect(getSpatialNodeCircuitId(boca)).toBe('circ-1');
    expect(getSpatialNodeCircuitId(panel)).toBeNull();
    expect(getSpatialNodeCircuitId(undefined)).toBeNull();
  });

  it('2. laserBluetoothService soporta múltiples suscriptores simultáneos sin sobrescribirse', () => {
    const m1 = vi.fn();
    const s1 = vi.fn();
    const m2 = vi.fn();
    const s2 = vi.fn();

    const unsub1 = laserBluetoothService.subscribe(m1, s1);
    const unsub2 = laserBluetoothService.subscribe(m2, s2);

    laserBluetoothService.simulateMeasurement(4.25);
    expect(m1).toHaveBeenCalledWith(4.25);
    expect(m2).toHaveBeenCalledWith(4.25);

    // Al desuscribir al primero, el segundo sigue recibiendo mediciones
    unsub1();
    laserBluetoothService.simulateMeasurement(3.1);
    expect(m1).toHaveBeenCalledTimes(1);
    expect(m2).toHaveBeenCalledWith(3.1);
    expect(m2).toHaveBeenCalledTimes(2);

    unsub2();
  });
});
