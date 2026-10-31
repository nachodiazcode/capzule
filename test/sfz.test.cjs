const {test}=require('node:test');const assert=require('node:assert/strict');
const sfz=require('../src/models/sfz-core.js');
// Mini kit con la misma estructura que Naked Drums: includes desde la carpeta raíz, variables redefinidas y nombres armados.
const files={
 'Kit/Stereo/Kit.sfz':'// kit\n#include "../Data/keymap.txt"\n<control> default_path=../Samples/\n<global> seq_length=2 amp_veltrack=99\n#include "../Data/stereo/DI_Kick.txt"\n#include "../Data/stereo/OH_Snare.txt"',
 'Kit/Data/keymap.txt':'#define $KEY_KICK 36\n#define $KEY_SNR c3\n#define $LO 1      #define $HI 64',
 'Kit/Data/stereo/DI_Kick.txt':'<master> master_volume=-3\n#include "../Data/group/kick.txt"',
 'Kit/Data/group/kick.txt':'<group> key=$KEY_KICK group=1\n#define $MIC Kick_In\n#define $CODE_01 AAAA\n#define $CODE_02 BBBB\n#include "../Data/region/v.txt"',
 'Kit/Data/stereo/OH_Snare.txt':'<master>\n<group> key=$KEY_SNR off_by=1\n#define $MIC OH_Snare Wide\n#define $CODE_01 CCCC\n#define $CODE_02 DDDD\n#include "../Data/region/v.txt"',
 'Kit/Data/region/v.txt':'#define $POS 1\n#define $RR one\n<region> lovel=$LO hivel=$HI seq_position=$POS sample=$MIC_$RR-$CODE_01.flac region_label=10 $RR\n#define $POS 2\n#define $RR two\n<region> lovel=65 hivel=127 seq_position=$POS sample=$MIC_$RR-$CODE_02.flac volume=1.5'
};
const read=p=>{if(!(p in files))throw Error('falta '+p);return files[p]};
test('expands includes from the root folder and redefined variables with the longest name',()=>{
 const regions=sfz.parse('Kit/Stereo/Kit.sfz',read);assert.equal(regions.length,4);
 const [k1,k2,s1,s2]=regions;
 assert.equal(k1.sample,'Kit/Samples/Kick_In_one-AAAA.flac');assert.equal(k2.sample,'Kit/Samples/Kick_In_two-BBBB.flac');
 assert.equal(s1.sample,'Kit/Samples/OH_Snare Wide_one-CCCC.flac','sample names may contain spaces');
 assert.deepEqual([k1.lokey,k1.hikey,k1.seq,k1.seqLength,k1.lovel,k1.hivel],[36,36,1,2,1,64]);
 assert.equal(k1.volume,-3);assert.equal(k2.volume,-1.5);assert.equal(k1.veltrack,99);
 assert.equal(s1.lokey,48,'c3 is MIDI 48');assert.equal(s1.offBy,'1');assert.equal(k1.group,'1');
 assert.equal(k1.origin,'../Data/stereo/DI_Kick.txt');assert.equal(s2.origin,'../Data/stereo/OH_Snare.txt');
});
test('opcodes and note names',()=>{
 assert.deepEqual(sfz.opcodes('lovel=1 sample=My File.wav hivel=2'),{lovel:'1',sample:'My File.wav',hivel:'2'});
 assert.equal(sfz.noteNumber('c#4'),61);assert.equal(sfz.noteNumber('36'),36);assert.equal(sfz.join('a/b','../c','./d.wav'),'a/c/d.wav');
});
