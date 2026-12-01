# Où ouvrir ma boulangerie

**Carte de France des meilleurs emplacements pour ouvrir une boulangerie : beaucoup d'habitants à moins de 5 minutes, et la boulangerie concurrente la plus proche à plus de 10 minutes.**

👉 **[Ouvrir la carte](https://leeroy-rbd.github.io/carte-boulangeries/)** (ordinateur et téléphone)

![Rennes : carrés de 200 m colorés selon le potentiel, boulangeries existantes en noir](docs/ville.png)

## Comment ça marche

On descend de la France à la rue, en trois clics.

### 1. La France

Les régions sont colorées selon le nombre de communes où se trouve un emplacement intéressant. La liste à gauche les classe.

![Carte de France des régions](docs/france.png)

### 2. Une région

Chaque point est une commune, de la taille de sa population. Sa couleur indique le meilleur emplacement qu'on y trouve. À gauche : les communes les plus prometteuses.

![Bretagne : les communes colorées selon leur meilleur emplacement](docs/region.png)

### 3. Une ville

La ville est découpée en carrés de 200 m, colorés selon leur potentiel. Les boulangeries existantes sont les points noirs. À gauche, le **top 5 des emplacements** : un clic dessus zoome sur l'endroit et affiche ses chiffres, avec un lien vers Google Maps pour aller voir la rue.

![Détail d'un emplacement : clients potentiels, habitants, distance au concurrent](docs/emplacement.png)

### Les couleurs

| Couleur | Signification |
|---|---|
| 🔴 Rouge | **Intéressant** : au moins 2 000 clients potentiels à moins de 5 min, aucun concurrent à moins de 10 min |
| 🟠 Orange | **Pas mal** : entre 1 000 et 2 000 clients potentiels |
| 🔵 Bleu | **Faible potentiel** |
| Bleu pâle | Un concurrent est à moins de 10 min |

Le seuil de 2 000 clients se règle avec le curseur. En France, on compte environ une boulangerie pour 1 500 à 2 000 habitants.

### Réglages

- **À pied / En voiture** : selon la façon dont tes clients viennent.
- **Aller à une ville** : recherche directe par nom.
- **Liens partageables** : `#region-53` ouvre la Bretagne, `#ville-35238` ouvre Rennes ([exemple](https://leeroy-rbd.github.io/carte-boulangeries/#ville-35238)).

<img src="docs/telephone.png" alt="La carte sur téléphone" width="300" align="right">

## Sur téléphone

Ouvre **[la carte](https://leeroy-rbd.github.io/carte-boulangeries/)** dans Safari, touche **Partager**, puis **« Sur l'écran d'accueil »** : elle s'ouvre ensuite comme une application.

Sur petit écran, la carte s'affiche en haut et les informations en dessous.

<br clear="right">

## Méthode

Pour chaque carré de 200 m de France métropolitaine (2,3 millions de carrés habités) :

1. **Clients potentiels** : on additionne les habitants à moins de 5 minutes. Un habitant qui a déjà *k* boulangeries à moins de 5 minutes ne compte que pour 1/(*k*+1) : la nouvelle boulangerie devrait le partager.
2. **Concurrence** : on mesure la distance à la boulangerie la plus proche. L'emplacement n'est retenu que si elle est à plus de 10 minutes.

| Mode | 5 minutes | 10 minutes | Hypothèse |
|---|---|---|---|
| À pied | 320 m | 640 m | 80 m par minute, détours des rues ×1,25 |
| En voiture | 2 km | 4 km | 30 km/h en ville, détours ×1,25 |

Les distances sont **à vol d'oiseau**. C'est une première sélection, à vérifier sur le terrain : passage, stationnement, visibilité, loyers, locaux disponibles.

## Sources

| Donnée | Source |
|---|---|
| Habitants | INSEE, [Filosofi 2017, carreaux de 200 m](https://www.insee.fr/fr/statistiques/6215138) (dernière grille disponible) |
| Boulangeries | Répertoire SIRENE de l'INSEE : 43 831 établissements actifs, codes 10.71C (boulangerie-pâtisserie) et 10.71B (cuisson de pain), via [OpenDataSoft](https://public.opendatasoft.com/explore/dataset/economicref-france-sirene-v3/) |
| Communes | [geo.api.gouv.fr](https://geo.api.gouv.fr) |
| Contours des régions | [france-geojson](https://github.com/gregoiredavid/france-geojson) |
| Fond de carte | © contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright) |

**Limites :** la population date de 2017. SIRENE contient quelques sièges sans boutique, ce qui peut un peu surestimer la concurrence. Seule la France métropolitaine est couverte.

## Lancer la carte sur son ordinateur

```sh
./lancer.sh
```

La carte s'ouvre sur http://localhost:8000.

## Mettre à jour les données

```sh
python3 -m venv .venv && .venv/bin/pip install numpy scipy pyproj py7zr
# Télécharger les données brutes dans donnees-brutes/ (commandes en tête de build/construire.py), puis :
.venv/bin/python build/construire.py   # environ 30 secondes
```

Chaque envoi sur GitHub republie automatiquement le site (`.github/workflows/pages.yml`).

## Organisation du projet

```
site/                  le site publié
  index.html, style.css, app.js
  data/france.json            résumé par région
  data/regions/<code>.json    communes et leur meilleur potentiel
  data/departements/<n>.json  carrés de 200 m et boulangeries du département
build/construire.py    calcul des données à partir des sources
docs/                  captures du README
lancer.sh              lance la carte en local
```
