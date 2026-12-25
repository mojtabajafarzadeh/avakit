# Spike results

## Card 1: STT (tinyasr) and TTS (pokka-mini-q8)

Date: 2026-12-25. Platform: Ubuntu 24.04.4 LTS on WSL2 (x86_64), 16 logical CPUs, 23 GiB RAM.
Rust: cargo/rustc 1.99.1 (`stable-x86_64-unknown-linux-gnu`). `ffmpeg` 6.1.1.
Build profile: `--release` (`opt-level = 3`, `lto = "thin"`, `codegen-units = 1`, `panic = "abort"`).

### Files

| Path | Description |
|---|---|
| `spikes/stt/Cargo.toml` | package `spike-stt`, dependency `tinyasr = { path = "vendor/tinyasr" }` |
| `spikes/stt/vendor/tinyasr/` | verbatim copy of VoxaLocal `vendor/tinyasr` at commit `8d642644` (25 files, 468 KB) |
| `spikes/stt/src/main.rs` | `spike-stt` CLI |
| `spikes/stt/scripts/cer_wer.py` | CER/WER script with normalization rules |
| `spikes/tts/Cargo.toml` | package `spike-tts`, dependency `pokka-core = { git = "https://github.com/bgub/pokka", rev = "13eb32dabc2c258e466e2f7f9c36a4fe9d13f4f0" }` |
| `spikes/tts/src/main.rs` | `spike-tts` CLI |

### Direct crates and versions (locked in `spikes/*/Cargo.lock`)

| Crate | Version | Source | License |
|---|---|---|---|
| `tinyasr` | 0.1.0 | local vendored path (VoxaLocal `8d642644`, base `dkaraush/tinyasr` `42d8e11`), zero deps, no build script | GPL-3.0-or-later |
| `pokka-core` | 1.0.5 | git `https://github.com/bgub/pokka` rev `13eb32dabc2c258e466e2f7f9c36a4fe9d13f4f0`, default feature `parallel`, no build script | Apache-2.0 |

pokka-core's direct dependencies as resolved by `spikes/tts/Cargo.lock` (some also pulled in transitively, e.g. `serde_json`):
`serde 1.0.230`, `serde_json 1.0.157`, `half 2.7.1`, `ndarray 0.16.1`, `realfft 3.5.1`, `flate2 1.1.11` (rust_backend), `unicode-normalization 0.1.26`, `regex 1.13.2`, `unicode-script 0.5.9`, `unicode-general-category 1.1.0`.
Total packages in `spikes/tts/Cargo.lock`: 46 (incl. `spike-tts` and `pokka-core`). No GPU crates (wgpu/metal/cuda not enabled).

### Models and inputs (all outside the repo, under `~/avakit-data/models/`)

| Item | Path | Bytes | SHA-256 |
|---|---|---:|---|
| Test audio | `/home/amiram/avakit-test/stt-fa.wav` (pcm_s16le, 24000 Hz, mono, 79.43 s) | 3,812,684 | `599fbb4aa01b3b7fe09939120fd645a9f9442ce95c8cdb0aaaec1c2177fe7419` |
| Reference text | `/home/amiram/avakit-test/txt-fa.txt` | 1,674 | `2d51678bf231883ef15260093b47b7e69e40d304bffc8fbf4b7628b052b90780` |
| en-fa model | `~/avakit-data/models/tinyasr/en-fa.tzf` (gunzipped from VoxaLocal `models/en-fa.tzf.gz`) | 34,619,127 | `35464d05b0f542c898a1194fb7d5abcb99f2743760abcf4dc48934e08a0583c8` |
| Shenava model | `~/avakit-data/models/tinyasr/shenava-rizeh-v1.6.tzf` | 34,619,127 | `df181fd7664592c013d0b8346f41331be16c50ddc7ddea8c38bbc3abe9965fc1` |
| Silero VAD (used) | `~/avakit-data/models/tinyasr/silero_vad.onnx` (gunzipped from VoxaLocal `src-tauri/models/silero_vad.onnx.gz`, identical to upstream `dkaraush/tinyasr@42d8e11` `models/silero_vad.onnx.gz`) | 2,327,524 | `1a153a22f4509e292a94e67d6f9b85e8deb25b4988682b7e174c65279d8788e3` (gz sha256 `cf8770c9376f65ffb8c6667bbca0edb993d9768902b3a0200b1041bcb16adaa4`) |
| pokka-mini-q8 bundle (14 files) | `~/avakit-data/models/pokka-mini-q8/` from `https://huggingface.co/bgub/pokka/resolve/b446ce463298e0b45565b8885c6ab5d74b5e141e/pokka-mini-q8/<file>` | 161,771,241 | `model.safetensors`: `a3f068aac433298ef35342c3772db2a533eccaa56708a12475f5cb92eabb4b38`; `config.json`: `922dfef2404444a5af40c72bc019363ff2ef17d15fca06c633aff15bd985d3f5`; `tokenizer-v5.json`: `631b948cc618319785a833f1d210b2d4c4278e7a2690cc0d559578e771036b46`; `frontend-pin.json`: `a3079a793bba5eaf3c02d3e2b0283503d0d7a0dc83861bd37286e7e7d1cd40b1`; `voices/voices.json`: `59790571d77d2a0755769f8ffa9c86dd56fbc0e2f5da89b153944ced31081058`; `voices/presets/fa.safetensors`: `a833a0831d6aead58444c5a7dd1129a2ea5dec3543ac988719a14bff5df32ee4`; `assets/*`: see `docs/deps.lock.md` |

