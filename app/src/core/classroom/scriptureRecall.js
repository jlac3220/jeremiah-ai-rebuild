// KJV recall comparison that tolerates speech-to-text spelling slips without
// accepting changed wording. Only sound-alike spellings that dictation commonly
// produces are folded together; every other word must match the KJV exactly.
// A near miss is reported as "close" with a word-level difference, but it is
// not counted as a verified recall (that policy is the owner's decision).
const SOUND_ALIKES=Object.freeze({oh:'o','1':'one',here:'hear',isreal:'israel',isrel:'israel'});

export function normalizeRecall(value){
 return String(value??'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim()
  .split(/\s+/).filter(Boolean).map(word=>SOUND_ALIKES[word]||word);
}

// Word-level edit script (Levenshtein) between expected and given words.
export function diffRecallWords(expectedWords,givenWords){
 const n=expectedWords.length,m=givenWords.length;
 const d=Array.from({length:n+1},(_,i)=>Array.from({length:m+1},(_,j)=>i===0?j:j===0?i:0));
 for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)
  d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(expectedWords[i-1]===givenWords[j-1]?0:1));
 const steps=[];
 let i=n,j=m;
 while(i>0||j>0){
  if(i>0&&j>0&&expectedWords[i-1]===givenWords[j-1]&&d[i][j]===d[i-1][j-1]){steps.unshift({type:'same',word:expectedWords[i-1]});i--;j--;}
  else if(i>0&&j>0&&d[i][j]===d[i-1][j-1]+1){steps.unshift({type:'changed',expected:expectedWords[i-1],given:givenWords[j-1]});i--;j--;}
  else if(i>0&&d[i][j]===d[i-1][j]+1){steps.unshift({type:'missing',expected:expectedWords[i-1]});i--;}
  else{steps.unshift({type:'extra',given:givenWords[j-1]});j--;}
 }
 return {distance:d[n][m],steps};
}

export function compareScriptureRecall(expectedText,responseText){
 const expected=normalizeRecall(expectedText);
 const given=normalizeRecall(responseText);
 if(!given.length||!expected.length)return {status:'empty',accurate:false,distance:expected.length,differences:[]};
 const {distance,steps}=diffRecallWords(expected,given);
 const differences=steps.filter(step=>step.type!=='same');
 const status=distance===0?'exact':distance===1&&expected.length>=4?'close':'different';
 return {status,accurate:status==='exact',distance,differences};
}
