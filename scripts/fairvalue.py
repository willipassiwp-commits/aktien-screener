"""Fairer Wert je Aktie aus mehreren Bewertungsverfahren. Nur Anzeige, fließt nicht in Score oder Trefferquote ein.

Alle Verfahren rechnen einen fairen Eigenkapitalwert in der Bilanzwährung und vergleichen ihn mit dem heutigen
Börsenwert in derselben Währung. Der faire Wert je Aktie ist dann Kurs × (fairer Eigenkapitalwert ÷ Börsenwert).
So spielen Aktienzahl, ADR-Verhältnis und Untereinheiten (Pence) keine Rolle.

Nicht-Finanzwerte: DCF (Free Cashflow), Gewinn-Ansatz (faires KGV), EBIT-Vergleich (EV/EBIT der Branche),
Free-Cashflow-Rendite der Branche. Banken/Versicherer: angemessenes Kurs-Buchwert-Verhältnis aus Eigenkapitalrendite,
Kurs-Buchwert im Branchenvergleich, Gewinn-Ansatz. Fairer Wert = Median der gültigen Verfahren (mindestens zwei).
Ausgabe: docs/fv.json, wird nur bei geöffnetem Steckbrief geladen.
"""
import json
import math
import os
import time

ERP = 0.05            # Aufschlag für Aktienrisiko über dem sicheren Zins
R_MIN, R_MAX = 0.07, 0.12
R_MIN_FIN = 0.08
GT = 0.025            # Wachstum nach Jahr 10 (ewige Rente)
G_FIN = 0.03          # Dauerwachstum Banken/Versicherer
YEARS_HIGH = 5        # Jahre mit dem angesetzten Wachstum, danach Übergang bis Jahr 10
PE_RANGE, PE_RANGE_FIN = (10.0, 35.0), (6.0, 20.0)
EVEBIT_RANGE, FY_RANGE = (6.0, 35.0), (0.02, 0.12)
OUTLIER = 2.5         # Verfahren fällt raus, wenn es mehr als 2,5-fach vom Median abweicht (schrittweise)
MIN_GROUP = 8         # Mindestgröße einer Branchengruppe, sonst alle Aktien derselben Art
G_CAP = {"Slow Grower": 0.08, "Zykliker": 0.08, "Average Grower": 0.15, "Fast Grower": 0.20}   # wie im Regelwerk
CYC_IND = {"Semiconductors", "Computer Hardware", "Semiconductor Equipment & Materials"}   # zyklische Branchen ohne Zykliker-Einstufung
GF_RANGE = (0.75, 1.35)   # Wachstumsanpassung der Branchen-Bewertungsfaktoren
WIDE = (0.4, 2.5)         # fairer Wert so weit vom Kurs → Hinweis auf der Seite
SCEN = {"b": dict(gm=0.6, gd=-0.02, dr=0.01, mm=0.8), "u": dict(gm=1.4, gd=0.02, dr=-0.01, mm=1.2)}


def num(v):
    try:
        v = float(v)
        return v if math.isfinite(v) else None
    except (TypeError, ValueError):
        return None


def first(a):
    for v in (a or [])[:1]:
        return num(v)
    return None


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def median(v):
    v = sorted(x for x in v if x is not None)
    if not v:
        return None
    n = len(v)
    return v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2


def dcf(fcf0, g, r, gt=GT, years=10, high=YEARS_HIGH):
    """Barwert der Free Cashflows: `high` Jahre Wachstum g, danach linear bis Jahr `years` auf gt, dann ewige Rente."""
    if r <= gt:
        return None
    pv, f = 0.0, fcf0
    for t in range(1, years + 1):
        gr = g if t <= high else g + (gt - g) * (t - high) / (years - high)
        f *= 1 + gr
        pv += f / (1 + r) ** t
    return pv + f * (1 + gt) / (r - gt) / (1 + r) ** years


def implied_growth(fcf0, r, nd, mcf):
    """Welches Wachstum (Jahre 1–5) steckt im heutigen Börsenwert? None, wenn außerhalb von −30 … +80 % p. a."""
    if not (fcf0 and fcf0 > 0 and mcf and mcf > 0):
        return None
    target = mcf + nd
    lo, hi = -0.30, 0.80
    flo, fhi = dcf(fcf0, lo, r), dcf(fcf0, hi, r)
    if flo is None or fhi is None or not (flo <= target <= fhi):
        return None
    for _ in range(60):
        mid = (lo + hi) / 2
        if dcf(fcf0, mid, r) < target:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def disc_rate(rf, beta, fin=False):
    b = clamp(beta if beta is not None else 1.0, 0.7, 1.8)
    return clamp(rf + b * ERP, R_MIN_FIN if fin else R_MIN, R_MAX), b