Notes on the VAD file: VoxaLocal contains two different `silero_vad.onnx.gz` files. `multi_text_refs/VoxaLocal/models/silero_vad.onnx.gz` (sha256 `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13`, 1,936,861 B) is a spox export whose tensors are named `16k/...`; the vendored tinyasr (`vad.rs`, unchanged from upstream) looks for `If_0_then_branch__Inline_0__...` names and fails with `silero_vad.onnx: weights not found (Silero VAD v5 expected)`. The `src-tauri/models/silero_vad.onnx.gz` copy has the expected names and works. Use the `src-tauri` copy for the engine.

### Commands

Audio conversion (host rule: ffmpeg -> 16 kHz mono f32):
```bash
ffmpeg -y -v error -i /home/amiram/avakit-test/stt-fa.wav -ac 1 -ar 16000 -f f32le ~/avakit-out/stt-fa-16k-mono-f32.raw
```
Output: 5,083,520 bytes = 1,270,880 samples = 79.43 s (duration computed from file length, not passed by hand).

Build:
```bash
cd /home/amiram/multi_text/spikes/stt && cargo build --release
cd /home/amiram/multi_text/spikes/tts && cargo build --release
cargo fmt --check && cargo clippy --release -- -D warnings   # both crates: exit 0
```
(Note: `vendor/tinyasr` emits one pre-existing warning `field code0 is never read` at `model.rs:1253`; `spike-stt` itself has no warnings.)

Run STT, 3 separate processes per model (each process: one load, one transcription):
```bash
/usr/bin/time -v ./spikes/stt/target/release/spike-stt \
  --model-asr ~/avakit-data/models/tinyasr/en-fa.tzf \
  --vad ~/avakit-data/models/tinyasr/silero_vad.onnx \
  --audio ~/avakit-out/stt-fa-16k-mono-f32.raw \
  --langs fa,en --beam 4 --threads 4 --out-txt ~/avakit-out/en-fa.run1.txt
# same with shenava-rizeh-v1.6.tzf; runs 1..3
```

Run TTS, 3 separate processes per sentence:
```bash
RAYON_NUM_THREADS=4 ./spikes/tts/target/release/spike-tts \
  --bundle ~/avakit-data/models/pokka-mini-q8 --lang fa --voice fa \
  --text 'سلام، این یک آزمایش ساده است. صدای من را می‌شنوید؟' \
  --out ~/avakit-out/tts-1-simple.run1.wav
```

### STT parameters (identical for both models)

- Input: 16 kHz mono f32, 1,270,880 samples, 79.4300 s.
- `langs = ["fa", "en"]`, `beam = 4`, `threads = 4` (`Models::set_threads(4)`).
- Load measured separately (`Models::load` + `set_threads`, includes file reads), processing measured separately (`Transcription::new` + iteration of all pieces).
- RTF = processing time / audio duration (processing time only).
- 3 separate processes per model; median reported.

#### Raw logs (final runs, after fmt/clippy build)

en-fa run1:
```
model_asr=/home/amiram/avakit-data/models/tinyasr/en-fa.tzf
langs=["fa", "en"]
beam=4
threads=4
samples=1270880
duration_s=79.4300
load_ms=189.17
proc_ms=3431.85
rtf=0.0432
pieces=7
words=181
os_threads_after_run=Some(4)
text=کتاب انسان خرد مند سرانجام در اختیار فارسی‌زبانان قرار می‌گیرد این کتاب بعد از ترجمه به انگلیسی در سال ۲۰۱۴ در مدت کوتاهی بهش بیش از ۳۰ زبان ترجمه شد و تا مدت‌ها در لیست پر فروش‌ترین کتاب‌ها بود که بحث‌های بسیار و احساسات عمیقی را برانگیخت و شخصیت‌هایی چون اوباما و بیل گیتس خواندن آن را به دیگران توصیه کردند اما علت این همه توجه و جنجال چیست محققین بسیاری درباره تاریخ کهن بشر مطلب نوشته‌اند و هنوز هم تحقیقات در خصوص کشف حقایق زندگی بشر کهن ادامه دارد اما دقیقا چه چیزی این اثر را از آثار مشابه متمایز می‌کند شاید بتوان ادعا کرد که تمامی تلاش‌هایی که تا کنون برای توصیف تاریخ کهن بشر صورت گرفته عمیقا ملهم از اعتقادات و باور‌های محققین اجاره بوده است و در این میان نهایت امانتداری نسبت به مقام و جایگاه محوری و والای بشر در هستی صورت گرفته است تاریخ را انسان گرایان نوشته‌اند و انسان گرایان معتقدند که انسان خرد مند ذاتی یگانه و مقدس دارد که خود اساسا متفاوت از ذات دیگر موجودات و پدیده‌هاست پس خیر الا همان
```
en-fa run2: `load_ms=185.49 proc_ms=3449.40 rtf=0.0434`; run3: `load_ms=184.67 proc_ms=3595.33 rtf=0.0453`.
Text output identical across all 3 runs (sha256 of `en-fa.run{1,2,3}.txt` = `0ee64f714412844da1fed256fda51bd72814c2392ccb5576fbea0d4651014476`).
/usr/bin/time -v peak RSS: run1 174,264 KB, run2 173,572 KB, run3 172,360 KB. Elapsed wall: 0:03.65, 0:03.66, 0:03.80.

