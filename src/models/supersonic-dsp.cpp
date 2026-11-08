// Super-Sonic 22 PR904: passive tone networks use the schematic component values.
// Tube stages, input/output calibration and the power stage remain approximations.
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
constexpr int kChannels = 2;
constexpr int kFrames = 2048;
constexpr int kControls = 11;
constexpr int kNodes = 8;
constexpr int kCaps = 5;
constexpr int kTaps = 47;
constexpr double kSourceResistance = 38000.0;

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

double absolute(double x) { return x < 0.0 ? -x : x; }
double max(double a, double b) { return a > b ? a : b; }

double taper(double value, double midpoint) {
  const double x = value / 10.0;
  return x <= 0.5 ? x * 2.0 * midpoint
                  : midpoint + (x - 0.5) * 2.0 * (1.0 - midpoint);
}

float softClip(float x) {
  if (x >= 3.0f) return 1.0f;
  if (x <= -3.0f) return -1.0f;
  const float square = x * x;
  return x * (27.0f + square) / (27.0f + 9.0f * square);
}

float triode(float x, float gain, float bias) {
  return softClip(x * gain + bias) - softClip(bias);
}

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

struct HighPass {
  double previousInput;
  double previousOutput;

  float process(float input, double resistance, double capacitance, double rate) {
    const double rc = 2.0 * rate * resistance * capacitance;
    const double b = rc / (1.0 + rc);
    const double a = (rc - 1.0) / (rc + 1.0);
    const double output = b * (input - previousInput) + a * previousOutput;
    previousInput = input;
    previousOutput = output;
    return static_cast<float>(output);
  }
};

struct LowPass {
  double previousInput;
  double previousOutput;

  float process(float input, double resistance, double capacitance, double rate) {
    const double rc = 2.0 * rate * resistance * capacitance;
    const double b = 1.0 / (1.0 + rc);
    const double a = (rc - 1.0) / (rc + 1.0);
    const double output = b * (input + previousInput) + a * previousOutput;
    previousInput = input;
    previousOutput = output;
    return static_cast<float>(output);
  }
};

struct Capacitor {
  int a;
  int b;
  double conductance;
};

struct CapacitorState {
  double voltage[kCaps];
  double current[kCaps];
};

// Trapezoidal companion models preserve the interaction between the passive controls.
struct ToneStack {
  int nodes;
  int output;
  int capCount;
  double rate;
  double matrix[kNodes][kNodes];
  double inverse[kNodes][kNodes];
  Capacitor caps[kCaps];
  CapacitorState state[kChannels];

  void begin(int nodeCount, int outputNode, double sampleRate) {
    nodes = nodeCount;
    output = outputNode;
    capCount = 0;
    rate = sampleRate;
    for (int row = 0; row < kNodes; ++row)
      for (int col = 0; col < kNodes; ++col) matrix[row][col] = 0.0;
    resistor(1, 0, kSourceResistance);
  }

  void conductance(int a, int b, double value) {
    if (a) matrix[a - 1][a - 1] += value;
    if (b) matrix[b - 1][b - 1] += value;
    if (a && b) {
      matrix[a - 1][b - 1] -= value;
      matrix[b - 1][a - 1] -= value;
    }
  }

  void resistor(int a, int b, double resistance) {
    conductance(a, b, 1.0 / max(1.0, resistance));
  }

  void capacitor(int a, int b, double capacitance) {
    const double value = 2.0 * rate * capacitance;
    caps[capCount++] = {a, b, value};
    conductance(a, b, value);
  }

  void potentiometer(int top, int wiper, int bottom, double resistance, double setting) {
    resistor(top, wiper, resistance * (1.0 - setting));
    resistor(wiper, bottom, resistance * setting);
  }

  bool invert() {
    double augmented[kNodes][kNodes * 2] = {};
    for (int row = 0; row < nodes; ++row) {
      for (int col = 0; col < nodes; ++col) augmented[row][col] = matrix[row][col];
      augmented[row][nodes + row] = 1.0;
    }
    for (int col = 0; col < nodes; ++col) {
      int pivot = col;
      for (int row = col + 1; row < nodes; ++row)
        if (absolute(augmented[row][col]) > absolute(augmented[pivot][col])) pivot = row;
      if (absolute(augmented[pivot][col]) < 1e-20) return false;
      if (pivot != col) {
        for (int j = 0; j < nodes * 2; ++j) {
          const double tmp = augmented[col][j];
          augmented[col][j] = augmented[pivot][j];
          augmented[pivot][j] = tmp;
        }
      }
      const double scale = augmented[col][col];
      for (int j = 0; j < nodes * 2; ++j) augmented[col][j] /= scale;
      for (int row = 0; row < nodes; ++row) {
        if (row == col) continue;
        const double factor = augmented[row][col];
        for (int j = 0; j < nodes * 2; ++j)
          augmented[row][j] -= factor * augmented[col][j];
      }
    }
    for (int row = 0; row < nodes; ++row)
      for (int col = 0; col < nodes; ++col) inverse[row][col] = augmented[row][nodes + col];
    return true;
  }

