const {server,url,chromium}=require('./server.cjs'),assert=require('node:assert/strict');
server.on('error',e=>{if(e.code==='EADDRINUSE')test();else throw e});server.listen(17843,'127.0.0.1',test);
async function test(){let b;try{b=await chromium.launch({channel:'msedge'});const p=await b.newPage();p.setDefaultTimeout(4000);p.on('pageerror',console.error);p.on('dialog',d=>d.accept());await p.addInitScript(()=>{window.sounds=[];window.Audio=class extends Audio{constructor(src){super(src);window.sounds.push(this)}}});await p.goto(url);const btn=name=>p.getByRole('button',{name,exact:true}).click(),key=k=>p.keyboard.press(k),file=p.locator('input[accept="image/*"]'),pic='预置素材/faces/01.png',cell=p.locator('.cell').first(),face=cell.locator('img');
await file.setInputFiles(pic);await btn('移除插图');assert.equal(await file.inputValue(),'');await file.setInputFiles(pic);await btn('移除插图');
await cell.click();await p.locator('footer img').first().click();await key('Delete');assert.equal(await face.count(),0);await key('Control+z');assert.equal(await face.count(),1);await key('Control+y');assert.equal(await face.count(),0);await key('Control+z');
await btn('配乐');await btn('试听本幕');await p.waitForFunction(()=>sounds.some(a=>!a.paused&&a.currentTime>36));await p.locator('.panel input[type=range]').press('Home');await p.waitForFunction(()=>sounds.some(a=>!a.paused&&a.volume===0));await btn('素材');await p.waitForFunction(()=>sounds.every(a=>a.paused));
await file.setInputFiles(pic);await p.locator('input[accept="audio/*"]').setInputFiles('预置素材/review/AB.m4a');await btn('＋ 添加到工程');await btn('填入槽位');await btn('＋ 下一幕');await btn('素材');await btn('从工程移除');assert.equal(await face.count(),0);await key('Control+z');assert.equal(await face.count(),1);await key('Control+y');await key('PageUp');assert.equal(await face.count(),0);console.log('Passed: photo reset, selection shortcuts, live preview gain, cross-scene removal and history')
await p.locator('input[accept=".json"]').setInputFiles('示例工程.json');
const cards=p.locator('.scene');
await cards.nth(2).waitFor();
const labels=()=>cards.locator('span').allTextContents();
const [a1,a2,a3]=await labels();
await cards.first().dragTo(cards.nth(2),{targetPosition:{x:55,y:5}});
assert.deepEqual(await labels(),[a2,a1,a3]);
await cards.last().dragTo(cards.first(),{targetPosition:{x:55,y:5}});
assert.deepEqual(await labels(),[a3,a2,a1]);
await cards.first().dragTo(p.locator('.scene-list'),{targetPosition:{x:55,y:300}});
assert.deepEqual(await labels(),[a2,a1,a3]);
await cards.first().click();
await btn('布局');
const scaleInput=p.getByLabel('槽位内难度脸大小');
const height=async element=>(await element.boundingBox()).height;
const original=await height(face), palette=await height(p.locator('footer img').first());
await scaleInput.press('Home');
assert(await height(face)<original);
await scaleInput.press('End');
assert(await height(face)>original);
assert.equal(await height(p.locator('footer img').first()),palette);
await btn('重置');
assert.equal(await height(face),original);
for(const label of ['槽位编号字号','槽位主文字字号','角标字号']){
 const field=p.getByLabel(label,{exact:true});await field.fill('3');await field.press('Enter');
}
const sizes=await cell.locator('b,strong').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fontSize));
assert.equal(new Set(sizes).size,1);
const slider=p.locator('.bar input');
let prev=0;
for(const n of [0,.04,.08,.12,.16,.2,.38,.41]){
 await slider.evaluate((el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))},n);
 const scale=await face.evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a);
 assert(scale>=prev&&scale<=1);if(n>=.16)assert.equal(scale,1);prev=scale;
}
console.log('Passed: scene insertion, typography, pop scale');
}finally{await b?.close();if(server.listening)server.close()}}
