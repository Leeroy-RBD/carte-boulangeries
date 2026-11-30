"""
Construit les données de la carte à partir de :
  - la grille de population INSEE Filosofi 2017 (carrés de 200 m, France métropolitaine)
  - les boulangeries du répertoire SIRENE (codes 10.71C boulangerie-pâtisserie et 10.71B cuisson de pain), établissements actifs
  - la liste des communes (geo.api.gouv.fr)

Pour chaque carré de 200 m, et pour deux modes (à pied, en voiture) :
  clients  = habitants à moins de 5 min, chaque habitant déjà servi par k boulangeries
             (à moins de 5 min de chez lui) ne compte que pour 1/(k+1)
  distance = distance à la boulangerie la plus proche (vol d'oiseau)
  eligible = distance >= rayon des 10 min

Téléchargements (dans donnees-brutes/) :
  curl -L -o filosofi200m.zip "https://www.insee.fr/fr/statistiques/fichier/6215138/Filosofi2017_carreaux_200m_csv.zip"
    puis : unzip filosofi200m.zip, extraire le .7z dans filosofi/ (py7zr)
  curl -G "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/economicref-france-sirene-v3/exports/json" \
    --data-urlencode 'where=activiteprincipaleetablissement in ("10.71C","10.71B") and etatadministratifetablissement="Actif"' \
    --data-urlencode 'select=siret,denominationunitelegale,enseigne1etablissement,denominationusuelleetablissement,activiteprincipaleetablissement,geolocetablissement,codecommuneetablissement' \
    -o boulangeries_sirene.json
  curl -o communes.json "https://geo.api.gouv.fr/communes?fields=nom,code,codeDepartement,codeRegion,population,centre&format=json"
  curl -L -o regions.geojson https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/regions-version-simplifiee.geojson
  curl -L -o departements.geojson https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements-version-simplifiee.geojson

Sorties dans site/data/ :
  france.json                 résumé par région
  regions/<code>.json         communes de la région avec leur meilleur potentiel
  departements/<code>.json    carrés (lat, lon, habitants, scores) + boulangeries du département
"""
import csv, json, math, os, re, sys, time
import numpy as np
from scipy import ndimage, signal
from pyproj import Transformer

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRUT = os.path.join(RACINE, "donnees-brutes")
SORTIE = os.path.join(RACINE, "site", "data")
CELLULE = 200  # mètres

# Rayons à vol d'oiseau. À pied : 80 m/min, détour x1,25 -> 5 min = 320 m. En voiture : 30 km/h en ville, détour x1,25 -> 5 min = 2 km.
MODES = {
    "pied":    {"r5": 320,  "r10": 640},
    "voiture": {"r5": 2000, "r10": 4000},
}

t0 = time.time()
def etape(msg): print(f"[{time.time()-t0:6.1f}s] {msg}", flush=True)

# ---------- 1. Population ----------
etape("Lecture de la grille INSEE…")
RE_ID = re.compile(r"N(\d+)E(\d+)")

def commune_entiere(code):
    """Arrondissements de Paris, Lyon, Marseille -> code de la commune entière (comme geo.api.gouv.fr)."""
    if code.startswith("751"): return "75056"
    if code.startswith("6938"): return "69123"
    if code.startswith("132") and "13201" <= code <= "13216": return "13055"
    return code
ns, es, pops, codes = [], [], [], []
with open(os.path.join(BRUT, "filosofi", "Filosofi2017_carreaux_200m_met.csv"), newline="") as f:
    for ligne in csv.DictReader(f):
        m = RE_ID.search(ligne["Idcar_200m"])
        ns.append(int(m.group(1))); es.append(int(m.group(2)))
        pops.append(float(ligne["Ind"])); codes.append(commune_entiere(ligne["lcog_geo"][:5]))
ns = np.array(ns); es = np.array(es); pops = np.array(pops)
etape(f"{len(pops):,} carrés, {pops.sum():,.0f} habitants")

E0, N0 = es.min() - 30 * CELLULE, ns.min() - 30 * CELLULE
L = (es.max() - E0) // CELLULE + 31
H = (ns.max() - N0) // CELLULE + 31
ix = (es - E0) // CELLULE; iy = (ns - N0) // CELLULE
P = np.zeros((H, L), np.float64); P[iy, ix] = pops
etape(f"Grille {H} x {L}")

