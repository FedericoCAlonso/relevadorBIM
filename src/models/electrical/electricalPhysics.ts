/**
 * ═══════════════════════════════════════════════════════════════════════════
 * electricalPhysics.ts — Responsabilidad Única:
 * Fórmulas Físicas y Verificaciones Normativas AEA 90364-771
 * (Caídas de Tensión, Factor de Ocupación de Cañería).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { ConductorLine, ConduitMaterial, ProjectMaterialCatalog } from './ElectricalModel';
import { AEA_CALCULATION_CONSTANTS, getSizesForConduitType } from './electricalStandards';
import { AEA_CONDUIT_OCCUPANCY_LIMITS } from '../../config';

/** Conductividad del cobre comercial en m / (Ohm * mm²) a 20°C */
export const CONDUCTIVIDAD_COBRE = AEA_CALCULATION_CONSTANTS.COPPER_CONDUCTIVITY_M_OHM_MM2;

/**
 * Calcula la caída de tensión porcentual (Delta V %) en un tramo de circuito según AEA 90364-771.
 * Referencia técnica: 1% alimentadores (LP/LS), 3% iluminación, 5% tomas/fuerza motriz.
 */
export function calculateVoltageDropPercent(params: {
  currentA: number;        // Corriente nominal de carga en Amperios
  lengthM: number;         // Longitud del conductor en metros
  sectionMM2: number;      // Sección del cable en mm² (ej: 2.5)
  voltageV?: number;       // Tensión nominal (default 220V monofásico)
  isThreePhase?: boolean;  // Monofásico o trifásico
  cosPhi?: number;         // Factor de potencia (default 0.9)
  resistanceOhmKm?: number; // Resistencia de fabricante en Ohm/km a temp. de régimen
  reactanceOhmKm?: number;  // Reactancia de fabricante en Ohm/km a 50 Hz
  maxAllowedPercent?: number; // Límite de referencia según tipo de circuito (default 3%)
}): { deltaVVolts: number; deltaVPercent: number; isCompliant: boolean } {
  const {
    currentA,
    lengthM,
    sectionMM2,
    voltageV = AEA_CALCULATION_CONSTANTS.VOLTAGE_SINGLE_PHASE_V,
    isThreePhase = false,
    cosPhi = AEA_CALCULATION_CONSTANTS.DEFAULT_POWER_FACTOR_COS_PHI,
    resistanceOhmKm,
    reactanceOhmKm = 0,
    maxAllowedPercent = AEA_CALCULATION_CONSTANTS.MAX_VOLTAGE_DROP_LIGHTING_PERCENT
  } = params;

  if (sectionMM2 <= 0 || voltageV <= 0 || currentA <= 0 || lengthM <= 0) {
    return { deltaVVolts: 0, deltaVPercent: 0, isCompliant: true };
  }

  const k = isThreePhase ? Math.sqrt(3) : 2.0;
  let deltaVVolts = 0;

  if (typeof resistanceOhmKm === 'number' && resistanceOhmKm > 0) {
    // Cálculo riguroso con impedancia de fabricante: Delta V = k * I * (L/1000) * (R*cosPhi + X*sinPhi)
    const sinPhi = Math.sqrt(Math.max(0, 1 - Math.pow(cosPhi, 2)));
    const zEffective = resistanceOhmKm * cosPhi + reactanceOhmKm * sinPhi;
    deltaVVolts = k * currentA * (lengthM / 1000) * zEffective;
  } else {
    // Fórmula simplificada por conductividad de cobre comercial AEA: Delta V = (k * L * I * cosPhi) / (gamma * S)
    deltaVVolts = (k * lengthM * currentA * cosPhi) / (CONDUCTIVIDAD_COBRE * sectionMM2);
  }

  const deltaVPercent = (deltaVVolts / voltageV) * 100;
  const isCompliant = deltaVPercent <= maxAllowedPercent;

  return {
    deltaVVolts: Number(deltaVVolts.toFixed(2)),
    deltaVPercent: Number(deltaVPercent.toFixed(2)),
    isCompliant
  };
}

/**
 * Factor de ocupación de cañería (dato técnico informativo según AEA 90364-771.12.3.4):
 * Referencia según cantidad de conductores: 53% (1), 31% (2), 35% (3 o más).
 * Soporta catálogos de canalizaciones abiertos / personalizados del proyecto.
 */
export function calculateConduitOccupancyFactor(params: {
  conduitDiameterMM: number; // Diámetro o ancho comercial
  material?: ConduitMaterial;
  conductors: ConductorLine[];
  materialCatalog?: ProjectMaterialCatalog;
}): {
  occupancyPercent: number;
  maxAllowedPercent: number;
  isCompliant: boolean;
} {
  const { conduitDiameterMM, material, conductors, materialCatalog } = params;

  let conduitArea = 0;
  if (material) {
    const sizeOpt = getSizesForConduitType(material, materialCatalog).find(
      (s) => s.value === conduitDiameterMM
    );
    if (sizeOpt && typeof sizeOpt.usefulAreaMM2 === 'number' && sizeOpt.usefulAreaMM2 > 0) {
      conduitArea = sizeOpt.usefulAreaMM2;
    }
  }

  if (conduitArea <= 0) {
    // Diámetro interior aproximado consistente con el modelo de caños estándar (0.85)
    const internalDiameter = conduitDiameterMM * 0.85;
    conduitArea = (Math.PI * Math.pow(internalDiameter, 2)) / 4;
  }

  // Estimación de diámetro exterior por conductor (cobre + aislación PVC IRAM 247-3)
  let totalCablesArea = 0;
  for (const c of conductors) {
    const cableExtDiam = 2.0 + Math.sqrt(c.sectionMM2) * 1.0;
    const cableArea = (Math.PI * Math.pow(cableExtDiam, 2)) / 4;
    totalCablesArea += cableArea;
  }

  const occupancyPercent = conduitArea > 0 ? (totalCablesArea / conduitArea) * 100 : 0;
  const maxAllowedPercent =
    conductors.length === 1
      ? AEA_CONDUIT_OCCUPANCY_LIMITS.SINGLE_CONDUCTOR_MAX_PERCENT
      : conductors.length === 2
        ? AEA_CONDUIT_OCCUPANCY_LIMITS.TWO_CONDUCTORS_MAX_PERCENT
        : AEA_CONDUIT_OCCUPANCY_LIMITS.THREE_OR_MORE_CONDUCTORS_MAX_PERCENT;

  return {
    occupancyPercent: Number(occupancyPercent.toFixed(1)),
    maxAllowedPercent,
    isCompliant: occupancyPercent <= maxAllowedPercent
  };
}
