/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: surveyDataGridModel.ts
 * Responsabilidad Única (SRP):
 * Construcción y filtrado puro de filas tabulares para la Planilla Rápida
 * de Relevamiento (`SurveyDataGridModal`): Ambientes, Bocas, Cañerías y
 * Circuitos/Tableros. Sin dependencias de React ni Zustand.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../architecture/BuildingProject';
import type { SpaceCoverType, SpaceScope } from '../architecture/Space';
import { calculateSpaceMetrics, isSpaceCommon } from '../architecture/Space';
import type {
  ConduitMaterial,
  ConduitRoutingPlane,
  ConduitVerificationStatus,
  ElementPlacement,
  SpatialElectricalNode
} from '../electrical/ElectricalModel';
import { getSpatialNodeDisplayName } from '../electrical/ElectricalModel';
import { resolveConduitEffectiveLengthM } from '../electrical/conduitMetrics';
import { getSymbolById } from '../electrical/symbolsLib';
import { DEFAULT_CIRCUIT_COLOR } from '../../config';

export type SurveyDataGridScope = 'active' | 'all';
export type SurveyDataGridTab = 'spaces' | 'elements' | 'conduits' | 'circuits';

export interface SpaceGridRow {
  id: string;
  levelId: string;
  levelName: string;
  name: string;
  coverType: SpaceCoverType;
  scope: SpaceScope;
  ceilingHeight: number;
  floorElevation: number;
  areaM2: number;
}

export interface ElementGridRow {
  id: string;
  levelId: string;
  levelName: string;
  label: string;
  symbolId: string;
  symbolLabel: string;
  spaceName: string;
  circuitId: string | null;
  returnRef: string;
  placement: ElementPlacement;
  heightZ: number;
  boxTypeId: string;
}

export interface ConduitGridRow {
  id: string;
  levelId: string;
  levelName: string;
  fromLabel: string;
  toLabel: string;
  circuitId: string | null;
  verificationStatus: ConduitVerificationStatus;
  routingPlane: ConduitRoutingPlane;
  material: ConduitMaterial;
  diameterMM: number;
  effectiveLengthM: number;
  manualLengthM?: number;
  conductorsCount: number;
}

export interface CircuitGridRow {
  id: string;
  name: string;
  panelId: string;
  panelName: string;
  type: string;
  wireSectionBaseMM2: number;
  breakerAmperageA: number;
  assignedElementsCount: number;
  color: string;
}

function matchesQuery(fields: ReadonlyArray<string | number | undefined | null>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => String(f ?? '').toLowerCase().includes(q));
}

export function buildSpaceGridRows(
  project: BuildingProject,
  scope: SurveyDataGridScope,
  query: string
): SpaceGridRow[] {
  const levelsMap = new Map(project.levels.map((l) => [l.id, l.name]));
  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const wallsMap = new Map(project.walls.map((w) => [w.id, w]));

  const rows: SpaceGridRow[] = [];
  for (const sp of project.spaces) {
    if (scope === 'active' && sp.levelId !== project.activeLevelId) continue;
    const levelName = levelsMap.get(sp.levelId) || 'Nivel';
    const metrics = calculateSpaceMetrics(sp, verticesMap, wallsMap);
    const coverType: SpaceCoverType = sp.coverType || 'cubierto';
    const spaceScope: SpaceScope = isSpaceCommon(sp) ? 'comun' : 'privado';

    if (!matchesQuery([sp.name, levelName, coverType, spaceScope], query)) continue;

    rows.push({
      id: sp.id,
      levelId: sp.levelId,
      levelName,
      name: sp.name,
      coverType,
      scope: spaceScope,
      ceilingHeight: sp.ceilingHeight,
      floorElevation: sp.floorElevation ?? 0,
      areaM2: Number(metrics.areaM2.toFixed(2))
    });
  }
  return rows;
}

