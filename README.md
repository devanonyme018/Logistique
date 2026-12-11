# Logistique

Application web logistique avec connexion Firebase Authentication pour les comptes déjà existants.

## Lancer le site

L'authentification Firebase nécessite HTTP ou HTTPS : ne pas ouvrir `index.html` directement depuis les fichiers.

```bash
python3 -m http.server 4173
```

Puis ouvrir http://localhost:4173.

La page permet uniquement de se connecter avec e-mail et mot de passe via Firebase Auth. Les comptes doivent déjà exister dans **Authentication** pour le projet Firebase configuré dans `app.js`; aucune inscription n'est proposée sur ce site. La session reste en mémoire pendant la visite et la connexion est à refaire après un rechargement ou une nouvelle visite. Le formulaire utilise les indications standards du gestionnaire de mots de passe du navigateur : celui-ci peut proposer d'enregistrer l'identifiant et le mot de passe après une connexion réussie, selon ses réglages. LogiStock ne stocke pas le mot de passe.

## Membres, rôles et commandes

Les règles actuelles n'autorisent plus d'écriture globale à la racine : les suppressions d'enregistrements sont refusées, y compris pour le compte fondateur. Les écritures des collections sont limitées à leurs enregistrements individuels ; un remplacement global d'une collection sera donc refusé. La présence est marquée « hors ligne » plutôt que supprimée à la déconnexion.

Le compte `forces.speciales.francaises.rp@gmail.com` est reconnu comme fondateur : il voit tous les onglets et dispose de la page **Membres et rôles** pour consulter les comptes ayant déjà ouvert une session et leur attribuer un rôle. Les rôles disponibles sont **Responsable logistique** (tous les onglets), **Gestionnaire de stock** (tableau de bord, commandes, marchandises), **Responsable des expéditions** (tableau de bord, commandes, expéditions) et **Simple personnel** (commandes uniquement). Un membre sans rôle attribué reçoit les droits du simple personnel. Le fondateur conserve tous les accès et son rôle ne peut pas être modifié depuis l’interface.

L’onglet **Commandes** affiche les enregistrements du chemin `orders` dans Firebase Realtime Database. Chaque commande doit contenir les champs texte `reference`, `destination`, `status` et `date`. Les responsables logistique peuvent créer et modifier les commandes dans la base ; le personnel simple peut les lire, mais pas les modifier. Les onglets de marchandises, expéditions et fournisseurs restent des espaces vides pour le moment.

Pour activer les rôles et les accès aux commandes, ouvrez **Realtime Database > Rules** dans la console Firebase du projet et publiez les règles de [`database.rules.json`](./database.rules.json). La modification des rôles et la lecture de la liste des membres restent réservées au fondateur. Le code ne crée pas de compte Firebase : le compte fondateur et les comptes membres doivent déjà exister dans **Authentication**.

**Important :** publier ces règles remplace les règles actuellement configurées dans Realtime Database. Si cette base contient déjà d'autres données ou règles, fusionnez-les avant publication et vérifiez les chemins autorisés. Le contrôle des permissions des onglets est prévu pour l'interface actuelle ; toute future donnée métier devra également avoir ses propres règles Firebase.