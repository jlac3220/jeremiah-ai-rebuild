// Side-by-side before/after composites for a visual review gallery.
//   node scripts/compose-before-after.cjs <beforeDir> <afterDir> <outDir> <name>...
// Each <name> (e.g. mobile-02-shema-guide-0.jpg) becomes <outDir>/<name>,
// "#90 (before)" left and "This pass (after)" right, at the image's width.
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');
(async()=>{
 const [before,after,out,...names]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
 const b=await chromium.launch();const p=await b.newPage();
 for(const n of names){
  const w=n.startsWith('desktop')?683:390;
  const html=path.resolve(out,'.compose.html');
  const cell=(label,f)=>`<figure style="margin:0;width:${w}px"><figcaption style="font:700 13px/1.4 system-ui;padding:8px 10px;background:#142b50;color:#fff">${label}</figcaption><img src="file://${path.resolve(f)}" style="width:${w}px;display:block"></figure>`;
  fs.writeFileSync(html,`<body style="margin:0;display:flex;gap:12px;align-items:flex-start;background:#cfd6df;padding:12px;width:max-content">${cell(process.env.LABEL_BEFORE||'#90 · before',path.join(before,n))}${cell(process.env.LABEL_AFTER||'Scene interiors · after',path.join(after,n))}</body>`);
  await p.setViewportSize({width:w*2+36,height:800});await p.goto('file://'+html);await p.waitForTimeout(150);
  await p.screenshot({path:path.join(out,n),fullPage:true,type:'jpeg',quality:72});
  fs.unlinkSync(html);
 }
 await b.close();console.log('composed',names.length);
})();
