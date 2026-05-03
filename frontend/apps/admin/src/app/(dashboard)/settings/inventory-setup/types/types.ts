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
  { id: "airport-taxes",     label: "Airport Tax" },
  { id: "fuel-surcharges",   label: "Fuel Surcharge" },
] as const;

export type TabId = (typeof TABS)[number]["id"];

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