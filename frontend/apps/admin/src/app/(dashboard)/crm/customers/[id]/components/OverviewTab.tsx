'use client';

import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { formatDateForDisplay } from '@/lib/date-format';
import { Customer } from '../../../../../types/customer';

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm text-foreground">{value || <span className="text-muted-foreground">—</span>}</p>
    </div>
  );
}

export function OverviewTab({ customer }: { customer: Customer }) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Personal Information</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Title" value={customer.title} />
          <Field label="Gender" value={customer.gender} />
          <Field label="Date of birth" value={customer.dateOfBirth ? formatDateForDisplay(customer.dateOfBirth) : null} />
          <Field label="Nationality" value={customer.nationality} />
          <Field label="Communication preference" value={customer.communicationPreference} />
          <Field label="Converted from lead" value={customer.convertedFromLeadId ? 'Yes' : 'No'} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Address</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <Field label="Address" value={[customer.addressLine1, customer.addressLine2].filter(Boolean).join(', ')} />
          </div>
          <Field label="City" value={customer.city} />
          <Field label="State" value={customer.state} />
          <Field label="Country" value={customer.country} />
          <Field label="Postal code" value={customer.postalCode} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Passport</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Passport number" value={customer.passportNumber} />
          <Field label="Issuing country" value={customer.passportIssueCountry} />
          <Field label="Issue date" value={customer.passportIssueDate ? formatDateForDisplay(customer.passportIssueDate) : null} />
          <Field label="Expiry date" value={customer.passportExpiryDate ? formatDateForDisplay(customer.passportExpiryDate) : null} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Emergency Contact</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <Field label="Name" value={customer.emergencyContactName} />
          <Field label="Relationship" value={customer.emergencyContactRelation} />
          <div className="col-span-2">
            <Field label="Phone" value={customer.emergencyContactPhone} />
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Travel Preferences</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <Field
              label="Preferred destinations"
              value={customer.preferredDestinations?.length ? customer.preferredDestinations.join(', ') : null}
            />
          </div>
          <Field label="Dietary requirements" value={customer.dietaryRequirements} />
          <Field label="Special needs" value={customer.specialNeeds} />
          {customer.tags?.length ? (
            <div className="col-span-2 flex flex-wrap gap-1.5">
              {customer.tags.map((tag) => (
                <span key={tag} className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {customer.notes && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Internal Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm text-foreground">{customer.notes}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
