/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVICIO: cotizadorBridge.ts
 * Puente de Exportación de Cómputo Métrico hacia el Cotizador IEBA.
 * Computa automáticamente metros de caño, bocas AEA y conductores.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../models/architecture/BuildingProject';
import { resolveConduitEffectiveLengthM } from '../models/electrical/calculations';
import { calculatePolygonArea, resolveSpacePolygon } from '../models/architecture/Space';
import type { SpatialElectricalNode } from '../models/electrical/ElectricalModel';
import { conductorBelongsToCircuit } from '../models/electrical/electricalConductorDerivation';
import {
  getConductorColorLabel,
  calculateProjectLimitSurface,
  formatConduitSizeLabel,
  isConduitPipe,
  isConduitPresumed
} from '../models/electrical/electricalStandards';
import { escapeCsvCell } from './materialExportService';

export interface ConductoresDetallados {
  tierraPePorSeccionM: Record<string, number>;
  fasesPorSeccionM: Record<string, number>;
  neutrosPorSeccionM: Record<string, number>;
  retornosPorSeccionM: Record<string, number>;
  totalMetros: number;
}

export interface ComputoMetricoExport {
  proyectoId: string;
  proyectoNombre: string;
  superficieTotalM2: number;
  superficieLimiteM2?: number;
  gradoElectrificacion?: string;
  cañeriasPorDiametro: Record<string, number>; // Ej: { "19mm (3/4\")": 45.2, "25mm (1\")": 18.0 }
  bocasPorTipo: Record<string, number>;        // Ej: { "IUG": 12, "TUG": 18, "TUE": 2 }
  tablerosPorTipo?: Record<string, number>;    // Ej: { "Tablero Principal (TP)": 1 }
  conductoresPorSeccionM: Record<string, number>; // Ej: { "1.5 mm²": 90.4, "2.5 mm²": 108.0 }
  conductoresDetallados?: ConductoresDetallados;
  ambientesComputados: {
    nombre: string;
    areaM2: number;
    bocasCount: number;
  }[];
  cañeriasVerificadasMetros?: number;
  cañeriasPresuntasMetros?: number;
  tramosVerificadosCount?: number;
  tramosPresuntosCount?: number;
  includePresumed?: boolean;
  circuitIdFilter?: string | null;
  timestamp: number;
}

export interface ComputoCotizadorOptions {
  includePresumed?: boolean;
}

/**
 * Genera el cómputo métrico completo del proyecto listo para cotizar.
 * Opcionalmente puede filtrarse por un circuito específico y controlar la inclusión de tramos presuntos.
 */
