'use client';

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { formatDateForDisplay } from '@/lib/date-format';
import { Quotation } from '../../../../types/quotation';
import { QuotationStatusBadge } from './QuotationBadges';

export function QuotationTable({
  quotations,
  loading,
  onOpen,
}: {
  quotations: Quotation[];
  loading: boolean;
  onOpen: (q: Quotation) => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Quotation #</TableHead>
            <TableHead>Party</TableHead>
            <TableHead>Validity</TableHead>
            <TableHead>Version</TableHead>
            <TableHead>Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading &&
            Array.from({ length: 6 }).map((_, i) => (
              <TableRow key={i}>
                <TableCell colSpan={7}>
                  <div className="h-5 w-full animate-pulse rounded bg-muted" />
                </TableCell>
              </TableRow>
            ))}

          {!loading && quotations.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                No quotations found.
              </TableCell>
            </TableRow>
          )}

          {!loading &&
            quotations.map((q) => (
              <TableRow key={q.id} className="cursor-pointer hover:bg-muted/40" onClick={() => onOpen(q)}>
                <TableCell className="font-medium text-foreground">{q.quotationNumber}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {q.customerId ? 'Customer' : q.leadId ? 'Lead' : '—'}
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {formatDateForDisplay(q.validFrom)} – {formatDateForDisplay(q.validTill)}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">v{q.version}</TableCell>
                <TableCell className="font-medium text-foreground">
                  {Number(q.totalAmount).toLocaleString(undefined, { style: 'currency', currency: q.currency })}
                </TableCell>
                <TableCell>
                  <QuotationStatusBadge status={q.status} size="sm" />
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {formatDateForDisplay(q.createdAt)}
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </div>
  );
}