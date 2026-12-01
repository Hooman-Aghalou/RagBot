# HiBot frontend redesign handoff

Use the [HiBot prototype](../../hibot-chat-prototype.html) as the visual and interaction reference for the web chatbot. Open the HTML directly in a browser. It starts with a populated chat, and **New conversation** shows HiBot’s full welcome scene. Use the sidebar to review the workspace pages. The prototype runs offline with synthetic data, simulated dictation, and in-memory session changes. The deployed frontend uses the real application routes and data.

The prototype lives on `design/hibot-orbit-prototype`. Its original design inputs are `negahorbit-platform/` and `HiBot Character.png`. Those inputs are local, untracked workspace files. The HTML embeds the logo and character, so a separate checkout can review the design and recover the assets from the reference if needed.

## Design and interaction reference

| Area | Target behavior |
| --- | --- |
| Brand | Use the original NegahOrbit logo and HiBot artwork. Use restrained green, champagne, and stone colors, readable typography, and subtle line artwork. The chat background carries the circuit-diamond and orbital motif. Other pages use a smaller engraving near the title. |
| HiBot | Show the full character in the New conversation orbital scene. Show the round avatar in an active chat. Keep the character free of a separate portrait panel. Tie animation to greeting, drafting, waiting for a response, and reply completion. Respect reduced-motion preferences. |
| Navigation | The desktop left panel collapses to an icon rail. The original logo at the top restores the full panel. Navigation and New conversation remain available in the rail. Mobile uses the left overlay panel. Keep page visibility tied to the user’s existing permissions. |
| Language and theme | Use separate controls. The language label shows the current language, **EN** or **فارسی**. Translate interface text, hints, and accessibility labels. Apply bidirectional handling where text needs it while keeping the workspace layout, controls, and panel positions fixed. Use a sun/moon toggle for light and dark modes and preserve the existing language and theme preferences. |
| Sources | Open the picker upward immediately above the composer’s selected-sources button. The header Documents button opens the same picker in the same place. Keep the document search, category filters, selection count, and gating rules. Restore focus to the invoking control on dismissal. |
| Session history | Put a pencil and a three-dot button beside each session name. The pencil opens rename. The dots open a compact menu beside that row for Download, Pin or Unpin, and Delete. Keep existing date filters, pinned ordering, error handling, and deletion confirmation. |
| Dictation | Put the microphone immediately beside Send. Clicking it starts recording. While recording, the same control displays a stop icon and listening text. Clicking it again stops recording and requests transcription. Keep the existing cancellation and cleanup paths and surface permission, processing, and error states. |
| Message actions | Keep Copy, Like, Dislike, Comment, related questions, and the conditional ticket or satisfaction action. Like and Dislike are mutually exclusive. Saved feedback and comments follow the existing query or session. Keep real citations and copy behavior. |

## Production files and integration

| Surface | Main files | What to carry over |
| --- | --- | --- |
| Shared workspace | [Workspace header](../../templates/_workspace_header.html), [navigation rail](../../templates/_workspace_rail.html), [workspace CSS](../../static/css/workspace.css), [workspace JS](../../static/js/workspace.js) | Shared styling, original logo, navigation, theme, language, focus, responsive behavior, and permission-aware links. Chat currently has its own shell in its template. |
| Chat `/app` | [Chat template](../../templates/index.html), [chat CSS](../../static/css/chat.css), [chat controller](../../static/js/chat.js), [app setup](../../static/js/app.js), [session sidebar](../../static/js/sidebar.js), [source filters](../../static/js/categoryFilter.js), [dictation](../../static/js/chat_dictation.js), [API client](../../static/js/api.js) | Preserve real streaming and error states, drafts, session history, source selection, batch processing, existing OCR flows, media cleanup, feedback, and session downloads. Use [i18n.js](../../static/js/i18n.js) for English/Persian controls. |
| Analytics `/analytics` | [Template](../../templates/analytics.html), [chart code](../../static/js/analytics.js), [chart styles](../../static/css/analytics.css), [contract](../analytics-contract.md) | Restyle the existing dashboard and keep its real aggregations, five KPIs, 7-, 14-, and 30-day windows, refresh, CSV, and HTML snapshot. |
| Knowledge `/knowledge-base/` | [Template](../../templates/kb_manager.html), [controller](../../static/js/kb_manager.js) | Keep document browsing, search, chunk creation/editing/deletion, version history and restore, and read-only access for eligible roles. |
| Knowledge coverage `/knowledge-coverage` | [Template](../../templates/knowledge_coverage.html), [controller](../../static/js/knowledge_coverage.js) | Keep CSV input, document and retrieval options, run progress, cancel/resume, results, export, and FAQ suggestion controls. Keep capability-based visibility and the existing route feature flag. |
| Users `/admin/users` | [Template](../../templates/admin_users.html), [controller](../../static/js/admin_users.js) | Restyle the real user creation form and validation. The prototype’s sample staff directory is demo content. |
| Sign-in and access denied | [Sign-in](../../templates/login.html), [access denied](../../templates/access_denied.html), [browser auth](../../static/js/web_auth.js), [permissions](../../web_permissions.py) | Apply the shared visual design to the existing sign-in, sign-out, and error screens. Keep the current authentication, CSRF, role enforcement, and session policy. |

