# StackPilot — notes pour agents

## Stack

Expo SDK 57 / React Native 0.86 / React 19 / TypeScript, expo-router (file-based),
TanStack Query, expo-secure-store.

**Expo évolue vite** : consulter https://docs.expo.dev/versions/v57.0.0/ avant
d'écrire du code touchant aux modules Expo.

## Conventions

- Toutes les couleurs et espacements viennent de `src/theme.ts` — pas de valeur en dur.
  L'app a un thème clair et un sombre (réglage « Appearance », par défaut celui
  de l'appareil) : les styles se déclarent avec `createStyles((theme) => …)`
  et se lisent par le hook qu'il renvoie, une couleur ponctuelle par
  `useTheme()`. Jamais de `theme` lu au niveau du module. Le texte posé sur un
  fond `*Fill` prend `onFill`, pas `text`.
- L'accès réseau passe exclusivement par `src/api/client.ts` (timeouts + erreurs typées).
- Les routes sous `app/` restent minces : la logique vit dans `src/`.
- L'UI existe en anglais, par défaut, et en français (réglage « Language »),
  via i18next et react-i18next. Tout texte affiché vient des catalogues
  `src/i18n/locales/{en,fr}.json` : l'anglais fait référence, les clés de
  `t()` sont typées sur lui (`src/i18n/i18next.d.ts`) et un test vérifie que le
  français a exactement les mêmes. Dans un composant, `useTranslation()` ;
  hors React (erreurs de l'API, notifications), `i18n.t()` depuis `src/i18n`,
  jamais pendant le rendu, que le React Compiler mémoïserait dans l'ancienne
  langue. Une phrase qui dépend d'un nombre ou d'un nom s'interpole
  (`{{name}}`) plutôt que de se concaténer ; `src/lib` renvoie des codes, pas
  des phrases. Les comptes passent par les pluriels d'i18next (`count`,
  suffixes `_one`/`_other`, plus `_many` en français), les dates, tailles et
  pourcentages par `useFormat()` (`src/i18n/format.ts`). En français, l'espace
  avant `? ! : ;` et `%` est insécable.
- Les textes légaux, le changelog et les alertes du `watcher/` restent en
  anglais. Ce qui vient de Portainer ou de Docker (noms, statuts, messages
  d'erreur renvoyés par l'API) s'affiche tel quel, sans traduction.
- `react-dom` est épinglé via `overrides` dans `package.json` pour aligner son peer
  `react` sur la version imposée par Expo — ne pas retirer sans revérifier `npm install`.
- Les dossiers `ios/` et `android/` ne sont pas versionnés : ils sont regénérés
  par `expo prebuild`, en local comme en CI. Toute modification native passe par
  un plugin de config dans `plugins/`, jamais par une édition directe.
- La signature iOS en CI passe par fastlane match (`fastlane/`, voir
  `docs/release.md`). La lane `build` règle la signature du projet tout juste
  généré, le temps du build : ce n'est pas une modification native à porter
  dans un plugin. Ne pas revenir à la signature automatique de Xcode, qui
  échoue dès le deuxième run sur un runner éphémère.
- Les textes légaux s'écrivent dans `src/legal` et décrivent le comportement
  réel de l'app (stockage, réseau, notifications) : toute évolution de ce
  comportement doit s'y refléter. `docs/legal` en est une copie générée par
  `npm run legal`, jamais éditée à la main.
- `useLocalSearchParams` ne renvoie que les paramètres de la **route courante**.
  Un écran enfant d'un navigateur imbriqué ne voit donc pas les segments
  dynamiques de sa route parente. Les écrans d'un environnement sont pour cette
  raison des enfants directs du menu `app/(drawer)`, sans layout intermédiaire
  sous `[endpointId]` : chacun lit son segment via `useEndpointParam`.
- Navigation : les écrans principaux vivent sous le menu latéral
  `app/(drawer)`, dont le contenu est `src/navigation/AppDrawerContent.tsx`.
  L'app s'ouvre sur la vue d'ensemble de l'environnement
  (`endpoints/[endpointId]/overview`) ; la liste des conteneurs garde l'URL
  `endpoints/[endpointId]`, cible des liens existants.
  Les écrans de détail restent dans la pile racine, par-dessus le menu, avec
  un bouton retour. L'environnement visé par le menu est celui du dernier écran
  focalisé (`src/navigation/CurrentEndpoint.tsx`), persisté par instance.
- Les écrans annexes (`app/notifications.tsx`, `app/changelog.tsx`,
  `app/terms.tsx`, `app/privacy.tsx`, `app/certificates.tsx`) vivent dans la
  pile racine et s'ouvrent depuis les réglages, avec un bouton retour. Les
  textes légaux et l'aide sur les certificats servent aussi l'écran de
  connexion, hors session.
- Certificats : l'app ne contourne jamais la vérification TLS. Sur Android,
  `plugins/withUserCertificates.js` lui fait accepter les autorités installées
  par l'utilisateur (iOS le fait seul) ; l'aide `src/help/certificates.ts` en
  dépend. Ce plugin remplace `usesCleartextTraffic` : le HTTP en clair reste
  coupé en release et ouvert en debug, pour Metro.
- `src/changelog.ts` est embarqué dans le binaire : son entrée de tête doit
  porter la version d'`app.json`. `npm run changelog` le vérifie, et le workflow
  de publication refuse de compiler sinon. C'est aussi la source des notes
  publiées (GitHub Release, TestFlight, Google Play), via
  `npm run changelog -- --notes`, et de la page `/changelog` du site, via
  `docs/changelog.json` : une copie générée par `npm run changelog`, jamais
  éditée à la main, que `--check` vérifie en CI.
