import Icons from "@/components/icons"
import QuizDraft from "@/components/quiz-draft"
import { countCharacters, QUIZ_CHARACTER_LIMIT, QUIZ_COUNTS, type QuizCount, type QuizQuestion } from "@/quiz"
import { FileMissingError, readLocalFile, readResource } from "@/resource-bytes"
import { useApp, VERIFIED_ONLY } from "@/store"
import { extractText, UNIT_LABEL, UnreadableTextError, type ExtractionResult } from "@/text-extraction"
import type { Resource } from "@/types"
import { useEffect, useRef, useState } from "react"

/** One piece of the file the teacher can tick and correct. `label` marks speaker notes and footnotes. */
type Block = { id: string; page: number; label: string; text: string; included: boolean }

type Source =
  | { phase: "empty" }
  | { phase: "reading"; name: string }
  | { phase: "error"; name: string; title: string; message: string }
  | { phase: "ready"; name: string; result: ExtractionResult }

type Draft = { questions: QuizQuestion[]; removed: number }

const formatNumber = (value: number) => value.toLocaleString("en-ZA")

function toBlocks(result: ExtractionResult): Block[] {
  return result.passages.flatMap((passage) => [
    ...(passage.text
      ? [{ id: `${passage.number}`, page: passage.number, label: "", text: passage.text, included: true }]
      : []),
    ...passage.extras.map((extra, index) => ({
      id: `${passage.number}-${index}`,
      page: passage.number,
      label: extra.label,
      text: extra.text,
      included: false,
    })),
  ])
}

/**
 * File → checked text → one request → draft quiz. Everything lives in this component's state:
 * nothing is stored, and nothing is sent before the confirmation box is ticked.
 */
