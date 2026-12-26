import { isZipBytes, parseRels, relatedPath, relsFor, slideOrder, unzip, ZipTooLargeError } from "@/documents"

/**
 * Reads the text of a PPTX, DOCX or PDF entirely in the browser, one passage per slide or page.
 * Nothing here is stored, sent or logged.
 */

export const EXTRACTION_LIMITS = {
  fileBytes: 20 * 1024 * 1024,
  unzippedBytes: 100 * 1024 * 1024,
  xmlBytes: 20 * 1024 * 1024,
  passages: 300,
  characters: 300_000,
}

/** "approx-page": Word files do not store real page numbers, only where Word last broke pages. */
export type PassageUnit = "slide" | "page" | "approx-page" | "section"

export const UNIT_LABEL: Record<PassageUnit, string> = {
  slide: "Slide",
  page: "Page",
  "approx-page": "Approximate page",
  section: "Section",
}

/** Speaker notes and footnotes, kept apart from the text of their slide or page. */
export type PassageExtra = { label: string; text: string }

/** `notes` are remarks about the reading itself (picture not read, page scanned…). */
export type Passage = { number: number; text: string; extras: PassageExtra[]; notes: string[] }

export type ExtractionResult = {
  unit: PassageUnit
  passages: Passage[]
  characters: number
  warnings: string[]
}

export class UnreadableTextError extends Error {}

const decoder = new TextDecoder("utf-8")

export async function extractText(bytes: Uint8Array, signal?: AbortSignal): Promise<ExtractionResult> {
  checkFileSize(bytes.length)
  let result: ExtractionResult
  if (isPdf(bytes)) result = await extractPdf(bytes, signal)
  else if (isZipBytes(bytes)) result = await extractOffice(bytes, signal)
  else if (isOleFile(bytes)) {
    throw new UnreadableTextError("This is an old Office format (PPT, DOC) or a password-protected file. Save it as PPTX, DOCX or PDF first.")
  } else throw new UnreadableTextError("Only PPTX, DOCX and PDF files are supported.")

  signal?.throwIfAborted()
  if (!result.passages.some((passage) => passage.text || passage.extras.length)) {
    throw new UnreadableTextError("No text found: the file is empty, scanned or made of images.")
  }
  return applyTextLimit(result)
}

export function checkFileSize(size: number) {
  if (size > EXTRACTION_LIMITS.fileBytes) {
    const megabytes = (size / 1_048_576).toFixed(1)
    throw new UnreadableTextError(`This file is too large (${megabytes} MB). The limit is 20 MB.`)
  }
}

function applyTextLimit(result: ExtractionResult): ExtractionResult {
  let remaining = EXTRACTION_LIMITS.characters
  const passages: Passage[] = []
  let cut = false
  const take = (text: string) => {
    if (text.length > remaining) cut = true
    const kept = text.slice(0, remaining)
    remaining -= kept.length
    return kept
  }
  for (const passage of result.passages) {
    const text = take(passage.text)
    const extras = passage.extras.map((extra) => ({ ...extra, text: take(extra.text) })).filter((extra) => extra.text)
    if (cut && !text && !extras.length) break
    passages.push({ ...passage, text, extras, notes: cut ? [...passage.notes, "Text cut off here."] : passage.notes })
    if (cut) break
  }
  const warnings = [...result.warnings]
  if (cut) warnings.push("Limit of 300 000 characters reached: the rest of the file is not shown.")
  return { ...result, passages, warnings, characters: EXTRACTION_LIMITS.characters - remaining }
}

function isPdf(bytes: Uint8Array) {
  return decoder.decode(bytes.subarray(0, 1024)).includes("%PDF-")
}

function isOleFile(bytes: Uint8Array) {
  return [0xd0, 0xcf, 0x11, 0xe0].every((value, index) => bytes[index] === value)
}

function tidy(text: string) {
  return text
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u00AD]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Lets the page repaint and the Cancel button work between slides or pages. */
async function pause(signal?: AbortSignal) {
  await new Promise((resolve) => setTimeout(resolve, 0))
  signal?.throwIfAborted()
}

// ─── XML helpers (childNodes only, so the same code runs in tests) ─────────────

function children(node: Node): Element[] {
  return Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1)
}

function child(node: Node, name: string) {
  return children(node).find((item) => item.localName === name)
}

function has(node: Node, name: string): boolean {
  return children(node).some((item) => item.localName === name || (item.localName !== "Fallback" && has(item, name)))
}

