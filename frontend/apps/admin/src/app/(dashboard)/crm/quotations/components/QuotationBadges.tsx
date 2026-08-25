'use client';

import { cn } from '@/lib/utils';
import { Check, FileText, Send, Eye, ThumbsUp, ThumbsDown, Clock, ArrowRightLeft } from 'lucide-react';
import { QuotationStatus, QUOTATION_STATUS_META, QUOTATION_PIPELINE } from '../../../../types/quotation';

const STATUS_ICON: Record<QuotationStatus, React.ElementType> = {
  [QuotationStatus.DRAFT]: FileText,
  [QuotationStatus.SENT]: Send,
  [QuotationStatus.VIEWED]: Eye,
  [QuotationStatus.ACCEPTED]: ThumbsUp,
  [QuotationStatus.REJECTED]: ThumbsDown,
  [QuotationStatus.EXPIRED]: Clock,
  [QuotationStatus.CONVERTED]: ArrowRightLeft,
};

export function QuotationStatusBadge({ status, size = 'default' }: { status: QuotationStatus; size?: 'sm' | 'default' }) {
  const meta = QUOTATION_STATUS_META[status];
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap',
        meta.bg,
        meta.text,
        meta.border,
        size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
      )}
    >
      <Icon className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {meta.label}
    </span>
  );
}

/**
 * Horizontal step pipeline: Draft → Sent → Viewed → Accepted → Converted.
 * If the quotation is Rejected or Expired, that's shown as a red off-ramp
 * badge next to the stepper instead of trying to force it onto the line.
 */
export function QuotationPipelineStepper({ status }: { status: QuotationStatus }) {
  const isOffRamp = status === QuotationStatus.REJECTED || status === QuotationStatus.EXPIRED;
  const currentIndex = QUOTATION_PIPELINE.indexOf(status);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center">
        {QUOTATION_PIPELINE.map((step, i) => {
          const meta = QUOTATION_STATUS_META[step];
          const reached = !isOffRamp && currentIndex >= i;
          const isCurrent = !isOffRamp && currentIndex === i;
          return (
            <div key={step} className="flex items-center">
              <div
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                  reached
                    ? cn(meta.bg, meta.text, meta.border, isCurrent && 'ring-2 ring-offset-1', isCurrent && meta.border)
                    : 'border-border/60 bg-muted/40 text-muted-foreground/60',
                )}
              >
                {reached && !isCurrent ? <Check className="h-3 w-3" /> : null}
                {meta.label}
              </div>
              {i < QUOTATION_PIPELINE.length - 1 && (
                <div className={cn('h-px w-5', reached && currentIndex > i ? 'bg-emerald-300' : 'bg-border')} />
              )}
            </div>
          );
        })}
      </div>
      {isOffRamp && <QuotationStatusBadge status={status} />}
    </div>
  );
}