export function buildElementGridRows(
  project: BuildingProject,
  scope: SurveyDataGridScope,
  query: string
): ElementGridRow[] {
  const levelsMap = new Map(project.levels.map((l) => [l.id, l.name]));
  const spacesMap = new Map(project.spaces.map((s) => [s.id, s.name]));
  const circuitsMap = new Map(project.circuits.map((c) => [c.id, c.name]));

  const rows: ElementGridRow[] = [];
  for (const el of project.electricalElements) {
    if (scope === 'active' && el.levelId !== project.activeLevelId) continue;
    const levelName = levelsMap.get(el.levelId) || 'Nivel';
    const symbolLabel = getSymbolById(el.symbolId)?.label || el.symbolId;
    const spaceName = spacesMap.get(el.spaceId) || '—';
    const circuitName = el.circuitId ? circuitsMap.get(el.circuitId) || '' : '';

    if (
      !matchesQuery(
        [el.label, symbolLabel, spaceName, circuitName, el.returnRef, levelName],
        query
      )
    ) {
      continue;
    }

    rows.push({
      id: el.id,
      levelId: el.levelId,
      levelName,
      label: el.label || '',
      symbolId: el.symbolId,
      symbolLabel,
      spaceName,
      circuitId: el.circuitId ?? null,
      returnRef: el.returnRef || '',
      placement: el.placement,
      heightZ: el.heightZ,
      boxTypeId: el.boxTypeId || ''
    });
  }
  return rows;
}

export function buildConduitGridRows(
  project: BuildingProject,
  scope: SurveyDataGridScope,
  query: string
): ConduitGridRow[] {
  const levelsMap = new Map(project.levels.map((l) => [l.id, l]));
  const nodesMap = new Map<string, SpatialElectricalNode>();
  project.electricalElements.forEach((el) => nodesMap.set(el.id, el));
  (project.panels || []).forEach((p) => nodesMap.set(p.id, p));
  const circuitsMap = new Map(project.circuits.map((c) => [c.id, c.name]));

  const rows: ConduitGridRow[] = [];
  for (const cond of project.conduits) {
    if (
      scope === 'active' &&
      cond.fromLevelId !== project.activeLevelId &&
      cond.toLevelId !== project.activeLevelId
    ) {
      continue;
    }
    const fromNode = nodesMap.get(cond.fromElementId);
    const toNode = nodesMap.get(cond.toElementId);
    const fromLabel = getSpatialNodeDisplayName(fromNode, cond.fromElementId.slice(-5));
    const toLabel = getSpatialNodeDisplayName(toNode, cond.toElementId.slice(-5));
    const levelName = levelsMap.get(cond.fromLevelId)?.name || 'Nivel';
    const circuitName = cond.circuitId ? circuitsMap.get(cond.circuitId) || '' : '';
    const effectiveLengthM = resolveConduitEffectiveLengthM({
      conduit: cond,
      fromElement: fromNode,
      toElement: toNode,
      levelsMap,
      spaces: project.spaces
    });

    if (
      !matchesQuery(
        [fromLabel, toLabel, circuitName, cond.material, cond.diameterMM, levelName],
        query
      )
    ) {
      continue;
    }

    rows.push({
      id: cond.id,
      levelId: cond.fromLevelId,
      levelName,
      fromLabel,
      toLabel,
      circuitId: cond.circuitId ?? null,
      verificationStatus: cond.verificationStatus ?? 'verified',
      routingPlane: cond.routingPlane || 'wall',
      material: cond.material,
      diameterMM: cond.diameterMM,
      effectiveLengthM,
      manualLengthM: cond.manualLengthM,
      conductorsCount: cond.conductors.length
    });
  }
  return rows;
}

export function buildCircuitGridRows(project: BuildingProject, query: string): CircuitGridRow[] {
  const panelsMap = new Map((project.panels || []).map((p) => [p.id, p.name]));
  const countsByCircuit = new Map<string, number>();
  for (const el of project.electricalElements) {
    if (el.circuitId) {
      countsByCircuit.set(el.circuitId, (countsByCircuit.get(el.circuitId) || 0) + 1);
    }
  }

  const rows: CircuitGridRow[] = [];
  for (const c of project.circuits) {
    const panelName = panelsMap.get(c.panelId) || 'Tablero';
    if (!matchesQuery([c.name, panelName, c.type, c.wireSectionBaseMM2], query)) continue;
    rows.push({
      id: c.id,
      name: c.name,
      panelId: c.panelId,
      panelName,
      type: c.type,
      wireSectionBaseMM2: c.wireSectionBaseMM2,
      breakerAmperageA: c.breakerAmperageA ?? 16,
      assignedElementsCount: countsByCircuit.get(c.id) || 0,
      color: c.color || DEFAULT_CIRCUIT_COLOR
    });
  }
  return rows;
}
