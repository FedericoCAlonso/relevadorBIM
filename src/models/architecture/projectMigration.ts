/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO DE DOMINIO PURO: projectMigration.ts
 * Responsabilidad Única (SRP):
 * Normalización y migración de proyectos BIM cargados desde JSON (conversión
 * de tableros legacy basados en elementId a entidades Panel autónomas) y
 * fábrica determinística de tableros/circuitos iniciales por defecto.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from './BuildingProject';
import { createDefaultLevel } from './Level';
import type { Circuit, Panel } from '../electrical/ElectricalModel';
import { createDefaultMaterialCatalog } from '../electrical/electricalStandards';
import { normalizeSymbolId } from '../electrical/symbolsLib';
import { CIRCUIT_COLOR_PALETTE } from '../../config';

/**
 * Normaliza un proyecto cargado desde persistencia o archivo JSON,
 * migrando tableros legacy vinculados por `elementId` a entidades `Panel` autónomas,
 * normalizando IDs de símbolos heredados y garantizando colecciones base válidas.
 */
export function migrateLoadedProject(project: BuildingProject): BuildingProject {
  const rawLevels = Array.isArray(project.levels) && project.levels.length > 0
    ? project.levels
    : [createDefaultLevel()];
  const activeLevelId = project.activeLevelId || rawLevels[0].id;
  const rawElements = Array.isArray(project.electricalElements) ? project.electricalElements : [];
  const rawPanels = Array.isArray(project.panels) ? project.panels : [];
  const rawConduits = Array.isArray(project.conduits) ? project.conduits : [];

  const elementIdToPanelId = new Map<string, string>();
  for (const p of rawPanels) {
    if (p.elementId) {
      elementIdToPanelId.set(p.elementId, p.id);
    }
  }

  const migratedPanels: Panel[] = rawPanels.map((p) => {
    const legacyEl = p.elementId
      ? rawElements.find((e) => e.id === p.elementId)
      : null;

    const hasIncomings = p.incomings && p.incomings.length > 0;
    const defaultIncomings = hasIncomings
      ? p.incomings
      : [
          {
            id: `inc-${p.id}-grid`,
            sourceType:
              p.type === 'principal' ? ('grid_meter' as const) : ('upstream_panel' as const),
            name:
              p.type === 'principal'
                ? 'Acometida Red (Distribuidora)'
                : 'Alimentador Seccional',
            voltageV: p.isThreePhase ? 380 : 220,
            phases: (p.isThreePhase ? 3 : 1) as 1 | 3,
            mainBreakerAmperageA: p.mainBreakerAmperageA || 32,
            mainDifferentialAmperageA: p.mainDifferentialAmperageA || 40,
            isDefaultActive: true
          }
        ];

    const rawSymbolId =
      p.symbolId ||
      legacyEl?.symbolId ||
      (p.type === 'principal' ? 'sym-planta-tp' : 'sym-planta-ts');

    const hasNonZeroCoords =
      (p.x !== undefined && p.x !== 0) || (p.y !== undefined && p.y !== 0);

    return {
      ...p,
      x: p.x ?? legacyEl?.x ?? 0,
      y: p.y ?? legacyEl?.y ?? 0,
      heightZ: p.heightZ ?? legacyEl?.heightZ ?? 1.4,
      levelId: p.levelId || legacyEl?.levelId || activeLevelId,
      spaceId: p.spaceId || legacyEl?.spaceId || 'espacio-principal',
      wallId: p.wallId ?? legacyEl?.wallId ?? null,
      wallOffset: p.wallOffset ?? legacyEl?.wallOffset,
      rotation: p.rotation ?? legacyEl?.rotation ?? 0,
      side: p.side ?? legacyEl?.side,
      isPlaced:
        p.isPlaced !== undefined
          ? p.isPlaced
          : Boolean(legacyEl || p.wallId || hasNonZeroCoords),
      symbolId: normalizeSymbolId(rawSymbolId),
      hasEarthBar: p.hasEarthBar ?? true,
      incomings: defaultIncomings
    };
  });

  // Rescatar elementos legacy con `isPanel: true` que no tenían un `Panel` en `project.panels`
  for (const el of rawElements) {
    if (el.isPanel && !elementIdToPanelId.has(el.id)) {
      const rescuedPanelId = `pan-migrated-${el.id}`;
      elementIdToPanelId.set(el.id, rescuedPanelId);
      const isPrincipal = el.symbolId.includes('principal') || el.symbolId === 'sym-planta-tp';
      migratedPanels.push({
        id: rescuedPanelId,
        name: el.label || (isPrincipal ? 'Tablero Principal' : 'Tablero Seccional'),
        type: isPrincipal ? 'principal' : 'seccional',
        levelId: el.levelId || activeLevelId,
        spaceId: el.spaceId || 'espacio-principal',
        wallId: el.wallId ?? null,
        wallOffset: el.wallOffset,
        x: el.x,
        y: el.y,
        heightZ: el.heightZ ?? 1.4,
        rotation: el.rotation ?? 0,
        side: el.side,
        isPlaced: true,
        symbolId: normalizeSymbolId(el.symbolId || (isPrincipal ? 'sym-planta-tp' : 'sym-planta-ts')),
        isThreePhase: false,
        mainBreakerAmperageA: 32,
        mainDifferentialAmperageA: 40,
        hasEarthBar: true,
        incomings: [
          {
            id: `inc-${rescuedPanelId}-grid`,
            sourceType: isPrincipal ? 'grid_meter' : 'upstream_panel',
            name: isPrincipal ? 'Acometida Red (Distribuidora)' : 'Alimentador Seccional',
            voltageV: 220,
            phases: 1,
            mainBreakerAmperageA: 32,
            mainDifferentialAmperageA: 40,
            isDefaultActive: true
          }
        ]
      });
    }
  }

  const migratedConduits = rawConduits.map((c) => ({
    ...c,
    fromElementId: elementIdToPanelId.get(c.fromElementId) || c.fromElementId,
    toElementId: elementIdToPanelId.get(c.toElementId) || c.toElementId
  }));

  const migratedElements = rawElements
    .filter((el) => !el.isPanel && !elementIdToPanelId.has(el.id))
    .map((el) => ({
      ...el,
      symbolId: normalizeSymbolId(el.symbolId)
    }));

  return {
    ...project,
    activeLevelId,
    levels: rawLevels,
    vertices: Array.isArray(project.vertices) ? project.vertices : [],
    walls: Array.isArray(project.walls) ? project.walls : [],
    openings: Array.isArray(project.openings) ? project.openings : [],
    spaces: Array.isArray(project.spaces) ? project.spaces : [],
    circuits: Array.isArray(project.circuits) ? project.circuits : [],
    verticalPortals: Array.isArray(project.verticalPortals) ? project.verticalPortals : [],
    columns: Array.isArray(project.columns) ? project.columns : [],
    beams: Array.isArray(project.beams) ? project.beams : [],
    panels: migratedPanels,
    conduits: migratedConduits,
    electricalElements: migratedElements,
    materialCatalog: project.materialCatalog || createDefaultMaterialCatalog(),
    underlaySheets: project.underlaySheets || {},
    fieldPhotos: Array.isArray(project.fieldPhotos) ? project.fieldPhotos : [],
    dimensions: Array.isArray(project.dimensions) ? project.dimensions : []
  };
}