shenava run1:
```
model_asr=/home/amiram/avakit-data/models/tinyasr/shenava-rizeh-v1.6.tzf
langs=["fa", "en"]
beam=4
threads=4
samples=1270880
duration_s=79.4300
load_ms=182.96
proc_ms=3226.02
rtf=0.0406
pieces=7
words=176
os_threads_after_run=Some(4)
text=کتاب انسان خردمند سرانجام در اختیار فارسی‌زبانان قرار می‌گیرد. این کتاب بعد از ترجمه به انگلیسی در سال ۲۰۱۴ در مدت کوتاهی بهش بیش از ۳۰ زبان ترجمه شد و تا مدت‌ها در لیست پرفروش‌ترین کتاب‌ها بود که بحث‌های بسیار و احساسات عمیقی را برانگیخت و شخصیت‌هایی چون اوباما و بیل گیتس خواندن آن را به دیگران توصیه کردند؛ اما علت این همه توجه و جنجال چیست؟ محققین بسیاری درباره تاریخ کهن بشر مطلب نوشته‌اند و هنوز هم تحقیقات در خصوص کشف حقایق زندگی بشر کهن ادامه دارد، اما دقیقا چه چیزی این اثر را از آثار مشابه متمایز می‌کند؟ شاید بتوان ادعا کرد که تمامی تلاش‌هایی که تا کنون برای توصیف تاریخ کهن بشر صورت گرفته، عمیقا ملهم از اعتقادات و باور‌های محققین اجاره بوده است و در این میان نهایت امانتداری نسبت به مقام و جایگاه محوری و والای بشر در هستی صورت گرفته است. تاریخ را انسان‌گرایان نوشته‌اند و انسان‌گرایان معتقدند که انسان خردمند ذاتی یگانه و مقدس دارد که خود اساسا متفاوت از ذات دیگر موجودات و پدیده‌هاست پس خیر علی همان
```
shenava run2: `load_ms=192.59 proc_ms=3300.56 rtf=0.0416`; run3: `load_ms=184.46 proc_ms=3276.52 rtf=0.0413`.
Text output identical across all 3 runs (sha256 of `shenava.run{1,2,3}.txt` = `5f4cf83947bf4c3c41787e97805ba1cbdccec50818c5cb7405c0d977104490cd`).
/usr/bin/time -v peak RSS: run1 176,852 KB, run2 176,200 KB, run3 177,180 KB. Elapsed wall: 0:03.44, 0:03.52, 0:03.49.

#### Median of 3 runs

| Model | load_ms median | proc_ms median | RTF median | peak RSS median |
|---|---:|---:|---:|---:|
| `en-fa.tzf` | 185.49 | 3449.40 | 0.0434 | 173,572 KB (~169 MB) |
| `shenava-rizeh-v1.6.tzf` | 184.46 | 3276.52 | 0.0413 | 176,852 KB (~173 MB) |

Result: both models transcribe the Persian WAV end to end with exit code 0. Outputs: `~/avakit-out/en-fa.run{1,2,3}.txt`, `~/avakit-out/shenava.run{1,2,3}.txt`.

### CER / WER against `txt-fa.txt`

Script: `spikes/stt/scripts/cer_wer.py`. Normalization applied identically to reference and hypothesis before comparison:
1. Unicode NFKC.
2. Arabic variants to Persian: `ي`/`ى` -> `ی`, `ك` -> `ک`, `ة` -> `ه`, `أ`/`إ`/`آ`/`ٱ` -> `ا`, `ؤ` -> `و`, `ئ` -> `ی`.
3. Remove tatweel (`U+0640`) and diacritics (`U+064B..U+0652`, `U+0670`, `U+0653..U+0655`).
4. Remove zero-width characters including ZWNJ (`U+200C`) (half-space dropped; `خردمند` and `خرد مند` stay one token vs one token with a space, see note below).
5. Persian (`۰-۹`) and Arabic-Indic (`٠-٩`) digits -> ASCII digits `0-9`.
6. All punctuation/symbols (Unicode categories `P*` and `S*`, including `. ، ؟ ؛ « » _`) -> space.
7. Collapse whitespace, trim.

CER = Levenshtein distance over normalized characters (spaces removed) / reference character count.
WER = Levenshtein distance over whitespace-separated tokens / reference token count.

| Model | Ref chars | Hyp chars | CER edits | CER | Ref words | Hyp words | WER edits | WER |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `en-fa.tzf` | 707 | 717 | 14 | 0.0198 (1.98%) | 172 | 181 | 18 | 0.1047 (10.47%) |
| `shenava-rizeh-v1.6.tzf` | 707 | 717 | 15 | 0.0212 (2.12%) | 172 | 176 | 8 | 0.0465 (4.65%) |

Raw script output:
```
en-fa:  ref_chars=707 hyp_chars=717 cer_edits=14 cer=0.0198
         ref_words=172 hyp_words=181 wer_edits=18 wer=0.1047
shenava: ref_chars=707 hyp_chars=717 cer_edits=15 cer=0.0212
         ref_words=172 hyp_words=176 wer_edits=8 wer=0.0465
```

