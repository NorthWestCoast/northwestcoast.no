'use client';

import { useEffect } from 'react';

/**
 * Ruller det valgte elementet (aria-current) inn i en vannrett liste som kan
 * sveipes, slik at det valgte produktet synes på mobil. Gjør ingenting når
 * lista ikke ruller.
 */
export default function ScrollCurrent({ selector }: { selector: string }) {
  useEffect(() => {
    const list = document.querySelector<HTMLElement>(selector);
    const current = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    const box = list.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    list.scrollLeft += item.left - box.left - (box.width - item.width) / 2;
  }, [selector]);
  return null;
}
