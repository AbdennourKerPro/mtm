# MTM

Assistant d'investissement personnel pour débuter : un plan étape par étape, le suivi des comptes et un assistant pour comprendre ses chiffres. Quatre écrans : Accueil, Comptes, Plan, Assistant.

Application web installable, servie par un Worker Cloudflare sur mtm.abdennour.tech et protégée par Cloudflare Access. Ce dépôt ne contient que du code : les opérations vivent dans la base D1, les clés dans les secrets du Worker.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `apps/web` | Application (React, Vite, hors connexion) |
| `apps/worker` | API, synchronisation, connexions bancaires, assistant et contrôle d'accès |
| `packages/core` | Journal, positions, prix de revient, indicateurs, plan par étapes, lecture des CSV |
| `migrations` | Schéma de la base D1 |

## Développer

```sh
npm install
echo 'DEV_EMAIL=moi@example.com' > apps/worker/.dev.vars
npm run build && npm run db:local
npm run dev:api   # http://localhost:8787, API et version construite
npm run dev:web   # http://localhost:5173, rechargement à chaud
```

`npm test` et `npm run typecheck` tournent aussi sur chaque pull request.

## Déployer

Chaque fusion sur `main` applique les migrations puis publie le site. GitHub Actions a besoin d'un seul secret, `CLOUDFLARE_API_TOKEN`, avec les droits Workers Scripts, D1 et Workers Routes en modification.

Le journal est en ajout seul : la base refuse toute modification ou suppression d'un événement. Une correction est un nouvel événement.

## Connexions bancaires

Facultatives. Le Worker lit les soldes par [Enable Banking](https://enablebanking.com/docs/api/linked-accounts/), en mode restreint à ses propres comptes. L'accord demandé couvre les soldes seulement : ni le détail des opérations, ni les paiements. Une banque est relue à l'ouverture de l'application, au plus une fois toutes les six heures. Si elle exige l'adresse IP ou le navigateur de l'utilisateur, ils lui sont transmis.

1. Créer une application Production chez Enable Banking, avec l'adresse de retour `https://mtm.abdennour.tech/api/bank/callback`, et y relier ses comptes.
2. Ajouter deux secrets au Worker, depuis Cloudflare : `ENABLE_BANKING_APP_ID` et `ENABLE_BANKING_KEY` (contenu du fichier .pem). Ils ne passent jamais par ce dépôt.

## Assistant

Facultatif. L'écran Assistant interroge Claude Opus 5.6 par l'API d'Anthropic, depuis le Worker. Ajouter le secret `ANTHROPIC_API_KEY` au Worker depuis Cloudflare suffit à l'activer.

Le seul texte envoyé sur les finances est produit par `describeSituation` (`packages/core/src/situation.ts`) : totaux arrondis par type de compte, revenus et dépenses, résultats du plan. Il est affiché tel quel dans l'écran. Ni nom de banque ou de compte, ni revenu fiscal, ni journal. Les questions et les réponses ne sont ni enregistrées ni journalisées par MTM. Tout ce qui est propre à Anthropic se trouve dans `apps/worker/src/assistant.ts`.

## Chiffres à relire

Les taux et plafonds publics sont dans `RULES` (`packages/core/src/plan.ts`), les frais des plateformes dans `apps/web/src/Platforms.tsx`. Chacun porte sa date de relevé. Le taux du Livret A peut changer en février et en août.
