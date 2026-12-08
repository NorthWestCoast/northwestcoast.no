import Link from 'next/link';
import { requireStaff } from '@/lib/supabase/staff';
import { Alert, PageHeader } from '@/components/portal/ui';
import PrintButton from '@/components/print-button';
import { fitsRange, fmtLength } from '@/lib/pricing';
import { groupProducts, priceLabel, readProducts, todayLong } from '../products';
import { DocSection, ProductDocument } from '../document';

/**
 * Prislista, laget fra prisen på hvert produkt. Bare aktive produkter er med,
 * og skapene bare når de passer en aktiv leider – det samme som nettsiden viser.
 */
export default async function PrislistePage() {
  const { supabase } = await requireStaff();
  const { products, error } = await readProducts(supabase);
  const { ladders, cabinets, spareParts, fits, lengthOf } = groupProducts(products.filter((p) => p.active));

  const standard = ladders.filter((l) => lengthOf(l) !== null);
  const special = ladders.filter((l) => lengthOf(l) === null);
  const maxLength = Math.max(0, ...standard.map((l) => lengthOf(l) ?? 0));
  const listedCabinets = cabinets.filter((c) => fits(c.id).length > 0);

  return (
    <>
      <PageHeader
        title="Prisliste"
        crumbs={[{ href: '/admin/produkter', label: 'Produkter' }, { label: 'Prisliste' }]}
        description="Laget fra prisen på hvert produkt akkurat nå. Endre en pris på produktets side, så er prislista oppdatert. Inaktive produkter er ikke med."
        actions={
          <>
            <Link className="pt-btn pt-btn-ghost pt-btn-sm" href="/admin/produkter/vekttabell">Vekttabell</Link>
            <PrintButton label="Skriv ut eller lagre som PDF" className="pt-btn pt-btn-sm" />
          </>
        }
      />

      {error && <Alert tone="danger" title="Kunne ikke lese produktene">Last siden på nytt.</Alert>}

      <ProductDocument
        title="Prisliste"
        meta={<>Per {todayLong()}. Veiledende priser i norske kroner eks. mva. Endelig tilbud bekreftes etter kontakt.</>}
      >
        {ladders.length > 0 && (
          <DocSection
            title="Argostep livbåtleider"
            note={maxLength > 0 ? `Lengder over ${fmtLength(maxLength)} m lages på forespørsel.` : undefined}
          >
            <table className="pd-table">
              <thead>
                <tr><th>Lengde</th><th>Produktnr.</th><th className="pd-num">Trinn</th><th className="pd-num">Pris</th></tr>
              </thead>
              <tbody>
                {standard.map((l) => (
                  <tr key={l.id}>
                    <td className="pd-strong">{fmtLength(lengthOf(l) ?? 0)} m</td>
                    <td className="pd-mono">{l.product_number}</td>
                    <td className="pd-num">{l.steps ?? '–'}</td>
                    <td className="pd-num pd-strong">{priceLabel(l)}</td>
                  </tr>
                ))}
                {special.map((l) => (
                  <tr key={l.id}>
                    <td className="pd-strong">Andre lengder</td>
                    <td className="pd-mono">{l.product_number}</td>
                    <td className="pd-num">–</td>
                    <td className="pd-num pd-strong">{priceLabel(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocSection>
        )}

        {listedCabinets.length > 0 && (
          <DocSection title="Oppbevaringsskap">
            <table className="pd-table">
              <thead>
                <tr><th>Produktnr.</th><th>Passer leider</th><th className="pd-num">Pris</th></tr>
              </thead>
              <tbody>
                {listedCabinets.map((c) => (
                  <tr key={c.id}>
                    <td className="pd-mono pd-strong">{c.product_number}</td>
                    <td>{fitsRange(fits(c.id))} m</td>
                    <td className="pd-num pd-strong">{priceLabel(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocSection>
        )}

        {spareParts.length > 0 && (
          <DocSection title="Reservedeler">
            <table className="pd-table">
              <thead>
                <tr><th>Produktnr.</th><th>Navn</th><th className="pd-num">Pris</th></tr>
              </thead>
              <tbody>
                {spareParts.map((p) => (
                  <tr key={p.id}>
                    <td className="pd-mono">{p.product_number}</td>
                    <td className="pd-strong">{p.name}</td>
                    <td className="pd-num pd-strong">{priceLabel(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocSection>
        )}
      </ProductDocument>
    </>
  );
}
