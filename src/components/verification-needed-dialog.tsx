import Icons from "@/components/icons"
import NoticeDialog from "@/components/notice-dialog"
import { useApp } from "@/store"

/** Shown when an unverified member chooses Upload resource. It leads to the verification form. */
export default function VerificationNeededDialog({ onClose, onVerify }: { onClose: () => void; onVerify: () => void }) {
  const { emailVerified, verificationRequest } = useApp()

  if (verificationRequest?.status === "pending") {
    return (
      <NoticeDialog
        icon={<Icons.Clock className="h-5 w-5" />}
        title="Your verification is in progress"
        action="OK"
        onAction={onClose}
        onClose={onClose}
      >
        <p>The Coursify team is checking your SACE number. You can upload resources as soon as it is confirmed.</p>
      </NoticeDialog>
    )
  }

  return (
    <NoticeDialog
      icon={<Icons.Shield className="h-5 w-5" />}
      title="Get verified to upload resources"
      action="Get verified"
      onAction={onVerify}
      cancel="Not now"
      onClose={onClose}
    >
      <p>
        Only verified teachers can share resources on Coursify. Send your SACE registration number and your school, and
        the Coursify team will check them.
      </p>
      {!emailVerified ? (
        <p className="mt-3 rounded-lg bg-warn-soft px-3.5 py-2.5 text-[13px] text-warn">
          First, confirm your email address with the link we sent you.
        </p>
      ) : null}
    </NoticeDialog>
  )
}