Note on ZWNJ: the reference writes some compound words with ZWNJ and with digits as words (`سی`), while the models output spaces and digits (`۳۰`). With ZWNJ replaced by a space instead of dropped and words counted separately, the numbers are: en-fa CER 0.0198 (14 edits), WER 0.1075 (20/186); shenava CER 0.0212 (15 edits), WER 0.0753 (14/186). CER is unaffected (spaces removed). Main word-level differences (with ZWNJ dropped): en-fa splits `خردمند`->`خرد مند`, `پرفروش‌ترین`->`پر فروش‌ترین`, `این‌همه`->`این همه`, `انسان‌گرایان`->`انسان گرایان`, `به`->`بهش`, `سی`->`30`, inserts `که` and `اجاره`, `خود`, `اعلا`->`الا`; shenava: `به`->`بهش`, `سی`->`30`, inserts `که`, `اجاره`, `خود`, `اعلا`->`علی`.

### TTS (pokka-mini-q8)

- Bundle: 14 files, `pokka-mini-q8` from `bgub/pokka` rev `b446ce463298e0b45565b8885c6ab5d74b5e141e`.
- `PokkaModel::from_dir(bundle, false)` (q8 flow not re-quantized; bundle is already q8), `PokkaFrontend::from_bundle_dir(bundle)`, `frontend.encode("fa", text, None)`, `model.resolve_voice("fa", None)` (voice_frames=63), `model.synthesize_tokens(..., GenParams::default(), None)`.
- `GenParams::default()`: `temp=0.25, eos_threshold=-4.0, steps_after_eos=2, min_steps_before_eos=6, max_steps=300, chunk_frames=4, seed=470`.
- Output: 24,000 Hz mono pcm16 WAV (hand-written header, same as `pokka-cli`).
- Threads: pokka-core has no public thread-count setter. The CPU thread pool is in `rust/pokka-core/src/pool.rs` of the pinned commit: `desired_workers()` reads env var `RAYON_NUM_THREADS` first (clamped 1..=64); on Linux `detect_p_cores()` is `None` (macOS only), so with the env var set to `4` the pool has `workers = 4` (1 caller + 3 worker threads named `pokka-cpu-{id}`); without it, `available_parallelism().clamp(1, 8)` = 8 on this 16-CPU machine. All runs below were executed with `RAYON_NUM_THREADS=4`; `os_threads_after_run=Some(4)` observed in every run. The pool is only used when the default `parallel` feature is enabled (it is), and is used across the synthesis code (`pool::parallel_for` and `pool::parallel_chunks_mut` in `transformer.rs`, `vocos.rs`, `mimi.rs`, `ops.rs`). 3 separate processes per sentence; median reported.

TTS sentences and outputs:
1. Simple: `سلام، این یک آزمایش ساده است. صدای من را می‌شنوید؟` -> `/home/amiram/avakit-out/tts-1-simple.wav` (3.680 s, 88,320 samples, 176,684 bytes, sha256 `492bf5caf8adf4c3f08fb7e06d680aa84110108cd5e39db2eee175340362c115`)
2. Number/date: `این کتاب در سال ۱۳۹۳ منتشر شد و بیش از ۳۰ زبان ترجمه شده است.` -> `/home/amiram/avakit-out/tts-2-number-date.wav` (6.080 s, 145,920 samples, 291,884 bytes, sha256 `58a61522153166e22317889e9cdf09422e5682e55dd4a437b612288e458f45c1`)
3. Persian with English word: `من فایل PDF را با نرم‌افزار جدید باز کردم.` -> `/home/amiram/avakit-out/tts-3-english-word.wav` (3.520 s, 84,480 samples, 169,004 bytes, sha256 `69f428a4c16752be2c94b690822bc352f3be7521b07f3610f28a4ef468e60a30`)

All 3 runs per sentence produced byte-identical WAVs (deterministic, seed=470), so `.run1.wav` = `.run2.wav` = `.run3.wav`. All files: pcm_s16le, 24000 Hz, mono; peak 0.33/0.29/0.31, RMS 0.039/0.045/0.045, non-zero samples >99.6%.

#### TTS raw logs (run 1 of 3)

tts-1-simple run1:
```
bundle=/home/amiram/avakit-data/models/pokka-mini-q8
lang=fa
voice=fa
voice_frames=63
text=سلام، این یک آزمایش ساده است. صدای من را می‌شنوید؟
normalized=سلام، این یک آزمایش ساده است. صدای من را می‌شنوید؟
tokens=22
gen_params=temp:0.25 eos_threshold:-4 steps_after_eos:2 min_steps_before_eos:6 max_steps:300 chunk_frames:4 seed:470
rayon_num_threads_env=Some("4")
load_ms=120.53
proc_ms=293.71
samples=88320
audio_s=3.6800
rtf=0.0798
steps=46
stats_total_ms=293.71
stats_prefill_ms=42.83
stats_ttfa_ms=57.67
os_threads_after_run=Some(4)
wav=/home/amiram/avakit-out/tts-1-simple.run1.wav
```
tts-1-simple run2: `load_ms=101.57 proc_ms=319.76 audio_s=3.6800 rtf=0.0869 steps=46`; run3: `load_ms=109.11 proc_ms=318.17 rtf=0.0865 steps=46`.
peak RSS: 157,760 / 157,612 / 158,000 KB; elapsed wall 0:00.54 / 0:00.55 / 0:00.55.

