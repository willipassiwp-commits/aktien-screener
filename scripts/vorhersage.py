"""Vorhersagen, die sich an unabhängigen Daten bewährt haben (02.01.2027). Nur Anzeige, ohne Einfluss auf Score und Einordnung.

1. Kursspanne: In welchem Bereich liegt der Kurs in 5, 20 und 60 Handelstagen? Schwankung wird aus der Schwankung der letzten
   Woche, des Monats, Quartals und Jahres vorhergesagt (sigma). Gewichte gelernt an den jeweils 500 größten US-Aktien 1998–2007
   (222.513 Fälle, inzwischen verschwundene Firmen eingeschlossen), geprüft an 2010–2016 (176.671 Fälle): In die 80-%-Spanne
   fielen 80,6 bis 81,0 % der Fälle. Die bisherige Schätzung war bei ruhigen Aktien zu eng (72 %), bei wilden zu weit (87 %).
2. Trendvorteil: Aktien mit starker Entwicklung über 12 Monate (ohne den letzten) liefen danach etwas öfter besser als die
   mittlere Aktie. Gleiches Vorzeichen in drei getrennten Zeiträumen (1998–2007, 2010–2017, 2022–2026), aber klein und nicht
   in Stressphasen am Markt. Tabelle TREND: je Zehntel Anteil besser als die mittlere Aktie und Median-Mehrrendite.
3. Aussicht (k): 1 = „steigt wahrscheinlich“: 12-Monats-Trend unter den stärksten 30 % der Region, ruhiger als die Hälfte der
   Region, über der 200-Tage-Linie, keine Stressphase am Markt. -1 = „erhöhtes Risiko“: Trend unter den schwächsten 20 % und
   unruhiger als die Hälfte. Gemessen in denselben drei Zeiträumen; es wurden
   rund acht Gruppen verglichen, also keine ganz unabhängige Prüfung. Die zählt erst die laufende Messung (ak/ar). Tabelle AUS.
4. Weltlage: Wie lief die Aktie gegen den S&P 500 in Wochen, in denen Öl, Angstbarometer, Dollar oder Zinsen stark stiegen?
   Nur auffällige Zusammenhänge (mindestens 12 Wochen, t ab 2,5). Das zeigt, wen ein Ereignis trifft, nicht, ob es eintritt.
5. Messung: Einmal je Woche werden die Spannen und Zehntel festgehalten (data/vorh_track.json) und nach 5 und 20 Handelstagen mit
   den echten Kursen verglichen.
Eingehängt über prognose.py (scenario → observe, finalize → run). Ausgabe docs/vorh.json.
"""
import json
import os
from datetime import datetime, timezone

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "vorh.json")
TRACK = os.path.join(ROOT, "data", "vorh_track.json")
BT = os.path.join(ROOT, "docs", "bt.json")
HZ = (5, 20, 60)
# je Zeitraum: Gewichte für log(Schwankung) von 5, 21, 63, 252 Tagen, EWMA, Minustage; Konstante; Ausgleich; Quantile 10/25/50/75/90
KO = {5: ([0.2067, 0.1975, 0.4499, 0.2787, -0.4114, 0.2181], -0.2938, 1.26, [-1.085, -0.507, 0.073, 0.644, 1.195]),
      20: ([0.1731, 0.2305, 0.5528, 0.3228, -0.5415, 0.1801], -0.2864, 1.131, [-1.046, -0.438, 0.153, 0.703, 1.211]),
      60: ([0.0972, 0.161, 0.3587, 0.3797, -0.2178, 0.1118], -0.3925, 1.0896, [-0.956, -0.367, 0.217, 0.766, 1.257])}
# Anteil der Aktien (in %), die danach besser liefen als die mittlere Aktie ihrer Region, und Median-Mehrrendite in Prozentpunkten,
# je Zehntel 1 (schwächste) bis 10 (stärkste). Mittel aus drei Zeiträumen mit gleichem Gewicht, ohne Stressphasen.
TREND = {"20": [[47.1, -0.52], [48.0, -0.26], [48.5, -0.18], [49.2, -0.08], [50.0, 0.0], [50.0, 0.01], [50.5, 0.07], [50.8, 0.11], [51.6, 0.26], [53.3, 0.72]],
         "60": [[46.3, -1.36], [48.0, -0.52], [48.5, -0.31], [48.5, -0.31], [49.5, -0.08], [49.9, -0.0], [50.5, 0.12], [51.1, 0.26], [52.2, 0.68], [54.2, 1.64]],
         "120": [[45.4, -2.41], [47.2, -1.17], [48.6, -0.41], [49.3, -0.22], [49.9, -0.0], [50.3, 0.09], [50.5, 0.17], [51.0, 0.38], [51.9, 0.8], [54.5, 2.81]]}
