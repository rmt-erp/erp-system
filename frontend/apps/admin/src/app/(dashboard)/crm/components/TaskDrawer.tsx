'use client';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { AppUser } from '@/lib/api/leadsApi';
import { TasksPanel } from './TasksPanel';

/**
 * Right-side drawer opened from the Leads table's "⋯" menu → "New task".
 * Replaces the old TaskFormDialog popup: reuses TasksPanel as-is (same
 * "Add task" form + "All Tasks" with complete/cancel/reopen + "Filter
 * Tasks" sections as the Lead detail page's Tasks tab) — no modal.
 */
export function TaskDrawer({
  open,
  onOpenChange,
  leadId,
  leadLabel,
  users,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string | null;
  leadLabel?: string;
  users: AppUser[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle>Tasks</SheetTitle>
          <SheetDescription>
            {leadLabel ? `Existing tasks and new task form for ${leadLabel}` : 'Existing tasks and new task form'}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="p-5">
            {leadId && <TasksPanel entityType="lead" entityId={leadId} users={users} />}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}