tts-2-number-date run1:
```
tokens=28
gen_params=temp:0.25 eos_threshold:-4 steps_after_eos:2 min_steps_before_eos:6 max_steps:300 chunk_frames:4 seed:470
rayon_num_threads_env=Some("4")
load_ms=99.62
proc_ms=488.64
samples=145920
audio_s=6.0800
rtf=0.0804
steps=76
stats_total_ms=488.64
stats_prefill_ms=52.65
stats_ttfa_ms=73.51
os_threads_after_run=Some(4)
wav=/home/amiram/avakit-out/tts-2-number-date.run1.wav
```
tts-2-number-date run2: `load_ms=103.95 proc_ms=503.22 audio_s=6.0800 rtf=0.0828 steps=76`; run3: `load_ms=99.66 proc_ms=451.98 rtf=0.0743 steps=76`.
peak RSS: 158,380 / 158,380 / 158,508 KB; elapsed wall 0:00.79 / 0:00.80 / 0:00.75.

tts-3-english-word run1:
```
tokens=20
gen_params=temp:0.25 eos_threshold:-4 steps_after_eos:2 min_steps_before_eos:6 max_steps:300 chunk_frames:4 seed:470
rayon_num_threads_env=Some("4")
load_ms=102.36
proc_ms=302.03
samples=84480
audio_s=3.5200
rtf=0.0858
steps=44
stats_total_ms=302.02
stats_prefill_ms=41.43
stats_ttfa_ms=56.26
os_threads_after_run=Some(4)
wav=/home/amiram/avakit-out/tts-3-english-word.run1.wav
```
tts-3-english-word run2: `load_ms=100.94 proc_ms=285.75 audio_s=3.5200 rtf=0.0812 steps=44`; run3: `load_ms=101.69 proc_ms=287.37 rtf=0.0816 steps=44`.
peak RSS: 157,548 / 157,612 / 157,616 KB; elapsed wall 0:00.53 / 0:00.51 / 0:00.52.

#### TTS median of 3 runs

| Sentence | load_ms median | proc_ms median | audio_s | RTF median | peak RSS median |
|---|---:|---:|---:|---:|---:|
| 1 simple | 109.11 | 318.17 | 3.6800 | 0.0865 | 157,760 KB (~154 MB) |
| 2 number/date | 99.66 | 488.64 | 6.0800 | 0.0804 | 158,380 KB (~155 MB) |
| 3 Persian+English | 101.69 | 287.37 | 3.5200 | 0.0816 | 157,612 KB (~154 MB) |

#### Number/date reading check (independent of listening)

The three WAVs were re-transcribed with both STT models (`ffmpeg -i <wav> -ac 1 -ar 16000 -f f32le`, then `spike-stt --langs fa,en --beam 4 --threads 4`):
- tts-1-simple: en-fa: `این یک آزمایش ساده است صدای من را می‌شنوید`; shenava: `این یک آزمایش ساده است. صدای من را می‌شنوید.`
- tts-2-number-date: both: `این کتاب در سال ۱۳۹۳ منتشر شد و بیش از ۳۰ زبان ترجمه شده است` (digits `۱۳۹۳` and `۳۰` preserved as Persian digits)
- tts-3-english-word: both: `من فایل پد اف را با نرم‌افزار جدید باز کردم` (the English letters "PDF" are rendered by the TTS as the Persian-letter sounds «پد اف»; the two STT models both hear it that way).

`normalized=` printed by `spike-tts` equals the input text for all three sentences: pokka-core's normalizer (there is no Persian-specific number-to-words rule; `rust/pokka-core/src/frontend.rs::normalize` calls `crate::normalizer::normalize_text`) leaves Persian digits unchanged and the tokens are encoded literally by `encode_literal` for `fa`. Final judgment of number pronunciation and Persian voice quality needs a human listening check of the WAVs.

### How to open the WAVs from Windows

- From Windows Explorer / a player: `\\wsl.localhost\Ubuntu-24.04\home\amiram\avakit-out\tts-1-simple.wav` (and `tts-2-number-date.wav`, `tts-3-english-word.wav`).
- Or run in WSL to copy them to the Windows user folder: `cp ~/avakit-out/tts-*.wav /mnt/c/Users/Asus/` then open `C:\Users\Asus\tts-1-simple.wav`.

### Status / done criteria

- Both STT models transcribe the Persian WAV: yes (exit 0, text above, CER/WER above).
- pokka mini synthesizes Persian sentences: yes, 3 WAVs produced (quality needs user confirmation by listening).
- RTF and RAM recorded: yes (medians above, /usr/bin/time -v maximum resident set size).
- User confirms Persian TTS quality: pending (listening).

## Card 2: Denoise (DPDFNet via sherpa-onnx) and OCR (Bina 0.4 Microscopy Rust)

Date: 2026-12-25. Platform: Ubuntu 24.04.4 LTS on WSL2 (x86_64), 16 logical CPUs, 23 GiB RAM.
Rust 1.99.1, Python 3.12.3 (project venv `apps/server/.venv` with `pypdfium2 5.16.0`), ffmpeg 6.1.1.

### Downloads / local files (all outside the repo, under `~/avakit-data/`)

