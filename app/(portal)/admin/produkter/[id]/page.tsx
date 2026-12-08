import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/supabase/staff';
import { uuid } from '@/lib/portal/forms';
import { Alert, Badge, Card, Empty, PageHeader, Td } from '@/components/portal/ui';
import { Check, Hidden, Input, Textarea } from '@/components/admin/fields';
import KeepForm from '@/components/admin/keep-form';
import DatasheetEditor from '@/components/admin/datasheet-editor';
import { PRODUCT_KINDS } from '@/lib/portal/labels';
import { datoTid, nok } from '@/lib/format';
import { datasheetFrom, datasheetSlug, ladderSlug } from '@/lib/datasheet';
import { fitsRange, fmtLength } from '@/lib/pricing';
import { getDict } from '@/lib/i18n';
import { siteHref } from '@/lib/site';
import { groupProducts, priceLabel, readProducts } from '../products';
import { saveDatasheet, saveProduct } from '../actions';

const kr = (value: number | null) => (value === null ? '–' : nok(value));

/** Ett produkt: produktdata og pris, databladet og prishistorikken. */
export default async function ProduktPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ opprettet?: string }>;
}) {
  const { id: rawId } = await params;
  const { opprettet } = await searchParams;
  const id = uuid(rawId);
  if (!id) notFound();

  const { supabase } = await requireStaff();
  const [{ products, error }, { data: history }] = await Promise.all([
    readProducts(supabase),
    supabase
      .from('product_price_history')
      .select('id, changed_at, old_price_nok, new_price_nok, old_on_request, new_on_request, changed_by')
      .eq('product_id', id)
      .order('changed_at', { ascending: false })
      .limit(10),
  ]);
  if (error) throw error;

  const p = products.find((product) => product.id === id);
  if (!p) notFound();

  const { ladders, cabinets, spareParts, fits, lengthOf } = groupProducts(products);
  const isLadder = p.kind === 'ladder';
  const length = lengthOf(p);
  const lengths = p.kind === 'cabinet' ? fits(p.id) : [];
  const cabinet = isLadder ? cabinets.find((c) => c.id === p.cabinet_product_id) : undefined;
  const d = getDict('no').datasheet;

  // Forrige og neste av samme type, så man kan gå gjennom alle lengdene uten å gå tilbake til lista.
  const siblings = isLadder ? ladders : p.kind === 'cabinet' ? cabinets : spareParts;
  const index = siblings.findIndex((s) => s.id === p.id);
  const prev = index > 0 ? siblings[index - 1] : null;
  const next = index < siblings.length - 1 ? siblings[index + 1] : null;

  // Databladet på nettsiden: leidere med lengde og skap som passer en aktiv leider.
  const publicPath =
    isLadder && length !== null ? `/produkter/${ladderSlug(length)}`
      : p.kind === 'cabinet' && p.active && lengths.length > 0 ? `/produkter/${datasheetSlug(p.product_number)}`
        : null;
  const hasDatasheet = (isLadder && length !== null) || p.kind === 'cabinet';

  // Hvem gjorde prisendringen: navn fra profilene (ansatte kan lese alle).
  const rows = history ?? [];
  const changerIds = [...new Set(rows.map((h) => h.changed_by).filter((cid): cid is string => Boolean(cid)))];
  const { data: changers } = changerIds.length
    ? await supabase.from('profiles').select('user_id, full_name, email').in('user_id', changerIds)
    : { data: [] };
  const changerById = new Map((changers ?? []).map((c) => [c.user_id, c.full_name ?? c.email]));
  const describe = (h: (typeof rows)[number]) => {
    if (h.old_on_request !== h.new_on_request) {
      return h.new_on_request ? `${kr(h.old_price_nok)} → pris på forespørsel` : `pris på forespørsel → ${kr(h.new_price_nok)}`;
    }
    return `${kr(h.old_price_nok)} → ${kr(h.new_price_nok)}`;
  };

  return (
    <>
      <PageHeader
        title={p.name}
        crumbs={[{ href: '/admin/produkter', label: 'Produkter' }, { label: p.name }]}
        badge={
          <span className="ds-card-title">
            <Badge>{PRODUCT_KINDS[p.kind]}</Badge>
            {p.active ? <Badge tone="ok">Aktiv</Badge> : <Badge>Inaktiv</Badge>}
            {isLadder && /^ARG-/i.test(p.product_number) && <Badge tone="warn">Midlertidig nummer</Badge>}
          </span>
        }
        description={
          isLadder
            ? length !== null
              ? `Leider på ${fmtLength(length)} m${cabinet ? `, med skapet ${cabinet.product_number}` : ''}.`
              : 'Halvmetere og andre lengder utenom standard. Lengden står på hver ordrelinje.'
            : p.kind === 'cabinet'
              ? lengths.length
                ? `Passer leider ${fitsRange(lengths)} m.`
                : 'Ingen aktiv leider hører til skapet, så det vises ikke på nettsiden.'
              : 'Reservedel. Aktive reservedeler kan bestilles på Min side.'
        }
        actions={
          <>
            {prev && (
              <Link className="pt-btn pt-btn-ghost pt-btn-sm" href={`/admin/produkter/${prev.id}`} title={prev.name}>
                ← {shortName(prev)}
              </Link>
            )}
            {next && (
              <Link className="pt-btn pt-btn-ghost pt-btn-sm" href={`/admin/produkter/${next.id}`} title={next.name}>
                {shortName(next)} →
              </Link>
            )}
            {publicPath && (
              <a className="pt-btn pt-btn-ghost pt-btn-sm" href={siteHref(publicPath)} target="_blank" rel="noreferrer">
                Se databladet ↗
              </a>
            )}
          </>
        }
      />

      {opprettet && (
        <Alert tone="ok" title="Produktet er opprettet">
          {p.kind === 'spare_part'
            ? 'Reservedelen kan bestilles på Min side så lenge den er aktiv.'
            : hasDatasheet && 'Fyll inn mål og vekt i databladet under når du har dem.'}
        </Alert>
      )}

      <div className="ds-main pt-stack">
        <Card title="Produkt" description="Pris, produktnummer og om produktet vises for kundene.">
          <KeepForm key={p.id} action={saveProduct} submitLabel="Lagre produktet" uncheckOnSuccess="confirm_large">
            <Hidden fields={{ product_id: p.id }} />
            <div className="pt-form-row">
              <Input scope={p.id} name="name" label="Navn" required minLength={2} maxLength={160} defaultValue={p.name} />
              <Input scope={p.id} name={`p:${p.id}:number`} label="Produktnummer" required maxLength={40} defaultValue={p.product_number} />
            </div>
            <div className="pt-form-row pt-form-row-3">
              <Input
                scope={p.id}
                name={`p:${p.id}:price`}
                label="Pris, kr eks. mva"
                inputMode="numeric"
                maxLength={9}
                defaultValue={p.price_nok}
              />
              {isLadder && (
                <Input
                  scope={p.id}
                  name={`p:${p.id}:steps`}
                  label="Antall trinn"
                  inputMode="numeric"
                  maxLength={3}
                  defaultValue={p.steps ?? ''}
                />
              )}
              <Input
                scope={p.id}
                name="sort_order"
                label="Sortering"
                type="number"
                min={0}
                max={9999}
                inputMode="numeric"
                defaultValue={p.sort_order}
                hint="Lavest tall vises først."
              />
            </div>
            <Textarea
              scope={p.id}
              name="description"
              label="Beskrivelse"
              rows={3}
              maxLength={2000}
              defaultValue={p.description ?? ''}
              hint={hasDatasheet ? 'Vises øverst i databladet på nettsiden. Står den tom, brukes standardteksten.' : undefined}
            />
            <div className="ds-checks">
              {isLadder && (
                <Check name={`p:${p.id}:request`} label="Pris på forespørsel (vises uten pris)" defaultChecked={p.price_on_request} />
              )}
              <Check name={`p:${p.id}:active`} label="Aktiv (vises for kundene)" defaultChecked={p.active} />
              <Check name="confirm_large" label="Jeg har kontrollert store prisendringer (over 50 %)" />
            </div>
          </KeepForm>
        </Card>

        {hasDatasheet && (
          <Card
            title="Datablad"
            description={
              isLadder
                ? 'Materiale og godkjenning står likt på alle leiderne og fylles inn automatisk. Her legger du inn det som gjelder denne lengden.'
                : 'Mål, vekt og øvrige data for skapet.'
            }
          >
            <DatasheetEditor
              key={p.id}
              productId={p.id}
              before={
                isLadder
                  ? [
                      { label: d.productNo, value: p.product_number, mono: true },
                      { label: d.ladder.length, value: length === null ? '–' : `${fmtLength(length)} m` },
                      { label: d.ladder.steps, value: p.steps ? String(p.steps) : 'Kommer snart' },
                    ]
                  : [
                      { label: d.productNo, value: p.product_number, mono: true },
                      { label: d.fits, value: lengths.length ? `${fitsRange(lengths)} m` : '–' },
                    ]
              }
              common={isLadder ? d.ladder.common : []}
              after={
                isLadder
                  ? [
                      { label: d.ladder.cabinet, value: cabinet?.product_number ?? d.ladder.noCabinet },
                      { label: d.price, value: priceLabel(p) },
                    ]
                  : [{ label: d.price, value: priceLabel(p) }]
              }
              dimensionsLabel={isLadder ? d.ladder.dimensions : d.dimensions}
              dimensionsHint={isLadder ? 'Mål når leideren er foldet sammen.' : 'Ytre mål.'}
              initial={datasheetFrom(p)}
              action={saveDatasheet}
            />
          </Card>
        )}

        <Card title="Prishistorikk" flush>
          {rows.length ? (
            <table className="pt-table">
              <thead>
                <tr><th>Tidspunkt</th><th>Endring</th><th>Av</th></tr>
              </thead>
              <tbody>
                {rows.map((h) => (
                  <tr key={h.id}>
                    <Td label="Tidspunkt">{datoTid(h.changed_at)}</Td>
                    <Td label="Endring">{describe(h)}</Td>
                    <Td label="Av">{h.changed_by ? (changerById.get(h.changed_by) ?? 'Ansatt') : 'System'}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title="Ingen prisendringer er registrert ennå" />
          )}
        </Card>
      </div>
    </>
  );
}

/** Kort navn på knappene for forrige og neste: «6 m» for leidere, ellers produktnummeret. */
function shortName(p: { kind: string; length_m: number | string | null; product_number: string }) {
  if (p.kind === 'ladder') return p.length_m === null ? 'Spesiallengde' : `${fmtLength(Number(p.length_m))} m`;
  return p.product_number;
}
