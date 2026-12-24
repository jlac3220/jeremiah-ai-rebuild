"""Read KJV chapters aloud, free, and note the second each verse starts.

Kokoro-82M (Apache-2.0) runs on this machine: nothing is paid per chapter and no
service can switch it off (owner, Dec 23 2026: "Any way to get that for free?").
Each verse is read on its own from the app's own KJV text, so the light-up is exact
and no word can be skipped.

  pip install kokoro-onnx soundfile
  python scripts/make-bible-audio.py MODEL_DIR John 3 [4 5 ...]

MODEL_DIR holds kokoro-v1.0.onnx and voices-v1.0.bin (github.com/thewh1teagle/
kokoro-onnx, release model-files-v1.0). It reads at about normal speaking speed.
"""
import glob, json, os, re, subprocess, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

VOICE, SPEED = 'am_michael', 0.9
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'bible-audio')
# How the King James is read (owner, Dec 23 2026: "He doesn't pronounce old English
# correct sometimes"): old verbs from their root, names, and words like "saith".
SAY = json.load(open(os.path.join(HERE, 'kjv-pronunciation.json')))
WORD = re.compile(r"[A-Za-z\u00e6\u00c6]+")
# "Blessed are the meek" has two beats; "he blessed them" has one.
def blessed(text, m):
    after = text[m.end():].lstrip().split(' ')[0].strip(',.;:').lower()
    adjective = m.group()[0].isupper() or (after not in ('him', 'them', 'me', 'thee', 'us', 'her', 'it', 'god', 'abraham', 'isaac', 'jacob', 'joseph', 'his', 'and', 'the') )
    return ('blˈɛsᵻd', 'blˈɛst') if m.group().lower() == 'blessed' else ('kˈɜːsᵻd', 'kˈɜːst'), adjective
def phonemes(k, text):
    out, at, held = [], 0, None
    for m in WORD.finditer(text):
        w = m.group().lower(); p = SAY.get(w)
        if w in ('blessed', 'cursed'):
            (two, one), adj = blessed(text, m); p = two if adj else one
        if not p: continue
        if text[at:m.start()].strip(): out.append(k.tokenizer.phonemize(text[at:m.start()], 'en-us').strip())
        out.append(p); at = m.end()
    if text[at:].strip(): out.append(k.tokenizer.phonemize(text[at:], 'en-us').strip())
    s = ' '.join(x for x in out if x)
    return re.sub(r"\s+([,.;:!?'\u2019)])", r'\1', s)

def spoken(t):
    t = re.sub(r'\{[^}]*:[^}]*\}', '', t)          # margin notes
    t = re.sub(r'[{}\[\]\u00b6#]', '', t)
    t = re.sub(r"\b[A-Z]{2,}(?:['\u2019]S)?\b", lambda m: m.group().capitalize(), t)  # LORD is a word, not letters
    for a, b in (('shew', 'show'), ('Shew', 'Show')): t = re.sub(r'\b' + a, b, t)  # as the KJV is read
    return re.sub(r'\s+', ' ', t).strip()

def trim(s, level=0.004):
    loud = np.flatnonzero(np.abs(s) > level)
    return s[max(0, loud[0] - 600):loud[-1] + 1800] if len(loud) else s

def main(models, name, chapters):
    book = next(b for f in sorted(glob.glob(os.path.join(HERE, '..', 'public', 'bible', 'chunk-*.json'))) for b in json.load(open(f)) if b['name'] == name)
    k = Kokoro(os.path.join(models, 'kokoro-v1.0.onnx'), os.path.join(models, 'voices-v1.0.bin'))
    index_path = os.path.join(OUT, 'index.json')
    for ch in chapters:
        parts, starts, at = [], [], 0.3
        parts.append(np.zeros(int(24000 * at), 'float32'))
        for verse in book['chapters'][ch - 1]:
            text = spoken(verse)
            s, sr = k.create(phonemes(k, text), voice=VOICE, speed=SPEED, is_phonemes=True)
            # A verse that stops mid-sentence leads on; a finished one gets a breath.
            gap = .62 if re.search(r'[.?!][\u2019\')]*$', text) else .3 if text[-1:] in ':;' else .16
            s = np.concatenate([trim(s), np.zeros(int(sr * gap), 'float32')])
            starts.append(round(at, 2)); at += len(s) / sr; parts.append(s)
        folder = os.path.join(OUT, name.replace(' ', '')); os.makedirs(folder, exist_ok=True)
        wav = os.path.join(folder, f'{ch}.wav'); sf.write(wav, np.concatenate(parts), 24000)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', 'loudnorm=I=-18:TP=-2', '-ar', '24000', '-ac', '1', '-c:a', 'aac', '-b:a', '40k', '-movflags', '+faststart', wav[:-3] + 'm4a'], check=True)
        os.remove(wav)
        index = json.load(open(index_path)) if os.path.exists(index_path) else {}
        index.setdefault(name, {})[str(ch)] = starts + [round(at, 2)]
        json.dump(index, open(index_path, 'w'), separators=(',', ':'))
        print(name, ch, len(starts), 'verses', round(at), 's', flush=True)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], [int(c) for c in sys.argv[3:]])
