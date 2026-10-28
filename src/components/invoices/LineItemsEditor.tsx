'use client';

import { formatINRFixed } from '@/lib/money';
import { Button } from '../ui/Button';

export interface ItemDraft {
  key: string;
  name: string;
  description: string;
  qty: string;
  rate: string;
}

interface Props {
  items: ItemDraft[];
  lineAmounts: number[] | null;
  errors: Record<string, string>;
  onChange: (items: ItemDraft[]) => void;
}

export const newItem = (): ItemDraft => ({ key: crypto.randomUUID(), name: '', description: '', qty: '1', rate: '' });

export function LineItemsEditor({ items, lineAmounts, errors, onChange }: Props) {
  const update = (index: number, patch: Partial<ItemDraft>) => onChange(items.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  return (
    <div className="stack-sm">
      {items.map((item, i) => (
        <div key={item.key} className="card" style={{ padding: 14, background: 'var(--card-2)' }}>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <div className="field" style={{ gridColumn: 'span 2' }}>
              <label htmlFor={`item-name-${i}`}>Item</label>
              <input id={`item-name-${i}`} className="input" value={item.name} onChange={(e) => update(i, { name: e.target.value })} placeholder="Website design" maxLength={300} aria-invalid={!!errors[`items.${i}.name`]} />
              {errors[`items.${i}.name`] ? <span className="field-error">{errors[`items.${i}.name`]}</span> : null}
            </div>
            <div className="field">
              <label htmlFor={`item-qty-${i}`}>Qty</label>
              <input id={`item-qty-${i}`} className="input" inputMode="decimal" value={item.qty} onChange={(e) => update(i, { qty: e.target.value })} />
              {errors[`items.${i}.qty`] ? <span className="field-error">{errors[`items.${i}.qty`]}</span> : null}
            </div>
            <div className="field">
              <label htmlFor={`item-rate-${i}`}>Rate (₹)</label>
              <input id={`item-rate-${i}`} className="input" inputMode="decimal" value={item.rate} onChange={(e) => update(i, { rate: e.target.value })} placeholder="0" />
              {errors[`items.${i}.rate`] ? <span className="field-error">{errors[`items.${i}.rate`]}</span> : null}
            </div>
            <div className="field">
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>Amount</span>
              <div className="num" style={{ minHeight: 42, display: 'flex', alignItems: 'center' }}>{lineAmounts?.[i] !== undefined ? formatINRFixed(lineAmounts[i] as number) : '—'}</div>
            </div>
          </div>
          <div className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: 1, minWidth: 200 }}>
              <label htmlFor={`item-desc-${i}`}>Description (optional)</label>
              <input id={`item-desc-${i}`} className="input" value={item.description} onChange={(e) => update(i, { description: e.target.value })} maxLength={1000} />
            </div>
            <Button small variant="danger" disabled={items.length === 1} onClick={() => onChange(items.filter((_, n) => n !== i))} aria-label={`Remove item ${i + 1}`}>Remove</Button>
          </div>
        </div>
      ))}
      <div><Button small onClick={() => onChange([...items, newItem()])}>＋ Add item</Button></div>
      {errors.items ? <span className="field-error">{errors.items}</span> : null}
    </div>
  );
}