export function generarComputoCotizador(
  project: BuildingProject,
  circuitIdFilter?: string,
  options?: ComputoCotizadorOptions
): ComputoMetricoExport {
  const includePresumed = options?.includePresumed ?? true;
  const verticesMap = new Map(project.vertices.map(v => [v.id, v]));
  const levelsMap = new Map(project.levels.map(l => [l.id, l]));

  const nodesMap = new Map<string, SpatialElectricalNode>();
  project.electricalElements.forEach(e => nodesMap.set(e.id, e));
  (project.panels || []).forEach(p => nodesMap.set(p.id, p));

  // 1. Cómputo de superficies por ambiente (excluye tableros del conteo de bocas de consumo)
  let superficieTotalM2 = 0;
  const ambientesComputados: { nombre: string; areaM2: number; bocasCount: number }[] = [];

  for (const space of project.spaces) {
    const poly = resolveSpacePolygon(space, verticesMap);
    const area = calculatePolygonArea(poly);
    superficieTotalM2 += area;

    const bocasCount = project.electricalElements.filter(
      el => el.spaceId === space.id && !el.isPanel && !el.isTerminalReference && el.symbolId !== 'sym-terminal-referencia' &&
        (!circuitIdFilter || el.circuitId === circuitIdFilter)
    ).length;
    ambientesComputados.push({
      nombre: space.name,
      areaM2: Number(area.toFixed(2)),
      bocasCount
    });
  }

  // 2. Cómputo de cañerías y conductores
  const cañeriasPorDiametro: Record<string, number> = {};
  const conductoresPorSeccionM: Record<string, number> = {};
  const conductoresDetallados: ConductoresDetallados = {
    tierraPePorSeccionM: {},
    fasesPorSeccionM: {},
    neutrosPorSeccionM: {},
    retornosPorSeccionM: {},
    totalMetros: 0
  };

  let cañeriasVerificadasMetros = 0;
  let cañeriasPresuntasMetros = 0;
  let tramosVerificadosCount = 0;
  let tramosPresuntosCount = 0;

  for (const conduit of project.conduits) {
    const elFrom = nodesMap.get(conduit.fromElementId);
    const elTo = nodesMap.get(conduit.toElementId);
    if (!elFrom || !elTo) continue;

    const carriesCircuit = !circuitIdFilter ||
      conduit.circuitId === circuitIdFilter ||
      (conduit.circuitIds && conduit.circuitIds.includes(circuitIdFilter));

    if (!carriesCircuit) continue;

    const len = resolveConduitEffectiveLengthM({
      conduit,
      fromElement: elFrom,
      toElement: elTo,
      levelsMap,
      spaces: project.spaces
    });

    const presumed = isConduitPresumed(conduit);
    if (presumed) {
      cañeriasPresuntasMetros += len;
      tramosPresuntosCount += 1;
      if (!includePresumed) continue;
    } else {
      cañeriasVerificadasMetros += len;
      tramosVerificadosCount += 1;
    }

    // Agrupar cañerías por diámetro o dimensión de bandeja (acumulación sin deriva de redondeo)
    const isTray =
      !isConduitPipe(conduit.material) ||
      Boolean(project.materialCatalog?.conduitTypes.find((t) => t.id === conduit.material)?.isTray);
    const diamLabel = isTray
      ? formatConduitSizeLabel(conduit.material, conduit.diameterMM, project.materialCatalog)
      : `Ø${conduit.diameterMM} mm`;
    cañeriasPorDiametro[diamLabel] = (cañeriasPorDiametro[diamLabel] || 0) + len;

    // Agrupar conductores que viajan dentro del caño
    const conduitCircuitIds = conduit.circuitIds || (conduit.circuitId ? [conduit.circuitId] : []);

    for (const c of conduit.conductors) {
      if (circuitIdFilter && !conductorBelongsToCircuit(c, circuitIdFilter, conduitCircuitIds)) {
        continue;
      }

      const secLabel = `${c.sectionMM2} mm²`;
      conductoresPorSeccionM[secLabel] = (conductoresPorSeccionM[secLabel] || 0) + len;

      if (c.role === 'pe') {
        conductoresDetallados.tierraPePorSeccionM[secLabel] =
          (conductoresDetallados.tierraPePorSeccionM[secLabel] || 0) + len;
      } else if (c.role === 'neutro') {
        conductoresDetallados.neutrosPorSeccionM[secLabel] =
          (conductoresDetallados.neutrosPorSeccionM[secLabel] || 0) + len;
      } else if (c.role === 'retorno' || c.role === 'comando') {
        const retLabel = c.reference ? `${secLabel} (${c.reference})` : secLabel;
        conductoresDetallados.retornosPorSeccionM[retLabel] =
          (conductoresDetallados.retornosPorSeccionM[retLabel] || 0) + len;
      } else {
        const colorLabel = getConductorColorLabel(c.color, c.role);
        const faseLabel = `Fase ${colorLabel} ${secLabel}`;
        conductoresDetallados.fasesPorSeccionM[faseLabel] =
          (conductoresDetallados.fasesPorSeccionM[faseLabel] || 0) + len;
      }
      conductoresDetallados.totalMetros += len;
    }
  }

  // Redondeo único final para evitar deriva acumulada por iteración
  const roundRecord = (rec: Record<string, number>) => {
    for (const key of Object.keys(rec)) {
      rec[key] = Number(rec[key].toFixed(1));
    }
  };
  roundRecord(cañeriasPorDiametro);
  roundRecord(conductoresPorSeccionM);
  roundRecord(conductoresDetallados.tierraPePorSeccionM);
  roundRecord(conductoresDetallados.fasesPorSeccionM);
  roundRecord(conductoresDetallados.neutrosPorSeccionM);
  roundRecord(conductoresDetallados.retornosPorSeccionM);
  conductoresDetallados.totalMetros = Number(conductoresDetallados.totalMetros.toFixed(1));

  // 3. Cómputo de bocas agrupadas por uso reglamentario (excluyendo tableros y etiquetas de pase)
  const bocasPorTipo: Record<string, number> = {};
  for (const el of project.electricalElements) {
    if (el.isPanel || el.isTerminalReference || el.symbolId === 'sym-terminal-referencia') continue;
    if (circuitIdFilter && el.circuitId !== circuitIdFilter) continue;

    let tipo = 'OTRO';
    if (
      el.symbolId.includes('techo') ||
      el.symbolId.includes('aplique') ||
      el.symbolId.includes('boca-pared') ||
      el.symbolId.includes('luminaria')
    ) {
      tipo = 'IUG (Iluminación)';
    } else if (el.symbolId.includes('enchufe') || el.symbolId.includes('toma')) {
      tipo = el.symbolId.includes('especial') ? 'TUE (Tomas Especiales)' : 'TUG (Tomas Generales)';
    } else if (el.symbolId.includes('interruptor') || el.symbolId.includes('llave')) {
      tipo = 'Interruptores / Comandos';
    } else if (el.symbolId.includes('caja-pase') || el.symbolId.includes('caja_pase')) {
      tipo = 'Cajas de Pase / Derivación';
    }

    bocasPorTipo[tipo] = (bocasPorTipo[tipo] || 0) + 1;
  }

  // 4. Cómputo de tableros distribuidores
  const tablerosPorTipo: Record<string, number> = {};
  for (const p of project.panels || []) {
    if (p.isPlaced !== false) {
      if (circuitIdFilter) {
        const circ = project.circuits.find(c => c.id === circuitIdFilter);
        if (circ && circ.panelId !== p.id) continue;
      }
      const tipo =
        p.type === 'principal'
          ? 'Tablero Principal (TP)'
          : p.type === 'auxiliar'
            ? 'Tablero Auxiliar'
            : 'Tablero Seccional (TS)';
      tablerosPorTipo[tipo] = (tablerosPorTipo[tipo] || 0) + 1;
    }
  }

  const wallsMap = new Map(project.walls.map(w => [w.id, w]));
  const limitSurfaceBreakdown = calculateProjectLimitSurface(project.spaces, verticesMap, wallsMap);

  return {
    proyectoId: project.meta.id,
    proyectoNombre: project.meta.name,
    superficieTotalM2: Number(superficieTotalM2.toFixed(2)),
    superficieLimiteM2: limitSurfaceBreakdown.totalLimitAreaM2,
    gradoElectrificacion: limitSurfaceBreakdown.electrificationDegree.label,
    cañeriasPorDiametro,
    bocasPorTipo,
    tablerosPorTipo,
    conductoresPorSeccionM,
    conductoresDetallados,
    ambientesComputados,
    cañeriasVerificadasMetros: Number(cañeriasVerificadasMetros.toFixed(1)),
    cañeriasPresuntasMetros: Number(cañeriasPresuntasMetros.toFixed(1)),
    tramosVerificadosCount,
    tramosPresuntosCount,
    includePresumed,
    circuitIdFilter: circuitIdFilter || null,
    timestamp: Date.now()
  };
}

