'use client';

import { Truck, Pencil, Trash2, Users, Car, Tag, Wallet, ScrollText, Link2, LayoutDashboard, CreditCard, ShieldCheck, FileText, History, BarChart2 } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge, NoteList,
  FlowStrip, NavPath, RelationDiagram, InventorySource, DetailPreview,
} from './DocsUI';

const accent = { text: 'text-teal-700', bg: 'bg-teal-50', border: 'border-teal-200' };

const SERVICE_FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Car, label: 'Pricing', sub: 'Step 2' },
];

const VENDOR_FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Link2, label: 'Link & Details', sub: 'Step 2' },
  { icon: Wallet, label: 'Financial', sub: 'Step 3' },
  { icon: ScrollText, label: 'Policies', sub: 'Step 4' },
  { icon: Users, label: 'Vehicles', sub: 'Step 5' },
];

const SERVICE_TABS = [
  { icon: Truck, label: 'Pricing matrix' },
  { icon: BarChart2, label: 'Partner & margins' },
  { icon: Users, label: 'Agents' },
  { icon: History, label: 'History' },
];

const VENDOR_TABS = [
  { icon: LayoutDashboard, label: 'Dashboard' },
  { icon: Truck, label: 'Transport Pricing' },
  { icon: Truck, label: 'Vehicle & Crew' },
  { icon: CreditCard, label: 'Financial' },
  { icon: ShieldCheck, label: 'Policies' },
  { icon: FileText, label: 'Documents' },
  { icon: Users, label: 'Agent' },
  { icon: History, label: 'Change Logs' },
];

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

      <RelationDiagram
        left={{ icon: Car, title: 'Service', subtitle: 'Create first — holds the rates', color: 'bg-teal-50 text-teal-800 border-teal-100' }}
        right={{ icon: Truck, title: 'Vendor', subtitle: 'Created second — links the service', color: 'bg-stone-50 text-stone-800 border-stone-200' }}
        connector="linked in vendor step 2"
      />

      <Callout tone="tip" title="Recommended order">
        Create the Transport <strong>Service</strong> (the rates) first. When you then onboard the Transport <strong>Vendor</strong>,
        step 2 lets you search and link that service so its pricing shows up on the vendor's profile automatically.
      </Callout>

      {/* ── SERVICE ── */}
      <DocCard title="How to add a Transport service" subtitle="Pricing lives here" icon={Car}>
        <FlowStrip steps={SERVICE_FLOW} />
        <NavPath path={['Sidebar', 'Services']} end="+ Add service" />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 2">
            <FieldList>
              <FieldRow name="Service type" required type="select">Choose "Transport".</FieldRow>
              <FieldRow name="Partner Group" required type="select">
                Each partner group has a <strong>pricing type</strong> configured under Settings → Partner Groups, which
                decides exactly which rate fields you'll fill in next: Flat Rate, Rate with KM, Local Vehicle (Per Person), or 4WD Vehicle.
              </FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>

          <Step number={2} title="Transport pricing" where="Step 2 of 2">
            <Callout tone="info" title="Fields depend on the partner group's pricing type">
              The same step shows a different rate grid depending on the group you picked in step 1.
            </Callout>
            <p className="text-xs text-stone-500 -mt-1">Flat Rate / Rate with KM / 4WD Vehicle</p>
            <InventorySource items={[
              { field: 'Vehicle types', path: ['Sidebar', 'Settings', 'Inventory Setup', 'Vehicle Types'], add: '+ Add Vehicle Type' },
            ]} />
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

      <DocCard title="Where to view it after saving" subtitle="Service detail page" icon={Car}>
        <DetailPreview
          title="Airport Transfer — Transport"
          subtitle="System-generated code · Transport service"
          tabs={SERVICE_TABS}
          activeTab="Pricing matrix"
          viewPath={['Services', 'open the service']}
        />
      </DocCard>

      {/* ── VENDOR ── */}
      <DocCard title="How to onboard a Transport vendor" subtitle="Company profile" icon={Truck}>
        <FlowStrip steps={VENDOR_FLOW} />
        <NavPath path={['Sidebar', 'Vendors', 'Vendor Master']} end="+ Vendor" />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 5">
            <FieldList>
              <FieldRow name="Vendor Category" required type="select">Choose "Transport".</FieldRow>
              <FieldRow name="Partner Group" required type="select" />
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>

          <Step number={2} title="Link Services + Basic Details" where="Step 2 of 5">
            <FieldList>
              <FieldRow name="Linked Services" type="multi-select">
                Search existing Transport services by name, code or city and select the ones this vendor provides.
                Their rates surface on the vendor's pricing tab — they are not re-entered here.
              </FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Linked Services', path: ['Sidebar', 'Services'], add: '+ Add service' },
            ]} />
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
            <InventorySource items={[
              { field: 'Vehicle Type', path: ['Sidebar', 'Settings', 'Inventory Setup', 'Vehicle Types'], add: '+ Add Vehicle Type' },
              { field: 'Road Captain', path: ['Sidebar', 'Settings', 'Inventory Setup', 'Road Captains'], add: '+ Add Road Captain' },
            ]} />
          </Step>
        </StepList>
      </DocCard>

      <DocCard title="Where to view it after saving" subtitle="Vendor detail page" icon={Truck}>
        <DetailPreview
          title="ABC Transport Pvt Ltd"
          subtitle="TRN-001 · Transport"
          tabs={VENDOR_TABS}
          activeTab="Dashboard"
          viewPath={['Vendors', 'Vendor Master', 'open the vendor']}
        />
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