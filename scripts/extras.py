"""Zusatzanzeigen nach dem Black-Oak-Vergleich (05.12.2026). Nur Anzeige, ohne Einfluss auf Score und Trefferquote.

gaps(df)        P8: offene Kurslücken der letzten Monate aus Tageshoch und -tief (für daily.json, Feld "gp").
changes_run()   P2: "Was hat sich geändert" – vergleicht den heutigen Stand mit dem letzten Stand eines früheren
                UTC-Tages und schreibt docs/changes.json (Ereignisse der letzten 30 Tage).
"""
import json
import os
from datetime import datetime, timezone, timedelta

import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHG_STATE = os.path.join(ROOT, "data", "changes.json")
CHG_OUT = os.path.join(ROOT, "docs", "changes.json")
DATA = os.path.join(ROOT, "docs", "data.json")
FV = os.path.join(ROOT, "docs", "fv.json")
DEPOT = os.path.join(ROOT, "docs", "musterdepot.json")
KEEP_DAYS = 30
MAX_EVENTS = 800
COOL_KINDS = ("zone", "su", "ph")   # Meldungen, die an einer Schwelle hin und her springen können
COOL_DAYS = 5                       # so lange zählt ein erneutes Springen derselben Aktie nicht als Neuigkeit


def clean_weekly(w, factor=5.0):
    """Wochenkurse ohne Kursreste aus der Zeit vor dem Börsengang. Yahoo liefert vereinzelt einen ersten Wert, der nicht
    zur Reihe passt (0300.HK: 2,49, in der Woche darauf 93,0). Springt der Kurs von einer Woche zur nächsten um mehr als
    das Fünffache, beginnt die Reihe erst danach. Die letzten 52 Wochen bleiben immer unverändert."""
    try:
        cut = 0
        for i in range(1, max(0, len(w) - 52)):
            a, b = w[i - 1], w[i]
            if a and b and not 1 / factor < b / a < factor:
                cut = i
        return w[cut:]
    except Exception:
        return w


def damp(ev_today, old, today, days=COOL_DAYS):
    """Filtert Meldungen, bei denen dieselbe Aktie in derselben Rubrik in den letzten Tagen schon gemeldet wurde."""
    cut = (datetime.strptime(today, "%Y-%m-%d") - timedelta(days=days)).strftime("%Y-%m-%d")
    seen = {(e[1], e[2]) for e in old if cut < e[0] < today}
    return [e for e in ev_today if e[2] not in COOL_KINDS or (e[1], e[2]) not in seen]


def _sig(v, n=4):
    return float("%.*g" % (n, v)) if v is not None else None


def _de(v, d=1, sign=False):
    """Zahl im deutschen Format; d=None: vier signifikante Stellen."""
    t = ("%.4g" % v) if d is None else ("%.*f" % (d, v))
    if sign and v > 0:
        t = "+" + t
    return t.replace("-", "−").replace(".", ",")


# ---------------------------------------------------------------- P8 Kurslücken
def gaps(df, days=170, min_gap=0.005):
    """Offene Kurslücken der letzten `days` Handelstage.

    Lücke nach oben am Tag i: Tief(i) > Hoch(i-1). Sie gilt als geschlossen, sobald ein späteres Tief die Oberkante
    des Vortags (Hoch(i-1)) erreicht. Lücke nach unten spiegelbildlich. Rückgabe: Liste [Tage zurück, Unterkante,
    Oberkante, Richtung (1 = nach oben, -1 = nach unten)], höchstens 6, die jüngsten zuerst. Lücken kleiner als
    `min_gap` (Anteil am Kurs) zählen nicht."""
    if df is None or "High" not in df or "Low" not in df:
        return []
    h = pd.to_numeric(df["High"], errors="coerce")
    lo = pd.to_numeric(df["Low"], errors="coerce")
    ok = h.notna() & lo.notna()
    h, lo = h[ok].iloc[-days:], lo[ok].iloc[-days:]
    n = len(h)
    if n < 20:
        return []
    H, L = h.tolist(), lo.tolist()
    out = []
    for i in range(1, n):
        if L[i] > H[i - 1] * (1 + min_gap):           # Lücke nach oben: Bereich H[i-1] .. L[i]
            a, b, d = H[i - 1], L[i], 1
            closed = any(L[j] <= a for j in range(i + 1, n))
        elif H[i] < L[i - 1] * (1 - min_gap):         # Lücke nach unten: Bereich H[i] .. L[i-1]
            a, b, d = H[i], L[i - 1], -1
            closed = any(H[j] >= b for j in range(i + 1, n))
        else:
            continue
        if not closed:
            # teilweise gefüllt: offenen Rest berechnen
            if d == 1:
                m = min(L[i + 1:] or [b])
                b = min(b, m)
            else:
                m = max(H[i + 1:] or [a])
                a = max(a, m)
            if b > a:
                out.append([n - 1 - i, _sig(a), _sig(b), d])
    out.sort(key=lambda g: g[0])
    return out[:6]


