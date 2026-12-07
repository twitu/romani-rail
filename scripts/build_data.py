#!/usr/bin/env python3
"""Build public/data/rail.json from the Indian Railways GTFS feed.

Source: https://github.com/Neo2308/indianrailways-gtfs (no license stated; the
data is scraped from the railway's public timetable service).

Usage: python3 scripts/build_data.py [--gtfs DIR] [--today YYYYMMDD]
If --gtfs is missing, the feed is downloaded to scripts/.cache/.
Standard library only.
"""
import argparse, collections, csv, io, json, os, re, sys, urllib.request, zipfile, datetime

FEED_URL = "https://github.com/Neo2308/indianrailways-gtfs/raw/refs/heads/main/gtfs/gtfs.zip"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AB = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

# Nice names for stations whose feed names are truncated or odd.
NAMES = {
    "HWH": "Howrah Jn", "SDAH": "Sealdah", "KOAA": "Kolkata Terminal", "SHM": "Shalimar",
    "NDLS": "New Delhi", "DLI": "Old Delhi", "NZM": "Hazrat Nizamuddin", "ANVT": "Anand Vihar Terminal",
    "DEE": "Delhi Sarai Rohilla", "CSMT": "Mumbai CSMT", "LTT": "Lokmanya Tilak Terminus",
    "BDTS": "Bandra Terminus", "MMCT": "Mumbai Central", "DR": "Dadar", "MAS": "Chennai Central",
    "MS": "Chennai Egmore", "SBC": "Bengaluru City (KSR)", "YPR": "Yesvantpur Jn", "BNC": "Bengaluru Cantt",
    "SC": "Secunderabad Jn", "HYB": "Hyderabad Deccan (Nampally)", "KCG": "Kacheguda", "PUNE": "Pune Jn",
    "ADI": "Ahmedabad Jn", "JP": "Jaipur Jn", "LKO": "Lucknow Charbagh", "LJN": "Lucknow Jn",
    "PNBE": "Patna Jn", "GHY": "Guwahati", "BBS": "Bhubaneswar", "VSKP": "Visakhapatnam Jn",
    "BZA": "Vijayawada Jn", "TVC": "Thiruvananthapuram Central", "ERS": "Ernakulam Jn",
    "CBE": "Coimbatore Jn", "MDU": "Madurai Jn", "NGP": "Nagpur Jn", "BPL": "Bhopal Jn",
    "CNB": "Kanpur Central", "BSB": "Varanasi Jn", "PRYJ": "Prayagraj Jn", "GKP": "Gorakhpur Jn",
    "JAT": "Jammu Tawi", "ASR": "Amritsar Jn", "CDG": "Chandigarh", "UDZ": "Udaipur City",
    "JU": "Jodhpur Jn", "BKN": "Bikaner Jn", "AII": "Ajmer Jn", "RNC": "Ranchi Jn", "TATA": "Tatanagar Jn",
    "NJP": "New Jalpaiguri", "DBRG": "Dibrugarh", "KYN": "Kalyan Jn", "MAO": "Madgaon Jn",
    "SBP": "Sambalpur", "PURI": "Puri", "RJT": "Rajkot Jn", "BVC": "Bhavnagar Terminus",
    "ST": "Surat", "BRC": "Vadodara Jn", "INDB": "Indore Jn", "JBP": "Jabalpur",
    "DDN": "Dehradun", "HW": "Haridwar Jn", "KGM": "Kathgodam", "TPTY": "Tirupati", "MYS": "Mysuru Jn",
    "UBL": "Hubballi Jn", "SGNR": "Shri Ganganagar", "GWL": "Gwalior Jn", "AGC": "Agra Cantt",
    "MTJ": "Mathura Jn", "VGLJ": "Jhansi Jn", "KTE": "Katni Jn", "NGT": "Nagapattinam", "CAN": "Kannur",
    "CLT": "Kozhikode", "MAQ": "Mangaluru Central", "MAJN": "Mangaluru Jn", "KYQ": "Kamakhya Jn",
    "AGTL": "Agartala", "SGUJ": "Siliguri Jn", "BWN": "Barddhaman Jn", "ASN": "Asansol Jn",
    "DHN": "Dhanbad Jn", "GAYA": "Gaya Jn", "MFP": "Muzaffarpur Jn", "DBG": "Darbhanga Jn",
    "RXL": "Raxaul Jn", "SPJ": "Samastipur Jn", "BJU": "Barauni Jn", "KIR": "Katihar Jn",
    "BE": "Bareilly", "MB": "Moradabad", "LDH": "Ludhiana Jn", "FZR": "Firozpur Cantt",
    "SLN": "Sultanpur Jn", "AY": "Ayodhya Dham Jn", "DDU": "Pt DD Upadhyaya Jn",
    "R": "Raipur Jn", "BSL": "Bhusaval Jn", "NK": "Nashik Road", "SUR": "Solapur",
    "KOP": "Kolhapur CSMT", "G": "Gondia Jn", "WL": "Warangal", "KZJ": "Kazipet Jn", "TPJ": "Tiruchchirappalli Jn", "QLN": "Kollam Jn", "SA": "Salem Jn", "ED": "Erode Jn", "TJ": "Thanjavur Jn",
    "RMM": "Rameswaram", "CAPE": "Kanniyakumari", "NCJ": "Nagercoil Jn", "JTJ": "Jolarpettai",
}

