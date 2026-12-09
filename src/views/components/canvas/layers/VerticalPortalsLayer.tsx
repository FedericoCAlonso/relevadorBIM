/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CAPA SVG: VerticalPortalsLayer.tsx
 * Responsabilidad Única (SRP):
 * Renderizado CAD normalizado de Portales Verticales (Escaleras, Ascensores y
 * Plenos Técnicos de Montante) proyectados en el nivel activo, con soporte de
 * selección y arrastre táctil/mouse con snap suave.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useRef } from 'react';
import type { Level } from '../../../../models/architecture/Level';
import {
  type VerticalPortal,
  type PortalLevelRole,
  computeStairsRenderGeometry,
  computeElevatorRenderGeometry,
  getPortalLevelsBadge
} from '../../../../models/architecture/VerticalPortal';
import { CAD_VERTICAL_PORTAL_STYLES as S } from '../../../../config';

export interface VisibleVerticalPortalItem {
  portal: VerticalPortal;
  role: PortalLevelRole;
}

interface VerticalPortalsLayerProps {
  items: VisibleVerticalPortalItem[];
  levels: readonly Level[];
  zoom: number;
  selectedPortalId: string | null;
  isArchitectureLocked: boolean;
  wasDraggingRecentlyRef: React.RefObject<() => boolean>;
  isInteractionInterceptedRef: React.RefObject<boolean>;
  isDraggingObjectRef: React.RefObject<boolean>;
  lastDragEndTimeRef: React.RefObject<number>;
  triggerPlacementRef: React.RefObject<(clientX: number, clientY: number) => void>;
  onSelectPortal: (portalId: string) => void;
  onUpdatePortal: (
    portalId: string,
    updates: Partial<VerticalPortal>,
    options?: { skipHistory?: boolean }
  ) => void;
}

interface PortalDragState {
  portalId: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  moved: boolean;
}

function getCurrentTimestampMs(): number {
  return Date.now();
}

