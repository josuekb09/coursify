// Checks src/text-extraction.ts on small files built here. Run with: npm run test:extraction
// Set FIXTURES_DIR to also write those files to disk, for trying them in the app.
import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { deflateRawSync } from "node:zlib"
import { DOMParser } from "@xmldom/xmldom"
import { createServer } from "vite"

// Browsers report bad XML inside the document; this parser throws instead. Both end up unreadable.
globalThis.DOMParser = class extends DOMParser {
  constructor() {
    super({ onError: () => {} })
  }
}

const enc = new TextEncoder()

function zip(entries) {
  const locals = []
  const directory = []
  let offset = 0
  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name)
    const raw = Buffer.from(content)
    const data = deflateRawSync(raw)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBytes, data)
    directory.push(central, nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const dir = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(entries).length, 8)
  end.writeUInt16LE(Object.keys(entries).length, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...locals, dir, end]))
}

const M = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'
const mr = (text) => `<m:r><m:t>${text}</m:t></m:r>`
const QUADRATIC = `<m:oMath><m:sSup><m:e>${mr("x")}</m:e><m:sup>${mr("2")}</m:sup></m:sSup>${mr("=")}<m:f><m:num>${mr("a+b")}</m:num><m:den>${mr("2")}</m:den></m:f></m:oMath>`

const ap = (text) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`
const shape = (body, ph = "") => `<p:sp><p:nvSpPr><p:cNvPr id="1" name="s"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`
const slide = (inner, extra = "") =>
  `<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" ${M} ${extra}><p:cSld><p:spTree><p:grpSpPr/>${inner}</p:spTree></p:cSld></p:sld>`

function pptx(slides, speaker = {}) {
  const files = {}
  for (const [i, xml] of Object.entries(speaker)) {
    files[`ppt/slides/_rels/slide${slides.length - i}.xml.rels`] = `<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${i}.xml"/></Relationships>`
    files[`ppt/notesSlides/notesSlide${i}.xml`] = xml
  }
  // File names run backwards, so the test fails if slide order comes from the names.
  slides.forEach((xml, i) => (files[`ppt/slides/slide${slides.length - i}.xml`] = xml))
  files["ppt/presentation.xml"] = `<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("")}</p:sldIdLst></p:presentation>`
  files["ppt/_rels/presentation.xml.rels"] = `<Relationships>${slides.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${slides.length - i}.xml"/>`).join("")}</Relationships>`
  return zip(files)
}

const wp = (inner, pr = "") => `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ""}${inner}</w:p>`
const wr = (text, before = "") => `<w:r>${before}<w:t xml:space="preserve">${text}</w:t></w:r>`
const docx = (body, others = {}) =>
  zip({ ...others, "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="w" xmlns:mc="mc" xmlns:wps="wps" xmlns:v="v" ${M}><w:body>${body}<w:sectPr/></w:body></w:document>` })

