'use client';

import { Truck, Pencil, Trash2, Users, Car } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge, NoteList,
} from './DocsUI';

const accent = { text: 'text-teal-700', bg: 'bg-teal-50', border: 'border-teal-200' };

export function TransportationSection() {
  return (
    <DocSection
      id="transportation"
      icon={Truck}
      accent={accent}
      eyebrow="Vendor + Service · Transport"
      title="Transportation"
      description="A Transport operator is split into two records: the Vendor (company profile, contract, fleet) and one or more Services (the actual priced rates). Create the Service first, then link it while onboarding the Vendor."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="vendor" label="Transport" color="bg-teal-50 text-teal-700 border-teal-200" />
        <KindBadge kind="service" label="Transport" color="bg-teal-50 text-teal-700 border-teal-200" />
        <PathTag>/vendors/add</PathTag>
        <PathTag>/services/add</PathTag>
      </div>

      <Callout tone="tip" title="Recommended order">
        Create the Transport <strong>Service</strong> (the rates) first. When you then onboard the Transport <strong>Vendor</strong>,
        step 2 lets you search and link that service so its pricing shows up on the vendor's profile automatically.
      </Callout>

      {/* ── SERVICE ── */}
      <DocCard title="How to add a Transport service" subtitle="Pricing lives here" icon={Car}>
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 2">
            <FieldList>
              <FieldRow name="Service type" required type="select">Choose "Transport".</FieldRow>
              <FieldRow name="Partner Group" required type="select">
                Each partner group has a <strong>pricing type</strong> configured under Settings → Partner Groups, which
                decides exactly which rate fields you'll fill in next: Flat Rate, Rate with KM, Local Vehicle (Per Person), or 4WD Vehicle.
              </FieldRow>
            </FieldList>
          </Step>

          <Step number={2} title="Transport pricing" where="Step 2 of 2">
            <Callout tone="info" title="Fields depend on the partner group's pricing type">
              The same step shows a different rate grid depending on the group you picked in step 1.
            </Callout>
            <p className="text-xs text-stone-500 -mt-1">Flat Rate / Rate with KM / 4WD Vehicle</p>
            <FieldList>
              <FieldRow name="Vehicle types" required type="multi-select toggle">
                Pick one or more active vehicle types (e.g. Car, Hiace, Coaster) — each becomes a column in the pricing matrix.
              </FieldRow>
              <FieldRow name="Service Name" required type="text">e.g. "Airport Transfer", "Day Excursion".</FieldRow>
              <FieldRow name="Base Rate (NPR)" required type="number" />
              <FieldRow name="Distance (KM)" type="number">Only shown for the "Rate with KM" pricing type — required when shown.</FieldRow>
              <FieldRow name="Description" type="text" />
              <FieldRow name="Valid From / Valid Until" type="date" />
              <FieldRow name="Partner Margin %" type="number">
                Applied on top of the base rate; combined with each vehicle type's own markup % from inventory.
              </FieldRow>
            </FieldList>
            <p className="text-xs text-stone-500 mt-3">Local Vehicle (Per Person)</p>
            <FieldList>
              <FieldRow name="Service Name" required type="text" />
              <FieldRow name="Description + Validity" type="text / date" />
              <FieldRow name="Per Person Rate (NPR) + Vehicle Detail" type="number + text">
                Optional — rate per seat plus a free-text vehicle note (e.g. "Shared Minibus").
              </FieldRow>
              <FieldRow name="Reservation Rate (NPR) + Vehicle Detail" type="number + text">
                Optional — rate for booking the whole vehicle plus a free-text note (e.g. "Private Hiace").
              </FieldRow>
              <FieldRow name="Partner Margin %" type="number">No vehicle-type multiplier applies for this pricing type.</FieldRow>
            </FieldList>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Search and toggle on inventory agents, or add one manually with a name, currency and markup % override.
            </Callout>
          </Step>
        </StepList>
        <p className="text-[11px] text-stone-400 mt-1">
          The service's display name is generated automatically from the service names you enter — there's no separate "name" field.
        </p>
      </DocCard>

      {/* ── VENDOR ── */}
      <DocCard title="How to onboard a Transport vendor" subtitle="Company profile" icon={Truck}>
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 5">
            <FieldList>
              <FieldRow name="Vendor Category" required type="select">Choose "Transport".</FieldRow>
              <FieldRow name="Partner Group" required type="select" />
            </FieldList>
          </Step>

          <Step number={2} title="Link Services + Basic Details" where="Step 2 of 5">
            <FieldList>
              <FieldRow name="Linked Services" type="multi-select">
                Search existing Transport services by name, code or city and select the ones this vendor provides.
                Their rates surface on the vendor's pricing tab — they are not re-entered here.
              </FieldRow>
            </FieldList>
            <p className="text-xs text-stone-500 mt-3">Legal Entity &amp; Contact — same fields as Hotels</p>
            <FieldList>
              <FieldRow name="Registered Name" required type="text" />
              <FieldRow name="Business / Trade Name" type="text" />
              <FieldRow name="Description" type="textarea" />
              <FieldRow name="Contact Person" required type="text" />
              <FieldRow name="Phone Number" required type="tel" />
              <FieldRow name="Primary Email" required type="email" />
              <FieldRow name="City" required type="text" />
              <FieldRow name="Street Address" type="textarea" />
            </FieldList>
          </Step>

          <Step number={3} title="Financial" where="Step 3 of 5">
            <FieldList>
              <FieldRow name="VAT / PAN Number" required type="text" />
              <FieldRow name="Bank Name + Account Number" required type="text" />
              <FieldRow name="Contract Start / Contract End" required type="date" />
              <FieldRow name="Currency" type="select" />
            </FieldList>
            <Callout tone="info">
              Step 4 ("Products & Rates") is skipped for Transport vendors — pricing comes from the linked Service(s) instead.
            </Callout>
          </Step>

          <Step number={4} title="Policies" where="Step 5 of 6">
            <FieldList>
              <FieldRow name="Payment Conditions" type="repeatable">Event, days before/after, note. Child policy and cancellation tiers don't apply to Transport.</FieldRow>
              <FieldRow name="KYC & Compliance Documents" type="file upload" />
              <FieldRow name="Agent Pricing" type="repeatable">Optional per-agent markup override, same as the service-level agent pricing.</FieldRow>
            </FieldList>
          </Step>

          <Step number={5} title="Vehicle Details" where="Step 6 of 6">
            <FieldList>
              <FieldRow name="Vehicle Number" required type="text">Per vehicle, e.g. "BA 1 KHA 1234".</FieldRow>
              <FieldRow name="Vehicle Type" type="select">From inventory vehicle types.</FieldRow>
              <FieldRow name="Road Captain" type="select">Assign a road captain per vehicle. Add as many vehicles as needed.</FieldRow>
            </FieldList>
          </Step>
        </StepList>
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing" icon={Pencil}>
          <NoteList items={[
            'Transport vendor: open from Vendor Master → Edit, reopens the same 6-step form.',
            'Transport service: open from Services → Edit, reopens the same 2-step form.',
          ]} />
        </DocCard>
        <DocCard title="Deleting" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Arm + confirm on the detail page, or bulk-delete from the list. Deleting the vendor does not delete the
            linked service(s), and deleting a service does not delete vendors linked to it — unlink first if needed.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}