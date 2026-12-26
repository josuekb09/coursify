import type { Resource } from "@/types"
import { isHttpUrl } from "@/utils"

/** There is no file to give this person. The message is shown to them as it is. */
export class FileUnavailableError extends Error {}

export function canDeliver(resource: Resource) {
  return Boolean(
    resource.fileData ||
      (resource.fileUrl && isHttpUrl(resource.fileUrl)) ||
      (resource.sourceUrl && isHttpUrl(resource.sourceUrl)),
  )
}

export function unavailableMessage(resource: Resource, isOwner: boolean, author: string) {
  if (!resource.localOnly) return "We couldn't reach this file. Check your connection and try again later."
  return isOwner
    ? "This file is only saved in the browser you uploaded it from. Open Coursify there, or upload the file again to share it."
    : `This file is only saved on the author's device, so it can't be downloaded. Ask ${author} to upload it again.`
}

/** Counts a download only once the file has been handed over. */
export async function deliverAndCount<T>(
  resource: Resource,
  message: string,
  deliver: (resource: Resource) => Promise<T>,
  count: () => void,
) {
  if (!canDeliver(resource)) throw new FileUnavailableError(message)
  const result = await deliver(resource)
  count()
  return result
}
