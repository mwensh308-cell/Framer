// Optional narration step: makes audio/step-XX.wav with ElevenLabs for every step whose clip is
// missing or whose text changed, and writes the word timings ElevenLabs returns to captions/.
// The key comes from ELEVENLABS_API_KEY (or a proxy that injects it). Any failure (no key, no
// credits, no network) is only a warning: build-audio.mjs then uses silence for that step.
import fs from 'node:fs';
import { readData, CV, p, pad2, sh } from './lib.mjs';

const data = readData();
const v = data.voice || {};
const MANIFEST = p('captions/.manifest.json');
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};
const warnings = [];
for (const d of ['build', 'audio', 'captions', 'out']) fs.mkdirSync(p(d), { recursive: true });

if (v.provider !== 'elevenlabs' || process.env.NO_TTS) {
  console.log('tts: skipped (voice.provider is not elevenlabs or NO_TTS is set)');
} else {
  for (let i = 0; i < data.steps.length; i++) {
    const s = data.steps[i], n = pad2(i + 1);
    const units = CV.splitWords(s.caption);
    const text = s.say || units.map((u) => u.text).join(' ');
    const wav = p(`audio/step-${n}.wav`), txt = p(`audio/step-${n}.txt`);
    if (fs.existsSync(wav) && fs.existsSync(txt) && fs.readFileSync(txt, 'utf8') === text) continue;
    if (fs.existsSync(wav) && !fs.existsSync(txt)) continue; // a clip dropped in by hand: keep it
    for (const f of [wav, txt]) if (fs.existsSync(f)) fs.unlinkSync(f);
    try {
      // curl instead of fetch: it honours HTTPS_PROXY and the system CA store everywhere
      const reqFile = p(`build/tts-${n}.req.json`), resFile = p(`build/tts-${n}.res.json`);
      fs.writeFileSync(reqFile, JSON.stringify({ text, model_id: v.model || 'eleven_multilingual_v2',
        voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2, use_speaker_boost: true, speed: v.speed || 1 } }));
      const code = sh('curl', ['-sS', '-o', resFile, '-w', '%{http_code}', '-X', 'POST',
        `https://api.elevenlabs.io/v1/text-to-speech/${v.voiceId}/with-timestamps?output_format=mp3_44100_128`,
        '-H', 'content-type: application/json', '-H', `xi-api-key: ${process.env.ELEVENLABS_API_KEY || 'injected-by-proxy'}`,
        '--data-binary', `@${reqFile}`]).trim();
      let body = {}; try { body = JSON.parse(fs.readFileSync(resFile, 'utf8')); } catch {}
      if (code !== '200' || !body.audio_base64) throw new Error(`HTTP ${code} ${body?.detail?.code || ''} ${body?.detail?.message || ''}`.trim());
      const mp3 = p(`build/tts-${n}.mp3`);
      fs.writeFileSync(mp3, Buffer.from(body.audio_base64, 'base64'));
      sh('ffmpeg', ['-v', 'error', '-y', '-i', mp3, '-ar', '48000', '-ac', '1', wav]);
      fs.writeFileSync(txt, text);
      const al = body.alignment || body.normalized_alignment;
      if (!s.say && al && al.characters.join('') === text) {
        // map character times onto the caption units
        const out = []; let pos = 0;
        units.forEach((u) => {
          const a = pos, b = pos + u.text.length;
          out.push({ w: u.text, start: Math.round(al.character_start_times_seconds[a] * 1000), end: Math.round(al.character_end_times_seconds[b - 1] * 1000) });
          pos = b + 1;
        });
        fs.writeFileSync(p(`captions/step-${n}.json`), JSON.stringify(out, null, 1));
        manifest[`step-${n}.json`] = { source: 'tts', text };
      }
      console.log(`tts: step ${n} ok`);
    } catch (e) {
      warnings.push(`step ${n}: ElevenLabs failed (${e.message.slice(0, 160)})`);
      console.warn(`tts: step ${n} FAILED: ${e.message.slice(0, 200)}`);
      if (/quota|payment|401|402/.test(e.message)) { // same answer for every other step: stop asking
        for (let j = i + 1; j < data.steps.length; j++) if (!fs.existsSync(p(`audio/step-${pad2(j + 1)}.wav`))) warnings.push(`step ${pad2(j + 1)}: not requested (same error)`);
        break;
      }
    }
  }
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
fs.writeFileSync(p('build/tts-warnings.json'), JSON.stringify(warnings, null, 1));
