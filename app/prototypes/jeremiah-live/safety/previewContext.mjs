// Trusted preview context for the owner's provisional script approval
// (Codex blocking finding #100 7385542160, assignment #81 7385558440).
//
// The owner approved the fixed scripts ONLY for an owner-only, adult, United
// States voice preview (scripts.mjs SCRIPT_REVIEW). The crisis wording names
// U.S. numbers (988/911), so the approval must not be usable anywhere else.
//
// "Trusted context" means every field below comes from the server, never
// from the request:
//  - owner:    the route verified the owner (Basic owner credentials or the
//              owner `verify` session) BEFORE minting a context;
//  - audience: pinned to 'adult' by the server (#70 7382680483), never read
//              from the learner;
//  - locale:   the owner's server-side declaration JEREMIAH_LIVE_PREVIEW_LOCALE,
//              which must equal exactly 'US'. It is NEVER inferred from
//              Accept-Language, navigator.language, IP-geolocation headers
//              (x-vercel-ip-country and similar), query strings, bodies or
//              any other request data, all of which a caller can spoof.
// A context exists only if `trustedPreviewContext` minted it: a plain object
// with the same fields is rejected (`isTrustedPreviewContext`). Missing or
// unapproved values return null and the script gate stays closed.
const MINTED=new WeakSet();
export const PREVIEW_LOCALE_ENV='JEREMIAH_LIVE_PREVIEW_LOCALE';
export const APPROVED_PREVIEW_LOCALES=Object.freeze(['US']);

// Fixed reason codes, for status reporting only.
export function previewContextBlockers({env,ownerVerified}={}){
 const b=[];
 if(ownerVerified!==true)b.push('preview-context-not-owner');
 const locale=env?.[PREVIEW_LOCALE_ENV];
 if(typeof locale!=='string'||!locale)b.push('preview-locale-missing');
 else if(!APPROVED_PREVIEW_LOCALES.includes(locale))b.push('preview-locale-not-approved');
 return b;
}
export function trustedPreviewContext({env,ownerVerified}={}){
 if(previewContextBlockers({env,ownerVerified}).length)return null;
 const ctx=Object.freeze({owner:true,audience:'adult',locale:env[PREVIEW_LOCALE_ENV],source:'server-env'});
 MINTED.add(ctx);
 return ctx;
}
export const isTrustedPreviewContext=ctx=>typeof ctx==='object'&&ctx!==null&&MINTED.has(ctx);
