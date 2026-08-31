'use client';

import { TimelineFeed } from '../../../../crm/components/TImeLIneFeed';

export function TimelineTab({ agentId }: { agentId: string }) {
  return <TimelineFeed entityType="agent" entityId={agentId} />;
}