  bool vintage(double treble, double bass, double volume, bool fat, double sampleRate) {
    begin(7, 7, sampleRate);
    resistor(1, 2, 100000.0);                                   // R8
    capacitor(1, 3, 250e-12);                                   // C4
    capacitor(2, 4, 0.1e-6);                                    // C5
    capacitor(2, 5, 0.047e-6);                                  // C6
    capacitor(6, 7, fat ? 0.0 : 47e-12);                        // C7
    capacitor(1, 0, fat ? 0.0 : 220e-12);                      // C3, approximated switch
    potentiometer(3, 6, 4, 250000.0, taper(treble, 0.30));     // R9
    resistor(4, 5, 250000.0 * taper(bass, 0.15));              // R10
    resistor(5, 0, 6800.0);                                    // R11
    potentiometer(6, 7, 0, 1000000.0, taper(volume, 0.30));    // R12
    resistor(7, 0, 470000.0);                                  // R45
    return invert();
  }

  bool burn(double treble, double bass, double mid, double volume, double sampleRate) {
    begin(8, 8, sampleRate);
    resistor(1, 0, 1000000.0);                                 // R122
    resistor(1, 2, 120000.0);                                  // R46
    capacitor(1, 3, 150e-12);                                  // C22
    capacitor(2, 4, 0.15e-6);                                  // C23
    capacitor(2, 5, 0.022e-6);                                 // C24
    capacitor(7, 0, 680e-12);                                  // C25
    potentiometer(3, 6, 4, 250000.0, treble / 10.0);           // R47
    resistor(4, 5, 250000.0 * taper(bass, 0.15));              // R48
    resistor(5, 0, 25000.0 * mid / 10.0);                      // R49
    resistor(6, 7, 220000.0);                                  // R50
    potentiometer(7, 8, 0, 250000.0, taper(volume, 0.30));     // R51
    resistor(8, 0, 1000000.0);                                 // R30
    return invert();
  }

  float process(float input, int channel) {
    double rhs[kNodes] = {};
    double voltage[kNodes] = {};
    double history[kCaps] = {};
    rhs[0] = input / kSourceResistance;
    for (int i = 0; i < capCount; ++i) {
      const Capacitor &cap = caps[i];
      if (cap.conductance == 0.0) {
        state[channel].voltage[i] = 0.0;
        state[channel].current[i] = 0.0;
        continue;
      }
      history[i] = -cap.conductance * state[channel].voltage[i] - state[channel].current[i];
      if (cap.a) rhs[cap.a - 1] -= history[i];
      if (cap.b) rhs[cap.b - 1] += history[i];
    }
    for (int row = 0; row < nodes; ++row)
      for (int col = 0; col < nodes; ++col) voltage[row] += inverse[row][col] * rhs[col];
    for (int i = 0; i < capCount; ++i) {
      const Capacitor &cap = caps[i];
      if (cap.conductance == 0.0) continue;
      const double difference = (cap.a ? voltage[cap.a - 1] : 0.0) -
                                (cap.b ? voltage[cap.b - 1] : 0.0);
      state[channel].voltage[i] = difference;
      state[channel].current[i] = cap.conductance * difference + history[i];
    }
    return static_cast<float>(voltage[output - 1]);
  }
};

struct ChannelState {
  Fir up;
  Fir down;
  HighPass burnInput;
  HighPass vintageCoupling;
  HighPass burnBright;
  HighPass burnCoupling;
  HighPass dc;
  LowPass burnGainFilter;
};

struct Processor {
  double rate;
  bool initialized;
  bool configured;
  float controls[kControls];
  float last[kControls];
  ToneStack vintageNormal;
  ToneStack vintageFat;
  ToneStack burn;
  ChannelState channels[kChannels];
};

Processor processor;
float input[kChannels][kFrames];
float output[kChannels][kFrames];

enum Control {
  Channel, Fat, VintageVolume, VintageTreble, VintageBass,
  Gain1, Gain2, Treble, Bass, Middle, Master
};

