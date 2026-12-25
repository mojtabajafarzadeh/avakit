# Progress log

## Card 1: Spike STT و TTS روی Linux/WSL

Commit: `b2cf75b` — `card-01: STT and TTS spikes on Linux/WSL`

### دستورهای تأیید و خروجی واقعی

محیط: Ubuntu 24.04.4 LTS روی WSL2 (x86_64)، 16 CPU منطقی، 23 GiB RAM، cargo/rustc 1.99.1، ffmpeg 6.1.1.
ریپو هنوز workspace ریشه‌ای (`Cargo.toml`)، بسته‌های Python (`pytest.ini`/`pyproject.toml`) و فرانت (`package.json`) ندارد؛ دستورهای تأیید روی crateهای `spikes/stt` و `spikes/tts` اجرا شدند.

`spikes/stt`:
```
$ cd /home/amiram/multi_text/spikes/stt
$ cargo fmt --check
exit=0
$ cargo clippy --release -- -D warnings
warning: field `code0` is never read
    --> vendor/tinyasr/src/model.rs:1253:9
...
warning: `tinyasr` (lib) generated 1 warning
    Finished `release` profile [optimized] target(s) in 0.04s
exit=0
```
هشدار `code0` از کد خود vendorشده tinyasr است (تغییری در آن داده نشد).

`spikes/tts`:
```
$ cd /home/amiram/multi_text/spikes/tts
$ cargo fmt --check
exit=0
$ cargo clippy --release -- -D warnings
    Finished `release` profile [optimized] target(s) in 0.08s
exit=0
```

`cargo test --workspace`، `python3 -m pytest` و `npm run lint && npm run build` هنوز فایل ریشه‌ای ندارند (در کارت‌های بعدی اضافه می‌شوند).

### اندازه‌گیری‌های کلیدی (میانه ۳ پروسه جدا، build release)

STT با `--langs fa,en --beam 4 --threads 4` روی صوت 16 kHz مونو f32 (1,270,880 نمونه، 79.43 s):

| مدل | load_ms | proc_ms | RTF | پیک RSS | CER | WER |
|---|---:|---:|---:|---:|---:|---:|
| `en-fa.tzf` | 185.49 | 3449.40 | 0.0434 | 173,572 KB | 0.0198 | 0.1047 |
| `shenava-rizeh-v1.6.tzf` | 184.46 | 3276.52 | 0.0413 | 176,852 KB | 0.0212 | 0.0465 |

TTS با pokka-mini-q8 و `RAYON_NUM_THREADS=4`:

| جمله | load_ms | proc_ms | audio_s | RTF | پیک RSS | خروجی |
|---|---:|---:|---:|---:|---:|---|
| ساده | 109.11 | 318.17 | 3.68 | 0.0865 | 157,760 KB | `~/avakit-out/tts-1-simple.wav` |
| عدد و تاریخ | 99.66 | 488.64 | 6.08 | 0.0804 | 158,380 KB | `~/avakit-out/tts-2-number-date.wav` |
| کلمه انگلیسی | 101.69 | 287.37 | 3.52 | 0.0816 | 157,612 KB | `~/avakit-out/tts-3-english-word.wav` |

جزئیات کامل (لاگ خام همه اجراها، رونویسی خام، قواعد نرمال‌سازی و خروجی اسکریپت CER/WER، هش فایل مدل‌ها) در `docs/spikes.md`.

### نتیجه وضعیت
- تعریف انجام‌شدن کارت 1: هر دو مدل STT صوت فارسی را متن کردند (exit 0)؛ pokka mini سه جمله فارسی ساخت؛ RTF و RAM ثبت شد.
- در انتظار: تأیید شنیداری کیفیت فارسی TTS توسط کاربر.
- کارت 2 هنوز شروع نشده است.
