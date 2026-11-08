// DS-1-inspired model for Capzule. The TA7136P and diode response are calibrated
// approximations, not a component-level circuit solver. 8x FIR oversampling.
using Size = __SIZE_TYPE__;
using Address = __UINTPTR_TYPE__;

extern "C" void *memset(void *destination, int value, Size count) {
  volatile unsigned char *bytes = static_cast<volatile unsigned char *>(destination);
  for (Size i = 0; i < count; ++i) bytes[i] = static_cast<unsigned char>(value);
  return destination;
}

extern "C" void *memcpy(void *destination, const void *source, Size count) {
  volatile unsigned char *out = static_cast<volatile unsigned char *>(destination);
  const volatile unsigned char *in = static_cast<const volatile unsigned char *>(source);
  for (Size i = 0; i < count; ++i) out[i] = in[i];
  return destination;
}

namespace {
constexpr int kChannels=2, kFrames=2048, kControls=3, kTaps=47;
constexpr float kFir[kTaps] = {
  -7.070069057e-20f, -0.00002064985387f, -0.00007154001514f,
  0.0001496604868f, 0.0004486153534f, -0.0002129385858f,
  -0.001369053914f, -0.0002614759800f, 0.002902754033f,
  0.002086584353f, -0.004620120431f, -0.006266735344f,
  0.005225709345f, 0.01357253693f, -0.002328821143f,
  -0.02398017280f, -0.007707155821f, 0.03628002264f,
  0.03083770075f, -0.04815477962f, -0.08359988918f,
  0.05681838624f, 0.3102782836f, 0.4399861580f,
  0.3102782836f, 0.05681838624f, -0.08359988918f,
  -0.04815477962f, 0.03083770075f, 0.03628002264f,
  -0.007707155821f, -0.02398017280f, -0.002328821143f,
  0.01357253693f, 0.005225709345f, -0.006266735344f,
  -0.004620120431f, 0.002086584353f, 0.002902754033f,
  -0.0002614759800f, -0.001369053914f, -0.0002129385858f,
  0.0004486153534f, 0.0001496604868f, -0.00007154001514f,
  -0.00002064985387f, -7.070069057e-20f
};

struct Fir {
  float data[kTaps];
  int position;

  float up(float input, int phase) {
    if (phase == 0) {
      position = (position + 1) % kTaps;
      data[position] = input;
    }
    float sum = 0.0f;
    int at = position;
    for (int k = phase; k < kTaps; k += 2) {
      sum += kFir[k] * data[at];
      at = (at + kTaps - 1) % kTaps;
    }
    return 2.0f * sum;
  }

