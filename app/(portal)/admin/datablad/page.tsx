import { redirect } from 'next/navigation';

/** Databladene ligger nå under Produkter. Adressen beholdes for gamle lenker. */
export default async function DatabladPage({ searchParams }: { searchParams: Promise<{ produkt?: string }> }) {
  const { produkt } = await searchParams;
  const target = produkt && /^[a-z0-9-]{1,60}$/.test(produkt) ? produkt : 'vekttabell';
  redirect(`/admin/produkter?produkt=${target}`);
}
