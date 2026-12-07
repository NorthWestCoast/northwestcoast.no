'use client';

import Link from 'next/link';
import { useLang } from '@/components/lang-provider';
import { localePath } from '@/lib/i18n';
import { answerParagraphs, answerParts, isFileHref } from '@/lib/faq';

/** «/produkter#vekt» → «/en/produkter#vekt»; ankeret holdes utenfor språkprefikset. */
function localHref(lang: 'no' | 'en', href: string) {
  const [path, hash] = href.split('#');
  return `${localePath(lang, path || '/')}${hash ? `#${hash}` : ''}`;
}

/**
 * Svaret på ett spørsmål: avsnitt med lenkene fra admin
 * ([tekst](/sti), se lib/faq.ts). Interne lenker følger språket på siden.
 */
export default function FaqAnswer({ answer }: { answer: string }) {
  const lang = useLang();

  return answerParagraphs(answer).map((paragraph, index) => (
    <p className="fa" key={index}>
      {answerParts(paragraph).map((part, i) => {
        if (!part.href) return part.text;
        // Filer (/dokumenter/argostep-manual.pdf) finnes bare én gang, uten språkprefiks.
        if (isFileHref(part.href)) {
          return (
            <a key={i} href={part.href} className="fa-link" target="_blank" rel="noopener">
              {part.text}
            </a>
          );
        }
        if (part.href.startsWith('/')) {
          return (
            <Link key={i} href={localHref(lang, part.href)} className="fa-link">
              {part.text}
            </Link>
          );
        }
        const external = part.href.startsWith('https://');
        return (
          <a
            key={i}
            href={part.href}
            className="fa-link"
            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          >
            {part.text}
          </a>
        );
      })}
    </p>
  ));
}
