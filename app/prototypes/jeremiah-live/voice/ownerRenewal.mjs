// Owner, Dec 15 2026 (live, Claude chat: "Do it"): extend the private iPhone
// voice trial past Dec 18. Same branch, same cumulative cap; it now ends when
// the speech models retire (server/modelRetirement.mjs), never after.
// Recorded in #81 7754264959. Previous renewal: #81 7625743508 (to Dec 18).
export const ownerRenewal = Object.freeze({
  approvalRef: '#81 7754264959',
  expiresAt: '2027-01-06T00:00:00Z',
});

export function renewedOwnerPreview(env) {
  return env?.VERCEL === '1' && env.VERCEL_ENV === 'preview'
    && env.VERCEL_GIT_COMMIT_REF === 'codex/jeremiah-iphone-trial';
}
