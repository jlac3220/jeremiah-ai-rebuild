import assert from 'node:assert/strict';
import {VISUAL_ASSETS,WITNESS_PLACEMENTS,GALLERY_ART} from '../src/data/curriculum/visualCatalog.js';
import {createVisualBrief,chooseLessonVisual} from '../src/core/classroom/visualIntelligence.js';
const select=(placement,assets=VISUAL_ASSETS)=>chooseLessonVisual(createVisualBrief({placement}),assets).asset;
for(const [key,placement] of Object.entries(WITNESS_PLACEMENTS)){
 const chosen=select(placement);
 assert.equal(chosen?.portrait?.subject,placement.subject,key);
 assert.equal(chosen.src,chosen.portrait.referenceImage);
}
for(const art of Object.values(GALLERY_ART)){
 assert.ok(art.portrait.references.includes(art.reference));
 assert.equal(art.src,art.portrait.referenceImage);
}
const ministry=WITNESS_PLACEMENTS.jesus;
assert.equal(select({...ministry,lifeStage:'adult'}).src,GALLERY_ART.jesus.src);
for(const mismatch of [{lifeStage:'child'},{period:'childhood'},{reference:'Luke 2:46'},{reference:''}]){
 assert.equal(select({...ministry,...mismatch}),null);
}
assert.equal(select(ministry,[{...select(ministry),src:'other-face.webp'}]),null);
console.log('Character, scene, age and continuity checks passed');