| Item | Path | Bytes | SHA-256 |
|---|---|---:|---|
| sherpa-onnx v2.0.4 Linux x64 static archive | `~/avakit-data/build/sherpa-onnx/sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2` | 25,417,761 | `26b2dcc7d07885bf3d0662c656bd6f8bdd24f83dad024fead68b1571aba052ed` |
| ONNX Runtime archive (ort-sys 2.0.0-rc.15) | `~/avakit-data/build/ort/x86_64-unknown-linux-gnu.tar.lzma2` | 10,744,417 | `02aac0d3b4927026292088986d7a377c657c88761b1c068be217a67b35447678` |
| `libonnxruntime.a` (extracted, raw LZMA2 tar) | `~/avakit-data/build/ort/lib/libonnxruntime.a` | 111,701,892 | `184360cecb39400bc59f98269ed179f4925bf75dd11be084604f4070edbf1493` |
| DPDFNet baseline model | `~/avakit-data/models/dpdfnet/dpdfnet_baseline.onnx` | 8,791,035 | `debaf0e8893479fca91b8b4c1eae8db195aa8980ccc9012f5809fde2b738151a` |
| Bina `reader.onnx` | `~/avakit-data/models/bina/microscopy/reader.onnx` | 32,591,463 | `59033bc388a3b02387dc23593b62bc8af0eef0e5076d309ae2ffb53381e3a512` |
| Bina `det_main.onnx` | `~/avakit-data/models/bina/microscopy/det_main.onnx` | 2,850,005 | `7e7c165543674861b21d38fe69705ad4ca651cdc068cf28ca1fbf8a93cade48b` |
| Bina `det_print.onnx` | `~/avakit-data/models/bina/microscopy/det_print.onnx` | 2,849,985 | `1dc6aea3a33db941c0cb991d9820dc81cdbd3e8807aa9ef5a4b9b60d207bd8ff` |
| Bina `vocab.json` | `~/avakit-data/models/bina/microscopy/vocab.json` | 20,007 | `d4330d46b65dca6f328fa6191bf02240c819ad83d9216bd9c78c13de895048dc` |
| Bina `vocab_bidi.json` | `~/avakit-data/models/bina/microscopy/vocab_bidi.json` | 32,861 | `a19b9213e7f2831a865182b6c18c9b44522882dc5ad9ba29ba4989c92b6ce8bb` |

Notes:
- The ORT archive is a **raw LZMA2 stream** (not xz), produced by `lzma_rust2::Lzma2Reader` (ort-artifacts `build.ts`), containing a single tar entry `libonnxruntime.a`. `xz`/`tar --lzma` cannot read it directly; it was decompressed with Python `lzma.LZMADecompressor(format=FORMAT_RAW, filters=[{"id": FILTER_LZMA2, "dict_size": 1<<26}])` then `tar`.
- `sherpa-onnx 2.0.4` and `sherpa-onnx-sys 2.0.4` crates (checksums `94bbe65b8f630a618f47a4dd3a38719059723ea11a7500cb92348f76dc491b85` and `1ee2ef90bb91b86238e1a5537c3bd054819019e4e6bb9bd0a8bb15f597348cd9`) and `ort`/`ort-sys 2.0.0-rc.15` + transitive crates were fetched from the configured crates.io mirror during the first build (authorized). Total packages in `Cargo.lock` after Card 2: 207 new entries.
- `pypdfium2 5.16.0` was installed only in `apps/server/.venv` (`python3 -m venv --system-site-packages apps/server/.venv && apps/server/.venv/bin/python -m pip install --no-deps pypdfium2==5.16.0`); nothing was installed globally.
- The verified `reader.onnx` (FP32) is used; `reader.int8.onnx` is not downloaded/copied.

### Build environment variables (no duplicate downloads)

```bash
export SHERPA_ONNX_ARCHIVE_DIR=/home/amiram/avakit-data/build/sherpa-onnx
export ORT_LIB_PATH=/home/amiram/avakit-data/build/ort/lib
cargo build --release -p engine-dpdfnet -p engine-bina
```

- `sherpa-onnx-sys 2.0.4` `build.rs` (`resolve_lib_dir` / `download_prebuilt_libs`): if `target/sherpa-onnx-prebuilt/<stem>/lib` exists it is reused; otherwise if `SHERPA_ONNX_ARCHIVE_DIR` is set it copies `<dir>/sherpa-onnx-v2.0.4-linux-x64-static-lib.tar.bz2` and **does not download**. `SHERPA_ONNX_LIB_DIR` can point directly at the extracted `lib/` directory. Verified: after the first build the archive is cached in `target/sherpa-onnx-prebuilt/` and an `--offline` rebuild succeeds.
- `ort-sys 2.0.0-rc.15` `build.rs`: `vars::SYSTEM_LIB_PATH = ["ORT_LIB_PATH", "ORT_LIB_LOCATION"]` is checked **before** the download path (`main.rs:47`). With `ORT_LIB_PATH` containing `libonnxruntime.a`, `static_link::static_link(&lib_dir)` links it statically and the build script returns; nothing is fetched from `cdn.pyke.io` and `~/.cache/ort.pyke.io` is not created (verified: directory does not exist).

### Engines created

| Engine | Path | Crate / API | Manifest |
|---|---|---|---|
| Denoise | `engines/dpdfnet/` | `sherpa-onnx = "=2.0.4"`, `OfflineSpeechDenoiser::create` + `run`, `OfflineSpeechDenoiserDpdfNetModelConfig { model, attenuation_limit_db }`, `num_threads = params.threads` (default 4), `provider = "cpu"`. Output = denoised audio (`audio_out` f32 LE, 16000 Hz) + `result` meta. | `engines/dpdfnet/engine.json`: `id=dpdfnet`, `kind=denoise`, `accepts=[{"type":"audio","rate":16000,"channels":1}]`, model `baseline` |
| OCR | `engines/bina/` | `ort = "=2.0.0-rc.15"` (features `std`, `download-binaries`, `tls-rustls`, `copy-dylibs`, `api-23`); pipeline ported from `Reza2kn/Bina-0.4-Microscopy-Rust` `src/main.rs` (CC BY-NC 4.0) with only the CLI `main` and tract engine removed, and the `Engine` trait impl added. Output = `result` `{text, lines:[{box,text,confidence,detector}], meta}`. | `engines/bina/engine.json`: `id=bina`, `kind=ocr`, `accepts=[{"type":"image"}]`, `produces=["text+boxes"]`, models `reader.onnx`, `det_main.onnx`, `det_print.onnx`, `vocab.json`, `vocab_bidi.json`, `commercial_use: false` |

