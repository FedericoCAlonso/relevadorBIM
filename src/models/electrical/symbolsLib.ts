/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: symbolsLib.ts
 * Gestor y catálogo de símbolos electromecánicos según Norma AEA 90364.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import symbolsData from './symbols.json';

export interface SymbolCategory {
  id: string;
  name: string;
}

export interface SymbolPin {
  id: string;
  name?: string;
  role: 'phase' | 'neutral' | 'pe' | 'other';
  x: number;
  y: number;
  anchor?: 'top' | 'bottom' | 'left' | 'right';
}

export interface ElectricalSymbolDefinition {
  id: string;
  label: string;
  categoria: string;
  svgContent: string;
  escalaBase?: number;
  pines?: SymbolPin[];
  tipoElemento?: string;
  uso?: 'planta' | 'unifilar' | 'ambos';
}

interface SymbolsJsonSchema {
  categories?: SymbolCategory[];
  symbols?: ElectricalSymbolDefinition[];
}

const typedSymbolsData = symbolsData as unknown as SymbolsJsonSchema;

export const SYMBOL_CATEGORIES: SymbolCategory[] = typedSymbolsData.categories || [];
export const ALL_SYMBOLS: ElectricalSymbolDefinition[] = typedSymbolsData.symbols || [];

/**
 * Alias de retrocompatibilidad para IDs de símbolos heredados de versiones anteriores
 * que no existían literalmente en `symbols.json`.
 */
export const LEGACY_SYMBOL_ID_ALIASES: Record<string, string> = {
  'sym-planta-tablero-principal': 'sym-planta-tp',
  'sym-planta-tablero-seccional': 'sym-planta-ts',
  'sym-planta-aplique': 'sym-planta-boca-pared'
};

/**
 * Normaliza un ID de símbolo aplicando alias de retrocompatibilidad si corresponde.
 */
export function normalizeSymbolId(symbolId: string): string {
  return LEGACY_SYMBOL_ID_ALIASES[symbolId] ?? symbolId;
}

/**
 * Obtiene todos los símbolos aptos para dibujo en planta de arquitectura.
 */
export function getPlantaSymbols(): ElectricalSymbolDefinition[] {
  return ALL_SYMBOLS.filter(s => s.uso === 'planta' || s.uso === 'ambos' || !s.uso);
}

/**
 * Obtiene únicamente las categorías que poseen al menos un símbolo apto para planta,
 * preservando el orden oficial del catálogo (expone Iluminación, Tomacorrientes,
 * Tableros y Cajas de Pase/Derivación sin truncamientos hardcodeados).
 */
export function getPlantaSymbolCategories(): SymbolCategory[] {
  const plantaCategoryIds = new Set(getPlantaSymbols().map(s => s.categoria));
  return SYMBOL_CATEGORIES.filter(cat => plantaCategoryIds.has(cat.id));
}

/**
 * Obtiene símbolos por categoría específica.
 */
export function getSymbolsByCategory(categoryId: string): ElectricalSymbolDefinition[] {
  return ALL_SYMBOLS.filter(s => s.categoria === categoryId);
}

/**
 * Busca un símbolo por su ID único (resolviendo automáticamente alias heredados).
 */
export function getSymbolById(symbolId: string): ElectricalSymbolDefinition | undefined {
  const canonicalId = normalizeSymbolId(symbolId);
  return ALL_SYMBOLS.find(s => s.id === canonicalId);
}

/**
 * Determina si un símbolo corresponde a una etiqueta o remate de caño / referencia.
 */
export function isTerminalReferenceSymbol(symbolId?: string | null): boolean {
  if (!symbolId) return false;
  return symbolId === 'sym-terminal-referencia';
}