def inputs(x, f, rates):
    """Kennzahlen einer Aktie in Bilanzwährung. Gibt None zurück, wenn Börsenwert oder Währung fehlen."""
    fc = f.get("finCurrency") or f.get("currency")
    mc = num(x.get("mc"))
    if not mc or fc not in rates or not rates.get(fc):
        return None
    y = f.get("y") or {}
    mcf = mc * 1e9 / rates[fc]                   # Börsenwert in Bilanzwährung (rates = US-Dollar je Einheit)
    rev = [num(v) for v in (f.get("revenue") or [])]
    fcf = [num(v) for v in (f.get("fcf") or [])]
    margins = [fc_ / rv for rv, fc_ in zip(rev[:4], fcf[:4]) if rv and rv > 0 and fc_ is not None]
    nm = num(y.get("profitMargins"))
    ni_ = [num(v) for v in (f.get("netIncome") or [])]
    eb_ = [num(v) for v in (f.get("ebit") or [])]
    nmh = median([n / rv for rv, n in zip(rev[:4], ni_[:4]) if rv and rv > 0 and n is not None])
    omh = median([e / rv for rv, e in zip(rev[:4], eb_[:4]) if rv and rv > 0 and e is not None])
    # Spitzengewinne bei Zyklikern (Rohstoffe, Speicherchips): liegt die heutige Nettomarge bei Zyklikern über
    # 1,3 × dem Schnitt der Abschlüsse oder bei Chip-/Hardwarefirmen über 2,5 × (bei zuvor profitablen Firmen), wird mit dem
    # Schnitt gerechnet (pk = heutige ÷ übliche Marge, höchstens 2). Firmen, die erst profitabel werden, sind ausgenommen.
    pk = 1.0
    peak = 1.3 if x.get("cat") == "Zykliker" else 2.5 if (f.get("industry") or "") in CYC_IND else None
    if peak and nm is not None and nmh and nmh >= 0.03 and nm > nmh * peak:
        pk = min(nm / nmh, 2.0)
        nm = nm / pk
    # Normalisierte Cashflow-Marge: Mittel aus Free-Cashflow-Marge der letzten Jahre (Median) und heutiger
    # Nettomarge. Gleicht Investitionsspitzen (z. B. Rechenzentren) und Einmalzahlungen aus.
    fm = median(margins)
    if fm is not None and nm is not None:
        fm = (fm + max(nm, 0.0)) / 2
    # Wachstum für den DCF: Umsatzschätzung der Analysten (Mittel der nächsten Jahre), sonst Umsatzwachstum der
    # letzten Abschlüsse; begrenzt auf −5 … +20 % p. a.
    est = [num(v) for v in (f.get("revEstYrs") or []) if num(v) is not None and -0.3 <= num(v) <= 0.5]
    if not est and num(f.get("revGrowthEst")) is not None and -0.3 <= num(f.get("revGrowthEst")) <= 0.5:
        est = [num(f.get("revGrowthEst"))]       # Schätzungen über +50 % oder unter −30 % gelten als Datenfehler
    g = sum(est) / len(est) if est else None
    gsrc = "est"
    if g is None:
        rv_ = [v for v in rev if v]
        g = (rv_[0] / rv_[-1]) ** (1 / (len(rv_) - 1)) - 1 if len(rv_) >= 3 and rv_[-1] > 0 else 0.0
        gsrc = "hist"
    g = clamp(g, -0.05, G_CAP.get(x.get("cat"), 0.15))
    rev_ttm = num(y.get("totalRevenue")) or (rev[0] if rev else None)
    debt = num(y.get("totalDebt")) if num(y.get("totalDebt")) is not None else first(f.get("totalDebt"))
    cash = num(y.get("totalCash")) if num(y.get("totalCash")) is not None else first(f.get("cash"))
    om = num(y.get("operatingMargins"))
    if pk > 1 and om is not None and omh and omh > 0 and om > omh:
        om = max(omh, om / pk)
    ebit = rev_ttm * om if (rev_ttm and om is not None) else first(f.get("ebit"))
    eq = [num(v) for v in (f.get("equity") or [])]
    ni = [num(v) for v in (f.get("netIncome") or [])]
    roes = [n / e for n, e in zip(ni[:3], eq[:3]) if n is not None and e and e > 0]
    return dict(
        mcf=mcf, fc=fc, rev=rev_ttm, fcfm=fm, fcfm_raw=median(margins), nm=nm, gsrc=gsrc,
        fcf_pos=sum(1 for v in fcf[:4] if v is not None and v > 0), fcf_n=len([v for v in fcf[:4] if v is not None]), fcf0=fcf[0] if fcf else None,
        nd=(debt or 0.0) - (cash or 0.0), ebit=ebit, eq0=eq[0] if eq else None, roe=median(roes),
        beta=num(y.get("beta")), pk=pk,
        pe=num(x.get("pe")) * pk if (x.get("es") != "loss" and num(x.get("pe"))) else None, hpe=num(x.get("hpe")),
        g=g, cyc=x.get("cat") == "Zykliker", fin=x.get("fin") or "", sec=x.get("sec") or "",
    )


