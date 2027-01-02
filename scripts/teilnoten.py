"""Welche Teilnote lag bisher richtig? Nur Anzeige, ohne Einfluss auf Score und Trefferquote.

Nimmt aus den Tagesständen der Trefferquote (data/track/JJJJ-MM.json) je Woche einen Startpunkt und vergleicht für jede
Teilnote, ob Aktien mit hoher Note danach besser liefen als die mittlere Aktie ihrer Region (Rendite in Euro mit
Dividenden). Zwei einfache Maße:
  z   Zusammenhang (Rangkorrelation): 0 = keiner, +0,05 ist bei Aktien schon ordentlich, negativ = umgekehrt
  s   Abstand in Prozentpunkten zwischen dem besten und dem schwächsten Fünftel
Ausgabe docs/teil.json, höchstens einmal je UTC-Tag neu. Ein Urteil gibt es erst ab MIN_W Wochen.
"""
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRACK = os.path.join(ROOT, "data", "track")
UNI = os.path.join(ROOT, "data", "universe.json")
DATA = os.path.join(ROOT, "docs", "data.json")
OUT = os.path.join(ROOT, "docs", "teil.json")
HZ = (7, 30, 91)
MIN_W = {7: 12, 30: 16, 91: 26}          # so viele Startwochen braucht ein Urteil
# Stelle im Tagesstand je Aktie (siehe tracking.py)
NOTE = {"tot": 1, "F": 3, "M": 4, "T": 5, "R": 6, "A": 7, "N": 8}
TRI = 2


def starts(days):
    """Je Kalenderwoche der letzte vorhandene Werktag als Startpunkt."""
    wk = {}
    for d in days:
        x = date.fromisoformat(d)
        if x.weekday() < 5:
            wk[x.isocalendar()[:2]] = d
    return sorted(wk.values())


def returns(a, b, cur):
    """Rendite in Euro je Aktie zwischen zwei Tagesständen."""
    out = {}
    for s, v in a["p"].items():
        w = b["p"].get(s)
        if not w or len(v) <= TRI or not v[TRI] or not w[TRI]:
            continue
        c = cur.get(s)
        fa, fb = (a.get("fx") or {}).get(c), (b.get("fx") or {}).get(c)
        if fa and fb:
            out[s] = w[TRI] / v[TRI] * fb / fa - 1
    return out


def one(a, r, region):
    """Ergebnis je Teilnote für einen Startpunkt: {Note: (Zusammenhang, Abstand bestes/schwächstes Fünftel)}"""
    df = pd.DataFrame({"r": pd.Series(r, dtype=float)})
    if len(df) < 100:
        return {}
    df["g"] = [region.get(s) or "" for s in df.index]
    df["x"] = df["r"] - df.groupby("g")["r"].transform("median")
    res = {}
    for k, i in NOTE.items():
        v = pd.Series({s: a["p"][s][i] for s in df.index if len(a["p"][s]) > i and a["p"][s][i] is not None}, dtype=float)
        if len(v) < 100 or v.nunique() < 5:
            continue
        x = df.loc[v.index, "x"]
        rk = v.rank()
        z = rk.corr(x.rank())
        n5 = max(1, len(v) // 5)
        o = rk.sort_values(kind="stable").index
        res[k] = (float(z), float((x[o[-n5:]].mean() - x[o[:n5]].mean()) * 100))
    return res


def evaluate(days, cur, region):
    """days: Liste der Tagesstände. Rückgabe {Horizont: {"n": Wochen, "ok": genug?, "t": {Note: [z, Anteil +, s]}}}"""
    D = {d["d"]: d for d in days}
    out = {}
    for h in HZ:
        acc, used = {}, 0
        for a in starts(D):
            b = (date.fromisoformat(a) + timedelta(days=h)).isoformat()
            if b not in D:
                continue
            e = one(D[a], returns(D[a], D[b], cur), region)
            if e:
                used += 1
            for k, v in e.items():
                acc.setdefault(k, []).append(v)
        if not used:
            continue
        t = {}
        for k, v in acc.items():
            z = [q[0] for q in v]
            t[k] = [round(sum(z) / len(z), 3), round(100 * sum(1 for q in z if q > 0) / len(z)),
                    round(sum(q[1] for q in v) / len(v), 2), len(v)]
        out[str(h)] = {"n": used, "need": MIN_W[h], "ok": used >= MIN_W[h], "t": t}
    return out


def run(track=TRACK, uni=UNI, data=DATA, out=OUT, today=None):
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        if json.load(open(out)).get("ts") == today:
            return "heute schon gerechnet"
    except Exception:  # noqa: BLE001
        pass
    from build_universe import SUBUNIT
    days = []
    for fn in sorted(os.listdir(track)):
        if fn.endswith(".json") and fn[:4].isdigit():
            days += json.load(open(os.path.join(track, fn))).get("days", [])
    region = {u["symbol"]: u.get("region") for u in json.load(open(uni))["stocks"]}
    cur = {x["s"]: SUBUNIT.get(x.get("cur"), (x.get("cur"), 1))[0] for x in json.load(open(data))["stocks"]}
    res = {"ts": today, "since": min((d["d"] for d in days), default=None), "h": evaluate(days, cur, region)}
    with open(out, "w") as f:
        json.dump(res, f, separators=(",", ":"), ensure_ascii=False)
    return ", ".join("%s Tage: %d Wochen" % (h, v["n"]) for h, v in res["h"].items()) or "noch keine Werte"


if __name__ == "__main__":
    print(run())
