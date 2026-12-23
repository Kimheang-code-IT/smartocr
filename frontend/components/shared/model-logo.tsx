import Image from "next/image"
import { cn } from "cn"

import { CATALOG, type ModelRow } from "@/lib/models-catalog"

const PRIMARY = CATALOG.find((model) => model.status === "primary") ?? CATALOG[0]

/** The maker's logo on a white tile, so every logo stays readable in dark mode. Always next to the model's name. */
export function ModelLogo({ model = PRIMARY, className }: { model?: ModelRow; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg border bg-white p-1.5", className)}
    >
      <Image src={model.logo} alt="" width={24} height={24} unoptimized className="size-full object-contain" />
    </span>
  )
}
