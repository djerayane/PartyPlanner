# Vérification de PartyPlanner sur un appareil Android

Cette checklist doit être exécutée sur un appareil Android physique avant diffusion. Un émulateur peut compléter les contrôles d’affichage, mais ne remplace pas WhatsApp, Android Contacts et un fournisseur Google Drive réels.

## État de cette exécution

- Date : 18 août 2026
- Build ou commit : modifications Task 11 non commitées
- Appareil : non renseigné
- Version Android : non renseignée
- Version WhatsApp : non renseignée
- Compte Google Drive : non renseigné
- Résultat global : **NON EXÉCUTÉ**
- Motif : `adb devices` n’a pas pu démarrer le serveur ADB dans le bac à sable (`Operation not permitted`). La tentative de lecture hors bac à sable a été refusée parce que la limite d’approbation du compte était atteinte. Aucun appareil ni émulateur n’a donc pu être détecté ou utilisé.

Les statuts ci-dessous restent **NON EXÉCUTÉ** jusqu’à ce qu’une personne renseigne une preuve observée sur l’appareil. Ne pas transformer un contrôle automatisé en résultat appareil.

## Préparation

1. Connecter un appareil avec le débogage USB autorisé, puis vérifier qu’il apparaît avec l’état `device` dans `adb devices`.
2. Installer le build de développement avec `npx expo run:android`, ou installer le profil de développement EAS configuré.
3. Installer et connecter WhatsApp, créer au moins deux contacts Android de test et rendre Google Drive visible dans le sélecteur de documents Android.
4. Utiliser uniquement des numéros et noms de test. Noter le modèle, Android, WhatsApp, le build et l’heure dans la section précédente.
5. Pour chaque ligne, remplacer **NON EXÉCUTÉ** par **RÉUSSI** ou **ÉCHEC**, puis ajouter une preuve concise sans recopier de numéro, de jeton QR ni de contenu de sauvegarde.

## Partage entrant et inscription

| Statut | Contrôle | Résultat attendu | Preuve |
| --- | --- | --- | --- |
| NON EXÉCUTÉ | Partage WhatsApp à froid | Après fermeture forcée de PartyPlanner, partager un message contenant un numéro. L’application démarre, propose l’événement approprié et préremplit le téléphone une seule fois. | À renseigner |
| NON EXÉCUTÉ | Partage WhatsApp à chaud | PartyPlanner déjà ouvert, partager un autre message. Le nouveau contenu est traité sans rejouer le partage précédent. | À renseigner |
| NON EXÉCUTÉ | Message sans numéro | Partager un message ordinaire sans numéro. Le formulaire d’inscription s’ouvre avec le champ Téléphone prêt à saisir et ne prétend pas connaître l’expéditeur WhatsApp. | À renseigner |
| NON EXÉCUTÉ | Plusieurs numéros | Partager un texte contenant au moins deux numéros. Une liste simple permet d’en choisir un; Retour Android ferme cette liste sans créer d’inscription. | À renseigner |
| NON EXÉCUTÉ | vCard partagée | Partager un contact contenant un nom et plusieurs numéros. Le numéro sélectionné et le nom partagé sont associés à l’inscription. | À renseigner |
| NON EXÉCUTÉ | Doublon | Réinscrire le même numéro normalisé dans le même événement. L’inscription existante s’ouvre et aucun doublon n’est créé. | À renseigner |
| NON EXÉCUTÉ | Dépassement de capacité | Ajouter un groupe qui dépasse la capacité. Vérifier le total proposé et la limite, revenir sans perdre les champs, puis confirmer explicitement « Ajouter quand même ». | À renseigner |
| NON EXÉCUTÉ | Numéro bloqué | Inscrire un numéro bloqué. L’explication apparaît et l’ajout nécessite une confirmation distincte de la capacité. | À renseigner |
| NON EXÉCUTÉ | Échec puis nouvelle tentative | Provoquer un échec d’écriture contrôlé sur un build de test. Les valeurs du formulaire restent présentes et « Réessayer l’ajout » reprend la même saisie. | À renseigner |

## Contacts Android

| Statut | Contrôle | Résultat attendu | Preuve |
| --- | --- | --- | --- |
| NON EXÉCUTÉ | Autorisation accordée | Activer les noms des contacts dans Réglages, accorder l’autorisation et vérifier qu’un numéro connu affiche son nom Android. | À renseigner |
| NON EXÉCUTÉ | Contact renommé | Renommer le contact dans Android Contacts, revenir dans PartyPlanner et rouvrir la liste. Le nouveau nom apparaît sans modifier l’inscription. | À renseigner |
| NON EXÉCUTÉ | Autorisation refusée | Refuser l’accès au premier affichage. L’inscription par téléphone reste entièrement utilisable et un accès aux Réglages est proposé. | À renseigner |
| NON EXÉCUTÉ | Autorisation retirée | Retirer Contacts dans les réglages système. Les noms dynamiques disparaissent, mais les inscriptions, noms saisis et noms de vCard restent disponibles. | À renseigner |

## Invitation et contrôle des entrées

