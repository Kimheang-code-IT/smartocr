import { redirect } from "next/navigation";

import { ROUTES } from "@/lib/config/env";

/** /api-platform/docs moved into Help & Support (spec §6). */
export default function Page() {
  redirect(`${ROUTES.help}?section=api-documentation`);
}