# je Gruppe und Zeitraum: [gestiegen %, mehr als 15 % verloren %], Mittel aus 1998–2007, 2010–2017, 2022–2026 und kleinster/größter
# Wert der Zeiträume für „gestiegen“. 2022–2026 kennt nur heutige Firmen, die Werte dort sind eher zu hoch.
AUS = {"1": {"20": [58.0, 1.3, 55.8, 59.5], "60": [62.0, 4.3, 61.0, 62.8], "120": [66.7, 7.3, 63.1, 72.0]},
       "0": {"20": [56.2, 3.3, 55.6, 56.9], "60": [60.0, 8.7, 59.3, 60.5], "120": [63.9, 12.3, 61.9, 66.8]},
       "-1": {"20": [52.6, 7.0, 50.5, 54.6], "60": [55.2, 16.3, 51.9, 58.2], "120": [58.2, 20.7, 50.7, 64.3]}}
# Weltlage: Kürzel, Yahoo-Symbol, Name, ab welcher Wochenveränderung (%) es ein Ereignis ist
WELT = [["oel", "CL=F", "Öl", 5.0], ["angst", "^VIX", "Angstbarometer VIX", 20.0], ["dollar", "DX-Y.NYB", "Dollar", 1.0],
        ["zins", "^TNX", "US-Zinsen (10 Jahre)", 5.0]]
MIN_GROUP = 30            # so viele Aktien braucht eine Region für die Rangfolge
_CTX = {"row": {}, "px": {}, "last": {}}


def sigma(c, h):
    """Vorhergesagte Tagesschwankung (log) für die nächsten h Handelstage, nur aus Schlusskursen. None bei zu kurzer Reihe."""
    c = np.asarray(c, dtype=float)
    c = c[np.isfinite(c) & (c > 0)][-320:]
    if len(c) < 230:
        return None
    r = np.diff(np.log(c))
    r2 = r ** 2
    w = 0.94 ** np.arange(len(r2))[::-1]
    f = [np.mean(r2[-5:]), np.mean(r2[-21:]), np.mean(r2[-63:]), np.mean(r2[-252:]), np.sum(w * r2) / np.sum(w),
         np.mean(np.minimum(r[-21:], 0) ** 2)]
    a, b0, k, _ = KO[h]
    s = float(np.exp(np.dot(a, np.log(np.maximum(np.sqrt(f), 1e-3))) + b0) * k)
    return s if np.isfinite(s) and s > 0 else None


def spans(c):
    """{h: [Veränderung in % an den Quantilen 10/25/50/75/90]} und {h: Schwankung in % für den ganzen Zeitraum}"""
    q, sg = {}, {}
    for h in HZ:
        s = sigma(c, h)
        if s is None:
            return None, None
        v = s * np.sqrt(h)
        q[str(h)] = [round(float((np.exp(z * v) - 1) * 100), 1) for z in KO[h][3]]
        sg[str(h)] = round(float(v * 100), 2)
    return q, sg


