'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { ActionResult } from '@/lib/portal/forms';
import { MAX_LABEL, MAX_SPECS, MAX_VALUE, fmtDimensions, fmtWeight, type SpecRow } from '@/lib/datasheet';

type Row = { key: number; label: string; value: string; labelEn: string; valueEn: string };

type Initial = {
  heightMm: number | null;
  widthMm: number | null;
  depthMm: number | null;
  weightKg: number | null;
  specs: SpecRow[];
};

/** Det skjemaet sender, slik serveren tolker det: tomt = null, komma = punktum. */
const asMm = (value: string) => (/^\d{1,5}$/.test(value.trim()) ? Number(value.trim()) : null);
const asKg = (value: string) => {
  const v = value.trim().replace(',', '.');
  return /^\d{1,5}(\.\d)?$/.test(v) && Number(v) > 0 ? Number(v) : null;
};
const weightText = (kg: number | null) => (kg === null ? '' : kg.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));

let nextKey = 0;
const toRow = (spec?: SpecRow): Row => ({
  key: nextKey++,
  label: spec?.label ?? '',
  value: spec?.value ?? '',
  labelEn: spec?.labelEn ?? '',
  valueEn: spec?.valueEn ?? '',
});

type FixedRow = { label: string; value: string; mono?: boolean };

/**
 * Databladet for ett produkt i /admin/produkter: mål og vekt, linjer som kan
 * legges til, flyttes og fjernes, og en forhåndsvisning av tabellen slik den
 * står på nettsiden. Feltnavnene er de saveDatasheet() leser.
 */
