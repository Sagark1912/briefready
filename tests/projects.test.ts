import assert from 'node:assert/strict';
import { test } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
import { createProjectStore } from '../server/projectStore';
import { analyzeSourceOnly } from '../server/compiler/integration';
import { archiveSchema,compareRequirements,type Snapshot } from '../shared/project';

function snapshot(request:string,answers:string[]=[]):Snapshot {
  const input={request,category:null,clarifications:answers.map(answer=>({question:'Client message',answer}))};
  return {input,analysis:analyzeSourceOnly(input)};
}
test('SQLite revisions, approval baselines, archive import, rollback and deletion',()=>{
  const store=createProjectStore(':memory:');
  try {
    const initial=snapshot('Build a website with five pages.');
    const first=store.save('Website',initial);
    assert.throws(()=>store.save('Website',snapshot('Replaced original request.'),first.id,1),/immutable/);
    assert.equal(store.record(first.id).revision,1);
    const second=store.save('Website',snapshot(initial.input.request,['Actually, make it eight pages instead.']),first.id,1);
    assert.equal(second.messages.length,2);
    assert.throws(()=>store.baseline(first.id,'Baseline',second.snapshot,2),/approval/);
    store.baseline(first.id,'Baseline',{...second.snapshot,analysis:{...second.snapshot.analysis,readinessApproval:true}},2);
    const restored=store.restore(first.id,1);
    assert.equal(restored.revision,3);
    assert.equal(restored.messages.length,2);
    assert.equal(store.archive(first.id).baselines[0].snapshot.input.clarifications.length,1);
    const exported=archiveSchema.parse(store.archive(first.id));
    const copy=store.importArchive(exported);
    assert.notEqual(copy.id,first.id);
    assert.equal(copy.history.length,3);
    store.remove(first.id);
    assert.equal(store.list().length,1);
  } finally { store.close(); }
});
test('local project reopens after closing the database handle',()=>{
  const filename=path.join(mkdtempSync(path.join(os.tmpdir(),'briefready-test-')),'projects.sqlite');
  let store=createProjectStore(filename);
  const record=store.save('Restart test',snapshot('Build a website.'));
  store.close();
  store=createProjectStore(filename);
  try {assert.equal(store.record(record.id).snapshot.input.request,'Build a website.');}
  finally {store.close();}
});
test('change comparison detects numerical revisions and preserves omissions',()=>{
  const before=snapshot('Build a website with five pages. Deliver within 20 days.').analysis;
  const after=snapshot('Build a website with eight pages instead. Add a dashboard.').analysis;
  const diff=compareRequirements(before,after);
  assert.ok(diff.some(item=>item.type==='Modified'));
  assert.ok(diff.some(item=>item.type==='Added'));
  assert.ok(diff.some(item=>item.type==='Retained'));
  assert.ok(!diff.some(item=>item.type==='Explicitly removed'));
});
test('guided human association resolves ambiguous requirement identities without overwriting earlier text',()=>{
  const before=snapshot('Build a website with five pages.').analysis;
  const after=snapshot('Build a website with eight pages.').analysis;
  const initial=compareRequirements(before,after);
  const ambiguous=initial.find(item=>item.type==='Needs matching');
  assert.ok(ambiguous?.after && ambiguous.candidates?.length);
  const target=ambiguous.candidates[0];
  const linked=compareRequirements(before,after,undefined,{[ambiguous.after.id]:target.id});
  assert.ok(linked.some(item=>item.type==='Modified' && item.before?.id===target.id && item.after?.id===ambiguous.after?.id));
  assert.ok(!linked.some(item=>item.type==='Retained' && item.before?.id===target.id));
  const asNew=compareRequirements(before,after,undefined,{[ambiguous.after.id]:'__new__'});
  assert.ok(asNew.some(item=>item.type==='Added' && item.after?.id===ambiguous.after?.id));
});
