// First-use microphone setup (#69 7324109413). Offline, no browser.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MIC_SETUP_KEY,readMicSetup,saveMicSetup,clearMicSetup,needsMicSetup,embeddedBrowser,micPlatform,micSetupCopy} from '../src/features/practice/micSetup.js';

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('ok -',name);};
const memStore=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m};};
const UA={
 iosSafari:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
 iosChrome:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
 iosWebView:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
 instagram:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0',
 androidChrome:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
 androidWv:'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36',
 macSafari:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
 win:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
};

test('nothing stored means setup is needed; a saved choice ends it',()=>{
 const st=memStore();
 assert.equal(readMicSetup(st),null);
 assert.equal(needsMicSetup({setup:readMicSetup(st)}),true);
 saveMicSetup(st,'voice',new Date('2026-12-01T00:00:00Z'));
 assert.deepEqual(readMicSetup(st),{done:true,prefer:'voice',at:'2026-12-01T00:00:00.000Z'});
 assert.equal(needsMicSetup({setup:readMicSetup(st)}),false);
 clearMicSetup(st);assert.equal(readMicSetup(st),null);
});

test('only completion and voice/typing preference are stored — never a permission claim',()=>{
 const st=memStore();saveMicSetup(st,'typing');
 const raw=JSON.parse(st.m.get(MIC_SETUP_KEY));
 assert.deepEqual(Object.keys(raw).sort(),['at','done','prefer']);
 assert.doesNotMatch(JSON.stringify(raw),/grant|allow|permission/i);
 assert.equal(readMicSetup(st).prefer,'typing');
});

test('corrupt or unknown stored values are ignored safely',()=>{
 const st=memStore();st.setItem(MIC_SETUP_KEY,'{bad');assert.equal(readMicSetup(st),null);
 st.setItem(MIC_SETUP_KEY,JSON.stringify({done:true,prefer:'granted'}));assert.equal(readMicSetup(st).prefer,'voice');
 st.setItem(MIC_SETUP_KEY,JSON.stringify({done:'yes'}));assert.equal(readMicSetup(st),null);
 const throwing={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
 assert.equal(readMicSetup(throwing),null);assert.equal(saveMicSetup(throwing,'voice').done,true);
});

test('the browser reporting "granted" skips the card; "denied" and "prompt" still show it',()=>{
 assert.equal(needsMicSetup({setup:null,permission:'granted'}),false);
 assert.equal(needsMicSetup({setup:null,permission:'denied'}),true);
 assert.equal(needsMicSetup({setup:null,permission:'prompt'}),true);
 assert.equal(needsMicSetup({setup:null,permission:'unknown'}),true);
});

test('embedded (in-app) browsers are recognised; real browsers are not',()=>{
 for(const k of ['iosWebView','instagram','androidWv'])assert.equal(embeddedBrowser(UA[k]),true,k);
 for(const k of ['iosSafari','iosChrome','androidChrome','macSafari','win'])assert.equal(embeddedBrowser(UA[k]),false,k);
});

test('platforms map to the right steps (Safari: Website Settings › Microphone › Allow)',()=>{
 const p=k=>micPlatform({ua:UA[k],standalone:false,touchMac:false});
 assert.equal(p('iosSafari'),'ios-safari');assert.equal(p('iosChrome'),'ios-other');assert.equal(p('instagram'),'embedded');
 assert.equal(p('androidChrome'),'android');assert.equal(p('macSafari'),'mac-safari');assert.equal(p('win'),'desktop');
 assert.equal(micPlatform({ua:UA.iosSafari,standalone:true,touchMac:false}),'ios-home');
 const ios=micSetupCopy({platform:'ios-safari'}).steps.join(' ');
 assert.match(ios,/aA/);assert.match(ios,/Website Settings/);assert.match(ios,/Microphone to Allow/);
 const emb=micSetupCopy({platform:'embedded'});
 assert.match(emb.embedded,/own browser/);assert.match(emb.steps.join(' '),/Open in browser/);
});

test('copy explains first-ask vs repeated asks, offers typing, and never over-promises',()=>{
 for(const platform of ['ios-safari','mac-safari','ios-home','ios-other','android','desktop','embedded']){
  for(const permission of ['unknown','prompt','denied','granted']){
   const c=micSetupCopy({platform,permission});
   const all=[c.why,c.first,c.blocked,c.embedded,c.typing,...c.steps].filter(Boolean).join(' ');
   assert.doesNotMatch(all,/never ask again|permanent|forever|always allowed|won.t ask again/i,platform);
   assert.match(c.first,/Allow/);assert.match(c.first,/ask again/);assert.match(c.first,/same address keeps asking/);assert.match(c.typing,/type/);
   assert.equal(Boolean(c.blocked),permission==='denied');
  }
 }
});

test('page wiring: no prompt on load; every home start goes through the setup gate',()=>{
 const src=readFileSync(new URL('../src/features/practice/PracticeWithJeremiah.jsx',import.meta.url),'utf8');
 const home=src.slice(src.indexOf('if(setupFor&&!active)'));
 const jsx=home.slice(0,home.indexOf('function BlindTestCard'));
 assert.doesNotMatch(jsx,/[^a-zA-Z]start\(/,'home and picker call begin(), not start()');
 assert.match(src,/needsMicSetup\(\{setup:micSetupRef\.current,permission:micPermRef\.current\}\)/);
 assert.doesNotMatch(src,/useEffect\([^)]*getUserMedia/);
 // typing preference: the microphone is not opened at session start
 assert.match(src,/if\(usePersistent\)\{if\(!preferTyping\)openMic\(\{retry:true\}\);\}/);
 const card=src.slice(src.indexOf('function MicSetup'),src.indexOf('const MOOD='));
 assert.doesNotMatch(card,/getUserMedia|openMic|acquire|setTimeout/,'the card itself never requests or polls');
});

console.log(`\n${passed} mic setup tests passed`);
