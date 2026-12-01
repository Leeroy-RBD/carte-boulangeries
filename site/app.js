// Carte « Où ouvrir ma boulangerie » : France -> région -> ville.
"use strict";

const etat = {
  mode: "pied",
  seuil: 2000,
  niveau: "france",      // france | region | ville
  region: null,          // { code, nom }
  ville: null,           // { code, nom, dep }
  france: null,
  regionsGeo: null,
  cacheRegions: {},
  cacheDeps: {},
};

const AIDE_MODE = {
  pied: "À pied : 5 min ≈ 320 m à vol d'oiseau, 10 min ≈ 640 m.",
  voiture: "En voiture : 5 min ≈ 2 km à vol d'oiseau, 10 min ≈ 4 km.",
};

// ---------- Couleurs : bleu (faible) -> orange (pas mal) -> rouge (intéressant) ----------
const BLEU = [43, 108, 176], ORANGE = [240, 140, 0], ROUGE = [214, 40, 40];
function melange(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
function couleur(clients, eligible = true) {
  if (!eligible) return "rgb(43,108,176)";
  const t = Math.max(0, Math.min(1, clients / etat.seuil));
  const c = t < 0.5 ? melange(BLEU, ORANGE, t / 0.5) : melange(ORANGE, ROUGE, (t - 0.5) / 0.5);
  return `rgb(${c.join(",")})`;
}
function niveauTexte(clients, eligible) {
  if (!eligible) return "Concurrent à moins de 10 min";
  if (clients >= etat.seuil) return "Intéressant";
  if (clients >= etat.seuil / 2) return "Pas mal";
  return "Faible potentiel";
}
const nf = new Intl.NumberFormat("fr-FR");
const fmt = (n) => nf.format(Math.round(n));

// ---------- Carte ----------
const carte = L.map("carte", { zoomControl: true, preferCanvas: true }).setView([46.6, 2.4], 6);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, className: "fond-gris",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a>',
}).addTo(carte);
const rendu = L.canvas({ padding: 0.3 });
let couche = L.layerGroup().addTo(carte);

const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style") e.style.cssText = v;
    else e.setAttribute(k, v);
  }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

