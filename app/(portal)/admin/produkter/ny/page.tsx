import { requireStaff } from '@/lib/supabase/staff';
import { Card, PageHeader } from '@/components/portal/ui';
import { PortalForm } from '@/components/portal/forms';
import { Check, Input, Select, Textarea } from '@/components/admin/fields';
import { PRODUCT_KINDS } from '@/lib/portal/labels';
import { groupProducts, readProducts } from '../products';
import { createProduct } from '../actions';

/** Nytt produkt. Når det er opprettet, sendes man til siden for produktet. */
export default async function NyttProduktPage() {
  const { supabase } = await requireStaff();
  const { products } = await readProducts(supabase);
  const { cabinets } = groupProducts(products);

  return (
    <>
      <PageHeader
        title="Nytt produkt"
        crumbs={[{ href: '/admin/produkter', label: 'Produkter' }, { label: 'Nytt produkt' }]}
        description="Pris og produktnummer kan endres senere. Vekt, mål og datablad fyller du inn når produktet er opprettet."
      />

      <Card>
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
    </>
  );
}
