// app/types/crm-analytics.ts
// Types mirroring backend/apps/api-gateway/src/modules/crm/services/crm-analytics.service.ts.
// Keep these in sync with the backend service's return shapes.

export interface LeadsByStatusRow {
  status: string;
  count: number;
}

export interface QuotationsByStatusRow {
  status: string;
  count: number;
  /** Sum of totalAmount per currency — amounts are never converted across currencies. */
  valueByCurrency: Record<string, number>;
}

export interface PipelineByStage {
  leadsByStatus: LeadsByStatusRow[];
  quotationsByStatus: QuotationsByStatusRow[];
}

export interface FunnelBySourceRow {
  source: string;
  leadCount: number;
  wonQuotationValueByCurrency: Record<string, number>;
  bookingRevenueByCurrency: Record<string, number>;
}

export interface QuotationConversion {
  wonCount: number;
  lostCount: number;
  /** Percentage, 0–100, one decimal place. */
  winRate: number;
  /** Average days from sentAt to respondedAt/convertedAt. Null if no closed quotations have both dates. */
  avgTimeToCloseDays: number | null;
}

export interface CrmAnalytics {
  pipelineByStage: PipelineByStage;
  funnelBySource: FunnelBySourceRow[];
  quotationConversion: QuotationConversion;
}

export interface UpcomingReminders {
  followUps: {
    overdue: number;
    dueThisWeek: number;
  };
  quotationsExpiring: {
    count: number;
    totalValueByCurrency: Record<string, number>;
    windowDays: number;
  };
  documentsExpiring: {
    count: number;
    windowDays: number;
  };
}