def peer_tables(items):
    """Branchen-Mediane: KGV, EV/EBIT, FCF-Rendite (Nicht-Finanzwerte), KBV und Eigenkapitalrendite (Finanzwerte)."""
    groups = {}

    def add(kind, key, v):
        if v is not None:
            groups.setdefault((kind, key), []).append(v)
            groups.setdefault((kind, "*"), []).append(v)

    for s, I in items.items():
        fin = I["fin"]
        grp = ("F:" + fin) if fin else I["sec"]
        add("g", grp, I["g"])
        if I["pe"] and 0 < I["pe"] < 150:
            add("pe", grp, I["pe"])
        if fin:
            if I["eq0"] and I["eq0"] > 0:
                add("pb", grp, I["mcf"] / I["eq0"])
            if I["roe"] is not None:
                add("roe", grp, I["roe"])
            continue
        if I["ebit"] and I["ebit"] > 0 and I["mcf"] + I["nd"] > 0:
            add("evebit", grp, (I["mcf"] + I["nd"]) / I["ebit"])
        if I["fcf0"] and I["fcf0"] > 0:
            add("fy", grp, I["fcf0"] / I["mcf"])

    def look(kind, I):
        grp = ("F:" + I["fin"]) if I["fin"] else I["sec"]
        v = groups.get((kind, grp)) or []
        if len(v) >= MIN_GROUP:
            return median(v), grp, len(v)
        allv = [w for (k, g_), vals in groups.items() if k == kind and g_ != "*"
                and (g_.startswith("F:") == bool(I["fin"])) for w in vals]
        return (median(allv), "alle", len(allv)) if allv else (None, None, 0)
    return look


