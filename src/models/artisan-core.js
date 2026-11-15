'use strict';

// ACE-Step 1.5 cuantizado para un Apple M1 de 8 GB.
// El planificador de 0.6B y el DiT turbo Q6 caben junto a Capzule.
// El decodificador se queda en BF16: es chico y es el que dibuja la voz.
const MODELS = {
  lm: 'acestep-5Hz-lm-0.6B-Q8_0.gguf',
  synth: 'acestep-v15-turbo-Q6_K.gguf',
  files: [
    'vae-BF16.gguf',
    'Qwen3-Embedding-0.6B-Q8_0.gguf',
    'acestep-5Hz-lm-0.6B-Q8_0.gguf',
    'acestep-v15-turbo-Q6_K.gguf'
  ]
};

// La cola va en inglés porque el modelo aprendió las descripciones así.
// Para español: reforzamos dicción nativa, vocales puras y voz al frente para evitar balbuceos o acento gringo.
const VOCAL = 'single dry lead vocal, close microphone, clear diction, steady pitch, light natural vibrato, no choir, no doubles, no reverb, vocal upfront';
const VOCAL_ES = 'single dry lead vocal, authentic native Spanish singer, crystal clear Spanish diction, pure Spanish vowels, natural Spanish phrasing, close microphone, steady pitch, vocal upfront, no choir, no doubles, no reverb';

function fallbackLyrics(language) {
  if (language === 'en') {
    return '[Verse]\nI say it once, slow and clear\nNothing hidden, nothing near\n\n[Chorus]\nHold the line, hold the word\nLet it land so it is heard';
  }
  return '[Verso]\nLo digo una vez, despacio\nPara que se entienda bien\n\n[Estribillo]\nQuédate en la frase\nQue se escuche hasta el final';
}

function shapeLyrics(text, language) {
  const raw = String(text || '').trim();
  if (!raw) return fallbackLyrics(language);
  if (/\[(verse|chorus|verso|estribillo|bridge|outro|intro)/i.test(raw)) return raw;
  const lines = raw.split(/\n/).map(line => line.trim()).filter(Boolean);
  const tags = language === 'en' ? ['[Verse]', '[Chorus]'] : ['[Verso]', '[Estribillo]'];
  if (lines.length < 2) return `${tags[1]}\n${lines.join('\n')}`;
  const mid = Math.ceil(lines.length / 2);
  return `${tags[0]}\n${lines.slice(0, mid).join('\n')}\n\n${tags[1]}\n${lines.slice(mid).join('\n')}`;
}

function clampDuration(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 30;
  return Math.min(120, Math.max(30, Math.round(n)));
}

function buildRequest(input = {}) {
  const voice = input.instrumental !== true && input.instrumental !== 'yes';
  const style = String(input.caption || input.prompt || '').trim();
  const language = input.language === 'en' ? 'en' : 'es';
  const caption = [
    style || (voice ? 'modern song with a clear lead singer' : 'instrumental music'),
    voice ? (language === 'en' ? 'lyrics in English' : 'canto en español, authentic native Spanish vocals, singing clearly in Spanish with perfect Spanish diction') : '',
    voice ? (language === 'es' ? VOCAL_ES : VOCAL) : 'instrumental, no vocals, no singer'
  ].filter(Boolean).join(', ');
  const bpm = Number(input.bpm);
  const seed = Number.isInteger(input.seed) && input.seed >= 0 ? input.seed : -1;
  return {
    caption,
    lyrics: voice ? shapeLyrics(input.lyrics, language) : '[Instrumental]',
    bpm: Number.isFinite(bpm) && bpm >= 50 && bpm <= 220 ? Math.round(bpm) : 0,
    duration: clampDuration(input.duration),
    timesignature: '4',
    vocal_language: voice ? language : '',
    seed,
    use_cot_caption: false,
    lm_temperature: 0.7,
    lm_cfg_scale: 2,
    lm_top_p: 0.9,
    inference_steps: 8,
    guidance_scale: 1,
    shift: 3,
    solver: 'euler',
    output_format: 'wav24',
    task_type: 'text2music',
    lm_batch_size: 1,
    synth_batch_size: 1,
    lm_mode: 'generate',
    lm_model: MODELS.lm,
    synth_model: MODELS.synth
  };
}

module.exports = { MODELS, VOCAL, buildRequest, clampDuration, shapeLyrics };
