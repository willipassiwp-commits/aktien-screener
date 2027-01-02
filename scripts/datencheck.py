"""Datencheck nach jedem Lauf: sucht Auffälligkeiten in den fertigen Dateien. Nur Anzeige, hält den Lauf nie auf.

Ausgabe docs/check.json: {"ts", "n": Zahl der Aktien, "c": [[Schlüssel, Stufe, Titel, Text, [Kürzel, höchstens 12]], ...]}
Stufe: 0 in Ordnung, 1 Hinweis, 2 Fehler. Die Seite zeigt das unter Methodik und im Menü „Mehr“.
"""
import json
import os
from datetime import date, datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
OUT = os.path.join(DOCS, "check.json")
FILES = {"charts": "Kurscharts", "daily": "Tageskurse", "kurz": "Kurzfristanalyse", "prog": "Prognose-Bausteine"}


def _load(docs, name):
    try:
        return json.load(open(os.path.join(docs, name)))
    except Exception:  # noqa: BLE001
        return None


def _workdays(a, b):
    """Werktage nach a bis einschließlich b."""
    a, b = date.fromisoformat(str(a)[:10]), date.fromisoformat(str(b)[:10])
    n = 0
    for i in range(1, max(0, (b - a).days) + 1):
        n += date.fromordinal(a.toordinal() + i).weekday() < 5
    return n


def checks(data, files, hist, fv, seg, today, minute_age=0):
    """Reine Rechnung, damit der Selbsttest sie prüfen kann."""
    S = data.get("stocks") or []
    by = {x["s"]: x for x in S}
    out = []

    def add(key, lvl, title, text, syms=()):
        syms = list(syms)
        out.append([key, lvl, title, text, syms[:12]])

    n, uni = len(S), data.get("universe") or len(S)
    miss = uni - n - (data.get("dupes") or 0)
    add("zahl", 2 if n < 0.9 * uni else 1 if miss > 15 else 0, "Anzahl der Aktien",
        "%d von %d Aktien bewertet" % (n, uni) + (", %d ohne ausreichende Daten" % miss if miss > 0 else ""))

    old = [x["s"] for x in S if x.get("d") and _workdays(x["d"], today) >= 5]
    add("alt", 2 if len(old) > 25 else 1 if old else 0, "Aktualität der Kurse",
        "%d Aktien mit einem Kurs, der fünf oder mehr Werktage alt ist" % len(old) if old else "alle Kurse aus den letzten Handelstagen", old)

    fd = [x["s"] for x in S if x.get("fd") and (date.fromisoformat(today) - date.fromisoformat(x["fd"])).days > 21]
    add("fund", 1 if fd else 0, "Aktualität der Unternehmenszahlen",
        "%d Aktien seit über drei Wochen nicht aufgefrischt" % len(fd) if fd else "alle Aktien in den letzten drei Wochen aufgefrischt", fd)

    for k, name in FILES.items():
        f = files.get(k)
        if f is None:
            add("f_" + k, 2, name, "Datei fehlt oder ist nicht lesbar")
            continue
        m = [s for s in by if s not in f]
        add("f_" + k, 2 if len(m) > 25 else 1 if m else 0, name, "fehlt bei %d Aktien" % len(m) if m else "für alle Aktien vorhanden", m)

    ch = files.get("charts") or {}
    jump, off = [], []
    for s, x in by.items():
        w = [v for v in ch.get(s) or [] if v]
        if any(not 0.2 < b / a < 5 for a, b in zip(w, w[1:])):
            jump.append(s)
        if w and x.get("p") and abs(w[-1] / x["p"] - 1) > 0.03:
            off.append(s)
    add("sprung", 1 if jump else 0, "Sprünge im Kursverlauf",
        "Kurs wechselt von einer Woche zur nächsten um mehr als das Fünffache, das ist fast immer ein Datenfehler" if jump
        else "keine unmöglichen Kurssprünge", jump)
    add("gleich", 1 if off else 0, "Kurs und Chart passen zusammen",
        "letzter Chartwert weicht über 3 % vom Kurs ab" if off else "bei allen Aktien", off)

    lg = [x["s"] for x in S if x["s"] in jump for t in x.get("T") or [] if t[0] == "long" and (t[2] or 0) > 0]
    add("lang", 1 if lg else 0, "Langfristige Kursentwicklung",
        "bekommt Punkte in der Chart-Note, obwohl die Kursreihe einen Datenfehler enthält" if lg
        else "keine Punkte aus fehlerhaften Kursreihen", lg)

    wild = []
    if hist and len(hist.get("dates") or []) >= 2:
        for s, v in (hist.get("tot") or {}).items():
            if s in by and len(v) >= 2 and v[-1] is not None and v[-2] is not None and abs(v[-1] - v[-2]) >= 12 \
                    and abs(by[s].get("p1d") or 0) < 5:
                wild.append(s)
    add("score", 1 if wild else 0, "Sprünge im Gesamtscore",
        "Score seit dem Vortag um 12 oder mehr Punkte verändert, ohne große Kursbewegung" if wild else "keine ungewöhnlichen Sprünge", wild)

    F = (fv or {}).get("s") or {}
    no = [s for s in by if not (F.get(s) or {}).get("v")]
    ext = [s for s in by if (F.get(s) or {}).get("w")]
    add("fv", 2 if len(no) > 100 else 0, "Fairer Wert",
        "%d Aktien ohne fairen Wert, %d als unsicher gekennzeichnet" % (len(no), len(ext)))

    hist_l = (((data.get("mx") or {}).get("light") or {}).get("hist")) or []
    d = [h[0] for h in hist_l]
    add("ampel", 1 if d != sorted(set(d)) else 0, "Verlauf der Marktampel",
        "doppelter oder falsch einsortierter Tag" if d != sorted(set(d)) else "jeder Handelstag genau einmal")
    add("markt", 1 if not (data.get("mx") or {}).get("light") else 0, "Marktdaten",
        "Marktampel fehlt" if not (data.get("mx") or {}).get("light") else "vorhanden, Stand %s" % ".".join(reversed(str(data["mx"].get("d") or "–").split("-"))))

    sg = len((seg or {}).get("s") or {}) if isinstance(seg, dict) else 0
    add("seg", 1 if not sg else 0, "Geschäftsbereiche (SEC)",
        "keine Daten, die US-Börsenaufsicht sperrt den Abruf" if not sg else "für %d Aktien vorhanden" % sg)
    return out


def run(docs=DOCS, out=None, today=None):
    today = today or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    data = _load(docs, "data.json")
    if not data:
        return "data.json nicht lesbar"
    c = checks(data, {k: _load(docs, k + ".json") for k in FILES}, _load(docs, "history.json"), _load(docs, "fv.json"),
               _load(docs, "seg.json"), today)
    c.sort(key=lambda q: -q[1])
    res = {"ts": datetime.now(timezone.utc).isoformat(timespec="minutes"), "n": len(data.get("stocks") or []), "c": c}
    with open(out or os.path.join(docs, "check.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    return "%d Fehler, %d Hinweise, %d in Ordnung" % tuple(sum(1 for q in c if q[1] == k) for k in (2, 1, 0))


if __name__ == "__main__":
    print(run())
