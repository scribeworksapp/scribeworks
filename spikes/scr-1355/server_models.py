"""SCR-1570: the server's local speech models (K1's files), fetched from pinned Hugging Face revisions and checked by sha256.

    python server_models.py fetch [id ...]     download what is missing, check, rename into place
    python server_models.py check              check every file already there

Files live in $SCR1557_MODELS (default ~/_REPOS/scr-1557-run/models), outside the repo. Sizes and sha256 are the LFS values the
Hugging Face API reports for the pinned revision. The tokens files are not LFS: their sha256 is of the first download (the LFS ones are the API's).
"""
import hashlib, os, sys, urllib.request
from pathlib import Path

DIR = Path(os.environ.get("SCR1557_MODELS", Path.home() / "_REPOS/scr-1557-run/models"))

# id -> (repo, revision, [(file, bytes, sha256)])
MODELS = {
    "whisper-large-v3-turbo": ("csukuangfj/sherpa-onnx-whisper-turbo", "2ca6ff69fc878651b770880507669577ac41c2ff", [
        ("turbo-encoder.int8.onnx", 674716297, "b02dcdf54f348741e93fe732b67d933c8dcb6735655f710640143081db38878b"),
        ("turbo-decoder.int8.onnx", 361080764, "20accd02388482eb3a46bd615631adfdc85e1eb2c7db9ea3f02a40ffe6b81547"),
        ("turbo-tokens.txt", 816730, "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126")]),
    "whisper-large-v3": ("csukuangfj/sherpa-onnx-whisper-large-v3", "2a6507094dd6020d939d78e3f1834a1d06267fca", [
        ("large-v3-encoder.int8.onnx", 766671985, "d531cf17248acc43e8c09b472a0877055e770877857a5332fc1304b36534ec85"),
        ("large-v3-decoder.int8.onnx", 1008265203, "ebc6bfd88e162a46cb3edee8a7e727e1dcbc65cabecb19e2573695e4d495e1af"),
        ("large-v3-tokens.txt", 816730, "b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126")]),
    "cohere-transcribe-v1": ("csukuangfj2/sherpa-onnx-cohere-transcribe-14-lang-int8-2026-04-01", "156a470cf08eefe706a0004f3c52d9ee567ca7a0", [
        ("encoder.int8.onnx", 3090822, "cf704f8cfa90e3f0a76f9ffc05998bdf00ba9ae983192c14a85a3a5eb008b367"),
        ("encoder.int8.onnx.data", 2731503072, "bcf1b7148c8518ae52df1ad2d2fc2b4e89261ea23e6c874eef1d9f55bcbaa4a3"),
        ("decoder.int8.onnx", 153250705, "8372ca6c8ff4db8b916ca3592f5c757a715e691b9edec751ba19b29fc854baf9"),
        ("tokens.txt", 207437, "013ede043ae2480e3a9205cc34550d9686100cc682bacc90f702facdfbb93035")]),
}


def path(model, name):
    return DIR / model / name


def sha256(p):
    with open(p, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def check(model):
    ok = True
    for name, size, want in MODELS[model][2]:
        p = path(model, name)
        got = sha256(p) if p.exists() else None
        same = p.exists() and p.stat().st_size == size and (want is None or got == want)
        ok &= bool(same)
        print(f"{'same' if same else 'DIFFERENT'}  {model}/{name} {size} bytes {got and got[:12]}" + ("  (not LFS: hash not pinned)" if want is None else ""))
    return ok


def fetch(model):
    repo, rev, files = MODELS[model]
    for name, size, want in files:
        p = path(model, name)
        if p.exists() and p.stat().st_size == size and (want is None or sha256(p) == want):
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(p.name + ".part")
        urllib.request.urlretrieve(f"https://huggingface.co/{repo}/resolve/{rev}/{name}", tmp)
        got = sha256(tmp)
        if tmp.stat().st_size != size or (want is not None and got != want):
            raise SystemExit(f"{model}/{name}: size or sha256 differs from the pin ({got})")
        tmp.rename(p)
        print(f"fetched {model}/{name} {size} bytes sha256 {got}", flush=True)


if __name__ == "__main__":
    cmd, ids = sys.argv[1], sys.argv[2:] or list(MODELS)
    if cmd == "fetch":
        for m in ids:
            fetch(m)
    sys.exit(0 if all([check(m) for m in ids]) else 1)
