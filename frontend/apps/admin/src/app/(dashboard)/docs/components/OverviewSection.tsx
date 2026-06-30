'use client';

import {
  Building2, Layers, Pencil, Trash2, ListChecks, ArrowRight,
} from 'lucide-react';
import { DocCard, Callout, PathTag, NoteList, RelationDiagram, NavPath } from './DocsUI';

export function OverviewSection() {
  return (
    <section id="overview" className="scroll-mt-24 pt-2">
      <div className="mb-6">
        <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 mb-1">Getting started</p>
        <h2 className="text-xl font-bold text-stone-900">Vendors &amp; Services overview</h2>
        <p className="text-sm text-stone-500 mt-1 max-w-2xl leading-relaxed">
          Everything you buy from a third party is recorded in two related places: the <strong>Vendor Master</strong> (who
          you work with) and <strong>Services</strong> (what you buy from them and at what price). This page walks
          through both, for every category, step by step.
        </p>
      </div>

      <div className="mb-5">
        <RelationDiagram
          left={{ icon: Building2, title: 'Vendor', subtitle: 'Who you work with', color: 'bg-emerald-50 text-emerald-800 border-emerald-100' }}
          right={{ icon: Layers, title: 'Service', subtitle: 'What you buy, and at what price', color: 'bg-blue-50 text-blue-800 border-blue-100' }}
          connector="linked for Transport & Airline"
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-4 mb-5">
        <DocCard title="Vendors" subtitle="The supplier's company profile" icon={Building2}>
          <p className="text-xs text-stone-500 leading-relaxed mb-3">
            A vendor record holds the supplier's legal details, contact info, banking, tax and compliance documents.
            Hotels and Activity Suppliers also store their actual product pricing here. Transport and Airline vendors
            instead <em>link</em> to one or more Services that hold the pricing.
          </p>
          <NoteList items={[
            'Found under Vendors → Vendor Master',
            'Categories: Hotel / Lodge, Transport, Airline, Activity Supplier',
            'Each vendor gets an auto-generated ERP code, e.g. HTL-001',
          ]} />
        </DocCard>
        <DocCard title="Services" subtitle="The priced product you sell against" icon={Layers}>
          <p className="text-xs text-stone-500 leading-relaxed mb-3">
            A service record holds the sellable pricing — rates, fares, daily wages or permit fees — grouped under a
            Partner Group that controls markup and margin. Services are what gets pulled into itineraries and quotations.
          </p>
          <NoteList items={[
            'Found under Services',
            'Categories: Transport, Airline, Guide / Staff, Permit, Activities',
            'Each service receives a system-generated code automatically on save',
          ]} />
        </DocCard>
      </div>

      <Callout tone="info" title="Why Transport &amp; Airline appear in both lists">
        For these two categories, the vendor record is the company (e.g. the airline or transport operator) while the
        actual fares and rates live on a separate Service record. When onboarding a Transport or Airline vendor, you
        link the Services it provides using the service picker in step 2 — you don't re-enter pricing on the vendor itself.
      </Callout>

      <div className="mt-5">
        <DocCard title="The create → edit → delete pattern" subtitle="Identical across every category" icon={ListChecks}>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
              <div className="flex items-center gap-2 mb-1.5">
                <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-xs font-semibold text-stone-800">Create</span>
              </div>
              <p className="text-xs text-stone-500 leading-relaxed mb-2">
                Click the green <strong>Vendor</strong> / <strong>Add service</strong> button on the list page, then work
                through the numbered steps. Required fields block the <strong>Continue</strong> button until filled.
              </p>
              <NavPath path={['Vendors / Services']} end="Add" />
            </div>
            <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
              <div className="flex items-center gap-2 mb-1.5">
                <Pencil className="w-3.5 h-3.5 text-blue-600" />
                <span className="text-xs font-semibold text-stone-800">Edit</span>
              </div>
              <p className="text-xs text-stone-500 leading-relaxed mb-2">
                Open the record's detail page and click <strong>Edit</strong>. The same step form reopens pre-filled —
                change what's needed and save.
              </p>
              <NavPath path={['List', 'Detail page']} end="Edit" />
            </div>
            <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-lg">
              <div className="flex items-center gap-2 mb-1.5">
                <Trash2 className="w-3.5 h-3.5 text-red-600" />
                <span className="text-xs font-semibold text-stone-800">Delete</span>
              </div>
              <p className="text-xs text-stone-500 leading-relaxed mb-2">
                On the detail page, click <strong>Delete</strong> once to arm it, then click <strong>Confirm delete</strong>.
                From the list, select multiple rows and use the bulk action bar instead.
              </p>
              <NavPath path={['Detail page']} end="Delete → Confirm" />
            </div>
          </div>
          <p className="text-[11px] text-stone-400 mt-3">
            Deletion is permanent. Deleting a Transport/Airline vendor does not delete the Services it was linked to,
            and deleting a Service does not delete the vendors linked to it.
          </p>
        </DocCard>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full text-xs border border-stone-200 rounded-xl overflow-hidden">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left px-4 py-2.5 font-semibold text-stone-500 uppercase tracking-wider text-[10px]">Category</th>
              <th className="text-left px-4 py-2.5 font-semibold text-stone-500 uppercase tracking-wider text-[10px]">Lives in</th>
              <th className="text-left px-4 py-2.5 font-semibold text-stone-500 uppercase tracking-wider text-[10px]">Add path</th>
              <th className="text-left px-4 py-2.5 font-semibold text-stone-500 uppercase tracking-wider text-[10px]">Code prefix</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {[
              { cat: 'Hotels',            lives: 'Vendor',            path: '/vendors/add',  code: 'HTL-XXX' },
              { cat: 'Transportation',    lives: 'Vendor + Service',  path: '/vendors/add · /services/add', code: 'TRN-XXX' },
              { cat: 'Airline',           lives: 'Vendor + Service',  path: '/vendors/add · /services/add', code: 'AIR-XXX' },
              { cat: 'Guide & Staff',     lives: 'Service',           path: '/services/add', code: 'system-generated' },
              { cat: 'Permit',            lives: 'Service',           path: '/services/add', code: 'system-generated' },
              { cat: 'Activities',        lives: 'Service',           path: '/services/add', code: 'system-generated' },
              { cat: 'Activity Suppliers', lives: 'Vendor',           path: '/vendors/add',  code: 'ACT-XXX' },
            ].map(r => (
              <tr key={r.cat} className="bg-white">
                <td className="px-4 py-2.5 font-medium text-stone-800">{r.cat}</td>
                <td className="px-4 py-2.5 text-stone-500">{r.lives}</td>
                <td className="px-4 py-2.5"><PathTag>{r.path}</PathTag></td>
                <td className="px-4 py-2.5 text-stone-500 font-mono">{r.code}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}