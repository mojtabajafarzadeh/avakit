//! Card 1 TTS spike: synthesize one Persian sentence with pokka-core and write a 24 kHz mono pcm16 WAV.
//! Load time is measured separately from processing time; RTF uses processing time only.

use std::env;
use std::fs::File;
use std::io::Write;
use std::process::ExitCode;
use std::time::Instant;

use pokka_core::{GenParams, PokkaFrontend, PokkaModel};

const SR: u32 = 24_000;

fn usage() -> ExitCode {
    eprintln!(
        "Usage: spike-tts --bundle <pokka-mini-q8 dir> --lang fa --voice fa --text <sentence> --out <file.wav>"
    );
    ExitCode::from(2)
}

fn write_wav_f32_pcm16(path: &str, samples: &[f32], sr: u32) -> std::io::Result<()> {
    let mut f = File::create(path)?;
    let num_samples = samples.len() as u32;
    let data_bytes = num_samples * 2;
    let riff_size = 36 + data_bytes;
    f.write_all(b"RIFF")?;
    f.write_all(&riff_size.to_le_bytes())?;
    f.write_all(b"WAVE")?;
    f.write_all(b"fmt ")?;
    f.write_all(&16u32.to_le_bytes())?;
    f.write_all(&1u16.to_le_bytes())?; // PCM
    f.write_all(&1u16.to_le_bytes())?; // mono
    f.write_all(&sr.to_le_bytes())?;
    f.write_all(&(sr * 2).to_le_bytes())?;
    f.write_all(&2u16.to_le_bytes())?;
    f.write_all(&16u16.to_le_bytes())?;
    f.write_all(b"data")?;
    f.write_all(&data_bytes.to_le_bytes())?;
    for &s in samples {
        let clamped = s.clamp(-1.0, 1.0);
        let i = (clamped * 32767.0).round() as i16;
        f.write_all(&i.to_le_bytes())?;
    }
    Ok(())
}

fn proc_threads() -> Option<u64> {
    std::fs::read_to_string("/proc/self/status")
        .ok()?
        .lines()
        .find(|l| l.starts_with("Threads:"))?
        .split_whitespace()
        .nth(1)?
        .parse()
        .ok()
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    let mut bundle: Option<String> = None;
    let mut lang = String::from("fa");
    let mut voice = String::from("fa");
    let mut text: Option<String> = None;
    let mut out: Option<String> = None;

    let mut i = 1;
    while i < args.len() {
        let need = |i: usize| -> Option<String> { args.get(i + 1).cloned() };
        match args[i].as_str() {
            "--bundle" => {
                bundle = need(i);
                i += 2;
            }
            "--lang" => {
                lang = need(i).unwrap_or_default();
                i += 2;
            }
            "--voice" => {
                voice = need(i).unwrap_or_default();
                i += 2;
            }
            "--text" => {
                text = need(i);
                i += 2;
            }
            "--out" => {
                out = need(i);
                i += 2;
            }
            other => {
                eprintln!("Unknown argument: {other}");
                return usage();
            }
        }
    }
    let (Some(bundle), Some(text), Some(out)) = (bundle, text, out) else {
        return usage();
    };

    // ---- load phase ----
    let t_load = Instant::now();
    let model = match PokkaModel::from_dir(&bundle, false) {
        Ok(m) => m,
        Err(e) => {
            eprintln!("PokkaModel::from_dir failed: {e}");
            return ExitCode::from(1);
        }
    };
    let frontend = match PokkaFrontend::from_bundle_dir(&bundle) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("PokkaFrontend::from_bundle_dir failed: {e}");
            return ExitCode::from(1);
        }
    };
    let load_ms = t_load.elapsed().as_secs_f64() * 1000.0;

    let tokens = frontend.encode(&lang, &text, None);
    let normalized = frontend.normalize(&lang, &text, None);
    let (voice_frames, voice_latents) = match model.resolve_voice(&voice, None) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("resolve_voice failed: {e}");
            return ExitCode::from(1);
        }
    };

    // ---- processing phase ----
    let params = GenParams::default();
    let t_proc = Instant::now();
    let (samples, stats) =
        model.synthesize_tokens(&tokens, voice_latents, voice_frames, &params, None);
    let proc_ms = t_proc.elapsed().as_secs_f64() * 1000.0;
    let audio_s = samples.len() as f64 / SR as f64;
    let rtf = proc_ms / (audio_s * 1000.0);

    if let Err(e) = write_wav_f32_pcm16(&out, &samples, SR) {
        eprintln!("Cannot write {out}: {e}");
        return ExitCode::from(1);
    }

    println!("bundle={bundle}");
    println!("lang={lang}");
    println!("voice={voice}");
    println!("voice_frames={voice_frames}");
    println!("text={text}");
    println!("normalized={normalized}");
    println!("tokens={}", tokens.len());
    println!(
        "gen_params=temp:{} eos_threshold:{} steps_after_eos:{} min_steps_before_eos:{} max_steps:{} chunk_frames:{} seed:{}",
        params.temp,
        params.eos_threshold,
        params.steps_after_eos,
        params.min_steps_before_eos,
        params.max_steps,
        params.chunk_frames,
        params.seed
    );
    println!(
        "rayon_num_threads_env={:?}",
        env::var("RAYON_NUM_THREADS").ok()
    );
    println!("load_ms={load_ms:.2}");
    println!("proc_ms={proc_ms:.2}");
    println!("samples={}", samples.len());
    println!("audio_s={audio_s:.4}");
    println!("rtf={rtf:.4}");
    println!("steps={}", stats.steps);
    println!("stats_total_ms={:.2}", stats.total_ms);
    println!("stats_prefill_ms={:.2}", stats.prefill_ms);
    println!("stats_ttfa_ms={:.2}", stats.ttfa_ms);
    println!("os_threads_after_run={:?}", proc_threads());
    println!("wav={out}");
    ExitCode::SUCCESS
}
