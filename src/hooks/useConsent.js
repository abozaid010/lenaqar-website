"use client";

import { useSyncExternalStore } from "react";
import { getConsentState, getServerConsentState, subscribeConsent } from "@/lib/consent";

/** Tracking consent state; "server" until the page has hydrated. */
export function useConsent() {
  return useSyncExternalStore(subscribeConsent, getConsentState, getServerConsentState);
}
