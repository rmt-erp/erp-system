import { Can } from "@/components/can";
import { BankAccount } from "../types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface BankAccountRowProps {
  account: BankAccount;
  onEdit: (account: BankAccount) => void;
  onDelete: (account: BankAccount) => void; // changed: pass full account for confirm dialog
  onSetDefault: (accountId: string) => void;
  disabled?: boolean;
}

export function BankAccountRow({
  account,
  onEdit,
  onDelete,
  onSetDefault,
  disabled,
}: BankAccountRowProps) {
  return (
    <tr className="border-b border-border/70 last:border-0">
      <td className="py-3 px-4 text-sm text-foreground">
        {account.accountName}
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">
        {account.bankName}
      </td>
      <td className="py-3 px-4 text-sm font-mono text-muted-foreground">
        {account.accountNumber}
      </td>
      <td className="py-3 px-4">
        <Badge
          variant="outline"
          className="text-xs font-medium px-2 py-0.5 border-blue-200 bg-blue-50 text-blue-700"
        >
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500 mr-1.5" />
          {account.currency}
        </Badge>
      </td>

      <td className="py-3 px-4 text-right">
        {/* Set default — visible to settings.view users */}
        {account.isDefault ? (
          <Badge variant="secondary" className="mr-2 text-xs">
            Default
          </Badge>
        ) : (
          <Can permission="settings.manage">
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground hover:text-foreground h-7 px-2 mr-1"
              disabled={disabled}
              onClick={() => onSetDefault(account.id)}
            >
              Set default
            </Button>
          </Can>
        )}

        {/* Edit & Delete — settings.manage only */}
        <Can permissions={["settings.manage", "brands.manage"]}>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground hover:text-foreground h-7 px-2"
            disabled={disabled}
            onClick={() => onEdit(account)}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-red-500 hover:text-red-600 h-7 px-2"
            disabled={disabled}
            onClick={() => onDelete(account)} // pass full account so parent can name it in confirm dialog
          >
            Delete
          </Button>
        </Can>
      </td>
    </tr>
  );
}