Notable fixes made while integrating Bina:
- `engines/bina/src/main.rs` originally compared against upstream `main.rs`; only non-behavioral clippy fixes (`map_or`→`is_none_or`, `div_ceil`, collapsed `if`, type aliases, unused import/const removed) and removal of the `tract` engine/cfg branches.
- `apps/server/avakit/infrastructure/supervisor.py`: `exec_path.resolve()` (relative engine dirs work with `cwd=engine_dir`).
- `crates/engine-protocol/src/manifest.rs` and `apps/server/avakit/domain/engine.py`: model file names may be safe relative subpaths (e.g. `voices/voices.json`, `assets/en_gb.json.gz`), still rejecting absolute paths, `..`, `.`, backslash and `:`.

### Test inputs (generated locally, outside repo, `~/avakit-data/test-inputs/`)

- `clean-10s.wav`: first 10 s of `/home/amiram/avakit-test/stt-fa.wav` resampled to 16 kHz mono (ffmpeg).
- `noise-10s.wav`: pink noise, 10 s, 16 kHz, amplitude 0.5, seed 42 (`ffmpeg -f lavfi -i anoisesrc=color=pink:duration=10:sample_rate=16000:amplitude=0.5:seed=42`).
- `noisy-10s.wav`: `amix` of clean (weight 1) and noise (weight 0.35), 16 kHz mono.
- `ocr-test.png` (1000x320): 3 lines of Persian text rendered with Vazirmatn Regular (Pillow with Raqm, RTL): «این یک متن آزمایشی فارسی است.» / «سال ۱۴۰۴ و عدد ۳۰ را بخوانید.» / «نرم‌افزار آواز کیت آماده است.»
- `ocr-test-2page.pdf`: 2 pages with Persian text rendered via Pillow; pages rendered to PNG at 200 DPI with `pypdfium2 5.16.0` → `ocr-test-2page-p001.png`, `ocr-test-2page-p002.png` (1654x2339 each).

### Denoise results

Command used for the direct engine test (same as `test_dpdfnet_denoises_noisy_audio`):
```bash
SHERPA_ONNX_ARCHIVE_DIR=~/avakit-data/build/sherpa-onnx ORT_LIB_PATH=~/avakit-data/build/ort/lib \
  apps/server/.venv/bin/python -m pytest -q apps/server/tests/test_infrastructure/test_engines_card2.py
```
Ran via `Supervisor.load(desc, "baseline", ~/avakit-data/models/dpdfnet, {"threads": 4})` and `run_job(...)` with `noisy-10s-16k.raw` (160,000 samples, 10 s):
- status `done`, exit code 0, `audio_out` rate 16000, output samples 160,000 (same length as input 10 s)
- `result.meta = {sample_rate: 16000, input_samples: 160000, output_samples: 160000, input_rate: 16000}`
- SNR vs clean reference: **noisy 4.75 dB → denoised 9.48 dB** (+4.73 dB); correlation denoised vs clean 0.9765; RMS clean -26.55 dB, noisy -27.45 dB, denoised -29.41 dB.
- load_s 0.106, proc_s 0.536 (10 s audio processed in 0.536 s → RTF 0.0536 on this run).
- Error tests passed: non-16k input → `invalid_input`; empty audio → `invalid_input`; text input → `invalid_input`; missing model dir → `model_not_found`.
- STT on clean/noisy/denoised: both STT models heard the same Persian sentence (numbers ۲۰۱۴ intact). Full write-up in `docs/progress.md`.

### OCR results

`engine-bina` via `Supervisor.load(desc, "microscopy", ~/avakit-data/models/bina/microscopy, {"threads": 4, "reader": "reader.onnx"})`:
- `demo.png` (Bina example, 1240x620): 4 lines, detector `det_main.onnx`, 0.326 s:
  ```
  نمونه آزمایشی بینا ۰٫۴ ریزه
  این صفحه برای آزمودن نصب ساخته شده است.
  تاریخ: ۱۴۰۵/۰۸/۱۶ شماره: ۲۷۴
  خواندن متن فارسی چاپی، عددها و نشانه‌ها.
  ```
- `ocr-test.png`: 3 lines, 0.178 s: exact 3 lines including digits ۱۴۰۴ and ۳۰.
- `ocr-test-2page-p001.png` (rendered at 200 DPI by pypdfium2 from the PDF): 3 lines, 0.427 s; `p002.png`: 3 lines, 0.394 s.
- Full host flow (FastAPI `POST /api/jobs` with `engine_id=bina` and the PDF as input) in `test_ocr_2page_pdf_end_to_end`: host renders pages with `pypdfium2` (`avakit/infrastructure/audio_io.py::render_pdf_pages`, 200 DPI, names `<artifact-id>-p001.png`, ...), sends one engine job per page, aggregates `text` with `\n\n` and `lines` with a `page` field. Result `meta.page_count == 2`, 6 lines (3 per page). PASSED.
- Error tests passed: corrupt image → `invalid_input`; unsupported extension (`.bmp`) → `invalid_input`; missing file → `invalid_input`; audio input → `invalid_input`; missing models → `model_not_found`.
- Host validation: `POST /api/jobs` with audio to bina → job error `invalid_input`; text to dpdfnet → job error `invalid_input`.

