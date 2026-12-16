# Comparateur des cartes

Ouvrir le [comparateur](index.html) dans un navigateur. Les boutons **Avant** et **Après** conservent le même cadrage. Le mode **Comparer** permet de déplacer la séparation. La barre d’espace alterne les deux versions.

## Wanderseed · Battle Royale

Depuis le serveur Vite du jeu, ouvrir `/docs/design/star-orchard/index.html#orbit`. Le lien **Explorer en 3D** ouvre la démo sur l’île, le pont, le parvis ou dans le bosquet selon la vue sélectionnée. Les images du comparateur restent accessibles hors ligne.

- [Planète et lacs](index.html#orbit) montre la planète, les [ponts](index.html#viaduct) et les [berges](index.html#delta).
- [Sanctuaire](index.html#sunspire) permet de voir le parvis, la [porte](index.html#portico), la chapelle et les balises.
- [Régions](index.html#oldcity) permet de comparer les halles, les ruines, le [bosquet](index.html#orchard), la lande et les [falaises](index.html#cliffs).
- [En jeu](index.html#match) montre la démo avec les personnages, les coffres et l’interface. La vue [Téléphone](index.html#handheld) utilise le modèle léger en mode tactile simulé. La vue [Crépuscule](index.html#dusk) montre la limite de la nuit.

Les seize premières vues utilisent la même caméra pour les deux versions de la planète. Les trois dernières proviennent de la démo locale en pause, avec le même point de départ. Le [guide de modélisation](../../planet.md) décrit les sources Blender et la régénération des fichiers du jeu.

## Star Orchard · 5 contre 5

- [Ponts et place](index.html#crossing) montre la voûte, les appuis sur les rives, les [piliers des lanternes](index.html#pillar) et les raccords du plateau central.
- [Forêt et dalles](index.html#cypress) permet de voir les cèdres de profil et en plongée, puis les [dalles de la place](index.html#paving) et celles des voies.
- [Départs](index.html#team) montre les bases [bleue](index.html#team) et [rouge](index.html#team2) depuis la même hauteur.

Chaque paire est capturée dans le moteur, à caméra fixe, brouillard désactivé. Les 19 vues des séries [Pavage](index.html#rim), [Barrières](index.html#span) et [Carte initiale](index.html#steps) conservent les étapes précédentes. L’[inventaire](objets.csv) décrit les 260 objets de la révision 123 avant les remplacements visuels.

## Départs et navigation

Chaque plateforme passe de 32 à 35,6 m de diamètre. Les deux tours de garde de chaque équipe se trouvent à 12,54 m du sanctuaire, contre 9,84 m auparavant. Les cinq positions de départ, le palier, les escaliers et la fontaine restent en place. Le supplément de surface accessible se situe du côté des trois voies.

Les fichiers de `public/map/star-orchard` restent intacts. À l’assemblage, `openOrchardCourts` déplace les tours et leurs obstacles sur une copie de la grille, commune au client et au serveur. Le moteur ajuste la plateforme et place les modèles aux coordonnées de la simulation. Ce changement modifie l’empreinte des parties enregistrées.

## Reconstruire les ponts, les appuis et les cèdres

Depuis la racine du projet avec Node 22 et Blender 4.2, exécuter les commandes suivantes.

```sh
node scripts/orchard/anchors.mjs
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/canopy.py
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/railings.py
pnpm dlx @gltf-transform/cli@4.5.1 meshopt art_src/star-orchard/railings.glb src/render/orchard/railings.glb --level medium --quantize-position 16
```

Le premier script relève les axes, les altitudes, les bords du pavage et 458 emplacements d’arbres dans la carte légère. Blender enregistre les six variantes de cèdres dans `art_src/star-orchard/Cedars.blend`. Le jeu les charge en six groupes d’instances depuis `src/render/orchard/cedars.glb`.

La scène `art_src/star-orchard/Railings.blend` contient les six voûtes, le socle de la place, les quatre lanternes, les rambardes et les murs. Chaque voûte rejoint les appuis des deux rives. Le générateur vérifie les distances entre les 499 appuis, la progression des profils et 1 742 points de contact. Le jeu charge le fichier compressé par tuiles de 20 m. La précision de 16 bits préserve les petites facettes des flèches.

Les arbres et les barrières d’origine servent de secours si leur remplacement ne charge pas. En développement, `?rails=legacy` rétablit les anciens appuis et `?paving=legacy` les anciennes dorures. Ces options conservent la nouvelle disposition des bases.

## Reconstruire le pavage et la végétation

```sh
node --experimental-strip-types scripts/orchard/bake.mjs
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/understory.py
```

La première commande lit la géométrie de la carte légère et sa grille de navigation. Elle écrit les positions dans `art_src/star-orchard/planting.json`. La texture de données `src/render/orchard/ground.png` contient l’éclairage statique du sol en rouge, le tracé des passages en vert et le grain répétable en bleu. Le canal alpha contient la distance au bord des chaussées et des ponts. Le calcul exclut les tours défensives pour laisser leurs ombres disparaître avec elles.

Le moteur calcule les joints, les biseaux et le grain en mètres pour conserver la même finesse sur les deux qualités de carte. Il répartit un nombre entier de dalles par couronne et oriente les rangs droits dans l’axe des voies. Les incrustations dorées suivent la surface de la pierre.

Le calcul des ombres nécessite les exports des cèdres et des ponts produits à l’étape précédente. Il projette leurs silhouettes sur le sol et sur le pavage surélevé. L’emplacement des plantes reste indépendant de ce calcul.

Blender construit les cinq plantes et enregistre la scène dans `art_src/star-orchard/Understory.blend`. Le jeu charge `src/render/orchard/understory.glb`, avec un groupe d’instances par espèce. Le moteur ne dessine que les instances dans le champ de la caméra. Le vent se propage d’un cèdre à l’autre en fonction de leur emplacement. Le pied de chaque tronc reste fixe.

Pour revoir la version précédente des matériaux en développement, ajouter `?orchard=light` à l’adresse du jeu. Sans ce paramètre, la nouvelle version est active. Si les fichiers de décor sont indisponibles, le terrain d’origine reste jouable avec les premiers réglages de lumière.
