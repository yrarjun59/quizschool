"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

/**
 * Role-redirect guard: performs navigation inside an effect (never during
 * render), showing a neutral loading state meanwhile.
 */
export function useRoleRedirect(opts: {
  me: unknown // "loading" | Me | null
  /** return a path to redirect to, or null to stay */
  redirectTo: () => string | null
}) {
  const router = useRouter()
  const { me, redirectTo } = opts
  const loading = me === "loading"
  useEffect(() => {
    if (loading) return
    const path = redirectTo()
    if (path) router.replace(path)
     
  }, [loading, me, router])
  return { loading }
}
