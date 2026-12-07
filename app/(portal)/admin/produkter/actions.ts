'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { requireStaff } from '@/lib/supabase/staff';
import { CATALOG_TAG } from '@/lib/catalog';
import { MAX_LABEL, MAX_SPECS, MAX_VALUE, specsToJson, type SpecRow } from '@/lib/datasheet';
import { MAX_PRICE, planPriceUpdate, type CurrentProduct } from '@/lib/price-plan';
import { type ActionResult, checked, err, fail, int, ok, optional, text, uuid } from '@/lib/portal/forms';
import { PRODUCT_KINDS } from '@/lib/portal/labels';
import type { Enums } from '@/lib/supabase/database.types';

/** Nettsiden, bestillingsskjemaet og Min side leser katalogen; alle bygges på nytt. */
function refreshCatalog() {
  revalidateTag(CATALOG_TAG);
  revalidatePath('/', 'layout');
}

/**
 * Lagrer prislista. Alle felt kommer fra ett skjema (én «Lagre»-knapp), så en
 * årlig prisjustering kan gjøres i én operasjon. Reglene ligger i
 * lib/price-plan.ts; her skjer bare lesing, skriving og cache-oppdatering.
 *
 * Skriver gjennom administratorens EGEN sesjon: RLS (products_manage) er
 * autorisasjonslaget, ikke denne koden. Prisendringer havner i
 * product_price_history via en trigger.
 */
export async function updatePrices(formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireStaff();

  const { data, error: readError } = await supabase
    .from('products')
    .select('id, product_number, name, kind, steps, price_nok, price_on_request, active');

  if (readError || !data) return fail(readError, 'Kunne ikke lese produktene. Prøv igjen.');

  const current: CurrentProduct[] = data;
  const plan = planPriceUpdate(current, formData);
  if (!plan.ok) return plan;
  if (plan.patches.size === 0) return ok('Ingen endringer å lagre.');

  const names = new Map(current.map((p) => [p.id, p.name]));
  const failures: string[] = [];
  let saved = 0;

  for (const [id, patch] of plan.patches) {
    const { error } = await supabase.from('products').update(patch).eq('id', id);
    if (error) {
      failures.push(
        error.code === '23505'
          ? `${names.get(id)}: produktnummeret er allerede i bruk.`
          : `${names.get(id)}: ble ikke lagret.`,
      );
      if (error.code !== '23505') console.error('[priser] Lagring feilet:', error.code, error.message);
    } else {
      saved += 1;
    }
  }

  // Selv ved delvis feil: det som ble lagret skal vises på nettsiden.
  if (saved > 0) refreshCatalog();

  if (failures.length > 0) {
    return err(`${saved} lagret, men ${failures.length} feilet: ${failures.join(' ')}`);
  }

  return ok(
    `${saved} ${saved === 1 ? 'endring' : 'endringer'} lagret. Nettsiden og bestillingsskjemaet bruker de nye prisene med en gang.`,
  );
}

const NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/ ]{0,39}$/;

/**
 * Oppretter et produkt. Reglene er de samme som prislista bruker
 * (lib/price-plan.ts), så et nytt produkt aldri hindrer neste prislagring:
 * fast pris krever pris over 0, og for leidere også antall trinn og et
 * offisielt produktnummer. «Pris på forespørsel» finnes bare for leidere.
 */
