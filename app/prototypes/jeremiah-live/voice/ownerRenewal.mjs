export const ownerRenewal = Object.freeze({
  approvalRef: '#81 7625743508',
  expiresAt: '2026-12-19T06:00:00Z',
});

export function renewedOwnerPreview(env) {
  return env?.VERCEL === '1' && env.VERCEL_ENV === 'preview'
    && env.VERCEL_GIT_COMMIT_REF === 'codex/jeremiah-iphone-trial';
}
