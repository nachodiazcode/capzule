const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../src/models/live-core.js');

test('hub profile is the default and caps the camera',()=>{
  const hub=C.profileById('missing');
  assert.equal(hub.id,'hub');
  assert.equal(hub.width,960);
  assert.equal(hub.fps,24);
  const video=C.cameraConstraints('cover','iphone').video;
  assert.equal(video.width.max,1280);
  assert.equal(video.frameRate.max,24);
  assert.equal(C.profileById('sharp').id,'cover');
  assert.ok(C.profileById('hub').bits>=6000000);
  assert.equal(C.AUDIO_BITS,256000);
  assert.equal(video.deviceId.exact,'iphone');
  assert.equal(C.cameraConstraints('hub').audio,false);
  assert.equal(C.cameraConstraints('hub','',false).video.width.max,undefined);
  assert.equal(C.cameraConstraints('hub','',false).video.width.ideal,960);
});

test('iPhone is chosen over the built-in camera',()=>{
  const pick=C.preferCamera([
    {kind:'videoinput',deviceId:'mac',label:'FaceTime HD Camera'},
    {kind:'audioinput',deviceId:'mic',label:'iPhone Microphone'},
    {kind:'videoinput',deviceId:'phone',label:'iPhone de Nacho Cámara'}
  ]);
  assert.equal(pick.deviceId,'phone');
  assert.equal(C.preferCamera([{kind:'videoinput',deviceId:'only',label:''}]).deviceId,'only');
});

test('three camera looks stay subtle and old names still resolve',()=>{
  assert.deepEqual(C.FILTERS.map(filter=>filter.id),['natural','soft','warm']);
  assert.equal(C.filterById('studio').id,'soft');
  assert.equal(C.filterById('darkroom').id,'soft');
  assert.equal(C.filterById('gold').id,'warm');
  assert.equal(C.filterById('off').id,'natural');
  const lifted=C.cssFilter('soft',1);
  assert.match(lifted,/brightness\(1\.829\)/);
  assert.match(C.cssFilter('natural',0),/brightness\(1\.080\)/);
  assert.equal(C.exposureLabel(0.35),'+35');
  assert.equal(C.exposureLabel(-0.2),'-20');
  for(const filter of C.FILTERS){
    assert.equal(filter.swatch.length,2);
    assert.ok(filter.brightness>=1&&filter.brightness<=1.2);
    assert.ok(filter.smooth>=0&&filter.smooth<=0.4);
    assert.ok(filter.vignette<=0.2);
    assert.ok(filter.key.alpha<=0.35);
  }
  assert.equal(C.filterById('natural').smooth,0);
  assert.ok(C.filterById('soft').smooth>C.filterById('warm').smooth);
});

test('title wraps to two lines and the file name stays safe',()=>{
  const measure=(line,size)=>line.length*size*0.5;
  const layout=C.layoutTitle({title:'Una canción con un nombre bastante largo para un cover',artist:'Nacho',width:960,place:'bottom',measure});
  assert.ok(layout.lines.length>=1&&layout.lines.length<=2);
  assert.equal(layout.artist,'Nacho');
  assert.equal(layout.place,'bottom');
  assert.ok(layout.lines.every(line=>measure(line,layout.size)<=960*0.86)||layout.size<=Math.round(960*0.034));
  assert.equal(C.layoutTitle({title:'  ',artist:'',width:100,measure}),null);
  assert.equal(C.fileName('a/b:c*d?','mp4'),'Capzule a b c d.mp4');
  assert.equal(C.fileName('','webm'),'Capzule Live Session.webm');
  assert.equal(C.clock(75),'1:15');
});

test('portrait camera covers a 16:9 frame and a stalled hub is noticed',()=>{
  const cover=C.frameRect(1080,1920,1280,720,'cover');
  assert.equal(cover.w,1280);
  assert.ok(cover.h>720);
  assert.ok(cover.y<0);
  const contain=C.frameRect(1920,1080,1280,720,'contain');
  assert.equal(contain.w,1280);
  assert.equal(contain.h,720);
  const frame=1000/24;
  assert.equal(C.stalled([frame,frame,frame],frame),false);
  assert.equal(C.stalled(Array.from({length:12},()=>frame*3),frame),true);
  assert.equal(C.meterLevel(new Uint8Array(32).fill(128)),0);
  assert.equal(C.meterLevel(Uint8Array.from({length:32},(_,i)=>i%2?255:0)),1);
});
