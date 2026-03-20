import { memo } from "react";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Company } from "../types";
import { Can } from "@/components/can";

type CompanyCardProps = {
  company: Company;
  onEdit: () => void;
  canEdit: boolean;
};

export const CompanyCard = memo(function CompanyCard({
  company,
  onEdit,
  canEdit,
}: CompanyCardProps) {
  return (
    <div className="mb-6 rounded-xl border border-border/70 bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">
              {company.legalName}
            </h2>
            <p className="text-xs text-muted-foreground">
              VAT/PAN: {company.vatPan}
            </p>
            {company.address ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {company.address}
              </p>
            ) : null}
          </div>
        </div>

        <Can permissions={["settings.manage", "company.manage"]}>
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            disabled={!canEdit}
          >
            Edit Company
          </Button>
        </Can>
      </div>
    </div>
  );
});
