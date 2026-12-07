import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import JsonLd from '@/components/json-ld';
import Nav from '@/components/nav';
import Wave from '@/components/wave';
import Footer from '@/components/footer';
import PrintButton from '@/components/print-button';
import { getCatalog } from '@/lib/catalog';
import { datasheetSlug, fmtDimensions, fmtWeight, localSpecs } from '@/lib/datasheet';
import { fitsRange, fmt, type CabinetRow } from '@/lib/pricing';
import { breadcrumbLd, cabinetDatasheetLd } from '@/lib/seo';
import { ORG } from '@/lib/site';
import { RENDER_BG } from '@/lib/gallery-images';
import {
  DEFAULT_LANG,
  SITE_URL,
  buildAlternates,
  getDict,
  isLang,
  localePath,
  type Lang,
} from '@/lib/i18n';

/**
 * Datablad for ett oppbevaringsskap: /produkter/asc-lc3-5.
 *
 * Tallene redigeres i /admin/datablad og leses fra katalogen (taggen
 * «catalog»), så siden bygges på nytt når de lagres. Skap som legges til
 * etter bygget tegnes første gang noen åpner dem (dynamicParams).
 */
export const dynamicParams = true;
export const revalidate = 3600;

/** Bare skap som passer minst én leider har datablad (som i tabellen på /produkter). */
const listed = (cabinets: CabinetRow[]) => cabinets.filter((c) => c.fitsLengths.length > 0);

export async function generateStaticParams() {
  const { cabinets } = await getCatalog();
  return listed(cabinets).map((c) => ({ model: datasheetSlug(c.productNumber) }));
}

async function findCabinet(model: string) {
  const { cabinets } = await getCatalog();
  const all = listed(cabinets);
  return { cabinet: all.find((c) => datasheetSlug(c.productNumber) === model) ?? null, all };
}

const langOf = (raw: string): Lang => (isLang(raw) ? raw : DEFAULT_LANG);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; model: string }>;
}): Promise<Metadata> {
  const { lang: raw, model } = await params;
  const lang = langOf(raw);
  const { cabinet } = await findCabinet(model);
  if (!cabinet) return {};
  const t = getDict(lang);
  const path = `/produkter/${model}`;
  const url = `${SITE_URL}${localePath(lang, path)}`;
  const title = t.datasheet.metaTitle(cabinet.model);
  const description = t.datasheet.metaDescription(cabinet.model, fitsRange(cabinet.fitsLengths, lang));

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: { ...buildAlternates(path), canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: 'website',
      images: [{ url: `${SITE_URL}/images/leider_cabinet.jpg` }],
    },
  };
}

export default async function DatasheetPage({
  params,
}: {
  params: Promise<{ lang: string; model: string }>;
}) {
  const { lang: raw, model } = await params;
  const lang = langOf(raw);
  const { cabinet, all } = await findCabinet(model);
  if (!cabinet) notFound();

  const t = getDict(lang);
  const d = t.datasheet;
  const path = `/produkter/${model}`;
  const sheet = cabinet.datasheet;
  const soon = <span className="muted">{d.soon}</span>;
  const others = all.filter((c) => c.productId !== cabinet.productId);
  const today = new Date().toLocaleDateString(lang === 'en' ? 'en-GB' : 'nb-NO');

  const rows: { label: string; value: ReactNode; mono?: boolean }[] = [
    { label: d.productNo, value: cabinet.productNumber, mono: true },
    { label: d.fits, value: `${fitsRange(cabinet.fitsLengths, lang)} m` },
    { label: d.dimensions, value: (sheet && fmtDimensions(sheet, lang)) ?? soon },
    { label: d.weight, value: fmtWeight(sheet?.weightKg ?? null, lang) ?? soon },
    ...localSpecs(sheet?.specs ?? [], lang).map((row) => ({ label: row.label, value: row.value })),
    {
      label: d.price,
      value: cabinet.onRequest ? <span className="muted">{d.onRequest}</span> : `${fmt(cabinet.price)} kr`,
    },
  ];

  return (
    <>
      <JsonLd
        data={[
          cabinetDatasheetLd(lang, cabinet, path),
          breadcrumbLd(lang, [
            { name: t.products.navLabel, path: '/produkter' },
            { name: cabinet.model, path },
          ]),
        ]}
      />

      <Nav />

      {/* Bare på utskriften: logo og kontakt øverst på arket. */}
      <div className="print-only datasheet-print-head">
        <Image src="/images/logo/logo-dark.png" alt="NorthWestCoast" width={190} height={35} />
        <span>northwestcoast.no · {ORG.phoneDisplay}</span>
      </div>

      <div className="subpage-header">
        <div className="lbl lbl-center" style={{ marginBottom: '1rem' }}>{d.label}</div>
        <h1>{d.title(cabinet.model)}</h1>
        <p>{cabinet.description || t.products.storage.desc}</p>
        <div className="subpage-nav-links">
          <Link href={`${localePath(lang, '/produkter')}#oppbevaring`} className="subpage-nav-link subpage-back">
            {d.back}
          </Link>
        </div>
      </div>

      <Wave top="var(--navy)" bottom="var(--sand-light)" dualBottomFill="var(--sand-light)" />

      <section className="product-intro datasheet" aria-labelledby="datasheet-specs">
        <div className="product-grid">
          <div className="product-img">
            <Image
              src="/images/leider_cabinet.jpg"
              alt={t.products.storage.alts.closed}
              fill
              sizes="(max-width: 960px) 100vw, 50vw"
              style={{ objectFit: 'cover', background: RENDER_BG }}
              priority
            />
          </div>

          <div>
            <h2 className="range-title" id="datasheet-specs">{d.specsTitle}</h2>
            <div className="data-table-box">
              <table className="data-table datasheet-table">
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      <td className={row.mono ? 'mono' : undefined}>{row.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="range-note">{t.order.note}</p>

            <div className="prod-actions no-print">
              <Link
                href={localePath(lang, '/bestill')}
                className="btn-primary plausible-event-name=CTA:+Bestill plausible-event-source=datablad"
              >
                {d.order}
              </Link>
              <PrintButton label={d.print} />
            </div>
            <p className="print-only datasheet-printed">{d.printed(today)}</p>
          </div>
        </div>

        {others.length > 0 && (
          // Ikke <nav>: globals.css stiler nav-elementet som navigasjonslinja.
          <div className="datasheet-others no-print" role="navigation" aria-label={d.others}>
            <div className="lbl lbl-dark">{d.others}</div>
            <ul>
              {others.map((c) => (
                <li key={c.productId}>
                  <Link href={localePath(lang, `/produkter/${datasheetSlug(c.productNumber)}`)} className="table-link">
                    {c.model}
                  </Link>
                  <span className="muted"> · {fitsRange(c.fitsLengths, lang)} m</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Wave top="var(--sand-light)" bottom="var(--navy)" dual dualBottomFill="var(--navy)" />

      <section className="order-band no-print">
        <h2>{d.questionsTitle}</h2>
        <p>{d.questionsSub}</p>
        <div className="band-actions">
          <Link href={`${localePath(lang, '/')}#kontakt`} className="btn-primary">{t.products.help.cta}</Link>
          <a
            href={`tel:${ORG.phone}`}
            className="btn-ghost plausible-event-name=Lead:+Phone+click plausible-event-source=datablad"
          >
            {d.call}
          </a>
        </div>
      </section>

      <Footer />
    </>
  );
}
