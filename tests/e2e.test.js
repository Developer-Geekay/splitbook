const {chromium}=require('playwright');
const assert=require('assert');const {start}=require('./serve');const {makeDrive,newDevice,openSettings}=require('./harness');
(async()=>{
const srv=await start();const URL='http://localhost:'+srv.address().port+'/index.html';const b=await chromium.launch();
const drive=makeDrive(); // the fake Drive both devices share
const device=async()=>{const d=await newDevice(b,URL,drive,{height:800}); d.p.on('pageerror',e=>{console.error('PAGEERR',e);process.exitCode=1}); return d;};
const backupTap=async q=>{await openSettings(q,'account'); await q.click('[data-act=set-backup]'); await q.waitForFunction(()=>/Backed up ✓/.test(document.querySelector('#toast').innerText),null,{timeout:8000});};
const restoreTap=async(q,from)=>{await openSettings(q,'account'); await q.click('[data-act=set-restore]'); await q.waitForSelector('#rview .bk-row'); await q.click('#rview .bk-row'+(from?':has-text("'+from+'")':':not(:has-text("This device"))')+' [data-x=pick]'); await q.click('[data-x=mode][data-v=clean]'); await q.waitForFunction(()=>!document.querySelector('#rview'),null,{timeout:8000});};
const A=await device(), p=A.p;
// create book with a friend
await p.click('[data-act=new-book]'); await p.fill('#bn','Goa trip'); for(let i=0;i<4&&!/Ravi/.test(await p.innerText('.sheet'));i++){await p.fill('#np','Ravi'); await p.click('[data-x=addp]'); await p.waitForTimeout(200);}
assert(/Ravi/.test(await p.innerText('.sheet')),'Ravi is in the book before saving'); await p.click('[data-x=save]');
// add expense 100.01 split equally, paid by me (offline)
await A.ctx.setOffline(true);
await p.click('.fab'); await p.fill('#ed','Dinner'); await p.fill('#ea','100.01'); await p.click('[data-x=save]');
await p.click('[data-tab=balances]');
const txt=await p.innerText('main'); console.log(txt.replace(/\n+/g,' | '));
assert(/Ravi/.test(txt)); assert(/50\.01|50\.00/.test(txt));
await A.ctx.setOffline(false);
// sign in, then back up from Settings
await p.evaluate(()=>go('')); await p.waitForSelector('.nav'); await openSettings(p, 'account'); await p.click('[data-act=set-in]'); await p.waitForSelector('[data-act=set-backup]',{timeout:8000});
assert(!drive.doc(),'signing in uploads nothing');
await backupTap(p); const up1=drive.doc();
assert(up1 && Object.keys(up1.entries).length===1,'backed up');
await p.evaluate(()=>go('')); await p.click('.bk:has-text("Goa trip")');   // back into the book
// device B signs in -> restores A's backup
const B=await device(); await openSettings(B.p, 'account'); await B.p.click('[data-act=set-in]'); await B.p.waitForSelector('[data-act=set-restore]',{timeout:8000});
assert(!(await B.p.evaluate(()=>document.body.innerText.includes('Goa trip'))),'nothing arrives by itself');
await restoreTap(B.p); await B.p.evaluate(()=>go(''));
await B.p.waitForFunction(()=>document.body.innerText.includes('Goa trip'),null,{timeout:8000});
console.log('B sees book; people on B:',await B.p.evaluate(()=>Object.values(S.doc.people).filter(x=>!x.deleted).map(x=>x.name)));
// B adds an expense and backs up; A restores B's backup and has both
await B.p.click('.bk:has-text("Goa trip")');
await B.p.click('.fab'); await B.p.fill('#ed','Taxi'); await B.p.fill('#ea','40'); await B.p.click('[data-x=save]');
await backupTap(B.p); assert.equal(drive.count('splitbook-backup-'),2,'two devices, two backups');
await restoreTap(p,(await B.p.evaluate(()=>S.meta.deviceName))); await p.waitForFunction(()=>Object.values(S.doc.entries).length===2,null,{timeout:8000});
await p.evaluate(()=>go('')); await p.click('.bk:has-text("Goa trip")'); await p.click('[data-tab=entries]'); console.log((await p.innerText('main')).replace(/\n+/g,' | '));

// delete on A, back up, and B restores it
await p.evaluate(()=>{const id=Object.keys(S.doc.entries)[0];del('entries',id)}); await backupTap(p);
await restoreTap(B.p,(await p.evaluate(()=>S.meta.deviceName))); const n=await B.p.evaluate(()=>live('entries').length); assert.equal(n,1);
await p.evaluate(()=>go('')); await p.click('.bk:has-text("Goa trip")');
// one-tap settle + undo
await p.click('[data-tab=balances]');
const before=await p.evaluate(()=>live('entries').length);
await p.click('[data-act=settle]');
assert.equal(await p.evaluate(()=>live('entries').length),before+1,'settle recorded');
await p.click('#toast button');
assert.equal(await p.evaluate(()=>live('entries').length),before,'settle undone');
// settings must not expose the Google client id
await p.evaluate(()=>go('')); await p.waitForSelector('.nav'); await openSettings(p, 'account');
assert(!(await p.content()).includes('id="cid"'),'no client id field');
console.log('E2E PASS'); await b.close();srv.close();
})().catch(e=>{console.error(e);process.exit(1)});
