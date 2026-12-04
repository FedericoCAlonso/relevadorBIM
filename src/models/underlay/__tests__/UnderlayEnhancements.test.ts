import { describe, it, expect } from 'vitest';
import {
  calculateDeskewAngleDeg,
  UNDERLAY_INK_FILTER_OPTIONS
} from '../UnderlaySheet';
import {
  applyInkFilterToRgba,
  resolveUnderlayVisualFilterStyle
} from '../UnderlayInkFilter';

describe('UnderlayEnhancements — Enderezado fino y Filtro cromático de planos PDF', () => {
  it('calcula correctamente el ángulo de enderezado fino hacia horizontal o vertical más cercana', () => {
    // Línea casi horizontal inclinada +2.5° hacia abajo => corrección -2.5°
    const rad = (2.5 * Math.PI) / 180;
    const degH = calculateDeskewAngleDeg({ x: 0, y: 0 }, { x: Math.cos(rad) * 5, y: Math.sin(rad) * 5 });
    expect(degH).toBeCloseTo(-2.5, 1);

    // Línea casi vertical a 88° => corrección +2.0° para llegar a 90°
    const radV = (88 * Math.PI) / 180;
    const degV = calculateDeskewAngleDeg({ x: 0, y: 0 }, { x: Math.cos(radV) * 5, y: Math.sin(radV) * 5 });
    expect(degV).toBeCloseTo(2.0, 1);

    // Línea perfectamente horizontal => 0
    expect(calculateDeskewAngleDeg({ x: 0, y: 0 }, { x: 4, y: 0 })).toBe(0);

    // Diagonal a 45° no se endereza accidentalmente => 0
    expect(calculateDeskewAngleDeg({ x: 0, y: 0 }, { x: 4, y: 4 })).toBe(0);
  });

  it('atenúa tinta negra/gris de arquitectura y preserva trazos eléctricos de color en modo highlight_color', () => {
    // 2 píxeles: [0] muro negro (30,30,30,255), [1] trazo eléctrico rojo (220,25,25,255)
    const rgba = new Uint8ClampedArray([
      30, 30, 30, 255,
      220, 25, 25, 255
    ]);

    const original = applyInkFilterToRgba(rgba, 'original');
    expect(Array.from(original)).toEqual(Array.from(rgba));

    const highlighted = applyInkFilterToRgba(rgba, 'highlight_color');
    // El muro negro fue atenuado fuertemente hacia blanco (> 190)
    expect(highlighted[0]).toBeGreaterThan(190);
    expect(highlighted[1]).toBeGreaterThan(190);
    expect(highlighted[2]).toBeGreaterThan(190);

    // El trazo rojo conserva alta dominancia roja y baja componente verde/azul
    expect(highlighted[4]).toBeGreaterThan(220);
    expect(highlighted[5]).toBeLessThan(30);
    expect(highlighted[6]).toBeLessThan(30);

    const dimmed = applyInkFilterToRgba(rgba, 'dim_architecture');
    expect(dimmed[0]).toBeGreaterThan(130);
    expect(dimmed[5]).toBeGreaterThan(130);
  });

  it('expone opciones de filtro de tinta centralizadas y resuelve estilos CSS', () => {
    expect(UNDERLAY_INK_FILTER_OPTIONS.map((o) => o.id)).toEqual([
      'original',
      'highlight_color',
      'dim_architecture'
    ]);
    expect(resolveUnderlayVisualFilterStyle('original')).toBeUndefined();
    expect(resolveUnderlayVisualFilterStyle('highlight_color')).toBeTruthy();
    expect(resolveUnderlayVisualFilterStyle('dim_architecture')).toBeTruthy();
  });
});