def methods(I, look, rf, sc=None):
    """Faire Eigenkapitalwerte je Verfahren. sc: Szenario (Wachstum, Zins, Bewertungsfaktoren verschoben)."""
    sc = sc or dict(gm=1.0, gd=0.0, dr=0.0, mm=1.0)
    fin = bool(I["fin"])
    r, b = disc_rate(rf, I["beta"], fin)
    r = max(r + sc["dr"], (R_MIN_FIN if fin else R_MIN) - 0.01)
    mm = sc["mm"]
    out, why = {}, {}
    g = I["g"] * sc["gm"] if I["g"] > 0 else I["g"] + sc["gd"]
    # Wachstum gegen die Vergleichsgruppe: wer langsamer wächst, verdient einen niedrigeren Bewertungsfaktor
    g_med, _, _ = look("g", I)
    gf = clamp(((1 + I["g"]) / (1 + g_med)) ** 5, *GF_RANGE) if (g_med is not None and not fin) else 1.0
    # Gewinn-Ansatz: faires KGV aus eigenem Schnitt und Branche
    pe_med, pe_grp, pe_n = look("pe", I)
    if I["pe"] and I["pe"] > 0:
        lo, hi = PE_RANGE_FIN if fin else PE_RANGE
        own = I["hpe"] if I["hpe"] and I["hpe"] > 0 else None
        if own and pe_med:
            own = min(own, pe_med * 1.5)        # eigener Schnitt höchstens 1,5 × Branche (alte Übertreibungen dämpfen)
        cands = [v for v in (own, pe_med) if v]
        if cands:
            fpe = clamp(sum(cands) / len(cands) * gf, lo, hi) * mm
            out["pe"] = I["mcf"] * fpe / I["pe"]
            why["pe"] = dict(fpe=fpe, hpe=I["hpe"], med=pe_med, grp=pe_grp, gf=gf)
    else:
        why["pe"] = "Verlust oder kein KGV"
    if fin:
        roe = I["roe"]
        if roe is not None and I["eq0"] and I["eq0"] > 0:
            roe_c = clamp(roe * (1 + (sc["gm"] - 1) * 0.375), -0.2, 0.35)   # Szenario: Rendite ±15 %
            if roe_c > G_FIN:
                pb = clamp((roe_c - G_FIN) / (r - G_FIN), 0.3, 4.0)
                out["pbj"] = pb * I["eq0"]
                why["pbj"] = dict(roe=roe_c, r=r, g=G_FIN, pb=pb)
            else:
                why["pbj"] = "Eigenkapitalrendite unter dem Dauerwachstum"
            pb_med, pb_grp, _ = look("pb", I)
            roe_med, _, _ = look("roe", I)
            if pb_med and roe_med and roe_med > 0:
                pbp = pb_med * clamp(roe_c / roe_med, 0.5, 2.0) * mm
                out["pbp"] = pbp * I["eq0"]
                why["pbp"] = dict(pb=pbp, med=pb_med, roe_med=roe_med, grp=pb_grp)
        else:
            why["pbj"] = why["pbp"] = "Eigenkapital oder Eigenkapitalrendite fehlt"
        return out, why, dict(r=r, beta=b, g=G_FIN)
    # Bilanz mit Kundengeldern oder Finanzsparte (Börsen, Autobauer, Mischkonzerne): Nettoschulden über 1,25 × oder
    # Nettokasse über 0,5 × Börsenwert sind nicht aussagekräftig → keine Verfahren, die Nettoschulden abziehen.
    if not (-0.5 <= I["nd"] / I["mcf"] <= 1.25):
        why["dcf"] = why["evebit"] = "Nettoschulden nicht aussagekräftig (Kundengelder oder Finanzsparte in der Bilanz)"
        I = dict(I, ebit=None, nd_bad=True)
    # DCF auf den normalisierten Free Cashflow
    fcfn = I["rev"] * I["fcfm"] if (I["rev"] and I["fcfm"] is not None) else None
    if I.get("nd_bad"):
        pass
    elif fcfn and fcfn > 0 and I["fcf_pos"] >= 2 and I["fcf_n"] >= 2:
        if I["cyc"]:
            g = min(g, 0.02)                    # Zykliker wachsen über den Zyklus kaum: höchstens 2 % p. a. im DCF
        v = dcf(fcfn, g, r)
        if v:
            out["dcf"] = v - I["nd"]
            why["dcf"] = dict(fcf=fcfn, m=I["fcfm"], mr=I["fcfm_raw"], nm=I["nm"], g=g, gs=I["gsrc"], r=r, gt=GT)
    else:
        why["dcf"] = "Free Cashflow negativ oder zu kurze Historie"
    ev_med, ev_grp, _ = look("evebit", I)
    if I.get("nd_bad"):
        pass
    elif I["ebit"] and I["ebit"] > 0 and ev_med:
        mult = clamp(ev_med * gf, *EVEBIT_RANGE) * mm
        out["evebit"] = mult * I["ebit"] - I["nd"]
        why["evebit"] = dict(mult=mult, med=ev_med, ebit=I["ebit"], grp=ev_grp, gf=gf)
    else:
        why["evebit"] = "Operativer Gewinn negativ"
    fy_med, fy_grp, _ = look("fy", I)
    if fcfn and fcfn > 0 and fy_med and I["fcf_pos"] >= 2:
        y_ = clamp(fy_med / gf, *FY_RANGE) / mm
        out["fy"] = fcfn / y_
        why["fy"] = dict(y=y_, med=fy_med, fcf=fcfn, grp=fy_grp, gf=gf)
    return out, why, dict(r=r, beta=b, g=g, fcfn=fcfn)


def combine(vals):
    """Median der Verfahren; schrittweise fällt der stärkste Ausreißer raus (mehr als OUTLIER-fach vom Median aller)."""
    v = {k: x for k, x in vals.items() if x is not None and x > 0}
    dropped = []
    while len(v) >= 3:                       # schrittweise den stärksten Ausreißer entfernen
        med = median(list(v.values()))
        k = max(v, key=lambda k_: abs(math.log(v[k_] / med)))
        if v[k] > med * OUTLIER or v[k] < med / OUTLIER:
            dropped.append(k)
            v.pop(k)
        else:
            break
    if len(v) < 2:
        return None, v, dropped
    if len(v) == 2 and max(v.values()) > min(v.values()) * OUTLIER:   # nur zwei Verfahren, die sich widersprechen
        return None, v, dropped
    return median(list(v.values())), v, dropped