| Statut | Contrôle | Résultat attendu | Preuve |
| --- | --- | --- | --- |
| NON EXÉCUTÉ | Invitation avec image | Partager une invitation. La feuille Android contient l’image QR et le message français; l’envoi reste manuel dans WhatsApp. | À renseigner |
| NON EXÉCUTÉ | Annulation et renvoi | Annuler la feuille de partage. L’inscription reste enregistrée et « Renvoyer l’invitation » ouvre une nouvelle tentative. | À renseigner |
| NON EXÉCUTÉ | QR valide | Scanner le QR dans le bon événement. Le nom, le numéro d’entrée et la taille autorisée sont affichés, puis une seule arrivée est créée. | À renseigner |
| NON EXÉCUTÉ | QR scanné deux fois | Scanner à nouveau le même QR après réinitialisation du scanner. L’heure de la première arrivée apparaît et aucune seconde arrivée n’est ajoutée. | À renseigner |
| NON EXÉCUTÉ | QR d’un autre événement | Scanner un QR appartenant à un autre événement. Il est déclaré introuvable et aucune arrivée n’est créée. | À renseigner |
| NON EXÉCUTÉ | Caméra refusée | Refuser la caméra. L’explication apparaît et le champ Numéro d’entrée reçoit le focus. | À renseigner |
| NON EXÉCUTÉ | Numéro d’entrée | Saisir le même invité par son numéro. Les états de succès, déjà arrivé, introuvable et bloqué correspondent à ceux du QR. | À renseigner |
| NON EXÉCUTÉ | Entrée bloquée | Contrôler une inscription dont le téléphone est bloqué. L’entrée reste refusée jusqu’à « Autoriser l’entrée »; le refus permet de passer au QR suivant. | À renseigner |

## Clôture et liste de blocage

| Statut | Contrôle | Résultat attendu | Preuve |
| --- | --- | --- | --- |
| NON EXÉCUTÉ | Sélection des absents | Clôturer un événement avec présents et absents. Seuls les absents sont proposés, et le compteur indique des numéros, pas des personnes accompagnantes. | À renseigner |
| NON EXÉCUTÉ | Blocage des absents | Confirmer la clôture. Les numéros sélectionnés rejoignent la liste interne; aucun message et aucun blocage WhatsApp ne se produit automatiquement. | À renseigner |
| NON EXÉCUTÉ | Sélection devenue obsolète | Faire arriver ou supprimer un invité entre la sélection et la confirmation sur un build de test. La clôture est annulée sans écriture partielle et la liste est actualisée. | À renseigner |

## Sauvegarde, hors ligne et restauration

| Statut | Contrôle | Résultat attendu | Preuve |
| --- | --- | --- | --- |
| NON EXÉCUTÉ | Fonctionnement en mode avion | En mode avion, créer un événement, inscrire un invité et contrôler son entrée. Tout le parcours local fonctionne. | À renseigner |
| NON EXÉCUTÉ | Connexion Google | Depuis l’onboarding, toucher « Continuer avec Google », choisir le compte personnel et confirmer qu’aucun dossier ni fichier n’est demandé. L’état passe à « Sauvegarde à jour ». | À renseigner |
| NON EXÉCUTÉ | Drive hors ligne et nouvelle tentative | Couper le réseau avant une écriture. Les données locales restent enregistrées, l’échec est visible, puis « Réessayer » réussit après reconnexion. | À renseigner |
| NON EXÉCUTÉ | Autorisation Google expirée | Révoquer l’accès PartyPlanner depuis le compte Google. Les données locales restent utilisables et l’application propose une reconnexion sans exposer de fichier. | À renseigner |
| NON EXÉCUTÉ | Tâche en arrière-plan | Modifier des données, mettre l’application en arrière-plan et noter l’heure réelle de la tentative. Ne pas attendre un délai précis, Android contrôle la planification. | À renseigner |
| NON EXÉCUTÉ | Conflit de données locales | Créer des données locales avant de connecter un compte contenant déjà une sauvegarde. L’application refuse d’écraser l’un ou l’autre jeu de données et explique le conflit. | À renseigner |
| NON EXÉCUTÉ | Installation vidée puis restauration | Sauvegarder, effacer les données de l’application ou réinstaller, puis connecter le même compte Google pendant l’onboarding. Vérifier que les événements, inscriptions, arrivées, blocages et réglages sont restaurés automatiquement. | À renseigner |

## Affichage, TalkBack et navigation

| Statut | Contrôle | Résultat attendu | Preuve |
| --- | --- | --- | --- |
| NON EXÉCUTÉ | Apparence sombre | Passer Android en thème sombre et parcourir tous les écrans. Texte, cartes, champs, alertes et boutons restent lisibles; le QR partagé reste noir sur blanc. | À renseigner |
| NON EXÉCUTÉ | Police à 200 % | Régler la taille de police Android à 200 %. Aucun contrôle essentiel n’est tronqué ou masqué et tous les parcours restent utilisables par défilement. | À renseigner |
| NON EXÉCUTÉ | TalkBack | Parcourir l’accueil, les formulaires, filtres, cases à cocher, avertissements, résultat de contrôle et invitation. Les rôles, libellés, états sélectionné/désactivé et erreurs sont annoncés sans dépendre de la couleur. | À renseigner |
| NON EXÉCUTÉ | Retour Android | Vérifier Retour depuis chaque écran, avertissement et sélecteur de partage entrant. Aucune saisie validée n’est perdue et aucun modal ne bloque la navigation. | À renseigner |

## Contrôle de confidentialité sur le build

- [ ] Rechercher les journaux pendant les parcours ci-dessus sans copier leur contenu dans cette checklist.
- [ ] Confirmer qu’aucun numéro de téléphone, nom d’invité, jeton QR ou corps de sauvegarde n’apparaît dans les journaux de production.
- [ ] Confirmer que le QR contient uniquement le marqueur de version et un jeton opaque.
- [ ] Confirmer que le sélecteur de partage Android annonce uniquement `text/plain`, `text/x-vcard` et `text/vcard` pour l’entrée PartyPlanner.

Validation confidentialité de cette exécution : **NON EXÉCUTÉ**.
