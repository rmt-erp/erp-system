'use client';

import { Activity, Tag, Pencil, Trash2, Wallet, Package, ScrollText, LayoutDashboard, CreditCard, ShieldCheck, FileText, Users, History } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge, FlowStrip, NavPath,
  InventorySource, DetailPreview,
} from './DocsUI';

const accent = { text: 'text-slate-700', bg: 'bg-slate-50', border: 'border-slate-200' };

const FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Activity, label: 'Basic Details', sub: 'Step 2' },
  { icon: Wallet, label: 'Financial', sub: 'Step 3' },
  { icon: Package, label: 'Products & Rates', sub: 'Step 4' },
  { icon: ScrollText, label: 'Policies', sub: 'Step 5' },
];

const VENDOR_TABS = [
  { icon: LayoutDashboard, label: 'Dashboard' },
  { icon: Activity, label: 'Activity Rates' },
  { icon: CreditCard, label: 'Financial' },
  { icon: ShieldCheck, label: 'Policies' },
  { icon: FileText, label: 'Documents' },
  { icon: Users, label: 'Agent' },
  { icon: History, label: 'Change Logs' },
];

export function ActivitySuppliersSection() {
  return (
    <DocSection
      id="activity-suppliers"
      icon={Activity}
      accent={accent}
      eyebrow="Vendor · Activity Supplier"
      title="Activity Suppliers"
      description="An Activity Supplier is onboarded as a Vendor, with each activity's price, validity and markup entered directly on the vendor record in step 4."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="vendor" label="Activity Supplier" color="bg-slate-50 text-slate-700 border-slate-200" />
        <PathTag>/vendors/add</PathTag>
      </div>

      <NavPath path={['Sidebar', 'Vendors', 'Vendor Master']} end="+ Vendor" />

      <Callout tone="info" title="Before you start">
        Confirm a Partner Group exists for Activity Suppliers — its markup % is what step 4 uses to compute each
        activity's selling price.
      </Callout>

      <DocCard title="How to create an Activity Supplier vendor" icon={Activity}>
        <FlowStrip steps={FLOW} />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 5">
            <FieldList>
              <FieldRow name="Vendor Category" required type="select">Choose "Activity Supplier".</FieldRow>
              <FieldRow name="Partner Group" required type="select">Sets the markup % used in step 4 — shown as "Markup X%" in the header once selected.</FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>

          <Step number={2} title="Basic Details" where="Step 2 of 5">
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
          </Step>

          <Step number={4} title="Products & Rates" where="Step 4 of 5">
            <FieldList>
              <FieldRow name="Activity Name" required type="text">e.g. "Bungee Jumping", "Rafting".</FieldRow>
              <FieldRow name={`Price (in vendor currency)`} required type="number" />
              <FieldRow name="Valid From / Valid To" type="date" />
              <FieldRow name="Description" type="textarea">Optional — inclusions, duration, notes.</FieldRow>
              <FieldRow name="Add" type="action">Adds the row to the Activity Pricing table below the form.</FieldRow>
            </FieldList>
            <Callout tone="info" title="Selling price">
              <span className="flex items-center gap-1.5"><Tag className="w-3 h-3" />Selling price = base price + the partner group's markup %, shown live next to each row as you add it.</span>
            </Callout>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Search and select agents, then set a per-agent markup % override: selling = base × (1 + agent markup%).
            </Callout>
          </Step>

          <Step number={5} title="Policies" where="Step 5 of 5">
            <FieldList>
              <FieldRow name="Child Policy" type="repeatable">Label, age range, charge type, FIT/GIT value, extra bed flag.</FieldRow>
              <FieldRow name="Payment Conditions" type="repeatable" />
              <FieldRow name="Cancellation Policy" type="repeatable" />
              <FieldRow name="KYC & Compliance Documents" type="file upload" />
            </FieldList>
            <Callout tone="success">
              Clicking <strong>Complete Registration</strong> saves the vendor as <strong>Active</strong> immediately.
            </Callout>
          </Step>
        </StepList>
      </DocCard>

      <DocCard title="Where to view it after saving" subtitle="Vendor detail page" icon={Activity}>
        <DetailPreview
          title="Himalayan Adventure Supplier"
          subtitle="ACT-0001 · Activity Supplier vendor"
          tabs={VENDOR_TABS}
          activeTab="Activity Rates"
          viewPath={['Vendors', 'Vendor Master', 'open the vendor']}
        />
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing an Activity Supplier" icon={Pencil}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Open the vendor from Vendor Master and click <strong>Edit</strong> — the same 5-step form reopens
            pre-filled, including every activity rate row.
          </p>
        </DocCard>
        <DocCard title="Deleting an Activity Supplier" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Arm + confirm delete on the vendor's detail page, or select several in Vendor Master and use the bulk
            action bar.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}