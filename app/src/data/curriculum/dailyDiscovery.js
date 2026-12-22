import {CHARACTER_ART} from './characterArt.js';
import {GALLERY_ART} from './visualCatalog.js';
import {BOOKS,findBook} from '../../core/practice/passageSource.js';
// Each scene is paired with a standards passage and a related classroom entry.
function scene(name,reference,alt,portrait,practice=reference){
 return {src:'/images/discovery/'+name+'.webp',reference,alt,portrait,practice};
}
const original=[
 [scene('well','John 4:19–24','Jesus and the Samaritan woman at the well',CHARACTER_ART.jesusMinistry,'John 4:24'),[
  'What does it mean to worship in spirit and in truth?',
  'Why did Jesus say God is a Spirit?',
  'Does worship depend on where you are?'
 ],'OG.2.1.18','God as Spirit'],
 [scene('passover','Exodus 12:7–13','A marked doorway on the night of Passover',null,'Exodus 12:13'),[
  'Why was the doorway marked at Passover?',
  'What did the blood on the doorposts signify?',
  'What did God promise the families inside?'
 ],'NB.2.2.18','Sacrifice, blood, and cleansing'],
 [scene('philip','Acts 8:30–38','Philip and the Ethiopian official read a scroll together',null,'Acts 8:36'),[
  'Why did the Ethiopian official ask to be baptized?',
  'What did Philip explain on the road?',
  'What happened when they came to water?'
 ],'NB.5.6.18','Water baptism in Acts'],
 [{...GALLERY_ART.moses,reference:'Deuteronomy 6:4–9',practice:'Deuteronomy 6:4'},[
  'Why did Moses tell Israel to listen?',
  'What does it mean that the LORD is one?',
  'Why is the Shema central to Israel’s faith?'
 ]],
 [scene('temple','Luke 2:41–52','Jesus at twelve among teachers in the temple',CHARACTER_ART.jesusTemple,'Luke 2:52'),[
  'What does Luke tell us about Jesus growing up?',
  'How did Jesus grow in wisdom?',
  'What does Jesus’ childhood reveal about His humanity?'
 ],'OG.10.1.18','The deity and humanity of Jesus'],
 [scene('rainbow','Genesis 9:12–17','A rainbow over the mountains after the flood',null,'Genesis 9:13'),[
  'What promise did the rainbow represent?',
  'Why did God give Noah a sign?',
  'What is a covenant?'
 ],'OG.3.3.18','God’s covenant promises'],
 [scene('craftsman','Isaiah 44:14–17','A craftsman carves an idol beside a fire made with wood',null,'Isaiah 44:17'),[
  'Why does Isaiah describe a man burning half a tree?',
  'What makes God different from an idol?',
  'What does the craftsman ask his carving to do?'
 ]],
 [scene('nicodemus','John 3:1–8','Jesus speaking with Nicodemus at night',CHARACTER_ART.jesusMinistry,'John 3:5'),[
  'What did Jesus mean by being born again?',
  'Why did Jesus speak of water and the Spirit?',
  'What did Jesus tell Nicodemus about entering God’s kingdom?'
 ],'NB.6.1.18','The necessity of spiritual birth'],
 [scene('tomb','Matthew 28:1–7','The empty tomb at dawn with the stone rolled aside',null,'Matthew 28:6'),[
  'Why was the tomb empty?',
  'What did the angel tell the women at the tomb?',
  'Why is the resurrection central to the gospel?'
 ],'NB.3.1.18','The death, burial, and resurrection of Jesus'],
 [{...GALLERY_ART.jesus,reference:'Mark 12:28–34',practice:'Mark 12:29'},[
  'Why did Jesus quote Moses to the scribe?',
  'How did Jesus answer the scribe’s question?',
  'What did Jesus teach about the one God?'
 ]],
 [scene('scrolls','Acts 17:11','Scripture scrolls open for study in Berea'),[
  'How did the Bereans test what they heard?',
  'Why did the Bereans search the Scriptures daily?',
  'How can we check a teaching against Scripture?'
 ],'OG.15.3.18','Discernment and doctrinal maturity'],
 [{...GALLERY_ART.apostles,reference:'1 Corinthians 8:4–6',practice:'1 Corinthians 8:4'},[
  'Why did Paul talk about idols in a letter about food?',
  'What did Paul teach Corinth about the one God?',
  'How did Paul explain the difference between God and idols?'
 ]]
];

