# Page videos ("How this page works")

Owner decision 12/27-12/28/2026. Approved design: https://claude.ai/artifact/C7m2Cry2af1U7zqQEVE5Du

Why: most customers cannot read well and leave the request form when they are lost. Each customer page gets a clip under 10 seconds: the real page filmed, a finger showing each tap, the owner's voice, big words burned into the bottom of the video.

## Behavior (same in app and website)

1. A page that has a clip opens it **by itself the first time** this phone/browser opens that page. Marked seen as soon as it opens (never opens by itself twice, even if closed early). A new clip version (`v` higher than the seen one) opens by itself once again.
2. Afterwards a **"Watch how" / "Voir comment"** pill (teal play circle + label, 44 px tall) at the top of the page plays it again, any time.
3. Language: the app's current language (fr -> `fr`, anything else -> `en`); website `currentWebLanguage()`.
4. Never for staff, business owners, admins (app: same rule as the first-open tour). Never while another pop-up is showing (app first-open tour, sign-in sheets): wait, and if the page is left first, show it next visit.
5. Pop-up (design artboard "Main"/"Web"): dimmed page behind (rgba(8,47,45,.62)), white sheet radius 24 (app: bottom sheet with 12 px margins; web: centered card 640 px wide, full width minus 24 px on a phone), header = small teal play square + "How this page works" / "Comment marche cette page", round 44 px close button (aria-label "Close"/"Fermer"), the video (radius 16-18, dark teal background, contain), a thin progress bar with 0:04 / 0:09 times, one big primary button "Got it" / "J'ai compris" (gradient #0b3b38 -> #0d9488, 52 px). At the end the video stays on its last frame; nothing closes by itself.
6. Sound: app plays with sound. Website autoplays **muted** (browser rule) with a big white pill "Tap for sound" / "Touchez pour le son" over the video; tapping it unmutes and restarts from 0. When the person opened it with the Watch how button (a tap), the website plays with sound at once.
7. Failure must never block the page: if the manifest or the video fails, or the video has not started within 6 s, the pop-up does not open (or closes) and the page is NOT marked seen. The Watch how pill only shows when the manifest lists the clip.
8. Analytics (website, PostHog already on the site): `page_video_open` {page, how: auto|button, lang}, `page_video_close` {page, seconds, finished}.

## Files and contract

- Clips live in the website's public folder: `admin_web/public/page-videos/` and are served at `https://customer.laawoldigital.com/page-videos/...` (the app uses that absolute URL; the website uses the relative `/page-videos/...`). No store build is needed to change a clip.
- `admin_web/public/page-videos/manifest.json`:
```json
{"version": 1,
 "clips": {
   "send_where": {"v": 1,
     "app": {"en": "app/send_where-en.mp4", "fr": "app/send_where-fr.mp4"},
     "web": {"en": "web/send_where-en.mp4", "fr": "web/send_where-fr.mp4"},
     "seconds": 9}
 }}
```
  Paths are relative to `/page-videos/`. A page, platform or language missing from the manifest = no pop-up and no pill there. App clips are upright (720x1280 or similar); web clips are 16:10 computer-browser recordings (1280x800).
- Seen state: website localStorage `laawol.pageVideo.seen` = JSON object `{pageId: v}`; app SharedPreferences `page_video_seen_<pageId>` = int v.
- Manifest cache: fetch once per app/page session, no-cache; failures cached for the session (do not retry in a loop).

## Page ids (the first set)

| id | App | Website |
|---|---|---|
| home | customer HomeTab (`services_hub_screen.dart`) | `customer-console.tsx` CustomerHome |
| send_where | package form step `where` | `package-request-form.tsx` step "where" |
| send_items | step `items` | step "items" |
| send_handoff | step `handoff` | step "handoff" |
| send_compare | step `compare` | step "compare" |
| send_when | step `when` | step "when" |
| send_people | step `people` | step "people" |
| to_us | `to_us_request_form.dart` (first step) | `to-us-request-form.tsx` (first step) |
| prices | `package_request_detail_screen.dart` + `package_ask_screen.dart` | `package-estimate-page.tsx` + `package-ask-page.tsx` |
| messages | `request_messages_screen.dart` | `request-messages.tsx` |
| tracking | `tracking_screen.dart` | `guest-tracking.tsx` + `customer-tracking.tsx` |
| activity | ActivityTab / `orders_screen.dart` | `customer-console.tsx` OrdersView |

## Strings (both languages, both sides)

| en | fr |
|---|---|
| How this page works | Comment marche cette page |
| Watch how | Voir comment |
| Got it | J'ai compris |
| Tap for sound | Touchez pour le son |
| Close | Fermer |
