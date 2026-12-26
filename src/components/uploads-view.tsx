import QuizModal from "@/components/quiz-modal"
import Icons from "@/components/icons"
import { ResourceFeed } from "@/components/dashboard"
import { useApp } from "@/store"
import { filterResources } from "@/utils"
import { useMemo, useState } from "react"
import { createPortal } from "react-dom"

export default function UploadsView({
  query,
  onAuthor,
}: {
  query: string
  onAuthor: (id: string) => void
}) {
  const { currentUser, isFounder, myResources } = useApp()
  const [quizOpen, setQuizOpen] = useState(false)
  const [subject, setSubject] = useState("All")
  const filtered = useMemo(
    () => filterResources(myResources, query, subject),
    [myResources, query, subject],
  )

  return (
    <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
      {currentUser?.verified || isFounder ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Draft a quiz from your own material</p>
            <p className="mt-0.5 text-[13px] text-muted">
              Use Create quiz on a PPTX, DOCX or PDF below, or a file that stays on this computer.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setQuizOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3.5 py-2 text-[13px] font-semibold text-navy hover:border-line-strong"
          >
            <Icons.File className="h-4 w-4" />
            Use a file from this computer
          </button>
        </div>
      ) : null}
      <ResourceFeed
        title="My Uploads"
        subtitle="Manage the materials you have added to Coursify. Delete anything you no longer need."
        resources={filtered}
        subject={subject}
        onSubject={setSubject}
        onAuthor={onAuthor}
        empty="You have not uploaded any materials yet."
        emptyHint="Use Upload resource to add a file or a link."
      />
      {quizOpen ? createPortal(<QuizModal onClose={() => setQuizOpen(false)} />, document.body) : null}
    </main>
  )
}
