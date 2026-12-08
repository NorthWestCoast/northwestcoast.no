import Link from 'next/link';
import { requireStaff } from '@/lib/supabase/staff';
import { Alert, PageHeader } from '@/components/portal/ui';
import PrintButton from '@/components/print-button';
import { datasheetFrom, fmtDimensions, fmtWeight } from '@/lib/datasheet';
import { fitsRange, fmtLength } from '@/lib/pricing';
import { groupProducts, readProducts, todayLong } from '../products';
import { DocSection, ProductDocument, Soon } from '../document';

/**
 * Vekttabellen, laget fra databladet til hvert produkt: vekt og mål for
 * leiderne og skapene som vises på nettsiden.
 */
export default async function VekttabellPage() {
  const { supabase } = await requireStaff();
  const { products, error } = await readProducts(supabase);
  const { ladders, cabinets, fits, lengthOf } = groupProducts(products.filter((p) => p.active));

  const standard = ladders.filter((l) => lengthOf(l) !== null);
  const listedCabinets = cabinets.filter((c) => fits(c.id).length > 0);
  const missing = [...standard, ...listedCabinets].filter((p) => datasheetFrom(p).weightKg === null).length;

  return (
    <>
      <PageHeader
        title="Vekttabell"
        crumbs={[{ href: '/admin/produkter', label: 'Produkter' }, { label: 'Vekttabell' }]}
        description={
          <>
            Laget fra databladet til hvert produkt. Vekt og mål legges inn på produktets side.
            {missing > 0 && ` ${missing} ${missing === 1 ? 'produkt mangler' : 'produkter mangler'} vekt og står som «Kommer snart».`}
          </>
        }
        actions={
          <>
            <Link className="pt-btn pt-btn-ghost pt-btn-sm" href="/admin/produkter/prisliste">Prisliste</Link>
            <PrintButton label="Skriv ut eller lagre som PDF" className="pt-btn pt-btn-sm" />
          </>
        }
      />

      {error && <Alert tone="danger" title="Kunne ikke lese produktene">Last siden på nytt.</Alert>}

      <ProductDocument title="Vekttabell" meta={<>Per {todayLong()}. Vekt for hele produktet, mål i millimeter (høyde × bredde × dybde).</>}>
        {standard.length > 0 && (
          <DocSection title="Argostep livbåtleider">
            <table className="pd-table">
              <thead>
                <tr>
                  <th>Lengde</th>
                  <th>Produktnr.</th>
                  <th className="pd-num">Trinn</th>
                  <th>Mål sammenfoldet</th>
                  <th className="pd-num">Vekt</th>
                </tr>
              </thead>
              <tbody>
                {standard.map((l) => {
                  const sheet = datasheetFrom(l);
                  return (
                    <tr key={l.id}>
                      <td className="pd-strong">{fmtLength(lengthOf(l) ?? 0)} m</td>
                      <td className="pd-mono">{l.product_number}</td>
                      <td className="pd-num">{l.steps ?? '–'}</td>
                      <td>{fmtDimensions(sheet) ?? <Soon />}</td>
                      <td className="pd-num pd-strong">{fmtWeight(sheet.weightKg) ?? <Soon />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DocSection>
        )}

        {listedCabinets.length > 0 && (
          <DocSection title="Oppbevaringsskap">
            <table className="pd-table">
              <thead>
                <tr>
                  <th>Produktnr.</th>
                  <th>Passer leider</th>
                  <th>Ytre mål</th>
                  <th className="pd-num">Vekt</th>
                </tr>
              </thead>
              <tbody>
                {listedCabinets.map((c) => {
                  const sheet = datasheetFrom(c);
                  return (
                    <tr key={c.id}>
                      <td className="pd-mono pd-strong">{c.product_number}</td>
                      <td>{fitsRange(fits(c.id))} m</td>
                      <td>{fmtDimensions(sheet) ?? <Soon />}</td>
                      <td className="pd-num pd-strong">{fmtWeight(sheet.weightKg) ?? <Soon />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DocSection>
        )}
      </ProductDocument>
    </>
  );
}