def pruefe(prices, P=None):
    """Monatlich in der Rückrechnung: Halten die Spannen und der Trendvorteil auch bei den Aktien des Screeners?
    Rückgabe {"n", "ab", "i80": {h: %}, "i50": {h: %}, "trend": {h: [[Anteil oberstes, unterstes Zehntel bis 2018], [ab 2019]]}}"""
    hit = {h: [0, 0, 0] for h in HZ}
    for df in prices.values():
        x = df["Close"].dropna()
        c = x.values.astype(float)
        yr = np.array([i.year for i in x.index])
        for i in range(260, len(c) - 61, 63):
            if yr[i] < 2019:
                continue
            for h in HZ:
                s = sigma(c[:i + 1], h)
                if not s:
                    continue
                z = np.log(c[i + h] / c[i]) / (s * np.sqrt(h))
                q = KO[h][3]
                hit[h][0] += 1
                hit[h][1] += q[0] <= z <= q[4]
                hit[h][2] += q[1] <= z <= q[3]
    if hit[20][0] < 1000:
        return None
    out = {"n": hit[20][0], "ab": 2019, "i80": {str(h): round(100 * v[1] / v[0], 1) for h, v in hit.items()},
           "i50": {str(h): round(100 * v[2] / v[0], 1) for h, v in hit.items()}}
    if P is not None:
        D = P[(P["ph"] != "stress") & P["mom12"].notna()]
        z = np.ceil(D.groupby(["w", "rg"])["mom12"].rank(pct=True) * 10).clip(1, 10)
        tr = {}
        for h in (20, 60):
            x = D["x%d" % h]
            tr[str(h)] = [[round(float((x[(z == k) & m & x.notna()] > 0).mean()) * 100, 1) for k in (10, 1)]
                          for m in (D["yr"] < 2019, D["yr"] >= 2019)]
        out["trend"] = tr
    return out


def zahlen(prices, earn):
    """Übliche Kursbewegung rund um Quartalszahlen: Schluss am Tag davor bis Schluss am Tag danach (so ist es gleich, ob die
    Zahlen vor oder nach Börsenschluss kamen). Vorhersage = Mittel der letzten acht Bewegungen ohne Vorzeichen. Der Faktor für
    die 80-%-Spanne wird an den Jahren bis 2019 gelernt und danach geprüft. {"chk": {...}, "st": {Kürzel: [Fälle, übliche
    Bewegung %, 80-%-Grenze %, größte %]}}"""
    hist, rec = {}, []
    for s, ev in (earn or {}).items():
        if s not in prices:
            continue
        x = prices[s]["Close"].dropna()
        d = np.array([np.datetime64(str(i.date())) for i in x.index])
        c = x.values.astype(float)
        mv = []
        for e in ev:
            t0 = np.datetime64(str(e[0].date()))
            a, b = int(np.searchsorted(d, t0, "left")) - 1, int(np.searchsorted(d, t0, "right"))
            if a < 21 or b >= len(c) or (d[b] - d[a]) / np.timedelta64(1, "D") > 9:
                continue
            m = abs(c[b] / c[a] - 1) * 100
            if m > 80:                             # Datenfehler
                continue
            if len(mv) >= 4:
                rec.append((int(str(t0)[:4]), float(np.mean(mv[-8:])), m, float(np.mean(np.abs(c[a - 18:a + 1] / c[a - 20:a - 1] - 1)) * 100)))
            mv.append(m)
        if len(mv) >= 6:
            hist[s] = mv
    R = np.array(rec, dtype=float)
    if len(R) < 800:
        return None
    le, pr = R[R[:, 0] <= 2019], R[R[:, 0] > 2019]
    if len(le) < 300 or len(pr) < 300:
        return None
    k = float(np.quantile(le[:, 2] / np.maximum(le[:, 1], 0.3), 0.8))
    cov = float(np.mean(pr[:, 2] <= k * np.maximum(pr[:, 1], 0.3))) * 100
    rk = lambda v: np.argsort(np.argsort(v))       # noqa: E731
    ic = float(np.corrcoef(rk(pr[:, 1]), rk(pr[:, 2]))[0, 1])
    chk = {"n": len(pr), "i80": round(cov, 1), "ic": round(ic, 2), "x": round(float(pr[:, 2].mean() / pr[:, 3].mean()), 1),
           "ok": bool(75 <= cov <= 85 and ic >= 0.15)}
    st = {}
    if chk["ok"]:                                  # nur anzeigen, wenn die Prüfung bestanden ist
        for s, mv in hist.items():
            m = float(np.mean(mv[-8:]))
            st[s] = [len(mv), round(m, 1), round(k * max(m, 0.3), 1), round(max(mv), 1)]
    return {"chk": chk, "st": st}


def _week(df):
    """Wochenschlusskurse (Freitag), ohne die laufende unvollständige Woche zu verschieben."""
    import pandas as pd
    c = pd.to_numeric(df["Close"], errors="coerce").dropna()
    if getattr(c.index, "tz", None) is not None:
        c.index = c.index.tz_localize(None)
    c = c[c > 0]                                   # Öl notierte im April 2020 kurz unter null
    return c.resample("W-FRI").last().pct_change() * 100


