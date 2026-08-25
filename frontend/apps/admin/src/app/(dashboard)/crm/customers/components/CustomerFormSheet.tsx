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
import { useToast } from '@/hooks/use-toast';
import { Customer, CreateCustomerPayload, UpdateCustomerPayload } from '../../../../types/customer';
import { customersApi } from '@/lib/api/customersApi';

const EMPTY_FORM: CreateCustomerPayload = {
  title: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  alternatePhone: '',
  dateOfBirth: '',
  nationality: '',
  addressLine1: '',
  city: '',
  state: '',
  country: '',
  postalCode: '',
  passportNumber: '',
  passportExpiryDate: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  notes: '',
};

export function CustomerFormSheet({
  open,
  onOpenChange,
  customer,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an existing customer; absent when creating a new one. */
  customer: Customer | null;
  onSaved: (customer: Customer) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<CreateCustomerPayload>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (customer) {
      setForm({
        title: customer.title ?? '',
        firstName: customer.firstName,
        lastName: customer.lastName,
        email: customer.email,
        phone: customer.phone,
        alternatePhone: customer.alternatePhone ?? '',
        dateOfBirth: customer.dateOfBirth ?? '',
        nationality: customer.nationality ?? '',
        addressLine1: customer.addressLine1 ?? '',
        city: customer.city ?? '',
        state: customer.state ?? '',
        country: customer.country ?? '',
        postalCode: customer.postalCode ?? '',
        passportNumber: customer.passportNumber ?? '',
        passportExpiryDate: customer.passportExpiryDate ?? '',
        emergencyContactName: customer.emergencyContactName ?? '',
        emergencyContactPhone: customer.emergencyContactPhone ?? '',
        notes: customer.notes ?? '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, customer]);

  const patch = (p: Partial<CreateCustomerPayload>) => setForm((f) => ({ ...f, ...p }));

  const handleSave = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) {
      toast({ title: 'First and last name are required', variant: 'destructive' });
      return;
    }
    if (!form.email.trim() || !form.phone.trim()) {
      toast({ title: 'Email and phone are required', variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const payload: CreateCustomerPayload | UpdateCustomerPayload = {
        ...form,
        title: form.title?.trim() || undefined,
        alternatePhone: form.alternatePhone?.trim() || undefined,
        dateOfBirth: form.dateOfBirth || undefined,
        nationality: form.nationality?.trim() || undefined,
        addressLine1: form.addressLine1?.trim() || undefined,
        city: form.city?.trim() || undefined,
        state: form.state?.trim() || undefined,
        country: form.country?.trim() || undefined,
        postalCode: form.postalCode?.trim() || undefined,
        passportNumber: form.passportNumber?.trim() || undefined,
        passportExpiryDate: form.passportExpiryDate || undefined,
        emergencyContactName: form.emergencyContactName?.trim() || undefined,
        emergencyContactPhone: form.emergencyContactPhone?.trim() || undefined,
        notes: form.notes?.trim() || undefined,
      };

      const saved = customer
        ? await customersApi.update(customer.id, payload)
        : await customersApi.create(payload as CreateCustomerPayload);

      toast({
        title: customer ? 'Customer updated' : 'Customer created',
        description: `${saved.firstName} ${saved.lastName}`.trim(),
      });
      onSaved(saved);
      onOpenChange(false);
    } catch (e: any) {
      toast({
        title: customer ? 'Failed to update customer' : 'Failed to create customer',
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
          <SheetTitle>{customer ? 'Edit Customer' : 'New Customer'}</SheetTitle>
          <SheetDescription>
            {customer ? `Update details for ${customer.customerNumber}.` : 'Create a customer profile directly (most customers convert from a Lead instead).'}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-4">
          {/* Contact */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Contact</p>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="title">Title</Label>
                <Input id="title" placeholder="Mr / Ms" value={form.title} onChange={(e) => patch({ title: e.target.value })} />
              </div>
              <div className="col-span-1 space-y-1.5">
                <Label htmlFor="firstName">First name *</Label>
                <Input id="firstName" value={form.firstName} onChange={(e) => patch({ firstName: e.target.value })} />
              </div>
              <div className="col-span-1 space-y-1.5">
                <Label htmlFor="lastName">Last name *</Label>
                <Input id="lastName" value={form.lastName} onChange={(e) => patch({ lastName: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email *</Label>
                <Input id="email" type="email" value={form.email} onChange={(e) => patch({ email: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone *</Label>
                <Input id="phone" value={form.phone} onChange={(e) => patch({ phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="altPhone">Alternate phone</Label>
                <Input id="altPhone" value={form.alternatePhone} onChange={(e) => patch({ alternatePhone: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Date of birth</Label>
                <DatePickerInput value={form.dateOfBirth ?? ''} onChange={(v) => patch({ dateOfBirth: v })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nationality">Nationality</Label>
              <Input id="nationality" value={form.nationality} onChange={(e) => patch({ nationality: e.target.value })} />
            </div>
          </div>

          {/* Address */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Address</p>
            <div className="space-y-1.5">
              <Label htmlFor="addressLine1">Address</Label>
              <Input id="addressLine1" value={form.addressLine1} onChange={(e) => patch({ addressLine1: e.target.value })} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <Input id="city" value={form.city} onChange={(e) => patch({ city: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="state">State</Label>
                <Input id="state" value={form.state} onChange={(e) => patch({ state: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="country">Country</Label>
                <Input id="country" value={form.country} onChange={(e) => patch({ country: e.target.value })} />
              </div>
            </div>
          </div>

          {/* Passport */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Passport</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="passportNumber">Passport number</Label>
                <Input id="passportNumber" value={form.passportNumber} onChange={(e) => patch({ passportNumber: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Passport expiry</Label>
                <DatePickerInput value={form.passportExpiryDate ?? ''} onChange={(v) => patch({ passportExpiryDate: v })} />
              </div>
            </div>
          </div>

          {/* Emergency contact */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Emergency Contact</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="emergencyContactName">Name</Label>
                <Input id="emergencyContactName" value={form.emergencyContactName} onChange={(e) => patch({ emergencyContactName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="emergencyContactPhone">Phone</Label>
                <Input id="emergencyContactPhone" value={form.emergencyContactPhone} onChange={(e) => patch({ emergencyContactPhone: e.target.value })} />
              </div>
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
            {saving ? 'Saving…' : customer ? 'Save changes' : 'Create customer'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
