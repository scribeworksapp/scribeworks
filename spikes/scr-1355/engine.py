"""A speech model in another sherpa-onnx release, in its own process and venv: the `engine` setting.

sherpa-onnx 1.12.35, the app's, works out the variance of Parakeet's features as mean of squares minus squared mean in
32-bit floats. When a band hardly varies that loses all precision, the band's values blow up, and the int8 encoder returns
nothing. 1.13.5 works it out from centred values (sherpa-onnx PR 3857). Only NeMo models use that code.

Run as a program it is the worker: samples in on stdin, one JSON line out for each phrase.
"""
import json, struct, subprocess, sys
from pathlib import Path

import numpy as np

from common import RUN

TODAY = "1.12.35"
VENVS = {TODAY: ".venv", "1.13.5": ".venv1135"}


class Worker:
    def __init__(self, engine, model, language, weights="int8"):
        python = RUN / VENVS[engine] / "bin/python"
        self.process = subprocess.Popen([python, Path(__file__).resolve(), engine, model, language, weights], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def decode(self, x) -> dict:
        x = np.ascontiguousarray(x, np.float32)
        self.process.stdin.write(struct.pack("<q", len(x)) + x.tobytes())
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError(f"the other engine's process ended: {self.process.wait()}")
        return json.loads(line)

    def close(self):
        self.process.stdin.close()
        self.process.wait()


def main(engine, model, language, weights):
    import os

    import sherpa_onnx
    from decoder import decode
    from models import FLOAT, load_speech
    if sherpa_onnx.__version__ != engine:
        sys.exit(f"this venv has sherpa-onnx {sherpa_onnx.__version__}, not {engine}")
    if weights == "float":
        os.chdir(FLOAT)  # the encoder's weights are in a second file, looked for in the working folder
    recognizer, read = load_speech(model, language, weights=weights), sys.stdin.buffer
    while size := read.read(8):
        x = np.frombuffer(read.read(4 * struct.unpack("<q", size)[0]), np.float32)
        print(json.dumps(decode(recognizer, model, x), ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
