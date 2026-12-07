import Link from 'next/link';
import { requireStaff } from '@/lib/supabase/staff';
import { Alert, Badge, Card, Empty, PageHeader, Progress, Td } from '@/components/portal/ui';
import { PortalForm } from '@/components/portal/forms';
import { Check, Hidden, Input, Select, Textarea } from '@/components/admin/fields';
import KeepForm from '@/components/admin/keep-form';
import DatasheetEditor from '@/components/admin/datasheet-editor';
import ScrollCurrent from '@/components/admin/scroll-current';
import { PRODUCT_KINDS } from '@/lib/portal/labels';
import { datoTid, nok } from '@/lib/format';
import { datasheetFrom, datasheetSlug, fmtDimensions, ladderSlug } from '@/lib/datasheet';
import { fitsRange, fmt, fmtLength } from '@/lib/pricing';
import { getDict } from '@/lib/i18n';
import { siteHref } from '@/lib/site';
import type { Tables } from '@/lib/supabase/database.types';
import { createProduct, saveDatasheet, saveLadderWeights, saveProduct, updatePrices } from './actions';

type Product = Pick<
  Tables<'products'>,
  | 'id' | 'product_number' | 'name' | 'kind' | 'length_m' | 'steps' | 'price_nok' | 'price_on_request'
  | 'active' | 'description' | 'sort_order' | 'cabinet_product_id'
  | 'weight_kg' | 'height_mm' | 'width_mm' | 'depth_mm' | 'specs'
>;

const COLUMNS =
  'id, product_number, name, kind, length_m, steps, price_nok, price_on_request, active, description, sort_order, cabinet_product_id, weight_kg, height_mm, width_mm, depth_mm, specs';

/** Visningene som ikke er ett bestemt produkt. Prislista er standard. */
const PRICES = 'prisliste';
const WEIGHTS = 'vekttabell';
const NEW = 'ny';

const kr = (value: number | null) => (value === null ? '–' : nok(value));
/** «18,5» i feltet, tomt når vekten ikke er lagt inn. */
const weightValue = (kg: number | null) => (kg === null ? '' : kg.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));
const slugOf = (p: Pick<Product, 'product_number'>) => datasheetSlug(p.product_number);
const viewHref = (view: string) => `?produkt=${view}`;

/* ── Prislista: ett skjema for alle priser (årlig justering) ── */

function NumberCell({ product }: { product: Product }) {
  return (
    <Td label="Produktnr.">
      <div style={{ minWidth: 0, flex: 1 }}>
        <input
          className="pt-input"
          style={{ minWidth: '5.5rem' }}
          name={`p:${product.id}:number`}
          defaultValue={product.product_number}
          aria-label={`Produktnummer ${product.name}`}
          maxLength={40}
          size={10}
          required
        />
        {product.kind === 'ladder' && /^ARG-/i.test(product.product_number) && (
          <Badge tone="warn">Midlertidig nummer</Badge>
        )}
      </div>
    </Td>
  );
}

function PriceCell({ product }: { product: Product }) {
  return (
    <Td label="Pris eks. mva">
      <input
        className="pt-input"
        style={{ minWidth: '4.75rem' }}
        name={`p:${product.id}:price`}
        inputMode="numeric"
        maxLength={9}
        defaultValue={product.price_nok}
        aria-label={`Pris ${product.name}`}
      />
    </Td>
  );
}

function CheckCell({ product, field, label, checked }: { product: Product; field: 'request' | 'active'; label: string; checked: boolean }) {
  return (
    <Td label={label}>
      <span className="pt-check">
        <input name={`p:${product.id}:${field}`} type="checkbox" defaultChecked={checked} aria-label={`${label} ${product.name}`} />
      </span>
    </Td>
  );
}

/** Produktet i prislista lenker til produktet. Leidere vises med lengden. */
function NameCell({ product, label = product.name }: { product: Product; label?: string }) {
  return (
    <Td label="Produkt" className="pt-table-strong">
      <Link href={viewHref(slugOf(product))} style={{ overflowWrap: 'normal', whiteSpace: 'nowrap' }}>{label}</Link>
    </Td>
  );
}

