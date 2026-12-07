/**
 * Produktdatablad: vekt, ytre mål og øvrige data per produkt.
 *
 * Tallene ligger i products-tabellen (weight_kg, height_mm, width_mm,
 * depth_mm og specs) og redigeres i /admin/produkter. Et tomt felt betyr at
 * tallet ikke er klart, og nettsiden viser da «kommer snart».
 *
 * Uten importer, så modulen kan brukes på serveren, i klientkomponenter og
 * testes med plain node.
 */

/** Én linje i databladet utover vekt og mål, f.eks. «Materiale: Aluminium». */
export type SpecRow = {
  label: string;
  value: string;
  /** Engelsk tekst. Mangler den, vises den norske. */
  labelEn?: string;
  valueEn?: string;
};

export type Datasheet = {
  weightKg: number | null;
  heightMm: number | null;
  widthMm: number | null;
  depthMm: number | null;
  specs: SpecRow[];
};

export const EMPTY_DATASHEET: Datasheet = {
  weightKg: null,
  heightMm: null,
  widthMm: null,
  depthMm: null,
  specs: [],
};

/** Så mange linjer kan et datablad ha (samme grense som i databasen). */
export const MAX_SPECS = 30;
export const MAX_LABEL = 60;
export const MAX_VALUE = 200;

const str = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const positive = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
};

/** specs-kolonnen slik den ligger i databasen, tolket forsiktig. */
export function parseSpecs(raw: unknown): SpecRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): SpecRow[] => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const label = str(row.label, MAX_LABEL);
    const value = str(row.value, MAX_VALUE);
    if (!label || !value) return [];
    const labelEn = str(row.label_en, MAX_LABEL);
    const valueEn = str(row.value_en, MAX_VALUE);
    return [{ label, value, ...(labelEn ? { labelEn } : {}), ...(valueEn ? { valueEn } : {}) }];
  }).slice(0, MAX_SPECS);
}

/** Linjene slik de lagres i databasen. */
export const specsToJson = (rows: SpecRow[]) =>
  rows.map((row) => ({
    label: row.label,
    value: row.value,
    ...(row.labelEn ? { label_en: row.labelEn } : {}),
    ...(row.valueEn ? { value_en: row.valueEn } : {}),
  }));

/** Datablad fra en rad i products. Tåler at kolonnene mangler (eldre mellomlager). */
export function datasheetFrom(row: {
  weight_kg?: unknown;
  height_mm?: unknown;
  width_mm?: unknown;
  depth_mm?: unknown;
  specs?: unknown;
}): Datasheet {
  return {
    weightKg: positive(row.weight_kg),
    heightMm: positive(row.height_mm),
    widthMm: positive(row.width_mm),
    depthMm: positive(row.depth_mm),
    specs: parseSpecs(row.specs),
  };
}

/** Linjene på riktig språk: engelsk der det finnes, ellers norsk. */
export const localSpecs = (specs: SpecRow[], lang: 'no' | 'en') =>
  specs.map((row) => ({
    label: lang === 'en' && row.labelEn ? row.labelEn : row.label,
    value: lang === 'en' && row.valueEn ? row.valueEn : row.value,
  }));

const locale = (lang: 'no' | 'en') => (lang === 'en' ? 'en-GB' : 'nb-NO');

/** «12,5 kg». Null når vekten ikke er klar. */
export const fmtWeight = (kg: number | null, lang: 'no' | 'en' = 'no') =>
  kg === null ? null : `${kg.toLocaleString(locale(lang), { maximumFractionDigits: 1 })} kg`;

/**
 * «1 200 × 450 × 300 mm» (høyde × bredde × dybde). Null til alle tre målene
 * er lagt inn: halve mål er verre enn ingen.
 */
export function fmtDimensions(sheet: Pick<Datasheet, 'heightMm' | 'widthMm' | 'depthMm'>, lang: 'no' | 'en' = 'no') {
  const { heightMm, widthMm, depthMm } = sheet;
  if (heightMm === null || widthMm === null || depthMm === null) return null;
  const n = (mm: number) => mm.toLocaleString(locale(lang));
  return `${n(heightMm)} × ${n(widthMm)} × ${n(depthMm)} mm`;
}

/** Adressedelen til databladet for en leider: «argostep-6m», «argostep-4-5m». */
export const ladderSlug = (length: number) => `argostep-${String(length).replace('.', '-')}m`;

/** Adressedelen til databladet for et skap: produktnummeret med små bokstaver. */
export const datasheetSlug = (productNumber: string) =>
  productNumber.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
