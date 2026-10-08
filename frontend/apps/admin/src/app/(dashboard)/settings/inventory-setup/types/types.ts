export const TABS = [
  { id: "vendor-categories", label: "Vendor Categories" },
  { id: "room-types",        label: "Room Types" },
  { id: "vehicle-types",     label: "Vehicle Types" },
  { id: "meal-plan-codes",   label: "Meal Plans" },
  { id: "units",             label: "Units" },
  { id: "product-types",     label: "Product Types" },
  { id: "passenger-types",   label: "Passenger Types" },
  { id: "package-bases",     label: "Package Basis" },
  { id: "activities",        label: "Activities" },
  { id: "guide-roles",       label: "Guide Roles" },
  { id: "guide-staff",       label: "Guide / Staff" },
  { id: "vehicle-consultants", label: "Travel Consultants" },
  { id: "agents",            label: "Agents" },
  { id: "road-captains",     label: "Road Captains" },
  { id: "inhouse-vehicles",  label: "In-house Vehicles" },
  { id: "airport-sectors",     label: "Airport Sectors" },
] as const;

export type TabId = (typeof TABS)[number]["id"];

// ── Per-tab permissions ─────────────────────────────────────────────────────
// Each tab in Inventory Setup is gated by its own granular permission (grouped
// under the "inventory" module in Roles & Permissions) instead of the blanket
// "settings.view" / "settings.manage". This lets a role be granted access to,
// say, just the Agents tab without exposing every other Settings page.
export const TAB_PERMISSIONS: Record<TabId, { view: string; manage: string }> = {
  "vendor-categories":   { view: "inventory.lookups.vendorCategories.view",   manage: "inventory.lookups.vendorCategories.manage" },
  "room-types":          { view: "inventory.lookups.roomTypes.view",          manage: "inventory.lookups.roomTypes.manage" },
  "vehicle-types":       { view: "inventory.lookups.vehicleTypes.view",       manage: "inventory.lookups.vehicleTypes.manage" },
  "meal-plan-codes":     { view: "inventory.lookups.mealPlans.view",          manage: "inventory.lookups.mealPlans.manage" },
  "units":               { view: "inventory.lookups.units.view",             manage: "inventory.lookups.units.manage" },
  "product-types":       { view: "inventory.lookups.productTypes.view",      manage: "inventory.lookups.productTypes.manage" },
  "passenger-types":     { view: "inventory.lookups.passengerTypes.view",    manage: "inventory.lookups.passengerTypes.manage" },
  "package-bases":       { view: "inventory.lookups.packageBases.view",      manage: "inventory.lookups.packageBases.manage" },
  "activities":          { view: "inventory.activities.view",                manage: "inventory.activities.manage" },
  "guide-roles":         { view: "inventory.lookups.guideRoles.view",        manage: "inventory.lookups.guideRoles.manage" },
  "guide-staff":         { view: "inventory.lookups.guideStaff.view",        manage: "inventory.lookups.guideStaff.manage" },
  "vehicle-consultants": { view: "inventory.lookups.vehicleConsultants.view", manage: "inventory.lookups.vehicleConsultants.manage" },
  "agents":              { view: "inventory.lookups.agents.view",            manage: "inventory.lookups.agents.manage" },
  "road-captains":       { view: "inventory.lookups.roadCaptains.view",      manage: "inventory.lookups.roadCaptains.manage" },
  "inhouse-vehicles":    { view: "inventory.lookups.inhouseVehicles.view",  manage: "inventory.lookups.inhouseVehicles.manage" },
  "airport-sectors":     { view: "inventory.lookups.airportSectors.view",    manage: "inventory.lookups.airportSectors.manage" },
};

/** Every view permission across all Inventory Setup tabs — used to decide whether a role should see this page/card at all. */
export const ALL_INVENTORY_SETUP_VIEW_PERMISSIONS = Object.values(TAB_PERMISSIONS).map((p) => p.view);

export const CURRENCY_OPTIONS = ["USD", "NPR", "INR", "EUR", "GBP"] as const;

export const EMPTY_AGENT = {
  name: "",
  agencyAddress: "",
  contactPerson: "",
  contactNumber: "",
  emailId: "",
  invoicingEmailId: "",
  invoicingCurrency: "USD",
  markupPct: "",
  creditFacility: false,
  creditTerms: "",
  invoicingTerms: "",
  paymentTerms: "",
  invoicingCompany: "",
  salesPersonIds: [] as string[],
  pricingType: "default" as "default" | "agent",
  logoUrl: "",
};

export const EMPTY_PERSON = {
  name: "",
  email: "",
  phone: "",
  imageUrl: "",
  resourceUrls: [] as string[],
};