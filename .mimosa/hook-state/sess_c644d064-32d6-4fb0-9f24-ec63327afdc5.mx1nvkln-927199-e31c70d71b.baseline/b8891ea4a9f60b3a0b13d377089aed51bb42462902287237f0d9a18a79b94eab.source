import { redirect } from "next/navigation"

/**
 * /host is retired: the admin's home is /events (event list + workspace).
 * Old links — including ?event=CODE deep links — are forwarded untouched.
 */
export default async function HostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const event = typeof sp?.event === "string" ? sp.event : undefined
  redirect(event ? `/events?event=${encodeURIComponent(event)}` : "/events")
}
