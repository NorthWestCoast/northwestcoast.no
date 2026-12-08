import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import type { Lang } from './i18n';
import { FAQ_TAG } from './portal/tags';
import type { Database } from './supabase/database.types';
import { SUPABASE_ANON_KEY, SUPABASE_URL, noteSupabaseMissing, supabaseConfigured } from './supabase/config';

/**
 * Spørsmål og svar på nettsiden (/faq, forsiden, strukturert data og
 * llms-full.txt).
 *
 * Skrives i admin (/admin/faq) og ligger i faq_items. Leses uten cookies og
 * mellomlagres med taggen FAQ_TAG; admin kaller revalidateTag(FAQ_TAG) når
 * noe lagres. Databasen er eneste kilde: svarer den ikke, vises ingen
 * spørsmål.
 */

export const FAQ_CATEGORIES = ['product', 'certification', 'installation', 'delivery'] as const;
export type FaqCategory = (typeof FAQ_CATEGORIES)[number];
export const isFaqCategory = (value: string): value is FaqCategory =>
  (FAQ_CATEGORIES as readonly string[]).includes(value);

/** Ett spørsmål på ett språk. */
export type FaqEntry = { id: string; category: FaqCategory; q: string; a: string };

/** Så mange spørsmål vises på forsiden: de første i lista. */
export const FAQ_FRONT_PAGE = 4;

type Row = Pick<
  Database['public']['Tables']['faq_items']['Row'],
  'id' | 'category' | 'question_no' | 'answer_no' | 'question_en' | 'answer_en'
>;

function anonClient() {
  return createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }),
    },
  });
}

const cached = unstable_cache(
  async (): Promise<Row[]> => {
    if (!supabaseConfigured) throw new Error('Supabase er ikke konfigurert.');
    const { data, error } = await anonClient()
      .from('faq_items')
      .select('id, category, question_no, answer_no, question_en, answer_en')
      .eq('published', true)
      .order('sort_order')
      .order('created_at')
      .limit(200);
    if (error) throw new Error(`Kunne ikke lese spørsmålene: ${error.message}`);
    return data ?? [];
  },
  ['faq'],
  { tags: [FAQ_TAG], revalidate: 3600 },
);

const loadFaq = cache(async (): Promise<Row[]> => {
  if (!supabaseConfigured) {
    noteSupabaseMissing();
    return [];
  }
  try {
    return await cached();
  } catch (error) {
    console.error('[faq] Viser ingen spørsmål:', error instanceof Error ? error.message : error);
    return [];
  }
});

const filled = (value: string | null | undefined) => (value && value.trim() ? value.trim() : '');

/** Publiserte spørsmål i rekkefølge. Engelsk der det finnes, ellers norsk. */
export async function getFaq(lang: Lang): Promise<FaqEntry[]> {
  const rows = await loadFaq();
  return rows.map((row) => {
    const english = lang === 'en' && filled(row.question_en) && filled(row.answer_en);
    return {
      id: row.id,
      category: isFaqCategory(row.category) ? row.category : 'product',
      q: english ? filled(row.question_en) : filled(row.question_no),
      a: english ? filled(row.answer_en) : filled(row.answer_no),
    };
  });
}

/** Svaret som avsnitt: blank linje skiller avsnittene. */
export const answerParagraphs = (answer: string) =>
  answer.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);

/**
 * Lenker i svarene skrives som i Markdown: [Se vekttabellen](/produkter#vekt).
 * Interne lenker starter med «/» og får språkprefikset når de vises; ellers
 * godtas https:, mailto: og tel:. Alt annet blir stående som tekst.
 */
const LINK_RE = /\[([^\]\n]{1,160})\]\(((?:\/|https:\/\/|mailto:|tel:)[^)\s]{0,400})\)/g;

/** Én bit av et avsnitt: vanlig tekst, eller en lenke med teksten den skal vise. */
export type AnswerPart = { text: string; href?: string };

/** Deler et avsnitt i tekst og lenker. */
export function answerParts(paragraph: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let last = 0;
  for (const match of paragraph.matchAll(LINK_RE)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: paragraph.slice(last, index) });
    parts.push({ text: match[1], href: match[2] });
    last = index + match[0].length;
  }
  if (last < paragraph.length) parts.push({ text: paragraph.slice(last) });
  return parts;
}

/** Svaret uten lenkesyntaks, til søk og strukturert data. */
export const plainAnswer = (answer: string) => answer.replace(LINK_RE, '$1');

/** Interne lenker til filer (/dokumenter/manual.pdf). De har ikke språkprefiks. */
export const isFileHref = (href: string) => /^\/[^#?]*\.[a-z0-9]{2,4}$/i.test(href);

/**
 * Svaret med fulle adresser i lenkene, til llms-full.txt. `page` gir full
 * adresse til en side på riktig språk; filer får bare `origin` foran.
 */
export const answerWithAbsoluteLinks = (answer: string, page: (path: string) => string, origin: string) =>
  answer.replace(LINK_RE, (_all, label: string, href: string) => {
    if (!href.startsWith('/')) return `[${label}](${href})`;
    return `[${label}](${isFileHref(href) ? `${origin}${href}` : page(href)})`;
  });