function pdf(pages, trailer = "") {
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]/Count ${pages.length}>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>"]
  pages.forEach((lines, i) => {
    const stream = lines.length ? `BT /F1 14 Tf 72 760 Td ${lines.map((line) => `(${line}) Tj 0 -20 Td`).join(" ")} ET` : "0 0 100 100 re f"
    objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents ${5 + i * 2} 0 R/Resources<</Font<</F1 3 0 R>>>>>>`)
    objects.push(`<</Length ${stream.length}>>stream\n${stream}\nendstream`)
  })
  let out = "%PDF-1.4\n"
  const offsets = objects.map((body, i) => {
    const at = out.length
    out += `${i + 1} 0 obj${body}endobj\n`
    return at
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`
  out += `trailer<</Size ${objects.length + 1}/Root 1 0 R${trailer}>>\nstartxref\n${xref}\n%%EOF`
  return new Uint8Array(Buffer.from(out, "latin1"))
}

const LONG = "Phrase longue. ".repeat(60).trim()
const files = {
  "test.pptx": pptx([
    slide(shape(ap("Photosynth&#232;se"), '<p:ph type="title"/>') + shape(ap("Zone de texte") + ap(LONG)) + shape(ap("99"), '<p:ph type="sldNum"/>')),
    slide(
      `<p:grpSp><p:grpSpPr/>${shape(ap("Dans un groupe"))}</p:grpSp>` +
        `<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tr><a:tc><a:txBody>${ap("Mot")}</a:txBody></a:tc><a:tc><a:txBody>${ap("Sens")}</a:txBody></a:tc></a:tr><a:tr><a:tc><a:txBody>${ap("Oui")}</a:txBody></a:tc><a:tc><a:txBody>${ap("Oui")}</a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>` +
        `<mc:AlternateContent><mc:Choice Requires="a14">${shape(`<a:p><a14:m>${QUADRATIC}</a14:m></a:p>`)}</mc:Choice><mc:Fallback>${shape(ap("DOUBLON"))}</mc:Fallback></mc:AlternateContent>`,
    ),
    slide("<p:pic/>", 'show="0"'),
  ]),
  "test.docx": docx(
    wp(wr("Titre")) +
      wp(`<w:r><mc:AlternateContent><mc:Choice><wps:txbx><w:txbxContent>${wp(wr("Encadr&#233;"))}</w:txbxContent></wps:txbx></mc:Choice><mc:Fallback><w:pict><v:textbox><w:txbxContent>${wp(wr("DOUBLON"))}</w:txbxContent></v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r>`) +
      wp(`<w:del><w:r><w:delText>SUPPRIME</w:delText></w:r></w:del>${QUADRATIC}`) +
      wp(wr("D&#233;but ") + wr("page deux", "<w:lastRenderedPageBreak/>")) +
      `<w:tbl><w:tr><w:tc>${wp(wr("A1", "<w:lastRenderedPageBreak/>"))}</w:tc><w:tc>${wp(wr("B1", "<w:lastRenderedPageBreak/>"))}</w:tc></w:tr></w:tbl>` +
      wp(wr("Fin")),
  ),
  "test.pdf": pdf([["Premiere page", "Deuxieme ligne"], [], ["Troisieme page"]]),
  "scan.pdf": pdf([[], []]),
  "ancien.doc": new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
}
if (process.env.FIXTURES_DIR) {
  mkdirSync(process.env.FIXTURES_DIR, { recursive: true })
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(process.env.FIXTURES_DIR, name), bytes)
}

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" })
const { extractText, checkFileSize, UnreadableTextError } = await server.ssrLoadModule("/src/text-extraction.ts")
const { parsePptx, parseDocx } = await server.ssrLoadModule("/src/documents.ts")

let passed = 0
let failed = 0
async function check(name, run) {
  try {
    await run()
    passed += 1
    console.log(`  ok  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${name}\n       ${error.message}`)
  }
}
const unreadable = (bytes, pattern) =>
  assert.rejects(extractText(bytes), (error) => error instanceof UnreadableTextError && pattern.test(error.message))
const texts = (result) => result.passages.map((item) => item.text)

