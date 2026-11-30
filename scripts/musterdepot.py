"""Musterdepot nach festen Regeln (Variante A). Nur Anzeige, kein Einfluss auf Score, Trefferquote oder Mein Depot.

Startkapital 10.000 €, höchstens 15 gleich gewichtete Positionen, nur Aktien aus dem Screener. Läuft am Ende des
Datenlaufs, aber höchstens einmal je UTC-Tag (erster Lauf des Tages). Liest nur fertige Dateien:
docs/data.json (Kurse, Qualität, Zonen), docs/fv.json (fairer Wert), docs/charts.json (MSCI-World-ETF, Euro-Kurs).

Regeln (mit der Seite abgestimmt, Kaufzonen wie kzCalc() in docs/index.html):
- Kaufzone 1 „aggressiv“: nächste Unterstützung unter dem Kurs, nur wenn sie unter dem fairen Wert liegt.
- Kaufzone 2 „strategisch“: das Nächstgelegene unter Zone 1 aus tieferer Unterstützung, 200-Tage-Linie ±2 % und
  schwachem Szenario des fairen Werts ±2 %, jeweils unter dem fairen Wert.
- Verkaufszone: nächster Widerstand über dem Kurs, nur wenn er über dem fairen Wert liegt.
- Kauf: Qualität ≥ 62, Kurs in Kaufzone 1 oder 2, fairer Wert mindestens 15 % über dem Kurs. Freie Plätze nach
  Gesamtscore. Betrag je Kauf: Depotwert ÷ 15 (höchstens das freie Geld). Bruchstücke erlaubt, keine Kosten.
- Verkauf: Kurs in der Verkaufszone, oder Kurs 8 % unter der Unterkante der strategischen Zone beim Kauf (Stopp),
  oder Qualität < 48, oder Aktie nicht mehr im Screener. Nach einem Verkauf 30 Tage Sperre für dieselbe Aktie.
"""
import json
import os
from datetime import date, datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, "data", "musterdepot.json")
OUT = os.path.join(ROOT, "docs", "musterdepot.json")
DATA = os.path.join(ROOT, "docs", "data.json")
FV = os.path.join(ROOT, "docs", "fv.json")
CHARTS = os.path.join(ROOT, "docs", "charts.json")

START, MAXPOS = 10000.0, 15
Q_BUY, Q_SELL, FV_MIN, STOP, COOL = 62, 48, 1.15, 0.92, 30


def zones(x, F):
    """Kauf- und Verkaufszonen wie kzCalc() auf der Seite. Rückgabe {z1, z2, zv} mit (Unterkante, Oberkante, Art)."""
    o = {"z1": None, "z2": None, "zv": None}
    if not F or not F.get("v") or F.get("w") or not x.get("p"):
        return o
    v, p, zs, zr = F["v"], x["p"], x.get("zs") or [], x.get("zr") or []
    i1 = -1
    if zs and zs[0][1] <= v:
        o["z1"], i1 = (zs[0][0], zs[0][1], "s"), 0
    top = o["z1"][0] if o["z1"] else p
    c = [(z[0], z[1], "s") for i, z in enumerate(zs) if i > i1 and z[1] < top and z[1] <= v]
    s200 = x.get("s200")
    if s200 and s200 * 1.02 < top and s200 * 1.02 <= v:
        c.append((s200 * 0.98, s200 * 1.02, "200"))
    b = F.get("b")
    if b and b * 1.02 < top and b < v:
        c.append((b * 0.98, b * 1.02, "fb"))
    if c:
        o["z2"] = max(c, key=lambda z: z[1])
    if zr and zr[0][0] >= v:
        o["zv"] = (zr[0][0], zr[0][1], "r")
    return o


def _r(v, d=2):
    return None if v is None else round(float(v), d)


