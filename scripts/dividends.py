"""Dividenden und Aktiensplits je Aktie für die Depot-Auswertung der Seite (nur Anzeige, fließt in keine Bewertung ein).

Quelle ist der ohnehin geladene Tageskursabruf (yfinance mit actions=True): Spalten „Dividends“ (je Aktie, am Ex-Tag,
um spätere Splits bereinigt wie die Kurse) und „Stock Splits“. Es gibt also keinen zusätzlichen Abruf.
Ergebnis je Aktie: {"d": [[Ex-Tag, Betrag je Aktie], …], "sp": [[Tag, Verhältnis], …]} für die letzten YEARS Jahre,
Beträge in derselben Einheit wie der Kurs (z. B. Pence bei Londoner Aktien).
"""
from datetime import datetime, timedelta, timezone

YEARS = 7          # 7 Jahre: fünf volle Jahre Wachstum plus laufendes und letztes Jahr


def _day(i):
    return i.date() if hasattr(i, "date") else i


def extract(df, last_price=None):
    """Dividenden und Splits aus einem Kurs-DataFrame. Gibt None zurück, wenn es keine gibt."""
    if df is None or getattr(df, "empty", True):
        return None
    cut = (datetime.now(timezone.utc) - timedelta(days=int(YEARS * 365.25))).date()
    out = {}
    if "Dividends" in df:
        d = df["Dividends"].dropna()
        d = d[d > 0]
        rows = [[str(_day(i)), float("%.6g" % float(v))] for i, v in d.items() if _day(i) >= cut]
        # Schutz gegen Einheitenfehler der Quelle (Dividende in Pfund, Kurs in Pence o. Ä.): Jahressumme der
        # letzten 12 Monate über 30 % des Kurses ist praktisch ausgeschlossen, durch 100 geteilt aber plausibel.
        if rows and last_price and last_price > 0:
            y1 = str(_day(df.index[-1]) - timedelta(days=365))
            ttm = sum(v for t, v in rows if t > y1)
            if ttm / last_price > 0.3 and ttm / 100 / last_price < 0.3:
                rows = [[t, float("%.6g" % (v / 100))] for t, v in rows]
        if rows:
            out["d"] = rows
    if "Stock Splits" in df:
        sp = df["Stock Splits"].dropna()
        sp = sp[(sp > 0) & (sp != 1)]
        rows = [[str(_day(i)), float("%.6g" % float(v))] for i, v in sp.items() if _day(i) >= cut]
        if rows:
            out["sp"] = rows
    return out or None