def one(s, x, f, rates, look, rf):
    I = inputs(x, f, rates)
    p = num(x.get("p"))
    if not I or not p:
        return None
    vals, why, par = methods(I, look, rf)
    fair, used, dropped = combine(vals)
    y = f.get("y") or {}
    an = None
    tm = num(y.get("targetMeanPrice"))
    if tm and tm > 0:
        an = dict(m=round(tm, 2), h=num(y.get("targetHighPrice")), l=num(y.get("targetLowPrice")),
                  md=num(y.get("targetMedianPrice")), n=int(num(y.get("numberOfAnalystOpinions")) or 0))
    k = p / I["mcf"]                         # Eigenkapitalwert (Bilanzwährung) → Kurs je Aktie
    o = dict(d=time.strftime("%Y-%m-%d"), p=p, fin=I["fin"], an=an,
             m={m: [round(v * k, 2), m in used, m in dropped] for m, v in vals.items() if v is not None},
             x={m: w for m, w in why.items() if isinstance(w, str)})
    mk = {"r": round(par["r"], 4), "beta": round(par["beta"], 2), "g": round(par["g"], 4)}
    if not I["fin"] and not (-0.5 <= I["nd"] / I["mcf"] <= 1.25):
        mk["ndx"] = 1                         # Nettoschulden nicht aussagekräftig: keine EV-Kennzahlen
        mk["pe"] = num(x.get("pe")) if x.get("es") != "loss" else None
    elif not I["fin"]:
        fcfn = par.get("fcfn")
        mk.update(fcfm=I["fcfm"] and round(I["fcfm"], 4),
                  gi=(lambda g_: g_ is not None and round(g_, 4))(implied_growth(fcfn, par["r"], I["nd"], I["mcf"])))
        if I["fcf0"] and I["fcf0"] > 0:
            mk["fy"] = round(I["fcf0"] / I["mcf"], 4)
            mk["evf"] = round((I["mcf"] + I["nd"]) / I["fcf0"], 1)
        if I["ebit"] and I["ebit"] > 0:
            mk["evebit"] = round((I["mcf"] + I["nd"]) / I["ebit"], 1)
        mk["nd"] = round(I["nd"] / I["mcf"], 3)
    else:
        mk.update(roe=I["roe"] and round(I["roe"], 4), pb=I["eq0"] and I["eq0"] > 0 and round(I["mcf"] / I["eq0"], 2))
    mk["pe"] = num(x.get("pe")) if x.get("es") != "loss" else None
    if I["pk"] > 1:
        mk["pk"] = round(I["pk"], 2)          # Spitzengewinne herausgerechnet
    o["k"] = mk
    o["a"] = {m: {kk: (round(vv, 4) if isinstance(vv, float) else vv) for kk, vv in w.items()}
              for m, w in why.items() if isinstance(w, dict)}
    for kk in ("fcf", "ebit"):                # Absolute Größen in Mrd. Bilanzwährung (nur zur Erklärung)
        for w in o["a"].values():
            if kk in w and isinstance(w[kk], (int, float)):
                w[kk] = round(w[kk] / 1e9, 3)
    o["fc"] = I["fc"]
    try:
        hh = history(f)
        if hh:
            o["h"] = hh
    except Exception:  # noqa: BLE001
        pass
    if fair is None:
        o["v"] = None
        o["why"] = ("Die Verfahren widersprechen sich zu stark (Faktor %s)" % ("%.1f" % (max(used.values()) / min(used.values()))).replace(".", ",")
                    if len(used) >= 2 else "Zu wenige verlässliche Verfahren (%d von mindestens 2)" % len(used))
        return o
    o["v"] = round(fair * k, 2)
    sc = {}
    for nm, S in SCEN.items():
        v2, _, _ = methods(I, look, rf, S)
        f2, _, _ = combine({m: v2.get(m) for m in used})
        sc[nm] = round(f2 * k, 2) if f2 else None
    if sc.get("b") and sc.get("u") and sc["b"] <= o["v"] <= sc["u"]:
        o["b"], o["u"] = sc["b"], sc["u"]
    q = o["v"] / p
    if q < WIDE[0] or q > WIDE[1]:
        o["w"] = 1                            # ungewöhnlich weit vom Kurs: Seite zeigt einen Hinweis
    vs = [v for v in used.values()]
    o["sp"] = round(max(vs) / min(vs), 2)     # Spannweite der Verfahren (groß = unsicher)
    return o


