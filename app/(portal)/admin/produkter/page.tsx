import Link from 'next/link';
import { requireStaff } from '@/lib/supabase/staff';
import { Alert, Badge, Card, Empty, PageHeader, Td } from '@/components/portal/ui';
import { siteHref } from '@/lib/site';
import { groupProducts, priceLabel, readProducts, type AdminProduct } from './products';

/**
 * Alle produktene i en enkel liste. Alt annet (pris, datablad, historikk)
 * ligger på siden til hvert produkt. Prislista og vekttabellen lages fra de
 * samme dataene.
 */
export default async function ProdukterPage() {
  const { supabase } = await requireStaff();
  const { products, error } = await readProducts(supabase);
  const { ladders, cabinets, spareParts } = groupProducts(products);

  const groups = [
    { title: 'Leidere', rows: ladders },
    { title: 'Oppbevaringsskap', rows: cabinets },
    { title: 'Reservedeler', rows: spareParts },
  ].filter((group) => group.rows.length > 0);

  return (
    <>
      <PageHeader
        title="Produkter"
        description="Trykk på et produkt for å se alt om det, endre pris eller fylle inn databladet. Det som lagres, vises på nettsiden og i bestillingsskjemaet med en gang."
        actions={
          <>
            <Link className="pt-btn pt-btn-ghost pt-btn-sm" href="/admin/produkter/prisliste">Prisliste</Link>
            <Link className="pt-btn pt-btn-ghost pt-btn-sm" href="/admin/produkter/vekttabell">Vekttabell</Link>
            <a className="pt-btn pt-btn-ghost pt-btn-sm" href={siteHref('/produkter')} target="_blank" rel="noreferrer">
              Se produktsiden ↗
            </a>
            <Link className="pt-btn pt-btn-sm" href="/admin/produkter/ny">Nytt produkt</Link>
          </>
        }
      />

      {error && (
        <Alert tone="danger" title="Kunne ikke lese produktene">Last siden på nytt. Ingenting er endret.</Alert>
      )}

      {!error && groups.length === 0 && (
        <Card>
          <Empty title="Ingen produkter ennå">Legg inn det første med «Nytt produkt».</Empty>
        </Card>
      )}

      {groups.map((group) => (
        <Card key={group.title} title={`${group.title} (${group.rows.length})`} flush>
          <table className="pt-table pd-list">
            <thead>
              <tr>
                <th>Navn</th>
                <th>Produktnr.</th>
                <th className="pt-num">Pris</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((p) => (
                <Row key={p.id} product={p} />
              ))}
            </tbody>
          </table>
        </Card>
      ))}
    </>
  );
}

/** Hele raden er klikkbar; lenken på navnet dekker den (se .pd-list i portal.css). */
function Row({ product: p }: { product: AdminProduct }) {
  return (
    <tr data-inactive={!p.active || undefined}>
      <Td label="Navn" className="pt-table-strong">
        <Link href={`/admin/produkter/${p.id}`}>{p.name}</Link>
      </Td>
      <Td label="Produktnr." className="pt-nowrap">
        <span className="ds-mono">{p.product_number}</span>
      </Td>
      <Td label="Pris" className="pt-num">{priceLabel(p)}</Td>
      <Td label="Status">{p.active ? <Badge tone="ok">Aktiv</Badge> : <Badge>Inaktiv</Badge>}</Td>
    </tr>
  );
}
