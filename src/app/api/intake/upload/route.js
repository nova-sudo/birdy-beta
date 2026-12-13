import { blobUploadRoute } from "@/lib/blob-upload-route"

// Client tokens for the sign-up intake's PRIVATE Blob store, only for a fresh intake grant, and only
// under the owner folder the grant names (services/intake_files.py).
export const POST = blobUploadRoute({
  token: () => process.env.INTAKE_BLOB_READ_WRITE_TOKEN,
  accepts: (g) => g.p === "intake",
  prefixOf: (g) => (typeof g.pp === "string" && g.pp.startsWith("intake/u-") ? g.pp : null),
  tokenPayload: null,
})