export default function DatasheetEditor({
  productId,
  before,
  common = [],
  after,
  dimensionsLabel,
  dimensionsHint,
  initial,
  action,
}: {
  productId: string;
  /** Faste linjer før mål og vekt i forhåndsvisningen (produktnummer, lengde …). */
  before: FixedRow[];
  /** Linjer som står på alle produkter av samme slag, og som ikke redigeres her. */
  common?: FixedRow[];
  /** Faste linjer til slutt (skap, pris). */
  after: FixedRow[];
  dimensionsLabel: string;
  dimensionsHint: string;
  initial: Initial;
  action: (formData: FormData) => Promise<ActionResult>;
}) {
  const [height, setHeight] = useState(initial.heightMm?.toString() ?? '');
  const [width, setWidth] = useState(initial.widthMm?.toString() ?? '');
  const [depth, setDepth] = useState(initial.depthMm?.toString() ?? '');
  const [weight, setWeight] = useState(weightText(initial.weightKg));
  const [rows, setRows] = useState<Row[]>(() => (initial.specs.length ? initial.specs.map(toRow) : [toRow()]));
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  // Lista over produkter laster en ny side: advar før ulagrede endringer går tapt.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setDirty(true);
    setState(null);
  };

  const updateRow = (key: number, patch: Partial<Row>) =>
    change(setRows)(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    change(setRows)(next);
  };
  const remove = (key: number) => {
    const next = rows.filter((row) => row.key !== key);
    change(setRows)(next.length ? next : [toRow()]);
  };

  const preview = useMemo(() => {
    const dims = fmtDimensions({ heightMm: asMm(height), widthMm: asMm(width), depthMm: asMm(depth) });
    return {
      dims,
      partialDims: !dims && [height, width, depth].some((v) => v.trim()),
      weight: fmtWeight(asKg(weight)),
      specs: rows.filter((row) => row.label.trim() && row.value.trim()),
    };
  }, [height, width, depth, weight, rows]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await action(formData);
      if (!result) return;
      setState(result);
      if (result.ok) setDirty(false);
    });
  }

  const soon = <span className="ds-soon">Kommer snart</span>;

  return (
    <form onSubmit={submit} className="ds-editor">
      <input type="hidden" name="product_id" value={productId} />

      <div className="ds-fields">
        <fieldset className="ds-section">
          <legend>Mål og vekt</legend>
          <div className="ds-measures">
            {([
              ['height_mm', 'Høyde', height, setHeight, 'mm', 'numeric'],
              ['width_mm', 'Bredde', width, setWidth, 'mm', 'numeric'],
              ['depth_mm', 'Dybde', depth, setDepth, 'mm', 'numeric'],
              ['weight_kg', 'Vekt', weight, setWeight, 'kg', 'decimal'],
            ] as const).map(([name, label, value, set, unit, mode]) => (
              <label key={name} className="ds-measure">
                <span className="ds-measure-label">{label}</span>
                <span className="ds-unit-input">
                  <input
                    className="pt-input"
                    name={name}
                    value={value}
                    onChange={(e) => change(set)(e.target.value)}
                    inputMode={mode}
                    maxLength={mode === 'numeric' ? 6 : 8}
                    autoComplete="off"
                  />
                  <span aria-hidden="true">{unit}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="pt-hint">{dimensionsHint} Hele millimeter. Fyll inn alle tre, eller la dem stå tomme.</p>
        </fieldset>

        <fieldset className="ds-section">
          <legend>Øvrige data</legend>
          <ol className="ds-rows">
            {rows.map((row, index) => (
              <li key={row.key} className="ds-row">
                <span className="ds-row-num" aria-hidden="true">{index + 1}</span>
                <div className="ds-row-fields">
                  <input
                    className="pt-input"
                    name={`s:${index}:label`}
                    value={row.label}
                    onChange={(e) => updateRow(row.key, { label: e.target.value })}
                    maxLength={MAX_LABEL}
                    placeholder="Betegnelse, f.eks. Materiale"
                    aria-label={`Betegnelse, linje ${index + 1}`}
                  />
                  <input
                    className="pt-input"
                    name={`s:${index}:value`}
                    value={row.value}
                    onChange={(e) => updateRow(row.key, { value: e.target.value })}
                    maxLength={MAX_VALUE}
                    placeholder="Verdi, f.eks. Aluminium"
                    aria-label={`Verdi, linje ${index + 1}`}
                  />
                  <input
                    className="pt-input ds-en"
                    name={`s:${index}:label_en`}
                    value={row.labelEn}
                    onChange={(e) => updateRow(row.key, { labelEn: e.target.value })}
                    maxLength={MAX_LABEL}
                    placeholder="Engelsk betegnelse (valgfritt)"
                    aria-label={`Engelsk betegnelse, linje ${index + 1}`}
                  />
                  <input
                    className="pt-input ds-en"
                    name={`s:${index}:value_en`}
                    value={row.valueEn}
                    onChange={(e) => updateRow(row.key, { valueEn: e.target.value })}
                    maxLength={MAX_VALUE}
                    placeholder="Engelsk verdi (valgfritt)"
                    aria-label={`Engelsk verdi, linje ${index + 1}`}
                  />
                </div>
                <div className="ds-row-tools">
                  <button type="button" className="ds-icon" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Flytt linje ${index + 1} opp`} title="Flytt opp">
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className="ds-icon" onClick={() => move(index, 1)} disabled={index === rows.length - 1} aria-label={`Flytt linje ${index + 1} ned`} title="Flytt ned">
                    <ArrowDown size={15} />
                  </button>
                  <button type="button" className="ds-icon ds-icon-remove" onClick={() => remove(row.key)} aria-label={`Fjern linje ${index + 1}`} title="Fjern">
                    <X size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="pt-btn pt-btn-ghost pt-btn-sm"
            onClick={() => change(setRows)([...rows, toRow()])}
            disabled={rows.length >= MAX_SPECS}
          >
            <Plus size={15} aria-hidden="true" /> Legg til linje
          </button>
          <p className="pt-hint">
            Linjene vises i denne rekkefølgen under mål og vekt{common.length ? ' og de faste linjene' : ''}. Står de
            engelske feltene tomme, vises den norske teksten på den engelske siden.
          </p>
        </fieldset>
      </div>

      <aside className="ds-preview" aria-label="Forhåndsvisning" lang="nb">
        <p className="ds-preview-label">Slik vises det på nettsiden</p>
        <table className="ds-preview-table">
          <tbody>
            {before.map((row) => (
              <tr key={row.label}><th scope="row">{row.label}</th><td className={row.mono ? 'ds-mono' : undefined}>{row.value}</td></tr>
            ))}
            <tr>
              <th scope="row">{dimensionsLabel}</th>
              <td>{preview.dims ?? (preview.partialDims ? <span className="ds-warn">Mangler et mål</span> : soon)}</td>
            </tr>
            <tr><th scope="row">Vekt</th><td>{preview.weight ?? soon}</td></tr>
            {common.map((row) => (
              <tr key={row.label} className="ds-fixed" title="Står likt på alle leiderne"><th scope="row">{row.label}</th><td>{row.value}</td></tr>
            ))}
            {preview.specs.map((row) => (
              <tr key={row.key}><th scope="row">{row.label}</th><td>{row.value}</td></tr>
            ))}
            {after.map((row) => (
              <tr key={row.label}><th scope="row">{row.label}</th><td>{row.value}</td></tr>
            ))}
          </tbody>
        </table>
      </aside>

      <div className="ds-foot">
        <button type="submit" className="pt-btn" disabled={pending}>
          {pending ? 'Lagrer…' : 'Lagre databladet'}
        </button>
        {state ? (
          <span className="pt-msg" data-ok={state.ok} role={state.ok ? 'status' : 'alert'}>
            {state.ok ? state.message : state.error}
          </span>
        ) : (
          dirty && <span className="ds-dirty">Ulagrede endringer</span>
        )}
      </div>
    </form>
  );
}
