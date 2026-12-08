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
import { getCatalog, type Catalog } from '@/lib/catalog';
import { datasheetSlug, fmtDimensions, fmtWeight, ladderSlug, localSpecs, type Datasheet } from '@/lib/datasheet';
import { fitsRange, fmt, fmtLength, type CabinetRow } from '@/lib/pricing';
import { breadcrumbLd, datasheetLd } from '@/lib/seo';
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
 * Datablad for ett produkt: en leiderlengde (/produkter/argostep-6m) eller
 * et oppbevaringsskap (/produkter/asc-lc3-5).
 *
 * Tallene redigeres i /admin/produkter og leses fra katalogen (taggen
 * «catalog»), så siden bygges på nytt når de lagres. Produkter som legges til
 * etter bygget tegnes første gang noen åpner dem (dynamicParams).
 */
export const dynamicParams = true;
export const revalidate = 3600;

/** Bare skap som passer minst én leider har datablad (som i tabellen på /produkter). */
const listedCabinets = (cabinets: CabinetRow[]) => cabinets.filter((c) => c.fitsLengths.length > 0);

export async function generateStaticParams() {
  const { table, cabinets } = await getCatalog();
  return [
    ...table.map((row) => ({ model: ladderSlug(row.length) })),
    ...listedCabinets(cabinets).map((c) => ({ model: datasheetSlug(c.productNumber) })),
  ];
}

const langOf = (raw: string): Lang => (isLang(raw) ? raw : DEFAULT_LANG);

type Row = { label: string; value: ReactNode; mono?: boolean };

/** Alt siden trenger om ett produkt, likt for leidere og skap. */
type Sheet = {
  name: string;
  short: string;
  metaTitle: string;
  metaDescription: string;
  description: string;
  sku: string;
  image: { src: string; alt: string; contain: boolean };
  sheet?: Datasheet;
  /** Felles linjer for alle produkter av samme slag (materiale, godkjenning). */
  common: { label: string; value: string }[];
  /** Linjene før mål og vekt, og etter de øvrige linjene. */
  before: Row[];
  after: Row[];
  dimensionsLabel: string;
  price: number;
  onRequest: boolean;
  accessory: boolean;
  others: { slug: string; label: string; sub: string }[];
  othersLabel: string;
  back: { href: string; label: string };
  order: string;
  questionsTitle: string;
  questionsSub: string;
};