# City groups: a traveller thinks "Kolkata", not "Howrah vs Sealdah".
CITIES = {
    "Kolkata": ["HWH", "SDAH", "KOAA", "SHM", "BNJ"],
    "Delhi": ["NDLS", "DLI", "NZM", "ANVT", "DEE", "DSA", "DSB"],
    "Mumbai": ["CSMT", "LTT", "BDTS", "MMCT", "DR", "BVI", "TNA"],
    "Chennai": ["MAS", "MS", "MSB"],
    "Bengaluru": ["SBC", "YPR", "BNC", "KJM"],
    "Hyderabad": ["SC", "HYB", "KCG"],
    "Pune": ["PUNE", "SVJR"],
    "Lucknow": ["LKO", "LJN"],
    "Patna": ["PNBE", "RJPB", "DNR"],
    "Varanasi": ["BSB", "BSBS"],
    "Guwahati": ["GHY", "KYQ"],
    "Ahmedabad": ["ADI", "SBI"],
    "Kanpur": ["CNB", "CPA"],
    "Jaipur": ["JP"],
    "Ernakulam / Kochi": ["ERS", "ERN", "ERG"],
}

CHAIR = re.compile(r"SHATABDI|JANSHATABDI|JAN SHATABDI|VANDE|INTERCITY|INTERCTY|DOUBLE DECK|TEJAS|GATIMAAN|\bJS\b|\bDD\b")
SLEEPER_VB = re.compile(r"SLEEPER")
LOCAL = re.compile(r"MEMU|DEMU|\bEMU|DMU|LOCAL|PASS|PSGR|SUBURBAN|\bSUB\b|MRTS|SHUTTLE|CARGO|GOODS|PARCEL|FREIGHT|LIGHT ENG|EMPTY|TRIAL|INSPECTION")
PREMIUM = re.compile(r"RAJDHANI|DURONTO|GARIB|HUMSAFAR|VANDE.*SLEEPER|AMRIT|SAMPARK KRANTI|TEJAS")


def mins(s):
    h, m, _ = s.split(":")
    return int(h) * 60 + int(m)


SMALL = {"jn", "of", "and", "cantt", "ct", "cst", "ksr"}
KEEP_UP = {"CSMT", "CSTM", "KSR", "II", "III", "IV", "SF", "AC", "ICF", "MGR", "DR", "PNB", "UP", "AP", "MP", "HP"}


def title(s):
    s = re.sub(r"\s+", " ", s.strip())
    out = []
    for w in s.split(" "):
        base = w.strip(".,()")
        if base.upper() in KEEP_UP:
            out.append(w.upper())
        elif base.upper() in ("JN", "JN."):
            out.append("Jn")
        else:
            out.append(w.capitalize() if not re.search(r"[-/]", w) else "-".join(p.capitalize() for p in w.split("-")))
    return " ".join(out)


WORDS = {"EXP": "Express", "EXPRES": "Express", "EXPRESS": "Express", "EX": "Express", "SPL": "Special", "SPCL": "Special",
         "SF": "SF", "SUPERFAST": "Superfast", "FAST": "Fast", "MAIL": "Mail", "DR": "Dr", "UP": "Up", "DN": "Dn", "AC": "AC", "FTR": "Festival"}
COMMON = {"EXP", "EXPRESS", "SF", "SPL", "MAIL", "FAST", "UP", "DN", "AC", "EX", "DR", "FTR", "RAJYA", "RANI", "KING", "JAN", "SETU", "NEEL", "SEVA", "PINK", "KAVI", "BAGH", "GOA", "MEGA"}


def train_title(raw, codes):
    """Title-case a train name; keep station codes (HWH, PNBE) upper case."""
    out = []
    for w in re.split(r"([\s\-/]+)", raw.strip()):
        u = w.upper()
        if not w or re.fullmatch(r"[\s\-/]+", w):
            out.append(w)
        elif u in WORDS:
            out.append(WORDS[u])
        elif u in codes and len(u) <= 4 and u not in COMMON and u.isalpha():
            out.append(u)
        else:
            out.append(w.capitalize())
    return re.sub(r"\s+", " ", "".join(out)).strip()