  float down(float input, bool emit) {
    position = (position + 1) % kTaps;
    data[position] = input;
    if (!emit) return 0.0f;
    float sum = 0.0f;
    int at = position;
    for (int k = 0; k < kTaps; ++k) {
      sum += kFir[k] * data[at];
      at = (at + kTaps - 1) % kTaps;
    }
    return sum;
  }
};


float clip(float x) {
 if(x>=3.0f)return 1.0f;
 if(x<=-3.0f)return -1.0f;
 const float x2=x*x;
 return x*(27.0f+x2)/(27.0f+9.0f*x2);
}
float expPositive(float x) {
 // x in [0, 6]; range reduction keeps the Taylor remainder tiny.
 const float r=x/16.0f;
 float y=1.0f+r*(1.0f+r*(0.5f+r*(1.0f/6.0f+r*(1.0f/24.0f+r/120.0f))));
 for(int i=0;i<4;i++)y*=y;
 return y;
}
struct Pole {
 float g=0.0f,z=0.0f;
 void setup(double fs,double hz){
  const double x=3.14159265358979323846*hz/fs;
  // tan(x), x<=0.36 for the supported rates and fixed cutoffs.
  const double x2=x*x;
  const double t=x*(1.0+x2*(1.0/3.0+x2*(2.0/15.0+x2*17.0/315.0)));
  g=static_cast<float>(t/(1.0+t));z=0;
 }
 float low(float x){const float v=(x-z)*g,y=v+z;z=y+v;return y;}
 float high(float x){return x-low(x);}
};
struct Smooth {
 float value=0,target=0,step=0;int left=0;
 void setup(float x){value=target=x;step=0;left=0;}
 void set(float x,int count){if(x==target)return;target=x;left=count;step=(target-value)/static_cast<float>(count);}
 float next(){if(left>0){value+=step;if(--left==0)value=target;}return value;}
};
struct Channel {
 Fir up1{},up2{},up3{},down1{},down2{},down3{};
 Pole input,pre,dc,low1,low2,high1,high2;
 float process(float x,float gain,float tone,float level){
  x=input.high(x);
  x=pre.low(x*gain);
  x=3.5f*clip(x/3.5f);
  constexpr float bias=0.025f;
  x=0.65f*(clip(x/0.65f+bias)-clip(bias));
  x=dc.high(x);
  const float low=low2.low(low1.low(x));
  const float high=high2.high(high1.high(x));
  return ((1.0f-tone)*low+tone*high)*level;
 }
 void setup(double fs){
  input.setup(fs,33);pre.setup(fs,7200);dc.setup(fs,12);
  low1.setup(fs,250);low2.setup(fs,250);high1.setup(fs,1000);high2.setup(fs,1000);
 }
};
struct Processor {
 Channel channels[2]{};Smooth gain,tone,level;int ramp=1;bool initialized=false,configured=false;
} processor;
float input[kChannels][kFrames],output[kChannels][kFrames],controls[kControls]={5,5,5};
}
extern "C" int capzule_init(double sampleRate){
 if(processor.initialized||!__builtin_isfinite(sampleRate)||sampleRate<8000||sampleRate>192000)return 0;
 const double fs=sampleRate*8;
 processor.ramp=static_cast<int>(fs*0.02);
 for(auto& c:processor.channels)c.setup(fs);
 processor.gain.setup(expPositive((18.0f+17.0f)*0.1151292546497023f));
 processor.tone.setup(0.5f);processor.level.setup(0.5f);
 processor.initialized=true;return 1;
}
extern "C" Address capzule_input(int channel){return reinterpret_cast<Address>(input[channel==1?1:0]);}
extern "C" Address capzule_output(int channel){return reinterpret_cast<Address>(output[channel==1?1:0]);}
extern "C" Address capzule_controls(){return reinterpret_cast<Address>(controls);}
extern "C" int capzule_max_frames(){return kFrames;}
extern "C" int capzule_configure(){
 if(!processor.initialized)return 0;
 for(const float x:controls)if(!__builtin_isfinite(x)||x<0||x>10)return 0;
 processor.gain.set(expPositive((18.0f+3.4f*controls[0])*0.1151292546497023f),processor.ramp);
 processor.tone.set(controls[1]/10.0f,processor.ramp);
 processor.level.set(controls[2]/10.0f,processor.ramp);
 processor.configured=true;return 1;
}
extern "C" int capzule_process(int frames,int channels){
 auto& p=processor;
 if(!p.configured||frames<1||frames>kFrames||channels<1||channels>2)return 0;
 for(int ch=0;ch<channels;ch++)for(int i=0;i<frames;i++)if(!__builtin_isfinite(input[ch][i]))return 0;
 for(int frame=0;frame<frames;frame++){
  for(int a=0;a<2;a++){
   float one[2];
   for(int ch=0;ch<channels;ch++)one[ch]=p.channels[ch].up1.up(input[ch][frame],a);
   for(int b=0;b<2;b++){
    float two[2];
    for(int ch=0;ch<channels;ch++)two[ch]=p.channels[ch].up2.up(one[ch],b);
    for(int c=0;c<2;c++){
     const float gain=p.gain.next(),tone=p.tone.next(),level=p.level.next();
     for(int ch=0;ch<channels;ch++){
      auto& state=p.channels[ch];
      const float up=state.up3.up(two[ch],c);
      const float y=state.process(up,gain,tone,level);
      const float three=state.down3.down(y,c==1);
      if(c==1){
       const float down=state.down2.down(three,b==1);
       if(b==1){const float out=state.down1.down(down,a==1);if(a==1)output[ch][frame]=out;}
      }
     }
    }
   }
  }
 }
 if(channels==1){for(int i=0;i<frames;i++)output[1][i]=output[0][i];p.channels[1]=p.channels[0];}
 return 1;
}