- Publier, c'est bumper `expo.version` dans `app.json` : la voir changer sur
  `main` fait partir la production, et le workflow crée alors le tag `vX.Y.Z` et
  la GitHub Release une fois les envois réussis (voir `docs/release.md`). Ne
  bumper la version que dans une PR de release, avec sa note de changelog.
- Les réglages de l'application vivent dans `src/settings` et sont persistés
  dans le trousseau, faute d'autre stockage embarqué. Toute nouvelle préférence
  conservée sur l'appareil doit apparaître dans `src/legal/privacy.ts`.
  Ce qui dépend d'une instance (dernier environnement, favoris) se range sous
  une clé par instance, construite par `instanceScope(session.baseUrl)` : changer
  de serveur ne l'efface pas, et la déconnexion non plus.
- Plusieurs serveurs Portainer : `AuthContext` tient la liste (`src/lib/servers.ts`,
  au plus `MAX_SERVERS`), un jeton par serveur sous sa propre clé, et le serveur
  actif ; `session` est celle du serveur actif. Un serveur s'identifie par son
  URL normalisée, sauf pour les alertes, qui le désignent par l'`InstanceID` de
  Portainer : le watcher le joint par une autre adresse que le téléphone.
  Toute clé React Query commence par l'instance (`queryKeysFor`, `useApi`) : les
  ids d'environnement se répètent d'un Portainer à l'autre, et se déconnecter
  d'un serveur retire tout son préfixe. Changer de serveur passe par
  `useServerNavigation`, qui revient à `/` pour jeter le menu et son historique ;
  les actions d'`AuthContext` appliquent leur changement avant leur premier
  `await`, pour que cette navigation parte dans la même passe.
- Les favoris (`src/favorites`, logique dans `src/lib/favorites.ts`) désignent
  un conteneur par son nom, jamais par son id, qui change à chaque recréation.
  Au plus `MAX_FAVORITES` par environnement ; plein, l'ajout est refusé, aucun
  favori n'est retiré à la place de l'utilisateur.
- `Link asChild` d'expo-router fusionne le style de son enfant par
  décomposition d'objet : un style `Pressable` en fonction (`({ pressed }) =>`)
  y est perdu, mise en page comprise. Sous `Link`, ne garder dans la fonction
  que l'effet d'appui et porter la mise en page par un enfant ; sinon naviguer
  avec `useRouter` et `accessibilityRole="link"`.
- Un composant React par fichier, nommé comme le composant, sous
  `src/components/` (ou `src/navigation/` pour le menu et la pile racine).
  Les commentaires de code sont en anglais et expliquent un pourquoi, pas un quoi.
- Tests : Jest (`jest-expo`) avec `@testing-library/react-native` 13 — pas la
  v14, dont le `render` asynchrone casse le `renderRouter` d'expo-router 57.
  Un test vit à côté de son module (`X.test.ts(x)`), sauf pour les écrans :
  rien d'autre que des routes sous `app/`, leurs tests vont dans `__tests__/`
  et passent par `expo-router/testing-library`. Fixtures et mocks partagés
  dans `src/testing/`.
- Lint : ESLint (config Expo + règles typées de typescript-eslint), Prettier à
  part (`npm run format`), jamais via un plugin ESLint. Ce qui tourne sous Node
  (`scripts/`, `plugins/`, `watcher/`, `app.config.ts`, les configs) a son
  override dans `eslint.config.js`.
- Les règles React Compiler (`react-hooks/*` v7) sont actives : un état dérivé
  s'ajuste pendant le rendu, pas dans un effet ; une ref ne se lit pas pendant
  le rendu (`useState` paresseux pour les valeurs animées) ; une promesse
  volontairement non attendue se préfixe de `void`.

## Site web (`site/`)

- `getstackpilot.app` est un site statique Astro dans `site/`, déployé par
  Netlify (`netlify.toml` à la racine, `base = "site"`). Il a son propre
  `package.json`, son `tsconfig`, son Prettier (avec le plugin Astro) et son
  workflow `site.yml` ; l'app l'exclut de son TypeScript, ESLint, Prettier et
  Jest, et `ci.yml` ignore les changements qui ne touchent que lui.
- Le site et l'app ne s'importent jamais l'un l'autre. Le site ne lit que des
  fichiers de données du dépôt : `docs/legal` (pages `/privacy` et `/terms`),
  `docs/changelog.json` (page `/changelog`), `docs/screenshot` et l'icône dans
  `assets/`. Un nouveau fichier lu par le site s'ajoute aussi à l'`ignore` de
  `netlify.toml` et aux `paths` de `site.yml`, sans quoi sa mise à jour ne
  redéploie rien. Les valeurs qu'il partage avec
  l'app (palette, liens, contact) sont recopiées dans `site/src/config.ts` et
  `site/src/styles/global.css`, pas importées.
- Le texte du site est en anglais, comme l'app, et décrit son comportement
  réel, au même titre que `src/legal`.

## Vérifications avant commit

Le workflow `ci.yml` rejoue les mêmes vérifications sur chaque PR.

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npx expo export --platform ios --output-dir /tmp/stackpilot-export-check
npm run legal -- --check
npm run changelog -- --check
```

Pour le site, depuis `site/` :

```bash
npm run check
npm run format:check
npm run build
```