export default function QuizModal({ resource, onClose }: { resource?: Resource; onClose: () => void }) {
  const { currentUser, hydrateResource, isFounder } = useApp()
  const [source, setSource] = useState<Source>({ phase: "empty" })
  const [blocks, setBlocks] = useState<Block[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [count, setCount] = useState<QuizCount>(5)
  const [generating, setGenerating] = useState(false)
  const [requestError, setRequestError] = useState("")
  const [draft, setDraft] = useState<Draft | null>(null)
  const reading = useRef<AbortController | null>(null)
  const request = useRef<AbortController | null>(null)
  const dialog = useRef<HTMLDivElement>(null)

  const allowed = Boolean(currentUser?.verified || isFounder)

  useEffect(() => {
    dialog.current?.focus()
    if (resource && allowed) {
      void read(resource.fileName ?? resource.title, () => readResource(resource, hydrateResource))
    }
    // Runs once: the file is read when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => () => {
      reading.current?.abort()
      request.current?.abort()
    },
    [],
  )

  function close() {
    const message = draft
      ? "Close this quiz? It is not saved anywhere."
      : generating
        ? "Close and cancel this quiz? The text has already been sent."
        : ""
    if (!message || window.confirm(message)) onClose()
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  async function read(name: string, load: () => Promise<Uint8Array>) {
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setSource({ phase: "reading", name })
    setBlocks([])
    setConfirmed(false)
    setRequestError("")
    try {
      const bytes = await load()
      controller.signal.throwIfAborted()
      const result = await extractText(bytes, controller.signal)
      if (controller.signal.aborted) return
      setSource({ phase: "ready", name, result })
      setBlocks(toBlocks(result))
    } catch (error) {
      if (controller.signal.aborted) return
      const known = error instanceof UnreadableTextError || error instanceof FileMissingError
      setSource({
        phase: "error",
        name,
        title: error instanceof FileMissingError ? "File unavailable" : "Unreadable file",
        message: known ? error.message : "Something unexpected stopped the file from being read.",
      })
    }
  }

  /** Any change to what would be sent needs a fresh confirmation. */
  function changeBlocks(change: (block: Block) => Block) {
    setBlocks((current) => current.map(change))
    setConfirmed(false)
  }

  const chosen = blocks
    .filter((block) => block.included && block.text.trim())
    .map((block) => ({ page: block.page, text: block.text }))
  const characters = countCharacters(chosen)
  const excess = characters - QUIZ_CHARACTER_LIMIT
  const canGenerate = allowed && confirmed && chosen.length > 0 && excess <= 0 && !generating

  async function generate() {
    // The ref blocks a double click that lands before React disables the button.
    if (!canGenerate || request.current) return
    const controller = new AbortController()
    request.current = controller
    setGenerating(true)
    setRequestError("")
    try {
      const { requestQuiz } = await import("@/quiz-request")
      const reply = await requestQuiz(chosen, count, controller.signal)
      if (controller.signal.aborted) return
      if (typeof reply === "string") setRequestError(reply)
      else setDraft(reply)
    } catch {
      setRequestError("The quiz tool could not be loaded. Nothing was sent. Check your connection and reload the page.")
    } finally {
      request.current = null
      if (!controller.signal.aborted) setGenerating(false)
    }
  }

  const busy = source.phase === "reading" || generating

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        className="animate-fade-in absolute inset-0 bg-navy/40 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={close}
      />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quiz-title"
        tabIndex={-1}
        style={{ outline: "none" }}
        className="animate-sheet-up relative flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-[0_24px_80px_rgba(18,20,28,0.18)] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="quiz-title" className="font-display text-[17px] font-bold tracking-[-0.01em] text-ink">
              {draft ? "Draft quiz" : "Create quiz"}
            </h2>
            <p className="mt-0.5 truncate text-[13px] text-muted">
              {source.phase === "empty" ? "From a PPTX, DOCX or PDF" : source.name}
            </p>
          </div>
          <button
            type="button"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-canvas hover:text-ink"
            aria-label="Close"
            onClick={close}
          >
            <Icons.Close className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {!allowed ? <p className="text-sm text-ink">{VERIFIED_ONLY}</p> : null}

          {allowed && draft && source.phase === "ready" ? (
            <QuizDraft
              questions={draft.questions}
              removed={draft.removed}
              requested={count}
              unit={source.result.unit}
              onChange={(questions) => setDraft({ ...draft, questions })}
              onBack={() => {
                if (!draft.questions.length || window.confirm("Go back to the text? This draft will be lost.")) setDraft(null)
              }}
            />
          ) : null}

          {allowed && !draft ? (
            <>
              <div className="rounded-xl border border-line bg-canvas/40 p-4">
                <label htmlFor="quiz-file" className="block text-[13px] font-semibold text-ink">
                  Use a file from this computer
                </label>
                <input
                  id="quiz-file"
                  type="file"
                  accept=".pptx,.docx,.pdf"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    // Reset so that choosing the same file again reads it again.
                    event.target.value = ""
                    if (file) void read(file.name, () => readLocalFile(file))
                  }}
                  className="mt-2 block w-full text-[12px] text-muted file:mr-3 file:h-10 file:rounded-lg file:border-0 file:bg-navy file:px-4 file:text-[13px] file:font-semibold file:text-white"
                />
                <p className="mt-2 text-[12px] text-muted">The file is read on this device. It is never uploaded.</p>
              </div>

              <div aria-live="polite">
                {source.phase === "reading" ? <p className="text-[13px] text-muted">Reading {source.name}…</p> : null}
                {source.phase === "error" ? (
                  <Problem title={source.title} message={`${source.name}: ${source.message}`} />
                ) : null}
              </div>

              {source.phase === "ready" ? (
                <>
                  <TextReview
                    result={source.result}
                    blocks={blocks}
                    disabled={generating}
                    onText={(id, text) => changeBlocks((block) => (block.id === id ? { ...block, text } : block))}
                    onInclude={(id, included) =>
                      changeBlocks((block) => (block.id === id ? { ...block, included } : block))
                    }
                    onIncludeAll={(included) => changeBlocks((block) => ({ ...block, included }))}
                  />

                  <div aria-live="polite">
                    <p className="text-[13px] text-muted">
                      Selected: {formatNumber(characters)} of {formatNumber(QUIZ_CHARACTER_LIMIT)} characters
                    </p>
                    {excess > 0 ? (
                      <Problem
                        title="Too much text"
                        message={`Untick pages or shorten the text by at least ${formatNumber(excess)} characters. Nothing is cut off automatically.`}
                      />
                    ) : null}
                    {!chosen.length ? <p className="mt-1 text-[13px] text-warn">Tick at least one page.</p> : null}
                  </div>

                  <div className="rounded-xl border border-line p-4">
                    <label className="flex cursor-pointer items-start gap-3 text-[14px] font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        disabled={generating}
                        onChange={(event) => setConfirmed(event.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0 accent-navy"
                      />
                      I have the right to use this content and it contains no learner names or personal information
                    </label>
                    <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
                      When you choose Generate quiz, the ticked text is sent to Google Gemini (free tier). Google may use it
                      to improve its products, and people may read it. Not available in the European Economic Area,
                      Switzerland or the United Kingdom.{" "}
                      <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-navy underline">
                        Privacy Policy
                      </a>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <fieldset disabled={generating} className="flex items-center gap-4 text-[14px] text-ink">
                      <legend className="float-left mr-4 text-[13px] font-semibold">Questions</legend>
                      {QUIZ_COUNTS.map((value) => (
                        <label key={value} className="flex min-h-10 cursor-pointer items-center gap-2">
                          <input
                            type="radio"
                            name="quiz-count"
                            checked={count === value}
                            onChange={() => setCount(value)}
                            className="h-4 w-4 accent-navy"
                          />
                          {value}
                        </label>
                      ))}
                    </fieldset>
                    <button
                      type="button"
                      disabled={!canGenerate}
                      onClick={() => void generate()}
                      className="min-h-11 rounded-lg bg-navy px-5 text-[14px] font-semibold text-white hover:bg-navy-hover disabled:opacity-50"
                    >
                      {generating ? "Generating…" : "Generate quiz"}
                    </button>
                  </div>

                  <div aria-live="polite">
                    {generating ? (
                      <p className="text-[13px] text-muted">Writing the draft. This can take up to a minute.</p>
                    ) : null}
                    {requestError ? <Problem title="No quiz was created" message={requestError} /> : null}
                  </div>
                </>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function Problem({ title, message }: { title: string; message: string }) {
  return (
    <div className="mt-2 rounded-xl border border-[#ead7d4] bg-[#fbf6f5] px-4 py-3 text-[#8a3b32]">
      <p className="text-sm font-bold">{title}</p>
      <p className="mt-1 break-words text-[13px]">{message}</p>
    </div>
  )
}

function TextReview({
  result,
  blocks,
  disabled,
  onText,
  onInclude,
  onIncludeAll,
}: {
  result: ExtractionResult
  blocks: Block[]
  disabled: boolean
  onText: (id: string, text: string) => void
  onInclude: (id: string, included: boolean) => void
  onIncludeAll: (included: boolean) => void
}) {
  const unit = UNIT_LABEL[result.unit]
  return (
    <section aria-labelledby="quiz-text-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="quiz-text-title" className="text-sm font-semibold text-ink">
          Check the text
        </h3>
        <div className="flex gap-4 text-[13px] font-semibold text-navy">
          <button type="button" disabled={disabled} onClick={() => onIncludeAll(true)} className="hover:underline">
            Tick all
          </button>
          <button type="button" disabled={disabled} onClick={() => onIncludeAll(false)} className="hover:underline">
            Untick all
          </button>
        </div>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Untick what you do not want to send, correct mistakes, and remove any names. Speaker notes and footnotes start
        unticked.
      </p>
      {result.warnings.length ? (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12px] text-muted">
          {result.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}
      <ol className="mt-3 space-y-4">
        {result.passages.map((passage) => (
          <li key={passage.number} className="space-y-2">
            {passage.notes.length ? (
              <p className="text-[12px] text-warn">
                {unit} {passage.number}: {passage.notes.join(" ")}
              </p>
            ) : null}
            {blocks
              .filter((block) => block.page === passage.number)
              .map((block) => {
                const name = `${unit} ${block.page}${block.label ? `, ${block.label.toLowerCase()}` : ""}`
                return (
                  <div
                    key={block.id}
                    className={`rounded-xl border border-line p-3 ${block.label ? "ml-4 bg-navy-soft/40 sm:ml-8" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex min-h-8 cursor-pointer items-center gap-2.5 text-[13px] font-semibold text-ink">
                        <input
                          type="checkbox"
                          checked={block.included}
                          disabled={disabled}
                          onChange={(event) => onInclude(block.id, event.target.checked)}
                          className="h-4 w-4 accent-navy"
                        />
                        {name}
                      </label>
                      <span className="font-mono text-[11px] text-muted">{formatNumber(block.text.length)}</span>
                    </div>
                    <textarea
                      aria-label={`Text of ${name}`}
                      value={block.text}
                      disabled={disabled}
                      rows={Math.min(10, Math.max(2, block.text.split("\n").length + 1))}
                      onChange={(event) => onText(block.id, event.target.value)}
                      className={`mt-2 w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-relaxed text-ink outline-none focus:border-navy ${
                        block.included ? "" : "opacity-50"
                      }`}
                    />
                  </div>
                )
              })}
          </li>
        ))}
      </ol>
    </section>
  )
}
