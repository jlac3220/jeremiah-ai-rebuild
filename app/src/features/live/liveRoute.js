// Jeremiah Live mock screen route (issue #91). Reachable only at #live-mock,
// and only in builds where buildFlags().liveMockPreview is true: Vercel
// preview builds or an explicit local VITE_LIVE_MOCK_PREVIEW=true. Never in
// production, never on the standalone pilot host, not linked from any lesson.
/* global __LIVE_MOCK_PREVIEW__ */
export const LIVE_MOCK_PREVIEW_BUILD=typeof __LIVE_MOCK_PREVIEW__!=='undefined'&&__LIVE_MOCK_PREVIEW__===true;
export function isLiveMockRoute(hash=typeof window==='undefined'?'':window.location.hash,enabled=LIVE_MOCK_PREVIEW_BUILD){
 return enabled===true&&String(hash).replace(/^#\/?/,'')==='live-mock';
}
// Owner voice preview (assignment #81 7383683310): same preview-build-only
// flag; the server route itself stays 404 unless the owner opts in.
export function isLiveVoiceRoute(hash=typeof window==='undefined'?'':window.location.hash,enabled=LIVE_MOCK_PREVIEW_BUILD){
 return enabled===true&&String(hash).replace(/^#\/?/,'')==='live-voice';
}
// Real-time Live Jeremiah (owner option A, Dec 12 2026): same preview-build
// flag; the server actions stay owner-only and 404 unless switched on.
export function isLiveTalkRoute(hash=typeof window==='undefined'?'':window.location.hash,enabled=LIVE_MOCK_PREVIEW_BUILD){
 return enabled===true&&String(hash).replace(/^#\/?/,'')==='talk';
}
// Live practice (owner, Dec 12 2026): Practice with Jeremiah in Live mode,
// adults, memorization only. Same preview-build flag and owner-only server.
export function isLivePracticeRoute(hash=typeof window==='undefined'?'':window.location.hash,enabled=LIVE_MOCK_PREVIEW_BUILD){
 return enabled===true&&String(hash).replace(/^#\/?/,'')==='talk-practice';
}
// The floating flame in the rest of the app opens a Live page by its hash.
export function openLiveRoute(hash){
 window.location.hash=hash;
 window.scrollTo(0,0);
}
