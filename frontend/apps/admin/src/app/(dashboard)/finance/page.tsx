import { redirect } from "next/navigation";

// /finance has no page of its own — land on the journal.
export default function FinanceIndexPage() {
  redirect("/finance/journal");
}