function findSheet(model: string, catalog: Catalog, lang: Lang): Sheet | null {
  const t = getDict(lang);
  const d = t.datasheet;
  const soon = <span className="muted">{d.soon}</span>;
  const cabinets = listedCabinets(catalog.cabinets);
  const priceText = (price: number, onRequest?: boolean) =>
    onRequest ? <span className="muted">{d.onRequest}</span> : `${fmt(price)} kr`;

  const ladder = catalog.table.find((row) => ladderSlug(row.length) === model);
  if (ladder) {
    const length = fmtLength(ladder.length, lang);
    const cabinet = cabinets.find((c) => c.productNumber === ladder.cabinetNumber);
    return {
      name: d.ladder.title(length),
      short: `${length} m`,
      metaTitle: d.ladder.metaTitle(length),
      metaDescription: d.ladder.metaDescription(length),
      description: ladder.description || t.products.ladder.desc,
      sku: ladder.productNumber,
      image: { src: '/images/argostep-utfelt.jpg', alt: t.product.fullAlt, contain: true },
      sheet: ladder.datasheet,
      common: d.ladder.common,
      before: [
        { label: d.productNo, value: ladder.productNumber || '–', mono: true },
        { label: d.ladder.length, value: `${length} m` },
        { label: d.ladder.steps, value: ladder.steps > 0 ? ladder.steps : soon },
      ],
      after: [
        {
          label: d.ladder.cabinet,
          value: cabinet ? (
            <Link href={localePath(lang, `/produkter/${datasheetSlug(cabinet.productNumber)}`)} className="table-link">
              {cabinet.model}
            </Link>
          ) : (
            <span className="muted">{d.ladder.noCabinet}</span>
          ),
        },
        { label: d.price, value: priceText(ladder.price, ladder.onRequest) },
      ],
      dimensionsLabel: d.ladder.dimensions,
      price: ladder.price,
      onRequest: Boolean(ladder.onRequest),
      accessory: false,
      others: catalog.table
        .filter((row) => row.length !== ladder.length)
        .map((row) => ({
          slug: ladderSlug(row.length),
          label: `${fmtLength(row.length, lang)} m`,
          sub: row.steps > 0 ? `${row.steps} ${t.order.steps}` : '',
        })),
      othersLabel: d.ladder.others,
      back: { href: `${localePath(lang, '/produkter')}#leidere`, label: d.ladder.back },
      order: d.ladder.order,
      questionsTitle: d.ladder.questionsTitle,
      questionsSub: d.ladder.questionsSub,
    };
  }

  const cabinet = cabinets.find((c) => datasheetSlug(c.productNumber) === model);
  if (cabinet) {
    const range = fitsRange(cabinet.fitsLengths, lang);
    return {
      name: d.title(cabinet.model),
      short: cabinet.model,
      metaTitle: d.metaTitle(cabinet.model),
      metaDescription: d.metaDescription(cabinet.model, range),
      description: cabinet.description || t.products.storage.desc,
      sku: cabinet.productNumber,
      image: { src: '/images/leider_cabinet.jpg', alt: t.products.storage.alts.closed, contain: false },
      sheet: cabinet.datasheet,
      common: [],
      before: [
        { label: d.productNo, value: cabinet.productNumber, mono: true },
        { label: d.fits, value: `${range} m` },
      ],
      after: [{ label: d.price, value: priceText(cabinet.price, cabinet.onRequest) }],
      dimensionsLabel: d.dimensions,
      price: cabinet.price,
      onRequest: Boolean(cabinet.onRequest),
      accessory: true,
      others: cabinets
        .filter((c) => c.productId !== cabinet.productId)
        .map((c) => ({ slug: datasheetSlug(c.productNumber), label: c.model, sub: `${fitsRange(c.fitsLengths, lang)} m` })),
      othersLabel: d.others,
      back: { href: `${localePath(lang, '/produkter')}#oppbevaring`, label: d.back },
      order: d.order,
      questionsTitle: d.questionsTitle,
      questionsSub: d.questionsSub,
    };
  }

  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; model: string }>;
}): Promise<Metadata> {
  const { lang: raw, model } = await params;
  const lang = langOf(raw);
  const item = findSheet(model, await getCatalog(), lang);
  if (!item) return {};
  const path = `/produkter/${model}`;
  const url = `${SITE_URL}${localePath(lang, path)}`;

  return {
    metadataBase: new URL(SITE_URL),
    title: item.metaTitle,
    description: item.metaDescription,
    alternates: { ...buildAlternates(path), canonical: url },
    openGraph: {
      title: item.metaTitle,
      description: item.metaDescription,
      url,
      type: 'website',
      images: [{ url: `${SITE_URL}${item.image.src}` }],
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
  const item = findSheet(model, await getCatalog(), lang);
  if (!item) notFound();

  const t = getDict(lang);
  const d = t.datasheet;
  const path = `/produkter/${model}`;
  const sheet = item.sheet;
  const soon = <span className="muted">{d.soon}</span>;
  const today = new Date().toLocaleDateString(lang === 'en' ? 'en-GB' : 'nb-NO');

  const rows: Row[] = [
    ...item.before,
    { label: item.dimensionsLabel, value: (sheet && fmtDimensions(sheet, lang)) ?? soon },
    { label: d.weight, value: fmtWeight(sheet?.weightKg ?? null, lang) ?? soon },
    ...item.common,
    ...localSpecs(sheet?.specs ?? [], lang),
    ...item.after,
  ];

  return (
    <>
      <JsonLd
        data={[
          datasheetLd(lang, {
            name: item.name,
            sku: item.sku,
            description: item.description,
            images: [item.image.src],
            path,
            sheet,
            common: item.common,
            price: item.price,
            onRequest: item.onRequest,
            accessory: item.accessory,
          }),
          breadcrumbLd(lang, [
            { name: t.products.navLabel, path: '/produkter' },
            { name: item.short, path },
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
        <h1>{item.name}</h1>
        <p>{item.description}</p>
        <div className="subpage-nav-links">
          <Link href={item.back.href} className="subpage-nav-link subpage-back">
            {item.back.label}
          </Link>
        </div>
      </div>

      <Wave top="var(--navy)" bottom="var(--sand-light)" dualBottomFill="var(--sand-light)" />

      <section className="product-intro datasheet" aria-labelledby="datasheet-specs">
        <div className="product-grid">
          <div className="product-img">
            <Image
              src={item.image.src}
              alt={item.image.alt}
              fill
              sizes="(max-width: 960px) 100vw, 50vw"
              style={{ objectFit: item.image.contain ? 'contain' : 'cover', background: RENDER_BG }}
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
                {item.order}
              </Link>
              <PrintButton label={d.print} />
            </div>
            <p className="print-only datasheet-printed">{d.printed(today)}</p>
          </div>
        </div>

        {item.others.length > 0 && (
          // Ikke <nav>: globals.css stiler nav-elementet som navigasjonslinja.
          <div className="datasheet-others no-print" role="navigation" aria-label={item.othersLabel}>
            <div className="lbl lbl-dark">{item.othersLabel}</div>
            <ul>
              {item.others.map((other) => (
                <li key={other.slug}>
                  <Link href={localePath(lang, `/produkter/${other.slug}`)} className="table-link">
                    {other.label}
                  </Link>
                  {other.sub && <span className="muted"> · {other.sub}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Wave top="var(--sand-light)" bottom="var(--navy)" dual dualBottomFill="var(--navy)" />

      <section className="order-band no-print">
        <h2>{item.questionsTitle}</h2>
        <p>{item.questionsSub}</p>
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
