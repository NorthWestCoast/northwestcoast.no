import { redirect } from 'next/navigation';

/** Databladene ligger nå på siden til hvert produkt. Adressen beholdes for gamle lenker. */
export default function DatabladPage() {
  redirect('/admin/produkter');
}
