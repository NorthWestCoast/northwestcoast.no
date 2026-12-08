'use client';

import { Printer } from 'lucide-react';

/** Åpner nettleserens utskrift, der man også kan lagre siden som PDF. */
export default function PrintButton({ label, className = 'btn-ghost' }: { label: string; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.print()}>
      <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
      {label}
    </button>
  );
}
