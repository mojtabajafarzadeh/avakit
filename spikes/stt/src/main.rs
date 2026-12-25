//! Card 1 STT spike: transcribe one 16 kHz mono f32 raw file with a tinyasr model.
//! Load time is measured separately from processing time; RTF uses processing time only.
//! Duration is computed from the raw file length (bytes / 4 / 16000), never passed by hand.

use std::env;
use std::fs;
use std::process::ExitCode;
use std::time::Instant;

use tinyasr::{Models, Transcription};

const SR: f64 = 16_000.0;

fn usage() -> ExitCode {
    eprintln!(
        "Usage: spike-stt --model-asr <file.tzf> --vad <silero_vad.onnx> --audio <raw f32le 16k mono> \
         [--langs fa,en] [--beam 4] [--threads 4] [--out-txt <file>]"
    );
    ExitCode::from(2)
}

fn proc_threads() -> Option<u64> {
    fs::read_to_string("/proc/self/status")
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
    let mut model_asr: Option<String> = None;
    let mut vad_path: Option<String> = None;
    let mut audio_path: Option<String> = None;
    let mut langs_arg = String::from("fa,en");
    let mut beam: usize = 4;
    let mut threads: usize = 4;
    let mut out_txt: Option<String> = None;

    let mut i = 1;
    while i < args.len() {
        let need = |i: usize| -> Option<String> { args.get(i + 1).cloned() };
        match args[i].as_str() {
            "--model-asr" => {
                model_asr = need(i);
                i += 2;
            }
            "--vad" => {
                vad_path = need(i);
                i += 2;
            }
            "--audio" => {
                audio_path = need(i);
                i += 2;
            }
            "--langs" => {
                langs_arg = need(i).unwrap_or_default();
                i += 2;
            }
            "--beam" => {
                beam = need(i).and_then(|s| s.parse().ok()).unwrap_or(4);
                i += 2;
            }
            "--threads" => {
                threads = need(i).and_then(|s| s.parse().ok()).unwrap_or(4);
                i += 2;
            }
            "--out-txt" => {
                out_txt = need(i);
                i += 2;
            }
            other => {
                eprintln!("Unknown argument: {other}");
                return usage();
            }
        }
    }

    let (Some(model_asr), Some(vad_path), Some(audio_path)) = (model_asr, vad_path, audio_path)
    else {
        return usage();
    };

    // ---- load phase ----
    let t_load = Instant::now();
    let asr_bytes = match fs::read(&model_asr) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("Cannot read model {model_asr}: {e}");
            return ExitCode::from(1);
        }
    };
    let vad_bytes = match fs::read(&vad_path) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("Cannot read VAD {vad_path}: {e}");
            return ExitCode::from(1);
        }
    };
    let mut models = match Models::load(tinyasr::Files {
        asr: &asr_bytes,
        vad: &vad_bytes,
    }) {
        Ok(m) => m,
        Err(e) => {
            eprintln!("Models::load failed: {e}");
            return ExitCode::from(1);
        }
    };
    models.set_threads(threads);
    let load_ms = t_load.elapsed().as_secs_f64() * 1000.0;

    // ---- audio (16 kHz mono f32 LE raw) ----
    let raw = match fs::read(&audio_path) {
        Ok(b) => b,
        Err(e) => {
            eprintln!("Cannot read audio {audio_path}: {e}");
            return ExitCode::from(1);
        }
    };
    if raw.len() % 4 != 0 {
        eprintln!("Audio file length {} is not a multiple of 4", raw.len());
        return ExitCode::from(1);
    }
    let audio: Vec<f32> = raw
        .as_chunks::<4>()
        .0
        .iter()
        .map(|c| f32::from_le_bytes(*c))
        .collect();
    let duration_s = audio.len() as f64 / SR;

    let langs: Vec<&str> = langs_arg
        .split(',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect();

    // ---- processing phase ----
    let t_proc = Instant::now();
    let transcription = Transcription::new(&models, &audio, &langs, beam.max(1));
    let mut words = Vec::new();
    let mut pieces = 0usize;
    for piece in transcription {
        pieces += 1;
        words.extend(piece);
    }
    let mut text = String::new();
    for (idx, w) in words.iter().enumerate() {
        if idx > 0 && !w.join {
            text.push(' ');
        }
        text.push_str(&w.text);
    }
    let proc_ms = t_proc.elapsed().as_secs_f64() * 1000.0;
    let rtf = proc_ms / (duration_s * 1000.0);

    println!("model_asr={model_asr}");
    println!("langs={langs:?}");
    println!("beam={beam}");
    println!("threads={threads}");
    println!("samples={}", audio.len());
    println!("duration_s={duration_s:.4}");
    println!("load_ms={load_ms:.2}");
    println!("proc_ms={proc_ms:.2}");
    println!("rtf={rtf:.4}");
    println!("pieces={pieces}");
    println!("words={}", words.len());
    println!("os_threads_after_run={:?}", proc_threads());
    println!("text={text}");

    if let Some(p) = out_txt {
        if let Err(e) = fs::write(&p, &text) {
            eprintln!("Cannot write {p}: {e}");
            return ExitCode::from(1);
        }
        eprintln!("Wrote {p}");
    }
    ExitCode::SUCCESS
}