await check("PPTX: presentation order, full paragraphs, no slide-number placeholder", async () => {
  const result = await extractText(files["test.pptx"])
  assert.equal(result.unit, "slide")
  assert.equal(result.passages[0].text, `Photosynthèse\nZone de texte\n${LONG}`)
})
await check("PPTX: groups, table rows with repeats, equations, no fallback duplicate", async () => {
  const result = await extractText(files["test.pptx"])
  assert.equal(result.passages[1].text, "Dans un groupe\nMot | Sens\nOui | Oui\nx^2=(a+b)/2")
})
await check("PPTX: picture-only slide keeps its number and is flagged", async () => {
  const result = await extractText(files["test.pptx"])
  assert.equal(result.passages[2].number, 3)
  assert.match(result.passages[2].notes.join(" "), /Hidden slide.*Picture not read/)
})
await check("PPTX: one damaged slide does not hide the others", async () => {
  const result = await extractText(pptx([slide(shape(ap("Bon"))), "<p:sld><broken"]))
  assert.equal(result.passages[0].text, "Bon")
  assert.match(result.passages[1].notes.join(), /Unreadable/)
})
await check("DOCX: approximate pages, text box once, equation, deleted text ignored, table break counted once", async () => {
  const result = await extractText(files["test.docx"])
  assert.equal(result.unit, "approx-page")
  assert.deepEqual(texts(result), ["Titre\n\nEncadré\n\nx^2=(a+b)/2\nDébut", "page deux", "A1 | B1\nFin"])
})
await check("DOCX: manual breaks, then sections, when Word stored no page positions", async () => {
  const manual = await extractText(docx(wp(wr("Un") + '<w:r><w:br w:type="page"/></w:r>' + wr("Deux")) + wp(wr("Trois"), "<w:pageBreakBefore/>")))
  assert.deepEqual([manual.unit, ...texts(manual)], ["approx-page", "Un", "Deux", "Trois"])
  const sections = await extractText(docx(wp(wr("Un"), "<w:sectPr/>") + wp(wr("Deux"))))
  assert.deepEqual([sections.unit, ...texts(sections)], ["section", "Un", "Deux"])
})
const equation = async (math) => (await extractText(docx(wp(`<m:oMath>${math}</m:oMath>`)))).passages[0].text
const frac = (num, den) => `<m:f><m:num>${num}</m:num><m:den>${den}</m:den></m:f>`
await check("fractions: parentheses around every compound numerator or denominator", async () => {
  const root = `<m:rad><m:e>${mr("b")}</m:e></m:rad>`
  assert.equal(await equation(mr("x=") + frac(mr("−b±") + root, mr("2a"))), "x=(−b±√(b))/(2a)")
  assert.equal(await equation(frac(mr("ab"), mr("cd"))), "(ab)/(cd)")
  assert.equal(await equation(frac(mr("1"), mr("x"))), "1/x")
  assert.equal(await equation(frac(mr("12"), mr("2,5"))), "12/2,5")
  assert.equal(await equation(frac(`<m:d><m:e>${mr("a+b")}</m:e></m:d>`, mr("2"))), "(a+b)/2")
  assert.equal(await equation(frac(frac(mr("a"), mr("b")), frac(mr("c"), mr("d")))), "(a/b)/(c/d)")
})
await check("fractions: not merged with the terms beside them, compound powers grouped", async () => {
  assert.equal(await equation(frac(mr("1"), mr("2")) + mr("x")), "(1/2)x")
  assert.equal(await equation(mr("a") + frac(mr("b"), mr("c"))), "a(b/c)")
  assert.equal(await equation(mr("2") + frac(mr("1"), mr("2"))), "2 1/2")
  assert.equal(await equation(mr("y=") + frac(mr("1"), mr("2")) + mr("+c")), "y=1/2+c")
  assert.equal(await equation(`<m:sSup><m:e>${mr("x")}</m:e><m:sup>${mr("2a")}</m:sup></m:sSup>`), "x^(2a)")
})
await check("PPTX: speaker notes labelled apart, without the notes page number", async () => {
  const notes = slide(shape("", '<p:ph type="sldImg"/>') + shape(ap("Dire bonjour") + ap("Puis l'appel"), '<p:ph type="body" idx="1"/>') + shape(ap("7"), '<p:ph type="sldNum"/>'))
  const result = await extractText(pptx([slide(shape(ap("Un"))), slide("<p:pic/>"), slide(shape(ap("Trois")))], { 1: notes, 2: "<broken" }))
  assert.deepEqual(result.passages.map((item) => item.extras), [[], [{ label: "Speaker notes", text: "Dire bonjour\nPuis l'appel" }], []])
  assert.deepEqual(texts(result), ["Un", "", "Trois"])
  assert.match(result.passages[2].notes.join(), /Speaker notes could not/)
  assert.equal(result.characters, 32)
})
await check("DOCX: footnotes labelled on the page that calls them, never mixed into the text", async () => {
  const call = (id) => `<w:r><w:footnoteReference w:id="${id}"/></w:r>`
  const footnotes = `<w:footnotes xmlns:w="w"><w:footnote w:type="separator" w:id="-1"><w:p/></w:footnote><w:footnote w:id="5">${wp(wr("Seconde"))}</w:footnote><w:footnote w:id="2">${wp("<w:r><w:footnoteRef/></w:r>" + wr(" Premi&#232;re"))}</w:footnote></w:footnotes>`
  const body = wp(wr("Avant") + call(2) + wr(" apr&#232;s")) + wp('<w:r><w:br w:type="page"/></w:r>') + `<w:tbl><w:tr><w:tc>${wp(wr("Cellule") + call(5))}</w:tc></w:tr></w:tbl>`
  const result = await extractText(docx(body, { "word/footnotes.xml": footnotes }))
  assert.deepEqual(texts(result), ["Avant après", "Cellule"])
  assert.deepEqual(result.passages.map((item) => item.extras), [[{ label: "Footnote 1", text: "Première" }], [{ label: "Footnote 2", text: "Seconde" }]])
  const damaged = await extractText(docx(body, { "word/footnotes.xml": "<broken" }))
  assert.equal(damaged.passages[0].text, "Avant après")
  assert.match(damaged.warnings.join(), /could not be read/)
})
await check("PDF: page numbers kept, blank or scanned page flagged", async () => {
  const result = await extractText(files["test.pdf"])
  assert.deepEqual(texts(result), ["Premiere page\nDeuxieme ligne", "", "Troisieme page"])
  assert.match(result.passages[1].notes.join(), /scanned/)
  assert.equal(result.characters, 42)
})
await check("unreadable: scanned PDF, damaged PDF, old DOC/PPT, image, other ZIP, damaged ZIP", async () => {
  await unreadable(files["scan.pdf"], /scanned/)
  await unreadable(enc.encode("%PDF-1.4\nrien"), /damaged/)
  await unreadable(files["ancien.doc"], /old Office format/)
  await unreadable(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), /supported/)
  await unreadable(zip({ "a.txt": "a" }), /neither a PPTX/)
  await unreadable(files["test.docx"].slice(0, 200), /damaged/)
})
await check("limits: file size, decompressed size, characters, slides", async () => {
  assert.throws(() => checkFileSize(21 * 1024 * 1024), /20 MB/)
  await unreadable(docx(wp(wr("a".repeat(21 * 1024 * 1024)))), /too large/)
  const long = await extractText(docx(wp(wr("a".repeat(300_001)))))
  assert.equal(long.characters, 300_000)
  assert.match(long.warnings.join(), /300 000/)
  const many = await extractText(pptx(Array.from({ length: 301 }, (_, i) => slide(shape(ap(`S${i + 1}`))))))
  assert.equal(many.passages.length, 300)
  assert.match(many.warnings.join(), /of 301/)
})
await check("cancel stops the reading", async () => {
  for (const name of ["test.pptx", "test.pdf"]) {
    const controller = new AbortController()
    const run = extractText(files[name], controller.signal)
    controller.abort()
    await assert.rejects(run, { name: "AbortError" })
  }
})
await check("nothing is written to the console", async () => {
  const original = { ...console }
  const calls = []
  for (const method of ["log", "info", "warn", "error", "debug"]) console[method] = (...args) => calls.push(args)
  try {
    for (const name of ["test.pptx", "test.docx", "test.pdf"]) await extractText(files[name])
  } finally {
    Object.assign(console, original)
  }
  assert.deepEqual(calls, [])
})
await check("the existing previews still work", async () => {
  assert.equal((await parsePptx(files["test.pptx"])).length, 3)
  assert.match(await parseDocx(files["test.docx"]), /Titre/)
})

await server.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
