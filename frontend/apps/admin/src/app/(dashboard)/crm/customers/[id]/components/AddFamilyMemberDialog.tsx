'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DatePickerInput } from '@/components/ui/date-picker-input';
import { useToast } from '@/hooks/use-toast';
import { customersApi } from '@/lib/api/customersApi';
import { CreateFamilyMemberPayload, CustomerFamilyMember } from '../../../../../types/customer';

const EMPTY: CreateFamilyMemberPayload = {
  firstName: '',
  lastName: '',
  relationship: '',
  dateOfBirth: '',
  passportNumber: '',
  passportExpiryDate: '',
};

export function AddFamilyMemberDialog({
  open,
  onOpenChange,
  customerId,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  onAdded: (member: CustomerFamilyMember) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<CreateFamilyMemberPayload>(EMPTY);
  const [saving, setSaving] = useState(false);

  const patch = (p: Partial<CreateFamilyMemberPayload>) => setForm((f) => ({ ...f, ...p }));

  const handleSave = async () => {
    if (!form.firstName.trim() || !form.lastName.trim()) {
      toast({ title: 'First and last name are required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const member = await customersApi.addFamilyMember(customerId, {
        ...form,
        relationship: form.relationship?.trim() || undefined,
        dateOfBirth: form.dateOfBirth || undefined,
        passportNumber: form.passportNumber?.trim() || undefined,
        passportExpiryDate: form.passportExpiryDate || undefined,
      });
      toast({ title: 'Family member added' });
      onAdded(member);
      setForm(EMPTY);
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: 'Failed to add family member', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add family member</DialogTitle>
          <DialogDescription>Travel companions linked to this customer's profile.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fm-first">First name *</Label>
              <Input id="fm-first" value={form.firstName} onChange={(e) => patch({ firstName: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fm-last">Last name *</Label>
              <Input id="fm-last" value={form.lastName} onChange={(e) => patch({ lastName: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fm-relation">Relationship</Label>
              <Input id="fm-relation" placeholder="Spouse, Child…" value={form.relationship} onChange={(e) => patch({ relationship: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Date of birth</Label>
              <DatePickerInput value={form.dateOfBirth ?? ''} onChange={(v) => patch({ dateOfBirth: v })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fm-passport">Passport number</Label>
              <Input id="fm-passport" value={form.passportNumber} onChange={(e) => patch({ passportNumber: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Passport expiry</Label>
              <DatePickerInput value={form.passportExpiryDate ?? ''} onChange={(v) => patch({ passportExpiryDate: v })} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Adding…' : 'Add member'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
