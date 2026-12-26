import Icons from "@/components/icons"
import NoticeDialog from "@/components/notice-dialog"
import { FileUnavailableError } from "@/resource-download"
import { useApp } from "@/store"
import type { Resource } from "@/types"
import { useState } from "react"
import { createPortal } from "react-dom"

/** The Download button's behaviour, shared by the card and the preview. Render `notice` with it. */
export default function useResourceDownload(resource: Resource) {
  const { downloadResource, notify } = useApp()
  const [downloading, setDownloading] = useState(false)
  const [unavailable, setUnavailable] = useState<string | null>(null)
  const close = () => setUnavailable(null)

  async function download() {
    if (downloading) return
    setDownloading(true)
    try {
      const action = await downloadResource(resource.id)
      notify(action === "open" ? `Opening ${resource.title}` : `Downloading ${resource.title}`)
    } catch (error) {
      if (error instanceof FileUnavailableError) setUnavailable(error.message)
      else notify(error instanceof Error ? error.message : "Could not download that resource. Please try again.")
    } finally {
      setDownloading(false)
    }
  }

  const notice = unavailable
    ? createPortal(
        <NoticeDialog
          icon={<Icons.Alert className="h-5 w-5" />}
          title="This file isn't available to download"
          action="OK"
          onAction={close}
          onClose={close}
        >
          <p>{unavailable}</p>
        </NoticeDialog>,
        document.body,
      )
    : null

  return { downloading, download, notice }
}