function attribute(node: Element | undefined, name: string) {
  const found = node && Array.from(node.attributes).find((item) => item.localName === name || item.name === name)
  return found?.value ?? ""
}

function parseXml(bytes: Uint8Array) {
  if (bytes.length > EXTRACTION_LIMITS.xmlBytes) throw new ZipTooLargeError("xml part too large")
  const root = new DOMParser().parseFromString(decoder.decode(bytes), "application/xml").documentElement
  if (!root || root.localName === "parsererror" || root.getElementsByTagName("parsererror").length) throw new Error("invalid xml")
  return root
}

// ─── Equations (Office MathML → one readable line) ──────────────────────────────

function mathText(node: Node): string {
  const part = (parent: Node, name: string) => {
    const item = child(parent, name)
    return item ? mathText(item) : ""
  }
  // "2x²" squares only x, so a base such as 2x stays bare; anything with an operator is grouped.
  const groupBase = (value: string) => (/^[\p{L}\p{N}.,]*$/u.test(value) ? value : group(value))
  const pieces = children(node).map((item) => {
    const base = () => part(item, "e")
    const sub = () => (part(item, "sub") ? `_${group(part(item, "sub"))}` : "")
    const sup = () => (part(item, "sup") ? `^${group(part(item, "sup"))}` : "")
    switch (item.localName) {
      case "t":
        return item.textContent ?? ""
      case "f":
        return `${group(part(item, "num"))}/${group(part(item, "den"))}`
      case "sSup":
      case "sSub":
      case "sSubSup":
        return `${groupBase(base())}${sub()}${sup()}`
      case "rad":
        return part(item, "deg") ? `√[${part(item, "deg")}](${base()})` : `√(${base()})`
      case "nary":
        return `${attribute(child(child(item, "naryPr") ?? item, "chr"), "val") || "∫"}${sub()}${sup()} ${base()}`
      case "d": {
        const settings = child(item, "dPr") ?? item
        const open = child(settings, "begChr")
        const close = child(settings, "endChr")
        const inner = children(item).filter((entry) => entry.localName === "e").map(mathText).join("; ")
        return `${open ? attribute(open, "val") : "("}${inner}${close ? attribute(close, "val") : ")"}`
      }
      case "m":
        return `[${children(item)
          .filter((row) => row.localName === "mr")
          .map((row) => children(row).filter((entry) => entry.localName === "e").map(mathText).join(", "))
          .join("; ")}]`
      default:
        return mathText(item)
    }
  })
  return joinMath(children(node), pieces)
}

/** Parentheses around anything but one number or one letter: /2a would read as "÷ 2 × a". */
function group(value: string) {
  return !value || /^(\p{N}+([.,]\p{N}+)?|\p{L})$/u.test(value) || isWrapped(value) ? value : `(${value})`
}

function isWrapped(value: string) {
  if (!value.startsWith("(")) return false
  let depth = 0
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === "(") depth += 1
    if (value[i] === ")") depth -= 1
    if (depth === 0) return i === value.length - 1
  }
  return false
}

/** Keeps a fraction apart from what touches it: (1/2)x, not 1/2x, and 2 1/2, not 21/2. */
function joinMath(items: Element[], pieces: string[]) {
  return pieces.reduce((line, piece, index) => {
    if (items[index].localName !== "f") return line + piece
    const next = pieces.slice(index + 1).find(Boolean) ?? ""
    const touchesNext = /^[\p{L}\p{N}(√]/u.test(next)
    if (!touchesNext && /\p{N}$/u.test(line) && /^\p{N}+\/\p{N}+$/u.test(piece)) return `${line} ${piece}`
    return line + (touchesNext || /[\p{L}\p{N})]$/u.test(line) ? `(${piece})` : piece)
  }, "")
}

// ─── PPTX and DOCX ──────────────────────────────────────────────────────────────

async function extractOffice(bytes: Uint8Array, signal?: AbortSignal) {
  try {
    // Pictures, fonts and media are never decompressed.
    const zip = await unzip(bytes, {
      want: (name) =>
        /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/([^/]+\.xml|_rels\/[^/]+\.rels)|notesSlides\/[^/]+\.xml)$/i.test(name) ||
        /^word\/(document|footnotes|endnotes)\.xml$/.test(name),
      maxBytes: EXTRACTION_LIMITS.unzippedBytes,
    })
    signal?.throwIfAborted()
    if (zip.has("word/document.xml")) return extractDocx(zip)
    if (zip.has("ppt/presentation.xml")) return await extractPptx(zip, signal)
  } catch (error) {
    if (signal?.aborted || error instanceof UnreadableTextError) throw error
    if (error instanceof ZipTooLargeError) {
      throw new UnreadableTextError("The unpacked content of this file is too large.")
    }
    throw new UnreadableTextError("This file is damaged or protected.")
  }
  throw new UnreadableTextError("This file is neither a PPTX nor a DOCX.")
}

