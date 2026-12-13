import { blobUploadRoute } from "@/lib/blob-upload-route"

// Client tokens for creative media. Grants for another purpose (they carry `p`) are refused here.
export const POST = blobUploadRoute({ accepts: (g) => !g.p, prefixOf: () => "creatives/" })
