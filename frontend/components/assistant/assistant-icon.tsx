/** The assistant's mark: a scan frame with two eyes that blink (`.assistant-eye` in globals.css). */
export function AssistantIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 7.5V5a2 2 0 0 1 2-2h2.5M16.5 3H19a2 2 0 0 1 2 2v2.5M21 16.5V19a2 2 0 0 1-2 2h-2.5M7.5 21H5a2 2 0 0 1-2-2v-2.5" />
      <g fill="currentColor" stroke="none">
        <rect className="assistant-eye" x="7.25" y="8.5" width="3" height="7" rx="1.5" />
        <rect className="assistant-eye" x="13.75" y="8.5" width="3" height="7" rx="1.5" />
      </g>
    </svg>
  )
}
