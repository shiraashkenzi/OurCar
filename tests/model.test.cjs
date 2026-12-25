const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../app/src/main/assets/model.js');
const add=(s,type,fields={})=>M.add(s,{type,...fields});
test('Isaac inferred from odometer difference, no separate trips needed',()=>{
  let s=M.create(150000);
  s=add(s,'tripStart',{odo:150100});
  s=add(s,'tripEnd',{odo:150300});
  s=add(s,'odometer',{odo:150800});
  const t=M.totals(s);assert.equal(t.totalKm,800);assert.equal(t.yairKm,200);assert.equal(t.yitzchakKm,600);
});
test('Fuel split and paid amounts determine correct debt',()=>{
  let s=M.create(0);s=add(s,'tripStart',{odo:0});s=add(s,'tripEnd',{odo:200});s=add(s,'odometer',{odo:800});
  s=add(s,'fuel',{by:'yair',amount:15000});s=add(s,'fuel',{by:'yitzchak',amount:25000});
  const t=M.totals(s);assert.equal(t.yairFuel,10000);assert.equal(t.yitzchakFuel,30000);assert.equal(t.overallNet,5000);
  s=add(s,'payment',{by:'yitzchak',amount:5000});assert.equal(M.totals(s).overallNet,0);
});
test('Negative balance means Yair owes Isaac; Yair payment reduces it',()=>{
  let s=M.create(100);s=add(s,'tripStart',{odo:100});s=add(s,'tripEnd',{odo:200});s=add(s,'fuel',{by:'yitzchak',amount:10000});
  assert.equal(M.totals(s).overallNet,-10000);
  s=add(s,'payment',{by:'yair',amount:10000});assert.equal(M.totals(s).overallNet,0);
});
test('No distance: fuel pending, only shared expenses are allocated',()=>{
  let s=M.create(100);s=add(s,'fuel',{by:'yair',amount:15000});s=add(s,'shared',{by:'yitzchak',amount:10000});
  assert.equal(M.totals(s).pendingFuel,true);assert.equal(M.totals(s).overallNet,-5000);
  assert.throws(()=>M.close(s,100),/אין מרחק/);
  s=add(s,'odometer',{odo:200});assert.equal(M.totals(s).overallNet,10000);
});
test('Open trip observed distance belongs to Yair; close blocked',()=>{
  let s=M.create(100);s=add(s,'tripStart',{odo:110});s=add(s,'odometer',{odo:135});
  assert.equal(M.totals(s).yairKm,25);assert.equal(M.totals(s).yitzchakKm,10);
  assert.throws(()=>M.close(s,135),/יש לסיים/);
  assert.throws(()=>add(s,'tripStart',{odo:135}),/כבר קיימת/);
  s=add(s,'tripEnd',{odo:140});assert.equal(M.totals(s).yairKm,30);
});
test('Reject decreasing odometer, end without start, invalid prices',()=>{
  const s=M.create(100);
  assert.throws(()=>add(s,'odometer',{odo:99}),/נמוכה/);
  assert.throws(()=>add(s,'tripEnd',{odo:100}),/אין נסיעה/);
  assert.throws(()=>add(s,'fuel',{by:'yair',amount:-1}),/סכום/);
  assert.throws(()=>M.parseOdo('1.2'));
  assert.throws(()=>M.toAgorot('10.001'));
  assert.equal(M.toAgorot('32.7'),3270);
});
test('Closed period carries debt to next; payment does not double count',()=>{
  let s=M.create(100);s=add(s,'odometer',{odo:200});s=add(s,'fuel',{by:'yair',amount:10000});
  s=M.close(s,200);assert.equal(s.periods.length,2);assert.equal(M.current(s).startOdo,200);
  assert.equal(M.totals(s).previousNet,10000);
  s=add(s,'payment',{by:'yitzchak',amount:10000});assert.equal(M.totals(s).overallNet,0);
  s=M.close(s,200);assert.equal(M.totals(s).overallNet,0);
});
test('Undo and backup validation',()=>{
  const s=M.create(100),next=add(s,'tripStart',{odo:101});
  assert.equal(M.totals(M.undo(next)).active,null);assert.equal(M.totals(s).odometer,100);
  assert.deepEqual(M.validate(JSON.parse(JSON.stringify(next))),next);
  assert.throws(()=>M.validate({schemaVersion:1,periods:[]}));
});
test('Rounding uses integer agorot and shares sum exactly',()=>{
  let s=M.create(0);s=add(s,'tripStart',{odo:0});s=add(s,'tripEnd',{odo:1});s=add(s,'odometer',{odo:3});s=add(s,'fuel',{by:'yair',amount:100});s=add(s,'shared',{by:'yitzchak',amount:101});
  const t=M.totals(s);assert.equal(t.yairFuel+t.yitzchakFuel,100);assert.equal(t.yairShared+t.yitzchakShared,101);assert.equal(t.overallNet,16);
});

test('Free odometer input allows grouped digits and rejects invalid values',()=>{
  assert.equal(M.parseOdo('150023'),150023);
  assert.equal(M.parseOdo('150,023'),150023);
  assert.equal(M.parseOdo('150 023'),150023);
  assert.throws(()=>M.parseOdo('150,23'));
  assert.throws(()=>M.parseOdo('abc'));
  assert.throws(()=>M.parseOdo('-3'));
});
test('Correct last reading downward without corrupting previous trips',()=>{
  let s=M.create(150000);
  s=add(s,'tripStart',{odo:150100});s=add(s,'tripEnd',{odo:150300});s=add(s,'odometer',{odo:150900});
  const id=M.current(s).events.at(-1).id;
  let corrected=M.correctReading(s,id,150800);
  assert.equal(M.totals(corrected).yairKm,200);assert.equal(M.totals(corrected).yitzchakKm,600);
  assert.equal(M.totals(s).odometer,150900);
  assert.throws(()=>M.correctReading(s,id,150299),/נמוכה/);
  corrected=add(corrected,'fuel',{by:'yair',amount:40000});
  assert.equal(M.totals(corrected).overallNet,30000);
});
test('Correct initial or trip reading and preserve closed period boundary',()=>{
  let s=M.create(150023);
  s=M.correctReading(s,null,150000);
  s=add(s,'tripStart',{odo:150010});s=add(s,'tripEnd',{odo:150020});
  s=M.correctReading(s,M.current(s).events[0].id,150015);
  assert.equal(M.totals(s).yairKm,5);
  s=M.close(s,150020);
  assert.throws(()=>M.correctReading(s,null,150019),/תקופה סגורה/);
});
