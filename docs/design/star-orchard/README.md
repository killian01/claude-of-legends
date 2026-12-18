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

- [Tour lunaire](index.html#crescent) montre le croissant de face et les tirs sur les plateformes [bleue](index.html#moonblue) et [rouge](index.html#moonred).
- [Bases fortifiées](index.html#citadel) compare les camps [bleu](index.html#citadel) et [rouge](index.html#bastion), la [vue d’ensemble](index.html#nexus), les [tours du Nexus](index.html#defence), l’[entrée des voies](index.html#archway) et [les cinq départs](index.html#seats).
- [Entraînement et sorts](index.html#range) présente les deux cibles d’entraînement, le saut de [Korrath](index.html#quake), le tir de [Vesk](index.html#horizon), les [ronces](index.html#brambles) et le [pollen](index.html#pollen) de Sylra, la tempête d’[Elowen](index.html#whiteout) et le [réglage des effets](index.html#calm).
- [Unités et sorts](index.html#wave) montre les quatre familles de sbires, les [trois monstres de jungle](index.html#camps), le [Warden](index.html#warden) et les [effets de Dain et d’Ysmer](index.html#embers). La [vidéo de 12 secondes](orchard-cast.webm) présente les pas, les frappes et les chutes des huit modèles sur un plateau d’essai, avec un montage des sons d’impact et du bonus.
- [Voies et objectifs](index.html#north) montre les feuilles, les étoiles et les croissants dans les bordures, une [entrée de jungle](index.html#entrance) et l’[arène active](index.html#arena).
- [Ponts et place](index.html#crossing) montre la voûte, les appuis sur les rives, les [piliers des lanternes](index.html#pillar) et les raccords du plateau central.
- [Forêt et dalles](index.html#cypress) permet de voir les cèdres de profil et en plongée, puis les [dalles de la place](index.html#paving) et celles des voies.
- [Départs](index.html#team) conserve l’étape précédente des bases [bleue](index.html#team) et [rouge](index.html#team2) depuis la même hauteur.

Les captures viennent du moteur, brouillard désactivé. La caméra reste fixe, sauf pour la vue **Départ à cinq** qui suit le déplacement des personnages à échelle constante. Les 19 vues des séries [Pavage](index.html#rim), [Barrières](index.html#span) et [Carte initiale](index.html#steps) conservent les étapes précédentes. L’[inventaire](objets.csv) décrit les 260 objets de la révision 123 avant les remplacements visuels.

Les cibles sont rapprochées sur la place pour la comparaison. Les deux vues de chaque charge sont prises à 64 % de sa durée, du point de vue adverse. Les portées et les durées des sorts restent inchangées.

La vue **Effets réduits** compare le même instant de l’éruption de Sylra, 112 ms après le début de l’impact. **Avant** montre le réglage standard et **Après** montre « Reduced effects ». Cette option des paramètres et du menu de pause coupe les secousses, réduit les particules et atténue les éclairs sur les deux cartes. Le navigateur mémorise ce choix.

Pour comparer les silhouettes, les unités sont regroupées sur la place. La vue précédente du Warden correspond au prototype local. La scène des sorts montre les effets qui persistent après l’arrivée de Dain et la pose de la lanterne d’Ysmer. Pour dégager le sol de l’arène, la capture simule la présence d’un boss visible d’aspect Marée. En partie, les losanges s’éteignent dès que le boss disparaît.

Les plantes de Star Orchard décorent les accès à la jungle. Les buissons qui dissimulent les joueurs et les rives des lacs se trouvent sur Wanderseed.

## Repères du terrain

Les six clairières gardent leur signe au sol une fois le camp vidé. Trois griffures désignent Spinecrest, une fronde désigne les Brackenlings et deux défenses entourent la graine de Barkmaw. Le décor ne lit ni la présence ni le délai de retour du monstre. Les marques suivent les positions des camps de la simulation.

Le croissant étoilé identifie la base bleue et le soleil à huit rayons la base rouge. Les deux motifs sont incrustés dans les dalles, à l’entrée et entre les jardins. La tour de protection garde sa demi-lune dans les deux camps.

Les tours détruites laissent leur soubassement et une ruine propre à leur famille. Six groupes de fragments retombent autour du noyau brisé. Une partie rejointe en cours de route montre les ruines déjà posées, tout comme le réglage des effets réduits. Ces débris sont purement visuels.

Lorsque le décor masque le champion suivi, la caméra dégage sa silhouette dans les branches, les murs et les tours au premier plan. Le filtre ne sélectionne que le champion vivant et visible du camp observé. Il conserve le brouillard de guerre.

## Reconstruire les unités et les effets

Depuis la racine du projet, avec Blender 4.2, lancer les commandes suivantes.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/orchard/figures.py
blender -b --factory-startup --python-exit-code 1 -P scripts/orchard/spellwork.py
blender -b --factory-startup --python-exit-code 1 -P scripts/orchard/range.py
blender -b --factory-startup --python-exit-code 1 -P scripts/orchard/towers.py
```

Les scènes modifiables s’appellent `Orchard.blend`, `Spellwork.blend` et `Range.blend` dans `art_src/orchard-cast/`. Les scripts réécrivent les fichiers `cast.json`, `spells.json` et `range.json` dans `src/render/figures/`. Le moteur anime les groupes de sommets des sbires et des monstres, les six pièces du Warden et la partie mobile de chaque cible. Les effets des champions sont indépendants de leurs modèles.

Le fichier `art_src/orchard-cast/Sentinelles.blend` réunit le Nexus, les trois modèles de tours destructibles et la colonne de la tour lunaire. Le jeu charge les volumes et les couleurs depuis `src/render/figures/towers.json`. Les douze Flèches défendent les premier et troisième rangs des voies, les six Astrolabes le deuxième rang et les quatre Portiques les bases. Chaque socle de tour reste au sol après sa destruction. Les deux tours lunaires restent actives toute la partie. Elles conservent le croissant incliné et l’étoile de la scène d’origine.

Pour reconstruire un son avec FFmpeg à partir des pistes du jeu, exécuter `node scripts/build_sfx.mjs --only cinder_land`. Les autres identifiants sont `cinder_break`, `grove_impact`, `jade_step` et `shell_chord`.

## Départs et navigation

Chaque plateforme passe de 39,29 à 79,85 m de profondeur et de 35,6 à 51,6 m de largeur maximale. Les dix-huit tours des voies et les entrées restent à la même distance du centre. Le Nexus recule de 22,1 m supplémentaires et le palier de départ de 40,6 m. Quatre jardins entourent la cour. Une fontaine se trouve entre les deux escaliers. Les cinq roses des vents sur le palier indiquent les points de départ.

La vue **Tours du Nexus** compare deux étapes de la base agrandie. Les deux tours qui gardaient l’entrée à environ 36 m du Nexus se tiennent désormais à 10 m de son centre. Leurs socles sont à 8 m en avant du Nexus, à 6 m de chaque côté de l’axe de la cour. Les lignes du pavage suivent le contour des socles.

Les cinq départs sont protégés dans un rayon de 10 m chacun. La tour lunaire frappe chaque champion ou sbire ennemi dès son entrée, puis toutes les 0,4 s. Un tir inflige 40 % des PV maximum de la cible en dégâts bruts, avec un minimum de 450, avant absorption par les boucliers. Les zones qui se recoupent ne cumulent pas les dégâts. La tour ne couvre pas le cercle du Nexus.

Dans les limites de chaque base, la grille donne environ 2 380 m² jouables, contre 775 m² auparavant. Cette mesure exclut les obstacles et réserve un rayon de 3,4 m autour du Nexus. Les tests vérifient que chaque point de départ rejoint les trois voies et que toutes les cases ouvertes communiquent avec le centre.

Les fichiers de `public/map/star-orchard` restent intacts. À l’assemblage, `openOrchardCourts` ajoute 24 m de chaque côté de la grille sans changer la taille des cases. La carte et le décor sont décalés ensemble de 40 m sur chaque axe. Le client et le serveur doivent utiliser la même version. Les replays antérieurs à cette modification ont une empreinte différente.

## Reconstruire les ponts, les appuis et la forêt

Depuis la racine du projet avec Node 22 et Blender 4.2, exécuter les commandes suivantes.

```sh
node --experimental-strip-types scripts/orchard/anchors.mjs
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/canopy.py
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/landmarks.py
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/railings.py
pnpm dlx @gltf-transform/cli@4.5.1 meshopt art_src/star-orchard/railings.glb src/render/orchard/railings.glb --level medium --quantize-position 16
pnpm dlx @gltf-transform/cli@4.5.1 meshopt art_src/star-orchard/bastions.glb src/render/orchard/bastions.glb --level medium --quantize-position 16
```

Le premier script relève les axes, les altitudes, les bords du pavage et les 458 emplacements d’arbres dans la carte légère. Blender enregistre la forêt dans `art_src/star-orchard/Cedars.blend`. Les 246 cèdres forment les bosquets serrés. Les 212 feuillus se répartissent par bouquets là où leurs branches ont la place de s’étaler. Les trois profils de feuillus ont chacun une hauteur, une ramure et une couleur de cime distinctes.

Le relevé réserve aux strates de schiste les endroits où un disque de 1,65 m de rayon tient dans les cases bloquées autour du sommet. Les 89 ajouts s’orientent à l’opposé de la fente qui reçoit les pics. Le fichier `src/render/orchard/cedars.glb` réunit six groupes d’arbres et deux groupes de rochers. Les tests vérifient que les rochers restent hors des chemins et immobiles au vent.

Le générateur `landmarks.py` enregistre les trois signes de camp, trois profils de falaises avec racines et trois ruines dans `art_src/orchard-cast/Landmarks.blend`. Le jeu et le calcul des ombres lisent `src/render/figures/landmarks.json`. Les 99 tronçons de rive suivent les bords exposés des deux îlots. Relancer le calcul des ombres après toute modification du relief.

La scène `art_src/star-orchard/Railings.blend` contient les six voûtes, le socle de la place, les quatre lanternes, les rambardes, les remparts, les portes et les étendards des deux bases. Chaque voûte rejoint les appuis des deux rives. Le générateur vérifie les distances entre les 537 appuis, la progression des profils et 1 810 points de contact. Le générateur écrit aussi les emprises des tourelles et des murs pleins dans `src/sim/content/orchard_walls.json`. Les deux portes sur les escaliers de la forêt restent franchissables. Le jeu charge les ponts et les barrières par tuiles de 20 m. Les deux fortifications, leur sol et les fontaines sont dans `bastions.glb`. Il faut générer `Cedars.blend` avant les fortifications pour fournir les arbres des jardins. La précision de 16 bits préserve les petites facettes des flèches.

Les arbres et les barrières d’origine servent de secours si leur remplacement ne charge pas. En développement, `?rails=legacy` rétablit les anciens appuis et `?paving=legacy` les anciennes dorures. Ces options conservent la nouvelle disposition des bases.

## Reconstruire le pavage et la végétation

```sh
node --experimental-strip-types scripts/orchard/bake.mjs
blender -b --factory-startup --python-exit-code 1 --python scripts/orchard/understory.py
```

La première commande lit la géométrie de la carte légère et sa grille de navigation. Elle écrit les positions dans `art_src/star-orchard/planting.json`. La texture de données `src/render/orchard/ground.png` couvre les coordonnées de −44 à 196 m de l’export sur 1 280 × 1 280 pixels. Elle contient l’éclairage statique du sol en rouge, le tracé des passages en vert et le grain répétable en bleu. Le canal alpha contient la distance au bord des chaussées et des ponts. Le calcul exclut les tours défensives pour laisser leurs ombres disparaître avec elles.

Le moteur calcule les joints, les biseaux et le grain en mètres pour conserver la même finesse sur les deux qualités de carte. Il répartit un nombre entier de dalles par couronne et oriente les rangs droits dans l’axe des voies. Les incrustations dorées suivent la surface de la pierre.

Le calcul des ombres nécessite les exports de la forêt, des ponts, des bases et des tours, y compris `src/render/figures/towers.json`. Il projette leurs silhouettes sur le sol et sur le pavage surélevé. L’emplacement des plantes reste indépendant de ce calcul.

Blender construit les cinq plantes et enregistre la scène dans `art_src/star-orchard/Understory.blend`. Le jeu charge `src/render/orchard/understory.glb`, avec un groupe d’instances par espèce. Le moteur ne dessine que les instances dans le champ de la caméra. Le vent se propage d’un arbre à l’autre en fonction de leur emplacement. Le pied de chaque tronc reste fixe.

Pour revoir la version précédente des matériaux en développement, ajouter `?orchard=light` à l’adresse du jeu. Sans ce paramètre, la nouvelle version est active. La géométrie des bases reste nécessaire quel que soit le réglage de lumière.
