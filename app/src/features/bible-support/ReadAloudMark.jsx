// Which chapters Jeremiah can read to you (owner, Dec 31 2026). It goes by the
// recordings themselves (public/bible-audio/index.json): add one and it is marked.
import {audioCount,hasAudio} from './bibleListen.js';
export const Speaker=({className='ra-mark'})=><svg className={className} viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path fill="currentColor" d="M4 9.5v5h3.5L12 19V5L7.500 9.500z"/><path d="M15.500 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/></svg>;
export const ReadAloudMark=({all,book,chapter})=>hasAudio(all,book,chapter)?<Speaker/>:null;
export const ReadAloudKey=({all,book})=>audioCount(all,book)?<p className="ra-key"><Speaker/>Jeremiah can read this chapter to you</p>:null;
