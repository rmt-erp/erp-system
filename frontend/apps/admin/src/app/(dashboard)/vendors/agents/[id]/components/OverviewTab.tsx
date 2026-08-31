'use client';

import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { formatDateForDisplay } from '@/lib/date-format';
import { AgentDetail } from '@/lib/api/vendorApi';

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm text-foreground">{value || <span className="text-muted-foreground">—</span>}</p>
    </div>
  );
}

export function OverviewTab({ agent }: { agent: AgentDetail }) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Contact</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Contact person" value={agent.contactPerson} />
          <Field label="Contact number" value={agent.contactNumber} />
          <Field label="Sales email" value={agent.emailId} />
          <Field label="Invoicing email" value={agent.invoicingEmailId} />
          <div className="col-span-2">
            <Field label="Agency address" value={agent.agencyAddress} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pricing</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Pricing type" value={agent.pricingType} />
          <Field label="Markup %" value={`${agent.markupPct}%`} />
          <Field label="Invoicing currency" value={agent.invoicingCurrency ?? agent.currency} />
          <Field label="Invoicing company" value={agent.invoicingCompany} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Credit &amp; Terms</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Credit facility" value={agent.creditFacility ? 'Yes' : 'No'} />
          <Field label="Credit terms" value={agent.creditTerms} />
          <div className="col-span-2">
            <Field label="Invoicing terms" value={agent.invoicingTerms} />
          </div>
          <div className="col-span-2">
            <Field label="Payment terms" value={agent.paymentTerms} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Account Owner</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Sales person" value={agent.salesPerson?.name} />
          <Field label="On file since" value={agent.createdAt ? formatDateForDisplay(agent.createdAt) : null} />
          {agent.salesPersons.length > 1 && (
            <div className="col-span-2">
              <Field label="All sales persons" value={agent.salesPersons.map((s) => s.name).join(', ')} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}