async function extractPptx(zip: Map<string, Uint8Array>, signal?: AbortSignal): Promise<ExtractionResult> {
  const order = slideOrder(zip)
  const passages: Passage[] = []
  for (const [index, path] of order.slice(0, EXTRACTION_LIMITS.passages).entries()) {
    await pause(signal)
    const notes: string[] = []
    const xml = zip.get(path)
    let text = ""
    if (!xml) notes.push("Slide missing from the file.")
    else {
      try {
        const slide = parseXml(xml)
        text = tidy(slideBlocks(slide).join("\n"))
        if (attribute(slide, "show") === "0") notes.push("Hidden slide.")
        if (has(slide, "relIds")) notes.push("SmartArt not read.")
        if (has(slide, "chart")) notes.push("Chart not read.")
        if (has(slide, "oleObj")) notes.push("Embedded object not read.")
        if (has(slide, "pic")) notes.push("Picture not read.")
      } catch (error) {
        if (error instanceof ZipTooLargeError) throw error
        notes.push("Unreadable text: damaged slide.")
      }
    }
    if (!text && notes.length === 0) notes.push("No text.")
    const extras: PassageExtra[] = []
    try {
      const spoken = speakerNotes(zip, path)
      if (spoken) extras.push({ label: "Speaker notes", text: spoken })
    } catch (error) {
      if (error instanceof ZipTooLargeError) throw error
      notes.push("Speaker notes could not be read.")
    }
    passages.push({ number: index + 1, text, extras, notes })
  }
  const warnings: string[] = []
  if (order.length > passages.length) warnings.push(`Only the first 300 of ${order.length} slides were read.`)
  return { unit: "slide", passages, characters: 0, warnings }
}

function speakerNotes(zip: Map<string, Uint8Array>, slidePath: string) {
  const rels = zip.get(relsFor(slidePath))
  if (!rels) return ""
  const folder = slidePath.slice(0, slidePath.lastIndexOf("/"))
  const xml = zip.get(relatedPath(parseRels(decoder.decode(rels)), folder, "notesSlide"))
  if (!xml) return ""
  // The notes page also holds a slide thumbnail, a date and a page number: keep only the notes.
  const bodies = (node: Node): Element[] =>
    children(node).flatMap((item) =>
      item.localName === "sp" ? (placeholderType(item) === "body" ? [item] : []) : bodies(item),
    )
  return tidy(bodies(parseXml(xml)).flatMap(slideBlocks).join("\n"))
}

function placeholderType(shape: Element) {
  return attribute(child(child(child(shape, "nvSpPr") ?? shape, "nvPr") ?? shape, "ph"), "type")
}

const FOOTER_PLACEHOLDERS = ["dt", "ftr", "sldNum", "hdr"]

function slideBlocks(node: Node): string[] {
  return children(node).flatMap((item) => {
    if (item.localName === "Fallback") return []
    if (item.localName === "sp" && FOOTER_PLACEHOLDERS.includes(placeholderType(item))) return []
    if (item.localName === "tr") {
      const cells = children(item).filter((cell) => cell.localName === "tc")
      return [cells.map((cell) => slideBlocks(cell).join(" ").replace(/\n/g, " ").trim()).join(" | ")]
    }
    if (item.localName === "p") return [slideParagraph(item)]
    return slideBlocks(item)
  })
}

function slideParagraph(node: Node): string {
  return children(node)
    .map((item) => {
      if (item.localName === "Fallback") return ""
      if (item.localName === "t") return item.textContent ?? ""
      if (item.localName === "br") return "\n"
      if (item.localName === "oMath") return mathText(item)
      return slideParagraph(item)
    })
    .join("")
}

/** Marks a page change inside collected Word text; tidy() removes any that are left over. */
const BREAK = "\u000C"

/** Marks where a footnote is called, as \u0001kind:id\u0001. XML text can never contain \u0001. */
const NOTE_CALL = /\u0001(footnote|endnote):([^\u0001]*)\u0001/g
const NOTE_LABEL = { footnote: "Footnote", endnote: "Endnote" }
type NoteKind = keyof typeof NOTE_LABEL

