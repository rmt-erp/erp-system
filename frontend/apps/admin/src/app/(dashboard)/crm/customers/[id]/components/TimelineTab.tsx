'use client';

// Thin wrapper kept so `crm/customers/[id]/page.tsx` doesn't need to change —
// the actual timeline UI now lives in the shared TimelineFeed component so it
// can be reused from the Lead detail sheet too (see LeadDetailSheet.tsx).
import { TimelineFeed } from '../../../components/TImeLIneFeed';

export function TimelineTab({ customerId }: { customerId: string }) {
  return <TimelineFeed entityType="customer" entityId={customerId} />;
}