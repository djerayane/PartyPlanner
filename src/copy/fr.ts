export const fr = {
  navigation: {
    events: 'Événements',
    onboarding: 'Configuration',
    newEvent: 'Nouvel événement',
    settings: 'Réglages',
  },
  common: {
    cancel: 'Annuler',
    confirm: 'Confirmer',
    continue: 'Continuer',
    loading: 'Chargement en cours',
    loadingEvent: 'Chargement de l’événement',
    loadingRegistration: 'Chargement de l’inscription',
    loadingBlockedPhones: 'Chargement des numéros bloqués',
    retry: 'Réessayer',
  },
  initialization: {
    errorTitle: "Impossible d'initialiser PartyPlanner.",
  },
  sharing: {
    chooseEvent: 'Choisissez un événement',
    choosePhone: 'Choisissez un numéro',
  },
  home: {
    emptyTitle: 'Aucun événement pour le moment',
    emptyBody: 'Créez votre premier événement pour commencer à inscrire des invités.',
    createEvent: 'Créer un événement',
    loading: 'Chargement des événements',
    loadError: 'Impossible de charger les événements.',
    eventCounts: (registrations: number, expectedPeople: number) =>
      `${registrations} ${registrations === 1 ? 'inscrit' : 'inscrits'}, ${expectedPeople} ${expectedPeople === 1 ? 'personne prévue' : 'personnes prévues'}`,
    checkedInPeople: (count: number) =>
      `${count} ${count === 1 ? 'personne arrivée' : 'personnes arrivées'}`,
    capacity: (count: number) =>
      `Capacité maximale : ${count} ${count === 1 ? 'personne' : 'personnes'}`,
  },
  eventDetails: {
    emptyTitle: 'Aucun invité pour le moment',
    emptyBody: 'Ajoutez un invité ici ou partagez un message depuis WhatsApp.',
    filteredEmpty: 'Aucun invité ne correspond à ce filtre.',
    capacity: (expectedPeople: number, capacity: number) =>
      `${expectedPeople} ${expectedPeople === 1 ? 'personne prévue' : 'personnes prévues'} sur ${capacity}`,
  },
  onboarding: {
    welcomeTitle: 'Organisez vos invités simplement',
    welcomeBody: 'Créez votre événement, inscrivez vos invités et accueillez-les sans vous perdre dans les détails.',
    start: 'Commencer',
    back: 'Retour',
    countryTitle: 'Quel est votre pays ?',
    countryBody: 'Cela nous aide à reconnaître correctement les numéros de téléphone.',
    contactsStepTitle: 'Retrouvez les noms de vos invités',
    contactsStepBody: 'Autorisez PartyPlanner à lire vos contacts pour afficher les noms à la place des numéros. Rien n’est envoyé en ligne.',
    allowContacts: 'Autoriser les contacts',
    continueWithoutContacts: 'Continuer sans les contacts',
    contactsGranted: 'Les noms de vos contacts sont activés.',
    contactsDenied: 'Vous pourrez toujours inscrire vos invités avec leur numéro. Cette option reste disponible dans les réglages.',
    backupStepTitle: 'Gardez vos données en sécurité',
    backupStepBody: 'La sauvegarde automatique vous permettra de retrouver vos événements si vous changez de téléphone.',
    configureBackupLater: 'Configurer plus tard',
    title: 'Bienvenue dans PartyPlanner',
    intro: 'Configurez les options de base avant de créer votre premier événement.',
    countryLabel: 'Pays utilisé pour les numéros de téléphone',
    france: 'France, indicatif +33',
    contactsTitle: 'Noms des contacts',
    contactsExplanation:
      "PartyPlanner peut rechercher le nom associé à un numéro dans vos contacts. Cet accès est facultatif et sera demandé seulement si vous choisissez de l'activer.",
    deferContacts: 'Plus tard pour les contacts',
    contactsDeferred: 'Recherche de contacts reportée.',
    backupTitle: 'Sauvegarde automatique',
    backupExplanation:
      'La sauvegarde automatique est facultative. La sauvegarde est non chiffrée. Google Drive est recommandé quand il apparaît dans le sélecteur Android. Le fichier contient des numéros de téléphone. Il est protégé par les autorisations du compte du dossier choisi, pas par un mot de passe PartyPlanner.',
    chooseBackupFolder: 'Choisir un dossier de sauvegarde',
    deferBackup: 'Plus tard pour la sauvegarde',
    backupDeferred: 'Sauvegarde automatique reportée.',
    finish: 'Terminer la configuration',
    saveError: 'Impossible de terminer la configuration. Réessayez.',
    defaultInvitationTemplate:
      'Invitation pour {eventName}. Entrée numéro {entryNumber}. Nombre de personnes : {partySize}.',
    defaultBlockExplanationTemplate:
      "Une information importante concerne votre inscription. Contactez l'organisateur pour plus de détails.",
  },
  eventForm: {
    name: "Nom de l'événement",
    dateTime: 'Date et heure',
    chooseDateTime: 'Choisir la date et l’heure',
    dateTimePlaceholder: '12/09/2026 18:30',
    location: 'Lieu facultatif',
    capacity: 'Capacité maximale facultative',
    create: "Créer l'événement",
    retryCreate: 'Réessayer la création',
    nameRequired: "Saisissez le nom de l'événement.",
    dateRequired: 'Saisissez la date et l’heure.',
    dateInvalid: 'Saisissez la date et l’heure au format JJ/MM/AAAA HH:MM.',
    capacityInvalid: 'Saisissez un nombre entier supérieur à zéro.',
    createError: "Impossible de créer l'événement. Réessayez.",
  },
  backup: {
    title: 'Sauvegarde et restauration',
    privacy:
      'La sauvegarde est non chiffrée. Google Drive est recommandé quand il apparaît dans le sélecteur Android. Le fichier de sauvegarde contient des numéros de téléphone. Il est protégé par les autorisations du compte du dossier choisi, pas par un mot de passe PartyPlanner.',
    automaticTiming:
      'Android choisit le moment des tentatives en arrière-plan. Les sauvegardes après une modification restent prioritaires.',
    disabled: 'Sauvegarde désactivée',
    upToDate: 'Sauvegarde à jour',
    pending: 'Sauvegarde en attente',
    failed: 'Échec de la sauvegarde',
    noSuccess: 'Aucune sauvegarde réussie pour le moment.',
    lastSuccess: (value: string) => `Dernière réussite : ${value}`,
    chooseFolder: 'Choisir un dossier',
    chooseFolderAgain: 'Choisir à nouveau le dossier',
    changeFolder: 'Changer de dossier',
    disable: 'Désactiver la sauvegarde',
    backupNow: 'Sauvegarder maintenant',
    restore: 'Restaurer',
    retry: 'Réessayer',
    messages: 'Messages',
    blockedPhones: 'Numéros bloqués',
    operationError: 'Impossible de terminer cette opération. Les données locales sont inchangées.',
    permissionRevoked:
      'L’accès au dossier de sauvegarde a été retiré. Choisissez à nouveau le dossier. Les données locales restent disponibles.',
    invalidRestore:
      'Ce fichier de sauvegarde est invalide. Les données locales sont inchangées.',
    incompatibleRestore:
      'Cette version du fichier de sauvegarde n’est pas compatible. Les données locales sont inchangées.',
    restored: (events: number, registrations: number, attendance: number, blocked: number) =>
      `${events} ${events === 1 ? 'événement' : 'événements'}, ${registrations} ${registrations === 1 ? 'inscription' : 'inscriptions'}, ${attendance} ${attendance === 1 ? 'arrivée' : 'arrivées'} et ${blocked} ${blocked === 1 ? 'numéro bloqué' : 'numéros bloqués'} restaurés.`,
  },
  contacts: {
    title: 'Noms des contacts',
    denied:
      'Accès aux contacts non accordé. Vous pouvez continuer avec le numéro.',
    openAndroidSettings: 'Ouvrir les réglages Android',
    settingsExplanation:
      'Cette option recherche les noms dans les contacts Android. L’inscription par numéro reste disponible si l’accès est refusé ou retiré.',
    enable: 'Activer les noms des contacts',
    disable: 'Désactiver les noms des contacts',
  },
  form: { unavailable: 'indisponible' },
} as const;