async function charger(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Impossible de charger ${url} (${r.status})`);
  return r.json();
}

function afficherFil() {
  const fil = $("#fil");
  fil.replaceChildren();
  const lien = (txt, fn) => h("button", { type: "button", onclick: fn }, txt);
  fil.append(etat.niveau === "france" ? h("span", {}, "France") : lien("France", allerFrance));
  if (etat.region) {
    fil.append(h("span", { class: "sep" }, "›"));
    fil.append(etat.niveau === "region" ? h("span", {}, etat.region.nom) : lien(etat.region.nom, () => allerRegion(etat.region.code)));
  }
  if (etat.ville && etat.niveau === "ville") fil.append(h("span", { class: "sep" }, "›"), h("span", {}, etat.ville.nom));
}

function contenu(...enfants) { $("#contenu").replaceChildren(...enfants); }

// ---------- Niveau France ----------
async function allerFrance() {
  etat.niveau = "france"; etat.region = null; etat.ville = null;
  majAdresse("");
  afficherFil();
  couche.clearLayers();
  const regions = etat.france.regions;
  const cle = `${etat.mode}_rouges`;
  const taux = (code) => { const r = regions[code]; return r ? r[cle] / Math.max(1, r.communes) : 0; };
  const max = Math.max(...Object.keys(regions).map(taux), 0.0001);
  const geo = L.geoJSON(etat.regionsGeo, {
    renderer: rendu,
    style: (f) => ({ color: "#fffdf8", weight: 1.5, fillOpacity: 0.75, fillColor: couleur((taux(f.properties.code) / max) * etat.seuil) }),
    onEachFeature: (f, l) => {
      const r = regions[f.properties.code];
      if (!r) return;
      l.bindTooltip(`<b>${f.properties.nom}</b><br>${fmt(r[cle])} communes intéressantes sur ${fmt(r.communes)}<br>${fmt(r.boul)} boulangeries · ${fmt(r.pop)} habitants`, { sticky: true });
      l.on("click", () => allerRegion(f.properties.code));
      l.on("mouseover", () => l.setStyle({ weight: 3 }));
      l.on("mouseout", () => l.setStyle({ weight: 1.5 }));
    },
  }).addTo(couche);
  carte.fitBounds(geo.getBounds(), { padding: [10, 10] });
  const classement = Object.entries(regions).map(([code, r]) => ({ code, ...r, nom: nomRegion(code) })).sort((a, b) => b[cle] - a[cle]);
  contenu(
    h("h2", {}, "Choisis une région"),
    h("p", { class: "aide" }, "Clique sur une région de la carte. Elles sont classées par nombre de communes où un emplacement intéressant existe."),
    h("ol", { class: "liste" }, classement.map((r, i) => h("li", {}, h("button", { type: "button", onclick: () => allerRegion(r.code) },
      h("span", { class: "rang" }, i + 1),
      h("span", { class: "nom" }, r.nom, h("span", { class: "det" }, `${fmt(r.boul)} boulangeries · ${fmt(r.pop)} hab.`)),
      h("span", { class: "score", style: `background:${couleur((taux(r.code) / max) * etat.seuil)}` }, fmt(r[cle])))))),
  );
}

function nomRegion(code) {
  const f = etat.regionsGeo.features.find((x) => x.properties.code === code);
  return f ? f.properties.nom : code;
}

// ---------- Niveau Région ----------
async function allerRegion(code) {
  etat.niveau = "region"; etat.region = { code, nom: nomRegion(code) }; etat.ville = null;
  majAdresse("region-" + code);
  afficherFil();
  contenu(h("p", { class: "chargement" }, "Chargement des communes…"));
  const communes = etat.cacheRegions[code] || (etat.cacheRegions[code] = await charger(`data/regions/${code}.json`));
  if (etat.niveau !== "region" || etat.region.code !== code) return;
  couche.clearLayers();
  const f = etat.regionsGeo.features.find((x) => x.properties.code === code);
  const contour = L.geoJSON(f, { style: { color: "#2a2017", weight: 2, fill: false }, interactive: false }).addTo(couche);
  carte.fitBounds(contour.getBounds(), { padding: [10, 10] });
  const m = etat.mode;
  const tri = [...communes].sort((a, b) => a[m] - b[m]); // les meilleures dessinées en dernier (au-dessus)
  for (const c of tri) {
    const rayon = Math.max(2.5, Math.min(14, Math.sqrt(c.pop) / 25));
    L.circleMarker([c.lat, c.lon], { renderer: rendu, radius: rayon, weight: 0.5, color: "#fffdf8", fillColor: couleur(c[m]), fillOpacity: 0.85 })
      .bindTooltip(`<b>${c.nom}</b> (${c.dep})<br>Meilleur emplacement : ${c[m] ? fmt(c[m]) + " clients potentiels" : "aucun à plus de 10 min d'un concurrent"}<br>${fmt(c.pop)} hab. · ${c.boul} boulangerie${c.boul > 1 ? "s" : ""}`, { sticky: true })
      .on("click", () => allerVille(c))
      .addTo(couche);
  }
  const meilleures = [...communes].filter((c) => c[m] > 0).sort((a, b) => b[m] - a[m]).slice(0, 15);
  contenu(
    h("h2", {}, etat.region.nom),
    h("p", { class: "aide" }, "Chaque point est une commune, de taille proportionnelle à sa population. Sa couleur indique le meilleur emplacement qu'on y trouve. Clique sur une commune pour voir le détail."),
    h("div", { class: "chiffres" },
      h("div", {}, h("b", {}, fmt(communes.length)), h("span", {}, "communes")),
      h("div", {}, h("b", {}, fmt(communes.reduce((s, c) => s + c.boul, 0))), h("span", {}, "boulangeries")),
      h("div", {}, h("b", {}, fmt(communes.filter((c) => c[m] >= etat.seuil).length)), h("span", {}, "communes intéressantes"))),
    h("h2", {}, "Communes les plus prometteuses"),
    meilleures.length
      ? h("ol", { class: "liste" }, meilleures.map((c, i) => h("li", {}, h("button", { type: "button", onclick: () => allerVille(c) },
          h("span", { class: "rang" }, i + 1),
          h("span", { class: "nom" }, c.nom, h("span", { class: "det" }, `${c.dep} · ${fmt(c.pop)} hab. · ${c.boul} boulangerie${c.boul > 1 ? "s" : ""}`)),
          h("span", { class: "score", style: `background:${couleur(c[m])}` }, fmt(c[m]))))))
      : h("p", { class: "vide" }, "Aucun emplacement à plus de 10 minutes d'une boulangerie dans cette région avec ce mode de déplacement."),
  );
}

// ---------- Niveau Ville ----------
function dansPolygone(lat, lon, geom) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  for (const poly of polys) {
    let dedans = false;
    const anneau = poly[0];
    for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
      const [xi, yi] = anneau[i], [xj, yj] = anneau[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dedans = !dedans;
    }
    if (dedans) return true;
  }
  return false;
}

async function allerVille(c) {
  etat.niveau = "ville"; etat.ville = c;
  majAdresse("ville-" + c.code);
  const regionCode = c.region || etat.region?.code;
  if (regionCode && (!etat.region || etat.region.code !== regionCode)) etat.region = { code: regionCode, nom: nomRegion(regionCode) };
  afficherFil();
  contenu(h("p", { class: "chargement" }, `Chargement de ${c.nom}…`));
  const [dep, geo] = await Promise.all([
    etat.cacheDeps[c.dep] || (etat.cacheDeps[c.dep] = charger(`data/departements/${c.dep}.json`)),
    charger(`https://geo.api.gouv.fr/communes/${c.code}?format=geojson&geometry=contour`).catch(() => null),
  ]);
  if (etat.niveau !== "ville" || etat.ville.code !== c.code) return;
  couche.clearLayers();
  const m = etat.mode;
  let limites;
  if (geo) {
    const contour = L.geoJSON(geo, { style: { color: "#2a2017", weight: 2.5, fill: false, dashArray: "6 4" }, interactive: false }).addTo(couche);
    limites = contour.getBounds();
  } else {
    limites = L.latLng(c.lat, c.lon).toBounds(6000);
  }
  const zone = limites.pad(0.25);
  const k = dep.carres;
  const dlat = 100 / 111320;
  const candidats = [];
  for (let i = 0; i < k.lat.length; i++) {
    const lat = k.lat[i], lon = k.lon[i];
    if (!zone.contains([lat, lon])) continue;
    const cl = k[`clients_${m}`][i], ok = k[`ok_${m}`][i] === 1;
    const dlon = dlat / Math.cos((lat * Math.PI) / 180);
    L.rectangle([[lat - dlat, lon - dlon], [lat + dlat, lon + dlon]], {
      renderer: rendu, stroke: false, fillColor: couleur(cl, ok), fillOpacity: ok ? 0.62 : 0.2,
    }).on("click", (e) => L.popup().setLatLng(e.latlng).setContent(bulle(i, k)).openOn(carte)).addTo(couche);
    const dansVille = dep.communes[k.commune[i]] === c.code || (geo && dansPolygone(lat, lon, geo.geometry));
    if (ok && dansVille) candidats.push({ i, lat, lon, cl });
  }
  for (const [blat, blon, nom] of dep.boulangeries) {
    if (!zone.contains([blat, blon])) continue;
    L.circleMarker([blat, blon], { renderer: rendu, radius: 5, weight: 2, color: "#fffdf8", fillColor: "#2a2017", fillOpacity: 1 })
      .bindTooltip(nom || "Boulangerie").addTo(couche);
  }
  carte.fitBounds(limites, { padding: [10, 10] });

  // Top 5, en évitant deux emplacements voisins (au moins 400 m d'écart)
  candidats.sort((a, b) => b.cl - a.cl);
  const top = [];
  for (const p of candidats) {
    if (top.every((t) => carte.distance([t.lat, t.lon], [p.lat, p.lon]) > 400)) top.push(p);
    if (top.length === 5) break;
  }
  const nbBoul = dep.boulangeries.filter(([la, lo]) => geo ? dansPolygone(la, lo, geo.geometry) : false).length;
  contenu(
    h("h2", {}, `${c.nom}`),
    h("div", { class: "chiffres" },
      h("div", {}, h("b", {}, fmt(c.pop)), h("span", {}, "habitants")),
      h("div", {}, h("b", {}, geo ? fmt(nbBoul) : fmt(c.boul)), h("span", {}, "boulangeries")),
      h("div", {}, h("b", {}, (geo ? nbBoul : c.boul) ? fmt(c.pop / (geo ? nbBoul : c.boul)) : "—"), h("span", {}, "hab. par boulangerie"))),
    h("p", { class: "aide" }, "Chaque carré fait 200 m de côté. Points noirs : boulangeries existantes. Clique sur un carré pour voir le détail."),
    h("h2", {}, "Meilleurs emplacements"),
    top.length
      ? h("ol", { class: "liste" }, top.map((p, n) => h("li", {}, h("button", { type: "button", onclick: () => { carte.closePopup(); carte.once("moveend", () => L.popup().setLatLng([p.lat, p.lon]).setContent(bulle(p.i, k)).openOn(carte)); carte.flyTo([p.lat, p.lon], 15, { duration: 0.8 }); } },
          h("span", { class: "rang" }, n + 1),
          h("span", { class: "nom" }, niveauTexte(p.cl, true), h("span", { class: "det" }, `Concurrent le plus proche à ${fmt(k.dist[p.i])} m`)),
          h("span", { class: "score", style: `background:${couleur(p.cl)}` }, `${fmt(p.cl)} clients`)))))
      : h("p", { class: "vide" }, etat.mode === "pied"
          ? "Aucun endroit de la commune n'est à plus de 10 minutes à pied d'une boulangerie. Essaie le mode « En voiture » ou une commune voisine."
          : "Aucun endroit de la commune n'est à plus de 10 minutes en voiture d'une boulangerie."),
  );
}

