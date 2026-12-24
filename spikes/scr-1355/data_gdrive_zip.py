"""Read a remote zip on Google Drive by HTTP range requests (central directory + chosen members only).
Usage: data_gdrive_zip.py list  OUTJSON
       data_gdrive_zip.py fetch OUTDIR NAME [NAME...]   (NAME = member path in the zip; refuses absolute/.. paths)
Stdlib only; run with -I."""
import json, os, struct, sys, urllib.request, zlib
URL = "https://drive.usercontent.google.com/download?id=1ofw99Y5W1p8f1DSaIbJkS0xWtuTI2Hrc&export=download&confirm=t"
SIZE = 57975721710

def rng(a, b):
    for attempt in range(5):
        try:
            r = urllib.request.urlopen(urllib.request.Request(URL, headers={"Range": f"bytes={a}-{b}"}), timeout=120)
            d = r.read()
            if r.status != 206 or len(d) != b - a + 1: raise IOError(f"status {r.status} len {len(d)} want {b-a+1}")
            return d
        except Exception as e:
            print("retry", attempt, e, file=sys.stderr)
    raise IOError("range failed")

def central_directory():
    tail = rng(SIZE - 70000, SIZE - 1)
    i = tail.rfind(b"PK\x05\x06")
    eocd = tail[i:i + 22]
    _, _, _, n, n2, cdsize, cdoff, _ = struct.unpack("<IHHHHIIH", eocd)
    z64 = tail.rfind(b"PK\x06\x07")
    if cdoff == 0xFFFFFFFF or n == 0xFFFF:
        loc = tail[z64:z64 + 20]; _, _, off64, _ = struct.unpack("<IIQI", loc)
        rec = rng(off64, off64 + 55)
        _, _, _, _, _, _, n, n2, cdsize, cdoff = struct.unpack("<IQHHIIQQQQ", rec[:56])
    cd = rng(cdoff, cdoff + cdsize - 1)
    out, p = [], 0
    while p < len(cd):
        sig, = struct.unpack("<I", cd[p:p + 4]); assert sig == 0x02014b50
        (_, _, _, flag, method, _, _, crc, csz, usz, nl, el, cl, _, _, _, lho) = struct.unpack("<IHHHHHHIIIHHHHHII", cd[p:p + 46])
        name = cd[p + 46:p + 46 + nl].decode("utf-8", "replace"); extra = cd[p + 46 + nl:p + 46 + nl + el]
        q = 0
        while q + 4 <= len(extra):
            tid, tl = struct.unpack("<HH", extra[q:q + 4])
            if tid == 1:
                f = extra[q + 4:q + 4 + tl]; k = 0
                if usz == 0xFFFFFFFF: usz, = struct.unpack("<Q", f[k:k + 8]); k += 8
                if csz == 0xFFFFFFFF: csz, = struct.unpack("<Q", f[k:k + 8]); k += 8
                if lho == 0xFFFFFFFF: lho, = struct.unpack("<Q", f[k:k + 8]); k += 8
            q += 4 + tl
        out.append(dict(name=name, method=method, crc=crc, csize=csz, usize=usz, offset=lho))
        p += 46 + nl + el + cl
    return out

def safe(name):
    return not name.startswith("/") and ".." not in name.split("/") and "\\" not in name

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "list":
        json.dump(central_directory(), open(sys.argv[2], "w"), indent=0)
    else:
        outdir, names = sys.argv[2], sys.argv[3:]
        idx = {e["name"]: e for e in central_directory()}
        for n in names:
            e = idx[n]; assert safe(n), n
            dest = os.path.join(outdir, os.path.basename(n)); tmp = dest + ".part"
            lh = rng(e["offset"], e["offset"] + 29)
            nl, el = struct.unpack("<HH", lh[26:30]); start = e["offset"] + 30 + nl + el
            crc = 0; done = 0; dec = zlib.decompressobj(-15) if e["method"] == 8 else None
            if e["method"] not in (0, 8): raise SystemExit(f"method {e['method']} not handled for {n}")
            with open(tmp, "wb") as f:
                while done < e["csize"]:
                    b = min(32 << 20, e["csize"] - done)
                    d = rng(start + done, start + done + b - 1); done += b
                    if dec: d = dec.decompress(d)
                    crc = zlib.crc32(d, crc); f.write(d)
                if dec: d = dec.flush(); crc = zlib.crc32(d, crc); f.write(d)
            assert crc == e["crc"], f"crc mismatch {n}"
            assert os.path.getsize(tmp) == e["usize"], f"size mismatch {n}"
            os.rename(tmp, dest); print("ok", dest, e["usize"], flush=True)