export async function createProduct(formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireStaff();

  const kind = text(formData.get('kind'), 20) as Enums<'product_kind'>;
  const number = text(formData.get('product_number'), 40);
  const name = text(formData.get('name'), 160);
  const price = int(formData.get('price_nok'), 0, MAX_PRICE);
  const sortOrder = int(formData.get('sort_order') || '0', 0, 9999);
  const stepsRaw = text(formData.get('steps'), 4);
  const lengthRaw = text(formData.get('length_m'), 6).replace(',', '.');

  if (!(kind in PRODUCT_KINDS)) return err('Velg en type.');
  if (!NUMBER_RE.test(number)) return err('Produktnummeret er ikke gyldig (bokstaver, tall, punktum, bindestrek, inntil 40 tegn).');
  if (name.length < 2) return err('Navn er påkrevd.');
  if (price === null) return err(`Prisen må være hele kroner mellom 0 og ${MAX_PRICE.toLocaleString('nb-NO')}.`);
  if (sortOrder === null) return err('Sorteringen må være et tall fra 0 til 9999.');

  const isLadder = kind === 'ladder';
  const onRequest = isLadder && checked(formData.get('price_on_request'));
  if (!isLadder && checked(formData.get('price_on_request'))) {
    return err('Pris på forespørsel kan bare brukes på leidere. Sett en pris.');
  }
  if (!onRequest && price <= 0) {
    return err(isLadder ? 'Sett en pris, eller huk av for «pris på forespørsel».' : 'Sett en pris.');
  }

  let lengthM: number | null = null;
  let steps: number | null = null;
  let cabinetId: string | null = null;
  if (isLadder) {
    lengthM = /^\d{1,2}(\.\d)?$/.test(lengthRaw) ? Number(lengthRaw) : null;
    if (lengthM === null || lengthM <= 0) return err('Lengden må være et tall i meter, for eksempel 6 eller 6,5.');
    if (stepsRaw) {
      steps = int(stepsRaw, 1, 200);
      if (steps === null) return err('Antall trinn må være et helt tall.');
    }
    if (!onRequest && steps === null) return err('Legg inn antall trinn før du setter fast pris.');
    if (!onRequest && /^ARG-/i.test(number)) {
      return err('Bruk det offisielle produktnummeret når leideren har fast pris. Nummeret vises til kundene.');
    }
    cabinetId = uuid(formData.get('cabinet_product_id'));
  }

  const { error } = await supabase.from('products').insert({
    kind,
    product_number: number,
    name,
    length_m: lengthM,
    steps,
    price_nok: price,
    price_on_request: onRequest,
    cabinet_product_id: cabinetId,
    description: optional(formData.get('description'), 2000),
    sort_order: sortOrder,
  });
  if (error) return error.code === '23505' ? err(`Produktnummeret «${number}» er allerede i bruk.`) : fail(error);

  refreshCatalog();
  return ok(
    kind === 'spare_part'
      ? `${name} er opprettet og kan bestilles på Min side.`
      : `${name} er opprettet.`,
  );
}

/**
 * Ett produkt i /admin/produkter: nummer, pris, trinn, «på forespørsel» og
 * «aktiv» (samme regler som prislista, via planPriceUpdate) sammen med navn,
 * beskrivelse og sortering, lagret i én oppdatering.
 */
export async function saveProduct(formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireStaff();

  const id = uuid(formData.get('product_id'));
  const name = text(formData.get('name'), 160);
  const sortOrder = int(formData.get('sort_order') || '0', 0, 9999);
  if (!id) return err('Fant ikke produktet.');
  if (name.length < 2) return err('Navn er påkrevd.');
  if (sortOrder === null) return err('Sorteringen må være et tall fra 0 til 9999.');

  const { data, error: readError } = await supabase
    .from('products')
    .select('id, product_number, name, kind, steps, price_nok, price_on_request, active');
  if (readError || !data) return fail(readError, 'Kunne ikke lese produktene. Prøv igjen.');
  if (!data.some((p) => p.id === id)) return err('Fant ikke produktet.');

  // Bare dette produktets felt er med i skjemaet; de andre blir urørt.
  const plan = planPriceUpdate(data as CurrentProduct[], formData);
  if (!plan.ok) return plan;

  const { error } = await supabase
    .from('products')
    .update({
      ...(plan.patches.get(id) ?? {}),
      name,
      description: optional(formData.get('description'), 2000),
      sort_order: sortOrder,
    })
    .eq('id', id);
  if (error) return error.code === '23505' ? err('Produktnummeret er allerede i bruk.') : fail(error);

  refreshCatalog();
  return ok('Produktet er lagret. Nettsiden og bestillingsskjemaet bruker endringene med en gang.');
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
