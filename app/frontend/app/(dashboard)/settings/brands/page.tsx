import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import CompanyBrandsPage from "./components/CompanyBrandsPage";
import CompaniesPage from "./components/CompaniesPage";

export const metadata = {
  title: "Company & Brands | Settings",
  description: "Manage legal names, invoice prefixes, and bank accounts",
};

export default function BrandsSettingsPage() {
  return (
    <Can
      permissions={["settings.view", "brands.view"]}
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center p-8">
          <AccessDeniedFallback
            mode="inline"
            action="view company & brand settings"
          />
        </div>
      }
    >
      <CompaniesPage />
    </Can>
  );
}
