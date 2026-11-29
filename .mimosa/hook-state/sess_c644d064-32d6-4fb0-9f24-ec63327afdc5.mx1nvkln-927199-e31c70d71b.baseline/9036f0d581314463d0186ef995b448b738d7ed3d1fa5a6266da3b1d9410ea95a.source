"use client"

import { useLang } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Loader2, Inbox, AlertTriangle, ShieldOff, Clock, Ban, Archive, WifiOff, Rocket } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

/** Consistent empty/loading/error/permission/pending/disabled states. */

export function StateLoading({ label }: { label?: string }) {
  const { lang } = useLang()
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-secondary-slate" role="status">
      <Loader2 className="animate-spin" size={18} aria-hidden />
      <span className="text-sm">{label ?? t(lang, "loading")}</span>
    </div>
  )
}

export function StateEmpty({ label, hint }: { label?: string; hint?: string }) {
  const { lang } = useLang()
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-secondary-slate">
      <Inbox size={28} aria-hidden />
      <p className="text-sm font-semibold">{label ?? t(lang, "empty")}</p>
      {hint && <p className="max-w-sm text-center text-xs">{hint}</p>}
    </div>
  )
}

export function StateError({ message, retry }: { message?: string; retry?: () => void }) {
  const { lang } = useLang()
  return (
    <Alert variant="destructive" className="qs-card-shadow">
      <AlertTriangle aria-hidden />
      <AlertTitle>{t(lang, "error")}</AlertTitle>
      <AlertDescription className="flex items-center justify-between gap-3">
        <span>{message ?? "Unexpected error."}</span>
        {retry && (
          <button
            className="rounded-[10px] border border-destructive/40 px-3 py-1 text-xs font-semibold qs-transition hover:bg-destructive/10"
            onClick={retry}
          >
            {lang === "ne" ? "फेरि प्रयास" : "Retry"}
          </button>
        )}
      </AlertDescription>
    </Alert>
  )
}

export function StatePermission({ message }: { message?: string }) {
  const { lang } = useLang()
  return (
    <Alert>
      <ShieldOff aria-hidden />
      <AlertTitle>{t(lang, "permission")}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function StateOffline({ message }: { message?: string }) {
  const { lang } = useLang()
  return (
    <Alert>
      <WifiOff aria-hidden />
      <AlertTitle>{t(lang, "offlineNotice")}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function StatePending({ label }: { label?: string }) {
  const { lang } = useLang()
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-xs font-semibold text-[#8a6a1f]">
      <Clock size={13} aria-hidden />
      {label ?? t(lang, "pendingApproval")}
    </span>
  )
}

export function StateDisabled({ label, reason }: { label?: string; reason?: string }) {
  const { lang } = useLang()
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted-sand px-2.5 py-1 text-xs font-semibold text-secondary-slate">
      <Ban size={13} aria-hidden />
      {label ?? t(lang, "notDecided")}
      {reason && <span className="font-normal">— {reason}</span>}
    </span>
  )
}

/** Small "coming in a later batch" pill used on the /design showcase page.
 * Restored during the deployment audit (build failed: export was missing). */
export function NextBatchBadge({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted-sand px-2.5 py-1 text-xs font-semibold text-secondary-slate">
      <Rocket size={13} aria-hidden />
      {label ?? "Next batch"}
    </span>
  )
}

export function StateArchived({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted-sand px-2.5 py-1 text-xs font-semibold text-secondary-slate">
      <Archive size={13} aria-hidden />
      {label ?? "Archived"}
    </span>
  )
}