function readNotes(zip: Map<string, Uint8Array>, kind: NoteKind) {
  const texts = new Map<string, string>()
  const xml = zip.get(`word/${kind}s.xml`)
  if (!xml) return texts
  for (const note of children(parseXml(xml))) {
    const text = wordBlocks(note, "section").join("\n").split(BREAK).join("\n").replace(NOTE_CALL, "")
    if (note.localName === kind) texts.set(attribute(note, "id"), tidy(text))
  }
  return texts
}

function extractDocx(zip: Map<string, Uint8Array>): ExtractionResult {
  const root = parseXml(zip.get("word/document.xml") ?? new Uint8Array())
  const body = child(root, "body")
  if (!body) throw new Error("missing body")

  // Word records where it last broke pages. Without that, use manual page breaks, then sections.
  const mode = has(body, "lastRenderedPageBreak") ? "rendered" : hasManualBreak(body) ? "manual" : "section"
  const pages = wordBlocks(body, mode).join("\n").split(BREAK)
  const warnings: string[] = []
  const noteTexts = { footnote: new Map<string, string>(), endnote: new Map<string, string>() }
  for (const kind of ["footnote", "endnote"] as const) {
    try {
      noteTexts[kind] = readNotes(zip, kind)
    } catch (error) {
      if (error instanceof ZipTooLargeError) throw error
      warnings.push(`${NOTE_LABEL[kind]}s could not be read.`)
    }
  }
  const counts = { footnote: 0, endnote: 0 }
  const passages = pages.slice(0, EXTRACTION_LIMITS.passages).map((page, index) => {
    // Notes are numbered in the order they are called, as Word does by default.
    const extras: PassageExtra[] = []
    for (const [, kind, id] of page.matchAll(NOTE_CALL) as Iterable<[string, NoteKind, string]>) {
      counts[kind] += 1
      const note = noteTexts[kind].get(id)
      if (note) extras.push({ label: `${NOTE_LABEL[kind]} ${counts[kind]}`, text: note })
    }
    const text = tidy(page.replace(NOTE_CALL, ""))
    return { number: index + 1, text, extras, notes: text ? [] : ["No text."] }
  })

  if (mode === "rendered") warnings.push("Page numbers are approximate: a DOCX does not store real ones.")
  if (mode === "manual") warnings.push("Page numbers are approximate: only manual page breaks are known.")
  if (mode === "section") warnings.push("This DOCX gives no page information: the text is numbered by section.")
  warnings.push("Headers, footers and automatic list numbers are not read.")
  if (has(body, "drawing") || has(body, "pict")) warnings.push("Pictures, charts and SmartArt are not read.")
  if (has(body, "object")) warnings.push("Embedded objects are not read (old equations, for example).")
  if (pages.length > passages.length) warnings.push(`Only the first 300 of ${pages.length} parts were read.`)
  return { unit: mode === "section" ? "section" : "approx-page", passages, characters: 0, warnings }
}

type BreakMode = "rendered" | "manual" | "section"

function isOn(node: Element | undefined) {
  return Boolean(node) && !["0", "false", "off"].includes(attribute(node, "val"))
}

function hasManualBreak(node: Node): boolean {
  return children(node).some(
    (item) =>
      (item.localName === "br" && attribute(item, "type") === "page") ||
      (item.localName === "pPr" && isOn(child(item, "pageBreakBefore"))) ||
      (item.localName !== "Fallback" && hasManualBreak(item)),
  )
}

const WORD_SKIPPED = ["Fallback", "del", "moveFrom", "rPr", "sectPr", "tblPr", "trPr", "tcPr"]

function wordBlocks(node: Node, mode: BreakMode): string[] {
  return children(node).flatMap((item) => {
    if (WORD_SKIPPED.includes(item.localName)) return []
    if (item.localName === "p") return [wordParagraph(item, mode)]
    if (item.localName === "tr") return [wordRow(item, mode)]
    return wordBlocks(item, mode)
  })
}

function wordRow(row: Element, mode: BreakMode) {
  const cells = tableCells(row).map((cell) => wordBlocks(cell, mode).join(" "))
  // Every cell of a row that crosses a page repeats the break, so count the row only once.
  const breaks = Math.max(0, ...cells.map((cell) => cell.split(BREAK).length - 1))
  const startsNewPage = cells.some((cell) => /^ *\u000C/.test(cell))
  const text = cells.map((cell) => cell.replace(/\s+/g, " ").trim()).join(" | ")
  return startsNewPage ? BREAK.repeat(breaks) + text : text + BREAK.repeat(breaks)
}