### Spike runners and 3-process measurements (release build)

`spikes/denoise/run.py` and `spikes/ocr/run.py` run the release engine sidecars through the Python
Supervisor (one load + one job per process, 3 separate processes each, `/usr/bin/time -v` for peak
RSS). Load time and processing time are measured separately; RTF = processing time / audio duration.

```bash
export SHERPA_ONNX_ARCHIVE_DIR=/home/amiram/avakit-data/build/sherpa-onnx
export ORT_LIB_PATH=/home/amiram/avakit-data/build/ort/lib
/usr/bin/time -v apps/server/.venv/bin/python spikes/denoise/run.py \
  --input ~/avakit-data/test-inputs/noisy-10s.wav \
  --model-dir ~/avakit-data/models/dpdfnet --out ~/avakit-data/test-inputs/denoised-spike.run1.wav \
  --threads 4
/usr/bin/time -v apps/server/.venv/bin/python spikes/ocr/run.py \
  --input ~/avakit-data/test-inputs/ocr-test.png \
  --model-dir ~/avakit-data/models/bina/microscopy --out-dir ~/avakit-out/ocr-png --threads 4
/usr/bin/time -v apps/server/.venv/bin/python spikes/ocr/run.py \
  --input ~/avakit-data/test-inputs/ocr-test-2page.pdf \
  --model-dir ~/avakit-data/models/bina/microscopy --out-dir ~/avakit-out/ocr-pdf --threads 4
```

Raw outputs (run 1..3):
```
denoise (10 s, 160000 samples in -> 160000 samples out, 16000 Hz):
  run1: load_ms=129.37 proc_ms=833.92 rtf=0.0834 rss_kb=56288 exit=0
  run2: load_ms=108.44 proc_ms=800.31 rtf=0.0800 rss_kb=56232 exit=0
  run3: load_ms=99.87 proc_ms=672.11 rtf=0.0672 rss_kb=56160 exit=0
  rms_in_db=-27.45 rms_out_db=-29.41 (all runs)
ocr PNG (ocr-test.png, 1000x320, 3 lines):
  run1: load_ms=235.10 proc_ms=211.76 rss_kb=216148 exit=0
  run2: load_ms=357.68 proc_ms=183.71 rss_kb=216116 exit=0
  run3: load_ms=245.46 proc_ms=212.66 rss_kb=216532 exit=0
  statuses=[done], line_counts=[3]
ocr 2-page PDF (pypdfium2 200 DPI + Bina per page, 3+3 lines):
  run1: load_ms=217.85 proc_ms=939.15 rss_kb=462836 exit=0
  run2: load_ms=254.71 proc_ms=916.06 rss_kb=462228 exit=0
  run3: load_ms=250.46 proc_ms=935.37 rss_kb=463072 exit=0
  statuses=[done,done], line_counts=[3,3]
```

Median of 3 processes:
| Task | load_ms median | proc_ms median | RTF median | peak RSS median |
|---|---:|---:|---:|---:|
| Denoise 10 s WAV (dpdfnet baseline, 4 threads) | 108.44 | 800.31 | 0.0800 | 56,232 KB (~55 MB) |
| OCR PNG (bina microscopy, reader.onnx, 4 threads) | 245.46 | 211.76 | — | 216,148 KB (~211 MB) |
| OCR 2-page PDF (200 DPI render + 2 engine jobs) | 250.46 | 935.37 | — | 462,836 KB (~452 MB) |

OCR output text (`~/avakit-out/ocr-pdf/ocr-test-2page.txt`):
```
صفحه اول سند آزمایشی
کتاب انسان خردمند در سال ۱۳۹۳ منتشر شد.
این صفحه با نرم‌افزار آواز کیت خوانده می‌شود.

صفحه دوم سند آزمایشی
تبدیل گفتار به متن و تصویر به متن آفلاین است.
شماره تماس: ۱۲۳۴۵۶۷۸۹
```

### Verification commands and actual outputs

Root-level `cargo`/`pytest`/`npm`:
```
$ cargo fmt --check
exit=0
$ cargo clippy --workspace --offline --all-targets -- -D warnings
Finished `dev` profile [optimized] target(s) in 0.31s
exit=0
$ cargo test --workspace --offline
(engine-protocol 22 tests, engine-sdk 5 unit + 13 integration, fa-text 42, tinyasr 14 + 1 doc; all ok)
exit=0
$ ORT_LIB_PATH=~/avakit-data/build/ort/lib SHERPA_ONNX_ARCHIVE_DIR=~/avakit-data/build/sherpa-onnx \
    apps/server/.venv/bin/python -m pytest -q
86 passed in 45.09s
exit=0
```
- `python3 -m pytest` (system Python, without pypdfium2): `79 passed, 7 skipped` — the 7 skipped tests are the pypdfium2-dependent AudioIO/Card2 tests; with the project venv (`apps/server/.venv/bin/python -m pytest -q`): `86 passed`.
- `npm run lint && npm run build` is not possible yet: `apps/web/package.json` does not exist (Card 3 / frontend not started) and npm packages are not cached (download needed).
