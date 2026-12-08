import { redirect } from 'next/navigation';

/** Prisene endres nå på siden til hvert produkt under Produkter. Adressen beholdes for gamle lenker. */
export default function PriserPage() {
  redirect('/admin/produkter');
}
