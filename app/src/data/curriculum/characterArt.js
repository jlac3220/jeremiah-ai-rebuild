// One visual model per person and life stage. These are artistic references,
// not claims about historical appearance. Additional scenes need a visual
// comparison with the reference before their paths are added to that stage.
function portrayal(subject,lifeStage,period,referenceImage,appearance,references){
 return Object.freeze({subject,lifeStage,period,referenceImage,appearance,
  references:Object.freeze(references)});
}
export const CHARACTER_ART=Object.freeze({
 mosesHoreb:portrayal('Moses','adult','Horeb before the exodus',
  '/images/discovery/bush.webp','Weathered shepherd, gray hair and striped mantle',['Exodus 3:1–15']),
 peter:portrayal('Peter','adult','Early Jerusalem ministry',
  '/images/discovery/pentecost.webp','Short dark curls and beard, ochre mantle',['Acts 2:32–41','Acts 3:1–16','Acts 4:7–12','Acts 8:12–17']),
 peterCaesarea:portrayal('Peter','adult','Visit to Cornelius and report in Jerusalem',
  '/images/discovery/cornelius.webp','Same curls and ochre mantle, beard beginning to gray',['Acts 10:44–48','Acts 11:12–18']),
 abram:portrayal('Abram','elder','Departure from Haran and promise of descendants',
  '/images/discovery/abram.webp','Silver hair, full beard and woven mantle',['Genesis 12:1–5','Genesis 15:1–6']),
 saul:portrayal('Paul','young adult','Saul in Damascus',
  '/images/discovery/saul.webp','Dark curls and beard before the later missionary journeys',['Acts 9:10–19']),
 moses:portrayal('Moses','elder','Address to Israel in Moab',
  '/images/og1/og1-moses-shema.webp','Long gray hair and beard, weathered face, striped mantle and staff',['Deuteronomy 6:4']),
 isaiah:portrayal('Isaiah','adult','Prophetic ministry in Judah',
  '/images/og1/og1-isaiah-declaration.webp','Short dark curls, full dark beard, brown woven robe',['Isaiah 43:10','Isaiah 44:6','Isaiah 45:5']),
 jesusMinistry:portrayal('Jesus','adult','Adult public ministry',
  '/images/og1/og1-jesus-scribe.webp','Dark wavy shoulder-length hair, full beard, light robe and brown mantle',['Mark 12:29','John 4:24','John 3:5']),
 jesusTemple:portrayal('Jesus','child','At twelve in the temple',
  '/images/discovery/temple.webp','Wavy hair, child proportions and no beard',['Luke 2:41-52','Luke 2:46','Luke 2:52']),
 paul:portrayal('Paul','adult','Writing to the Corinthians',
  '/images/og1/og1-paul-writing.webp','Receding dark curls, graying beard, deep red mantle',['1 Corinthians 8:4','1 Corinthians 8:4-6'])
});

export function matchesCharacter(brief,asset,normalize){
 const portraits=Object.values(CHARACTER_ART);
 const model=portraits.find(p=>p.referenceImage===asset.src);
 const subjects=asset.subjects||[];
 if(!model){
  // No alternate likeness for a known person, including stages awaiting art.
  return !portraits.some(p=>subjects.some(s=>normalize(s)===normalize(p.subject)));
 }
 if(!subjects.includes(model.subject)||asset.portrait!==model)return false;
 if(brief.subject&&normalize(brief.subject)!==normalize(model.subject))return false;
 if(brief.lifeStage&&brief.lifeStage!==model.lifeStage)return false;
 if(brief.period&&brief.period!==model.period)return false;
 return brief.reference?model.references.some(r=>normalize(r)===normalize(brief.reference)):
  Boolean(brief.lifeStage||brief.period);
}
