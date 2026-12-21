import { redirect } from "next/navigation";

import { ROUTES } from "@/lib/config/env";

/** The API platform overview is consolidated: keys are the developer home. */
export default function Page() {
  redirect(ROUTES.apiKeys);
}