// The reading shows the whole encounter. Practice takes one verse within it.
// The portrait points to the visual reference for that person at that age.
function feature(name,id,reference,verse,alt,questions,portrait){
 const practice=reference.split(':')[0]+':'+verse;
 const art=name==='isaiah'?{...GALLERY_ART.prophets,reference,practice}:scene(name,reference,alt,portrait,practice);
 return [art,questions,id==='OG.1.2'?'OG.1.LESSON.18':id+'.18'];
}
const {jesusMinistry:jesus,paul}=CHARACTER_ART;
const more=[
 feature('bush','OG.4.1','Exodus 3:1–15',14,'Moses removes his sandals at the burning bush',[
  'What did God mean by “I AM”?','Why did Moses take off his shoes?','What name was Moses to give Israel?'],CHARACTER_ART.mosesHoreb),
 feature('gate','OG.12.2','Acts 3:1–16',6,'Peter reaches for a man at the gate called Beautiful',[
  'What happened at the gate called Beautiful?','What did Peter offer instead of money?','Why did Peter turn attention away from himself?'],CHARACTER_ART.peter),
 feature('philip-father','OG.7.3','John 14:6–11',9,'Jesus speaks with Philip and the other disciples at supper',[
  'Why did Philip ask to see the Father?','What did Jesus say Philip had already seen?','What did Jesus say His works revealed?'],jesus),
 feature('haran','NB.2.1','Genesis 12:1–5',3,'Abram and his household leave Haran',[
  'Why did Abram leave home at seventy-five?','What did God promise Abram?','How would Abram’s calling reach other families?'],CHARACTER_ART.abram),
 feature('jailer','NB.5.6','Acts 16:25–34',33,'The jailer finds Paul and Silas still inside the open prison',[
  'Why was the jailer baptized that very night?','What did the jailer ask Paul and Silas?','What did the jailer do for the men in his care?'],paul),
 feature('heavens','OG.3.5','Psalms 19:1–6',1,'Stars over desert cliffs',[
  'What can the night sky tell us about God?','How can the heavens speak without words?','Who can see the testimony of creation?']),
 feature('garden','OG.10.3','Matthew 26:36–46',39,'Jesus prays at night among olive trees in Gethsemane',[
  'Why did Jesus pray in Gethsemane?','What did Jesus ask His disciples to do?','What does the prayer about the cup reveal?'],jesus),
 feature('bread','NB.13.1','Acts 2:41–47',42,'Believers break bread in a Jerusalem home',[
  'What did the first church look like?','What did believers keep doing after baptism?','How did the first believers care for one another?']),
 feature('tabernacle','OG.4.2','Exodus 40:33–38',35,'A cloud covers the tabernacle in Israel’s camp',[
  'Why couldn’t Moses enter the tabernacle?','What filled the tent when Moses finished the work?','How did Israel know when to move camp?']),
 feature('ephesus','NB.8.3','Acts 19:1–7',5,'Paul speaks with disciples in Ephesus',[
  'Why were these disciples baptized again?','What did Paul ask when he arrived in Ephesus?','What happened when Paul laid hands on them?'],paul),
 feature('mary','OG.8.1','Luke 1:26–38',35,'Mary listens to the announcement in Nazareth',[
  'Why would Mary’s child be called the Son of God?','What did Mary ask the angel?','How did Mary respond to God’s promise?']),
 feature('eden','NB.1.2','Genesis 3:22–24',24,'A flaming sword guards the way to the tree of life',[
  'Why was the way to the tree of life guarded?','What changed when Adam left Eden?','Where did God send Adam after he sinned?']),
 feature('cornelius','NB.12.2','Acts 10:44–48',46,'Peter hears the household of Cornelius praising God',[
  'How did Peter know they received the Holy Ghost?','Why were Peter’s companions astonished?','What did Peter command after they spoke in tongues?'],CHARACTER_ART.peterCaesarea),
 feature('lamp','NB.14.1','Matthew 5:14–16',16,'An oil lamp lights a room from its stand',[
  'Why put a light where everyone can see it?','Who gets the glory when people see good works?','What does a lamp teach us about living our faith?']),
 feature('isaiah','OG.1.2','Isaiah 44:6–8',6,'',[
  'Why does God call Himself the first and the last?','What does Isaiah mean by “beside me”?','What did the LORD ask His witnesses?'],CHARACTER_ART.isaiah),
 feature('athens','NB.4.1','Acts 17:22–31',30,'Paul addresses the Athenians on Mars Hill',[
  'What did Paul ask the people of Athens to do?','How did an altar lead Paul into a conversation?','Why did Paul bring up the resurrection in Athens?'],paul),
 feature('porch','OG.7.3','John 10:22–30',30,'Jesus walks in Solomon’s porch in winter',[
  'What did Jesus mean by “I and my Father are one”?','How do the sheep recognize their shepherd?','What did Jesus say His works proved?'],jesus),
 feature('deep','OG.11.2','Genesis 1:1–3',2,'Dark waves before the first light',[
  'Where do we first read about the Spirit of God?','What moved over the waters?','What happened when God spoke into the darkness?']),
 feature('pentecost','NB.7.3','Acts 2:32–41',38,'Peter addresses the crowd at Pentecost with the eleven',[
  'Why did they ask, “What shall we do?”','What answer did Peter give the crowd?','Who did Peter say the promise was for?'],CHARACTER_ART.peter),
 feature('incense','OG.4.4','Leviticus 16:2–13',13,'The high priest in linen carries incense at the veil',[
  'Why couldn’t Aaron enter the holy place at any time?','What was Aaron to wear on the day of atonement?','Why did the priest bring incense inside the veil?']),
 feature('galilee','OG.9.1','Matthew 28:16–20',19,'The risen Jesus addresses His disciples on a mountain in Galilee',[
  'Why did Jesus say “name” in the singular?','Whom did Jesus send the disciples to teach?','What promise did Jesus give as He sent them out?'],jesus),
 feature('books','NB.4.5','Acts 19:18–20',19,'Believers burn their former books of magic in Ephesus',[
  'What did repentance look like in Ephesus?','Why did these believers burn valuable books?','What happened as people gave up their old practices?']),
 feature('abram','NB.9.1','Genesis 15:1–6',6,'Abram looks up at the stars outside his tent',[
  'Why did God ask Abram to count the stars?','What did Abram believe before he saw an answer?','What did God count as righteousness?'],CHARACTER_ART.abram),
 feature('saul','NB.8.1','Acts 9:10–19',18,'Ananias lays his hands on Saul in Damascus',[
  'Why did Ananias call Saul his brother?','What worried Ananias about visiting Saul?','What did Saul do after his sight returned?'],CHARACTER_ART.saul),
 feature('cup','NB.11.1','Matthew 26:26–29',28,'Jesus holds the cup at supper',[
  'What did Jesus say the cup represented?','Why did Jesus speak of forgiveness at supper?','What did Jesus tell the disciples about His blood?'],jesus),
 feature('sinai','NB.13.1','Exodus 19:3–19',6,'Lightning and smoke on Sinai above the camp',[
  'What did God call Israel to become at Sinai?','How did Israel answer God’s covenant invitation?','What did the people hear at the mountain?']),
 feature('samaria','NB.8.2','Acts 8:12–17',16,'Peter and John lay hands on believers in Samaria',[
  'Why did Peter and John go to Samaria?','What had the Samaritans received before the apostles arrived?','When did the Samaritans receive the Holy Ghost?'],CHARACTER_ART.peter),
 feature('sheep','OG.6.2','Isaiah 53:4–7',6,'Scattered sheep on a rocky hillside',[
  'Why did Isaiah compare us to wandering sheep?','Whose griefs did the servant carry?','What does Isaiah say about the cost of our peace?']),
 feature('joseph','OG.5.3','Matthew 1:18–25',21,'Joseph asleep when an angel comes to him in a dream',[
  'Why was Joseph told to name the child Jesus?','What changed Joseph’s plans for Mary?','What does the name Emmanuel mean?']),
 feature('agrippa','NB.4.3','Acts 26:19–23',20,'Paul speaks in chains before Agrippa',[
  'What did Paul say should follow repentance?','How did Paul answer the vision he received?','What did Paul tell Agrippa about the resurrection?'],paul),
 feature('thirsty','NB.7.2','John 7:37–39',38,'Jesus calls to the crowd on the last day of the feast',[
  'Who did Jesus invite to come and drink?','What did Jesus mean by rivers of living water?','Why does John connect this invitation with the Spirit?'],jesus),
 feature('solomon','OG.4.3','1 Kings 8:6–11',11,'A cloud fills Solomon’s temple as the priests come out',[
  'Why did the priests have to stop ministering?','What filled the temple after the ark was brought in?','How does the temple cloud recall the tabernacle?']),
 feature('languages','NB.7.1','Acts 2:1–12',4,'Pilgrims from many lands hear their own languages in Jerusalem',[
  'What amazed the visitors at Pentecost?','Who gave the disciples the words to speak?','What did the crowd hear in their own languages?']),
 feature('olives','OG.10.2','Mark 13:32–37',32,'Jesus teaches on the Mount of Olives overlooking the temple',[
  'Who knows the day and the hour?','Why did Jesus tell His disciples to watch?','What can a doorkeeper teach us about readiness?'],jesus),
 feature('neighbor','NB.9.4','James 2:14–18',17,'A woman offers bread to a neighbor at her door',[
  'What good are kind words to a hungry neighbor?','How can someone see your faith?','What does James mean by dead faith?']),
 feature('council','OG.12.2','Acts 4:7–12',12,'Peter and John before the rulers in Jerusalem',[
  'Why did the council ask about a name?','How did Peter explain the healing to the rulers?','What did Peter say about salvation in any other name?'],CHARACTER_ART.peter),
 feature('creation','OG.3.1','John 1:1–5',3,'Light falls across mountains, trees and running water',[
  'What does John say was made by the Word?','Why does John begin with creation?','How does John connect life and light?']),
 feature('risen','NB.4.1','Luke 24:36–49',47,'The risen Jesus shows His hands to the disciples',[
  'What did Jesus tell the disciples to preach?','Why did Jesus show them His hands and feet?','Where was the preaching to begin?'],jesus),
 feature('jordan','NB.4.3','Matthew 3:5–10',8,'John the Baptist addresses people by the Jordan',[
  'What fruit did John expect from repentance?','Why did John challenge those relying on ancestry?','What did people confess at the Jordan?']),
 feature('miletus','OG.15.3','Acts 20:28–38',31,'Paul prays with the elders before sailing from Miletus',[
  'Why did Paul warn the elders to watch?','Who was entrusted to the elders’ care?','What did Paul do before saying goodbye?'],paul),
 feature('bethlehem','OG.6.1','Micah 5:2–4',2,'A view of Bethlehem from the surrounding hills',[
  'Why did Micah single out little Bethlehem?','What did Micah say would come from Bethlehem?','How would the promised ruler care for His people?']),
 feature('prayer','NB.13.2','John 17:20–23',21,'Jesus prays with His disciples',[
  'Who else did Jesus pray for that night?','What did Jesus ask for future believers?','What would the world learn from their unity?'],jesus),
 feature('water','NB.6.2','Isaiah 44:3–5',3,'A shoot grows where water reaches dry ground',[
  'Why did Isaiah describe water on thirsty ground?','What did God promise to pour out on the next generation?','How did Isaiah picture the growth that would follow?']),
 feature('report','NB.12.2','Acts 11:12–18',17,'Peter describes what happened in Caesarea to believers in Jerusalem',[
  'Why did Peter remember the beginning?','What promise came to Peter’s mind?','How did the believers respond to Peter’s report?'],CHARACTER_ART.peterCaesarea),
 feature('mount','NB.15.1','Matthew 7:21–27',21,'Jesus teaches on a hillside in Galilee',[
  'Why isn’t calling Jesus Lord enough?','What made one builder wise?','What did both builders hear before the storm came?'],jesus),
 feature('cross','NB.3.1','Matthew 27:45–54',54,'Three distant crosses on Calvary as darkness covers the land',[
  'What did the centurion say when Jesus died?','What happened to the temple veil?','When did darkness fall over the land?']),
 feature('caesarea','NB.13.1','Matthew 16:13–18',18,'Jesus questions His disciples near Caesarea Philippi',[
  'Who did Peter say Jesus was?','Why did Jesus ask the disciples for their own answer?','What did Jesus promise to build?'],jesus),
 feature('truth','NB.9.1','John 8:30–36',32,'Jesus addresses listeners in the temple',[
  'What did Jesus say would make them free?','How did Jesus describe a disciple?','What kind of bondage did Jesus mean?'],jesus)
];

