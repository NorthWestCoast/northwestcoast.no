'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Menu, User, X } from 'lucide-react';
import LangFlag from '@/components/lang-flag';
import { useLang, useT } from '@/components/lang-provider';
import { LANGS, localePath, stripLangPrefix, type Lang } from '@/lib/i18n';
import { isPortalPage, portalHref, siteHref } from '@/lib/site';

/**
 * Fra denne bredden vises lenkene i selve navigasjonslinja; under den tar
 * hamburgermenyen over. Må følge @media (max-width: 1180px) i blokken
 * «OM OSS / PRODUKTER / 3D» i globals.css.
 */
const DESKTOP_MIN = 1181;

type NavLink = {
  href: string;
  label: string;
  /** Undersider: nedtrekksmeny på desktop og utfellbar gruppe i mobilmenyen. */
  sub?: { href: string; label: string }[];
  /**
   * Navnet på oversiktssiden (lenkens href) i mobilmenyen. Der er
   * gruppenavnet en knapp som åpner gruppen, så oversikten trenger en egen rad.
   */
  overview?: string;
};

export default function Nav() {
  const navRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  // Undermenyen som er åpen (lenkens href), eller null.
  const [subOpen, setSubOpen] = useState<string | null>(null);
  // Gruppen som er åpen i mobilmenyen (lenkens href), eller null.
  const [drawerSub, setDrawerSub] = useState<string | null>(null);
  const lang = useLang();
  const t = useT();
  const pathname = usePathname() ?? '/';
  const basePath = stripLangPrefix(pathname);
  // Innlogging, bekreftelse og personvern ligger i portaldelen. De finnes bare
  // på norsk – ingen språkvelger der.
  const portalPage = isPortalPage(basePath);
  // De samme sidene kan vises på portalens eget vertsnavn, der de offentlige
  // sidene ikke finnes. Derfra får lenkene nettstedets adresse (se siteHref);
  // ellers er de vanlige relative lenker.
  const site = (path: string) => {
    const href = localePath(lang, path);
    return portalPage ? siteHref(href) : href;
  };

  const navLinks: NavLink[] = [
    {
      href: '/produkter',
      label: t.products.navLabel,
      overview: t.products.overview,
      sub: [
        { href: '/produkt', label: t.footer.ladder },
        { href: '/3d-leider', label: t.viewerPage.navLabel },
        { href: '/produkter#oppbevaring', label: t.order.cabinet },
        { href: '/produkter#reservedeler', label: t.products.anchors.parts },
      ],
    },
    { href: '/galleri', label: t.nav.galleri },
    { href: '/nyheter', label: t.nav.nyheter },
    { href: '/kalkulator', label: t.calculator.navLabel },
    {
      href: '/veiledning',
      label: t.nav.vedlikehold,
      sub: [
        // Foreldrelenken går hit, så den trenger ingen egen oversiktsrad.
        { href: '/veiledning', label: t.guide.navLabel },
        { href: '/vedlikehold', label: t.maintenance.title },
      ],
    },
    { href: '/faq', label: t.nav.faq },
    { href: '/om-oss', label: t.about.navLabel },
  ];

  useEffect(() => {
    // Bare høyde og bakgrunn styres herfra. Sidemargene følger brekkpunktene
    // i CSS, så de ikke kommer i utakt med når hamburgermenyen tar over.
    const updateNav = () => {
      const nav = navRef.current;
      if (!nav) return;
      const scrolled = window.scrollY > 60;
      const vertical = scrolled ? '0.7rem' : '1.1rem';
      nav.style.paddingTop = vertical;
      nav.style.paddingBottom = vertical;
      nav.style.background = scrolled ? 'rgba(10,22,40,0.98)' : 'rgba(10,22,40,0.85)';
    };

    updateNav();
    window.addEventListener('scroll', updateNav, { passive: true });
    return () => window.removeEventListener('scroll', updateNav);
  }, []);

  useEffect(() => {
    const onResize = () => { if (window.innerWidth >= DESKTOP_MIN) setOpen(false); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  // Åpner mobilmenyen med gruppen til siden man står på allerede utfelt.
  const toggleDrawer = () => {
    if (!open) {
      const current = navLinks.find(
        (l) => l.sub && (l.href === basePath || l.sub.some((s) => s.href.split('#')[0] === basePath)),
      );
      setDrawerSub(current?.href ?? null);
    }
    setOpen((v) => !v);
  };

  // Språkbytte er en hard navigasjon, slik at <html lang> og metadata
  // faktisk følger med over til det andre språket.
  const langSwitch = (target: Lang) => (
    <a
      key={target}
      href={localePath(target, basePath)}
      className={lang === target ? 'active' : ''}
      hrefLang={target}
      aria-current={lang === target ? 'true' : undefined}
    >
      <span className="nav-lang-flag" aria-hidden="true">
        <LangFlag lang={target} />
      </span>
      <span className="nav-lang-label">{target.toUpperCase()}</span>
    </a>
  );

  return (
    <>
      <nav ref={navRef} id="navbar">
        <Link className="nav-logo" href={site('/')}>
          <Image
            src="/images/logo/NY-logo.png"
            alt="NorthWestCoast"
            width={140}
            height={42}
            priority
          />
        </Link>

        <ul className="nav-links">
          {navLinks.map((l) =>
            l.sub ? (
              // Undermenyen åpnes ved hover og tastaturfokus. Lenken selv går
              // til oversikten, så menyen er aldri eneste vei inn (berøring).
              <li
                key={l.href}
                className={`nav-has-sub${subOpen === l.href ? ' open' : ''}`}
                onMouseEnter={() => setSubOpen(l.href)}
                onMouseLeave={() => setSubOpen(null)}
                onFocus={() => setSubOpen(l.href)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSubOpen(null);
                }}
                onKeyDown={(e) => { if (e.key === 'Escape') setSubOpen(null); }}
              >
                <Link
                  href={site(l.href)}
                  aria-expanded={subOpen === l.href}
                  onClick={() => setSubOpen(null)}
                >
                  {l.label}
                  <ChevronDown className="nav-caret" size={13} strokeWidth={2} aria-hidden="true" />
                </Link>
                <ul className="nav-sub">
                  {l.sub.map((s) => (
                    <li key={s.href}>
                      <Link href={site(s.href)} onClick={() => setSubOpen(null)}>
                        {s.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ) : (
              <li key={l.href}>
                <Link href={site(l.href)}>{l.label}</Link>
              </li>
            ),
          )}
        </ul>

        <div className="nav-right">
          {/* Min side finnes bare på norsk, derfor ingen språkprefiks. */}
          <Link href={portalHref('/logg-inn')} className="nav-account nav-account-desktop" title={t.account.title}>
            <User size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{t.account.navLabel}</span>
          </Link>
          {!portalPage && (
            <div className="nav-lang nav-lang-desktop">{LANGS.map(langSwitch)}</div>
          )}
          <Link
            href={site('/bestill')}
            className="nav-cta nav-cta-desktop plausible-event-name=CTA:+Bestill plausible-event-source=nav"
          >
            {t.nav.cta}
          </Link>
          <button
            className="nav-burger"
            onClick={toggleDrawer}
            aria-label={t.nav.menu}
            aria-expanded={open}
            aria-controls="nav-drawer"
          >
            {open ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>

      {/* Mobile drawer */}
      <div id="nav-drawer" className={`nav-drawer${open ? ' open' : ''}`}>
        <ul>
          {navLinks.map((l) => {
            if (!l.sub) {
              return (
                <li key={l.href}>
                  <Link href={site(l.href)} onClick={() => setOpen(false)}>
                    {l.label}
                  </Link>
                </li>
              );
            }
            // Samme undersider som nedtrekksmenyen på desktop. Gruppenavnet
            // åpner og lukker gruppen; oversikten får egen rad øverst.
            const expanded = drawerSub === l.href;
            const groupId = `nav-drawer-group-${l.href.slice(1)}`;
            const items = l.overview ? [{ href: l.href, label: l.overview }, ...l.sub] : l.sub;
            return (
              <li key={l.href} className={`nav-drawer-group${expanded ? ' open' : ''}`}>
                <button
                  type="button"
                  className="nav-drawer-toggle"
                  aria-expanded={expanded}
                  aria-controls={groupId}
                  onClick={() => setDrawerSub(expanded ? null : l.href)}
                >
                  {l.label}
                  <ChevronDown className="nav-drawer-caret" size={18} strokeWidth={2} aria-hidden="true" />
                </button>
                <ul id={groupId} className="nav-drawer-subs" hidden={!expanded}>
                  {items.map((s) => (
                    <li key={s.href}>
                      <Link href={site(s.href)} className="nav-drawer-sub" onClick={() => setOpen(false)}>
                        {s.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
          <li>
            <Link href={portalHref('/logg-inn')} className="nav-drawer-account" onClick={() => setOpen(false)}>
              <User size={17} strokeWidth={1.8} aria-hidden="true" />
              {t.account.navLabel}
            </Link>
          </li>
          <li>
            <Link
              href={site('/bestill')}
              className="nav-drawer-cta plausible-event-name=CTA:+Bestill plausible-event-source=meny"
              onClick={() => setOpen(false)}
            >
              {t.nav.drawerCta}
            </Link>
          </li>
        </ul>
        {!portalPage && (
          <div className="nav-lang nav-lang-mobile">{LANGS.map(langSwitch)}</div>
        )}
      </div>
      {open && <div className="nav-backdrop" onClick={() => setOpen(false)} />}
    </>
  );
}
