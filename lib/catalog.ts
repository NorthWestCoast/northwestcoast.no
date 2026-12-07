import { unstable_cache } from 'next/cache';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CUSTOM_PRODUCT_NUMBER, PRICE_TABLE, type CabinetRow, type PriceRow, type PriceTable } from './pricing';
import { datasheetFrom } from './datasheet';
import { SUPABASE_ANON_KEY, SUPABASE_URL, noteSupabaseMissing, supabaseConfigured } from './supabase/config';

/**
 * Leser prislista fra products-tabellen.
 *
 * Sidene som viser priser er statiske. Tabellen hentes derfor uten cookies
 * (ellers ville sidene blitt dynamiske) og mellomlagres med tag «catalog».
 * Når admin lagrer nye priser kalles revalidateTag(CATALOG_TAG), og sidene
 * bygges på nytt ved neste besøk – ingen deploy nødvendig.
 */
export const CATALOG_TAG = 'catalog';

type ProductRow = {
  id: string;
  product_number: string;
  name: string;
  kind: 'ladder' | 'cabinet' | 'spare_part';
  length_m: number | null;
  steps: number | null;
  price_nok: number;
  price_on_request: boolean;
  cabinet_product_id: string | null;
  active: boolean;
  description?: string | null;
  // Databladet (lib/datasheet.ts).
  weight_kg?: number | null;
  height_mm?: number | null;
  width_mm?: number | null;
  depth_mm?: number | null;
  specs?: unknown;
};

const COLUMNS =
  'id, product_number, name, kind, length_m, steps, price_nok, price_on_request, cabinet_product_id, active, description, weight_kg, height_mm, width_mm, depth_mm, specs';

/** Skapmodellen uten «Oppbevaringsskap »-prefikset, f.eks. «ASC-LC3-5». */
const cabinetModel = (name: string) => name.replace(/^Oppbevaringsskap\s+/i, '').trim();

/** Setter sammen leider + tilhørende skap til én rad i prislista. */
export function buildPriceTable(products: ProductRow[]): PriceTable {
  const byId = new Map(products.map((p) => [p.id, p]));

  return products
    .filter((p) => p.kind === 'ladder' && p.active && p.length_m !== null)
    .map((ladder): PriceRow => {
      const cabinet = ladder.cabinet_product_id ? byId.get(ladder.cabinet_product_id) : undefined;
      const usable = cabinet && cabinet.active && !ladder.price_on_request ? cabinet : undefined;

      return {
        productId: ladder.id,
        length: Number(ladder.length_m),
        steps: ladder.steps ?? 0,
        productNumber: ladder.product_number,
        productName: ladder.name,
        price: ladder.price_nok,
        onRequest: ladder.price_on_request || undefined,
        cabinetNumber: usable?.product_number ?? '',
        cabinetName: usable ? cabinetModel(usable.name) : '',
        cabinetPrice: usable?.price_nok ?? 0,
        weightKg: datasheetFrom(ladder).weightKg,
        datasheet: datasheetFrom(ladder),
        description: ladder.description?.trim() || null,
      };
    })
    .sort((a, b) => a.length - b.length);
}

/**
 * Skapene som kan bestilles alene, med lengdene de hører til. Lengdene
 * utledes av hvilke leidere som peker på skapet.
 */
export function buildCabinets(products: ProductRow[]): CabinetRow[] {
  const ladders = products.filter((p) => p.kind === 'ladder' && p.active && p.length_m !== null);

  return products
    .filter((p) => p.kind === 'cabinet' && p.active)
    .map((cabinet): CabinetRow => ({
      productId: cabinet.id,
      productNumber: cabinet.product_number,
      name: cabinet.name,
      model: cabinetModel(cabinet.name),
      price: cabinet.price_nok,
      onRequest: cabinet.price_on_request || undefined,
      description: cabinet.description?.trim() || null,
      datasheet: datasheetFrom(cabinet),
      fitsLengths: ladders
        .filter((ladder) => ladder.cabinet_product_id === cabinet.id)
        .map((ladder) => Number(ladder.length_m))
        .sort((a, b) => a - b),
    }))
    // Minste leider først; skap ingen leider peker på kommer sist.
    .sort((a, b) =>
      (a.fitsLengths[0] ?? Infinity) - (b.fitsLengths[0] ?? Infinity) || a.name.localeCompare(b.name, 'nb'));
}

