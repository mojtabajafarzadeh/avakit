#!/usr/bin/env python3
"""Compute CER and WER of STT output against a reference text.

Normalization applied identically to reference and hypothesis before comparison:
  1. Unicode NFKC.
  2. Arabic variants -> Persian: ي/ى -> ی, ك -> ک, ة -> ه, ٱ/أ/إ/آ -> ا, ؤ -> و, ئ -> ی.
  3. Remove tatweel (U+0640) and all diacritics / harakat (U+064B..U+0652, U+0670, U+0653..U+0655).
  4. ZWNJ (U+200C) and all zero-width characters (U+200B..U+200F, U+FEFF) removed
     (half-space is dropped, so "خردمند/خرد مند" and "پرفروش/پر فروش" compare as one token).
  5. Persian and Arabic-Indic digits both mapped to ASCII digits 0-9.
  6. All punctuation and symbols (Unicode category P* and S*), including «» _ . ، ؛ ؟ etc.,
     replaced by a space.
  7. Whitespace collapsed to single spaces, trimmed.
CER = edit distance over characters of the normalized strings / length of reference characters.
WER = edit distance over whitespace-separated tokens / number of reference tokens.
"""
import sys, unicodedata

DIGITS = {
    **{chr(0x06F0 + i): str(i) for i in range(10)},  # Persian ۰-۹
    **{chr(0x0660 + i): str(i) for i in range(10)},  # Arabic-Indic ٠-٩
}
CHAR_MAP = {
    "\u064A": "\u06CC",  # ي -> ی
    "\u0649": "\u06CC",  # ى -> ی
    "\u0643": "\u06A9",  # ك -> ک
    "\u0629": "\u0647",  # ة -> ه
    "\u0623": "\u0627",  # أ -> ا
    "\u0625": "\u0627",  # إ -> ا
    "\u0622": "\u0627",  # آ -> ا
    "\u0671": "\u0627",  # ٱ -> ا
    "\u0624": "\u0648",  # ؤ -> و
    "\u0626": "\u06CC",  # ئ -> ی
}
STRIP_ZERO_WIDTH = {0x200B, 0x200C, 0x200D, 0x200E, 0x200F, 0xFEFF}
DIACRITICS = set(range(0x064B, 0x0653)) | {0x0670, 0x0653, 0x0654, 0x0655, 0x0640}


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    out = []
    for ch in text:
        cp = ord(ch)
        if cp in STRIP_ZERO_WIDTH or cp in DIACRITICS:
            continue
        ch = CHAR_MAP.get(ch, ch)
        ch = DIGITS.get(ch, ch)
        cat = unicodedata.category(ch)
        if cat.startswith("P") or cat.startswith("S"):
            out.append(" ")
        else:
            out.append(ch)
    return " ".join("".join(out).split())


def edit_distance(a, b) -> int:
    # Levenshtein distance
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def main():
    ref_path, hyp_path = sys.argv[1], sys.argv[2]
    ref = open(ref_path, encoding="utf-8").read()
    hyp = open(hyp_path, encoding="utf-8").read()
    rn, hn = normalize(ref), normalize(hyp)
    ref_chars, hyp_chars = rn.replace(" ", ""), hn.replace(" ", "")
    ref_words, hyp_words = rn.split(), hn.split()
    cer_d = edit_distance(ref_chars, hyp_chars)
    wer_d = edit_distance(ref_words, hyp_words)
    print(f"ref_chars={len(ref_chars)} hyp_chars={len(hyp_chars)} cer_edits={cer_d} cer={cer_d/len(ref_chars):.4f}")
    print(f"ref_words={len(ref_words)} hyp_words={len(hyp_words)} wer_edits={wer_d} wer={wer_d/len(ref_words):.4f}")
    print("normalized_ref=" + rn)
    print("normalized_hyp=" + hn)


if __name__ == "__main__":
    main()
