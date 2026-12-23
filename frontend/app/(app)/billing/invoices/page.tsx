import { redirect } from "next/navigation"
import { ROUTES } from "@/lib/config/env"

/** Invoices moved onto the single Billing page; keeps old links working. */
export default function Page() {
  redirect(ROUTES.billing)
}
