import { redirect } from "next/navigation"

/**
 * /owner is retired: the single-admin model has no separate owner panel.
 * Event create/rename/delete and the workspace all live on /events.
 * Old links — including ?event=CODE deep links — are forwarded untouched.
 */
export default async function OwnerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const event = typeof sp?.event === "string" ? sp.event : undefined
  redirect(event ? `/events?event=${encodeURIComponent(event)}` : "/events")
}
