'use client';

import { FileText, FileWarning } from 'lucide-react';
import { formatDateForDisplay } from '@/lib/date-format';
import { CustomerDocument } from '../../../../../types/customer';

function isExpiringSoon(expiryDate: string | null) {
  if (!expiryDate) return false;
  const days = (new Date(expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 90;
}

export function DocumentsTab({ documents }: { documents: CustomerDocument[] }) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Documents</h3>
        <p className="text-xs text-muted-foreground">
          Passports, visas, and other files attached to this customer's profile.
        </p>
      </div>

      {documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
          <FileText className="h-8 w-8 text-muted-foreground/50" />
          <p className="mt-3 text-sm font-medium text-foreground">No documents on file</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Document upload isn't wired up in the UI yet — the backend supports attaching files via the customer
            record, but a dedicated upload flow (presigned URL + file picker) still needs to be built.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-[11px] font-medium text-muted-foreground">
                <th className="px-4 py-2.5">Document</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Expiry</th>
                <th className="px-4 py-2.5">Uploaded</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr key={doc.id} className="border-b border-border/50 last:border-0">
                  <td className="flex items-center gap-2 px-4 py-3 font-medium text-foreground">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    {doc.documentName}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{doc.documentType}</td>
                  <td className="px-4 py-3 text-xs">
                    {doc.expiryDate ? (
                      <span className={isExpiringSoon(doc.expiryDate) ? 'flex items-center gap-1 font-medium text-rose-600' : 'text-muted-foreground'}>
                        {isExpiringSoon(doc.expiryDate) && <FileWarning className="h-3 w-3" />}
                        {formatDateForDisplay(doc.expiryDate)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateForDisplay(doc.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
