import { requireStaff } from '@/lib/supabase/staff';
import { Alert, Badge, Card, Empty, PageHeader, Progress } from '@/components/portal/ui';
import KeepForm from '@/components/admin/keep-form';
import DatasheetEditor from '@/components/admin/datasheet-editor';
import ScrollCurrent from '@/components/admin/scroll-current';
import { datasheetFrom, datasheetSlug, fmtDimensions } from '@/lib/datasheet';
import { fitsRange, fmt } from '@/lib/pricing';
import { siteHref } from '@/lib/site';
import { saveDatasheet, saveLadderWeights } from './actions';

/** «18,5» i feltet, tomt når vekten ikke er lagt inn. */
const weightValue = (kg: number | null) => (kg === null ? '' : kg.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));

/** Det som vises når ingen produkt er valgt i adressen. */
const WEIGHTS = 'vekttabell';

/**
 * Ett produkt om gangen: lista til venstre viser alle med status, og det
 * valgte (?produkt=…) redigeres til høyre. Lenkene i lista er vanlige
 * sidelastinger, så nettleseren advarer om ulagrede endringer i et skap.
 */
export default async function DatabladPage({
  searchParams,
}: {
  searchParams: Promise<{ produkt?: string }>;
}) {
  const { supabase } = await requireStaff();
  const { produkt } = await searchParams;

  const { data, error } = await supabase
    .from('products')
    .select('id, product_number, name, kind, length_m, active, price_nok, price_on_request, cabinet_product_id, weight_kg, height_mm, width_mm, depth_mm, specs')
    .in('kind', ['ladder', 'cabinet'])
    .order('sort_order')
    .order('product_number');

  const products = data ?? [];
  const ladders = products
    .filter((p) => p.kind === 'ladder' && p.length_m !== null)
    .sort((a, b) => Number(a.length_m) - Number(b.length_m));
  /** Leiderlengdene som peker på skapet, som på nettsiden. */
  const fits = (cabinetId: string) =>
    ladders.filter((l) => l.active && l.cabinet_product_id === cabinetId).map((l) => Number(l.length_m));

  // Minste leider først, som på nettsiden; skap uten leider kommer sist.
  const cabinets = products
    .filter((p) => p.kind === 'cabinet')
    .sort((a, b) => (fits(a.id)[0] ?? Infinity) - (fits(b.id)[0] ?? Infinity) || a.product_number.localeCompare(b.product_number, 'nb'))
    .map((cabinet) => {
      const sheet = datasheetFrom(cabinet);
      const lengths = fits(cabinet.id);
      const missing = [fmtDimensions(sheet) ? null : 'mål', sheet.weightKg !== null ? null : 'vekt'].filter(
        (m): m is string => m !== null,
      );
      return {
        ...cabinet,
        sheet,
        lengths,
        slug: datasheetSlug(cabinet.product_number),
        listed: lengths.length > 0 && cabinet.active,
        missing,
      };
    });

  const weighed = ladders.filter((l) => datasheetFrom(l).weightKg !== null).length;
  const selected = cabinets.find((c) => c.slug === produkt) ?? null;
  const current = selected ? selected.slug : WEIGHTS;

  return (
    <>
      <PageHeader
        title="Datablad"
        description="Vekt, mål og øvrige data som vises på nettsiden. Det som ikke er fylt ut, vises som «Kommer snart». Endringer vises på nettsiden med en gang."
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
        <nav className="ds-picker" aria-label="Velg produkt">
          <p className="ds-picker-group">Leidere</p>
          <a
            href={`?produkt=${WEIGHTS}`}
            aria-current={current === WEIGHTS ? 'page' : undefined}
            data-done={ladders.length > 0 && weighed === ladders.length}
          >
            <span className="ds-dot" aria-hidden="true" />
            <span className="ds-picker-text">
              <strong>Vekttabell</strong>
              <small>{weighed} av {ladders.length} lengder veid</small>
            </span>
          </a>

          <p className="ds-picker-group">Oppbevaringsskap</p>
          {cabinets.length === 0 && <p className="pt-hint">Ingen skap i katalogen.</p>}
          {cabinets.map((c) => (
            <a
              key={c.id}
              href={`?produkt=${c.slug}`}
              aria-current={current === c.slug ? 'page' : undefined}
              data-done={c.missing.length === 0}
              data-hidden={!c.listed}
            >
              <span className="ds-dot" aria-hidden="true" />
              <span className="ds-picker-text">
                <strong className="ds-mono-strong">{c.product_number}</strong>
                <small>
                  {c.lengths.length ? `${fitsRange(c.lengths)} m` : 'Ingen leider'}
                  {' · '}
                  {!c.listed ? 'ikke på nettsiden' : c.missing.length ? `mangler ${c.missing.join(' og ')}` : 'komplett'}
                </small>
              </span>
            </a>
          ))}
        </nav>
        <ScrollCurrent selector=".ds-picker" />

        <div className="ds-main">
          {!selected ? (
            <Card
              title="Vekttabell for leiderne"
              actions={
                <div className="ds-progress">
                  <span className="pt-muted">{weighed} av {ladders.length}</span>
                  <Progress done={weighed} total={ladders.length} />
                </div>
              }
              description={
                <>
                  Vekten for hele leideren i hver lengde. Vises i{' '}
                  <a href={siteHref('/produkter#vekt')} target="_blank" rel="noreferrer">tabellen på nettsiden</a>.
                  Bruk komma for desimaler, for eksempel 18,5. La feltet stå tomt til lengden er veid.
                </>
              }
            >
              {ladders.length ? (
                <KeepForm action={saveLadderWeights} submitLabel="Lagre vekttabellen">
                  <div className="ds-weights">
                    {ladders.map((l) => {
                      const kg = datasheetFrom(l).weightKg;
                      return (
                        <label key={l.id} className="ds-weight" data-filled={kg !== null}>
                          <span className="ds-weight-head">
                            <strong>{Number(l.length_m).toLocaleString('nb-NO')} m</strong>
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
          ) : (
            <Card
              title={
                <span className="ds-card-title">
                  {selected.product_number}
                  {!selected.listed ? (
                    <Badge>Ikke på nettsiden</Badge>
                  ) : selected.missing.length ? (
                    <Badge tone="warn">Mangler {selected.missing.join(' og ')}</Badge>
                  ) : (
                    <Badge tone="ok">Komplett</Badge>
                  )}
                </span>
              }
              actions={
                selected.listed && (
                  <a
                    className="pt-btn pt-btn-ghost pt-btn-sm"
                    href={siteHref(`/produkter/${selected.slug}`)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Se databladet ↗
                  </a>
                )
              }
              description={
                selected.listed
                  ? `${selected.name}. Passer leider ${fitsRange(selected.lengths)} m.`
                  : `${selected.name}. Vises ikke på nettsiden: skapet er ikke aktivt, eller ingen aktiv leider hører til det.`
              }
            >
              <DatasheetEditor
                key={selected.id}
                productId={selected.id}
                productNumber={selected.product_number}
                fits={selected.lengths.length ? `${fitsRange(selected.lengths)} m` : null}
                price={selected.price_on_request ? 'På forespørsel' : `${fmt(selected.price_nok)} kr`}
                initial={selected.sheet}
                action={saveDatasheet}
              />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