function tableCells(row: Node): Element[] {
  return children(row).flatMap((item) =>
    item.localName === "tc" ? [item] : ["sdt", "sdtContent", "customXml"].includes(item.localName) ? tableCells(item) : [],
  )
}

function wordParagraph(paragraph: Element, mode: BreakMode) {
  const settings = child(paragraph, "pPr")
  const before = mode === "manual" && settings && isOn(child(settings, "pageBreakBefore")) ? BREAK : ""
  const after = mode === "section" && settings && child(settings, "sectPr") ? BREAK : ""
  return before + wordRuns(paragraph, mode) + after
}

function wordRuns(node: Node, mode: BreakMode): string {
  return children(node)
    .map((item) => {
      if (item.localName === "pPr" || WORD_SKIPPED.includes(item.localName)) return ""
      switch (item.localName) {
        case "t":
          return item.textContent ?? ""
        case "tab":
          return " "
        case "noBreakHyphen":
          return "-"
        case "cr":
          return "\n"
        case "br":
          return mode === "manual" && attribute(item, "type") === "page" ? BREAK : "\n"
        case "lastRenderedPageBreak":
          return mode === "rendered" ? BREAK : ""
        case "footnoteReference":
        case "endnoteReference":
          return `\u0001${item.localName.replace("Reference", "")}:${attribute(item, "id")}\u0001`
        case "oMath":
          return mathText(item)
        case "txbxContent":
          // A text box floats over the page: its own breaks do not move the main text.
          return `\n${wordBlocks(item, mode).join("\n").split(BREAK).join("\n")}\n`
        default:
          return wordRuns(item, mode)
      }
    })
    .join("")
}

// ─── PDF ────────────────────────────────────────────────────────────────────────

async function loadPdfjs() {
  // Downloaded only when a PDF is opened. The worker is served by Coursify itself.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
  if (typeof window !== "undefined") {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default
  }
  return pdfjs
}

async function extractPdf(bytes: Uint8Array, signal?: AbortSignal): Promise<ExtractionResult> {
  const pdfjs = await loadPdfjs()
  signal?.throwIfAborted()
  // pdf.js takes ownership of the buffer, so give it a copy. verbosity 0 keeps the console silent.
  const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 })
  const stop = () => void task.destroy()
  signal?.addEventListener("abort", stop)
  try {
    const pdf = await task.promise
    const passages: Passage[] = []
    let characters = 0
    for (let number = 1; number <= Math.min(pdf.numPages, EXTRACTION_LIMITS.passages); number += 1) {
      await pause(signal)
      passages.push(await readPdfPage(pdf, number))
      characters += passages[passages.length - 1].text.length
      if (characters > EXTRACTION_LIMITS.characters) break
    }
    const warnings = ["Tables and equations in a PDF are read as plain text: the order may be wrong."]
    if (pdf.numPages > EXTRACTION_LIMITS.passages) {
      warnings.push(`Only the first 300 of ${pdf.numPages} pages were read.`)
    }
    return { unit: "page", passages, characters, warnings }
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof Error && error.name === "PasswordException") {
      throw new UnreadableTextError("This PDF is password-protected.")
    }
    throw new UnreadableTextError("This PDF is damaged or could not be read.")
  } finally {
    signal?.removeEventListener("abort", stop)
    await task.destroy()
  }
}

type PdfDocument = Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfjs>>["getDocument"]>["promise"]>

async function readPdfPage(pdf: PdfDocument, number: number): Promise<Passage> {
  let raw = ""
  try {
    const page = await pdf.getPage(number)
    const content = await page.getTextContent()
    raw = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("")
    page.cleanup()
  } catch {
    return { number, text: "", extras: [], notes: ["Unreadable text: damaged page."] }
  }
  // Fonts without a character table give private-use or replacement symbols instead of letters.
  const visible = raw.replace(/\s/g, "")
  const broken = visible.match(/[\u0000-\u001F\uE000-\uF8FF\uFFFD]/g)?.length ?? 0
  if (visible && broken / visible.length > 0.3) {
    return { number, text: "", extras: [], notes: ["Unreadable text: the font has no character mapping."] }
  }
  const text = tidy(raw)
  return { number, text, extras: [], notes: text ? [] : ["Unreadable text: blank or scanned page."] }
}
