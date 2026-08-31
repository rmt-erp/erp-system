'use client';

import { useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PartyPicker, SelectedParty } from '@/components/party-picker';
import { LineItemsEditor } from './LineItemsEditor';
import { CreateQuotationPayload, QuotationItem } from '../../../../types/quotation';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'NPR', 'INR', 'AUD'];

export interface QuotationFormValue {
  party: SelectedParty | null;
  validFrom: string;
  validTill: string;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  currency: string;
  discountAmount: number;
  taxAmount: number;
  termsAndConditions: string;
  notes: string;
  items: QuotationItem[];
}

export function defaultQuotationForm(initial?: Partial<QuotationFormValue>): QuotationFormValue {
  return {
    party: null,
    validFrom: new Date().toISOString().slice(0, 10),
    validTill: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    adultsCount: 1,
    childrenCount: 0,
    infantsCount: 0,
    currency: 'USD',
    discountAmount: 0,
    taxAmount: 0,
    termsAndConditions: '',
    notes: '',
    items: [],
    ...initial,
  };
}

/**
 * Full quotation builder form: party (customer/lead) selection, validity
 * window, traveler counts, an editable line-item table, and a pricing
 * summary (subtotal − discount + tax = total). Used for both creating a
 * brand-new quotation and editing an existing one while it's still a Draft.
 */
export function QuotationForm({
  value,
  onChange,
  lockParty,
  disabled,
}: {
  value: QuotationFormValue;
  onChange: (value: QuotationFormValue) => void;
  /** True when the party was pre-set from a Customer/Lead detail page — don't allow changing it. */
  lockParty?: boolean;
  disabled?: boolean;
}) {
  const set = <K extends keyof QuotationFormValue>(key: K, v: QuotationFormValue[K]) =>
    onChange({ ...value, [key]: v });

  const subtotal = useMemo(
    () => value.items.reduce((sum, i) => sum + (Number(i.totalPrice) || 0), 0),
    [value.items],
  );
  const total = Math.max(0, subtotal - (Number(value.discountAmount) || 0) + (Number(value.taxAmount) || 0));

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <label className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Customer or lead</label>
        <PartyPicker value={value.party} onChange={(p) => set('party', p)} disabled={disabled || lockParty} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Valid from</label>
          <Input type="date" value={value.validFrom} onChange={(e) => set('validFrom', e.target.value)} disabled={disabled} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Valid till</label>
          <Input type="date" value={value.validTill} onChange={(e) => set('validTill', e.target.value)} disabled={disabled} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Currency</label>
          <Select value={value.currency} onValueChange={(v) => set('currency', v)} disabled={disabled}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:max-w-md">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Adults</label>
          <Input type="number" min={1} value={value.adultsCount} onChange={(e) => set('adultsCount', Number(e.target.value))} disabled={disabled} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Children</label>
          <Input type="number" min={0} value={value.childrenCount} onChange={(e) => set('childrenCount', Number(e.target.value))} disabled={disabled} />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Infants</label>
          <Input type="number" min={0} value={value.infantsCount} onChange={(e) => set('infantsCount', Number(e.target.value))} disabled={disabled} />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Line items</label>
        <LineItemsEditor items={value.items} onChange={(items) => set('items', items)} currency={value.currency} disabled={disabled} />
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Terms &amp; conditions</label>
            <Textarea rows={3} value={value.termsAndConditions} onChange={(e) => set('termsAndConditions', e.target.value)} disabled={disabled} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Internal notes</label>
            <Textarea rows={3} value={value.notes} onChange={(e) => set('notes', e.target.value)} disabled={disabled} />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="font-medium text-foreground">
              {subtotal.toLocaleString(undefined, { style: 'currency', currency: value.currency })}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Discount</span>
            <Input
              type="number"
              min={0}
              step="0.01"
              className="h-8 w-32 text-right"
              value={value.discountAmount}
              onChange={(e) => set('discountAmount', Number(e.target.value))}
              disabled={disabled}
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Tax</span>
            <Input
              type="number"
              min={0}
              step="0.01"
              className="h-8 w-32 text-right"
              value={value.taxAmount}
              onChange={(e) => set('taxAmount', Number(e.target.value))}
              disabled={disabled}
            />
          </div>
          <div className="flex items-center justify-between border-t border-border/70 pt-2 text-base">
            <span className="font-semibold text-foreground">Total</span>
            <span className="font-bold text-foreground">
              {total.toLocaleString(undefined, { style: 'currency', currency: value.currency })}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function toCreatePayload(value: QuotationFormValue): CreateQuotationPayload {
  const subtotal = value.items.reduce((sum, i) => sum + (Number(i.totalPrice) || 0), 0);
  const total = Math.max(0, subtotal - (Number(value.discountAmount) || 0) + (Number(value.taxAmount) || 0));
  return {
    customerId: value.party?.type === 'customer' ? value.party.id : undefined,
    leadId: value.party?.type === 'lead' ? value.party.id : undefined,
    validFrom: value.validFrom,
    validTill: value.validTill,
    adultsCount: value.adultsCount,
    childrenCount: value.childrenCount,
    infantsCount: value.infantsCount,
    baseAmount: subtotal,
    discountAmount: value.discountAmount,
    taxAmount: value.taxAmount,
    totalAmount: total,
    currency: value.currency,
    termsAndConditions: value.termsAndConditions || undefined,
    notes: value.notes || undefined,
    items: value.items.map(({ id, quotationId, sequence, ...rest }) => rest),
  };
}