/** Prislista, skapene som kan bestilles alene, og om halvmetere tilbys. */
export type Catalog = {
  table: PriceTable;
  cabinets: CabinetRow[];
  /** Produktet for spesiallengder er aktivt, så halvmetere kan bestilles. */
  customLengths: boolean;
};

/** Reserven når databasen ikke svarer: bare leiderne, ingen skap alene. */
const FALLBACK_CATALOG: Catalog = { table: PRICE_TABLE, cabinets: [], customLengths: true };

/**
 * Henter hele katalogen med en gitt klient. Kaster ved feil, som
 * fetchPriceTable().
 */
export async function fetchCatalog(client: SupabaseClient): Promise<Catalog> {
  const { data, error } = await client.from('products').select(COLUMNS).eq('active', true);
  if (error) throw new Error(`Kunne ikke lese prislista: ${error.message}`);

  const products = (data ?? []) as ProductRow[];
  const table = buildPriceTable(products);
  if (table.length === 0) throw new Error('Prislista i databasen er tom.');
  return {
    table,
    cabinets: buildCabinets(products),
    customLengths: products.some((p) => p.active && p.product_number === CUSTOM_PRODUCT_NUMBER),
  };
}

/**
 * Henter prislista med en gitt klient. Kaster ved feil – kallere som kan leve
 * med reserven bruker getPriceTable(); /api/order vil heller feile enn å
 * regne med en annen pris enn den kunden så.
 */
export async function fetchPriceTable(client: SupabaseClient): Promise<PriceTable> {
  const { data, error } = await client.from('products').select(COLUMNS).eq('active', true);
  if (error) throw new Error(`Kunne ikke lese prislista: ${error.message}`);

  const table = buildPriceTable((data ?? []) as ProductRow[]);
  if (table.length === 0) throw new Error('Prislista i databasen er tom.');
  return table;
}

/** Anonym klient uten sesjon. products er åpent lesbart for anon via RLS. */
function anonClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      // Ikke la et pauset Supabase-prosjekt henge bygget eller sidevisningen.
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }),
    },
  });
}

const cached = unstable_cache(
  async () => {
    if (!supabaseConfigured) throw new Error('Supabase er ikke konfigurert.');
    return fetchPriceTable(anonClient());
  },
  // Nøkkelen byttes når formen på dataene endres, så et gammelt mellomlager
  // ikke blir brukt etter en utrulling.
  ['price-table-v2'],
  // Kaster vi, lagres ingenting – reserven blir altså aldri mellomlagret.
  { tags: [CATALOG_TAG], revalidate: 3600 },
);

const cachedCatalog = unstable_cache(
  async () => {
    if (!supabaseConfigured) throw new Error('Supabase er ikke konfigurert.');
    return fetchCatalog(anonClient());
  },
  ['catalog-v2'],
  { tags: [CATALOG_TAG], revalidate: 3600 },
);

/**
 * Prislista og skapene til bestillingssiden. Svarer ikke databasen, brukes
 * reservelista, og da er skaplista tom: skap alene kan ikke bestilles uten et
 * produkt i databasen å knytte linja til.
 */
export async function getCatalog(): Promise<Catalog> {
  if (!supabaseConfigured) {
    noteSupabaseMissing();
    return FALLBACK_CATALOG;
  }
  try {
    return await cachedCatalog();
  } catch (error) {
    console.error('[catalog] Bruker reserveprisliste:', error instanceof Error ? error.message : error);
    return FALLBACK_CATALOG;
  }
}

/** Prislista til sidene. Faller tilbake på den statiske lista ved feil. */
export async function getPriceTable(): Promise<PriceTable> {
  // Uten Supabase er den faste lista det forventede svaret, ikke en feil.
  if (!supabaseConfigured) {
    noteSupabaseMissing();
    return PRICE_TABLE;
  }
  try {
    return await cached();
  } catch (error) {
    console.error('[catalog] Bruker reserveprisliste:', error instanceof Error ? error.message : error);
    return PRICE_TABLE;
  }
}
