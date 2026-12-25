# وابستگی‌ها، نسخه‌ها، commitها و هش‌ها

تاریخ بررسی: 2026-12-25. همه URLها به commit pin شده‌اند (نه `main`).

## ۱. ریپوهای مرجع (سورس)

| جزء | مخزن | commit/branch | لایسنس |
|---|---|---|---|
| VoxaLocal | https://github.com/amirrezamortazavifard/VoxaLocal | `main` = `8d642644def2aa88ed47908db3bb71163f25b207` (2026-12-14) | GPL-3.0-or-later (فایل LICENSE متن GPLv3؛ GitHub API: GPL-3.0) |
| tinyasr (upstream پایه vendor) | https://github.com/dkaraush/tinyasr | commit `42d8e11e13653f73c99978521de1c5dd145d0332` (2026-11-22) — نسخه vendorشده در VoxaLocal با پچ‌های محلی (اینجا 003) | GPL-3.0-or-later |
| pokka | https://github.com/bgub/pokka | `main` = `13eb32dabc2c258e466e2f7f9c36a4fe9d13f4f0` (2026-12-23) | Apache-2.0 (`rust/pokka-core/Cargo.toml`)، Mimi: CC-BY-4.0 |
| fast-dpdfnet | https://github.com/suyash-singh101/fast-dpdfnet | `main` = `87b4d587038bf1c64cc5473da5c1af39cd970329` (2026-12-10) | Apache-2.0 |
| DPDFNet (Ceva) | https://github.com/ceva-ip/DPDFNet | `main` = `9bd9844a227bb6aa57e55588d8d0e961fcff1c46` (2026-09-09) | Apache-2.0 |
| pdfium-binaries | https://github.com/bblanchon/pdfium-binaries | `master` = `1534a5845fe94615e981afcc3eb3bc1663c89c80` (2026-12-23)؛ release `chromium/8230` | MIT (wrapper)؛ PDFium و کتابخانه‌های همراه در پوشه `licenses/` |

## ۲. مدل‌ها و فایل‌های باینری

### STT (tinyasr / VoxaLocal commit `8d642644`)

| فایل | حجم (بایت) | SHA-256 | URL (commit-pinned) |
|---|---:|---|---|
| `en-fa.tzf.gz` | 30,111,631 | `026ec5da9f9eede7619f2c18e1fe2766a389dd6368f998572d2edc7cb9e36411` | https://raw.githubusercontent.com/amirrezamortazavifard/VoxaLocal/8d642644def2aa88ed47908db3bb71163f25b207/models/en-fa.tzf.gz |
| `en-fa.tzf` (پس از gunzip) | 34,619,127 | `35464d05b0f542c898a1194fb7d5abcb99f2743760abcf4dc48934e08a0583c8` | — (باز شده از بالا؛ magic `TZF3`) |
| `silero_vad.onnx.gz` | 1,936,861 | `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13` | https://raw.githubusercontent.com/amirrezamortazavifard/VoxaLocal/8d642644def2aa88ed47908db3bb71163f25b207/models/silero_vad.onnx.gz |
| `silero_vad.onnx` (پس از gunzip) | 2,204,103 | `f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31` | — |
| `shenava-rizeh-v1.6.tzf` | 34,619,127 | `df181fd7664592c013d0b8346f41331be16c50ddc7ddea8c38bbc3abe9965fc1` | https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6/resolve/ba40e475ebb59484ef5ffbfdd7cb030848525e34/shenava-rizeh-v1.6.tzf (sha HF: `ba40e475ebb59484ef5ffbfdd7cb030848525e34`) — یا https://raw.githubusercontent.com/amirrezamortazavifard/VoxaLocal/8d642644def2aa88ed47908db3bb71163f25b207/models/shenava-rizeh-v1.6.tzf |
| `silero_vad.onnx` نسخه HF Shenava | 2,204,103 | `f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31` | https://huggingface.co/Reza2kn/Shenava-Rizeh-v1.6/resolve/ba40e475ebb59484ef5ffbfdd7cb030848525e34/silero_vad.onnx |

نکته: حجم `en-fa.tzf` بازشده دقیقاً همان 34,619,127 بایت PLAN است. hash فایل gz با git blob در `dkaraush/tinyasr` (`7e05ada18689b74815f301c02157c898bbd855a5`) یکی است.

### TTS (pokka HF `bgub/pokka`, revision `b446ce463298e0b45565b8885c6ab5d74b5e141e`)

