// Backup and Restore: one file for each device in the Google Drive folder, up to five devices; nothing syncs by itself.
const { chromium } = require('playwright');
const { start } = require('./serve');
const { makeDrive, newDevice, openSettings, signIn } = require('./harness');
let pass = 0; const failures = [];
const ok = (c, m) => { if (c) pass++; else failures.push(m); console.log(c ? '  ✓' : '  ✗', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} → ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (expected ' + JSON.stringify(b) + ')'}`);

const addEntry = (p, desc, amount) => p.evaluate(([d, a]) => put('entries', { id: uid(), bookId: 'my-money', accountId: mainAccount(viewCurrency()).id, type: 'expense', desc: d, amount: a, paidBy: me().id, split: { [me().id]: a }, method: 'equal', date: isoDay(Date.now()), cat: '🧾', note: '', createdAt: now() }), [desc, amount]);
const descs = p => p.evaluate(() => live('entries').map(e => e.desc).sort());

(async () => {
  const srv = await start(), URL = 'http://localhost:' + srv.address().port + '/index.html', b = await chromium.launch(), devs = [], drive = makeDrive();
  const dev = async () => { const d = await newDevice(b, URL, drive); devs.push(d); return d.p; };
  const files = () => [...drive.files.values()].filter(f => f.name.startsWith('splitbook-backup-'));

  console.log('Signed out: only the sign-in button');
  const A = await dev(); await openSettings(A, 'account');
  ok(!!(await A.$('[data-act=set-in]')) && !(await A.$('[data-act=set-backup]')) && !(await A.$('[data-act=set-restore]')), 'Backup and Restore are not offered, Continue with Google is');
  ok(!/sync/i.test(await A.innerText('.settings')), 'and nothing speaks of syncing');

  console.log('Signed in: Backup and Restore');
  await signIn(A); await openSettings(A, 'account'); await A.evaluate(() => render());
  ok(!!(await A.$('[data-act=set-backup]')) && !!(await A.$('[data-act=set-restore]')) && !(await A.$('[data-act=set-in]')) && !(await A.$('[data-act=set-sync]')), 'both buttons are there, and no Sync now');
  ok(/Not backed up yet/.test(await A.innerText('.settings')), 'it says nothing is backed up yet');
  await addEntry(A, 'Lunch', 25000); await addEntry(A, 'Tea', 2000);
  await A.click('[data-act=set-backup]'); await A.waitForFunction(() => /Backed up ✓/.test(document.querySelector('#toast').innerText));
  eq([files().length, files()[0] && files()[0].name.startsWith('splitbook-backup-')], [1, true], 'Backup makes a file for this device');
  const f1 = files()[0], doc1 = JSON.parse(f1.body.toString('utf8'));
  ok(doc1.format === 'splitbook-backup' && Object.values(doc1.doc.entries).length === 2 && f1.props.deviceName && +f1.props.at > 0 && f1.props.entries === '2', 'it holds the data, the device name, the time and the number of entries');
  ok(/Backed up/.test(await A.innerText('.settings')) && !/changes since/.test(await A.innerText('.settings')), 'Settings shows when');
  ok(/Up to date/.test(await A.innerText('.settings .itag')) && await A.$$eval('.settings .stats small', e => e.map(x => x.textContent).join()) === 'Entries,Accounts,Size', 'the device is tagged Up to date, with what the backup holds');
  await addEntry(A, 'Snack', 1000); await A.evaluate(() => render()); ok(/changes since/.test(await A.innerText('.settings')), 'and notices changes made after it');
  ok(/Changes to back up/.test(await A.innerText('.settings .itag')), 'the tag says there is something to back up');
  const idA = files()[0].id; await A.click('[data-act=set-backup]'); await A.waitForFunction(() => !/changes since/.test(document.querySelector('.settings').innerText));
  eq([files().length, files()[0].id === idA, Object.values(JSON.parse(files()[0].body.toString('utf8')).doc.entries).length], [1, true, 3], 'backing up again replaces this device’s own file, never adds one');

  console.log('Progress');
  await A.evaluate(() => { window.__seen = []; new MutationObserver(() => { const el = document.querySelector('#bkprog'); if (el) window.__seen.push(el.innerText.replace(/\s+/g, ' ')); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await addEntry(A, 'Progress', 300); await openSettings(A, 'account'); await A.evaluate(() => render());
  await A.click('[data-act=set-backup]'); await A.waitForTimeout(100); await A.waitForFunction(() => !backingUp && bk.done);
  const seen = (await A.evaluate(() => window.__seen)).join(' | ');
  ok(['Preparing your data', 'Uploading to Google Drive', 'Receipts', 'Checking the copy in Drive'].every(x => seen.includes(x)), 'the four steps are shown while it runs');
  ok(await A.evaluate(() => bk.steps.every(x => x.state === 'done')) && /Backup complete/.test(await A.innerText('#bkprog')), 'and a summary when it is done: ' + (await A.innerText('#bkprog')).replace(/\n+/g, ' | '));
  ok(await A.evaluate(() => bk.done.verified === true && bk.done.size > 100 && bk.done.size === S.meta.lastBackupSize), 'the copy in Drive was read back and its size matched');
  ok(/MB|KB/.test(await A.innerText('.settings')), 'Settings tells how big the last backup is');
  await A.context().route('**/upload/drive/v3/files*', async r => { await new Promise(res => setTimeout(res, 2500)); try { await r.fallback(); } catch {} });
  const up0 = drive.uploads; await addEntry(A, 'Slow', 100); await A.evaluate(() => render());
  await A.click('[data-act=set-backup]'); await A.waitForSelector('[data-act=set-cancel]'); await A.evaluate(() => document.querySelector('[data-act=set-cancel]').click());
  await A.waitForFunction(() => !backingUp && bk.error); ok(/Backup cancelled/.test(await A.innerText('#toast')), 'it says so');
  ok(await A.evaluate(() => !backingUp && !bk.on) && !(await A.$('[data-act=set-cancel]')), 'Cancel stops it and the buttons come back');
  await A.waitForTimeout(2800); eq(files()[0] && Object.values(JSON.parse(files()[0].body.toString('utf8')).doc.entries).some(e => e.desc === 'Slow'), false, 'a cancelled backup leaves the earlier copy as it was');
  await A.context().unroute('**/upload/drive/v3/files*');
  await A.click('[data-act=set-backup]'); await A.waitForFunction(() => !backingUp && bk.done && !bk.error);
  ok(Object.values(JSON.parse(files()[0].body.toString('utf8')).doc.entries).some(e => e.desc === 'Slow'), 'and backing up again works');

  console.log('Nothing runs by itself');
  const [up, down] = [drive.uploads, drive.downloads]; await addEntry(A, 'More', 500);
  await A.evaluate(() => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await A.evaluate(() => { location.hash = ''; }); await A.waitForTimeout(1500);
  eq([drive.uploads - up, drive.downloads - down], [0, 0], 'focus, coming online and returning to the app do not touch Drive');
  ok(await A.evaluate(() => typeof sync === 'undefined' && typeof autoSync === 'undefined'), 'there is no sync to run');

  console.log('A second device');
  const B = await dev(); await signIn(B); await addEntry(B, 'From B', 700);
  await openSettings(B, 'account'); await B.evaluate(() => render()); await B.click('[data-act=set-backup]'); await B.waitForFunction(() => /Backed up ✓/.test(document.querySelector('#toast').innerText));
  const names = files().map(f => f.props.deviceName).sort(); eq(files().length, 2, 'it adds its own file: two backups now');
  ok(names[0] !== names[1], 'with a name of its own: ' + names.join(' / '));
  ok(files().every(f => f.props.device && f.name === 'splitbook-backup-' + f.props.device + '.json'), 'each file is named for its device');

  console.log('Restore');
  await openSettings(A, 'account'); await A.evaluate(() => render()); await A.click('[data-act=set-restore]'); await A.waitForSelector('#rview .bk-row');
  eq(await A.$$eval('#rview .bk-row', r => r.length), 2, 'lists the backups of both devices');
  const text = await A.innerText('#rview'); ok(/This device/.test(text) && /2 of 5/.test(text) && /\d{4}/.test(text), 'with the time of each, which is this device, and how many devices are used: ' + text.replace(/\n+/g, ' | ').slice(0, 220));
  await A.click('#rview .bk-row:not(:has-text("This device")) [data-x=pick]'); await A.waitForSelector('[data-x=mode]');
  eq(await A.$$eval('[data-x=mode]', e => e.map(x => x.querySelector('b').textContent)), ['Merge and restore Safest', 'Clean and restore'], 'choosing one offers merge or clean');
  await A.click('[data-x=back]'); eq(await descs(A), ['Lunch', 'More', 'Progress', 'Slow', 'Snack', 'Tea'], 'Back changes nothing');
  await A.click('#rview .bk-row:not(:has-text("This device")) [data-x=pick]'); await A.click('[data-x=mode][data-v=merge]');
  await A.waitForFunction(() => !document.querySelector('#rview')); eq(await descs(A), ['From B', 'Lunch', 'More', 'Progress', 'Slow', 'Snack', 'Tea'], 'merge keeps this device’s entries and adds the backup’s');
  ok(/Merged from/.test(await A.innerText('#toast')), 'and says so');
  await A.click('#toast button'); eq(await descs(A), ['Lunch', 'More', 'Progress', 'Slow', 'Snack', 'Tea'], 'Undo takes the merge back');
  await A.click('[data-act=set-restore]'); await A.waitForSelector('#rview .bk-row'); await A.click('#rview .bk-row:not(:has-text("This device")) [data-x=pick]'); await A.click('[data-x=mode][data-v=clean]');
  await A.waitForFunction(() => !document.querySelector('#rview')); eq(await descs(A), ['From B'], 'clean replaces this device’s data with that backup');
  ok(/Restored from/.test(await A.innerText('#toast')), 'and says where from');
  await A.click('#toast button'); eq(await descs(A), ['Lunch', 'More', 'Progress', 'Slow', 'Snack', 'Tea'], 'Undo brings back what was here');
  eq(await A.evaluate(async () => { const k = await rcDB.kept(); return k && Object.values(k.doc.entries).filter(e => !e.deleted).length; }), 6, 'a clean restore kept a copy of what was here');
  await A.click('[data-act=set-restore]'); await A.waitForSelector('#rview [data-x=safety]'); ok(/Go back to the copy from/.test(await A.innerText('#rview [data-x=safety]')), 'the Restore sheet offers to go back to that copy'); await A.click('#rview [data-x=close]');

  console.log('Restore shows how far it is');
  const stages = await A.evaluate(async () => { const f = (await listBackups()).find(x => !x.mine), got = []; await restoreBackup(f, true, (st, loaded, total) => got.push([st, loaded <= total || !total])); return [...new Set(got.map(x => x[0]))]; });
  eq(stages, ['download', 'check', 'apply'], 'downloading, checking the file, then applying');
  console.log('At most five devices');
  const extra = []; for (let i = 0; i < 3; i++) { const X = await dev(); await signIn(X); await addEntry(X, 'X' + i, 100 + i); extra.push(X); await X.evaluate(() => backupNow()); }
  eq(files().length, 5, 'five devices can have a backup');
  const names5 = new Set(files().map(f => f.props.deviceName)); eq(names5.size, 5, 'every name is different');
  const F = await dev(); await signIn(F); await openSettings(F, 'account'); await F.evaluate(() => render()); await F.click('[data-act=set-backup]'); await F.waitForFunction(() => /5 devices/.test(document.querySelector('#toast').innerText));
  eq(files().length, 5, 'a sixth device is told there is no room, and nothing is added');
  await F.click('[data-act=set-restore]'); await F.waitForSelector('#rview .bk-row'); eq(await F.$$eval('#rview .bk-row', r => r.length), 5, 'it can still see them all');
  await F.click('#rview .bk-row >> nth=4 >> [data-x=del]'); await F.waitForSelector('.dlg'); await F.click('.dlg [data-x=ok]');
  await F.waitForFunction(() => document.querySelectorAll('#rview .bk-row').length === 4); eq(files().length, 4, 'deleting one removes it from Drive');
  await F.click('#rview [data-x=close]'); await F.click('[data-act=set-backup]'); await F.waitForFunction(() => /Backed up ✓/.test(document.querySelector('#toast').innerText));
  eq(files().length, 5, 'and then the sixth device can back up');
  await A.evaluate(() => backupNow()); eq(files().length, 5, 'a device with a backup is never turned away');

  console.log('The older automatic copy');
  drive.files.set('LEG', { id: 'LEG', name: 'splitbook-data.json', mime: 'application/json', body: Buffer.from(JSON.stringify({ v: 1, people: {}, books: {}, accounts: {}, entries: { e1: { id: 'e1', bookId: 'my-money', type: 'expense', desc: 'Old sync', amount: 100, paidBy: 'x', split: {}, method: 'equal', date: '2026-01-02', cat: '🧾', updatedAt: 5 } }, subs: {}, assets: {} })), version: 1, modified: 1 });
  await A.evaluate(() => closeSheet()); await openSettings(A, 'account'); await A.evaluate(() => render()); await A.click('[data-act=set-restore]'); await A.waitForSelector('#rview .bk-row');
  ok(/Earlier automatic copy/.test(await A.innerText('#rview')) && /5 of 5/.test(await A.innerText('#rview')), 'it is listed, without counting as a device');
  await A.click('#rview .bk-row:has-text("Earlier automatic copy") [data-x=pick]'); await A.click('[data-x=mode][data-v=clean]'); await A.waitForFunction(() => !document.querySelector('#rview'));
  eq(await descs(A), ['Old sync'], 'and can be restored');

  console.log('Signing out, and erasing');
  await openSettings(A, 'account'); await A.evaluate(() => render()); await A.click('[data-act=set-out]'); await A.waitForSelector('[data-act=set-in]');
  ok(!(await A.$('[data-act=set-backup]')) && !(await A.$('[data-act=set-restore]')), 'signed out again, only Continue with Google is left');
  eq(files().length, 5, 'the backups stay in Drive');

  ok(devs.every(d => d.p.errors.length === 0), 'no JS errors ' + devs.flatMap(d => d.p.errors).join(' | '));
  await b.close(); srv.close();
  console.log(failures.length ? `\nFAIL: ${failures.length} check(s) failed, ${pass} passed` : `\nBACKUP PASS (${pass} checks)`);
  process.exitCode = failures.length ? 1 : 0;
})().catch(e => { console.error('FAIL', e.message || e); process.exit(1); });
