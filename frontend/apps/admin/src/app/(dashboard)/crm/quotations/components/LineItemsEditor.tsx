'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { QuotationItem, QUOTATION_ITEM_TYPES } from '../../../../types/quotation';

function emptyItem(): QuotationItem {
  return { itemType: QUOTATION_ITEM_TYPES[0], description: '', quantity: 1, unitPrice: 0, totalPrice: 0 };
}

/**
 * Editable line-item table for the quotation builder. Quantity × unit price
 * auto-computes the line total; the parent form sums these into baseAmount.
 */
export function LineItemsEditor({
  items,
  onChange,
  currency,
  disabled,
}: {
  items: QuotationItem[];
  onChange: (items: QuotationItem[]) => void;
  currency: string;
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<QuotationItem>) => {
    const next = items.map((it, i) => {
      if (i !== index) return it;
      const merged = { ...it, ...patch };
      merged.totalPrice = Number((Number(merged.quantity) || 0) * (Number(merged.unitPrice) || 0));
      return merged;
    });
    onChange(next);
  };

  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));
  const add = () => onChange([...items, emptyItem()]);

  const total = items.reduce((sum, i) => sum + (Number(i.totalPrice) || 0), 0);

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border/80">
        <div className="hidden grid-cols-[140px_1fr_80px_120px_120px_36px] gap-2 border-b border-border/70 bg-muted/40 px-3 py-2 text-[11px] font-semibold text-muted-foreground sm:grid">
          <span>Type</span>
          <span>Description</span>
          <span>Qty</span>
          <span>Unit price</span>
          <span>Total</span>
          <span />
        </div>
        {items.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No line items yet.</p>
        )}
        {items.map((item, i) => (
          <div
            key={item.id ?? i}
            className="grid grid-cols-2 gap-2 border-b border-border/60 px-3 py-2.5 last:border-b-0 sm:grid-cols-[140px_1fr_80px_120px_120px_36px] sm:items-center"
          >
            <Select value={item.itemType} onValueChange={(v) => update(i, { itemType: v })} disabled={disabled}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUOTATION_ITEM_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder="Description"
              value={item.description}
              onChange={(e) => update(i, { description: e.target.value })}
              disabled={disabled}
              className="h-8 text-sm"
            />
            <Input
              type="number"
              min={1}
              value={item.quantity}
              onChange={(e) => update(i, { quantity: Number(e.target.value) })}
              disabled={disabled}
              className="h-8 text-sm"
            />
            <Input
              type="number"
              min={0}
              step="0.01"
              value={item.unitPrice}
              onChange={(e) => update(i, { unitPrice: Number(e.target.value) })}
              disabled={disabled}
              className="h-8 text-sm"
            />
            <p className="text-sm font-medium text-foreground">
              {Number(item.totalPrice || 0).toLocaleString(undefined, { style: 'currency', currency })}
            </p>
            {!disabled && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-red-600" onClick={() => remove(i)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>

      {!disabled && (
        <Button variant="outline" size="sm" onClick={add}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add line item
        </Button>
      )}

      <div className="flex justify-end border-t border-border/70 pt-2 text-sm">
        <span className="text-muted-foreground">Items subtotal:&nbsp;</span>
        <span className="font-semibold text-foreground">
          {total.toLocaleString(undefined, { style: 'currency', currency })}
        </span>
      </div>
    </div>
  );
}