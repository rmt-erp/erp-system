'use client';

import { Users, Pencil, Trash2, Tag, BarChart2, History } from 'lucide-react';
import {
  DocSection, DocCard, StepList, Step, FieldList, FieldRow, Callout, PathTag, KindBadge, FlowStrip, NavPath,
  InventorySource, DetailPreview,
} from './DocsUI';

const accent = { text: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' };

const FLOW = [
  { icon: Tag, label: 'Classification', sub: 'Step 1' },
  { icon: Users, label: 'Staff Pricing', sub: 'Step 2' },
];

const SERVICE_TABS = [
  { icon: Users, label: 'Staff rates' },
  { icon: BarChart2, label: 'Partner & margins' },
  { icon: Users, label: 'Agents' },
  { icon: History, label: 'History' },
];

export function GuideStaffSection() {
  return (
    <DocSection
      id="guide-staff"
      icon={Users}
      accent={accent}
      eyebrow="Service · Guide / Staff"
      title="Guide & Staff"
      description="Trekking guides, tour staff and support personnel are managed entirely as a Service — there's no separate vendor record for this category."
    >
      <div className="flex items-center gap-2">
        <KindBadge kind="service" label="Guide / Staff" color="bg-amber-50 text-amber-700 border-amber-200" />
        <PathTag>/services/add</PathTag>
      </div>

      <Callout tone="info" title="Before you start">
        Guide and staff roles (e.g. "Trekking Guide", "Porter") must already exist under Settings → Inventory before
        you can select them in step 2.
      </Callout>

      <DocCard title="How to add a Guide / Staff service" icon={Users}>
        <FlowStrip steps={FLOW} />
        <NavPath path={['Sidebar', 'Services']} end="+ Add service" />
        <StepList>
          <Step number={1} title="Classification" where="Step 1 of 2">
            <FieldList>
              <FieldRow name="Service type" required type="select">Choose "Guide / Staff".</FieldRow>
              <FieldRow name="Partner Group" required type="select">Controls the markup % applied on top of the daily rate.</FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Partner Group', path: ['Sidebar', 'Settings', 'Partner Groups'], add: '+ Add Partner Group' },
            ]} />
          </Step>
          <Step number={2} title="Staff pricing" where="Step 2 of 2">
            <FieldList>
              <FieldRow name="Role" required type="select">Pulled from inventory guide/staff roles, e.g. "Trekking Guide".</FieldRow>
              <FieldRow name="Payment / day (NPR)" required type="number" />
              <FieldRow name="No. of People (Pax)" type="number">Optional headcount for this rate row.</FieldRow>
              <FieldRow name="Valid from / Valid until" type="date">
                Rows flag themselves as "Expiring soon" inside 14 days and "Expired" once past the date.
              </FieldRow>
              <FieldRow name="Add another role" type="repeatable">Add as many role rows as needed — at least one is required to save.</FieldRow>
            </FieldList>
            <InventorySource items={[
              { field: 'Role', path: ['Sidebar', 'Settings', 'Inventory Setup', 'Guide Roles'], add: '+ Add Guide Role' },
            ]} />
            <Callout tone="tip" title="Pricing summary">
              A live table shows each role's base rate per day, the rate with markup applied, and the USD equivalent
              (using the rate from Settings → Currency).
            </Callout>
            <Callout tone="tip" title="Agent Pricing (optional)">
              Toggle on inventory agents or add one manually with a currency and markup % override.
            </Callout>
          </Step>
        </StepList>
      </DocCard>

      <DocCard title="Where to view it after saving" subtitle="Service detail page" icon={Users}>
        <DetailPreview
          title="Trekking Guide & Staff Rates"
          subtitle="System-generated code · Guide / Staff service"
          tabs={SERVICE_TABS}
          activeTab="Staff rates"
          viewPath={['Services', 'open the service']}
        />
      </DocCard>

      <div className="grid sm:grid-cols-2 gap-4">
        <DocCard title="Editing a Guide / Staff service" icon={Pencil}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Open the service from the Services list and click <strong>Edit</strong> — the same 2-step form reopens with
            every role row pre-filled.
          </p>
        </DocCard>
        <DocCard title="Deleting a Guide / Staff service" icon={Trash2}>
          <p className="text-xs text-stone-500 leading-relaxed">
            Arm + confirm delete on the detail page, or select multiple rows from the list and use the bulk action bar.
          </p>
        </DocCard>
      </div>
    </DocSection>
  );
}