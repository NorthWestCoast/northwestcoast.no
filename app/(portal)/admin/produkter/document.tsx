import Image from 'next/image';
import { ORG } from '@/lib/site';

/**
 * Et dokument laget fra produktene (prislista, vekttabellen): et A4-ark med
 * logo øverst og selskapets opplysninger nederst. På skjermen står arket inni
 * portalen; ved utskrift er det bare arket som kommer med.
 */
export function ProductDocument({
  title,
  meta,
  children,
}: {
  title: string;
  meta: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article className="pd-doc">
      <header className="pd-head">
        <Image src="/images/logo/logo-dark.png" alt="NorthWestCoast" width={190} height={35} priority />
        <span>
          northwestcoast.no
          <br />
          {ORG.phoneDisplay}
        </span>
      </header>
      <h1 className="pd-title">{title}</h1>
      <p className="pd-meta">{meta}</p>
      {children}
      <footer className="pd-foot">
        {ORG.legalName} · Org.nr. {ORG.orgNumber} · {ORG.street}, {ORG.postalCode} {ORG.city}
      </footer>
    </article>
  );
}

export function DocSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="pd-section">
      <h2>{title}</h2>
      {children}
      {note && <p className="pd-note">{note}</p>}
    </section>
  );
}

/** Verdi som ikke er lagt inn ennå. */
export const Soon = () => <span className="pd-soon">Kommer snart</span>;
