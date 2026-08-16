'use client';

import { useEffect, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  Lead,
  LeadSource,
  LEAD_SOURCE_META,
  CreateLeadPayload,
  UpdateLeadPayload,
} from '../../../../types/lead';
import { leadsApi } from '@/lib/api/leadsApi';

const EMPTY_FORM: CreateLeadPayload = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  alternatePhone: '' as any,
  source: LeadSource.WEBSITE,
  destination: '',
  packageInterest: '',
  travelDateFrom: '',
  travelDateTo: '',
  adultsCount: 1,
  childrenCount: 0,
  infantsCount: 0,
  budgetMin: undefined,
  budgetMax: undefined,
  currency: 'USD',
  specialRequirements: '',
  notes: '',
};

export function LeadFormSheet({
  open,
  onOpenChange,
  lead,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an existing lead; absent when creating a new one. */
  lead: Lead | null;
  onSaved: (lead: Lead) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<CreateLeadPayload>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (lead) {
      setForm({
        firstName: lead.firstName,
        lastName: lead.lastName ?? '',
        email: lead.email ?? '',
        phone: lead.phone ?? '',
        alternatePhone: lead.alternatePhone ?? '',
        source: lead.source,
        destination: lead.destination ?? '',
        packageInterest: lead.packageInterest ?? '',
        travelDateFrom: lead.travelDateFrom ?? '',
        travelDateTo: lead.travelDateTo ?? '',
        adultsCount: lead.adultsCount ?? 1,
        childrenCount: lead.childrenCount ?? 0,
        infantsCount: lead.infantsCount ?? 0,
        budgetMin: lead.budgetMin ?? undefined,
        budgetMax: lead.budgetMax ?? undefined,
        currency: lead.currency ?? 'USD',
        specialRequirements: lead.specialRequirements ?? '',
        notes: lead.notes ?? '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, lead]);

  const patch = (p: Partial<CreateLeadPayload>) => setForm((f) => ({ ...f, ...p }));

  const handleSave = async () => {
    if (!form.firstName.trim()) {
      toast({ title: 'First name is required', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const payload: CreateLeadPayload | UpdateLeadPayload = {
        ...form,
        email: form.email?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
        alternatePhone: (form as any).alternatePhone?.trim() || undefined,
        lastName: form.lastName?.trim() || undefined,
        destination: form.destination?.trim() || undefined,
        packageInterest: form.packageInterest?.trim() || undefined,
        travelDateFrom: form.travelDateFrom || undefined,
        travelDateTo: form.travelDateTo || undefined,
        specialRequirements: form.specialRequirements?.trim() || undefined,
        notes: form.notes?.trim() || undefined,
        budgetMin: form.budgetMin || undefined,
        budgetMax: form.budgetMax || undefined,
      };

      const saved = lead
        ? await leadsApi.update(lead.id, payload)
        : await leadsApi.create(payload as CreateLeadPayload);

      toast({ title: lead ? 'Lead updated' : 'Lead created', description: `${saved.firstName} ${saved.lastName ?? ''}`.trim() });
      onSaved(saved);
      onOpenChange(false);
    } catch (e: any) {
      toast({
        title: lead ? 'Failed to update lead' : 'Failed to create lead',
        description: e?.response?.data?.message || e?.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{lead ? 'Edit Lead' : 'New Lead'}</SheetTitle>
          <SheetDescription>
            {lead ? `Update details for ${lead.leadNumber}.` : 'Capture a new travel inquiry as a lead.'}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-4">
          {/* Contact */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Contact</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="firstName">First name *</Label>
                <Input id="firstName" value={form.firstName} onChange={(e) => patch({ firstName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lastName">Last name</Label>
                <Input id="lastName" value={form.lastName} onChange={(e) => patch({ lastName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => patch({ email: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" value={form.phone} onChange={(e) => patch({ phone: e.target.value })} />
              </div>
            </div>
            {/* <div className="space-y-1.5">
              <Label htmlFor="altPhone">Alternate phone</Label>
              <Input
                id="altPhone"
                value={(form as any).alternatePhone ?? ''}
                onChange={(e) => patch({ alternatePhone: e.target.value } as any)}
              />
            </div> */}
          </div>

          {/* Classification */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Classification</p>
            <div className="space-y-1.5">
              <Label>Lead source</Label>
              <Select value={form.source} onValueChange={(v) => patch({ source: v as LeadSource })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.values(LeadSource).map((s) => (
                    <SelectItem key={s} value={s}>{LEAD_SOURCE_META[s].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Travel inquiry */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Travel Inquiry</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="destination">Destination</Label>
                <Input id="destination" value={form.destination} onChange={(e) => patch({ destination: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="package">Package interest</Label>
                <Input id="package" value={form.packageInterest} onChange={(e) => patch({ packageInterest: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Travel from</Label>
                <DatePickerInput value={form.travelDateFrom ?? ''} onChange={(v) => patch({ travelDateFrom: v })} />
              </div>
              <div className="space-y-1.5">
                <Label>Travel to</Label>
                <DatePickerInput value={form.travelDateTo ?? ''} onChange={(v) => patch({ travelDateTo: v })} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="adults">Adults</Label>
                <Input
                  id="adults"
                  type="number"
                  min={1}
                  value={form.adultsCount ?? 1}
                  onChange={(e) => patch({ adultsCount: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="children">Children</Label>
                <Input
                  id="children"
                  type="number"
                  min={0}
                  value={form.childrenCount ?? 0}
                  onChange={(e) => patch({ childrenCount: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="infants">Infants</Label>
                <Input
                  id="infants"
                  type="number"
                  min={0}
                  value={form.infantsCount ?? 0}
                  onChange={(e) => patch({ infantsCount: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="budgetMin">Budget min</Label>
                <Input
                  id="budgetMin"
                  type="number"
                  value={form.budgetMin ?? ''}
                  onChange={(e) => patch({ budgetMin: e.target.value ? Number(e.target.value) : undefined })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="budgetMax">Budget max</Label>
                <Input
                  id="budgetMax"
                  type="number"
                  value={form.budgetMax ?? ''}
                  onChange={(e) => patch({ budgetMax: e.target.value ? Number(e.target.value) : undefined })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="currency">Currency</Label>
                <Input id="currency" value={form.currency} onChange={(e) => patch({ currency: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="specialRequirements">Special requirements</Label>
              <Textarea
                id="specialRequirements"
                rows={2}
                value={form.specialRequirements}
                onChange={(e) => patch({ specialRequirements: e.target.value })}
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5 border-t border-border/70 pt-4">
            <Label htmlFor="notes">Internal notes</Label>
            <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </div>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : lead ? 'Save changes' : 'Create lead'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}