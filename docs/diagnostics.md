# Local diagnostics

Ordo includes a phone-friendly diagnostics page in **Settings → About → Build details → Diagnostics**. It is also available from sign-in, the offline screen, Build details, and the render-error fallback. An account, a reachable server, and USB debugging are not required.

## Recording and reports

**Save diagnostic logs** is on by default. It keeps a small history of app activity and recognized errors on the device. It does not sample performance or inspect the view hierarchy.

On Android, **Check performance** immediately starts one 15-second main-thread timing sample, then captures a bounded layout summary and saves both with the logs. A temporary overlay shows progress while you reproduce the slowdown elsewhere in Ordo. You can hide the overlay without stopping the check, or use **Stop performance check** to cancel. The check ends automatically; leaving the app, signing out, deleting logs, or disabling logs cancels it. No extra recording mode needs to be enabled first. The internal detailed-mode gate remains for bounded collectors; it is not a second kind of event log.

To report a problem:

1. Open Diagnostics. For a slowdown, tap **Check performance**, then return to the affected part of the app during the check.
2. Use **Mark a problem** after something goes wrong. **More details** shows saved measurements, recent errors, and history controls.
3. Create a report. **View report** opens its fixed preview; **Choose sections** lets you remove optional data.
4. Save or copy the report and attach it to your own issue report. Include what happened, what you expected, and reproduction steps separately.

If the display stays blank, close and reopen the app once, then create a report. Recognized native host errors can survive React runtime destruction. A missing error does not prove the app was healthy.

Nothing is automatically submitted. A report is collected once and frozen; new actions do not change the preview or saved bytes. Creating a report waits until a running check finishes or is stopped, so it includes saved results rather than interrupting the check. Turning logs off deletes app-managed history and revokes pending reports/exports. While off, **Create report** includes build facts only and does not scan Android logs or exit history.

## Privacy policy for this feature

Diagnostic inputs are converted to a closed technical vocabulary **before persistence**. Unrecognized text is omitted instead of being redacted with best-effort regular expressions.

Reports may contain validated build version/commit/origin, OS family/API version, screen categories, approved typography/theme choices, relative timing, coarse operation outcomes/duration buckets, grouped error codes, approved numeric bundle locations, numeric Android exit reasons, and explicitly captured layout/cadence summaries. Report references are fresh per report. No telemetry or installation identifier is read or reused.

They exclude IP addresses, server addresses, request paths, headers/bodies, credentials, account/bookmark/folder IDs, email, article/title/selection/search/form text, clipboard contents, screenshots, raw native logs, unrestricted exception messages, and arbitrary class/thread names. Exact event dates, process IDs, and local wall-clock anchors are not exported. Native timing and session-start ages are approximate context, not proof that an incident belongs to a particular session.

The recording choice stays on the device and is not synced to an account. Evidence is private app storage, excluded from Android backup/device transfer. iOS evidence lives in the cache directory; the recording choice uses a device-only Keychain item. Web uses bounded browser storage, subject to browser/private-mode eviction. App-private storage is not a claim of encryption or forensic secure erasure.

Saving, copying, or explicitly sharing creates a copy outside Ordo's control. Local deletion cannot remove it. Export staging uses private cache with a content-free filename; completed Android Save As deletes staging immediately. A system share retains at most one pending staging file for up to 15 minutes of JS runtime, replaces it on the next export, and removes orphaned files on startup. OS suspension can delay the timer; startup cleanup covers process death. No broad storage or overlay permission is added.

Existing install telemetry is a separate feature; see [telemetry.md](telemetry.md). Diagnostics neither uploads through that pipeline nor changes its behavior.