// Keep the original twelve days in sequence at the transition. Show one
// question per scene per pass, using local calendar days even across DST.
const topics=[...original,...more];
export function discoveryForDay(day){
 const index=day-20796+2*topics.length; // Dec 9, 2026 starts the third question set.
 const [art,questions,id='OG.1.LESSON.18',title]=topics[((index%topics.length)+topics.length)%topics.length];
 const round=Math.floor(index/topics.length);
 return {art,question:questions[((round%3)+3)%3],id,title,passage:art.practice||art.reference};
}

// Portraits already reviewed for more than one verse (CHARACTER_ART references).
const REVIEWED_PORTRAITS={
 'Isaiah 43:10':['prophets','isaiah'],'Isaiah 45:5':['prophets','isaiah'],'1 Corinthians 8:4-6':['apostles','paul']
};
const FOCAL={'Deuteronomy 6:4':'50% 0%','John 3:5':'50% 0%','Mark 12:29':'50% 3%'};

// Settings for every other verse. No people and no event, so the picture never
// claims to show what the verse describes.
const setting=(src,alt,focal='50% 50%')=>({src,alt,focal,setting:true});
const VALLEY=setting('/brand/bible-valley.webp','Morning light over a river valley');
const STARS=setting('/images/discovery/heavens.webp','Stars over desert cliffs','50% 40%');
const LAND=setting('/images/discovery/creation.webp','Light falls across mountains, trees and running water','50% 30%');
const SCROLLS=setting('/images/discovery/scrolls.webp','Scripture scrolls open on a table','50% 55%');
const LAMP=setting('/brand/ask-lamp.webp','An oil lamp burning at dusk');
const ROOM=setting('/images/discovery/lamp.webp','An oil lamp lighting a quiet room','50% 20%');
// Upper bound of each group in Bible order (1 = Genesis, 66 = Revelation).
const SETTINGS=[
 [17,[VALLEY,STARS]],          // Law and history
 [22,[STARS,LAND,VALLEY]],     // Job to Song of Solomon
 [39,[SCROLLS,VALLEY]],        // Prophets
 [44,[VALLEY,ROOM]],           // Gospels and Acts
 [65,[LAMP,SCROLLS,ROOM]],     // Letters
 [66,[STARS,SCROLLS]],         // Revelation
];
function parsePassage(reference){
 const m=String(reference||'').match(/^(.+?)\s+(\d+):(\d+)(?:\s*[-–]\s*(?:(\d+):)?(\d+))?$/);
 if(!m)return null;
 const book=findBook(m[1]);
 if(!book)return null;
 const chapter=Number(m[2]),from=Number(m[3]);
 if(m[4]&&Number(m[4])!==chapter)return null;
 return {osis:book.osis,chapter,from,to:m[5]?Number(m[5]):from};
}
const SCENE_PASSAGES=topics.map(([scene])=>({scene,at:parsePassage(scene.reference)})).filter(x=>x.at);

