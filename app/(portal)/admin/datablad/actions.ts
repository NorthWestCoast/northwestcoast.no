'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { requireStaff } from '@/lib/supabase/staff';
import { CATALOG_TAG } from '@/lib/catalog';
import { MAX_LABEL, MAX_SPECS, MAX_VALUE, specsToJson, type SpecRow } from '@/lib/datasheet';
import { type ActionResult, err, fail, ok, text, uuid } from '@/lib/portal/forms';

/** Nettsiden leser databladene fra katalogen; bygg den på nytt. */
function refreshCatalog() {
  revalidateTag(CATALOG_TAG);
  revalidatePath('/', 'layout');
}

/** «12,5» eller «12.5» kg med høyst én desimal. Tomt felt = null (ikke klar). */
function parseWeight(raw: FormDataEntryValue | null): number | null | 'invalid' {
  const value = text(raw, 12).replace(/\s/g, '').replace(',', '.');
  if (!value) return null;
  if (!/^\d{1,5}(\.\d)?$/.test(value)) return 'invalid';
  const n = Number(value);
  return n > 0 ? n : 'invalid';
}

/** Hele millimeter. Tomt felt = null. */
function parseMm(raw: FormDataEntryValue | null): number | null | 'invalid' {
  const value = text(raw, 12).replace(/\s/g, '');
  if (!value) return null;
  if (!/^\d{1,5}$/.test(value)) return 'invalid';
  const n = Number(value);
  return n >= 1 && n <= 50000 ? n : 'invalid';
}

/**
 * Vekttabellen: vekt per leiderlengde i ett skjema. Bare rader som er endret
 * skrives. Gjennom administratorens egen sesjon (RLS products_manage).
 */
export async function saveLadderWeights(formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireStaff();

  const { data, error } = await supabase
    .from('products')
    .select('id, name, weight_kg')
    .eq('kind', 'ladder');
  if (error || !data) return fail(error, 'Kunne ikke lese leiderne. Prøv igjen.');

  const changes: { id: string; weight: number | null }[] = [];
  for (const ladder of data) {
    if (!formData.has(`w:${ladder.id}`)) continue;
    const weight = parseWeight(formData.get(`w:${ladder.id}`));
    if (weight === 'invalid') {
      return err(`${ladder.name}: vekten må være et tall i kg, for eksempel 18 eller 18,5. Ingenting er lagret.`);
    }
    const current = ladder.weight_kg === null ? null : Number(ladder.weight_kg);
    if (current !== weight) changes.push({ id: ladder.id, weight });
  }
  if (changes.length === 0) return ok('Ingen endringer å lagre.');

  for (const change of changes) {
    const { error: updateError } = await supabase
      .from('products')
      .update({ weight_kg: change.weight })
      .eq('id', change.id);
    if (updateError) return fail(updateError, 'Noe ble ikke lagret. Last siden på nytt og prøv igjen.');
  }

  refreshCatalog();
  return ok(`${changes.length} ${changes.length === 1 ? 'vekt' : 'vekter'} lagret. Vekttabellen på nettsiden er oppdatert.`);
}

/** Linjene i databladet fra skjemaet (s:0:label, s:0:value …). Tomme linjer hoppes over. */
function readSpecs(formData: FormData): SpecRow[] | string {
  const rows: SpecRow[] = [];
  for (let i = 0; i < MAX_SPECS + 5; i += 1) {
    if (!formData.has(`s:${i}:label`)) continue;
    const label = text(formData.get(`s:${i}:label`), MAX_LABEL + 1);
    const value = text(formData.get(`s:${i}:value`), MAX_VALUE + 1);
    const labelEn = text(formData.get(`s:${i}:label_en`), MAX_LABEL + 1);
    const valueEn = text(formData.get(`s:${i}:value_en`), MAX_VALUE + 1);
    if (!label && !value && !labelEn && !valueEn) continue;
    if (!label || !value) return `Linje ${i + 1}: fyll inn både betegnelse og verdi, eller tøm linjen.`;
    if (label.length > MAX_LABEL || labelEn.length > MAX_LABEL) {
      return `Linje ${i + 1}: betegnelsen kan ha høyst ${MAX_LABEL} tegn.`;
    }
    if (value.length > MAX_VALUE || valueEn.length > MAX_VALUE) {
      return `Linje ${i + 1}: verdien kan ha høyst ${MAX_VALUE} tegn.`;
    }
    rows.push({ label, value, ...(labelEn ? { labelEn } : {}), ...(valueEn ? { valueEn } : {}) });
  }
  if (rows.length > MAX_SPECS) return `Et datablad kan ha høyst ${MAX_SPECS} linjer.`;
  return rows;
}

/** Mål, vekt og øvrige data for ett produkt (skapene). */
export async function saveDatasheet(formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireStaff();

  const id = uuid(formData.get('product_id'));
  if (!id) return err('Fant ikke produktet.');

  const weight = parseWeight(formData.get('weight_kg'));
  const height = parseMm(formData.get('height_mm'));
  const width = parseMm(formData.get('width_mm'));
  const depth = parseMm(formData.get('depth_mm'));
  if (weight === 'invalid') return err('Vekten må være et tall i kg, for eksempel 24 eller 24,5.');
  if (height === 'invalid' || width === 'invalid' || depth === 'invalid') {
    return err('Målene må være hele millimeter, for eksempel 1250.');
  }
  const filled = [height, width, depth].filter((v) => v !== null).length;
  if (filled > 0 && filled < 3) {
    return err('Fyll inn høyde, bredde og dybde, eller la alle tre stå tomme. Nettsiden viser bare hele mål.');
  }

  const specs = readSpecs(formData);
  if (typeof specs === 'string') return err(specs);

  const { data, error } = await supabase
    .from('products')
    .update({
      weight_kg: weight,
      height_mm: height,
      width_mm: width,
      depth_mm: depth,
      specs: specsToJson(specs),
    })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) return fail(error);
  if (!data) return err('Fant ikke produktet.');

  refreshCatalog();
  return ok('Databladet er lagret og vises på nettsiden med en gang.');
}