def load_feed(gtfs_dir):
    if gtfs_dir:
        return lambda n: open(os.path.join(gtfs_dir, n), newline="", encoding="utf-8")
    cache = os.path.join(ROOT, "scripts", ".cache")
    os.makedirs(cache, exist_ok=True)
    zp = os.path.join(cache, "gtfs.zip")
    if not os.path.exists(zp):
        print("downloading", FEED_URL, file=sys.stderr)
        urllib.request.urlretrieve(FEED_URL, zp)
    z = zipfile.ZipFile(zp)
    return lambda n: io.TextIOWrapper(z.open(n), encoding="utf-8", newline="")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gtfs")
    ap.add_argument("--today", default=datetime.date.today().strftime("%Y%m%d"))
    ap.add_argument("--out", default=os.path.join(ROOT, "public", "data", "rail.json"))
    a = ap.parse_args()
    op = load_feed(a.gtfs)

    stops = {r["stop_id"]: r for r in csv.DictReader(op("stops.txt"))}
    routes = {r["route_id"]: r for r in csv.DictReader(op("routes.txt"))}
    trips = list(csv.DictReader(op("trips.txt")))
    feed = next(csv.DictReader(op("feed_info.txt")))
    st = collections.defaultdict(list)
    for r in csv.DictReader(op("stop_times.txt")):
        st[r["trip_id"]].append(r)

    # Verify that the running days parsed from the service id equal calendar.txt.
    cal = {r["service_id"]: r for r in csv.DictReader(op("calendar.txt"))}
    days_full = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    for sid, r in cal.items():
        m = re.match(r"(.*)_(\d{8})-(\d{8})$", sid)
        toks = set(m.group(1).split("-"))
        assert [int(r[k]) for k in days_full] == [1 if x in toks else 0 for x in AB], sid

    kept, dropped = [], collections.Counter()
    # Regular services share the feed's horizon. Anything that ends well before it is a dated special.
    sid_end = lambda x: (re.match(r".*_(\d{8})-(\d{8})$", x["service_id"]) or [None] * 3)[2]
    horizon = collections.Counter(filter(None, map(sid_end, trips))).most_common(1)[0][0]
    cutoff = (datetime.datetime.strptime(horizon, "%Y%m%d") - datetime.timedelta(days=60)).strftime("%Y%m%d")
    print("feed horizon", horizon, "special-train cutoff", cutoff, file=sys.stderr)
    for t in trips:
        m = re.match(r"(.*)_(\d{8})-(\d{8})$", t["service_id"])
        if not m:
            dropped["badservice"] += 1
            continue
        start, end = m.group(2), m.group(3)
        if end < a.today or start > end:
            dropped["expired_or_invalid"] += 1
            continue
        if end < cutoff:
            dropped["short_special"] += 1
            continue
        no = t["route_id"]
        name = routes[no]["route_long_name"].upper()
        if no[0] not in "012":
            dropped["number_class"] += 1
            continue
        if LOCAL.search(name):
            dropped["local_goods"] += 1
            continue
        if CHAIR.search(name) and not SLEEPER_VB.search(name):
            dropped["chair_car"] += 1
            continue
        rows = st.get(t["trip_id"], [])
        if len(rows) < 2:
            dropped["too_short"] += 1
            continue
        toks = set(m.group(1).split("-"))
        mask = sum(1 << i for i, x in enumerate(AB) if x in toks)
        kept.append((t, name, mask, rows, 0 if PREMIUM.search(name) else 1))

    used = sorted({r["stop_id"] for _, _, _, rows, _ in kept for r in rows})
    idx = {c: i for i, c in enumerate(used)}
    stations = []
    for c in used:
        s = stops[c]
        nm = NAMES.get(c) or title(s["stop_name"])
        stations.append([c, nm, round(float(s["stop_lat"]), 4), round(float(s["stop_lon"]), 4)])

    cities = []
    for cname, codes in CITIES.items():
        present = [c for c in codes if c in idx]
        if len(present) < len(codes):
            print("note: city", cname, "missing", sorted(set(codes) - set(present)), file=sys.stderr)
        if present:
            cities.append([cname, [idx[c] for c in present]])

    trains = []
    for t, name, mask, rows, cls in kept:
        s, ar, dp, km = [], [], [], []
        for r in rows:
            s.append(idx[r["stop_id"]])
            ar.append(mins(r["arrival_time"]))
            dp.append(mins(r["departure_time"]))
            km.append(int(float(r["shape_dist_traveled"] or 0)))
        trains.append({"n": t["route_id"].lstrip("0") or "0", "nm": train_title(routes[t["route_id"]]["route_long_name"], stops.keys()),
                       "k": cls, "d": mask, "s": s, "a": ar, "p": dp, "x": km})

    out = {
        "meta": {
            "source": "https://github.com/Neo2308/indianrailways-gtfs",
            "feedVersion": feed["feed_version"],
            "feedStart": feed["feed_start_date"], "feedEnd": feed["feed_end_date"],
            "built": a.today, "trains": len(trains), "stations": len(stations),
        },
        "stations": stations, "cities": cities, "trains": trains,
    }
    if len(trains) < 2500:  # guard: a stale or broken feed must fail the refresh, not empty the app
        sys.exit(f"refusing to write: only {len(trains)} trains kept (expected 2,500+)")
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print("kept", len(trains), "stations", len(stations), "dropped", dict(dropped), file=sys.stderr)
    print("bytes", os.path.getsize(a.out), file=sys.stderr)


if __name__ == "__main__":
    main()
