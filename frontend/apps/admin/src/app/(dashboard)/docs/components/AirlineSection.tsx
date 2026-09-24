'use client';

import { Plane, Pencil, Trash2, Tag, Wallet, ScrollText, Link2, BarChart2, Users, History, LayoutDashboard, CreditCard, ShieldCheck, FileText, Package } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge, NoteList,
  FlowStrip, NavPath, RelationDiagram, InventorySource, DetailPreview,
} from './DocsUI';

const accent = { text: 'text-indigo-700', bg: 'bg-indigo-50', border: 'border-indigo-200' };

const SERVICE_FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Plane, label: 'Sector Pricing', sub: 'Step 2' },
];

const VENDOR_FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Link2, label: 'Link & Details', sub: 'Step 2' },
  { icon: Wallet, label: 'Financial', sub: 'Step 3' },
  { icon: ScrollText, label: 'Policies', sub: 'Step 4' },
];

const SERVICE_TABS = [
  { icon: Plane, label: 'Sector fares' },
  { icon: BarChart2, label: 'Partner & margins' },
  { icon: Users, label: 'Agents' },
  { icon: History, label: 'History' },
];

const VENDOR_TABS = [
  { icon: LayoutDashboard, label: 'Dashboard' },
  { icon: Package, label: 'Airline Pricing' },
  { icon: CreditCard, label: 'Financial' },
  { icon: ShieldCheck, label: 'Policies' },
  { icon: FileText, label: 'Documents' },
  { icon: Users, label: 'Agent' },
  { icon: History, label: 'Change Logs' },
];