float processSample(float x, int channel) {
  Processor &p = processor;
  ChannelState &s = p.channels[channel];
  const float first = triode(x, 2.4f, 0.12f);

  const float normal = p.vintageNormal.process(first, channel);
  const float fat = p.vintageFat.process(first, channel);
  float vintage = normal + (fat - normal) * p.controls[Fat];
  if (p.controls[VintageVolume] == 0.0f) vintage = 0.0f;
  vintage = triode(vintage, 8.0f, 0.10f);
  vintage = s.vintageCoupling.process(vintage, 270000.0,
                                      0.022e-6 + p.controls[Fat] * 0.01e-6, p.rate);
  vintage = triode(vintage, 4.0f, 0.08f) * (15000.0f / 115000.0f);

  float burn = s.burnInput.process(first, 1000000.0, 0.0022e-6, p.rate); // C2/R5
  burn = s.burnGainFilter.process(burn, 15000.0, 470e-12, p.rate);      // R6/C15
  burn *= static_cast<float>(taper(p.controls[Gain1], 0.15));
  burn = triode(burn, 7.0f, 0.10f);
  const double gain2 = taper(p.controls[Gain2], 0.15);
  const float bright = s.burnBright.process(burn, max(1.0, 250000.0 * (1.0 - gain2)),
                                             47e-12, p.rate);             // R35/C18
  burn = static_cast<float>(burn * (0.025 + 0.975 * gain2) + bright * (1.0 - gain2));
  burn = triode(burn, 10.0f, 0.12f);
  burn = s.burnCoupling.process(burn, 100000.0, 0.047e-6, p.rate);       // C20/R43
  burn = triode(burn * (100000.0f / 570000.0f), 8.0f, 0.08f);
  burn = p.burn.process(burn, channel);
  if (p.controls[Master] == 0.0f) burn = 0.0f;

  const float mixed = vintage * (1.0f - p.controls[Channel]) +
                      burn * 2.5f * p.controls[Channel];
  const float power = 0.55f * softClip(mixed * 18.0f);
  return s.dc.process(power, 200000.0, 0.1e-6, p.rate);
}
}  // namespace

extern "C" int capzule_init(float sampleRate) {
  if (processor.initialized || !(sampleRate >= 8000.0f && sampleRate <= 192000.0f)) return 0;
  processor.rate = sampleRate * 2.0;
  processor.initialized = true;
  return 1;
}

extern "C" Address capzule_input(int channel) {
  return channel >= 0 && channel < kChannels ? reinterpret_cast<Address>(input[channel]) : 0;
}

extern "C" Address capzule_output(int channel) {
  return channel >= 0 && channel < kChannels ? reinterpret_cast<Address>(output[channel]) : 0;
}

extern "C" Address capzule_controls() {
  return reinterpret_cast<Address>(processor.controls);
}

extern "C" int capzule_max_frames() { return kFrames; }

extern "C" int capzule_configure() {
  Processor &p = processor;
  if (!p.initialized) return 0;
  for (int i = 0; i < kControls; ++i) {
    const float limit = i == Channel || i == Fat ? 1.0f : 10.0f;
    if (!(p.controls[i] >= 0.0f && p.controls[i] <= limit)) return 0;
  }
  const bool vintageChanged = !p.configured || p.controls[VintageVolume] != p.last[VintageVolume] ||
    p.controls[VintageTreble] != p.last[VintageTreble] || p.controls[VintageBass] != p.last[VintageBass];
  const bool burnChanged = !p.configured || p.controls[Treble] != p.last[Treble] ||
    p.controls[Bass] != p.last[Bass] || p.controls[Middle] != p.last[Middle] ||
    p.controls[Master] != p.last[Master];
  if (vintageChanged &&
      (!p.vintageNormal.vintage(p.controls[VintageTreble], p.controls[VintageBass],
                                p.controls[VintageVolume], false, p.rate) ||
       !p.vintageFat.vintage(p.controls[VintageTreble], p.controls[VintageBass],
                             p.controls[VintageVolume], true, p.rate))) return 0;
  if (burnChanged && !p.burn.burn(p.controls[Treble], p.controls[Bass], p.controls[Middle],
                                  p.controls[Master], p.rate)) return 0;
  for (int i = 0; i < kControls; ++i) p.last[i] = p.controls[i];
  p.configured = true;
  return 1;
}

extern "C" int capzule_process(int frames, int channels) {
  Processor &p = processor;
  if (!p.configured || frames < 1 || frames > kFrames || channels < 1 || channels > kChannels)
    return 0;
  for (int channel = 0; channel < channels; ++channel) {
    ChannelState &state = p.channels[channel];
    for (int frame = 0; frame < frames; ++frame) {
      if (!__builtin_isfinite(input[channel][frame])) return 0;
      for (int phase = 0; phase < 2; ++phase) {
        const float upsampled = state.up.up(input[channel][frame], phase);
        const float processed = processSample(upsampled, channel);
        const float sample = state.down.down(processed, phase == 1);
        if (phase == 1) output[channel][frame] = sample;
      }
    }
  }
  if (channels == 1) {
    for (int frame = 0; frame < frames; ++frame) output[1][frame] = output[0][frame];
    p.channels[1] = p.channels[0];
    p.vintageNormal.state[1] = p.vintageNormal.state[0];
    p.vintageFat.state[1] = p.vintageFat.state[0];
    p.burn.state[1] = p.burn.state[0];
  }
  return 1;
}