liste_codes = sorted(set(codes))
index_code = {c: i for i, c in enumerate(liste_codes)}
C = np.full((H, L), -1, np.int32); C[iy, ix] = [index_code[c] for c in codes]

# ---------- 2. Boulangeries ----------
etape("Lecture des boulangeries SIRENE…")
sirene = json.load(open(os.path.join(BRUT, "boulangeries_sirene.json")))
vers_laea = Transformer.from_crs("EPSG:4326", "EPSG:3035", always_xy=True)
vers_gps = Transformer.from_crs("EPSG:3035", "EPSG:4326", always_xy=True)
boul = []
for e in sirene:
    g = e.get("geolocetablissement")
    if not g or g.get("lat") is None: continue
    nom = e.get("enseigne1etablissement") or e.get("denominationusuelleetablissement") or e.get("denominationunitelegale") or ""
    boul.append((g["lat"], g["lon"], nom.title()))
bl = np.array([[b[1], b[0]] for b in boul])
bx, by = vers_laea.transform(bl[:, 0], bl[:, 1])
bix = ((bx - E0) // CELLULE).astype(int); biy = ((by - N0) // CELLULE).astype(int)
dans = (bix >= 0) & (bix < L) & (biy >= 0) & (biy < H)
B = np.zeros((H, L), np.float64)
np.add.at(B, (biy[dans], bix[dans]), 1)
etape(f"{len(boul):,} boulangeries, {dans.sum():,} en métropole")

# ---------- 3. Calculs ----------
def disque(rayon):
    """Noyau : part de chaque carré couverte par un disque de ce rayon (sur-échantillonnage 8x8)."""
    r = rayon / CELLULE
    n = int(math.ceil(r + 0.5))
    sub = (np.arange(8) + 0.5) / 8 - 0.5
    k = np.zeros((2 * n + 1, 2 * n + 1))
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            yy = dy + sub[:, None]; xx = dx + sub[None, :]
            k[dy + n, dx + n] = ((xx ** 2 + yy ** 2) <= r * r).mean()
    return k

def conv(a, k):
    return np.clip(signal.fftconvolve(a, k, mode="same"), 0, None)

# distance au centre de la boulangerie la plus proche (en mètres, au carré près)
dist_boul = ndimage.distance_transform_edt(B == 0) * CELLULE

resultats = {}
for mode, r in MODES.items():
    etape(f"Mode {mode} : rayon 5 min {r['r5']} m, 10 min {r['r10']} m")
    k5 = disque(r["r5"])
    servis = conv(B, k5)                 # boulangeries à moins de 5 min de chaque habitant
    clients = conv(P / (1 + servis), k5) # clients qu'une nouvelle boulangerie pourrait capter
    eligible = dist_boul >= r["r10"]
    resultats[mode] = (clients, eligible)

# ---------- 4. Carrés à publier ----------
# carrés habités + carrés vides voisins (une boutique peut s'installer juste à côté des logements)
habite = P > 0
dist_hab, (jy, jx) = ndimage.distance_transform_edt(~habite, return_indices=True)
garder = habite | ((dist_hab * CELLULE <= CELLULE * 1.5) & (resultats["pied"][0] >= 200))
code_proche = C[jy, jx]  # commune du carré habité le plus proche
gy, gx = np.nonzero(garder)
cx = E0 + gx * CELLULE + CELLULE / 2; cy = N0 + gy * CELLULE + CELLULE / 2
lon, lat = vers_gps.transform(cx, cy)
etape(f"{len(gy):,} carrés à publier")

def dep_de(code): return code[:2]
codes_cell = np.array(liste_codes)[code_proche[gy, gx]]
deps_cell = np.array([c[:2] for c in codes_cell])

os.makedirs(os.path.join(SORTIE, "departements"), exist_ok=True)
os.makedirs(os.path.join(SORTIE, "regions"), exist_ok=True)

# boulangeries par département (via la commune du carré habité le plus proche)
b_code = np.array(liste_codes)[code_proche[np.clip(biy, 0, H - 1), np.clip(bix, 0, L - 1)]]
b_dep = np.array([c[:2] for c in b_code])

par_dep = {}
for d in sorted(set(deps_cell)):
    m = deps_cell == d
    cel = {
        "lat": np.round(lat[m], 5).tolist(), "lon": np.round(lon[m], 5).tolist(),
        "hab": np.round(P[gy[m], gx[m]]).astype(int).tolist(),
    }
    communes_dep = sorted(set(codes_cell[m].tolist()))
    idx_c = {c: i for i, c in enumerate(communes_dep)}
    cel["commune"] = [idx_c[c] for c in codes_cell[m].tolist()]
    for mode, (cl, el) in resultats.items():
        cel[f"clients_{mode}"] = np.round(cl[gy[m], gx[m]]).astype(int).tolist()
        cel[f"ok_{mode}"] = el[gy[m], gx[m]].astype(int).tolist()
    cel["dist"] = np.round(dist_boul[gy[m], gx[m]]).astype(int).tolist()
    mb = (b_dep == d) & dans
    idx = np.nonzero(mb)[0]
    boul_dep = [[round(boul[i][0], 5), round(boul[i][1], 5), boul[i][2]] for i in idx]
    json.dump({"communes": communes_dep, "carres": cel, "boulangeries": boul_dep}, open(os.path.join(SORTIE, "departements", f"{d}.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    par_dep[d] = len(boul_dep)
etape(f"{len(par_dep)} fichiers départements écrits")

# ---------- 5. Résumés communes / régions ----------
communes = json.load(open(os.path.join(BRUT, "communes.json")))
info = {c["code"]: c for c in communes}
# meilleur potentiel par commune et par mode (carrés éligibles uniquement), nombre de carrés rouges (>= 2000 clients)
resume = {}
for mode, (cl, el) in resultats.items():
    v = np.where(el[gy, gx], cl[gy, gx], 0)
    for code, val in zip(codes_cell, v):
        s = resume.setdefault(code, {"pied": [0, 0], "voiture": [0, 0]})
        if val > s[mode][0]: s[mode][0] = val
        if val >= 2000: s[mode][1] += 1
nb_boul_commune = {}
for c in b_code[dans]: nb_boul_commune[c] = nb_boul_commune.get(c, 0) + 1

regions = {}
for code, s in resume.items():
    c = info.get(code)
    if not c or not c.get("centre"): continue
    reg = c["codeRegion"]
    regions.setdefault(reg, []).append({
        "code": code, "nom": c["nom"], "dep": c["codeDepartement"], "pop": c.get("population", 0),
        "lat": c["centre"]["coordinates"][1], "lon": c["centre"]["coordinates"][0],
        "boul": nb_boul_commune.get(code, 0),
        "pied": round(s["pied"][0]), "pied_rouges": s["pied"][1],
        "voiture": round(s["voiture"][0]), "voiture_rouges": s["voiture"][1],
    })
france = {}
for reg, liste in regions.items():
    json.dump(liste, open(os.path.join(SORTIE, "regions", f"{reg}.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    france[reg] = {
        "communes": len(liste), "pop": sum(x["pop"] for x in liste), "boul": sum(x["boul"] for x in liste),
        "pied_rouges": sum(1 for x in liste if x["pied"] >= 2000), "voiture_rouges": sum(1 for x in liste if x["voiture"] >= 2000),
    }
json.dump({"regions": france, "source": {"population": "INSEE Filosofi 2017, carreaux 200 m", "boulangeries": f"répertoire SIRENE de l'INSEE ({len(boul):,} établissements actifs, codes 10.71B et 10.71C, téléchargé le {time.strftime('%d/%m/%Y')})".replace(f"{len(boul):,}", f"{len(boul):,}".replace(",", "\u202f"))}, "modes": MODES},
          open(os.path.join(SORTIE, "france.json"), "w"), ensure_ascii=False)
for f in ["regions.geojson", "departements.geojson"]:
    open(os.path.join(SORTIE, f), "w").write(open(os.path.join(BRUT, f)).read())
etape(f"Terminé : {len(france)} régions")
