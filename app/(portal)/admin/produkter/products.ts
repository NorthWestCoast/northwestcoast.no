import type { SupabaseClient } from '@supabase/supabase-js';
import { fmt } from '@/lib/pricing';
import type { Database, Tables } from '@/lib/supabase/database.types';

/** Felles for sidene under /admin/produkter: lista, ett produkt, prislista og vekttabellen. */

export type AdminProduct = Pick<
  Tables<'products'>,
  | 'id' | 'product_number' | 'name' | 'kind' | 'length_m' | 'steps' | 'price_nok' | 'price_on_request'
  | 'active' | 'description' | 'sort_order' | 'cabinet_product_id'
  | 'weight_kg' | 'height_mm' | 'width_mm' | 'depth_mm' | 'specs'
>;

const COLUMNS =
  'id, product_number, name, kind, length_m, steps, price_nok, price_on_request, active, description, sort_order, cabinet_product_id, weight_kg, height_mm, width_mm, depth_mm, specs';

/** Hele katalogen, også inaktive produkter. Leses med den ansattes egen sesjon. */
export async function readProducts(supabase: SupabaseClient<Database>) {
  const { data, error } = await supabase.from('products').select(COLUMNS).order('sort_order').order('product_number');
  return { products: (data ?? []) as AdminProduct[], error };
}

const lengthOf = (p: AdminProduct) => (p.length_m === null ? null : Number(p.length_m));

/**
 * Produktene delt i leidere, skap og reservedeler, i samme rekkefølge som på
 * nettsiden: leiderne etter lengde (spesiallengden sist), skapene etter den
 * korteste leideren de passer.
 */
export function groupProducts(products: AdminProduct[]) {
  const ladders = products
    .filter((p) => p.kind === 'ladder')
    .sort((a, b) => (lengthOf(a) ?? Infinity) - (lengthOf(b) ?? Infinity));

  /** Lengdene til de aktive leiderne som peker på skapet, som på nettsiden. */
  const fits = (cabinetId: string) =>
    ladders
      .filter((l) => l.active && l.length_m !== null && l.cabinet_product_id === cabinetId)
      .map((l) => Number(l.length_m));

  const cabinets = products
    .filter((p) => p.kind === 'cabinet')
    .sort(
      (a, b) =>
        (fits(a.id)[0] ?? Infinity) - (fits(b.id)[0] ?? Infinity) ||
        a.product_number.localeCompare(b.product_number, 'nb'),
    );
  const spareParts = products.filter((p) => p.kind === 'spare_part');

  return { ladders, cabinets, spareParts, fits, lengthOf };
}

/** «13 999 kr» eller «På forespørsel». */
export const priceLabel = (p: Pick<AdminProduct, 'price_nok' | 'price_on_request'>) =>
  p.price_on_request ? 'På forespørsel' : `${fmt(p.price_nok)} kr`;

/** Dagens dato i norsk tid: «8. desember 2026». */
export const todayLong = () =>
  new Date().toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Oslo' });
