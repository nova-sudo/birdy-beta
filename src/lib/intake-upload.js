import { upload } from "@vercel/blob/client"

import { apiRequest } from "@/lib/api"
import { addSource } from "@/lib/intake"
import { extractText } from "@/lib/intake-extract"

// The type each extension is uploaded as. Browsers disagree on file.type (a CSV is often
// "application/vnd.ms-excel", a .md often empty), so the extension decides.
const MIME_BY_EXT = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  mov: "video/quicktime",
}

export const mimeOf = (name) => MIME_BY_EXT[(name.split(".").pop() || "").toLowerCase()] || ""

/** Store the file privately. Null when storage can't be reached: the text we read still counts. */
async function store(file, section, mime) {
  try {
    const res = await apiRequest("/api/intake/upload-grant", {
      method: "POST",
      body: JSON.stringify({ section, mime, bytes: file.size }),
    })
    const data = res.ok ? await res.json() : null
    if (!data?.grant || !data?.path_prefix) return null
    const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80)
    const blob = await upload(`${data.path_prefix}${crypto.randomUUID()}-${safe}`, file, {
      access: "private",
      contentType: mime,
      handleUploadUrl: "/api/intake/upload",
      clientPayload: data.grant,
    })
    return blob.url
  } catch {
    return null
  }
}

/**
 * Read a dropped file, keep a private copy, and add it to the intake. Returns the saved intake.
 * `label` is the chip the agency picked (Client tracker, Call script...).
 */
export async function shareFile(file, { section, label = "" }) {
  const mime = mimeOf(file.name)
  const read = section === "docs" ? await extractText(file) : { text: null, note: null }
  const blobUrl = await store(file, section, mime)
  let note = read.note
  if (!blobUrl) note = [note, "We read it but couldn't keep a copy, so please bring it to the kickoff call."].filter(Boolean).join(" ")
  return addSource({
    kind: "file",
    section,
    label,
    name: file.name,
    mime,
    bytes: file.size,
    blob_url: blobUrl,
    text: read.text,
    note,
  })
}
