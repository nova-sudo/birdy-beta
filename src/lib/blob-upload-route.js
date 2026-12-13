import { handleUpload } from "@vercel/blob/client"
import { NextResponse } from "next/server"

import { verifyGrant } from "@/lib/creative-upload-grant"

class GrantError extends Error {}

/**
 * A Next route handler that issues Vercel Blob client tokens, but only for uploads carrying a fresh
 * grant signed by the backend (the auth cookie lives on the backend domain, so this route can't see
 * the user). `accepts(grant)` says whether this route takes that kind of grant; `prefixOf(grant)` is
 * the folder the upload must go in. `token` is the store's read-write token (default: the env one).
 */
export function blobUploadRoute({ accepts, prefixOf, token, tokenPayload = (g) => g.u }) {
  return async function POST(request) {
    const storeToken = typeof token === "function" ? token() : token
    if (token && !storeToken) return NextResponse.json({ error: "File storage isn't set up" }, { status: 503 })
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
        ...(storeToken ? { token: storeToken } : {}),
        onBeforeGenerateToken: async (pathname, clientPayload) => {
          const grant = verifyGrant(clientPayload, process.env.CREATIVE_UPLOAD_SECRET, new Date())
          if (!grant || !accepts(grant)) throw new GrantError("Invalid or expired upload grant")
          const prefix = prefixOf(grant)
          if (typeof prefix !== "string" || !prefix || typeof pathname !== "string"
              || !pathname.startsWith(prefix) || pathname.includes("..")) {
            throw new GrantError("Invalid upload path")
          }
          return {
            allowedContentTypes: [grant.m],
            maximumSizeInBytes: grant.s,
            validUntil: grant.exp * 1000,
            ...(tokenPayload ? { tokenPayload: tokenPayload(grant) } : {}),
          }
        },
      })
      return NextResponse.json(json)
    } catch (error) {
      if (error instanceof GrantError) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ error: "Upload failed" }, { status: 500 })
    }
  }
}
