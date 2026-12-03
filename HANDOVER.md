# SENTRIQ UI handover (3 Dec 2026)

Written by the Frontend lane. Facts only. Where I did not verify something it says so. No secret values are in this file.

## 1. Repo, branches, PRs
- Repo: github.com/elmasry-platform/sentriq_ui
- `main` = 0fd5a01d7f8efdc99f7d3c53a7121d6091c46b90 (not changed by us).
- `staging/forms-inspections` = 19cf681a966b6ad174ba7334e9f73144f6f4a4ee (tree 5b8bd96767715e9a753d7e67de296532f2fa15b8). This is the commit the Staging UI was built from. Not merged to main.
- `staging/current-ui` = the same commit 19cf681 (a pointer so the deployed state has a stable name). Claim: "deployed from this commit per the deployment record", not a byte proof (builds are not deterministic).
- PR #60: draft, head 19cf681, NOT merged. Do not merge it: a merge to `main` starts a Production build of the Vercel project lumina.
- `handover/my-access-site-scope` = 5d5fed8e4452454a137c820c000b9982a9c94a56 (tree 00701b542a3739c73514453e85a127c232d557f6). Local work, never deployed, never reviewed to PASS. Contains, on top of 19cf681: My Work on the real Backend list (63bc826..810479f, mock tested only), My Access three states (allowed, denied, could not check), assigned-only banner, EN/AR switch on phones (fixes finding F2), per-site authorize with siteId, one shared capabilities read, site names from api.v_sites (Not Proven on TEST). Tests on that head: 514 run, 513 pass, 0 fail, 1 skipped.
- The one skipped test, named every time: "connect-src matches NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_BACKEND_URL when set", lib/security/headers.test.ts line 49. A skip is not a pass.
- Demo branch (Vercel lumina): `demo` = ab672b36937822f7c37a254b94d16b8f2e4276c5. Divergent from 19cf681 (merge base a14a3cb95cc8a26cf12e1ac7f6244f11156dd39f; 2 commits only on demo, 207 only on staging).
- Older local-only work was pushed on 3 Dec as `handover/<original-name>` (20 branches: backup/pre-rewrite-f99-50, chore/deps-one-lockfile, ci/ui-checks, docs/operator-mfa-recovery, f101-mywork-server-filter, feat/admin-members-preview-notice, feat/offline-a, feat/offline-a-fixes, feat/operator-mfa-gate, feat/return-hybrid-wip, feat/runner-step1b, feat/runner-types-step1, feat/superadmin-name-only, feat/superadmin-readonly-superadmin, fix/accept-a11y-tests, fix/desktop-signout, fix/identity-highest-level, fix/people-directory, fix/security-headers, fix/superadmin-invite-no-module). Not part of the deployed state; none reviewed here.

