import type { AiTestResult } from "@/ai-smoke-test"
import { useRef, useState } from "react"

const STEP_LABEL = {
  setup: "Setup",
  "app-check": "App Check (nothing was sent to the model)",
  model: "Model call",
}

/** Admin only: one click sends one fixed request to Gemini, with no automatic retry. */
export default function AiSmokeTestPanel() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AiTestResult | null>(null)
  const running = useRef(false)

  async function run() {
    // The ref blocks a double click that lands before React disables the button.
    if (running.current) return
    running.current = true
    setBusy(true)
    setResult(null)
    try {
      const { runAiSmokeTest } = await import("@/ai-smoke-test")
      setResult(await runAiSmokeTest())
    } catch (error) {
      setResult({ ok: false, step: "setup", code: "load-failed", message: String(error) })
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[16px] font-bold text-ink">AI test</h2>
          <p className="mt-0.5 text-xs text-muted">
            One click sends one fixed sentence to Gemini. No Coursify data is sent.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={busy}
          className="h-10 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white hover:bg-navy-hover disabled:opacity-60"
        >
          {busy ? "Calling…" : "AI test"}
        </button>
      </div>

      <div aria-live="polite">
        {result?.ok ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900">
            <p className="text-[12px] font-semibold">Model reply</p>
            <p className="mt-1 whitespace-pre-wrap break-words font-mono text-sm">{result.text}</p>
          </div>
        ) : null}
        {result && !result.ok ? (
          <div className="mt-4 rounded-xl border border-[#ead7d4] bg-[#fbf6f5] px-4 py-3 text-[#8a3b32]">
            <p className="text-[12px] font-semibold">Failed: {STEP_LABEL[result.step]}</p>
            <p className="mt-1 break-words font-mono text-[12px]">Code: {result.code}</p>
            <p className="mt-1 whitespace-pre-wrap break-words font-mono text-[12px]">{result.message}</p>
            {result.details ? (
              <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-[11px]">{result.details}</pre>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}