پیش‌فرض: `pokka-mini-q8`. مسیر URL: `https://huggingface.co/bgub/pokka/resolve/b446ce463298e0b45565b8885c6ab5d74b5e141e/<path>`

| فایل | حجم (بایت) | SHA-256 (LFS) |
|---|---:|---|
| `pokka-mini-q8/model.safetensors` | 151,480,484 | `a3f068aac433298ef35342c3772db2a533eccaa56708a12475f5cb92eabb4b38` |
| `pokka-mini-q8/config.json` | 1,687 | `922dfef2404444a5af40c72bc019363ff2ef17d15fca06c633aff15bd985d3f5` (هش کل فایل محاسبه شد) |
| `pokka-mini-q8/tokenizer-v5.json` | 961,201 | `631b948cc618319785a833f1d210b2d4c4278e7a2690cc0d559578e771036b46` |
| `pokka-mini-q8/frontend-pin.json` | 22,034 | `a3079a793bba5eaf3c02d3e2b0283503d0d7a0dc83861bd37286e7e7d1cd40b1` |
| `pokka-mini-q8/assets/en_gb.json.gz` | 1,425,942 | `d428710d59953a0025471750112ba8c60f2e9c355d6127cc3341d49097242a55` |
| `pokka-mini-q8/assets/en_pos.bin.gz` | 1,289,314 | `27a7d8252ec54e0d1606bc749c2bb6ca30bd135a6b5ca90b1f0f3fdc8dd636e0` |
| `pokka-mini-q8/assets/en_us.json.gz` | 1,347,651 | `321b89f9cb51f374bee52c06d29a12af8bace6319266568d37c61185163f99b0` |
| `pokka-mini-q8/assets/fr_ipa.json.gz` | 1,087,353 | `48d90776a0cbcf27e947a4a48f24c73117ae3a2aba37d53ea1568740a9e3dae9` |
| `pokka-mini-q8/assets/ru_stress.json.gz` | 2,319,790 | `c90d5eb5144d828b1ba92b423ead39d18c765eef3060e3345f5afb5688539901` |
| `pokka-mini-q8/assets/zh_phrases.json.gz` | 1,803,247 | `b96fcd897a3e9c58260b51afbac017f6c9994fb1e1851205fc45f6a199a97837` |
| `pokka-mini-q8/voices/presets/fa.safetensors` | 8,568 | `a833a0831d6aead58444c5a7dd1129a2ea5dec3543ac988719a14bff5df32ee4` |
| `pokka-mini-q8/voices/voices.json` | 19,620 | `59790571d77d2a0755769f8ffa9c86dd56fbc0e2f5da89b153944ced31081058` |
| (کل `pokka-mini-q8/`: ۳۰ صوت preset + assets + model) | ~162 MB | — |
| `pokka-q8/model.safetensors` | 486,576,568 | `ab8ede4792d1efb9ac0d91825737ed9ae44c7ffdb93ef98463a57afc1f11b514` |
| `pokka-q8/config.json` | 1,683 | `fdae4ba6ff648fcf19ab3fa12643a368f14ce7aa0cdfb2a7eecb14850301c23f` |
| `pokka-q8/tokenizer-v5.json` | 961,201 | `631b948cc618319785a833f1d210b2d4c4278e7a2690cc0d559578e771036b46` |
| `pokka-q8/frontend-pin.json` | 22,034 | `a3079a793bba5eaf3c02d3e2b0283503d0d7a0dc83861bd37286e7e7d1cd40b1` |
| `pokka-q8/voices/presets/fa.safetensors` | 8,568 | `a833a0831d6aead58444c5a7dd1129a2ea5dec3543ac988719a14bff5df32ee4` |
| `pokka-q8/voices/voices.json` | 25,971 | `615dabde306764eafbd84afba8a6a74f51e4f7ad661e0b83fb7453d7155beb7d` (`default_by_lang.fa = "fa"`) |

SHA-256 کامل همه فایل‌های pokka-q8/pokka-mini-q8 از طریق Hugging Face tree API در دسترس است؛ فقط فایل‌های اصلی در این جدول آمده. `voices/voices.json` نسخه `pokka-1.0-studio-cast`، ۴۰ صوت (۳۰ برای mini)، صوت فارسی: «Persian — Female (Mana-TTS)» لایسنس CC0-1.0.

### Denoise (DPDFNet)

