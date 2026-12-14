// The lesson scenes (public/images/og1) reused behind a Practice verse only
// where the scene matches the passage (AGENTS.md: scenes match the specific
// Scripture): Moses addressing Israel for Deuteronomy, Isaiah for Isaiah,
// Jesus answering the scribe for Mark 12:28-34, Paul writing for his letters.
// Any other verse uses the plain lesson-navy card. Presentation only.
const SCENES=Object.freeze({
 moses:'/images/og1/og1-moses-shema.webp',
 isaiah:'/images/og1/og1-isaiah-declaration.webp',
 jesus:'/images/og1/og1-jesus-scribe.webp',
 paul:'/images/og1/og1-paul-writing.webp',
});
const BOOKS=[
 [/^Deuteronomy\b/,'moses'],
 [/^Isaiah\b/,'isaiah'],
 [/^Mark 12:(2[89]|3[0-4])\b/,'jesus'],
 [/^(Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon)\b/,'paul'],
];
export function sceneFor(item){
 const ref=String(item?.reference||'');
 for(const [re,key] of BOOKS)if(re.test(ref))return SCENES[key];
 return null;
}
