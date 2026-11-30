# Où ouvrir ma boulangerie

Carte de France des meilleurs emplacements pour ouvrir une boulangerie : des **clients à moins de 5 minutes** et la **boulangerie concurrente à plus de 10 minutes**.

- **France** : régions colorées selon le nombre de communes intéressantes.
- **Région** : chaque commune, avec son meilleur emplacement.
- **Ville** : carrés de 200 m colorés, boulangeries existantes et top 5 des emplacements.

Couleurs : 🔴 rouge = intéressant, 🟠 orange = pas mal, 🔵 bleu = faible potentiel (bleu pâle : un concurrent à moins de 10 min).

## Lancer la carte

```sh
./lancer.sh
```

La carte s'ouvre sur http://localhost:8000. Liens directs : `#region-53` (Bretagne), `#ville-35238` (Rennes).

## Méthode

Pour chaque carré de 200 m de France métropolitaine :

- **Clients potentiels** : habitants à moins de 5 minutes. Un habitant qui a déjà *k* boulangeries à moins de 5 minutes ne compte que pour 1/(*k*+1), car la nouvelle boulangerie partagerait ce client.
- **Concurrence** : distance à la boulangerie la plus proche. L'emplacement n'est retenu que si elle est à plus de 10 minutes.
- **Zone rouge** : à partir de 2 000 clients potentiels par défaut (la France compte environ 1 boulangerie pour 1 500 à 2 000 habitants). Le seuil se règle dans la page.

| Mode | 5 minutes | 10 minutes |
|---|---|---|
| À pied (80 m/min, détours ×1,25) | 320 m à vol d'oiseau | 640 m |
| En voiture (30 km/h en ville, détours ×1,25) | 2 km | 4 km |

Les distances sont à vol d'oiseau : c'est une estimation indicative, à vérifier sur le terrain (rues, passage, stationnement, loyers).

## Sources

- **Population** : INSEE, Filosofi 2017, carreaux de 200 m (dernière grille disponible).
- **Boulangeries** : répertoire SIRENE de l'INSEE, établissements actifs codes 10.71C (boulangerie-pâtisserie) et 10.71B (cuisson de produits de boulangerie), via OpenDataSoft. Certains établissements sont des sièges sans boutique.
- **Communes** : geo.api.gouv.fr. **Contours des régions** : france-geojson.
- **Fond de carte** : © contributeurs OpenStreetMap.

## Reconstruire les données

```sh
python3 -m venv .venv && .venv/bin/pip install numpy scipy pyproj py7zr
# 1. télécharger dans donnees-brutes/ : la grille Filosofi 200 m, boulangeries_sirene.json, communes.json, regions.geojson
# 2. calculer (≈ 30 s) :
.venv/bin/python build/construire.py
```

Les commandes de téléchargement sont détaillées en tête de `build/construire.py`.
