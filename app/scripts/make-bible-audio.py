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

VOICE, SPEED, GAP = 'am_michael', 0.92, 0.42
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'bible-audio')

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
            s, sr = k.create(spoken(verse), voice=VOICE, speed=SPEED, lang='en-us')
            s = np.concatenate([trim(s), np.zeros(int(sr * GAP), 'float32')])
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