export type SurveyComputo = ComputoMetricoExport;
export const computeProjectSurvey = generarComputoCotizador;

/**
 * Genera una planilla CSV estructurada con el cómputo métrico de materiales.
 */
export function exportComputoToCsv(computo: ComputoMetricoExport): string {
  const rows: string[] = [];

  rows.push(`CÓMPUTO MÉTRICO DE INSTALACIÓN ELÉCTRICA`);
  rows.push(`Proyecto:;${escapeCsvCell(computo.proyectoNombre)}`);
  rows.push(`Fecha:;${new Date(computo.timestamp).toLocaleString('es-AR')}`);
  rows.push(`Superficie Cubierta Relevada:;${computo.superficieTotalM2} m²`);
  if (computo.circuitIdFilter) {
    rows.push(`Filtro Circuito Activo:;${escapeCsvCell(computo.circuitIdFilter)}`);
  }
  if ((computo.tramosPresuntosCount ?? 0) > 0) {
    rows.push(
      `Tramos Verificados:;${computo.tramosVerificadosCount ?? 0} (${computo.cañeriasVerificadasMetros ?? 0} m)`
    );
    rows.push(
      `Tramos Presuntos:;${computo.tramosPresuntosCount ?? 0} (${computo.cañeriasPresuntasMetros ?? 0} m)${computo.includePresumed === false ? ' [Excluidos]' : ' [Incluidos]'}`
    );
  }
  rows.push(``);

  rows.push(`1. BOCAS ELÉCTRICAS`);
  rows.push(`Tipo de Boca / Consumo;Cantidad`);
  for (const [tipo, cant] of Object.entries(computo.bocasPorTipo)) {
    rows.push(`${escapeCsvCell(tipo)};${cant}`);
  }
  rows.push(``);

  rows.push(`2. CAÑERÍAS Y CANALIZACIONES`);
  rows.push(`Calibre / Diámetro;Metros Lineales (m)`);
  for (const [diam, metros] of Object.entries(computo.cañeriasPorDiametro)) {
    rows.push(`${escapeCsvCell(diam)};${metros}`);
  }
  rows.push(``);

  rows.push(`3. CONDUCTORES DE COBRE (IRAM NM 247-3 / 62267)`);
  if (computo.conductoresDetallados) {
    rows.push(`3.1. CABLE DE PUESTA A TIERRA (PE VERDE-AMARILLO)`);
    rows.push(`Sección Nominal;Metros Totales (m)`);
    for (const [sec, metros] of Object.entries(computo.conductoresDetallados.tierraPePorSeccionM)) {
      rows.push(`${escapeCsvCell(`PE ${sec}`)};${metros}`);
    }
    rows.push(``);

    rows.push(`3.2. CABLES DE FASE`);
    rows.push(`Fase / Color / Sección;Metros Totales (m)`);
    for (const [fase, metros] of Object.entries(computo.conductoresDetallados.fasesPorSeccionM)) {
      rows.push(`${escapeCsvCell(fase)};${metros}`);
    }
    rows.push(``);

    rows.push(`3.3. CABLES DE NEUTRO (CELESTE)`);
    rows.push(`Sección Nominal;Metros Totales (m)`);
    for (const [sec, metros] of Object.entries(computo.conductoresDetallados.neutrosPorSeccionM)) {
      rows.push(`${escapeCsvCell(`Neutro ${sec}`)};${metros}`);
    }
    rows.push(``);

    if (Object.keys(computo.conductoresDetallados.retornosPorSeccionM).length > 0) {
      rows.push(`3.4. RETORNOS DE EFECTO`);
      rows.push(`Sección Nominal;Metros Totales (m)`);
      for (const [sec, metros] of Object.entries(computo.conductoresDetallados.retornosPorSeccionM)) {
        rows.push(`${escapeCsvCell(`Retorno ${sec}`)};${metros}`);
      }
      rows.push(``);
    }

    rows.push(`3.5. RESUMEN CONSOLIDADO POR SECCIÓN (TOTAL COBRE)`);
    rows.push(`Sección Nominal (mm²);Metros Totales (m)`);
    for (const [sec, metros] of Object.entries(computo.conductoresPorSeccionM)) {
      rows.push(`${escapeCsvCell(sec)};${metros}`);
    }
  } else {
    rows.push(`Sección Nominal (mm²);Metros Totales (m)`);
    for (const [sec, metros] of Object.entries(computo.conductoresPorSeccionM)) {
      rows.push(`${escapeCsvCell(sec)};${metros}`);
    }
  }
  rows.push(``);

  rows.push(`4. AMBIENTES Y RECINTOS RELEVADOS`);
  rows.push(`Ambiente;Superficie (m²);Bocas Asignadas`);
  for (const amb of computo.ambientesComputados) {
    rows.push(`${escapeCsvCell(amb.nombre)};${amb.areaM2};${amb.bocasCount}`);
  }

  if (computo.tablerosPorTipo && Object.keys(computo.tablerosPorTipo).length > 0) {
    rows.push(``);
    rows.push(`5. TABLEROS Y GABINETES DE DISTRIBUCIÓN`);
    rows.push(`Tipo de Tablero;Cantidad`);
    for (const [tipo, cant] of Object.entries(computo.tablerosPorTipo)) {
      rows.push(`${escapeCsvCell(tipo)};${cant}`);
    }
  }

  return rows.join('\r\n');
}

export function downloadComputoCsv(computo: SurveyComputo): void {
  const csvContent = exportComputoToCsv(computo);
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const sanitized = (computo.proyectoNombre || 'computo')
    .toLowerCase()
    .replace(/[^a-z0-9]/gi, '_')
    .slice(0, 30);

  const a = document.createElement('a');
  a.href = url;
  a.download = `computo_${sanitized}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
