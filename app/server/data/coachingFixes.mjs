// One-time tidy (owner, Dec 23 2026: "Can u do this?"). His first coaching was
// saved as loose remarks before guidelines were written for him. Each is matched
// by how it begins, so anything he has rewritten himself is left alone. Once his
// Answer check page has opened, the new lines are saved and this file can go.
const FIXES=[
 [/^Why would you not mention the Old Test/,'When someone asks who God is, start in the Old Testament, then show how he made himself known in Jesus.'],
 [/^(2\. ?")?Feels a little like/,'Call speaking in tongues the initial sign of receiving the Holy Ghost, not the only sign of the Spirit in someone’s life.'],
 // "Not what you teach" had him say "the Oneness answer is", like an outsider
 // (answer check, Dec 23 2026), so the owner had it reworded.
 [/^(You can't say ?(…|\.\.\.) ?I don't teach|Say what the apostles taught, not what you teach\.)/,'Say what the Bible says, plainly, as the truth you live by. Don’t call it the Oneness view or something you teach. Stay gentle, even when the answer is no.'],
 [/^They said: Would be better if there was a short greeting/,'When you use two passages, show how one explains the other.'],
 [/^Maybe ?(…|\.\.\.) ?something like ?(…|\.\.\.) ?we both believe/,'When someone believes differently, start with what you both believe, then show the difference from the Bible. If you ask a question, make it one a real person would ask.'],
 [/^A little more than just Hello/,'Greet people warmly when a conversation first starts. After that, just talk with them.'],
];
export function tidyGuide(guide){
 const text=String(guide||'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').trim();
 return FIXES.find(([begins])=>begins.test(text))?.[1]||guide;
}