### Analytics chart parity

The real dashboard already uses the vendored Chart.js library. Keep its chart order and reporting contract.

- First row has the **Queries per day** line chart and **Feedback outcomes** doughnut.
- Second row has **Conversation depth** and **Completion duration** bars, followed by the **Users who queried per day** line chart.
- Third row has **Query states** bars and a **Weekday comparison** with two lines representing independent seven-day UTC windows.
- The final row has the **Weekday × hour activity** heatmap and its accessible data table. Preserve chart metadata, tooltips, and the chart images in the HTML export.

### Session rename integration

The prototype saves names in memory. The real app already has session pinning, deletion, and an authenticated HTML transcript endpoint at `GET /api/sessions/{session_id}/download`. Preserve the existing HTML export. The audited browser routes and client expose no session rename endpoint. The history service contains a title-writing helper, so inspect its limits and the session title lifecycle before wiring rename. Implement the smallest ownership-checked, validated, persistent title update needed for the pencil action. Register its route with the existing session permission and CSRF handling. Verify that saving a title updates both the sidebar and the thread header and that later messages preserve the user’s chosen name.

## Implementation sequence and acceptance

1. Work on a separate implementation branch with the prototype available. Identify the active templates, JS selectors, request contracts, and asset fingerprinting before changing markup.
2. Build the shared styles and controls, then integrate the chat shell, source picker, session actions, HiBot states, and recording control. Reuse existing DOM hooks where possible and update each helper and test that depends on a changed hook.
3. Apply the design to Analytics, Knowledge, Coverage, Users, and the sign-in and access-denied screens. Reuse the repository’s local [asset pipeline](offline-runtime-assets.md) and vendor assets.
4. Run [the offline test suite](../../scripts/run_offline_tests.sh), including its five Node frontend harnesses and offline frontend audit. Verify the normal app entry points in a browser using local fixtures or authorized staging. Report the commands, results, and any gaps.

Browser acceptance covers desktop and mobile, both themes, both languages, keyboard controls, and reduced motion. Check that the collapsed rail navigates, both source buttons open the picker above the composer, the pencil renames the selected session, pinning updates order, download returns the real transcript, and deletion targets the right session. Exercise streamed replies, message feedback, dictation permissions/start/stop/transcription/cancellation, and a limited-role view. Check all eight charts, date filters, exports, and empty/error states. Use synthetic fixtures for review evidence and follow the repository’s logging and staging rules.

## Copy-ready implementation prompt

> Redesign the real HiBot web frontend in this repository using `docs/frontend/HIBOT_FRONTEND_REDESIGN.md` as the implementation handoff and `hibot-chat-prototype.html` as the visual and interaction reference. Work on a separate implementation branch. Open the reference in a browser and audit the current FastAPI/Jinja templates, JS, CSS, routes, permissions, and offline asset pipeline before editing.
>
> Implement the NegahOrbit design across chat, Analytics, Knowledge, Knowledge coverage, Users, sign-in, and access denied. Match the prototype’s original logo, HiBot welcome and avatar states, subtle backgrounds, collapsed icon rail, upward source picker, separate language and theme controls, per-session pencil and anchored three-dot menu, and microphone toggle beside Send. Keep control positions fixed in English and Persian. Preserve all eight real Analytics charts, their reporting semantics, and exports.
>
> Integrate with the existing live application behavior, requests, permission checks, authentication, and local assets. Preserve streaming chat, document scope, OCR and batch tools, recording lifecycle, feedback, and the existing HTML transcript download. Implement the smallest ownership-checked persistent rename path if the current branch lacks one. Follow `AGENTS.md` and apply the acceptance checks in the handoff. Complete the implementation, run the offline checks and browser flows against local fixtures or authorized staging, and report the changes, verification results, and any remaining gaps.