# ---------------------------------------------------------------- P2 Was hat sich geändert
def _zones(x, F):
    try:
        import musterdepot
        return musterdepot.zones(x, F)
    except Exception:
        return {"z1": None, "z2": None, "zv": None}


def zone_state(x, F):
    """Zonen-Status wie kzStat() auf der Seite: vz, kz, nv, ue, un, zw, nk oder None (keine Zonen)."""
    if not F or not F.get("v") or F.get("w") or not x.get("p"):
        return None
    z = _zones(x, F)
    p = x["p"]
    b = [q for q in (z["z1"], z["z2"]) if q]
    zv = z["zv"]
    if zv and p >= zv[0]:
        return "vz"
    if any(q[0] <= p <= q[1] for q in b):
        return "kz"
    if zv and p >= zv[0] * 0.97:
        return "nv"
    if not b:
        return "nk"
    if p > max(q[1] for q in b):
        return "ue"
    if p < min(q[0] for q in b):
        return "un"
    return "zw"


def snapshot(stocks, fv):
    S = (fv or {}).get("s") or {}
    snap = {}
    for x in stocks:
        s = x.get("s")
        if not s:
            continue
        F = S.get(s)
        an = x.get("an") or {}
        cx = x.get("cx")
        snap[s] = [_sig(x.get("tot"), 3), x.get("su"), (x.get("ph") or [None])[0], zone_state(x, F),
                   _sig((F or {}).get("v")) if F and not F.get("w") else None, an.get("rev90"),
                   _sig(x.get("p")), (cx[0] if cx and cx[1] is not None and cx[1] <= 5 else 0), x.get("n")]
    return snap


ZTXT = {"kz": "Kurs ist in eine Kaufzone gelaufen", "vz": "Kurs hat die Verkaufszone erreicht",
        "nv": "Kurs nähert sich der Verkaufszone (höchstens 3 % darunter)",
        "un": "Kurs ist unter die Kaufzonen gefallen"}


