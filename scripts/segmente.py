"""Umsatz nach Geschäftsbereichen und Regionen aus den SEC-Jahresberichten (XBRL). Nur Anzeige.

Läuft monatlich in einem eigenen Ablauf (.github/workflows/segmente.yml), nicht im täglichen Datenlauf. Für jede Aktie
ohne Börsenkürzel-Zusatz (US-Börse) wird der letzte Jahresbericht (10-K, 20-F oder 40-F) bei der SEC gesucht und die
Umsatzaufteilung aus dem XBRL-Anhang gelesen. Nur wenn die Teile zusammen 90–110 % des Gesamtumsatzes ergeben, wird
die Aufteilung gespeichert. Ergebnis: docs/seg.json. Bereits gelesene Berichte werden nicht erneut geladen.
"""
import json
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "seg.json")
# Die SEC verlangt eine Kennung im Format „Name E-Mail“, sonst 403 („Undeclared Automated Tool“).
UA = {"User-Agent": "Willi Passlack willipassiwp-commits@users.noreply.github.com",
      "Accept-Encoding": "identity"}
FORMS = ("10-K", "20-F", "40-F", "10-K/A", "20-F/A")
REV = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "Revenue",
       "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "RevenuesNetOfInterestExpense"]
SEG_AX = ["StatementBusinessSegmentsAxis", "SegmentsAxis", "ProductOrServiceAxis"]
GEO_AX = ["StatementGeographicalAxis", "GeographicalAreasAxis"]
SKIP = re.compile(r"Eliminat|Intersegment|Reconcil|Consolidat|Adjustment|CorporateNonSegment|Corporate(And|Other)?Member$"
                  r"|OperatingSegmentsMember$|SegmentsMember$|ReportableSegmentsAggregate|TotalMember", re.I)
MIN_PART, SUM_LO, SUM_HI = 0.005, 0.90, 1.10


CIK_FILE = os.path.join(ROOT, "data", "sec_cik.json")   # Ausweichliste (Format wie company_tickers.json)
_diag = [0]                                              # Zahl der ausgegebenen Fehlerbeschreibungen


def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                if _diag[0] < 5:              # Fehler genau beschreiben (Adresse, Code, Anfang der Antwort)
                    _diag[0] += 1
                    body = ""
                    try:
                        body = e.read()[:300].decode("utf-8", "replace")  # type: ignore[attr-defined]
                    except Exception:  # noqa: BLE001
                        pass
                    print("Abruf fehlgeschlagen:", url, getattr(e, "code", type(e).__name__),
                          " ".join(body.split()), flush=True)
                raise
            time.sleep(2 + 3 * i)
    return None


def load_tickers():
    """Kürzel → SEC-Kennnummer. Erst bei der SEC, bei Fehler aus der Ausweichliste data/sec_cik.json."""
    try:
        tick = json.loads(get("https://www.sec.gov/files/company_tickers.json"))
    except Exception as e:  # noqa: BLE001
        print("Kürzelliste der SEC nicht erreichbar (%s), nutze %s" % (type(e).__name__, CIK_FILE), flush=True)
        tick = json.load(open(CIK_FILE))
    return {v["ticker"].upper().replace(".", "-"): int(v["cik_str"]) for v in tick.values()}


def local(tag):
    return tag.rsplit("}", 1)[-1]


def label(member):
    """us-gaap:DataCenterSegmentMember → Data Center"""
    n = member.split(":")[-1]
    n = re.sub(r"(Segment)?Member$", "", n)
    n = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", n)
    n = n.replace(" And ", " and ").replace(" Of ", " of ").replace(" The ", " the ").strip()
    return n or member


def parse_instance(data):
    """Liest Kontexte und Umsatz-Fakten aus einer XBRL-Instanz (bytes). Gibt das Ergebnis je Achse zurück."""
    ctx, facts = {}, []
    for ev, el in ET.iterparse(__import__("io").BytesIO(data), events=("end",)):
        t = local(el.tag)
        if t == "context":
            cid = el.get("id")
            s = e = None
            dims = []
            for c in el.iter():
                lt = local(c.tag)
                if lt == "startDate":
                    s = (c.text or "").strip()
                elif lt == "endDate":
                    e = (c.text or "").strip()
                elif lt == "explicitMember":
                    dims.append((c.get("dimension") or "", (c.text or "").strip()))
                elif lt == "typedMember":
                    dims.append((c.get("dimension") or "", "typed"))
            ctx[cid] = (s, e, dims)
            el.clear()
        elif t in REV and el.get("contextRef"):
            try:
                v = float((el.text or "").strip())
            except ValueError:
                v = None
            if v is not None:
                facts.append((t, el.get("contextRef"), v, el.get("unitRef") or ""))
            el.clear()
    return ctx, facts


def days(s, e):
    try:
        return (date.fromisoformat(e) - date.fromisoformat(s)).days
    except Exception:  # noqa: BLE001
        return None


