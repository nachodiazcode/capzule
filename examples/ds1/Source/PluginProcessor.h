#pragma once
#include <JuceHeader.h>
#include <array>
#include <atomic>
#include <memory>

class DS1AudioProcessor final : public juce::AudioProcessor
{
public:
    DS1AudioProcessor();
    void prepareToPlay (double, int) override;
    void releaseResources() override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    bool isBusesLayoutSupported (const BusesLayout&) const override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "DS1-inspired"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override;
    void setStateInformation (const void*, int) override;

    juce::AudioProcessorValueTreeState apvts;

private:
    // Bilinear one-pole low-pass; high-pass is its complementary output.
    struct Pole
    {
        float g = 0.0f, z = 0.0f;
        void configure (double fs, double hz) noexcept
        {
            const auto t = std::tan (juce::MathConstants<double>::pi * hz / fs);
            g = static_cast<float> (t / (1.0 + t));
            z = 0.0f;
        }
        float low (float x) noexcept
        {
            const float v = (x - z) * g;
            const float y = v + z;
            z = y + v;
            return y;
        }
        float high (float x) noexcept { return x - low (x); }
    };
    struct Channel
    {
        Pole input, preBandwidth, dc, low1, low2, high1, high2;
    };
    std::array<Channel, 2> channels;
    std::unique_ptr<juce::dsp::Oversampling<float>> oversampling;
    juce::SmoothedValue<float> drive, tone, level;
    std::atomic<float>* distParameter = nullptr;
    std::atomic<float>* toneParameter = nullptr;
    std::atomic<float>* levelParameter = nullptr;
    size_t chunkSize = 1;
    static juce::AudioProcessorValueTreeState::ParameterLayout makeParameters();
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (DS1AudioProcessor)
};