## 2. Environments
- Staging UI: Cloudflare Pages project `sentriq-staging-ui`, production branch label `staging/forms-inspections`, deployment 5b34e163 (https://5b34e163.sentriq-staging-ui.pages.dev, alias https://sentriq-staging-ui.pages.dev), built from 19cf681. Upload was by CLI (wrangler), not Git integration.
- Cloudflare Pages `sentriq-landing`: direct upload project, production deployment f67fb7a3. NEVER touch it.
- Vercel: project `lumina` (prj_nhzJ4LHxmDHCaMspuuWfPAjTwV5G), production deployment dpl_55yzErZzusTB97BeJvhqWUrVQ22s, branch `demo`, commit ab672b36, alias https://lumina-hazel-six-59.vercel.app. (From the Vercel project export given to the lane; I did not open the site.)
- Backend Staging: https://sentriq-backend-staging.vercel.app, "CLI upload 8b34cd94 (unmerged, not in any branch)". Every result about Staging is about that upload, not about main 070b122 or any K branch.
- TEST Supabase project ref: ekwimtbmfouiobjwpuev (https://ekwimtbmfouiobjwpuev.supabase.co).

## 3. What is REAL (talks to the Backend or Supabase with the user's token)
Routes in `app/portal/**` (static export, Cloudflare Pages):
- `/portal/login` (app/portal/login/page.tsx): Supabase sign-in.
- `/portal` index: redirect by role (app/portal/page.tsx).
- `/portal/employee` = My access: components/portal/capabilities.tsx. Calls GET /v1/me/capabilities and POST /v1/authorize (11 permissions, siteless on 19cf681), shell reads v_memberships, v_workspaces, rpc platform_operator_roster (403 for the inspector persona, harmless).
- `/portal/forms`: components/portal/forms-real.tsx via lib/server/client.ts. Uses GET/POST /v1/forms, POST /v1/forms/validate, PUT /v1/forms/:id, submit, return, approve, status, clone, GET versions, GET compare. No question editor (see section 6).
- `/portal/admin`, `/portal/owner` (+access, invitations, operators), `/portal/subowner` (+access, invitations), `/portal/superadmin` (+access, entitlements, invitations), `/portal/accept`: real-API code (components/portal/*, lib/portal/api.ts). Only employee, forms and the "This area needs a different role" page were seen live (tier D, inspector persona). The others are NOT seen live.
- Seen live in tier D (51 rows, 40 PASS, 8 OBSERVED, 3 NOT RUN, no FAIL; evidence = my own typed log plus 19 screenshots; no HAR): login, My access matching Dec 2 decisions, forms list (24 rows), role pages, 404, EN/AR, 375/1280.

## 4. What is MOCK or browser-local (saves nothing to a server)
- `/` and `/login` (components/sentriq/public-home.tsx, login-view.tsx): marketing. /login is NOT a sign-in form; it links to /, /demo and /portal/login.
- `/app/**` (app/app/[...slug]/page.tsx -> components/sentriq/app-shell.tsx): preview shell on mockSentriqDashboardService and browser storage. Role preview is not authorization.
  - `/app/inspections` (components/sentriq/inspections.tsx, inspection-runner.tsx, schedules-panel.tsx, lib/inspections/repository.ts, outbox.ts): 0% real. Only the user id is real.
  - `/app/forms` (components/sentriq/forms-library.tsx, inspection-builder.tsx, lib/forms/repository.ts): 0% real. 4 seeded forms (literal counts). The rich question builder lives here only and saves to the browser.
  - Others in app-shell.tsx (dashboard, my-work, incidents, permits, risks, compliance, actions, evidence, people, assets, environment, audit, reviews, follow-ups): preview.
- `/demo/**` (app/demo, components/sentriq/demo-entry.tsx, demo-shell.tsx, lib/sentriq/demo-entry.ts DEMO_ROUTES): sample data, no network, mock only.
- Lumina (Vercel, branch demo): the same kind of local preview, older code.
- `/demo-fixture`: only when built with NEXT_PUBLIC_DEMO_FIXTURE=1 (next.config.mjs). Off by default. Whether the Pages build used it was not checked.

## 5. What a user sees
The signed-in portal (/portal/*) is real but small: My access, and Forms list/create with no questions. The rich form builder is a separate local-only preview (/app/forms, /demo/forms, Lumina) and does not save to the backend.

## 6. Gap list
Forms:
- Backend list/create/save/submit/return/approve/status/clone/versions/compare exist and are used only by /portal/forms.
- Unused client method: getFormVersion (lib/server/client.ts line 93).
- Missing screen: question/section editor in /portal/forms writing the definition through saveForm (PUT /v1/forms/:id). Today the definition is passed through unchanged (forms-real.tsx line 226) and created empty (lib/forms/backend-forms.ts lines 64-73).
- Missing wiring: move inspection-builder.tsx from formRepository to client.getForm / saveForm / validateForm; map the builder FormDefinition to the server definition (server keeps title and category as columns).
- Remove the 4 seeded forms and the local note from the real path; there are two Forms screens (/app/forms and /portal/forms).
- Rules the editor must match: validate says "Add at least one answerable question" (lib/forms/domain.ts line 118); title needs EN or AR; category max 100, default "Custom" when empty (backend-forms.ts lines 59-72).
Inspections:
- Client methods defined, 0 callers (lib/server/client.ts lines 80-101): listInspections (GET /v1/inspections), getInspection (GET /v1/inspections/:id), sync (POST /v1/inspections/sync), review (POST /v1/inspections/:id/review), reviewQueue (GET /v1/inspections/review-queue), evidence intent, status, confirm, download, discard.
- Typed in lib/server/contract-types.ts, no client method: resubmit, reassign, reviews list, history, findings, reopen (no DB function), schedules and occurrences (POST/GET /v1/schedules, cancel, reassign, upgrade, GET /v1/occurrences).
- No inspections screen exists in /portal on 19cf681 (none: no list, run, review inbox, my work, schedules).
- Wiring missing: inspectionRepository and the outbox to client.sync using the batching in lib/inspections/sync-contract.ts (body limit 900,000 bytes); runner to evidence intents; review actions to client.review; list to listInspections; keep the local queue as the offline store.
- Unresolved UI findings on the deployed build: F1 "New form" enabled without forms.manage (server outcome Not Proven), F2 no language switch at 375 px (fixed only on the unpushed work branch), F3 same page title everywhere, F4 bare 404, F5 tab order, F6 AR title/numerals, F7 My access heading padding. 19cf681 also shows "Not allowed" for failed or malformed authorize answers (mock finding, fixed on the work branch).

## 7. Backend pieces: status as the UI repo recorded them
The notes in lib/server/contract-types.ts say, at "3:20 PM Cairo, Main" on an earlier day: sync (DB 061/067) and review/resubmit/reassign (DB 062) "not on TEST at the last check"; review queue (DB 070) local draft, not on TEST; schedules (DB 069) local, answer 502 on TEST; evidence (DB 068) spec only. Later, QA reported (QA register tier C, 30 rows against POST /v1/inspections/sync on staging, 22 executed with 201 responses, per the QA agent's own report on 3 Dec) that sync works on Staging. That is reported working by QA, not re-verified by the UI team. Re-check each against TEST before relying on it. v_sites for site names: read from the Backend lane's repo reading only (security_invoker view, row security limits it); Not Proven against a real account.

## 7b. Vercel behaviour found (read-only check, 3 Dec)
Project lumina is linked to this repo (production branch main). A push of ANY branch creates a Vercel PREVIEW deployment (seen: handover/ui-state-2026-12-03, handover/my-access-site-scope, staging/forms-inspections, codex/* and feat/* branches all have READY previews; GitHub commit status "Vercel" is set on branch commits). Previews do not move the production alias; only a merge to main does. No ignore-build command is set (commandForIgnoreBuildStep null). Treat each new branch push as a new preview build.

## 8. Standing limits and approval policy
OWNER POLICY CHANGE, 3 Dec 2026 (as quoted to the Frontend lane by the Main agent, with message ids; the Frontend lane could not read the Telegram originals itself). Owner Telegram messages, conversation 1128634084, verified sender per Main:
- 54960059, 2026-12-03 19:34:43 EET: "سيساسة جديده من دلوقتي ليك فرصه تانيه كل حاجة تستلمها مني تنفذها وترفعها وتختبرها وتدمجها وتخليها تعدي ال ci وتعملها deploy علطول" (in short: from now on, everything received from the owner is implemented, pushed, tested, merged, passed through CI and deployed immediately).
- 54964087, 2026-12-03 19:35:39 EET: "بس متصلحش بانك تعمل اختبارات عبيطة وتخليها تعدي وخلاص" (in short: do not write silly tests just to make them pass).
Effect, per the owner's instruction as relayed: the approval gates (Reviewer YES per step, sha/artifact ceremony) are retired; CI and tests stay. The earlier standing limits below (no merge to main, no deploy, no lumina change, no TEST migrations) are replaced by: implement, test, CI green, merge, deploy, report the link.
Two conditions that came with it (relayed by Main as the owner's): (1) tests must be real journeys against the real backend and database, must fail before the change and pass after; a test that passes while the feature is broken is not a test. (2) Confirm with the owner first ONLY for a production database migration that deletes or changes existing data. Everything else: implement, test, CI green, merge, deploy, report the link plus a screenshot and an API read that proves persistence.
A new team should still confirm the current wording with the owner. A merge to main starts a Production build of Vercel lumina.
Earlier limits (before 19:34, kept for the record; replaced by the policy above): no merge to main; no change to lumina; no Production deploy; no TEST or production migrations; no IAM/RLS/grant changes without approval; no new roles/grants; no QA or audit data deletion; no service_role or Worker credential; no wildcard CORS; no token scope widening; no force push, no tags; never touch Cloudflare Production f67fb7a3 or sentriq-landing; no secrets in chat; every staging push or deploy needs the Reviewer's exact YES via Main. Still true regardless of policy: a merge to main starts a Production build of lumina, and PR #60 is still a draft, not merged.

## 9. Build, test, deploy (names only)
- Install and test: `pnpm install` then `npm test` (node test runner, strip-types) and `npx tsc --noEmit`.
- Build: `next build` (static export to `out/`). Needs these variables set in the shell or CI at build time: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_BACKEND_URL. The build stops if they are missing (lib/portal/env-check.mjs). There is no .env file in the repo and the values are not recorded here. If the URLs change, update `connect-src` in public/_headers.
- Deploy (CLI upload, as done for 5b34e163): `npx wrangler pages deploy out --project-name sentriq-staging-ui --branch staging/forms-inspections` with CLOUDFLARE_API_TOKEN in the environment (stored in the owner's vault entry "Cloudflare API token"). Do not run it without the Reviewer's YES.
- Response headers come from public/_headers (a static export ignores headers() in next.config.mjs).

## 10. Final state (3 Dec 2026, evening). This section replaces anything above that says otherwise.
- This repo (elmasry-platform/sentriq_ui) is demo-only. main = 95c1be38305a708b5f6deda266148aee661926f6 (merge of PR #61). The portal, Supabase auth, backend client and env check were removed; the demo builds with no environment variables. Vercel lumina production (dpl_CP2FDJVXe7hWewk8vVbrLqQGMHwz) serves it at https://lumina-hazel-six-59.vercel.app.
- PR #60 is closed as obsolete (not merged).
- The real frontend is elmasry-platform/sentriq_ui_prod (private). Its main was ba394520176d7a29d7b88108f27a91c90c2fd08c at this time.
- The staging UI https://sentriq-staging-ui.pages.dev is served by the "Deploy staging" GitHub Actions workflow in sentriq_ui_prod (every push to main builds with repo secrets and uploads to the existing Pages project sentriq-staging-ui). Live deployment aadd23a3-e0c0-4a72-84e7-7eabd844ab2c, built from ba394520. Section 9 (build and deploy by hand, env variables, public/_headers, lib/portal/env-check.mjs) describes the old layout and now applies to sentriq_ui_prod only, not to this repo.
- Pushes to this repo cannot change Cloudflare: both Pages projects (sentriq-staging-ui, sentriq-landing) are direct upload with no git source.
- Never touch Cloudflare Production f67fb7a3 or sentriq-landing. No secrets in chat.
