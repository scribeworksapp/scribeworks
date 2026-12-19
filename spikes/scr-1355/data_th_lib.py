"""LOTUSDIS TextGrid parsing and the cleaning rules (shared by data_th_*.py). Import with -I from this folder."""
import re, collections
SPK = re.compile(r"[MF]\d{1,2}")

def read_textgrid(path):
    """The corpus TextGrids have one IntervalTier; each interval is 'SPK[&SPK...], text'. Returns [(xmin, xmax, text)]."""
    s = open(path, encoding="utf-8").read()
    n_tiers = int(re.search(r"tiers\? <exists> \s*\nsize = (\d+)", s).group(1))
    out = []
    for m in re.finditer(r'xmin = ([\d.e+-]+) \n\s+xmax = ([\d.e+-]+) \n\s+text = "(.*?)"\s*\n', s, re.S):
        out.append((float(m.group(1)), float(m.group(2)), m.group(3)))
    return n_tiers, float(re.search(r"xmax = ([\d.]+)", s).group(1)), out

def norm_id(tok):
    k = tok[0]; d = tok[1:]
    return f"{k}{int(d):02d}"

def split_prefix(text):
    """Return (speaker_ids or None, body). Prefix = leading run of [MF0-9&%฿] containing a digit, up to a comma or space, after optional leading <n> tags.
    Tolerates typos seen in the data: leading space, 'MM36', 'M4', 'F327F33', 'F32฿F33', 'F30&23', missing comma ('F40 <n> ...')."""
    t = re.sub(r"^(?:\s*<n>)+", "", text).strip()
    m = re.match(r"^([MF][MF0-9&%฿]*)\s*(?:,|(?=\s|<))\s*(.*)$", t, re.S)
    if not m or not re.search(r"\d", m.group(1)): return None, text.strip()
    ids = []
    for tok in re.findall(r"[MF]{1,2}\d{1,2}", m.group(1)):
        ids.append(norm_id(re.sub(r"^([MF])\1", r"\1", tok)))
    return (list(dict.fromkeys(ids)) or None), m.group(2)

TAG = re.compile(r"<[^<>\s]*>|<n<")
def clean_body(body):
    """Returns (text, text_thai_only, counts). Rules, in order (all counted):
    1 delete <n> <unk> <r> (and the typo '<n<') and the '+' that joins them; 2 delete '#', '%', leading '&' marks and keep the word;
    3 '[WORD]' = English word inside Thai speech: text keeps WORD without brackets, text_thai_only drops it;
    4 remove tabs, newlines, zero-width spaces; collapse spaces."""
    c = collections.Counter()
    for t in re.findall(r"<[^<>\s]*>|<n<", body): c[t if t != "<n<" else "<n<"] += 1
    b = TAG.sub(" ", body); b = b.replace("+", " ")
    c["#"] += b.count("#"); c["%"] += b.count("%")
    b = b.replace("#", "").replace("%", "")
    b = re.sub(r"(^|\s)&(?=\S)", r"\1", b)
    cs = re.findall(r"\[[^\]]*\]", b); c["[cs]"] += len(cs)
    thai_only = re.sub(r"\[[^\]]*\]", " ", b)
    b = re.sub(r"\[([^\]]*)\]", r"\1", b)
    ws = lambda x: re.sub(r"\s+", " ", re.sub(r"[​\t\r\n]", " ", x)).strip()
    return ws(b), ws(thai_only), c
