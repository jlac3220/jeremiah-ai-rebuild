import {useState} from 'react';
import LessonIcon from '../../shared/lesson/LessonIcon';
import './OG1Inquiry.css';

const EVIDENCE=[
 {ref:'Genesis 2:24',quote:'and they shall be one flesh.',title:'A word can describe a union.',shows:'Here echad describes two people becoming “one flesh.” The subject is a marriage, not God.',limit:'Using marriage to define God. The Shema’s own setting decides what “one” means.',thread:'Word usage → Read the subject'},
 {ref:'Isaiah 44:6',quote:'I am the first, and I am the last; and beside me there is no God.',title:'The LORD excludes every rival.',shows:'The LORD says there is no God beside him. That is why the Shema’s “one” means one in number.',limit:'Any other divine person standing before him, beside him, or after him.',thread:'Word usage → The one God'},
 {ref:'Mark 12:29',quote:'The first of all the commandments is, Hear, O Israel; The Lord our God is one Lord:',title:'Jesus carries the confession forward.',shows:'Asked for the first commandment, Jesus repeats the Shema word for word. He confirms the same one LORD.',limit:'Any idea that Jesus revised the Shema into three persons. He confirmed it as Israel had always confessed it.',thread:'The one God → Jesus’ confession'}
];

export default function OG1EchadInquiry({className,index,image,onImageError,onOpenBible}) {
 const [claim,setClaim]=useState(null);
 const evidence=EVIDENCE[index-1];
 const read=ref=><button type="button" className="og1-inquiry-read" onClick={()=>onOpenBible?.(ref)}>{ref} · KJV <LessonIcon name="context"/></button>;
 return <article className={className+' og1-inquiry'} data-inquiry-step={index} aria-label="Why examine the word one?">
  <div className="og1-inquiry-scene">
   {image&&<img className="og1-inquiry-photo" src={image.src} alt="Moses addresses Israel as they receive the confession" onError={onImageError} style={{objectPosition:image.focal||'50% 38%'}}/>}
   <div className="og1-inquiry-shade" aria-hidden="true"/>
   <span className="og1-inquiry-kicker">THE QUESTION BEGINS HERE · DEUTERONOMY 6:4</span>
   <blockquote>“Hear, O Israel: The LORD our God is <mark>one</mark> LORD:”</blockquote>
   <div className="og1-inquiry-word"><strong lang="he" dir="rtl">אֶחָד</strong><span>echad <span aria-hidden="true">→</span> one</span></div>
   <small>The Hebrew word behind “one” in the confession.</small>
  </div>
  <section className="og1-inquiry-copy" key={index} aria-live="polite" aria-atomic="true">
   <span className="og1-inquiry-kicker">{index===0?'01 · ASK THE QUESTION':index===4?'05 · CARRY THE QUESTION FORWARD':`0${index+1} · FOLLOW THE EVIDENCE`}</span>
   {index===0?<>
    <h2>Does “one” really mean one?</h2>
    <p>Many Christians say God is one, yet three persons. So what did Israel mean by “one”?</p>
    <div className="og1-inquiry-claims" role="group" aria-label="Explore two interpretations, not a quiz">
     <button type="button" aria-pressed={claim==='trinity'} onClick={()=>setClaim('trinity')}><strong>Trinitarian</strong><span>One divine being; Father, Son and Spirit are three eternal persons.</span></button>
     <button type="button" aria-pressed={claim==='oneness'} onClick={()=>setClaim('oneness')}><strong>Apostolic Oneness</strong><span>One indivisible God, truly becoming human in Jesus—without three eternal persons.</span></button>
    </div>
    <p className="og1-inquiry-limit">{claim===null?'Tap each view, then follow the evidence.':claim==='trinity'?'“One flesh” shows a use of the word, not proof of three persons in God. Follow the evidence to see what Scripture says.':'“One” means one. The Apostolic explanation also shows how the one God came in real flesh as Jesus, whose prayers were real.'}</p>
    <small className="og1-inquiry-note">Discovery only · No answer to submit or score.</small>
   </>:evidence?<>
    <h2>{evidence.title}</h2>
    <div className="og1-inquiry-evidence"><blockquote>“{evidence.quote}”</blockquote>{read(evidence.ref)}<small>KJV excerpt · Read the whole passage in context.</small></div>
    <div className="og1-inquiry-reason"><strong>WHAT THIS ESTABLISHES</strong><p>{evidence.shows}</p></div>
    <div className="og1-inquiry-limit"><strong>WHAT IT RULES OUT</strong><p>{evidence.limit}</p></div>
    <small className="og1-inquiry-note">{evidence.thread}</small>
   </>:<>
    <h2>One means one.</h2>
    <div className="og1-inquiry-reason"><strong>WHAT WE CAN SAY</strong><p>Echad means “one.” Isaiah rules out any God before, beside, or after the LORD, and Jesus confirms the same confession. The Shema confesses one God, one in number.</p></div>
    <div className="og1-inquiry-limit"><strong>THE QUESTION WE WILL RETURN TO</strong><p>If God is one, who are the Father, Son and Holy Ghost, and who was Jesus praying to? Later in the lesson, John 1, baptism in Jesus’ name, and Jesus’ prayer answer that.</p></div>
    <p className="og1-inquiry-next">Next we follow Isaiah and Paul.</p>
   </>}
  </section>
 </article>;
}
