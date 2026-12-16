// Owner, Dec 15 2026 (live, Claude chat: "Do it"): extend the private iPhone
// voice trial past Dec 18. Same branch, same cumulative cap; it now ends when
// the speech models retire (server/modelRetirement.mjs), never after.
// Recorded in #81 7754264959. Previous renewal: #81 7625743508 (to Dec 18).
export const ownerRenewal = Object.freeze({
  approvalRef: '#81 7754264959',
  expiresAt: '2027-01-06T00:00:00Z',
});

// Live everywhere (owner, Dec 16 2026, #181): with JEREMIAH_LIVE_EVERYWHERE=owner
// the same approval, the same cumulative cap and the same expiry also apply to
// production builds of this branch (pilot.jeremiah.app and the production
// address). Still owner-only; still this one branch.
export function renewedOwnerPreview(env) {
  return env?.VERCEL === '1'
    && (env.VERCEL_ENV === 'preview' || (env.JEREMIAH_LIVE_EVERYWHERE === 'owner' && env.VERCEL_ENV === 'production'))
    && env.VERCEL_GIT_COMMIT_REF === 'codex/jeremiah-iphone-trial';
}