export function AirlineSection() {
  return (
    <DocSection
      id="airline"
      icon={Plane}
      accent={accent}
      eyebrow="Vendor + Service · Airline"
      title="Airline"
      description="Like Transport, an Airline is split into a Vendor (the airline's company profile) and one or more Services (the sector fares). Create the Service first, then link it to the Vendor."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="vendor" label="Airline" color="bg-indigo-50 text-indigo-700 border-indigo-200" />
        <KindBadge kind="service" label="Airline" color="bg-indigo-50 text-indigo-700 border-indigo-200" />
        <PathTag>/vendors/add</PathTag>
        <PathTag>/services/add</PathTag>
      </div>

      <RelationDiagram
        left={{ icon: Tag, title: 'Service', subtitle: 'Create first — holds the fares', color: 'bg-indigo-50 text-indigo-800 border-indigo-100' }}
        right={{ icon: Plane, title: 'Vendor', subtitle: 'Created second — links the service', color: 'bg-stone-50 text-stone-800 border-stone-200' }}
        connector="linked in vendor step 2"
      />

      {/* ── SERVICE ── */}
      <DocCard title="How to add an Airline service" subtitle="Sector fares live here" icon={Tag}>
        <FlowStrip steps={SERVICE_FLOW} />
        <NavPath path={['Sidebar', 'Services']} end="+ Add service" />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 2">
            <FieldList>
              <FieldRow name="Service type" required type="select">Choose "Airline".</FieldRow>
              <FieldRow name="Airline type" required type="select">
                <span className="block">
                  <strong>NPR Fare</strong> — domestic routes priced in NPR. <strong>USD Fare</strong> — Nepal routes for
                  foreign nationals, priced in USD. <strong>International</strong> — international sectors; skips the
                  partner group step entirely. <strong>Charter Flight</strong> — helicopter / charter services with a
                  custom route and a price that isn't fixed; also skips the partner group step.
                </span>
              </FieldRow>
              <FieldRow name="Partner Group" required type="select">
                Required for NPR Fare / USD Fare only. Each group is either <strong>Commission</strong> (an agent
                discount is deducted from the base fare) or <strong>Non-Commission</strong>, plus a markup %.
              </FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>

          <Step number={2} title="Sector pricing" where="Step 2 of 2">
            <FieldList>
              <FieldRow name="Sector" required type="select">Choose an existing sector from inventory (route + carrier). For Charter Flight, type the route freely and pick the aircraft (Helicopter / Fixed-wing / Other) instead.</FieldRow>
              <FieldRow name="Valid From / Valid Until" type="date" />
              <FieldRow name="Base Fare" required type="number">USD for USD Fare/International/Charter (called "Charter price" for charters), NPR for NPR Fare.</FieldRow>
              <FieldRow name="Fuel Surcharge" type="number">Absolute amount, not a %. Not shown for International.</FieldRow>
              <FieldRow name="Airport Charge" type="number">Absolute amount. Not shown for International.</FieldRow>
              <FieldRow name="Markup %" type="number">International and Charter only — set per sector / flight, defaults to 10%.</FieldRow>
              <FieldRow name="Terms & Conditions of Ticket" type="textarea" />
            </FieldList>
            <InventorySource items={[
              { field: 'Sector', path: ['Sidebar', 'Settings', 'Inventory Setup', 'Airport Sectors'], add: '+ Add Sector' },
            ]} />
            <Callout tone="info" title="How the selling price is calculated">
              For NPR/USD Fare: selling price = base fare + VAT on base + fuel surcharge + VAT on fuel + airport charge,
              rounded up. Commission groups additionally show an Agent Price, where half the group's markup % is
              deducted from the base fare before VAT is reapplied. International sectors and charter flights simply add the per-sector
              markup % (10% by default, editable) to the base / charter price. In the itinerary plan, these fares
              are shown after choosing the International or Charter Flight tile, and the price and margin % can be edited per booking.
            </Callout>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Same agent picker as other service categories — toggle an inventory agent or add one manually with a
              currency and markup % override.
            </Callout>
          </Step>
        </StepList>
      </DocCard>

      <DocCard title="Where to view it after saving" subtitle="Service detail page" icon={Tag}>
        <DetailPreview
          title="KTM–LUA Sector — Airline"
          subtitle="System-generated code · Airline service"
          tabs={SERVICE_TABS}
          activeTab="Sector fares"
          viewPath={['Services', 'open the service']}
        />
      </DocCard>

      {/* ── VENDOR ── */}
      <DocCard title="How to onboard an Airline vendor" subtitle="Company profile" icon={Plane}>
        <FlowStrip steps={VENDOR_FLOW} />
        <NavPath path={['Sidebar', 'Vendors', 'Vendor Master']} end="+ Vendor" />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 5">
            <FieldList>
              <FieldRow name="Vendor Category" required type="select">Choose "Airline".</FieldRow>
              <FieldRow name="Partner Group" required type="select" />
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>
          <Step number={2} title="Link Services + Basic Details" where="Step 2 of 5">
            <FieldList>
              <FieldRow name="Linked Services" type="multi-select">
                Search and select the existing Airline service(s) this carrier operates. Their sector fares surface on
                the vendor's pricing tab — fares aren't re-entered on the vendor record.
              </FieldRow>
              <FieldRow name="Registered Name, Contact, City, Address" required type="text">
                Same Legal Entity &amp; Primary Contact fields as every other vendor category — see the Hotels section above.
              </FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Linked Services', path: ['Sidebar', 'Services'], add: '+ Add service' },
            ]} />
          </Step>
          <Step number={3} title="Financial" where="Step 3 of 5">
            <FieldList>
              <FieldRow name="VAT / PAN, Bank Name, Account Number" required type="text" />
              <FieldRow name="Contract Start / Contract End" required type="date" />
            </FieldList>
            <Callout tone="info">
              Step 4 ("Products & Rates") is skipped for Airline vendors — fares come from the linked Service(s) instead.
            </Callout>
          </Step>
          <Step number={4} title="Policies" where="Step 5 of 5">
            <FieldList>
              <FieldRow name="Payment Conditions" type="repeatable" />
              <FieldRow name="KYC & Compliance Documents" type="file upload" />
              <FieldRow name="Agent Pricing" type="repeatable">Optional per-agent markup override.</FieldRow>
            </FieldList>
          </Step>
        </StepList>
      </DocCard>

      <DocCard title="Where to view it after saving" subtitle="Vendor detail page" icon={Plane}>
        <DetailPreview
          title="Buddha Air Pvt Ltd"
          subtitle="AIR-001 · Airline"
          tabs={VENDOR_TABS}
          activeTab="Dashboard"
          viewPath={['Vendors', 'Vendor Master', 'open the vendor']}
        />
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing" icon={Pencil}>
          <NoteList items={[
            'Airline vendor: Vendor Master → open record → Edit.',
            'Airline service: Services → open record → Edit.',
          ]} />
        </DocCard>
        <DocCard title="Deleting" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Arm + confirm on the detail page, or use the bulk action bar from the list view to remove several at once.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}