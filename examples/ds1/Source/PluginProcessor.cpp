#include "PluginProcessor.h"
#include <cmath>

juce::AudioProcessorValueTreeState::ParameterLayout DS1AudioProcessor::makeParameters()
{
    juce::AudioProcessorValueTreeState::ParameterLayout p;
    for (const auto* name : { "Dist", "Tone", "Level" })
        p.add (std::make_unique<juce::AudioParameterFloat> (
            juce::ParameterID { name, 1 }, name,
            juce::NormalisableRange<float> { 0.0f, 1.0f }, 0.5f));
    return p;
}

DS1AudioProcessor::DS1AudioProcessor()
    : AudioProcessor (BusesProperties()
        .withInput ("Input", juce::AudioChannelSet::stereo(), true)
        .withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "DS1State", makeParameters())
{
    distParameter = apvts.getRawParameterValue ("Dist");
    toneParameter = apvts.getRawParameterValue ("Tone");
    levelParameter = apvts.getRawParameterValue ("Level");
}

bool DS1AudioProcessor::isBusesLayoutSupported (const BusesLayout& b) const
{
    const auto out = b.getMainOutputChannelSet();
    return (out == juce::AudioChannelSet::mono()
         || out == juce::AudioChannelSet::stereo())
        && b.getMainInputChannelSet() == out;
}

void DS1AudioProcessor::prepareToPlay (double sampleRate, int maximumBlockSize)
{
    chunkSize = static_cast<size_t> (juce::jmax (1, maximumBlockSize));
    // exponent 3 = 8x. Integer latency simplifies host compensation.
    oversampling = std::make_unique<juce::dsp::Oversampling<float>> (
        static_cast<size_t> (getTotalNumOutputChannels()), 3,
        juce::dsp::Oversampling<float>::filterHalfBandPolyphaseIIR, true, true);
    oversampling->initProcessing (chunkSize);
    oversampling->reset();
    setLatencySamples (juce::roundToInt (oversampling->getLatencyInSamples()));
    const double fs = sampleRate * oversampling->getOversamplingFactor();
    for (auto& c : channels)
    {
        c.input.configure (fs, 33.0);
        c.preBandwidth.configure (fs, 7200.0);
        c.dc.configure (fs, 12.0);
        // Deliberate second-order approximation, NOT the original passive network.
        // Geometric centre sqrt(250 * 1000) = 500 Hz.
        c.low1.configure (fs, 250.0); c.low2.configure (fs, 250.0);
        c.high1.configure (fs, 1000.0); c.high2.configure (fs, 1000.0);
    }
    for (auto* s : { &drive, &tone, &level }) s->reset (fs, 0.02);
    drive.setCurrentAndTargetValue (juce::Decibels::decibelsToGain (
        18.0f + 34.0f * distParameter->load()));
    tone.setCurrentAndTargetValue (toneParameter->load());
    level.setCurrentAndTargetValue (levelParameter->load());
}

void DS1AudioProcessor::releaseResources()
{
    if (oversampling) oversampling->reset();
}

void DS1AudioProcessor::processBlock (juce::AudioBuffer<float>& buffer,
                                     juce::MidiBuffer& midi)
{
    juce::ScopedNoDenormals noDenormals;
    midi.clear();
    if (! oversampling) { buffer.clear(); return; }
    drive.setTargetValue (juce::Decibels::decibelsToGain (
        18.0f + 34.0f * distParameter->load (std::memory_order_relaxed)));
    tone.setTargetValue (toneParameter->load (std::memory_order_relaxed));
    level.setTargetValue (levelParameter->load (std::memory_order_relaxed));

    // Chunk oversized host blocks without allocating on the audio thread.
    juce::dsp::AudioBlock<float> block (buffer);
    for (size_t offset = 0; offset < block.getNumSamples();)
    {
        const auto n = juce::jmin (chunkSize, block.getNumSamples() - offset);
        auto part = block.getSubBlock (offset, n);
        auto up = oversampling->processSamplesUp (part);
        constexpr float bias = 0.025f;
        const float zero = std::tanh (bias);
        for (size_t i = 0; i < up.getNumSamples(); ++i)
        {
            // Advance once per sample, shared by both channels.
            const float gain = drive.getNextValue();
            const float t = tone.getNextValue();
            const float volume = level.getNextValue();
            for (size_t ch = 0; ch < up.getNumChannels(); ++ch)
            {
                auto& c = channels[ch];
                float x = c.input.high (up.getSample (static_cast<int> (ch), static_cast<int> (i)));
                // TA7136P-inspired finite bandwidth and headroom, empirical calibration.
                x = c.preBandwidth.low (x * gain);
                x = 3.5f * std::tanh (x / 3.5f);
                // Soft diode knee with slight asymmetry; f(0)=0.
                // Original antiparallel diodes are nominally symmetric: bias is optional.
                x = 0.65f * (std::tanh (x / 0.65f + bias) - zero);
                x = c.dc.high (x);
                const float bass = c.low2.low (c.low1.low (x));
                const float treble = c.high2.high (c.high1.high (x));
                up.setSample (static_cast<int> (ch), static_cast<int> (i),
                              ((1.0f - t) * bass + t * treble) * volume);
            }
        }
        oversampling->processSamplesDown (part);
        offset += n;
    }
}

juce::AudioProcessorEditor* DS1AudioProcessor::createEditor()
{
    return new juce::GenericAudioProcessorEditor (*this);
}

void DS1AudioProcessor::getStateInformation (juce::MemoryBlock& dest)
{
    if (auto xml = apvts.copyState().createXml()) copyXmlToBinary (*xml, dest);
}

void DS1AudioProcessor::setStateInformation (const void* data, int size)
{
    if (auto xml = getXmlFromBinary (data, size))
        if (xml->hasTagName (apvts.state.getType().toString()))
            apvts.replaceState (juce::ValueTree::fromXml (*xml));
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new DS1AudioProcessor();
}
