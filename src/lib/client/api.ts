"use client"

import type { ApiError, CommandEnvelope, Lang } from "@/lib/types"
import { isApiError } from "@/lib/types"

// crypto.randomUUID exists only in secure contexts (HTTPS or localhost).
// Plain-HTTP LAN origins (e.g. http://192.168.1.x:3000 from a phone) don't
// have it — fall back to a time+random id (BUG-10).
export function newRequestId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export class ApiCallError extends Error {
  code: string
  status: number
  constructor(err: ApiError, status: number) {
    super(err.error.message)
    this.code = err.error.code
    this.status = status
  }
}

async function parse<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as T | ApiError | null
  if (!res.ok || isApiError(body)) {
    throw new ApiCallError(
      (body as ApiError) ?? { error: { code: "NETWORK", message: "Network error." } },
      res.status
    )
  }
  return body as T
}

export async function apiGet<T>(url: string, lang: Lang = "en"): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", headers: { "x-qs-lang": lang } })
  return parse<T>(res)
}

export async function apiPost<T>(
  url: string,
  payload: unknown,
  opts?: { expectedRevision?: number }
): Promise<T> {
  const envelope: CommandEnvelope = {
    requestId: newRequestId(),
    expectedRevision: opts?.expectedRevision,
    payload,
  }
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(envelope),
  })
  return parse<T>(res)
}

export async function apiPatch<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  return parse<T>(res)
}

export function errMessage(e: unknown, lang: Lang, fallbackKey: (l: Lang) => string): string {
  if (e instanceof ApiCallError) {
    if (e.code === "BAD_CREDENTIALS") {
      return lang === "ne" ? "प्रयोगकर्ता नाम वा पासवर्ड मिलेन।" : e.message
    }
    if (e.code === "THROTTLED") {
      return lang === "ne" ? "धेरै प्रयास भयो। केही समय प्रतीक्षा गर्नुहोस्।" : e.message
    }
    if (e.code === "BAD_ORIGIN") {
      return lang === "ne"
        ? "सुरक्षा जाँचले रोक्यो — कृपया पृष्ठ रिफ्रेस गरेर पुनः प्रयास गर्नुहोस्।"
        : "Security check blocked the request — refresh the page and try again."
    }
    if (e.code === "NETWORK" || e.status === 0) {
      return lang === "ne"
        ? "सर्भरसँग जडान हुन सकेन — क्विज स्क्रिनसँग उही Wi-Fi मा हुनुहुन्छ भनी जाँच्नुहोस्।"
        : "Cannot reach the quiz server — check that this device is on the same Wi-Fi as the quiz screen."
    }
    return e.message
  }
  return fallbackKey(lang)
}