def events(prev, cur, day):
    ev = []
    for s, c in cur.items():
        p = prev.get(s)
        if not p:
            continue
        tot, su, ph, zk, fv, rv, px, cx = c[:8]
        tot0, su0, ph0, zk0, fv0, rv0, px0, cx0 = p[:8]
        if zk != zk0 and zk in ZTXT and not (zk == "nv" and zk0 == "vz"):
            ev.append([day, s, "zone", ZTXT[zk], 1 if zk == "kz" else -1 if zk == "un" else 0])
        elif zk0 == "kz" and zk == "ue":
            ev.append([day, s, "zone", "Kurs hat die Kaufzone nach oben verlassen", 0])
        if tot is not None and tot0 is not None and abs(tot - tot0) >= 5:
            ev.append([day, s, "score", "Gesamtscore %s auf %s" % (_de(tot - tot0, 0, True), _de(tot, 0)), 1 if tot > tot0 else -1])
        if su and su0 and su != su0:
            ev.append([day, s, "su", "Einordnung: %s → %s" % (su0, su), 0])
        if fv and fv0 and abs(fv / fv0 - 1) >= 0.10:
            ev.append([day, s, "fv", "Fairer Wert %s %% (neu %s)" % (_de((fv / fv0 - 1) * 100, 0, True), _de(fv, None)),
                       1 if fv > fv0 else -1])
        if rv is not None and rv0 is not None:
            if rv <= -5 < rv0:
                ev.append([day, s, "rev", "Analysten senken die Gewinnschätzung (%s %% in 90 Tagen)" % _de(rv, 1, True), -1])
            elif rv >= 5 > rv0:
                ev.append([day, s, "rev", "Analysten erhöhen die Gewinnschätzung (%s %% in 90 Tagen)" % _de(rv, 1, True), 1])
        if cx and not cx0:
            ev.append([day, s, "cx", "Golden Cross (50-Tage-Linie über 200-Tage-Linie)" if cx > 0 else
                       "Death Cross (50-Tage-Linie unter 200-Tage-Linie)", 1 if cx > 0 else -1])
        if ph and ph0 and ph != ph0 and su in ("Turnaround-Kandidat", "Qualität im Rücksetzer", "Qualitäts-Dip"):
            ev.append([day, s, "ph", "Wende: Phase %d → %d von 4" % (ph0, ph), 1 if ph > ph0 else -1])
    return ev


def depot_events(day, path=DEPOT):
    try:
        d = json.load(open(path))
    except Exception:
        return []
    out = []
    for t in d.get("tx") or []:
        if not isinstance(t, (list, dict)):
            continue
        if isinstance(t, dict):
            dt, s, kind = t.get("d"), t.get("s"), t.get("a") or t.get("t") or t.get("k")
        else:
            dt, s, kind = (t + [None] * 3)[:3]
        if dt == day and s:
            buy = str(kind).upper().startswith(("K", "B"))
            out.append([day, s, "depot", "Regel-Depot: " + ("Kauf" if buy else "Verkauf"), 1 if buy else 0])
    return out


def changes_run(stocks=None, fv=None, state_path=CHG_STATE, out_path=CHG_OUT, today=None, depot_path=DEPOT):
    """Einmal je Lauf. Hält zwei Stände: `prev` (letzter Stand eines früheren UTC-Tages) und `cur` (heute)."""
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if stocks is None:
        stocks = json.load(open(DATA))["stocks"]
    if fv is None:
        try:
            fv = json.load(open(FV))
        except Exception:
            fv = {}
    try:
        st = json.load(open(state_path))
    except Exception:
        st = {}
    snap = snapshot(stocks, fv)
    if st.get("cd") and st["cd"] != today:          # neuer Tag: gestriger letzter Stand wird Vergleichsstand
        st["prev"], st["pd"] = st.get("cur") or {}, st["cd"]
    st["cur"], st["cd"] = snap, today
    names = {s: v[8] for s, v in snap.items()}
    ev_today = events(st.get("prev") or {}, snap, today) if st.get("prev") else []
    ev_today += depot_events(today, depot_path)
    try:
        old = json.load(open(out_path)).get("ev") or []
    except Exception:
        old = []
    cut = (datetime.strptime(today, "%Y-%m-%d") - timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%d")
    keep = [e for e in old if e[0] != today and e[0] >= cut]
    ev_today = damp(ev_today, keep, today)
    allev = sorted(ev_today, key=lambda e: (e[4] == 0, e[2])) + keep
    allev = allev[:MAX_EVENTS]
    nm = {e[1]: names.get(e[1]) or e[1] for e in allev}
    os.makedirs(os.path.dirname(state_path), exist_ok=True)
    with open(state_path, "w") as f:
        json.dump(st, f, separators=(",", ":"), ensure_ascii=False)
    with open(out_path, "w") as f:
        json.dump({"d": today, "pd": st.get("pd"), "ev": allev, "n": nm}, f, separators=(",", ":"), ensure_ascii=False)
    return "%d Ereignisse heute, %d insgesamt (Vergleich mit %s)" % (len(ev_today), len(allev), st.get("pd") or "–")


if __name__ == "__main__":
    print(changes_run())
