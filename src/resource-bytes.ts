import { dataUrlToBytes } from "@/documents"
import { checkFileSize } from "@/text-extraction"
import type { Resource } from "@/types"

/** Old PPT and DOC files are listed too: the reader explains how to convert them. */
export const READABLE_EXTENSIONS = ["pptx", "ppt", "docx", "doc", "pdf"]

export class FileMissingError extends Error {}

export async function readResource(resource: Resource, hydrate: (id: string) => Promise<Resource | undefined>) {
  checkFileSize(resource.fileBytes ?? 0)
  const full = await hydrate(resource.id)
  if (full?.fileData) return dataUrlToBytes(full.fileData)
  throw new FileMissingError(
    resource.localOnly
      ? "This file is only in the browser it was uploaded from."
      : "The original file could not be fetched. Check your connection and try again.",
  )
}

/** Reads a chosen file in place. It is never uploaded. */
export async function readLocalFile(file: File) {
  checkFileSize(file.size)
  return new Uint8Array(await file.arrayBuffer())
}
