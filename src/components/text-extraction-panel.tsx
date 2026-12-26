import { extensionOf } from "@/formats"
import { FileMissingError, READABLE_EXTENSIONS, readLocalFile, readResource } from "@/resource-bytes"
import { useApp } from "@/store"
import { extractText, UNIT_LABEL, UnreadableTextError, type ExtractionResult } from "@/text-extraction"
import { useEffect, useMemo, useRef, useState } from "react"

type State =
  | { phase: "idle" }
  | { phase: "reading"; name: string }
  | { phase: "error"; name: string; title: string; message: string }
  | { phase: "done"; name: string; result: ExtractionResult }

const formatCount = (value: number) => `${value.toLocaleString("en-ZA")} character${value === 1 ? "" : "s"}`

/** Admin-only check of what can be read from a file. The text lives in this component's state only. */
export default function TextExtractionPanel() {
  const { hydrateResource, resources } = useApp()
  const [selectedId, setSelectedId] = useState("")
  const [state, setState] = useState<State>({ phase: "idle" })
  const running = useRef<AbortController | null>(null)

  const readable = useMemo(
    () =>
      resources
        .filter((item) => item.hasFile && READABLE_EXTENSIONS.includes(extensionOf(item.fileName ?? "")))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [resources],
  )

  useEffect(() => () => running.current?.abort(), [])

  async function run(name: string, load: () => Promise<Uint8Array>) {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    setState({ phase: "reading", name })
    try {
      const bytes = await load()
      controller.signal.throwIfAborted()
      const result = await extractText(bytes, controller.signal)
      if (!controller.signal.aborted) setState({ phase: "done", name, result })
    } catch (error) {
      if (controller.signal.aborted) return
      const known = error instanceof UnreadableTextError || error instanceof FileMissingError
      setState({
        phase: "error",
        name,
        title: error instanceof FileMissingError ? "File unavailable" : "Unreadable text",
        message: known ? error.message : "Something unexpected stopped the file from being read.",
      })
    }
  }

  function cancel() {
    running.current?.abort()
    setState({ phase: "idle" })
  }

  const selected = readable.find((item) => item.id === selectedId)
  const reading = state.phase === "reading"

  return (
    <section className="mt-8 rounded-2xl border border-line bg-surface p-6 shadow-sm">
      <h2 className="font-display text-[16px] font-bold text-ink">Extracted text</h2>
      <p className="mt-0.5 text-xs text-muted">
        PPTX, DOCX and PDF, read in this browser. The text is neither saved nor sent.
      </p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-canvas/40 p-4">
          <label htmlFor="extraction-resource" className="block text-[12px] font-semibold text-ink">
            A Coursify resource
          </label>
          <div className="mt-2 flex gap-2">
            <select
              id="extraction-resource"
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-[13px] text-ink outline-none focus:border-navy"
            >
              <option value="">{readable.length ? "Choose…" : "No PPTX, DOCX or PDF files"}</option>
              {readable.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} ({extensionOf(item.fileName ?? "").toUpperCase()}
                  {item.localOnly ? ", author's device" : ""})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!selected || reading}
              onClick={() => selected && void run(selected.title, () => readResource(selected, hydrateResource))}
              className="h-10 rounded-lg bg-navy px-4 text-[13px] font-semibold text-white hover:bg-navy-hover disabled:opacity-60"
            >
              Read
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-canvas/40 p-4">
          <label htmlFor="extraction-file" className="block text-[12px] font-semibold text-ink">
            A file on this computer
          </label>
          <input
            id="extraction-file"
            type="file"
            accept=".pptx,.docx,.pdf"
            disabled={reading}
            onChange={(event) => {
              const file = event.target.files?.[0]
              // Reset so that choosing the same file again reads it again.
              event.target.value = ""
              if (!file) return
              void run(file.name, () => readLocalFile(file))
            }}
            className="mt-2 block w-full text-[12px] text-muted file:mr-3 file:h-10 file:rounded-lg file:border-0 file:bg-navy file:px-4 file:text-[13px] file:font-semibold file:text-white"
          />
          <p className="mt-2 text-[11px] text-muted">Read on this device: it is neither uploaded nor sent.</p>
        </div>
      </div>

      <div aria-live="polite">
        {state.phase === "reading" ? (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-[13px] text-ink">
            <span className="min-w-0 truncate">Reading {state.name}…</span>
            <button type="button" onClick={cancel} className="font-semibold text-navy hover:underline">
              Cancel
            </button>
          </div>
        ) : null}
        {state.phase === "error" ? (
          <div className="mt-5 rounded-xl border border-[#ead7d4] bg-[#fbf6f5] px-4 py-3 text-[#8a3b32]">
            <p className="text-sm font-bold">{state.title}</p>
            <p className="mt-1 break-words text-[13px]">
              {state.name}: {state.message}
            </p>
          </div>
        ) : null}
      </div>

      {state.phase === "done" ? <ExtractedText name={state.name} result={state.result} onClear={cancel} /> : null}
    </section>
  )
}

function ExtractedText({ name, result, onClear }: { name: string; result: ExtractionResult; onClear: () => void }) {
  const label = UNIT_LABEL[result.unit]
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-semibold text-ink">{name}</p>
        <p className="font-mono text-[12px] text-muted">
          {result.passages.length} × {label.toLowerCase()} · {formatCount(result.characters)}
          <button type="button" onClick={onClear} className="ml-3 font-sans font-semibold text-navy hover:underline">
            Clear
          </button>
        </p>
      </div>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12px] text-muted">
        {result.warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
      <ol
        tabIndex={0}
        aria-label="Extracted text"
        className="mt-3 max-h-[70dvh] divide-y divide-line overflow-y-auto rounded-xl border border-line"
      >
        {result.passages.map((passage) => (
          <li key={passage.number} className="px-4 py-3">
            <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-muted">
              <span className="font-semibold text-navy">
                {label} {passage.number}
              </span>
              <span>{formatCount(passage.text.length)}</span>
            </div>
            {passage.text ? (
              <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink">{passage.text}</p>
            ) : null}
            {passage.extras.map((extra) => (
              <div key={extra.label} className="mt-2.5 rounded-lg border-l-2 border-navy bg-navy-soft/50 px-3 py-2">
                <div className="flex flex-wrap justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-navy">{extra.label}</span>
                  <span className="font-mono text-muted">{formatCount(extra.text.length)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink">{extra.text}</p>
              </div>
            ))}
            {passage.notes.length ? <p className="mt-1.5 text-[12px] text-warn">{passage.notes.join(" ")}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  )
}
