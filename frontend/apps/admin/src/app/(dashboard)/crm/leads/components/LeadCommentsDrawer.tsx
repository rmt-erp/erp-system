'use client';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { LeadDiscussionTab } from '../[id]/components/LeadDiscussionTab';
import type { AppUser } from '@/lib/api/leadsApi';

/**
 * Right-side drawer for a lead's full comment/discussion history, opened
 * from the Leads table's "⋯" menu ("Comments"). Replaces the old
 * QuickCommentDialog popup — instead of a bare textarea with no context,
 * this reuses LeadDiscussionTab (the same feed shown on the lead's detail
 * page) so the user can see the full history and add a new comment without
 * leaving the list view.
 */
export function LeadCommentsDrawer({
  open,
  onOpenChange,
  leadId,
  leadLabel,
  users,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string | null;
  /** Display name shown in the drawer subtitle, e.g. the lead's full name. */
  leadLabel?: string;
  users: AppUser[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle>Comments</SheetTitle>
          <SheetDescription>
            {leadLabel ? `Discussion history for ${leadLabel}` : 'Discussion history for this lead'}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="p-5">{leadId && <LeadDiscussionTab leadId={leadId} users={users} />}</div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}