# Make the `/profile/mcp` OAuth story clear and functional for end-users

## Context

**Problem statement (what the user sees today):**
[app/(pages)/profile/mcp/page.tsx:70-81](app/(pages)/profile/mcp/page.tsx#L70-L81) shows:
> "OAuth (ChatGPT Connectors, Deep Research) … Once WorkOS is provisioned, a 'Connect via OAuth' button appears here … Status: Configured — OAuth linking available."

But:
- **There is no button.** The section only renders static copy. Users with WorkOS configured see the promise and have nothing to click.
- **The status signal lies.** [page.tsx:39](app/(pages)/profile/mcp/page.tsx#L39) derives "configured" from `Boolean(process.env.NEXT_PUBLIC_WORKOS_CLIENT_ID)` — a string being present, not that any flow works end-to-end.
- **[McpClientSetupGuide.tsx](app/components/mcp/McpClientSetupGuide.tsx) never mentions ChatGPT.** A user who came here specifically to connect ChatGPT finds snippets for Claude Desktop, Claude Code, VSCode, Gemini — and no instructions for the very client the OAuth section advertises.
- **Even if they paste the MCP URL into ChatGPT and authorize via WorkOS, it will fail.** [workosAuth.ts:77-80](backend/functions/src/mcp/auth/workosAuth.ts#L77-L80) requires a pre-existing `mcp_identities/{sub}` mapping, and the only code path that writes one is [linkMcpIdentity.ts](backend/functions/src/endpoints/linkMcpIdentity.ts), which has no UI caller. So today **zero users can connect ChatGPT**.

**Why I rejected the previous plan (build a full in-app OAuth linking flow):**

First draft proposed ~15 new files: two new callables, a new service, PKCE utils, a callback page, a hook, a service, a repo, DTO pairs, validators, tests. That's a multi-day feature. It was over-engineered because I didn't question the premise that the user must manually click a button in NextAds before ChatGPT can connect.

**The simpler truth:** The WorkOS `sub` → Firebase `uid` binding doesn't require a separate UI flow. It can be derived automatically from the `email` claim in the WorkOS JWT the first time that JWT reaches our server — the same pattern used by "Sign in with Google" everywhere. The existing backend already has the pieces: [userRepository](backend/functions/src/repos/userRepository.ts) via `admin.auth().getUserByEmail` (precedent: [forgotPasswordService.ts:40](backend/functions/src/services/forgotPasswordService.ts#L40)), and [McpIdentityRepository.linkWorkosIdentity](backend/functions/src/repos/mcpIdentityRepository.ts#L50) already exists. We just teach `verifyWorkosJwt` to auto-link when the sub lookup misses.

That replaces the whole frontend linking UI. The `/profile/mcp` page becomes a clear set of instructions: "Here's the MCP URL. Here's how each client uses it. For ChatGPT, paste this URL and sign in with your NextAds email."

---

## Recommended approach — auto-link by verified email + honest copy

### End-user flow (after the change)

1. User copies the MCP server URL from `/profile/mcp` (already shown in the Setup Guide's "Endpoint URL" section).
2. User pastes it into ChatGPT's connector settings.
3. ChatGPT fetches PRM (works today) → registers via DCR (works today) → opens a browser to WorkOS.
4. User signs into WorkOS using the **same email** as their NextAds account.
5. ChatGPT receives a WorkOS JWT, sends it to our MCP server.
6. Backend: sub lookup misses → we check the JWT's verified email → match a Firebase user → persist the `mcp_identities/{sub} → uid` mapping → proceed. **No in-app step required.**
7. Subsequent calls use the fast-path (sub is now cached in Firestore).

No "Connect via OAuth" button. No callback page. No new hooks/services/repos/DTOs/endpoints. Just a smarter auth check and truthful page copy.

---

## Changes

### Backend (1 file modified + 1 service helper added)

**[backend/functions/src/mcp/auth/workosAuth.ts](backend/functions/src/mcp/auth/workosAuth.ts) — teach `verifyWorkosJwt` to auto-link.**

Current `verifyWorkosJwt` (lines 74-88):
1. Verify JWT → get `sub`.
2. `getUidForWorkosSub(sub)` → if null, throw.

New behavior:
1. Verify JWT → get `sub` **plus** `email` and `email_verified` claims.
2. `getUidForWorkosSub(sub)` → if found, proceed (fast path).
3. If null: require `email_verified === true` and `email` non-empty → `admin.auth().getUserByEmail(email)` → if found, call `McpIdentityRepository.linkWorkosIdentity(sub, uid)` and proceed.
4. If no email, not verified, or no matching Firebase user → throw `InvalidTokenAuthError` as today.

Change `verifyAndExtractSub` to return `{ sub, email, emailVerified }` instead of just `sub`. Update the one internal caller (`verifyWorkosTokenForLinking`) to destructure the new shape but keep its external signature (returns `string`) unchanged — the existing `linkMcpIdentity` endpoint stays backwards-compatible.

**Risk to verify in implementation:** WorkOS access tokens may not include `email` by default (it's standard in ID tokens, variable in access tokens). Mitigation order:
1. **First** check a real JWT with the existing test fixtures / a sample WorkOS token.
2. **If access token lacks email:** fetch once from `${issuer}/oauth2/userinfo` with the token as Bearer. One extra round-trip on first link only, then cached. Wrap in a tiny helper inside `workosAuth.ts`, no new service file.
3. **Fallback:** document that the ChatGPT sign-in email must match the NextAds email.

### Backend tests

Extend the existing `workosAuth` test file (find via scaffold convention — likely `backend/functions/tests/unit/mcp/auth/workosAuth.test.ts` or similar) with three new cases:
- Sub lookup hit → uses existing mapping (regression check).
- Sub lookup miss + matching email + `email_verified=true` → auto-links and returns uid.
- Sub lookup miss + `email_verified=false` → throws.
- Sub lookup miss + no matching Firebase user → throws.

No new endpoints, no new DTOs, no index.ts wiring change.

### Frontend (2 files modified, 0 created)

**[app/(pages)/profile/mcp/page.tsx](app/(pages)/profile/mcp/page.tsx#L70-L81) — rewrite the OAuth section.**

- Remove the `workosConfigured = Boolean(process.env.NEXT_PUBLIC_WORKOS_CLIENT_ID)` local ([line 39](app/(pages)/profile/mcp/page.tsx#L39)) and its conditional status paragraph.
- Replace the entire section body with copy that accurately describes what the user does:
  > **OAuth (ChatGPT Connectors, Deep Research)**
  > ChatGPT Connectors and Deep Research authenticate via OAuth, not personal access tokens. Copy the MCP server URL from the setup guide below and paste it into ChatGPT's connector settings. When prompted to sign in, use the same email as your NextAds account — we'll link the accounts automatically.
- No new imports, no state, no button. Lighter than what's there today.

**[app/components/mcp/McpClientSetupGuide.tsx](app/components/mcp/McpClientSetupGuide.tsx#L57-L103) — add a ChatGPT section.**

- Insert a new `<Section title="ChatGPT Connectors & Deep Research">` between the "Gemini" and "Any other MCP client" sections.
- Body: re-show the endpoint URL via `<LabeledCodeBlock label="Server URL" value={mcpEndpoint} onCopy={onCopy} />`, plus a short description: "Paste this URL into ChatGPT → Settings → Connectors → Add. Sign in with your NextAds email when prompted."
- Reuse the existing `Section`, `CodeBlock`, `LabeledCodeBlock` primitives already in the file. No new utilities in [mcpClientConfigs.ts](app/utils/mcpClientConfigs.ts) — ChatGPT takes a URL, not a JSON snippet.

### Env / config

No env changes. `NEXT_PUBLIC_WORKOS_CLIENT_ID` isn't consulted anymore (the page doesn't branch on WorkOS status). Leave the var in place — it's still used by other potential flows and removing it is out of scope (CLAUDE.md rule 3).

---

## What this does NOT do (explicit scope guard)

- No new callable endpoints (`exchangeAndLinkWorkosCode`, `getMcpIdentityStatus`, etc.).
- No new DTOs or validators.
- No new frontend pages, hooks, services, or repos.
- No PKCE / callback / redirect machinery.
- No change to `linkMcpIdentity` endpoint or its tests.
- No change to `metadata.ts`, `patAuth.ts`, `mcpServer.ts`.
- No change to PAT-based flows for Claude/Code/Cursor/VSCode/Gemini.
- No explicit unlink / rotate UI.

These can all be follow-ups if real-world use reveals the email-match heuristic isn't enough.

---

## Pre-work (per CLAUDE.md)

Run before edits:
- `/load-guides backend` — style guides for the `workosAuth.ts` change and test.
- `/load-guides frontend` — style guides for the two UI files.
- `/load-guides backend-testing` — testing conventions for the auth test extension.

Declare `GUIDES READ` / `ROLE ADOPTED` block before implementing.

---

## Verification

1. **Backend tests** — `npm run test -- --run workosAuth.test.ts` (or whatever the file is once I locate it). All four cases pass.
2. **Frontend tests** — `npm run test -- --run McpClientSetupGuide.test.tsx` (if it exists) plus any page-level tests. Confirm new section renders.
3. **`/guide-audit`** on all three modified files before declaring done.
4. **`/check-affected`** — cross-domain change; runs both suites.
5. **Manual E2E:**
   - `npm run dev`, visit `/profile/mcp`, confirm the OAuth section is now a single paragraph of plain instructions (no button promise, no fake status), and the ChatGPT section appears in the setup guide.
   - Hit the deployed MCP server with a valid WorkOS JWT for a user whose WorkOS email matches an existing Firebase user; confirm `mcp_identities/{sub}` gets auto-created and the MCP request succeeds.
   - Repeat with `email_verified=false` — confirm the request is rejected (401).
   - Verify an existing PAT-based client (Claude Desktop) still works — no regression.

---

## Files touched (index)

- **Modified:** [backend/functions/src/mcp/auth/workosAuth.ts](backend/functions/src/mcp/auth/workosAuth.ts) — auto-link-by-email logic.
- **Modified:** test file colocated with `workosAuth` (exact path discovered at implementation time) — add four cases.
- **Modified:** [app/(pages)/profile/mcp/page.tsx](app/(pages)/profile/mcp/page.tsx) — honest OAuth section, drop `workosConfigured` local.
- **Modified:** [app/components/mcp/McpClientSetupGuide.tsx](app/components/mcp/McpClientSetupGuide.tsx) — add ChatGPT / Deep Research section.
