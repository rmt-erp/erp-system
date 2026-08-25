'use client';

import { useState } from 'react';
import { UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/can';
import { formatDateForDisplay } from '@/lib/date-format';
import { CustomerFamilyMember } from '../../../../../types/customer';
import { AddFamilyMemberDialog } from './AddFamilyMemberDialog';

export function FamilyTab({
  customerId,
  familyMembers,
  onChanged,
}: {
  customerId: string;
  familyMembers: CustomerFamilyMember[];
  onChanged: (member: CustomerFamilyMember) => void;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Family &amp; Travel Companions</h3>
          <p className="text-xs text-muted-foreground">People who typically travel with this customer.</p>
        </div>
        <Can permission="crm.customers.edit">
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Add member
          </Button>
        </Can>
      </div>

      {familyMembers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <Users className="h-8 w-8 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium text-foreground">No family members yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Add a spouse, child, or travel companion to this profile.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {familyMembers.map((member) => (
            <div key={member.id} className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  {member.firstName?.[0]?.toUpperCase()}
                  {member.lastName?.[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {member.firstName} {member.lastName}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{member.relationship || 'Companion'}</p>
                </div>
              </div>
              <div className="mt-3 space-y-1 text-[11px] text-muted-foreground">
                {member.dateOfBirth && <p>DOB: {formatDateForDisplay(member.dateOfBirth)}</p>}
                {member.passportNumber && <p>Passport: {member.passportNumber}</p>}
                {member.passportExpiry && <p>Expires: {formatDateForDisplay(member.passportExpiry)}</p>}
                {member.phone && <p>{member.phone}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      <AddFamilyMemberDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        customerId={customerId}
        onAdded={onChanged}
      />
    </div>
  );
}
