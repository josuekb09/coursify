import Icons from "@/components/icons"
import { useApp } from "@/store"
import { useEffect, useRef } from "react"

/** Shown when an unverified member chooses Upload resource. It leads to the verification form. */
export default function VerificationNeededDialog({ onClose, onVerify }: { onClose: () => void; onVerify: () => void }) {
  const { emailVerified, verificationRequest } = useApp()
  const action = useRef<HTMLButtonElement>(null)
  const pending = verificationRequest?.status === "pending"

  useEffect(() => action.current?.focus(), [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="animate-fade-in absolute inset-0 bg-navy/40 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="verification-needed-title"
        className="animate-sheet-up relative w-full max-w-md rounded-t-3xl border border-line bg-surface p-6 shadow-[0_24px_80px_rgba(18,20,28,0.18)] sm:rounded-2xl"
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-navy text-white">
          {pending ? <Icons.Clock className="h-5 w-5" /> : <Icons.Shield className="h-5 w-5" />}
        </span>
        <h2 id="verification-needed-title" className="mt-4 font-display text-[18px] font-bold tracking-[-0.01em] text-ink">
          {pending ? "Your verification is in progress" : "Get verified to upload resources"}
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          {pending
            ? "The Coursify team is checking your SACE number. You can upload resources as soon as it is confirmed."
            : "Only verified teachers can share resources on Coursify. Send your SACE registration number and your school, and the Coursify team will check them."}
        </p>
        {!pending && !emailVerified ? (
          <p className="mt-3 rounded-lg bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">
            First, confirm your email address with the link we sent you.
          </p>
        ) : null}
        <div className="mt-6 flex justify-end gap-2">
          {pending ? null : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 rounded-lg border border-line px-4 text-[13px] font-semibold text-ink hover:border-line-strong"
            >
              Not now
            </button>
          )}
          <button
            ref={action}
            type="button"
            onClick={pending ? onClose : onVerify}
            className="min-h-10 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white hover:bg-navy-hover"
          >
            {pending ? "OK" : "Get verified"}
          </button>
        </div>
      </div>
    </div>
  )
}
