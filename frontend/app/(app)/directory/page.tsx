import { redirect } from "next/navigation";

import { ROUTES } from "@/lib/config/env";

/** The directory became the Members page; keeps old links working. */
export default function Page() {
  redirect(ROUTES.members);
}