| فایل | حجم (بایت) | SHA-256 | URL |
|---|---:|---|---|
| `onnx/baseline.onnx` (Ceva-IP HF) | 8,722,707 | `371d26182aff0e1e0d31354e24c81f79cd57458f5a7dd003fc10a7ebf64255e0` | https://huggingface.co/Ceva-IP/DPDFNet/resolve/dd6818d00f50c836fed43a6243ebe49116de5964/onnx/baseline.onnx (sha HF: `dd6818d00f50c836fed43a6243ebe49116de5964`) |
| `dpdfnet_baseline.onnx` (sherpa-onnx release) | 8,791,035 | `debaf0e8893479fca91b8b4c1eae8db195aa8980ccc9012f5809fde2b738151a` | https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/dpdfnet_baseline.onnx |
| خروجی `fast-dpdfnet optimize --mode t1 --model baseline`: `baseline_t1_fp32.onnx` و `baseline_t1_qint8.onnx` | بعد از ساخت (README: ~۸٫۳MB و ~۲٫۸MB) | بعد از اجرای کارت ۲ ثبت شود | تولید محلی |

- `dpdfnet_baseline.onnx` sherpa-onnx metadata: `model_type=dpdfnet`, `version=1`, `profile=dpdfnet_16khz`, `sample_rate=16000`, `n_fft=320`, `hop_length=160`, `window_length=320`, `window_type=vorbis`, `normalized=0`, `center=1`, `pad_mode=reflect`, `freq_bins=161`, `erb_bins=32`, `spec_bins=96`, `state_size=38256`, `erb_norm_state_size=32`, `spec_norm_state_size=96`.
- `checksum.txt` در همان release فقط برای gtcrn_simple، inp_16k.wav و speech_with_noise.wav است؛ sha256 `dpdfnet_baseline.onnx` بالا از دانلود مستقیم محاسبه شده. (این دانلود در مرحله ۰/۱ فقط برای بررسی و با اجازه شما انجام شد.)

### OCR (Bina HF `Reza2kn/Bina-0.4-Microscopy-Rust`, revision `126d4cc09035b60b204cdb08fa1e68588fa36b8e`)

URL پایه: `https://huggingface.co/Reza2kn/Bina-0.4-Microscopy-Rust/resolve/126d4cc09035b60b204cdb08fa1e68588fa36b8e/`

| فایل | حجم (بایت) | SHA-256 |
|---|---:|---|
| `models/reader.onnx` | 32,591,463 | `59033bc388a3b02387dc23593b62bc8af0eef0e5076d309ae2ffb53381e3a512` |
| `models/reader.int8.onnx` | 8,912,732 | `6f63a4f371541961c46afe32a7887ff73d173458187eca2971bfd80a06c308e2` |
| `models/det_main.onnx` | 2,850,005 | `7e7c165543674861b21d38fe69705ad4ca651cdc068cf28ca1fbf8a93cade48b` |
| `models/det_print.onnx` | 2,849,985 | `1dc6aea3a33db941c0cb991d9820dc81cdbd3e8807aa9ef5a4b9b60d207bd8ff` |
| `models/vocab.json` | 20,007 | `d4330d46b65dca6f328fa6191bf02240c819ad83d9216bd9c78c13de895048dc` |
| `models/vocab_bidi.json` | 32,861 | `a19b9213e7f2831a865182b6c18c9b44522882dc5ad9ba29ba4989c92b6ce8bb` |
| `src/main.rs` | 30,824 | — |
| `Cargo.toml` | 983 | — |
| `bin/bina-microscopy-linux-x86_64` | 31,908,016 | `96816a256eb330aa193e57afd8170e53d0b8b027d9cabc313edfe6d9b7c6a222` (مرجع، ویندوز استفاده نمی‌کند) |
| `examples/demo.png` | 41,660 | — |

### PDFium (`bblanchon/pdfium-binaries` release `chromium/8230`، بدون V8)

| فایل | حجم (بایت) | SHA-256 | URL |
|---|---:|---|---|
| `pdfium-win-x64.tgz` | 4,169,186 | `87e9e231c61305fb571cd18e2fa19f9d95a2f3604bd2214a82153da9bfaebdfa` | https://github.com/bblanchon/pdfium-binaries/releases/download/chromium/8230/pdfium-win-x64.tgz |
| `pdfium-v8-win-x64.tgz` (استفاده نمی‌شود) | 13,562,083 | `f84314f2dfd8bd25bdf7a1ce52a58728baf392526088b214a285adee386a19a0` | .../pdfium-v8-win-x64.tgz |

