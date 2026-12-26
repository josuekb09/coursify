import {
  DRAFT_NOTICE,
  PART_TITLE,
  quizToText,
  sourceLine,
  type QuizPart,
  type QuizQuestion,
} from "@/quiz"
import type { PassageUnit } from "@/text-extraction"
import { useState } from "react"
import { createPortal, flushSync } from "react-dom"

const PARTS: QuizPart[] = ["questions", "memorandum"]

/** The checked questions: edit, remove, then copy or print the questions and the memorandum separately. */
export default function QuizDraft({
  questions,
  removed,
  requested,
  unit,
  onChange,
  onBack,
}: {
  questions: QuizQuestion[]
  removed: number
  requested: number
  unit: PassageUnit
  onChange: (questions: QuizQuestion[]) => void
  onBack: () => void
}) {
  const [received] = useState(questions.length + removed)
  const [status, setStatus] = useState("")
  const [printing, setPrinting] = useState<QuizPart>("questions")

  function edit(index: number, patch: Partial<QuizQuestion>) {
    onChange(questions.map((item, position) => (position === index ? { ...item, ...patch } : item)))
  }

  async function copy(part: QuizPart) {
    try {
      await navigator.clipboard.writeText(quizToText(part, questions, unit))
      setStatus(`${PART_TITLE[part]} copied.`)
    } catch {
      setStatus("Your browser blocked copying. Use Print instead.")
    }
  }

  function print(part: QuizPart) {
    // The sheet must be on the page before the print window opens.
    flushSync(() => setPrinting(part))
    window.print()
  }

  return (
    <div className="space-y-5">
      <p className="rounded-xl bg-warn-soft px-4 py-3 text-[14px] font-semibold text-warn">{DRAFT_NOTICE}</p>

      {removed || received < requested ? (
        <div role="status" className="space-y-1 text-[13px] text-ink">
          {removed ? (
            <p>
              {removed === 1 ? "1 question was" : `${removed} questions were`} removed because the quote could not be
              found on the stated page, or the question was incomplete.
            </p>
          ) : null}
          {received < requested ? (
            <p>
              The AI wrote {received} of the {requested} questions you asked for.
            </p>
          ) : null}
        </div>
      ) : null}

      {questions.length ? (
        <>
          <ol className="space-y-4">
            {questions.map((item, index) => (
              // Questions have no id; the list only shrinks and every field is controlled.
              <li key={index} className="rounded-xl border border-line p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[13px] font-semibold text-ink">Question {index + 1}</p>
                  <button
                    type="button"
                    aria-label={`Delete question ${index + 1}`}
                    onClick={() => onChange(questions.filter((_, position) => position !== index))}
                    className="min-h-8 text-[13px] font-semibold text-[#8a3b32] hover:underline"
                  >
                    Delete
                  </button>
                </div>
                <Field label={`Question ${index + 1}`} value={item.question} onChange={(question) => edit(index, { question })} />
                <p className="mt-3 text-[13px] font-semibold text-ink">Answer</p>
                <Field label={`Answer ${index + 1}`} value={item.answer} onChange={(answer) => edit(index, { answer })} />
                <p className="mt-3 border-l-2 border-navy pl-3 text-[13px] leading-relaxed text-muted">
                  {sourceLine(item, unit)}
                </p>
              </li>
            ))}
          </ol>

          <div className="grid gap-3 sm:grid-cols-2">
            {PARTS.map((part) => (
              <div key={part} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
                <p className="text-[13px] font-semibold text-ink">{PART_TITLE[part]}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-label={`Copy ${PART_TITLE[part].toLowerCase()}`}
                    onClick={() => void copy(part)}
                    className="min-h-10 rounded-lg border border-line px-3 text-[13px] font-medium text-ink hover:border-line-strong"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    aria-label={`Print ${PART_TITLE[part].toLowerCase()}`}
                    onClick={() => print(part)}
                    className="min-h-10 rounded-lg bg-navy px-3 text-[13px] font-semibold text-white hover:bg-navy-hover"
                  >
                    Print
                  </button>
                </div>
              </div>
            ))}
          </div>
          <p role="status" className="min-h-5 text-[13px] text-muted">
            {status}
          </p>
          {createPortal(<PrintSheet part={printing} questions={questions} unit={unit} />, document.body)}
        </>
      ) : (
        <p className="text-sm text-ink">No questions are left. Go back to the text to try other pages.</p>
      )}

      <button type="button" onClick={onBack} className="min-h-10 text-[13px] font-semibold text-navy hover:underline">
        Back to the text
      </button>
    </div>
  )
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <textarea
      aria-label={label}
      value={value}
      rows={2}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1.5 w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-[14px] leading-relaxed text-ink outline-none focus:border-navy"
    />
  )
}

/** Hidden on screen. `.print-sheet` in index.css hides the rest of the app on paper. */
function PrintSheet({ part, questions, unit }: { part: QuizPart; questions: QuizQuestion[]; unit: PassageUnit }) {
  return (
    <div className="print-sheet hidden bg-white text-[12pt] leading-relaxed text-black print:block">
      <h1 className="text-[18pt] font-bold">{PART_TITLE[part]}</h1>
      <p className="mt-1 text-[10pt]">{DRAFT_NOTICE}</p>
      <ol className="mt-6 list-decimal space-y-6 pl-6">
        {questions.map((item, index) => (
          <li key={index} className="break-inside-avoid whitespace-pre-wrap pl-1">
            {part === "questions" ? item.question : item.answer}
            {part === "memorandum" ? <p className="text-[10pt]">{sourceLine(item, unit)}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  )
}
