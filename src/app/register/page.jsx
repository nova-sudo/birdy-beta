import { redirect } from "next/navigation"

/**
 * Sign-up moved to /start, where creating the account is the first step of the intake. Old links
 * (and affiliate links with ?ref=) keep working: the query string goes along.
 */
export default async function RegisterPage({ searchParams }) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries((await searchParams) || {})) {
    for (const v of [].concat(value)) if (v != null) params.append(key, v)
  }
  const query = params.toString()
  redirect(`/start${query ? `?${query}` : ""}`)
}
