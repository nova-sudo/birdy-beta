// Text out of a file the agency drops on /start, read in the browser so a 20 MB file never passes
// through the backend (Vercel caps a function's request body at 4.5 MB). Same rules as the Lovable
// build: the first 60,000 characters, and a short note when a file can't be read or was cut.

export const TEXT_CAP = 60_000

const MB = 1024 * 1024
export const DOC_MAX_BYTES = 20 * MB
export const MEDIA_MAX_BYTES = 50 * MB
export const DOC_ACCEPT = ".pdf,.docx,.txt,.md,.csv,.xlsx"
export const MEDIA_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.mp4,.mov"

const DOC_EXT = /\.(pdf|docx|txt|md|csv|xlsx)$/i
const MEDIA_EXT = /\.(png|jpe?g|webp|gif|mp4|mov)$/i

/** Why a file is refused before upload, or null. */
export function refuseFile(file, kind) {
  const ok = kind === "creative" ? MEDIA_EXT.test(file.name) : DOC_EXT.test(file.name)
  if (!ok) {
    return kind === "creative"
      ? `'${file.name}' isn't an image or video we can take (PNG, JPG, WebP, GIF, MP4, MOV).`
      : `'${file.name}' isn't a file type we can read (PDF, DOCX, TXT, CSV, XLSX).`
  }
  const max = kind === "creative" ? MEDIA_MAX_BYTES : DOC_MAX_BYTES
  if (file.size > max) return `'${file.name}' is over ${max / MB} MB.`
  if (!(file.size > 0)) return `'${file.name}' is empty.`
  return null
}

async function pdfText(file) {
  const pdfjs = await import("pdfjs-dist/build/pdf.mjs")
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const pages = []
  let length = 0
  for (let i = 1; i <= doc.numPages && length < TEXT_CAP; i++) {
    const content = await (await doc.getPage(i)).getTextContent()
    const text = content.items.map((it) => ("str" in it ? it.str : "")).join(" ")
    pages.push(text)
    length += text.length
  }
  return pages.join("\n\n")
}

async function docxText(file) {
  const mammoth = await import("mammoth/mammoth.browser.js")
  const lib = mammoth.default || mammoth
  const { value } = await lib.extractRawText({ arrayBuffer: await file.arrayBuffer() })
  return value
}

const csvCell = (v) => {
  if (v == null) return ""
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v)
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

async function xlsxText(file) {
  const { default: readXlsxFile } = await import("read-excel-file/browser")
  const sheets = await readXlsxFile(file)
  return sheets
    .map(({ sheet, data }) => `--- Sheet: ${sheet} ---\n${data.map((row) => row.map(csvCell).join(",")).join("\n")}`)
    .join("\n\n")
}

/**
 * The text in a document, capped, with a note for the agency when it couldn't be read or was cut.
 * @returns {Promise<{text: string|null, note: string|null}>}
 */
export async function extractText(file) {
  const name = file.name.toLowerCase()
  try {
    let text = ""
    if (/\.(txt|md|csv)$/.test(name)) text = await file.text()
    else if (name.endsWith(".pdf")) text = await pdfText(file)
    else if (name.endsWith(".docx")) text = await docxText(file)
    else if (name.endsWith(".xlsx")) text = await xlsxText(file)
    else return { text: null, note: null }
    text = text.trim()
    if (!text) return { text: null, note: `Couldn't find any text in '${file.name}'. Scanned PDFs can't be read yet.` }
    if (text.length > TEXT_CAP) {
      return { text: text.slice(0, TEXT_CAP), note: `Long file, the first ${TEXT_CAP.toLocaleString("en-GB")} characters were read.` }
    }
    return { text, note: null }
  } catch {
    return { text: null, note: `Couldn't read '${file.name}'. Feel free to share it on the kickoff call.` }
  }
}

const LINK_KINDS = [
  [/docs\.google\.com\/spreadsheets/i, "Google Sheet"],
  [/docs\.google\.com\/document/i, "Google Doc"],
  [/drive\.google\.com\/drive\/folders/i, "Folder"],
  [/notion\.(so|site)/i, "Notion"],
  [/loom\.com/i, "Loom"],
  [/frame\.io/i, "Frame.io"],
  [/dropbox\.com/i, "Dropbox"],
]

/** A pasted link as a full URL, or null when it isn't one. */
export function normaliseUrl(raw) {
  const t = (raw || "").trim()
  if (!t) return null
  const full = /^https?:\/\//i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(full)
    return u.hostname.includes(".") ? u.toString() : null
  } catch {
    return null
  }
}

/** What kind of link it is, for its default label. */
export function linkKind(url) {
  return LINK_KINDS.find(([re]) => re.test(url))?.[1] || "Link"
}
