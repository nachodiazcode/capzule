const {test}=require('node:test');const assert=require('node:assert/strict');
const capa=require('../src/models/capa-core.js');
const RATE=48000;
// Ruido de fondo a −70 dBFS con notas pulsadas (seno que decae) en los segundos indicados.
function take(seconds,notes){
 let seed=7;const noise=()=>((seed=(seed*16807)%2147483647)/2147483647-0.5)*2*10**(-70/20);
 const s=Float32Array.from({length:Math.round(seconds*RATE)},noise);
 for(const at of notes){const from=Math.round(at*RATE);for(let i=0;from+i<s.length&&i<RATE*0.4;i++)s[from+i]+=0.4*Math.exp(-i/(RATE*0.08))*Math.sin(i*2*Math.PI*196/RATE)}
 return s;
}
test('first attack lands on the real note start',()=>{const at=capa.findAttack(take(0.6,[0.3]),RATE,0,'first');assert.ok(Math.abs(at/RATE-0.3)<0.006,`${at/RATE}`)});
test('nearest attack follows the closing tap',()=>{const s=take(0.4,[0.05,0.25]);assert.ok(Math.abs(capa.findAttack(s,RATE,Math.round(0.22*RATE),'nearest')/RATE-0.25)<0.006);assert.ok(Math.abs(capa.findAttack(s,RATE,Math.round(0.08*RATE),'nearest')/RATE-0.05)<0.006)});
test('silence has no attack',()=>assert.equal(capa.findAttack(take(0.5,[]),RATE,0,'first'),null));
test('first layer length picks bars nearest the session tempo',()=>{
 assert.deepEqual(capa.chooseBars(32/3,90).bars,4);assert.ok(Math.abs(capa.chooseBars(32/3,90).bpm-90)<1e-9);
 assert.equal(capa.chooseBars(16/3,120).bars,2);
 assert.equal(capa.chooseBars(2,120).bars,1);
});
test('start waits for the next bar unless the tap is just after the one',()=>{assert.equal(capa.armBar(3.1),3);assert.equal(capa.armBar(3.5),4);assert.equal(capa.armBar(4),4)});
test('a late close trims back, an early close records to the boundary',()=>{assert.equal(capa.closeBar(6.2,2),6);assert.equal(capa.closeBar(5.7,2),6);assert.equal(capa.closeBar(2.1,2),3);assert.equal(capa.closeBar(6,2),6)});
test('later layers are ½×, 1×, 2× or 4× the first',()=>{
 assert.equal(capa.snapLength(2,4),2);assert.equal(capa.snapLength(1,4),2);assert.equal(capa.snapLength(3,4),4);assert.equal(capa.snapLength(7,4),8);assert.equal(capa.snapLength(40,4),16);assert.equal(capa.snapLength(1,1),1);assert.equal(capa.snapLength(2,3),3);
});
test('loop edges fade to zero',()=>{const d=capa.fadeEdges(new Float32Array(4800).fill(1),RATE);assert.equal(d[0],0);assert.equal(d[d.length-1],0);assert.equal(d[2400],1)});
