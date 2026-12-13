import { handleUpload } from "@vercel/blob/client"
import { NextResponse } from "next/server"

import { verifyGrant } from "@/lib/creative-upload-grant"

class GrantError extends Error {}

// Client tokens for the sign-up intake's PRIVATE Blob store (INTAKE_BLOB_READ_WRITE_TOKEN), only for
// uploads carrying a fresh backend grant marked for the intake (services/intake_files.py).
export async function POST(request) {
  const token = process.env.INTAKE_BLOB_READ_WRITE_TOKEN
  if (!token) return NextResponse.json({ error: "File storage isn't set up" }, { status: 503 })
  let body
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }
  try {
    const json = await handleUpload({
      body,
      request,
      token,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const grant = verifyGrant(clientPayload, process.env.CREATIVE_UPLOAD_SECRET, new Date())
        if (!grant || grant.p !== "intake") throw new GrantError("Invalid or expired upload grant")
        if (typeof pathname !== "string" || !pathname.startsWith("intake/") || pathname.includes("..")) {
          throw new GrantError("Invalid upload path")
        }
        return {
          allowedContentTypes: [grant.m],
          maximumSizeInBytes: grant.s,
          validUntil: grant.exp * 1000,
          tokenPayload: grant.u,
        }
      },
    })
    return NextResponse.json(json)
  } catch (error) {
    if (error instanceof GrantError) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ error: "Upload failed" }, { status: 500 })
  }
}