def history(f):
    """Finanzen in Bildern: Jahreswerte (älteste zuerst, Mrd. Bilanzwährung), Schätzungen, Quartale."""
    def arr(k, n):
        v = [num(x) for x in (f.get(k) or [])][:n]
        return v + [None] * (n - len(v))
    yrs = [str(d)[:10] for d in (f.get("incDates") or [])]
    rev = arr("revenue", len(yrs))
    keep = [i for i in range(len(yrs)) if rev[i]]
    if len(keep) < 2:
        return None
    ebit, ni, fcf, eq, debt = (arr(k, len(yrs)) for k in ("ebit", "netIncome", "fcf", "equity", "totalDebt"))

    def b(v):
        return None if v is None else round(v / 1e9, 4)
    h = {"d": [yrs[i] for i in keep][::-1], "rev": [b(rev[i]) for i in keep][::-1], "ebit": [b(ebit[i]) for i in keep][::-1],
         "ni": [b(ni[i]) for i in keep][::-1], "fcf": [b(fcf[i]) for i in keep][::-1]}
    ro = []
    for i in keep:                            # Kapitalrendite wie im Regelwerk: EBIT × 0,75 ÷ (Eigenkapital + Schulden)
        cap = (eq[i] or 0) + (debt[i] or 0)
        ro.append(round(ebit[i] * 0.75 / cap, 4) if (ebit[i] is not None and eq[i] and cap > 0) else None)
    h["roic"] = ro[::-1]
    est = [num(v) for v in (f.get("revEstYrs") or [])]
    e, base = [], rev[keep[0]]
    for g in est[:2]:                         # Umsatzschätzung laufendes und nächstes Geschäftsjahr
        if g is None or not -0.3 <= g <= 0.5:
            break
        base = base * (1 + g)
        e.append(round(base / 1e9, 4))
    if e:
        h["est"] = e
    qd = [str(d)[:10] for d in (f.get("qDates") or [])]
    qr = [num(v) for v in (f.get("qRev") or [])][:len(qd)]
    if len(qd) >= 3 and sum(1 for v in qr if v) >= 3:
        qe = ([num(v) for v in (f.get("qEbit") or [])] + [None] * len(qd))[:len(qd)]
        h["q"] = {"d": qd[::-1], "rev": [b(v) for v in qr][::-1], "ebit": [b(v) for v in qe][::-1]}
    return h


def risk_free(MD):
    try:
        tn = MD.get("^TNX")
        v = float(tn["Close"].dropna().iloc[-1]) / 100
        if 0.005 <= v <= 0.09:
            return v
    except Exception:  # noqa: BLE001
        pass
    return 0.042


def run(stocks, cache, rates, MD, path):
    rf = risk_free(MD or {})
    items = {}
    for x in stocks:
        f = cache.get(x["s"]) or {}
        try:
            I = inputs(x, f, rates)
        except Exception:  # noqa: BLE001
            I = None
        if I:
            items[x["s"]] = I
    look = peer_tables(items)
    out, err = {}, 0
    for x in stocks:
        try:
            o = one(x["s"], x, cache.get(x["s"]) or {}, rates, look, rf)
            if o:
                out[x["s"]] = o
        except Exception as e:  # noqa: BLE001
            err += 1
            if err <= 5:
                print("Fairer Wert fehlgeschlagen:", x["s"], type(e).__name__, e, flush=True)
    res = {"rf": round(rf, 4), "erp": ERP, "gt": GT, "ts": time.strftime("%Y-%m-%d %H:%M"), "s": out}
    with open(path, "w") as fh:
        json.dump(res, fh, separators=(",", ":"), ensure_ascii=False)
    return sum(1 for o in out.values() if o.get("v")), len(out)


if __name__ == "__main__":       # Probelauf mit vorhandenen Daten: python3 scripts/fairvalue.py /tmp/fv.json
    import sys
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    d = json.load(open(os.path.join(root, "docs", "data.json")))
    c = json.load(open(os.path.join(root, "data", "fundamentals.json")))
    print(run(d["stocks"], c, json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}, {}, sys.argv[1]))