بسته `pdfium-win-x64.tgz` شامل `bin/pdfium.dll`، `lib/pdfium.dll.lib`، `include/fpdf*.h`، `LICENSE` و پوشه `licenses/*.txt` (مثلاً `lcms.txt`, `abseil.txt`, `dragonbox-Boost.txt`, `simdutf.txt` و غیره) است؛ این پوشه `licenses/` باید در notices برنامه بیاید.

## ۳. کتابخانه‌های Rust (نسخه‌های نقل‌شده از VoxaLocal `Cargo.lock` و crates.io)

| crate | نسخه | لایسنس | مخزن |
|---|---|---|---|
| `tinyasr` | 0.1.0 (vendor VoxaLocal commit `8d642644`، بر پایه `42d8e11`) | GPL-3.0-or-later | https://github.com/dkaraush/tinyasr |
| `pokka-core` | 1.0.5 (git commit `13eb32da...`) | Apache-2.0 | https://github.com/bgub/pokka |
| `sherpa-onnx` | 2.0.4 (VoxaLocal: 2.0.3) | Apache-2.0 | https://github.com/k2-fsa/sherpa-onnx |
| `sherpa-onnx-sys` | 2.0.4 (پایین‌دست: `v2.0.4` release `sherpa-onnx-v2.0.4-win-x64-static-MT-Release-lib.tar.bz2`, 130,405,260 بایت) | Apache-2.0 | https://github.com/k2-fsa/sherpa-onnx |
| `ort` | `=2.0.0-rc.15` | Apache-2.0 یا MIT (بررسی در کارت ۱۶) | https://github.com/pykeio/ort |
| `rubato` | 0.16.2 (LATEST 5.1.1) | MIT OR Apache-2.0 | https://github.com/HEnquist/rubato |
| `cpal` | 0.15.3 (LATEST 0.18.2) | Apache-2.0 | https://github.com/RustAudio/cpal |
| `symphonia` | 0.5.5 (LATEST 0.6.1) | MPL-2.0 | https://github.com/pdeljanov/Symphonia |
| `opus` | 0.4.0 | — (بررسی در کارت ۹) | https://github.com/SpaceManiac/opus-rs |
| `rusqlite` | 0.32.1 (LATEST 0.44.0) | MIT | https://github.com/rusqlite/rusqlite |
| `pdfium-render` | 0.9.8 | MIT OR Apache-2.0 | https://github.com/ajrcarey/pdfium-render |
| `tauri` | 2.12.7 | Apache-2.0 / MIT | https://github.com/tauri-apps/tauri |
| `tauri-plugin-global-shortcut` | 2.4.1 | Apache-2.0 / MIT | Tauri |
| `flate2` | 1.1.11 | MIT OR Apache-2.0 | https://github.com/rust-lang/flate2-rs |
| `serde_json` | 1.0.154 | MIT OR Apache-2.0 | https://github.com/serde-rs/json |
| `crossbeam-channel` | 0.5.17 | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam |
| `parking_lot` | 0.12.5 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| `chrono` | 0.4.45 | MIT OR Apache-2.0 | https://github.com/chronotope/chrono |
| `uuid` | 1.29.3 | Apache-2.0 OR MIT | https://github.com/uuid-rs/uuid |
| `log` | 0.4.35 | MIT OR Apache-2.0 | https://github.com/rust-lang/log |
| `env_logger` | 0.11.12 | MIT OR Apache-2.0 | https://github.com/rust-lang/log |

## ۴. frontend (از VoxaLocal `package.json`)

| بسته | نسخه | لایسنس |
|---|---|---|
| `react` / `react-dom` | ^18.3.1 | MIT |
| `@tauri-apps/api` | ^2.2.0 | Apache-2.0 OR MIT |
| `lucide-react` | ^0.468.0 | ISC |
| `tailwindcss` | ^3.4.16 | MIT |
| `typescript` | ^5.6.3 | Apache-2.0 |
| `vite` | ^6.0.1 | MIT |

## ۵. محیط اجرای بررسی
- این بررسی روی Linux WSL2 انجام شد؛ `cargo` و `node` در این محیط نصب نبودند، پس هیچ build/test اجرا نشد.
- ابزارهای موجود: `git 2.43.0`, `curl 8.5.0`, `gh 2.106.1`, `python3`.
- Hugging Face در این محیط فقط از طریق IPv4 در دسترس بود (IPv6 timeout)؛ این محدودیت محیط است و در کد hardcode نمی‌شود.
