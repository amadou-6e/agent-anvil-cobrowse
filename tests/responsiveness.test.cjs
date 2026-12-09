const test=require('node:test'),assert=require('node:assert/strict');
const {createResponsiveness}=require('../src/responsiveness');
test('timings retain bounded metadata only and callers cannot mutate retained samples',()=>{
 const probe=createResponsiveness();try{
  probe.record('https://private.example/?token=secret',500);
  for(let i=0;i<25;i++)probe.record('refresh',100+i);
  probe.record('open',12,false);
  const result=probe.snapshot();assert.equal(result.slow_operations.length,16);assert.equal(result.operations.refresh.count,25);assert.equal(result.operations.open.last_succeeded,false);
  assert.ok(!JSON.stringify(result).includes('secret'));assert.ok(!JSON.stringify(result).includes('private.example'));
  result.slow_operations[0].operation='modified';result.operations.refresh.count=0;
  assert.equal(probe.snapshot().operations.refresh.count,25);assert.equal(probe.snapshot().slow_operations[0].operation,'refresh');
 }finally{probe.dispose();}
});
