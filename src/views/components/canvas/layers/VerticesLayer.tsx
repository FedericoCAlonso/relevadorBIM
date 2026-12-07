/**
 * Capa SVG de vértices de muro, arrastre directo de nodos unidos, candado
 * opcional por nodo y acción contextual para despegar una pared seleccionada.
 */
import React from 'react';
import type { WallVertex } from '../../../../models/architecture/Wall';
import {
  CAD_STRUCTURE_COLORS as C,
  CAD_STRUCTURE_METRICS as M,
  CAD_WALL_STYLES as W
} from '../../../../config';

export interface VertexDragActions {
  onVertexDown: (e: React.PointerEvent, vertexId: string) => void;
  onVertexMove: (e: React.PointerEvent) => void;
  onVertexRelease: (e: React.PointerEvent) => void;
}

interface VerticesLayerProps {
  vertices: WallVertex[];
  zoom: number;
  activeAnchorVertexId: string | null;
  selectedWallId?: string | null;
  selectedWallVertexIds?: ReadonlySet<string>;
  sharedVertexIds?: ReadonlySet<string>;
  isArchitectureLocked?: boolean;
  isDraggingVertex?: boolean;
  vertexActions?: VertexDragActions;
  wasDraggingRecentlyRef: React.RefObject<() => boolean>;
  /** Referencia estable: verdadero cuando otra herramienta captura el clic y debe ubicarse un elemento. */
  isInteractionInterceptedRef: React.RefObject<boolean>;
  triggerPlacementRef: React.RefObject<(clientX: number, clientY: number) => void>;
  onSelectAnchor: (vertexId: string) => void;
  onToggleVertexPin?: (vertexId: string) => void;
  onDetachWallEndpoint?: (wallId: string, vertexId: string) => void;
}