def _days(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def step(st, stocks, fv, msci, today):
    """Ein Handelstag. st: Zustand (wird verändert und zurückgegeben); stocks: data.json-Aktien; fv: fv.json["s"];
    msci: MSCI World in Euro (oder None). Gibt (Zustand, Liste der heutigen Transaktionen) zurück."""
    S = {x["s"]: x for x in stocks}
    if not st:
        st = {"start": today, "cash": START, "pos": {}, "tx": [], "days": [], "cool": {}, "msci0": msci}
    if st.get("msci0") is None and msci:
        st["msci0"] = msci
    st["cool"] = {k: v for k, v in st.get("cool", {}).items() if _days(v, today) < COOL}
    tx = []

    def eur(x):
        return x.get("pxe") if x and x.get("pxe") else None

    # 1. Verkäufe
    for sym in list(st["pos"]):
        ps, x = st["pos"][sym], S.get(sym)
        pe = eur(x) if x else None
        why = None
        if not x or pe is None:
            why, pe = "Aktie nicht mehr im Screener, Verkauf zum letzten bekannten Kurs", ps.get("le") or ps["kpe"]
        else:
            z = zones(x, fv.get(sym))
            q = x.get("ql")
            if z["zv"] and x["p"] >= z["zv"][0]:
                why = "Kurs %s erreicht die Verkaufszone %s – %s (Widerstand über dem fairen Wert)" % (
                    _f(x["p"]), _f(z["zv"][0]), _f(z["zv"][1]))
            elif ps.get("stop") and x["p"] <= ps["stop"]:
                why = "Stopp: Kurs %s mehr als 8 %% unter der strategischen Zone beim Kauf (Stopp %s)" % (
                    _f(x["p"]), _f(ps["stop"]))
            elif q is not None and q < Q_SELL:
                why = "Qualität auf %s gefallen (unter %d)" % (_f(q, 0), Q_SELL)
        if why:
            val = ps["n"] * pe
            st["cash"] += val
            t = {"d": today, "a": "V", "s": sym, "nm": ps.get("nm") or sym, "n": _r(ps["n"], 4), "pe": _r(pe, 4),
                 "p": _r(x["p"], 4) if x else None, "cur": ps.get("cur"), "w": _r(val),
                 "g": _r((pe / ps["kpe"] - 1) * 100, 1), "kd": ps["kd"], "why": why}
            tx.append(t)
            del st["pos"][sym]
            st["cool"][sym] = today
        else:
            ps["le"] = pe

    # 2. Käufe: freie Plätze nach Gesamtscore auffüllen
    value = st["cash"] + sum(ps["n"] * (eur(S.get(s)) or ps.get("le") or ps["kpe"]) for s, ps in st["pos"].items())
    cand = []
    for x in stocks:
        sym = x["s"]
        if sym in st["pos"] or sym in st["cool"] or eur(x) is None or (x.get("ql") or 0) < Q_BUY:
            continue
        F = fv.get(sym)
        if not F or not F.get("v") or F["v"] < FV_MIN * x["p"]:
            continue
        z = zones(x, F)
        hit = next((k for k in ("z1", "z2") if z[k] and z[k][0] <= x["p"] <= z[k][1]), None)
        if hit:
            cand.append((x.get("tot") or 0, x, z, hit, F))
    cand.sort(key=lambda c: -c[0])
    for tot, x, z, hit, F in cand:
        if len(st["pos"]) >= MAXPOS or st["cash"] < 1:
            break
        amt = min(value / MAXPOS, st["cash"])
        pe = eur(x)
        n = amt / pe
        low = (z["z2"] or z["z1"])[0]
        stop = low * STOP
        zn = "Kaufzone 1 (aggressiv)" if hit == "z1" else "Kaufzone 2 (strategisch)"
        why = "Qualität %s, Kurs %s in %s %s – %s, fairer Wert %s (+%s %%), Gesamtscore %s" % (
            _f(x.get("ql"), 0), _f(x["p"]), zn, _f(z[hit][0]), _f(z[hit][1]), _f(F["v"]),
            _f((F["v"] / x["p"] - 1) * 100, 0), _f(tot, 0))
        st["cash"] -= amt
        st["pos"][x["s"]] = {"n": n, "kd": today, "kp": x["p"], "kpe": pe, "le": pe, "stop": stop,
                             "cur": x.get("cur"), "nm": x.get("n"), "why": why}
        tx.append({"d": today, "a": "K", "s": x["s"], "nm": x.get("n"), "n": _r(n, 4), "pe": _r(pe, 4),
                   "p": _r(x["p"], 4), "cur": x.get("cur"), "w": _r(amt), "why": why})

    value = st["cash"] + sum(ps["n"] * ps["le"] for ps in st["pos"].values())
    st["days"].append([today, _r(value), _r(msci, 4)])
    st["tx"].extend(tx)
    st["d"] = today
    return st, tx


def _f(v, d=None):
    if v is None:
        return "–"
    if d is None:
        d = 2 if abs(v) < 10 else 1 if abs(v) < 1000 else 0
    return ("{:,.%df}" % d).format(v).replace(",", "X").replace(".", ",").replace("X", ".")


def output(st, stocks):
    """Kleine Ausgabe für die Seite: Bestand mit heutigem Wert, Transaktionen, Verlauf gegen MSCI World."""
    S = {x["s"]: x for x in stocks}
    pos = []
    for sym, ps in st["pos"].items():
        x = S.get(sym) or {}
        pos.append({"s": sym, "nm": ps.get("nm") or sym, "n": _r(ps["n"], 4), "kd": ps["kd"], "kp": _r(ps["kp"], 4),
                    "kpe": _r(ps["kpe"], 4), "p": _r(x.get("p"), 4), "pe": _r(ps["le"], 4), "cur": ps.get("cur"),
                    "w": _r(ps["n"] * ps["le"]), "g": _r((ps["le"] / ps["kpe"] - 1) * 100, 1),
                    "stop": _r(ps.get("stop"), 4), "why": ps.get("why")})
    pos.sort(key=lambda p: -p["w"])
    m0 = st.get("msci0")
    days = [[d, v, _r(m / m0 * START) if (m and m0) else None] for d, v, m in st["days"]]
    return {"ts": st.get("d"), "start": st["start"], "cap": START, "cash": _r(st["cash"]), "pos": pos,
            "tx": st["tx"][-200:][::-1], "days": days,
            "rules": {"maxpos": MAXPOS, "qbuy": Q_BUY, "qsell": Q_SELL, "fvmin": FV_MIN, "stop": STOP, "cool": COOL}}


def msci_eur(charts):
    """MSCI-World-ETF (Dollar) in Euro aus den letzten Wochenwerten von charts.json (letzter Wert = letzter Schluss)."""
    try:
        u, e = charts["_URTH"][-1], charts["_EURUSD"][-1]
        return u / e if u and e and 0.5 < e < 2.5 else None
    except Exception:  # noqa: BLE001
        return None


def run(state=STATE, out=OUT, data=DATA, fvp=FV, charts=CHARTS, today=None):
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        st = json.load(open(state))
    except Exception:  # noqa: BLE001
        st = None
    if st and st.get("d") == today:
        return "heute schon gerechnet"
    stocks = json.load(open(data))["stocks"]
    fv = (json.load(open(fvp)).get("s")) or {}
    try:
        ch = json.load(open(charts))
    except Exception:  # noqa: BLE001
        ch = {}
    st, tx = step(st, stocks, fv, msci_eur(ch), today)
    with open(state, "w") as fh:
        json.dump(st, fh, separators=(",", ":"), ensure_ascii=False)
    with open(out, "w") as fh:
        json.dump(output(st, stocks), fh, separators=(",", ":"), ensure_ascii=False)
    return "%d Positionen, %d Transaktionen heute, Wert %s €" % (len(st["pos"]), len(tx), _f(st["days"][-1][1], 0))


if __name__ == "__main__":
    print(run())