export default async function ProdukterPage({
  searchParams,
}: {
  searchParams: Promise<{ produkt?: string }>;
}) {
  const { supabase } = await requireStaff();
  const { produkt } = await searchParams;

  const [{ data, error }, { data: history }] = await Promise.all([
    supabase.from('products').select(COLUMNS).order('sort_order').order('product_number'),
    supabase
      .from('product_price_history')
      .select('id, product_id, changed_at, old_price_nok, new_price_nok, old_on_request, new_on_request, changed_by, products(name)')
      .order('changed_at', { ascending: false })
      .limit(60),
  ]);

  const products: Product[] = data ?? [];
  const ladders = products
    .filter((p) => p.kind === 'ladder')
    .sort((a, b) => (a.length_m === null ? Infinity : Number(a.length_m)) - (b.length_m === null ? Infinity : Number(b.length_m)));
  const measured = ladders.filter((l) => l.length_m !== null);
  /** Leiderlengdene som peker på skapet, som på nettsiden. */
  const fits = (cabinetId: string) =>
    measured.filter((l) => l.active && l.cabinet_product_id === cabinetId).map((l) => Number(l.length_m));
  const cabinets = products
    .filter((p) => p.kind === 'cabinet')
    .sort((a, b) => (fits(a.id)[0] ?? Infinity) - (fits(b.id)[0] ?? Infinity) || a.product_number.localeCompare(b.product_number, 'nb'));
  const spareParts = products.filter((p) => p.kind === 'spare_part');

  const weighed = measured.filter((l) => datasheetFrom(l).weightKg !== null).length;
  const selected = products.find((p) => slugOf(p) === produkt) ?? null;
  const view = selected ? 'product' : produkt === WEIGHTS || produkt === NEW ? produkt : PRICES;
  const current = selected ? slugOf(selected) : view;

  // Hvem gjorde endringen: navn fra profilene (ansatte kan lese alle).
  const changerIds = [...new Set((history ?? []).map((h) => h.changed_by).filter((id): id is string => Boolean(id)))];
  const { data: changers } = changerIds.length
    ? await supabase.from('profiles').select('user_id, full_name, email').in('user_id', changerIds)
    : { data: [] };
  const changerById = new Map((changers ?? []).map((p) => [p.user_id, p.full_name ?? p.email]));
  const describe = (h: NonNullable<typeof history>[number]) => {
    if (h.old_on_request !== h.new_on_request) {
      return h.new_on_request
        ? `${kr(h.old_price_nok)} → pris på forespørsel`
        : `pris på forespørsel → ${kr(h.new_price_nok)}`;
    }
    return `${kr(h.old_price_nok)} → ${kr(h.new_price_nok)}`;
  };

  /** Status i lista: grønn når databladet er fylt ut, grå når produktet ikke vises. */
  const cabinetStatus = (c: Product) => {
    const sheet = datasheetFrom(c);
    const missing = [fmtDimensions(sheet) ? null : 'mål', sheet.weightKg !== null ? null : 'vekt'].filter(
      (m): m is string => m !== null,
    );
    const listed = c.active && fits(c.id).length > 0;
    return { missing, listed };
  };

  const historyTable = (rows: NonNullable<typeof history>, withProduct: boolean) =>
    rows.length ? (
      <table className="pt-table">
        <thead>
          <tr><th>Tidspunkt</th>{withProduct && <th>Produkt</th>}<th>Endring</th><th>Av</th></tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <tr key={h.id}>
              <Td label="Tidspunkt">{datoTid(h.changed_at)}</Td>
              {withProduct && <Td label="Produkt" className="pt-table-strong">{h.products?.name ?? '–'}</Td>}
              <Td label="Endring">{describe(h)}</Td>
              <Td label="Av">{h.changed_by ? (changerById.get(h.changed_by) ?? 'Ansatt') : 'System'}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <Empty title="Ingen prisendringer er registrert ennå" />
    );

  return (
    <>
      <PageHeader
        title="Produkter"
        description="Priser, produktdata og datablad. Det som lagres her, er det nettsiden, bestillingsskjemaet og kalkulatoren viser, og det databasen regner med når en bestilling kommer inn."
        actions={
          <a className="pt-btn pt-btn-ghost pt-btn-sm" href={siteHref('/produkter')} target="_blank" rel="noreferrer">
            Se produktsiden ↗
          </a>
        }
      />

      {error && (
        <Alert tone="danger" title="Kunne ikke lese produktene">Last siden på nytt. Ingenting er endret.</Alert>
      )}

      <div className="ds-layout">
        <nav className="ds-picker" aria-label="Velg produkt eller visning">
          <p className="ds-picker-group">Samlet</p>
          <a href={viewHref(PRICES)} aria-current={current === PRICES ? 'page' : undefined} data-kind="view">
            <span className="ds-dot" aria-hidden="true" />
            <span className="ds-picker-text">
              <strong>Prisliste</strong>
              <small>Alle priser i ett skjema</small>
            </span>
          </a>
          <a
            href={viewHref(WEIGHTS)}
            aria-current={current === WEIGHTS ? 'page' : undefined}
            data-done={measured.length > 0 && weighed === measured.length}
          >
            <span className="ds-dot" aria-hidden="true" />
            <span className="ds-picker-text">
              <strong>Vekttabell</strong>
              <small>{weighed} av {measured.length} lengder veid</small>
            </span>
          </a>
          <a href={viewHref(NEW)} aria-current={current === NEW ? 'page' : undefined} data-kind="view">
            <span className="ds-dot" aria-hidden="true" />
            <span className="ds-picker-text">
              <strong>Nytt produkt</strong>
              <small>Leider, skap eller reservedel</small>
            </span>
          </a>

          <p className="ds-picker-group">Leidere</p>
          {ladders.map((l) => {
            const kg = datasheetFrom(l).weightKg;
            return (
              <a
                key={l.id}
                href={viewHref(slugOf(l))}
                aria-current={current === slugOf(l) ? 'page' : undefined}
                data-done={kg !== null}
                data-hidden={!l.active || l.length_m === null}
                className="ds-picker-compact"
              >
                <span className="ds-dot" aria-hidden="true" />
                <span className="ds-picker-text">
                  <strong>{l.length_m === null ? 'Spesiallengde' : `${fmtLength(Number(l.length_m))} m`}</strong>
                  <small>
                    {l.price_on_request ? 'på forespørsel' : `${fmt(l.price_nok)} kr`}
                    {l.length_m !== null && ` · ${kg === null ? 'ikke veid' : `${weightValue(kg)} kg`}`}
                    {!l.active && ' · ikke aktiv'}
                  </small>
                </span>
              </a>
            );
          })}

          <p className="ds-picker-group">Oppbevaringsskap</p>
          {cabinets.length === 0 && <p className="pt-hint">Ingen skap i katalogen.</p>}
          {cabinets.map((c) => {
            const { missing, listed } = cabinetStatus(c);
            const lengths = fits(c.id);
            return (
              <a
                key={c.id}
                href={viewHref(slugOf(c))}
                aria-current={current === slugOf(c) ? 'page' : undefined}
                data-done={missing.length === 0}
                data-hidden={!listed}
              >
                <span className="ds-dot" aria-hidden="true" />
                <span className="ds-picker-text">
                  <strong className="ds-mono-strong">{c.product_number}</strong>
                  <small>
                    {lengths.length ? `${fitsRange(lengths)} m` : 'Ingen leider'}
                    {' · '}
                    {!listed ? 'ikke på nettsiden' : missing.length ? `mangler ${missing.join(' og ')}` : 'komplett'}
                  </small>
                </span>
              </a>
            );
          })}

          {spareParts.length > 0 && <p className="ds-picker-group">Reservedeler</p>}
          {spareParts.map((p) => (
            <a
              key={p.id}
              href={viewHref(slugOf(p))}
              aria-current={current === slugOf(p) ? 'page' : undefined}
              data-kind="view"
              data-hidden={!p.active}
            >
              <span className="ds-dot" aria-hidden="true" />
              <span className="ds-picker-text">
                <strong>{p.name}</strong>
                <small>{p.product_number} · {fmt(p.price_nok)} kr</small>
              </span>
            </a>
          ))}
        </nav>
        <ScrollCurrent selector=".ds-picker" />

        <div className="ds-main">
          {view === PRICES && (
            <>
              <KeepForm action={updatePrices} submitLabel="Lagre priser" uncheckOnSuccess="confirm_large">
                <Card
                  title="Leidere"
                  description="Endringer gjelder med en gang. Bestillinger som allerede er lagt inn beholder prisen de ble lagt inn med."
                  footer="Pris på forespørsel: leideren vises uten pris og teller ikke i summen. Før fast pris settes må raden ha offisielt produktnummer og antall trinn. Aktiv: bare aktive produkter vises for kundene."
                  flush
                >
                  {ladders.length ? (
                    <table className="pt-table">
                      <thead>
                        <tr><th>Leider</th><th>Produktnr.</th><th>Trinn</th><th>Pris</th><th>På forespørsel</th><th>Aktiv</th></tr>
                      </thead>
                      <tbody>
                        {ladders.map((p) => (
                          <tr key={p.id}>
                            <NameCell product={p} label={p.length_m === null ? 'Spesiallengde' : `${fmtLength(Number(p.length_m))} m`} />
                            <NumberCell product={p} />
                            <Td label="Trinn">
                              <input
                                className="pt-input"
                                style={{ minWidth: '3.25rem' }}
                                name={`p:${p.id}:steps`}
                                inputMode="numeric"
                                maxLength={3}
                                defaultValue={p.steps ?? ''}
                                aria-label={`Antall trinn ${p.name}`}
                              />
                            </Td>
                            <PriceCell product={p} />
                            <CheckCell product={p} field="request" label="Pris på forespørsel" checked={p.price_on_request} />
                            <CheckCell product={p} field="active" label="Aktiv" checked={p.active} />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <Empty title="Ingen leidere i katalogen" />
                  )}
                </Card>

                {[
                  { title: 'Oppbevaringsskap', rows: cabinets, footer: 'Hvert skap må ha et unikt produktnummer.' },
                  { title: 'Reservedeler', rows: spareParts, footer: 'Aktive reservedeler kan bestilles på Min side.' },
                ].map((group) => group.rows.length > 0 && (
                  <Card key={group.title} title={group.title} footer={group.footer} flush>
                    <table className="pt-table">
                      <thead>
                        <tr><th>Produkt</th><th>Produktnr.</th><th>Pris</th><th>Aktiv</th></tr>
                      </thead>
                      <tbody>
                        {group.rows.map((p) => (
                          <tr key={p.id}>
                            <NameCell product={p} />
                            <NumberCell product={p} />
                            <PriceCell product={p} />
                            <CheckCell product={p} field="active" label="Aktiv" checked={p.active} />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                ))}

                <Check name="confirm_large" label="Jeg har kontrollert store endringer (over 50 %)" />
              </KeepForm>

              <Card title="Siste prisendringer" flush>
                {historyTable((history ?? []).slice(0, 20), true)}
              </Card>
            </>
          )}

          {view === WEIGHTS && (
            <Card
              title="Vekttabell for leiderne"
              actions={
                <div className="ds-progress">
                  <span className="pt-muted">{weighed} av {measured.length}</span>
                  <Progress done={weighed} total={measured.length} />
                </div>
              }
              description={
                <>
                  Vekten for hele leideren i hver lengde. Vises i{' '}
                  <a href={siteHref('/produkter#vekt')} target="_blank" rel="noreferrer">tabellen på nettsiden</a> og i
                  databladet for hver lengde. Bruk komma for desimaler, for eksempel 18,5. La feltet stå tomt til
                  lengden er veid.
                </>
              }
            >
              {measured.length ? (
                <KeepForm action={saveLadderWeights} submitLabel="Lagre vekttabellen">
                  <div className="ds-weights">
                    {measured.map((l) => {
                      const kg = datasheetFrom(l).weightKg;
                      return (
                        <label key={l.id} className="ds-weight" data-filled={kg !== null}>
                          <span className="ds-weight-head">
                            <strong>{fmtLength(Number(l.length_m))} m</strong>
                            <span className="ds-mono">{l.product_number}</span>
                          </span>
                          <span className="ds-unit-input">
                            <input
                              className="pt-input"
                              name={`w:${l.id}`}
                              inputMode="decimal"
                              maxLength={8}
                              defaultValue={weightValue(kg)}
                              placeholder="–"
                              autoComplete="off"
                              aria-label={`Vekt i kg, ${l.name}`}
                            />
                            <span aria-hidden="true">kg</span>
                          </span>
                          {!l.active && <span className="pt-muted ds-weight-note">Ikke aktiv</span>}
                        </label>
                      );
                    })}
                  </div>
                </KeepForm>
              ) : (
                <Empty title="Ingen leidere i katalogen" />
              )}
            </Card>
          )}

          {view === NEW && (
            <Card title="Nytt produkt" description="Pris og produktnummer kan endres senere. Vekt, mål og datablad fyller du inn når produktet er opprettet.">
              <PortalForm action={createProduct} submitLabel="Opprett produkt">
                <div className="pt-form-row pt-form-row-3">
                  <Select scope="new" name="kind" label="Type" required defaultValue="spare_part">
                    {Object.entries(PRODUCT_KINDS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </Select>
                  <Input scope="new" name="product_number" label="Produktnummer" required maxLength={40} />
                  <Input scope="new" name="name" label="Navn" required minLength={2} maxLength={160} />
                </div>
                <div className="pt-form-row pt-form-row-3">
                  <Input scope="new" name="price_nok" label="Pris, kr eks. mva" type="number" min={0} step={1} required inputMode="numeric" defaultValue={0} />
                  <Input scope="new" name="sort_order" label="Sortering" type="number" min={0} max={9999} inputMode="numeric" defaultValue={0} hint="Lavest tall vises først." />
                </div>
                <Textarea scope="new" name="description" label="Beskrivelse" rows={3} maxLength={2000} />

                <p className="pt-label">Bare for leidere</p>
                <div className="pt-form-row pt-form-row-3">
                  <Input scope="new" name="length_m" label="Lengde (m)" inputMode="decimal" maxLength={5} placeholder="6" />
                  <Input scope="new" name="steps" label="Antall trinn" type="number" min={1} max={200} inputMode="numeric" />
                  <Select scope="new" name="cabinet_product_id" label="Tilhørende skap" defaultValue="">
                    <option value="">Ingen</option>
                    {cabinets.map((cabinet) => (
                      <option key={cabinet.id} value={cabinet.id}>{cabinet.name}</option>
                    ))}
                  </Select>
                </div>
                <Check name="price_on_request" label="Pris på forespørsel (leideren vises uten pris)" />
                <p className="pt-hint">Reservedeler som opprettes her kan bestilles på Min side så lenge de er aktive.</p>
              </PortalForm>
            </Card>
          )}

          {selected && productView(selected)}
        </div>
      </div>
    </>
  );

  /** Ett produkt: produktdata og pris, databladet, og prishistorikken. */
  function productView(p: Product) {
    const isLadder = p.kind === 'ladder';
    const length = p.length_m === null ? null : Number(p.length_m);
    const lengths = p.kind === 'cabinet' ? fits(p.id) : [];
    const cabinet = isLadder ? cabinets.find((c) => c.id === p.cabinet_product_id) : undefined;
    const d = getDict('no').datasheet;

    // Databladet på nettsiden: leidere med lengde og skap som passer en leider.
    const publicPath =
      isLadder && length !== null ? `/produkter/${ladderSlug(length)}`
        : p.kind === 'cabinet' && p.active && lengths.length > 0 ? `/produkter/${slugOf(p)}`
          : null;
    const hasDatasheet = (isLadder && length !== null) || p.kind === 'cabinet';
    const price = p.price_on_request ? 'På forespørsel' : `${fmt(p.price_nok)} kr`;
    const own = (history ?? []).filter((h) => h.product_id === p.id).slice(0, 10);

    return (
      <div className="pt-stack">
        <Card
          title={
            <span className="ds-card-title">
              {p.name}
              <Badge>{PRODUCT_KINDS[p.kind]}</Badge>
              {!p.active && <Badge tone="warn">Ikke aktiv</Badge>}
              {isLadder && /^ARG-/i.test(p.product_number) && <Badge tone="warn">Midlertidig nummer</Badge>}
            </span>
          }
          actions={
            publicPath && (
              <a className="pt-btn pt-btn-ghost pt-btn-sm" href={siteHref(publicPath)} target="_blank" rel="noreferrer">
                Se databladet ↗
              </a>
            )
          }
          description={
            isLadder
              ? length !== null
                ? `Leider på ${fmtLength(length)} m${cabinet ? `, med skapet ${cabinet.product_number}` : ''}.`
                : 'Halvmetere og andre lengder utenom standard. Lengden står på hver ordrelinje.'
              : p.kind === 'cabinet'
                ? lengths.length ? `Passer leider ${fitsRange(lengths)} m.` : 'Ingen aktiv leider hører til skapet, så det vises ikke på nettsiden.'
                : 'Reservedel. Aktive reservedeler kan bestilles på Min side.'
          }
        >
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
                      { label: d.price, value: price },
                    ]
                  : [{ label: d.price, value: price }]
              }
              dimensionsLabel={isLadder ? d.ladder.dimensions : d.dimensions}
              dimensionsHint={isLadder ? 'Mål når leideren er foldet sammen.' : 'Ytre mål.'}
              initial={datasheetFrom(p)}
              action={saveDatasheet}
            />
          </Card>
        )}

        <Card title="Prishistorikk" flush>
          {historyTable(own, false)}
        </Card>
      </div>
    );
  }
}
