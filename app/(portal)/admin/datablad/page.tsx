import { requireStaff } from '@/lib/supabase/staff';
import { Alert, Badge, Card, Empty, PageHeader, Progress, Stat, Stats } from '@/components/portal/ui';
import KeepForm from '@/components/admin/keep-form';
import DatasheetEditor from '@/components/admin/datasheet-editor';
import { datasheetFrom, datasheetSlug, fmtDimensions } from '@/lib/datasheet';
import { fitsRange, fmt } from '@/lib/pricing';
import { siteHref } from '@/lib/site';
import { saveDatasheet, saveLadderWeights } from './actions';

/** «18,5» i feltet, tomt når vekten ikke er lagt inn. */
const weightValue = (kg: number | null) => (kg === null ? '' : kg.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));

export default async function DatabladPage() {
  const { supabase } = await requireStaff();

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
    .sort((a, b) => (fits(a.id)[0] ?? Infinity) - (fits(b.id)[0] ?? Infinity) || a.product_number.localeCompare(b.product_number, 'nb'));

  const weighed = ladders.filter((l) => datasheetFrom(l).weightKg !== null).length;
  const sheets = cabinets.map((c) => datasheetFrom(c));
  const withDims = sheets.filter((s) => fmtDimensions(s) !== null).length;
  const withWeight = sheets.filter((s) => s.weightKg !== null).length;
  const tone = (done: number, total: number) => (total > 0 && done === total ? 'ok' : 'warn');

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

      <Stats>
        <Stat value={`${weighed} av ${ladders.length}`} label="Leiderlengder med vekt" tone={tone(weighed, ladders.length)} />
        <Stat value={`${withDims} av ${cabinets.length}`} label="Skap med mål" tone={tone(withDims, cabinets.length)} />
        <Stat value={`${withWeight} av ${cabinets.length}`} label="Skap med vekt" tone={tone(withWeight, cabinets.length)} />
      </Stats>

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

      <div className="ds-heading-row">
        <h2 className="ds-heading">Oppbevaringsskap</h2>
        {cabinets.length > 0 && (
          <nav className="ds-jump" aria-label="Hopp til skap">
            {cabinets.map((cabinet, i) => {
              const done = fmtDimensions(sheets[i]) !== null && sheets[i].weightKg !== null;
              return (
                <a key={cabinet.id} href={`#skap-${datasheetSlug(cabinet.product_number)}`} data-done={done}>
                  {cabinet.product_number}
                </a>
              );
            })}
          </nav>
        )}
      </div>

      {cabinets.length === 0 && (
        <Card>
          <Empty title="Ingen skap i katalogen" />
        </Card>
      )}

      {cabinets.map((cabinet, i) => {
        const sheet = sheets[i];
        const lengths = fits(cabinet.id);
        const listed = lengths.length > 0 && cabinet.active;
        const missing = [fmtDimensions(sheet) ? null : 'mål', sheet.weightKg !== null ? null : 'vekt'].filter(Boolean);

        return (
          <Card
            key={cabinet.id}
            id={`skap-${datasheetSlug(cabinet.product_number)}`}
            title={
              <span className="ds-card-title">
                {cabinet.product_number}
                {!listed ? (
                  <Badge>Ikke på nettsiden</Badge>
                ) : missing.length ? (
                  <Badge tone="warn">Mangler {missing.join(' og ')}</Badge>
                ) : (
                  <Badge tone="ok">Komplett</Badge>
                )}
              </span>
            }
            actions={
              listed && (
                <a
                  className="pt-btn pt-btn-ghost pt-btn-sm"
                  href={siteHref(`/produkter/${datasheetSlug(cabinet.product_number)}`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Se databladet ↗
                </a>
              )
            }
            description={
              listed
                ? `${cabinet.name}. Passer leider ${fitsRange(lengths)} m.`
                : `${cabinet.name}. Vises ikke på nettsiden: skapet er ikke aktivt, eller ingen aktiv leider hører til det.`
            }
          >
            <DatasheetEditor
              productId={cabinet.id}
              productNumber={cabinet.product_number}
              fits={lengths.length ? `${fitsRange(lengths)} m` : null}
              price={cabinet.price_on_request ? 'På forespørsel' : `${fmt(cabinet.price_nok)} kr`}
              initial={sheet}
              action={saveDatasheet}
            />
          </Card>
        );
      })}
    </>
  );
}