/**
 * Construye los tableros y circuitos iniciales por defecto (C1 IUG, C2 TUG, C3 TUE)
 * cuando el proyecto aún no posee circuitos creados.
 */
export function buildDefaultPanelsAndCircuits(
  project: BuildingProject,
  now: number = Date.now()
): { panels: Panel[]; circuits: Circuit[] } | null {
  const existingCircuits = Array.isArray(project.circuits) ? project.circuits : [];
  if (existingCircuits.length > 0) return null;

  const existingPanels = Array.isArray(project.panels) ? project.panels : [];
  const panelId = existingPanels[0]?.id || `pan-${now}`;
  const panels: Panel[] =
    existingPanels.length > 0
      ? existingPanels
      : [
          {
            id: panelId,
            name: 'Tablero Seccional General (TSG)',
            type: 'principal',
            levelId: project.activeLevelId,
            spaceId: 'espacio-principal',
            x: 0,
            y: 0,
            heightZ: 1.4,
            isPlaced: false,
            symbolId: 'sym-planta-tp',
            isThreePhase: false,
            mainBreakerAmperageA: 32,
            mainDifferentialAmperageA: 40,
            hasEarthBar: true,
            incomings: [
              {
                id: `inc-${now}-grid`,
                sourceType: 'grid_meter',
                name: 'Acometida Red (Distribuidora)',
                voltageV: 220,
                phases: 1,
                mainBreakerAmperageA: 32,
                mainDifferentialAmperageA: 40,
                isDefaultActive: true
              }
            ]
          }
        ];

  const circuits: Circuit[] = [
    {
      id: `circ-${now}-1`,
      panelId,
      name: 'C1 - IUG (Iluminación)',
      type: 'IUG',
      voltageV: 220,
      wireSectionBaseMM2: 1.5,
      breakerAmperageA: 10,
      color: CIRCUIT_COLOR_PALETTE[0],
      description: 'Circuito de Iluminación Uso General'
    },
    {
      id: `circ-${now}-2`,
      panelId,
      name: 'C2 - TUG (Tomacorrientes)',
      type: 'TUG',
      voltageV: 220,
      wireSectionBaseMM2: 2.5,
      breakerAmperageA: 16,
      color: CIRCUIT_COLOR_PALETTE[6],
      description: 'Circuito de Tomas de Uso General'
    },
    {
      id: `circ-${now}-3`,
      panelId,
      name: 'C3 - TUE (Tomas Especiales)',
      type: 'TUE',
      voltageV: 220,
      wireSectionBaseMM2: 2.5,
      breakerAmperageA: 20,
      color: CIRCUIT_COLOR_PALETTE[2],
      description: 'Circuito de Tomas de Uso Especial'
    }
  ];

  return { panels, circuits };
}
