import { requireStaff } from '@/lib/supabase/staff';
import { Alert, Card, Empty, PageHeader, Td } from '@/components/portal/ui';
import { Hidden, Input } from '@/components/admin/fields';
import KeepForm from '@/components/admin/keep-form';
import { datasheetFrom, datasheetSlug, MAX_LABEL, MAX_SPECS, MAX_VALUE } from '@/lib/datasheet';
import { fitsRange } from '@/lib/pricing';
import { siteHref } from '@/lib/site';
import { saveDatasheet, saveLadderWeights } from './actions';

/** Antall tomme linjer under de som er fylt ut. */
const BLANK_ROWS = 3;

/** «18,5» i feltet, tomt når vekten ikke er lagt inn. */
const weightValue = (kg: number | null) => (kg === null ? '' : kg.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));

export default async function DatabladPage() {
  const { supabase } = await requireStaff();

  const { data, error } = await supabase
    .from('products')
    .select('id, product_number, name, kind, length_m, active, cabinet_product_id, weight_kg, height_mm, width_mm, depth_mm, specs')
    .in('kind', ['ladder', 'cabinet'])
    .order('sort_order')
    .order('product_number');

  const products = data ?? [];
  const ladders = products
    .filter((p) => p.kind === 'ladder' && p.length_m !== null)
    .sort((a, b) => Number(a.length_m) - Number(b.length_m));
  const cabinets = products.filter((p) => p.kind === 'cabinet');

  /** Leiderlengdene som peker på skapet, som på nettsiden. */
  const fits = (cabinetId: string) =>
    ladders.filter((l) => l.active && l.cabinet_product_id === cabinetId).map((l) => Number(l.length_m));

  return (
    <>
      <PageHeader
        title="Datablad"
        description="Vekt, mål og øvrige data som vises på nettsiden. Et tomt felt vises som «Kommer snart». Endringer vises på nettsiden med en gang."
      />

      {error && (
        <Alert tone="danger" title="Kunne ikke lese produktene">Last siden på nytt. Ingenting er endret.</Alert>
      )}

      <KeepForm action={saveLadderWeights} submitLabel="Lagre vekttabellen">
        <Card
          title="Vekttabell for leiderne"
          description={
            <>
              Vekten for hele leideren i hver lengde, i kg. Vises i tabellen på{' '}
              <a href={siteHref('/produkter#vekt')} target="_blank" rel="noreferrer">nettsiden</a>.
            </>
          }
          footer="Bruk komma eller punktum for desimaler, for eksempel 18,5. La feltet stå tomt til leideren er veid."
          flush
        >
          {ladders.length ? (
            <table className="pt-table">
              <thead>
                <tr><th>Lengde</th><th>Produktnr.</th><th>Vekt (kg)</th></tr>
              </thead>
              <tbody>
                {ladders.map((l) => (
                  <tr key={l.id}>
                    <Td label="Lengde" className="pt-table-strong">
                      {Number(l.length_m).toLocaleString('nb-NO')} m
                      {!l.active && <span className="pt-muted"> (ikke aktiv)</span>}
                    </Td>
                    <Td label="Produktnr.">{l.product_number}</Td>
                    <Td label="Vekt (kg)">
                      <input
                        className="pt-input"
                        style={{ maxWidth: '9.5rem' }}
                        name={`w:${l.id}`}
                        inputMode="decimal"
                        maxLength={8}
                        defaultValue={weightValue(datasheetFrom(l).weightKg)}
                        aria-label={`Vekt i kg, ${l.name}`}
                        placeholder="Kommer snart"
                      />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title="Ingen leidere i katalogen" />
          )}
        </Card>
      </KeepForm>

      {cabinets.length === 0 && (
        <Card title="Oppbevaringsskap">
          <Empty title="Ingen skap i katalogen" />
        </Card>
      )}

      {cabinets.map((cabinet) => {
        const sheet = datasheetFrom(cabinet);
        const lengths = fits(cabinet.id);
        const slug = datasheetSlug(cabinet.product_number);
        const rows = [...sheet.specs, ...Array.from({ length: BLANK_ROWS }, () => null)].slice(0, MAX_SPECS);
        const scope = cabinet.id;

        return (
          <KeepForm key={cabinet.id} action={saveDatasheet} submitLabel={`Lagre ${cabinet.product_number}`}>
            <Card
              title={cabinet.name}
              description={
                lengths.length > 0 && cabinet.active ? (
                  <>
                    Passer leider {fitsRange(lengths)} m.{' '}
                    <a href={siteHref(`/produkter/${slug}`)} target="_blank" rel="noreferrer">
                      Se databladet på nettsiden
                    </a>
                  </>
                ) : (
                  'Vises ikke på nettsiden: skapet er ikke aktivt, eller ingen aktiv leider hører til det.'
                )
              }
            >
              <Hidden fields={{ product_id: cabinet.id }} />
              <div className="pt-form-row pt-form-row-4">
                <Input scope={scope} name="height_mm" label="Høyde (mm)" inputMode="numeric" maxLength={6} defaultValue={sheet.heightMm ?? ''} />
                <Input scope={scope} name="width_mm" label="Bredde (mm)" inputMode="numeric" maxLength={6} defaultValue={sheet.widthMm ?? ''} />
                <Input scope={scope} name="depth_mm" label="Dybde (mm)" inputMode="numeric" maxLength={6} defaultValue={sheet.depthMm ?? ''} />
                <Input scope={scope} name="weight_kg" label="Vekt (kg)" inputMode="decimal" maxLength={8} defaultValue={weightValue(sheet.weightKg)} />
              </div>
              <p className="pt-hint">Ytre mål. Fyll inn alle tre, eller la dem stå tomme.</p>

              <p className="pt-label" style={{ marginTop: '1.2rem' }}>Øvrige data</p>
              <table className="pt-table pt-spec-table">
                <thead>
                  <tr><th>Betegnelse</th><th>Verdi</th><th>Engelsk betegnelse</th><th>Engelsk verdi</th></tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i}>
                      {([
                        ['label', 'Betegnelse', row?.label, MAX_LABEL, 'Materiale'],
                        ['value', 'Verdi', row?.value, MAX_VALUE, 'Aluminium'],
                        ['label_en', 'Engelsk betegnelse', row?.labelEn, MAX_LABEL, 'Material'],
                        ['value_en', 'Engelsk verdi', row?.valueEn, MAX_VALUE, 'Aluminium'],
                      ] as const).map(([field, label, value, max, example]) => (
                        <Td key={field} label={label}>
                          <input
                            className="pt-input"
                            name={`s:${i}:${field}`}
                            defaultValue={value ?? ''}
                            maxLength={max}
                            aria-label={`${label}, linje ${i + 1}`}
                            placeholder={i === 0 && !row ? `F.eks. ${example}` : undefined}
                          />
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="pt-hint">
                Linjene vises i denne rekkefølgen under vekt og mål. Tøm en linje for å fjerne den. Står de
                engelske feltene tomme, vises den norske teksten på den engelske siden. Trenger du flere
                linjer, lagre, så kommer det tre nye.
              </p>
            </Card>
          </KeepForm>
        );
      })}
    </>
  );
}