function bulle(i, k) {
  const m = etat.mode;
  const cl = k[`clients_${m}`][i], ok = k[`ok_${m}`][i] === 1;
  return `<b>${niveauTexte(cl, ok)}</b><br>
    ≈ <b>${fmt(cl)}</b> clients potentiels à moins de 5 min<br>
    ${fmt(k.hab[i])} habitants dans ce carré de 200 m<br>
    Boulangerie la plus proche : ${fmt(k.dist[i])} m ${ok ? "✓" : "✗ (moins de 10 min)"}<br>
    <a href="https://www.google.com/maps/@${k.lat[i]},${k.lon[i]},18z" target="_blank" rel="noopener">Voir dans Google Maps</a>`;
}

// ---------- Recherche d'une ville ----------
let minuteur;
$("#recherche").addEventListener("input", (e) => {
  clearTimeout(minuteur);
  const q = e.target.value.trim();
  const ul = $("#suggestions");
  if (q.length < 2) { ul.hidden = true; return; }
  minuteur = setTimeout(async () => {
    const res = await charger(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(q)}&fields=nom,code,codeDepartement,codeRegion,population,centre&boost=population&limit=8`).catch(() => []);
    const metro = res.filter((c) => c.centre && !c.codeDepartement.startsWith("97"));
    ul.replaceChildren(...metro.map((c) => h("li", {}, h("button", { type: "button", onclick: () => {
      ul.hidden = true; e.target.value = c.nom;
      allerVille({ code: c.code, nom: c.nom, dep: c.codeDepartement, region: c.codeRegion, pop: c.population || 0, lat: c.centre.coordinates[1], lon: c.centre.coordinates[0], boul: 0 });
    } }, `${c.nom} (${c.codeDepartement})`))));
    ul.hidden = metro.length === 0;
  }, 250);
});
document.addEventListener("click", (e) => { if (!e.target.closest(".recherche")) $("#suggestions").hidden = true; });

// ---------- Réglages ----------
function redessiner() {
  if (etat.niveau === "france") allerFrance();
  else if (etat.niveau === "region") allerRegion(etat.region.code);
  else allerVille(etat.ville);
}
document.querySelectorAll(".bascule button").forEach((b) => b.addEventListener("click", () => {
  etat.mode = b.dataset.mode;
  document.querySelectorAll(".bascule button").forEach((x) => x.classList.toggle("actif", x === b));
  $("#aide-mode").textContent = AIDE_MODE[etat.mode];
  redessiner();
}));
$("#seuil").addEventListener("input", (e) => { etat.seuil = Number(e.target.value); $("#valeur-seuil").textContent = fmt(etat.seuil); });
$("#seuil").addEventListener("change", redessiner);

// ---------- Liens partageables : #region-11, #ville-13055 ----------
function majAdresse(h) {
  const cible = h ? "#" + h : location.pathname + location.search;
  if (location.hash !== (h ? "#" + h : "")) history.replaceState(null, "", cible);
}

async function ouvrirDepuisAdresse() {
  const m = /^#(region|ville)-([0-9AB]+)$/.exec(location.hash);
  if (!m) return allerFrance();
  if (m[1] === "region" && etat.france.regions[m[2]]) return allerRegion(m[2]);
  if (m[1] === "ville") {
    const c = await charger(`https://geo.api.gouv.fr/communes/${m[2]}?fields=nom,code,codeDepartement,codeRegion,population,centre`).catch(() => null);
    if (c && c.centre) return allerVille({ code: c.code, nom: c.nom, dep: c.codeDepartement, region: c.codeRegion, pop: c.population || 0, lat: c.centre.coordinates[1], lon: c.centre.coordinates[0], boul: 0 });
  }
  return allerFrance();
}

// ---------- Démarrage ----------
(async function demarrer() {
  $("#aide-mode").textContent = AIDE_MODE[etat.mode];
  try {
    [etat.france, etat.regionsGeo] = await Promise.all([charger("data/france.json"), charger("data/regions.geojson")]);
  } catch (e) {
    contenu(h("p", { class: "vide" }, "Les données ne sont pas encore construites. Lance « python build/construire.py » puis recharge la page."));
    return;
  }
  $("#sources").textContent = `Population : ${etat.france.source.population}. Boulangeries : ${etat.france.source.boulangeries}. Distances à vol d'oiseau, estimation indicative.`;
  ouvrirDepuisAdresse();
})();
