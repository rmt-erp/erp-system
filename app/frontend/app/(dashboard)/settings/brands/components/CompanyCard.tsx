import { Company } from "../types";
import { cn } from "@/lib/utils";
import { Building2 } from "lucide-react";
import { resolveStaticUrl } from "@/lib/api/companyApi";

interface CompanyCardProps {
  company: Company;
  isSelected: boolean;
  onClick: () => void;
}

export function CompanyCard({ company, isSelected, onClick }: CompanyCardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left rounded-xl border-2 p-4 transition-all duration-200",
        isSelected
          ? "border-primary bg-card shadow-md"
          : "border-border bg-card hover:border-ring/40 hover:shadow-sm",
      )}
    >
      {/* Logo / Icon */}
      <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-3 overflow-hidden border border-border/40">
        {company.logoUrl ? (
          <img
            src={resolveStaticUrl(company.logoUrl)}
            alt={company.legalName}
            className="object-contain w-full h-full"
          />
        ) : (
          <Building2 className="w-5 h-5 text-primary" />
        )}
      </div>

      <p className="font-semibold text-foreground text-sm leading-tight truncate">
        {company.legalName}
      </p>
      <p className="text-xs text-muted-foreground mt-0.5">
        VAT/PAN: {company.vatPan}
      </p>
      {company.address ? (
        <p className="text-xs text-muted-foreground mt-0.5 truncate">
          {company.address}
        </p>
      ) : null}

      <div className="flex items-center mt-3">
        <span className="text-xs text-muted-foreground">
          {company.bankAccounts.length} bank account
          {company.bankAccounts.length !== 1 ? "s" : ""}
        </span>
      </div>
    </button>
  );
}