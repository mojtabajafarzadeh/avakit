//! Denoise engine: DPDFNet via `sherpa-onnx` 2.0.4 `OfflineSpeechDenoiser` (Engine Protocol v1).
//!
//! `load`: `model_dir` must contain the DPDFNet ONNX model (`dpdfnet_baseline.onnx`, or any
//! `.onnx` file in the directory). `params.threads` -> `num_threads`;
//! `params.attenuation_limit_db` -> `dpdfnet.attenuation_limit_db` (0 disables it).
//!
//! Input: `audio_in` frames of mono f32 PCM. The host decodes/resamples with ffmpeg.
//! Frames are accumulated and denoised in `end` (the offline denoiser needs the whole
//! waveform; streaming `OnlineSpeechDenoiser` is a later card-12 option per PLAN).
//! Output: `audio_out` frame(s) of the denoised audio (f32 LE, sample rate from sherpa-onnx,
//! 16000 for dpdfnet_16khz) followed by a `result` with `meta.sample_rate`.

use std::path::Path;

use engine_sdk::engine::Result as EngineResult;
use engine_sdk::{Engine, EngineContext, EngineError, JobContext, run};
use serde_json::{Value, json};
use sherpa_onnx::{
    OfflineSpeechDenoiser, OfflineSpeechDenoiserConfig, OfflineSpeechDenoiserDpdfNetModelConfig,
    OfflineSpeechDenoiserModelConfig,
};

const ENGINE_ID: &str = "dpdfnet";
const ENGINE_VERSION: &str = "0.1.0";
/// Maximum audio_out payload per frame: keep well below 8MB (2,000,000 samples ~ 8MB);
/// use 1,000,000 samples per frame (~4 MB, ~62.5 s at 16 kHz).
const AUDIO_OUT_CHUNK: usize = 1_000_000;

struct DpdfnetEngine {
    denoiser: Option<OfflineSpeechDenoiser>,
    sample_rate: i32,
    audio: Vec<f32>,
    input_rate: u32,
    expected_rate: Option<u32>,
}

impl Default for DpdfnetEngine {
    fn default() -> Self {
        Self {
            denoiser: None,
            sample_rate: 16000,
            audio: Vec::new(),
            input_rate: 0,
            expected_rate: None,
        }
    }
}

fn find_model(dir: &Path, model_id: &str) -> Option<std::path::PathBuf> {
    let candidates = [
        dir.join(format!("{model_id}.onnx")),
        dir.join("dpdfnet_baseline.onnx"),
    ];
    for c in candidates {
        if c.is_file() {
            return Some(c);
        }
    }
    let mut found: Vec<std::path::PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|x| x.to_str()) == Some("onnx"))
        .collect();
    found.sort();
    found.into_iter().next()
}

impl Engine for DpdfnetEngine {
    fn id(&self) -> &str {
        ENGINE_ID
    }

    fn version(&self) -> &str {
        ENGINE_VERSION
    }

    fn output_rate(&self) -> Option<u32> {
        Some(self.sample_rate as u32)
    }

    fn load(&mut self, ctx: &EngineContext) -> EngineResult<()> {
        let dir = Path::new(ctx.model_dir);
        if !dir.is_dir() {
            return Err(EngineError::new(
                "model_not_found",
                format!("model_dir not found: {}", ctx.model_dir),
            ));
        }
        let model_path = find_model(dir, ctx.model_id).ok_or_else(|| {
            EngineError::new(
                "model_not_found",
                format!("no .onnx model in {}", ctx.model_dir),
            )
        })?;
        let threads = ctx
            .params
            .get("threads")
            .and_then(Value::as_u64)
            .map(|v| v.clamp(1, 16) as i32)
            .unwrap_or(4);
        let attenuation = ctx
            .params
            .get("attenuation_limit_db")
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
            .clamp(0.0, 60.0) as f32;

        let config = OfflineSpeechDenoiserConfig {
            model: OfflineSpeechDenoiserModelConfig {
                dpdfnet: OfflineSpeechDenoiserDpdfNetModelConfig {
                    model: Some(model_path.display().to_string()),
                    attenuation_limit_db: attenuation,
                },
                num_threads: threads,
                provider: Some("cpu".to_string()),
                ..Default::default()
            },
        };
        let denoiser = OfflineSpeechDenoiser::create(&config).ok_or_else(|| {
            EngineError::new(
                "model_load_failed",
                format!(
                    "sherpa-onnx failed to load DPDFNet model {}",
                    model_path.display()
                ),
            )
        })?;
        let sr = denoiser.sample_rate();
        if sr <= 0 {
            return Err(EngineError::new(
                "model_load_failed",
                format!("invalid sample rate reported by sherpa-onnx: {sr}"),
            ));
        }
        self.sample_rate = sr;
        self.denoiser = Some(denoiser);
        Ok(())
    }

