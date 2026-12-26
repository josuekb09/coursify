import { useEffect, useRef, type ReactNode } from "react"

/** A short message with one main action. Opens above everything else, previews included. */
export default function NoticeDialog({
  icon,
  title,
  children,
  action,
  onAction,
  cancel,
  onClose,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
  action: string
  onAction: () => void
  cancel?: string
  onClose: () => void
}) {
  const main = useRef<HTMLButtonElement>(null)

  useEffect(() => main.current?.focus(), [])

  useEffect(() => {
    // Capture phase: Escape closes this message only, not the preview behind it.
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="animate-fade-in absolute inset-0 bg-navy/40 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notice-title"
        className="animate-sheet-up relative w-full max-w-md rounded-t-3xl border border-line bg-surface p-6 shadow-[0_24px_80px_rgba(18,20,28,0.18)] sm:rounded-2xl"
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-navy text-white">{icon}</span>
        <h2 id="notice-title" className="mt-4 font-display text-[18px] font-bold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        <div className="mt-2 text-[14px] leading-relaxed text-muted">{children}</div>
        <div className="mt-6 flex justify-end gap-2">
          {cancel ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-lg border border-line px-4 text-[13px] font-semibold text-ink hover:border-line-strong"
            >
              {cancel}
            </button>
          ) : null}
          <button
            ref={main}
            type="button"
            onClick={onAction}
            className="min-h-10 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white hover:bg-navy-hover"
          >
            {action}
          </button>
        </div>
      </div>
    </div>
  )
}