def set_world(MD):
    """Wochen mit starkem Anstieg je Größe und heutige 5-Tage-Veränderung."""
    import pandas as pd
    _CTX["welt"], _CTX["wl"], _CTX["spw"] = {}, [], None
    if not MD or "^GSPC" not in MD:
        return
    _CTX["spw"] = _week(MD["^GSPC"])
    for k, sym, name, lim in WELT:
        if sym not in MD:
            continue
        w = _week(MD[sym])
        _CTX["welt"][k] = set(w.index[w >= lim])
        c = pd.to_numeric(MD[sym]["Close"], errors="coerce").dropna()
        if len(c) > 6:
            v = round(float(c.iloc[-1] / c.iloc[-6] - 1) * 100, 1)
            _CTX["wl"].append([k, name, v, int(v >= lim)])


def world(df):
    """{k: [mittlere Wochenbewegung gegen den S&P 500 in %, Wochen]} nur bei auffälligem Zusammenhang."""
    out = {}
    if _CTX.get("spw") is None:
        return out
    x = (_week(df) - _CTX["spw"]).dropna()
    for k, wk in (_CTX.get("welt") or {}).items():
        e = x[x.index.isin(wk)]
        if len(e) < 12:
            continue
        m, sd = float(e.mean() - x.mean()), float(e.std())
        if sd > 0 and abs(m) / (sd / np.sqrt(len(e))) >= 2.5 and abs(m) >= 0.5:
            out[k] = [round(m, 1), len(e)]
    return out


def outlook(rows, phase):
    """Aussicht je Aktie (1, 0, -1), Ränge innerhalb der Region. Im Stress keine Aussage (None)."""
    grp, out = {}, {}
    for s, r in rows.items():
        if r.get("m") is not None and r.get("vo") is not None and r.get("d2") is not None:
            grp.setdefault(r["g"], []).append(s)
    for L in grp.values():
        if len(L) < MIN_GROUP:
            continue
        rk = {}
        for f in ("m", "vo"):
            for i, s in enumerate(sorted(L, key=lambda q: rows[q][f])):
                rk[(f, s)] = (i + 1) / len(L)
        for s in L:
            m, v = rk[("m", s)], rk[("vo", s)]
            k = 1 if m > 0.7 and v < 0.5 and rows[s]["d2"] > 0 else -1 if m < 0.2 and v > 0.5 else 0
            out[s] = None if phase in ("stress", None) else k
    return out


def _load(p):
    try:
        return json.load(open(p))
    except Exception:  # noqa: BLE001
        return None


def load(track=TRACK):
    """Vor der Schleife: offene Festhaltungen laden, damit observe() die Kurse ab diesem Tag merkt."""
    _CTX.update({"row": {}, "px": {}, "last": {}, "track": _load(track) or {"v": 1, "snap": [], "res": []}})
    _CTX["track"].setdefault("ak", [])
    _CTX["track"].setdefault("ar", [])
    _CTX["ab"] = min((s["d"] for s in _CTX["track"]["snap"] + _CTX["track"]["ak"]), default=None)


def observe(sym, df, F=None, region=None):
    """Je Aktie im täglichen Lauf. F: Merkmale aus backtest.features (mom12)."""
    import pandas as pd
    c = pd.to_numeric(df["Close"], errors="coerce").dropna()
    c = c[c > 0]
    if len(c) < 230:
        return
    idx = [str(i.date()) for i in c.index[-145:]]
    v = [float(x) for x in c.values[-145:]]
    _CTX["last"][sym] = (idx[-1], v[-1])
    if _CTX.get("ab"):
        _CTX["px"][sym] = (idx, v)
    q, sg = spans(c.values)
    if q is None:
        return

    def feat(k):
        try:
            x = float(F[k].iloc[-1])
            return x if np.isfinite(x) else None
        except Exception:  # noqa: BLE001
            return None
    try:
        w = world(df)
    except Exception:  # noqa: BLE001
        w = {}
    _CTX["row"][sym] = {"q": q, "s": sg, "m": feat("mom12"), "vo": feat("vol60"), "d2": feat("d200"), "g": region or "alle", "w": w}