    fn start(&mut self, job: &JobContext, params: &Value) -> EngineResult<()> {
        if self.denoiser.is_none() {
            return Err(EngineError::new("invalid_state", "engine not loaded"));
        }
        if job.is_cancelled() {
            return Ok(());
        }
        self.audio.clear();
        self.input_rate = 0;
        self.expected_rate = params.get("rate").and_then(Value::as_u64).map(|v| v as u32);
        Ok(())
    }

    fn audio(
        &mut self,
        _job: &JobContext,
        pcm: &[f32],
        rate: u32,
        channels: u32,
    ) -> EngineResult<()> {
        if self.denoiser.is_none() {
            return Err(EngineError::new("invalid_state", "engine not loaded"));
        }
        if channels != 1 {
            return Err(EngineError::new(
                "invalid_input",
                format!("dpdfnet expects mono audio, got {channels} channels"),
            ));
        }
        // DPDFNet 16k model accepts exactly 16000 Hz input (sherpa-onnx checks the rate).
        if rate != self.sample_rate as u32 {
            return Err(EngineError::new(
                "invalid_input",
                format!("dpdfnet expects {} Hz input, got {rate}", self.sample_rate),
            ));
        }
        if let Some(exp) = self.expected_rate
            && exp != rate
        {
            return Err(EngineError::new(
                "invalid_input",
                format!("audio rate {rate} != job rate {exp}"),
            ));
        }
        self.input_rate = rate;
        self.audio.extend_from_slice(pcm);
        // Hard cap to protect RAM: 30 minutes of 16 kHz audio = 28.8M samples (~115 MB f32).
        if self.audio.len() > 16_000 * 60 * 30 {
            return Err(EngineError::new(
                "invalid_input",
                "audio is longer than the 30 minute limit",
            ));
        }
        Ok(())
    }

    fn text(&mut self, _job: &JobContext, _lang: Option<&str>, _text: &str) -> EngineResult<()> {
        Err(EngineError::new(
            "invalid_input",
            "dpdfnet engine accepts audio input only",
        ))
    }

    fn file(&mut self, _job: &JobContext, _path: &str, _mime: Option<&str>) -> EngineResult<()> {
        Err(EngineError::new(
            "invalid_input",
            "dpdfnet engine accepts audio input only",
        ))
    }

    fn end(&mut self, job: &JobContext) -> EngineResult<()> {
        let Some(denoiser) = &self.denoiser else {
            return Err(EngineError::new("invalid_state", "engine not loaded"));
        };
        if job.is_cancelled() {
            return Ok(());
        }
        if self.audio.is_empty() {
            return Err(EngineError::new("invalid_input", "no audio received"));
        }
        let audio = std::mem::take(&mut self.audio);
        let rate = if self.input_rate == 0 {
            self.sample_rate as u32
        } else {
            self.input_rate
        };
        let denoised = denoiser.run(&audio, rate as i32);
        if job.is_cancelled() {
            return Ok(());
        }
        let out_rate = if denoised.sample_rate > 0 {
            denoised.sample_rate as u32
        } else {
            self.sample_rate as u32
        };
        for chunk in denoised.samples.chunks(AUDIO_OUT_CHUNK) {
            if job.is_cancelled() {
                return Ok(());
            }
            job.audio_out(out_rate, 1, chunk);
        }
        let result = json!({
            "text": "",
            "segments": [],
            "lines": [],
            "meta": {
                "sample_rate": out_rate,
                "input_samples": audio.len(),
                "output_samples": denoised.samples.len(),
                "input_rate": rate,
            }
        });
        job.result(&result.to_string());
        Ok(())
    }
}

fn main() {
    std::process::exit(run(DpdfnetEngine::default()));
}