export const VerticesLayer: React.FC<VerticesLayerProps> = React.memo(
  ({
    vertices,
    zoom,
    activeAnchorVertexId,
    selectedWallId = null,
    selectedWallVertexIds,
    sharedVertexIds,
    isArchitectureLocked = false,
    isDraggingVertex = false,
    vertexActions,
    wasDraggingRecentlyRef,
    isInteractionInterceptedRef,
    triggerPlacementRef,
    onSelectAnchor,
    onToggleVertexPin,
    onDetachWallEndpoint
  }) => {
    const isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    const hitRadius = isTouchDevice ? W.gripTouchHitRadiusPx * 0.7 : M.anchorHaloRadius + 4;

    return (
      <>
        {vertices.map((v) => {
          const isAnchor = activeAnchorVertexId === v.id;
          const isPinned = Boolean(v.isPinned);
          const canDetach = Boolean(
            selectedWallId &&
              selectedWallVertexIds?.has(v.id) &&
              sharedVertexIds?.has(v.id) &&
              onDetachWallEndpoint
          );
          const canDrag = !isArchitectureLocked && !isPinned && Boolean(vertexActions);

          return (
            <g
              key={v.id}
              transform={`translate(${v.x * zoom}, ${v.y * zoom})`}
              onPointerDown={(e) => {
                if (isInteractionInterceptedRef.current || isArchitectureLocked) return;
                if (vertexActions) {
                  vertexActions.onVertexDown(e, v.id);
                }
              }}
              onPointerMove={(e) => {
                if (isInteractionInterceptedRef.current || isArchitectureLocked) return;
                vertexActions?.onVertexMove(e);
              }}
              onPointerUp={(e) => {
                if (isInteractionInterceptedRef.current || isArchitectureLocked) return;
                vertexActions?.onVertexRelease(e);
              }}
              onPointerCancel={(e) => {
                if (isInteractionInterceptedRef.current || isArchitectureLocked) return;
                vertexActions?.onVertexRelease(e);
              }}
              onClick={(e) => {
                if (wasDraggingRecentlyRef.current()) return;
                if (isInteractionInterceptedRef.current) {
                  e.stopPropagation();
                  triggerPlacementRef.current(e.clientX, e.clientY);
                  return;
                }
                e.stopPropagation();
                onSelectAnchor(v.id);
              }}
              className={
                isArchitectureLocked
                  ? 'cursor-default'
                  : canDrag
                    ? 'cursor-move'
                    : 'cursor-pointer'
              }
            >
              <title>
                {isPinned
                  ? 'Nodo fijado · Tocá para destrabar'
                  : 'Arrastrá para mover el nodo con sus paredes conectadas · Tocá para opciones'}
              </title>

              {/* Zona táctil ergonómica */}
              <circle r={hitRadius} fill="transparent" pointerEvents="all" />

              {/* Aro ámbar cuando el usuario fijó el nodo manualmente */}
              {isPinned && (
                <circle
                  r={M.anchorHaloRadius}
                  fill="none"
                  stroke={C.pinnedHaloStroke}
                  strokeWidth={2}
                  strokeDasharray="3 2"
                  className="pointer-events-none"
                />
              )}

              {/* Halo de nodo activo */}
              {isAnchor && (
                <circle
                  r={M.anchorHaloRadius + (isPinned ? 3 : 0)}
                  fill={C.anchorHaloFill}
                  stroke={C.anchorHaloStroke}
                  strokeWidth={1.5}
                  strokeDasharray="2 2"
                  className="pointer-events-none"
                />
              )}

              {/* Punto de esquina */}
              <circle
                r={isAnchor || isPinned ? M.anchorRadius : M.vertexRadius}
                fill={isPinned ? C.pinnedFill : isAnchor ? C.anchorFill : C.vertexFill}
                stroke={C.vertexStroke}
                strokeWidth={1.5}
                className="hover:stroke-blue-400 hover:stroke-[2.5px] transition-colors pointer-events-none"
              />

              {/* Acciones contextuales mínimas solo en el nodo activo (Divulgación Progresiva) */}
              {isAnchor && !isArchitectureLocked && !isDraggingVertex && (onToggleVertexPin || canDetach) && (
                <g
                  transform={`translate(0, ${-M.anchorHaloRadius - 18})`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="select-none"
                >
                  {onToggleVertexPin && (
                    <g
                      transform={`translate(${canDetach ? -34 : 0}, 0)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleVertexPin(v.id);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={-30}
                        y={-10}
                        width={60}
                        height={20}
                        rx={6}
                        fill={isPinned ? C.pinnedBadgeFill : C.actionPillFill}
                        stroke={isPinned ? C.pinnedHaloStroke : C.actionPillStroke}
                        strokeWidth={1}
                        className="drop-shadow-xs"
                      />
                      <text
                        x={0}
                        y={0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={9}
                        fontWeight="bold"
                        fill={C.actionPillText}
                        className="pointer-events-none font-sans"
                      >
                        {isPinned ? '🔓 Destrabar' : '🔒 Fijar'}
                      </text>
                    </g>
                  )}

                  {canDetach && selectedWallId && onDetachWallEndpoint && (
                    <g
                      transform={`translate(${onToggleVertexPin ? 34 : 0}, 0)`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDetachWallEndpoint(selectedWallId, v.id);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={-30}
                        y={-10}
                        width={60}
                        height={20}
                        rx={6}
                        fill={C.actionPillDetachFill}
                        stroke={C.actionPillDetachStroke}
                        strokeWidth={1}
                        className="drop-shadow-xs"
                      />
                      <text
                        x={0}
                        y={0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={9}
                        fontWeight="bold"
                        fill={C.actionPillText}
                        className="pointer-events-none font-sans"
                      >
                        ✂ Despegar
                      </text>
                    </g>
                  )}
                </g>
              )}
            </g>
          );
        })}
      </>
    );
  }
);
VerticesLayer.displayName = 'VerticesLayer';
