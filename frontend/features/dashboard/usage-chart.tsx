import * as React from "react"

import { cn } from "@/lib/utils"

const monthShort = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" })
const monthLong = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" })

/** Step between grid lines: 1, 2, 2.5 or 5 times a power of ten, never a fraction. */
export function gridStep(peak: number, lines = 3): number {
  const wanted = Math.max(1, (peak * 1.1) / lines)
  const power = 10 ** Math.floor(Math.log10(wanted))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= wanted && Number.isInteger(n))
  return step ?? Math.ceil(wanted)
}

/**
 * Running total for the rest of the month: each day to come adds what that
 * weekday has averaged so far this month (the overall average for a weekday
 * not seen yet).
 */
export function forecastTotals(days: { date: string; pages: number }[], today: number): number[] {
  const seen = days.slice(0, today)
  const mean = (list: { pages: number }[]) => list.reduce((sum, day) => sum + day.pages, 0) / Math.max(list.length, 1)
  const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
  let total = seen.reduce((sum, day) => sum + day.pages, 0)
  return days.slice(today).map((day) => {
    const same = seen.filter((past) => weekday(past.date) === weekday(day.date))
    total += mean(same.length ? same : seen)
    return total
  })
}

/** Pages this month as a running total, then the forecast to the end of the month. */
export function UsageChart({
  days,
  today,
  limit,
}: {
  days: { date: string; pages: number; total: number }[]
  /** Day of the month, from 1. */
  today: number
  limit: number
}) {
  const past = days.slice(0, today).map((day) => day.total)
  const used = past.at(-1) ?? 0
  const forecast = [used, ...forecastTotals(days, today)]
  const end = Math.round(forecast.at(-1) ?? used)

  const step = gridStep(Math.max(end, used))
  const max = step * 3
  // Percent of the plot; the drawing is stretched to fit, the text is not.
  const x = (index: number) => (index / Math.max(days.length - 1, 1)) * 100
  const y = (value: number) => 100 - (value / max) * 100
  const line = (values: number[], from: number) => values.map((value, i) => `${x(from + i)},${y(value)}`)
  const pastLine = line(past, 0)
  const nextLine = line(forecast, today - 1)
  const percent = (points: string[]) => points.map((point) => point.split(",").map((n) => `${n}%`).join(" "))

  const first = new Date(`${days[0].date}T00:00:00Z`)
  const short = monthShort.format(first)
  const last = days.length
  const ticks = [1, 7, 13, 19, 25].filter((day) => Math.abs(day - today) > 3 && last - day > 3)

  return (
    <section className="@container mt-8" aria-label="Pages used this month">
      <p className="sr-only">
        {used.toLocaleString("en-US")} pages used so far. Forecast for the end of the month: {end.toLocaleString("en-US")} of{" "}
        {limit.toLocaleString("en-US")} pages.
      </p>
      <div aria-hidden="true">
        <div className="relative ml-11 h-64 @2xl:h-74">
          {[3, 2, 1, 0].map((n) => (
            <div key={n} className="absolute inset-x-0 border-t border-border/70" style={{ top: `${y(n * step)}%` }}>
              <span className="absolute top-0 -left-11 -translate-y-1/2 text-sm text-muted-foreground tabular-nums">
                {(n * step).toLocaleString("en-US", { notation: "compact" })}
              </span>
            </div>
          ))}

          {/* Forecast area: striped, fading out towards the bottom. */}
          <div
            className="absolute inset-0 text-yellow-600 dark:text-yellow-400"
            style={{
              clipPath: `polygon(${percent([...nextLine, "100,100", `${x(today - 1)},100`]).join(", ")})`,
              backgroundImage:
                "repeating-linear-gradient(135deg, color-mix(in oklab, currentColor 11%, transparent) 0 4px, transparent 4px 8px)",
              maskImage: `linear-gradient(to bottom, black ${y(end)}%, transparent)`,
            }}
          />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <defs className="text-green-700 dark:text-green-400">
              <linearGradient id="usage-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity="0.14" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1={x(today - 1)} x2={x(today - 1)} y1="0" y2="100" stroke="currentColor" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" className="text-border" />
            <g className="text-green-700 dark:text-green-400">
              <polygon points={[...pastLine, `${x(today - 1)},100`, "0,100"].join(" ")} fill="url(#usage-fill)" />
              <polyline points={pastLine.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </g>
            <polyline points={nextLine.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="text-yellow-600 dark:text-yellow-400" />
          </svg>

          {today < last ? (
            <>
              <Dot x={100} y={y(end)} className="border-yellow-600 dark:border-yellow-400" />
              <span
                className="absolute right-0 -translate-y-[calc(100%+0.75rem)] text-sm font-medium text-yellow-700 tabular-nums dark:text-yellow-400"
                style={{ top: `${y(end)}%` }}
              >
                {end.toLocaleString("en-US")} pages
              </span>
            </>
          ) : null}
          <Dot x={x(today - 1)} y={y(used)} className="border-green-700 dark:border-green-400" />
        </div>

        <div className="mt-8 rounded-lg border bg-muted/40 text-xs font-medium text-muted-foreground uppercase">
          <div className="relative ml-11 h-6.5 leading-6.5">
            {ticks.map((day) => (
              <Tick
                key={day}
                x={x(day - 1)}
                // Too close to its neighbour on a phone.
                className={Math.abs(day - today) < 6 || last - day < 7 ? "@max-lg:hidden" : undefined}
              >
                {short} {day}
              </Tick>
            ))}
            <Tick x={x(today - 1)} end={today === last}>
              Today
            </Tick>
            {last - today > 3 ? (
              <Tick x={100} end>
                {short} {last}
              </Tick>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-5 flex justify-end gap-7 text-sm text-muted-foreground">
        <Legend className="bg-green-700 dark:bg-green-400">{monthLong.format(first)}</Legend>
        <Legend className="bg-yellow-600 dark:bg-yellow-400">Forecast</Legend>
      </div>
    </section>
  )
}

function Dot({ x, y, className }: { x: number; y: number; className: string }) {
  return (
    <span
      className={cn("absolute size-2.5 -translate-1/2 rounded-full border-2 bg-background", className)}
      style={{ left: `${x}%`, top: `${y}%` }}
    />
  )
}

function Tick({ x, end, className, children }: { x: number; end?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn("absolute whitespace-nowrap", end ? "-translate-x-[calc(100%+0.5rem)]" : "-translate-x-1/2", className)}
      style={{ left: `${x}%` }}
    >
      {children}
    </span>
  )
}

function Legend({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className={cn("h-3.5 w-1 rounded-full", className)} aria-hidden="true" />
      {children}
    </span>
  )
}
