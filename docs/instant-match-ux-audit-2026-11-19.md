# Instant match UX: plan audit and motion decision

Reviewed 2026-11-19. Website snapshot `a79f8eff`; backend local `origin/main` snapshot `b9f0a63b3` (read with `git show`, not the backend's working branch). This is a code and plan audit, not a new production timing measurement. No application code changed and no live leads submitted.

## Recommendation

Keep immediate feedback, the route loading boundary, contact prefill, and one push or refresh. Before implementation, fix the repeat-submit guard and resolve the contact access issue below. Choose one animation, then implement and verify the whole save/navigation lifecycle.

My design recommendation is **Architectural frame**: a small architectural opening in the existing navy, ample whitespace, and a gentle opacity cycle of about 3 seconds. It suggests a property without looking like a spinner. This is a design judgment based on the product and audience described, not a user research finding. **Quiet shortlist** is the alternative that most clearly anticipates listing results. **Fine line** is the most minimal.

Use one steady sentence: **بنجهّز لك الاختيارات المناسبة**. Supporting copy: **حسب المكان والميزانية اللي اخترتهم**. These are proposed Egyptian Arabic strings for review. Do not combine rotating status lines, whole-screen pulsing, and card shimmer. Timed lines must not pretend to report server progress. No minimum waiting time or staged percentage; show results as soon as ready. Use a 150–200 ms opacity exit only if it does not delay usable results; reduced motion disables the loop and exit motion.

## Findings that change the plan

### High: recent edits can be silently discarded

`src/components/lenaqar/buy-request-cta.jsx:148` hashes only the phone, then returns the previous result for five minutes without comparing requirement or contact changes. Prefilling the phone makes this path especially easy to trigger during editing. The buyer can change budget or location, see success, and still get the old request.

Replace phone-only deduplication with a fingerprint of the normalized saved intent, including contact and request fields, or explicitly bypass it for a changed owner edit. Preserve protection against duplicate in-flight submits. Separate conversion deduplication from persistence so a valid edit can save without counting as another new lead. Test a changed budget 30 seconds after the original submit and an identical double tap.

### High: a shared match reference is not independent owner authentication

The backend readback currently uses `user_id` plus the same reference exposed in the shareable URL. In `src/database/firestore_users_db.py`, user IDs can be deterministically derived from phone and tenant. Therefore, keeping `/match/{ref}` contact-free does not by itself make adding full contact to `/{user_id}` safe for recipients of that link who know the phone. This is an inference from the access and identity code; no live exploit was attempted.

Before returning contact, require a separate random owner credential that is never included in the shareable URL and is bound to the specific request. Do not issue or recover that credential solely from an anonymous phone submission. Audit the existing submit/phone-reuse behavior as part of that design. Alternatively, scope remembered contact to the submitting browser without introducing new server contact readback, with an explicit persistence decision. A user ID is an identifier, not a secret.

Keep a strict contact allowlist, verify lead tenant ownership, and prevent caching or logging contact. Test missing/wrong proof, cross-tenant access, link-only access, null/partial contact, and contact absence from the match response and HTML. Existing request-proof tests alone do not establish contact privacy.

### High: displayed phone is not enough for a valid edit

`BuyRequestDialog` validates `phonePayload.combined`, not just `phoneNumber`. `PhoneField.tsx` emits its payload from its change handler, so assigning a controlled value from the API does not establish the parent payload. Initialize both the visible number and parsed payload together, or derive the payload from the current value through the existing phone utilities. An edit must submit successfully without touching either contact field.

Do not blindly prepend `+` to arbitrary digits: an Egyptian national `010…` is not international `+010…`. Reuse `normalizeDigits`, `phoneToE164`/`parsePhonePayload`, and explicit handling of the backend's actual stored international format. Test `+20…`, country-code digits, national `010…`, Arabic/Persian digits, international non-Egyptian numbers, empty values, and invalid legacy values. Do not fabricate a valid payload from malformed data. Reset contact and payload before each readback and on missing/null contact; current saved-user branches can otherwise retain old component state.

### Medium: the same loading component does not guarantee an uninterrupted screen

A shared component guarantees appearance, not lifetime. The CTA overlay can unmount, the route fallback can mount, and timers or animation can restart. The route fallback is also rendered inside the site's existing header/footer layout, unlike an unconstrained full-screen overlay. Agree on shared geometry and background, overlay portal/z-index, and whether the existing site chrome remains visible.

Use explicit phases: `idle → saving → navigating/refreshing → ready`, with separate `saveFailed` and `resultsUnavailable` outcomes. Set the immediate saving state after validation and before awaiting work, outside the navigation transition. Start push/refresh in a new transition after saving. Mount any persistent controller in a shared layout if its lifecycle must survive route changes. Ensure one overlay owns the screen at each handoff, and use a stable start time if a slow hint spans remounts. A results commit or returned unavailable state clears pending UI; a pathname change alone cannot detect same-path refresh completion. Retain the single-navigation rule from #58.

Next's loading boundary supplies a navigation fallback; it does not replace local save feedback or guarantee a visible fallback during refresh. React transitions preserve revealed content in relevant suspense cases. Verify behavior against this project's installed versions in a production build.

Sources: [Next loading convention](https://nextjs.org/docs/app/api-reference/file-conventions/loading), [Next router refresh](https://nextjs.org/docs/app/api-reference/functions/use-router), [React useTransition](https://react.dev/reference/react/useTransition).

### Medium: failure, timeout, and keyboard behavior need explicit acceptance criteria

Save failure: remove the overlay and preserve the still-mounted form and inputs. Match fetch failure after a successful save: show “saved, results temporarily unavailable” with retry/contact actions; do not encourage a duplicate submission. Navigation failure must not leave an endless overlay. Preserve single lead conversion behavior.

`bffFetch` and Axios currently have 8-second backend timeouts. A 10-second hint is not a reliable recovery mechanism: a match failure may have already produced the unavailable screen. Base the hint on elapsed end-to-end time, keep it secondary, and never promise “seconds” without evidence. Proposed slow copy: **البحث بياخد وقت أطول من المعتاد** with a quiet Call action. Do not imply the request is saved until persistence succeeds. Keep a terminal failure/retry path separate from the hint.

Prevent Escape/cancel and focus from interacting with the obscured dialog during a save. Make underlying content inert while covered, announce the stable loading state once with a polite status, hide decorative motion from assistive technology, and move focus appropriately to errors or the resulting heading. Reduced motion applies to all relevant pseudo-elements and transitions. Loading fields should reserve the real field layout rather than replacing the whole form with generic bars.

## Revised implementation and delivery

1. Resolve owner access for contact and repair edit deduplication first. Keep backend work isolated from its unrelated dirty branch. The contact change may no longer be the tiny readback-only PR described in the original plan.
2. Select the motion style. Add a lightweight CSS implementation and `loading.jsx`; avoid introducing animation dependencies for this feature.
3. Wire the save/navigation state machine, prefill the parsed contact payload, clear stale contact, and disable the match-path success toast. Preserve the legacy no-reference success behavior.
4. Open backend and website PRs without merging. Build and test both independently; backend-first deployment is required only for verified readback integration, not for drafting the website PR.
5. Merge/deploy only on the owner's explicit instruction. Verify deployed SHA and SEO health after deployment. Do not create real leads for testing.

## Verification additions

Keep the proposed isolated production-build fake-backend checks. Add:

- Edited budget/location within five minutes actually reaches persistence and changes returned results; identical duplicates remain suppressed.
- Seeded contact submits without a keystroke; loading/error/absent-contact branches never retain another record's values.
- Direct URL load, header CTA, homepage controlled composer, and same-path edit refresh all work.
- Slow save versus slow match, save 500, match 500/timeout, invalid reference, no matches, and legacy no-reference success all leave loading cleanly.
- Capture handoff frames to check for a gap, duplicate overlay, animation/timer restart, and misplaced site chrome. Fast responses must not be held for the animation.
- Test 375px and desktop RTL, 320px no overflow, keyboard-only operation, focus restoration, and reduced motion. Skeleton layout should match the chosen results layout at each breakpoint.
- Add the contact privacy cases above using fake identities only.

Audit checks performed: source inspection; a local pure-function check confirmed the phone-only repeat guard reuses a recent result independently of changed request content; a `libphonenumber-js` check confirmed blind `+` fails for a national Egyptian number while country-aware parsing normalizes it. Full application/backend suites and a deployed build were not run because application changes have not been implemented.
