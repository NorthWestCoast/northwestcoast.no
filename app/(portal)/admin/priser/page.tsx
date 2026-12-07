import { redirect } from 'next/navigation';

/** Prislista ligger nå under Produkter. Adressen beholdes for gamle lenker. */
export default function PriserPage() {
  redirect('/admin/produkter?produkt=prisliste');
}
