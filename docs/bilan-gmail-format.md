# Format du bilan Gmail — `cap.bilan-gmail`, version 1

Le bilan est un objet JSON produit par **votre** Claude (connecté à Gmail) à partir du prompt
« Copier le prompt du bilan » de l'écran Mails, puis collé dans le dashboard (« Coller le rapport »).
Le dashboard ne lit jamais Gmail lui-même.

La source de vérité est `src/mails/schema.ts` (types + validation `validateReport`).
Toute évolution incompatible doit incrémenter `version` ; l'importeur refuse les versions inconnues.

## Sécurité

- Le rapport est une **donnée non fiable** : chaque champ est validé, tronqué, et affiché comme
  texte brut (jamais interprété comme HTML).
- Les liens ne sont conservés que s'ils pointent vers `https://mail.google.com/` ; sinon ils sont ignorés.
- Une instruction écrite dans un mail ou dans le rapport ne déclenche **aucune** action :
  chaque suggestion attend votre validation explicite.
- Aucune suppression définitive n'est demandée : seules les publicités d'expéditeurs que vous avez
  approuvés peuvent être déplacées dans la corbeille Gmail (restaurables 30 jours), et seulement si
  le connecteur expose l'action et confirme la réussite.

## Structure

| Champ | Type | Description |
| --- | --- | --- |
| `schema` | `"cap.bilan-gmail"` | Identifiant du format |
| `version` | `1` | Version du format |
| `rapportId` | texte | Identifiant unique (ex. `2026-12-03T18:00+01:00`) ; un rapport déjà importé n'est pas dupliqué |
| `genereLe` | ISO 8601 | Date de génération |
| `declenchement` | `programme` \| `manuel` \| `rattrapage` | Origine du bilan |
| `periode` | `{ debut, fin }` ISO 8601 | Période analysée |
| `complet` | booléen | `false` si toute la période n'a pas pu être lue |
| `mailsImportants[]` | `{ source, categorie, resume, actionAttendue?, urgence }` | `urgence` : `haute` \| `normale` \| `basse` |
| `resumeParCategorie[]` | `{ categorie, nombre, resume }` | Vue d'ensemble |
| `publicites[]` | `{ source, adresse, statut, detail? }` | `statut` : `proposee` (à traiter dans Gmail), `corbeille` (réussite confirmée), `echec` |
| `rendezVousSuggeres[]` | voir ci-dessous | |
| `depensesSuggerees[]` | voir ci-dessous | |
| `erreurs[]` | `{ etape, message }` | Ce qui a échoué pendant l'analyse |
| `actionsIndisponibles[]` | `{ action, raison }` | Ex. corbeille non exposée par le connecteur |

`source` (mail d'origine) : `{ id?, lien?, expediteur?, objet?, date? }`.

### Rendez-vous suggéré

`{ source, titre, date (AAAA-MM-JJ|null), heureDebut (HH:MM|null), heureFin (HH:MM|null),
journeeEntiere, lieu|null, confiance (haute|moyenne|faible), champsManquants[], ambiguites[] }`

### Dépense suggérée

`{ source, nature, marchand, montant (euros, ex. 12.99 | null), devise, dateOperation|null,
dateEcheance|null, categorie|null, abonnement, reference|null, confiance, champsManquants[], ambiguites[] }`

`nature` et effet proposé dans le Budget :

| nature | Proposition |
| --- | --- |
| `facture` | Créer ou rattacher une **échéance** (statut prévu) |
| `recu` | Rattacher à l'opération correspondante (abonnement…), sans changer le statut |
| `confirmation_paiement` | Seul cas qui peut proposer de passer une opération au statut **payé** |
| `prelevement_annonce` | Échéance prévue |
| `autre` | Nouvelle opération à compléter |

Correspondance = marchand proche, montant à ± 1 € (ou ± 5 %), date à ± 10 jours. Si plusieurs opérations correspondent, ou si le montant manque ou n’est pas en euros, le cas est
affiché comme **ambigu** et vous choisissez.

## Exemple minimal

```json
{
  "schema": "cap.bilan-gmail",
  "version": 1,
  "rapportId": "2026-12-03T18:00+01:00",
  "genereLe": "2026-12-03T18:02:11+01:00",
  "declenchement": "programme",
  "periode": { "debut": "2026-12-02T18:00+01:00", "fin": "2026-12-03T18:00+01:00" },
  "complet": true,
  "mailsImportants": [],
  "resumeParCategorie": [{ "categorie": "Factures", "nombre": 1, "resume": "Une facture d'électricité." }],
  "publicites": [],
  "rendezVousSuggeres": [],
  "depensesSuggerees": [{
    "source": { "id": "18c0000000000001", "expediteur": "factures@energie.example.com", "objet": "Votre facture" },
    "nature": "facture", "marchand": "Électricité Démo", "montant": 64.2, "devise": "EUR",
    "dateOperation": null, "dateEcheance": "2026-12-15", "categorie": "logement", "abonnement": true,
    "reference": "F-2026-12", "confiance": "haute", "champsManquants": [], "ambiguites": []
  }],
  "erreurs": [],
  "actionsIndisponibles": []
}
```