def deciles(rows):
    """Zehntel 1–10 der 12-Monats-Entwicklung innerhalb der Region."""
    out, grp = {}, {}
    for s, r in rows.items():
        if r.get("m") is not None:
            grp.setdefault(r["g"], []).append((r["m"], s))
    for g, L in grp.items():
        if len(L) < MIN_GROUP:
            continue
        L.sort()
        for i, (_, s) in enumerate(L):
            out[s] = int(min(10, i * 10 // len(L) + 1))
    return out


def measure(track, px, today):
    """Fällige Festhaltungen messen. px: {Kürzel: ([Tage], [Kurse])}. Ergebnis je Zeitraum: [Tag, h, Fälle, in 80 %, in 50 %,
    oberstes Zehntel besser als die Mitte (Treffer, Fälle), unterstes Zehntel besser (Treffer, Fälle), Stress?]"""
    left = []
    for sn in track["snap"]:
        done = set(sn.get("ok", []))
        for h in (5, 20):
            if h in done:
                continue
            ret = {}
            for s, r in sn["p"].items():
                if s not in px:
                    continue
                d, v = px[s]
                k = next((i for i, x in enumerate(d) if x > sn["d"]), None)
                if k is None or k == 0 or k + h - 1 >= len(v):
                    continue
                # Ausgangskurs aus derselben Reihe, damit ein Aktiensplit dazwischen nichts verfälscht
                ret[s] = (v[k + h - 1] / v[k - 1] - 1) * 100
            if len(ret) < 0.8 * len(sn["p"]):
                continue
            q = 1 if h == 5 else 5
            n = len(ret)
            i80 = sum(sn["p"][s][q] <= x <= sn["p"][s][q + 3] for s, x in ret.items())
            i50 = sum(sn["p"][s][q + 1] <= x <= sn["p"][s][q + 2] for s, x in ret.items())
            med = {}
            for s, x in ret.items():
                med.setdefault(sn["p"][s][9], []).append(x)
            med = {g: float(np.median(x)) for g, x in med.items()}
            top = [x > med[sn["p"][s][9]] for s, x in ret.items() if sn["p"][s][0] == 10]
            low = [x > med[sn["p"][s][9]] for s, x in ret.items() if sn["p"][s][0] == 1]
            track["res"].append([sn["d"], h, n, int(i80), int(i50), int(sum(top)), len(top), int(sum(low)), len(low), int(sn.get("st", 0))])
            done.add(h)
        sn["ok"] = sorted(done)
        age = (datetime.strptime(today, "%Y-%m-%d") - datetime.strptime(sn["d"], "%Y-%m-%d")).days
        if len(done) < 2 and age < 60:
            left.append(sn)
    track["snap"] = left
    track["res"] = track["res"][-320:]
    return track


def measure_out(track, px, today):
    """Trifft „steigt wahrscheinlich“ zu? Nach 20, 60 und 120 Handelstagen: [Tag, h, gestiegen/Fälle für 1, alle, -1]"""
    left = []
    for sn in track["ak"]:
        done = set(sn.get("ok", []))
        for h in (20, 60, 120):
            if h in done:
                continue
            n = {"1": [0, 0], "0": [0, 0], "-1": [0, 0]}
            for s, k in sn["k"].items():
                if s not in px:
                    continue
                d, v = px[s]
                i = next((j for j, x in enumerate(d) if x > sn["d"]), None)
                if not i or i + h - 1 >= len(v):
                    continue
                up = int(v[i + h - 1] > v[i - 1])
                for g in {"0", str(k)}:            # „0“ zählt alle Aktien
                    n[g][0] += up
                    n[g][1] += 1
            if n["0"][1] >= 0.8 * len(sn["k"]):
                track["ar"].append([sn["d"], h] + n["1"] + n["0"] + n["-1"])
                done.add(h)
        sn["ok"] = sorted(done)
        if len(done) < 3 and (datetime.strptime(today, "%Y-%m-%d") - datetime.strptime(sn["d"], "%Y-%m-%d")).days < 210:
            left.append(sn)
    track["ak"] = left
    track["ar"] = track["ar"][-400:]
    return track


def snapshot(track, rows, dec, last, stress, today):
    """Je Kalenderwoche eine Festhaltung: {Kürzel: [Zehntel, 5 Tage: 10/25/75/90 %, 20 Tage: 10/25/75/90 %, Region]}"""
    wk = datetime.strptime(today, "%Y-%m-%d").isocalendar()[:2]
    if track.get("wk") == list(wk) or len(rows) < 200:
        return False
    days = {}
    for s in rows:
        d = (last.get(s) or ("",))[0]
        days[d] = days.get(d, 0) + 1
    day = max(days, key=days.get)
    p = {}
    for s, r in rows.items():
        a, b = r["q"]["5"], r["q"]["20"]
        if (last.get(s) or ("",))[0] == day:
            p[s] = [dec.get(s, 0), a[0], a[1], a[3], a[4], b[0], b[1], b[3], b[4], r["g"]]
    track["snap"].append({"d": day, "st": int(bool(stress)), "p": p, "ok": []})
    track["wk"] = list(wk)
    return True


def run(phase=None, out=OUT, track_path=TRACK, bt_path=BT, today=None):
    rows = _CTX["row"]
    if not rows:
        return 0
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    dec = deciles(rows)
    tr = measure(_CTX.get("track") or {"v": 1, "snap": [], "res": []}, _CTX["px"], today)
    aus = outlook(rows, phase)
    for k in ("ak", "ar"):
        tr.setdefault(k, [])
    try:
        measure_out(tr, _CTX["px"], today)
    except Exception as e:  # noqa: BLE001
        print("Messung der Aussicht übersprungen:", type(e).__name__, flush=True)
    if snapshot(tr, rows, dec, _CTX["last"], phase == "stress", today) and any(v is not None for v in aus.values()):
        d = tr["snap"][-1]["d"]
        if (len(tr["ak"]) == 0 or (datetime.strptime(d, "%Y-%m-%d") - datetime.strptime(tr["ak"][-1]["d"], "%Y-%m-%d")).days >= 27):
            tr["ak"].append({"d": d, "k": {s: aus[s] for s in tr["snap"][-1]["p"] if aus.get(s) is not None}, "ok": []})
    with open(track_path, "w") as f:
        json.dump(tr, f, separators=(",", ":"))
    old = (_load(out) or {}).get("st") or {}
    em = ((_load(bt_path) or {}).get("em") or {})
    st = {}
    for s, r in rows.items():
        st[s] = {"q": r["q"], "s": r["s"], "z": dec.get(s), "k": aus.get(s)}
        if r.get("w"):
            st[s]["w"] = r["w"]
        if (em.get("st") or {}).get(s):
            st[s]["e"] = em["st"][s]
    for s, v in old.items():                       # kam heute kein Kurs, bleibt der alte Stand einer noch geführten Aktie
        if s not in st and s in (_CTX.get("keep") or ()):
            st[s] = v
    res = {}
    for h in (5, 20):
        L = [r for r in tr["res"] if r[1] == h]
        n = sum(r[2] for r in L)
        if n:
            ns = [r for r in L if not r[9]]
            res[str(h)] = {"w": len(L), "n": n, "i80": round(100 * sum(r[3] for r in L) / n, 1), "i50": round(100 * sum(r[4] for r in L) / n, 1),
                           "top": round(100 * sum(r[5] for r in ns) / max(1, sum(r[6] for r in ns)), 1) if ns else None,
                           "low": round(100 * sum(r[7] for r in ns) / max(1, sum(r[8] for r in ns)), 1) if ns else None, "wt": len(ns)}
    ak = {}
    for h in (20, 60, 120):
        L = [r for r in tr["ar"] if r[1] == h]
        if L:
            ak[str(h)] = [[sum(r[i] for r in L), sum(r[i + 1] for r in L)] for i in (2, 4, 6)] + [len(L)]
    with open(out, "w") as f:
        json.dump({"v": 1, "aus": AUS, "ak": ak, "wl": _CTX.get("wl") or [], "ts": today, "ph": phase, "trend": TREND, "st": st, "live": res, "emc": em.get("chk"), "chk": (_load(bt_path) or {}).get("vh")}, f,
                  separators=(",", ":"), ensure_ascii=False)
    return len(st)