// Only reuse art for the verse it accompanies, or a reviewed match. Lesson
// pages use this one, and show no picture when nothing was made for the verse.
export function practiceArt(reference){
 const target=reference==='Luke 22:42'?'Matthew 26:39':reference;
 const exact=topics.find(([scene])=>(scene.practice||scene.reference)===target)?.[0];
 if(exact)return {...exact,focal:FOCAL[target]||exact.focal||'50% 26%'};
 const [scene,person]=REVIEWED_PORTRAITS[target]||[];
 const portrait=GALLERY_ART[scene];
 return portrait&&CHARACTER_ART[person].references.includes(target)?{...portrait,focal:portrait.focal||'50% 26%'}:null;
}

// Practice can open any verse in the Bible, so it always has a picture:
// art for that verse, then a scene whose passage contains every verse chosen,
// then a setting for that part of the Bible (the same one each time).
export function verseArt(reference){
 const own=practiceArt(reference);
 if(own)return own;
 const at=parsePassage(reference);
 if(!at)return null;
 const inside=SCENE_PASSAGES.find(x=>x.at.osis===at.osis&&x.at.chapter===at.chapter&&at.from>=x.at.from&&at.to<=x.at.to)?.scene;
 if(inside)return {...inside,focal:FOCAL[inside.practice]||inside.focal||'50% 26%'};
 return settingArt(reference);
}

// Scenery alone, for a review: it must not hint at the hidden words.
export function settingArt(reference){
 const at=parsePassage(reference);
 if(!at)return null;
 const order=BOOKS.findIndex(b=>b.osis===at.osis)+1;
 const choices=SETTINGS.find(([last])=>order<=last)[1];
 return choices[(at.chapter+at.from)%choices.length];
}
