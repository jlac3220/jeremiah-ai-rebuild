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
// Lesson one with Jeremiah leading, out loud (owner, Dec 24 2026).
export function isLessonAloudRoute(hash=typeof window==='undefined'?'':window.location.hash,enabled=LIVE_MOCK_PREVIEW_BUILD){
 return enabled===true&&String(hash).replace(/^#\/?/,'')==='lesson-aloud';
}
// Tell Jeremiah what you think of the app, out loud (owner, Dec 24 2026).
export function isTellRoute(hash=typeof window==='undefined'?'':window.location.hash,enabled=LIVE_MOCK_PREVIEW_BUILD){
 return enabled===true&&String(hash).replace(/^#\/?/,'')==='tell-jeremiah';
}
// The old Live practice screen was #talk-practice. It was retired on Dec 22 2026
// (owner): hands-free practice is part of Practice. Old links open Practice.
export const isRetiredPracticeRoute=(hash=typeof window==='undefined'?'':window.location.hash)=>String(hash).replace(/^#\/?/,'')==='talk-practice';