export const VerticalPortalsLayer: React.FC<VerticalPortalsLayerProps> = React.memo(
  ({
    items,
    levels,
    zoom,
    selectedPortalId,
    isArchitectureLocked,
    wasDraggingRecentlyRef,
    isInteractionInterceptedRef,
    isDraggingObjectRef,
    lastDragEndTimeRef,
    triggerPlacementRef,
    onSelectPortal,
    onUpdatePortal
  }) => {
    const dragRef = useRef<PortalDragState | null>(null);

    if (items.length === 0) return null;

    const handlePointerDown = (e: React.PointerEvent<SVGGElement>, portal: VerticalPortal) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (isArchitectureLocked || isInteractionInterceptedRef.current) return;

      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      isDraggingObjectRef.current = true;

      dragRef.current = {
        portalId: portal.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: portal.x,
        origY: portal.y,
        moved: false
      };
    };

    const handlePointerMove = (e: React.PointerEvent<SVGGElement>) => {
      const drag = dragRef.current;
      if (!drag) return;

      const dxPx = e.clientX - drag.startClientX;
      const dyPx = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dxPx, dyPx) < 4) return;

      drag.moved = true;
      const rawX = drag.origX + dxPx / zoom;
      const rawY = drag.origY + dyPx / zoom;
      // Cuantización suave de 5 cm para alineación limpia
      const snappedX = Number((Math.round(rawX * 20) / 20).toFixed(3));
      const snappedY = Number((Math.round(rawY * 20) / 20).toFixed(3));

      onUpdatePortal(drag.portalId, { x: snappedX, y: snappedY }, { skipHistory: true });
    };

    const handlePointerUp = (e: React.PointerEvent<SVGGElement>, portal: VerticalPortal) => {
      const drag = dragRef.current;
      if (!drag) return;

      dragRef.current = null;
      isDraggingObjectRef.current = false;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignorar si ya fue liberado
      }

      if (drag.moved) {
        lastDragEndTimeRef.current = getCurrentTimestampMs();
        // Commit final al historial Undo/Redo en 1 solo snapshot
        const dxPx = e.clientX - drag.startClientX;
        const dyPx = e.clientY - drag.startClientY;
        const snappedX = Number((Math.round((drag.origX + dxPx / zoom) * 20) / 20).toFixed(3));
        const snappedY = Number((Math.round((drag.origY + dyPx / zoom) * 20) / 20).toFixed(3));
        onUpdatePortal(portal.id, { x: snappedX, y: snappedY });
        onSelectPortal(portal.id);
      }
    };

    return (
      <>
        {items.map(({ portal, role }) => {
          const isSelected = selectedPortalId === portal.id;
          const wPx = portal.width * zoom;
          const lPx = portal.length * zoom;
          const hwPx = wPx / 2;
          const hlPx = lPx / 2;
          const isProjected = role === 'intermediate' || role === 'top';
          const levelBadge = getPortalLevelsBadge(portal, levels);
          const showLevelBadge = portal.baseLevelId !== portal.targetLevelId || (portal.servedLevelIds && portal.servedLevelIds.length > 1);

          return (
            <g
              key={portal.id}
              transform={`translate(${portal.x * zoom}, ${portal.y * zoom}) rotate(${portal.rotationDeg || 0})`}
              opacity={isProjected && !isSelected ? S.projectedOpacity : 1}
              className={isArchitectureLocked ? 'cursor-pointer' : 'cursor-move'}
              onPointerDown={(e) => handlePointerDown(e, portal)}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => handlePointerUp(e, portal)}
              onPointerCancel={(e) => handlePointerUp(e, portal)}
              onClick={(e) => {
                if (wasDraggingRecentlyRef.current()) return;
                if (isInteractionInterceptedRef.current) {
                  e.stopPropagation();
                  triggerPlacementRef.current(e.clientX, e.clientY);
                  return;
                }
                e.stopPropagation();
                onSelectPortal(portal.id);
              }}
            >
              {/* ── 1. ESCALERA ── */}
              {portal.type === 'stairs' && (() => {
                const geom = computeStairsRenderGeometry(portal);
                const walkPts = geom.walkPath.map((p) => `${p.x * zoom},${p.y * zoom}`).join(' ');
                const arrowPts = geom.arrowHead.map((p) => `${p.x * zoom},${p.y * zoom}`).join(' ');

                return (
                  <>
                    <rect
                      x={-hwPx}
                      y={-hlPx}
                      width={wPx}
                      height={lPx}
                      fill={isSelected ? S.stairs.fillSelected : S.stairs.fill}
                      stroke={isSelected ? S.stairs.strokeSelected : S.stairs.stroke}
                      strokeWidth={isSelected ? 2.2 : 1.5}
                    />
                    {geom.treads.map((ln, idx) => (
                      <line
                        key={`tread-${idx}`}
                        x1={ln.x1 * zoom}
                        y1={ln.y1 * zoom}
                        x2={ln.x2 * zoom}
                        y2={ln.y2 * zoom}
                        stroke={S.stairs.treadStroke}
                        strokeWidth={0.9}
                        className="pointer-events-none"
                      />
                    ))}
                    {geom.dividerLine && (
                      <line
                        x1={geom.dividerLine.x1 * zoom}
                        y1={geom.dividerLine.y1 * zoom}
                        x2={geom.dividerLine.x2 * zoom}
                        y2={geom.dividerLine.y2 * zoom}
                        stroke={S.stairs.stroke}
                        strokeWidth={2}
                        className="pointer-events-none"
                      />
                    )}
                    {geom.cutLine && (
                      <line
                        x1={geom.cutLine.x1 * zoom}
                        y1={geom.cutLine.y1 * zoom}
                        x2={geom.cutLine.x2 * zoom}
                        y2={geom.cutLine.y2 * zoom}
                        stroke={S.stairs.cutStroke}
                        strokeWidth={1.6}
                        strokeDasharray="6 3"
                        className="pointer-events-none"
                      />
                    )}
                    <polyline
                      points={walkPts}
                      fill="none"
                      stroke={S.stairs.walkStroke}
                      strokeWidth={1.6}
                      className="pointer-events-none"
                    />
                    <polyline
                      points={arrowPts}
                      fill="none"
                      stroke={S.stairs.walkStroke}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    />
                    <text
                      x={0}
                      y={hlPx - 7}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontWeight="bold"
                      fill={S.stairs.labelFill}
                      className="font-mono pointer-events-none select-none"
                    >
                      {geom.directionLabel}
                    </text>
                  </>
                );
              })()}

              {/* ── 2. ASCENSOR / MONTACARGAS ── */}
              {portal.type === 'elevator' && (() => {
                const geom = computeElevatorRenderGeometry(portal);
                const powerText = portal.elevatorConfig?.motorPowerKW
                  ? `${portal.elevatorConfig.motorPowerKW} kW`
                  : null;

                return (
                  <>
                    <rect
                      x={-hwPx}
                      y={-hlPx}
                      width={wPx}
                      height={lPx}
                      fill={isSelected ? S.elevator.fillSelected : S.elevator.fill}
                      stroke={isSelected ? S.elevator.strokeSelected : S.elevator.stroke}
                      strokeWidth={isSelected ? 2.6 : 2}
                    />
                    {geom.crossDiagonals.map((ln, idx) => (
                      <line
                        key={`diag-${idx}`}
                        x1={ln.x1 * zoom}
                        y1={ln.y1 * zoom}
                        x2={ln.x2 * zoom}
                        y2={ln.y2 * zoom}
                        stroke={S.elevator.crossStroke}
                        strokeWidth={1}
                        strokeDasharray="5 3"
                        className="pointer-events-none"
                      />
                    ))}
                    {/* Calado del vano de puerta sobre el borde del pasadizo */}
                    <line
                      x1={geom.doorCutLine.x1 * zoom}
                      y1={geom.doorCutLine.y1 * zoom}
                      x2={geom.doorCutLine.x2 * zoom}
                      y2={geom.doorCutLine.y2 * zoom}
                      stroke={S.elevator.doorCutFill}
                      strokeWidth={isSelected ? 4.2 : 3.6}
                      className="pointer-events-none"
                    />
                    {/* Jambas de la puerta de palier */}
                    {geom.doorJambs.map((jamb, idx) => (
                      <line
                        key={`jamb-${idx}`}
                        x1={jamb.x1 * zoom}
                        y1={jamb.y1 * zoom}
                        x2={jamb.x2 * zoom}
                        y2={jamb.y2 * zoom}
                        stroke={isSelected ? S.elevator.strokeSelected : S.elevator.stroke}
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        className="pointer-events-none"
                      />
                    ))}
                    {/* Hojas de puerta (telescópica, apertura central o batiente manual) */}
                    {geom.doorLeaves.map((leaf, idx) => (
                      <line
                        key={`leaf-${idx}`}
                        x1={leaf.x1 * zoom}
                        y1={leaf.y1 * zoom}
                        x2={leaf.x2 * zoom}
                        y2={leaf.y2 * zoom}
                        stroke={S.elevator.doorStroke}
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        className="pointer-events-none"
                      />
                    ))}
                    {/* Flechas de apertura corrediza (telescópica / central) */}
                    {geom.doorArrows.map((seg, idx) => (
                      <line
                        key={`arrow-${idx}`}
                        x1={seg.x1 * zoom}
                        y1={seg.y1 * zoom}
                        x2={seg.x2 * zoom}
                        y2={seg.y2 * zoom}
                        stroke={S.elevator.doorStroke}
                        strokeWidth={1.3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="pointer-events-none"
                      />
                    ))}
                    {/* Arco de barrido 90° hacia palier para puerta manual batiente */}
                    {geom.doorSwingArc && (
                      <path
                        d={`M ${geom.doorSwingArc.start.x * zoom} ${geom.doorSwingArc.start.y * zoom} A ${geom.doorSwingArc.radius * zoom} ${geom.doorSwingArc.radius * zoom} 0 0 ${geom.doorSwingArc.sweepFlag} ${geom.doorSwingArc.end.x * zoom} ${geom.doorSwingArc.end.y * zoom}`}
                        fill="none"
                        stroke={S.elevator.doorArcStroke}
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                        className="pointer-events-none"
                      />
                    )}
                    <rect
                      x={-Math.min(hwPx - 3, 38)}
                      y={-11}
                      width={Math.min(wPx - 6, 76)}
                      height={powerText ? 22 : 14}
                      rx={3}
                      fill={S.elevator.labelBadgeFill}
                      fillOpacity={0.88}
                      className="pointer-events-none"
                    />
                    <text
                      x={0}
                      y={powerText ? -2 : 0}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={8.5}
                      fontWeight="bold"
                      fill={S.elevator.labelFill}
                      className="font-mono pointer-events-none select-none"
                    >
                      ASCENSOR
                    </text>
                    {powerText && (
                      <text
                        x={0}
                        y={7}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={7.5}
                        fontWeight="bold"
                        fill={S.elevator.doorStroke}
                        className="font-mono pointer-events-none select-none"
                      >
                        {powerText}
                      </text>
                    )}
                  </>
                );
              })()}

              {/* ── 3. PLENO / MONTANTE ELÉCTRICA ── */}
              {portal.type === 'shaft' && (
                <>
                  <rect
                    x={-hwPx}
                    y={-hlPx}
                    width={wPx}
                    height={lPx}
                    fill={isSelected ? S.shaft.fillSelected : S.shaft.fill}
                    stroke={isSelected ? S.shaft.strokeSelected : S.shaft.stroke}
                    strokeWidth={isSelected ? 2.2 : 1.6}
                  />
                  <line
                    x1={-hwPx}
                    y1={-hlPx}
                    x2={hwPx}
                    y2={hlPx}
                    stroke={S.shaft.hatchStroke}
                    strokeWidth={1.1}
                    className="pointer-events-none"
                  />
                  <line
                    x1={hwPx}
                    y1={-hlPx}
                    x2={-hwPx}
                    y2={hlPx}
                    stroke={S.shaft.hatchStroke}
                    strokeWidth={1.1}
                    className="pointer-events-none"
                  />
                  <text
                    x={0}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={8}
                    fontWeight="bold"
                    fill={S.shaft.labelFill}
                    className="font-mono pointer-events-none select-none"
                  >
                    PLENO
                  </text>
                </>
              )}

              {/* ── Rótulo superior de nombre y rango multinivel ── */}
              <g transform={`translate(0, ${-hlPx - 10})`} className="pointer-events-none select-none">
                <text
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight="bold"
                  fill={isSelected ? S.stairs.strokeSelected : S.stairs.labelFill}
                  className="font-sans"
                >
                  {portal.name}
                </text>
                {showLevelBadge && (
                  <g transform="translate(0, -14)">
                    <rect
                      x={-26}
                      y={-6}
                      width={52}
                      height={12}
                      rx={3}
                      fill={S.levelBadgeFill}
                      fillOpacity={0.86}
                    />
                    <text
                      x={0}
                      y={0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={7.5}
                      fontWeight="bold"
                      fill={S.levelBadgeText}
                      className="font-mono"
                    >
                      {levelBadge}
                    </text>
                  </g>
                )}
              </g>
            </g>
          );
        })}
      </>
    );
  }
);

VerticalPortalsLayer.displayName = 'VerticalPortalsLayer';