def split(ctx, facts):
    """Gesamtumsatz und Aufteilungen (Geschäftsbereiche, Regionen) des jüngsten Geschäftsjahres."""
    year = [(c, f) for f in facts for c in [ctx.get(f[1])] if c and c[0] and c[1] and 340 <= (days(c[0], c[1]) or 0) <= 380]
    if not year:
        return None
    end = max(c[1] for c, _ in year)
    year = [(c, f) for c, f in year if c[1] == end]
    tot = {}
    for c, f in year:
        if not c[2]:
            tot.setdefault(f[0], max(tot.get(f[0], 0), f[2]))
    if not tot:
        return None
    unit = next((f[3] for c, f in year if not c[2]), "")
    res = {"end": end, "unit": unit}
    for key, axes in (("seg", SEG_AX), ("geo", GEO_AX)):
        best = None
        for ax in axes:                       # Achsen in fester Reihenfolge, erste stimmige gewinnt
            for concept in REV:
                if concept not in tot or tot[concept] <= 0:
                    continue
                parts = {}
                for c, f in year:
                    if f[0] != concept or len(c[2]) != 1 or c[2][0][0].split(":")[-1] != ax:
                        continue
                    m = c[2][0][1]
                    if SKIP.search(m) or f[2] <= 0:
                        continue
                    parts[m] = max(parts.get(m, 0), f[2])
                if len(parts) >= 2 and SUM_LO <= sum(parts.values()) / tot[concept] <= SUM_HI:
                    best = (ax, concept, tot[concept], parts)
                    break
            if best:
                break
        if best:
            ax, concept, total, parts = best
            items = sorted(((label(m), v) for m, v in parts.items() if v / total >= MIN_PART), key=lambda z: -z[1])
            res[key] = {"ax": ax, "tot": total, "p": [[n, round(v / 1e6, 1)] for n, v in items]}
    return res if ("seg" in res or "geo" in res) else None


def latest_filing(cik):
    sub = json.loads(get("https://data.sec.gov/submissions/CIK%010d.json" % cik))
    rec = sub.get("filings", {}).get("recent", {})
    for i, form in enumerate(rec.get("form", [])):
        if form in FORMS:
            return rec["accessionNumber"][i], form, rec.get("reportDate", [""] * (i + 1))[i]
    return None


def instance_url(cik, acc):
    base = "https://www.sec.gov/Archives/edgar/data/%d/%s/" % (cik, acc.replace("-", ""))
    idx = json.loads(get(base + "index.json"))
    names = [it["name"] for it in idx.get("directory", {}).get("item", [])]
    xs = [n for n in names if n.endswith("_htm.xml")]
    if not xs:
        xs = [n for n in names if n.endswith(".xml") and not re.search(r"_(cal|def|lab|pre)\.xml$|FilingSummary|^R\d", n)]
    return (base + xs[0] if xs else None), base


def run(symbols, out=OUT, budget=40 * 60):
    try:
        old = json.load(open(out))
    except Exception:  # noqa: BLE001
        old = {"s": {}}
    cikmap = load_tickers()
    S, t0, n_new, n_err, n_try = dict(old.get("s") or {}), time.time(), 0, 0, 0
    for sym in symbols:
        if time.time() - t0 > budget:
            print("Zeitbudget erreicht", flush=True)
            break
        if n_try >= 8 and n_err == n_try:      # alles gesperrt: nicht endlos weiterversuchen
            print("Abbruch: die ersten %d Abrufe sind alle fehlgeschlagen" % n_try, flush=True)
            break
        cik = cikmap.get(sym.upper())
        if not cik:
            continue
        n_try += 1
        try:
            lf = latest_filing(cik)
            time.sleep(0.15)
            if not lf:
                continue
            acc, form, rep = lf
            if (S.get(sym) or {}).get("acc") == acc:
                continue                      # Bericht schon gelesen
            url, base = instance_url(cik, acc)
            time.sleep(0.15)
            if not url:
                continue
            r = split(*parse_instance(get(url)))
            time.sleep(0.15)
            if r:
                r.update(acc=acc, f=form, u=base)
                S[sym] = r
                n_new += 1
            elif sym in S:
                S[sym]["acc"] = acc          # neuer Bericht ohne lesbare Aufteilung: alten Stand behalten
        except Exception as e:  # noqa: BLE001
            n_err += 1
            if n_err <= 10:
                print("Segmente fehlgeschlagen:", sym, type(e).__name__, e, flush=True)
    S = {k: v for k, v in S.items() if k in set(symbols)}
    with open(out, "w") as fh:
        json.dump({"ts": time.strftime("%Y-%m-%d"), "s": S}, fh, separators=(",", ":"), ensure_ascii=False)
    print("Segmente: %d Aktien mit Aufteilung, %d neu gelesen, %d Fehler" % (len(S), n_new, n_err), flush=True)
    return len(S)


if __name__ == "__main__":
    uni = json.load(open(os.path.join(ROOT, "data", "universe.json")))["stocks"]
    syms = [u["symbol"] for u in uni if "." not in u["symbol"]]
    run(syms if len(sys.argv) < 2 else sys.argv[1:])
