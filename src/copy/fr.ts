export const fr = {
  navigation: {
    events: 'Événements',
    onboarding: 'Configuration',
    newEvent: 'Nouvel événement',
    settings: 'Réglages',
  },
  common: {
    loading: 'Chargement en cours',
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
    createEvent: 'Créer un événement',
    loading: 'Chargement des événements',
    loadError: 'Impossible de charger les événements.',
    eventCounts: (registrations: number, expectedPeople: number) =>
      `${registrations} ${registrations === 1 ? 'inscrit' : 'inscrits'}, ${expectedPeople} ${expectedPeople === 1 ? 'personne prévue' : 'personnes prévues'}`,
    checkedInPeople: (count: number) =>
      `${count} ${count === 1 ? 'personne arrivée' : 'personnes arrivées'}`,
    capacity: (count: number) => `Capacité maximale : ${count} personnes`,
  },
  onboarding: {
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
      'Invitation pour {eventName}. Entrée numéro {entryNumber}. {partySize} personne(s).',
    defaultBlockExplanationTemplate:
      "Une information importante concerne votre inscription. Contactez l'organisateur pour plus de détails.",
  },
  eventForm: {
    name: "Nom de l'événement",
    dateTime: 'Date et heure',
    dateTimePlaceholder: '2026-09-12T18:30:00.000Z',
    location: 'Lieu facultatif',
    capacity: 'Capacité maximale facultative',
    create: "Créer l'événement",
    nameRequired: "Saisissez le nom de l'événement.",
    dateRequired: 'Saisissez la date et l’heure.',
    dateInvalid: 'Saisissez une date et une heure valides.',
    capacityInvalid: 'Saisissez un nombre entier supérieur à zéro.',
    createError: "Impossible de créer l'événement. Réessayez.",
  },
  backup: {
    title: 'Sauvegarde et restauration',
    privacy:
      'La sauvegarde est non chiffrée. Google Drive est recommandé quand il apparaît dans le sélecteur Android. Le fichier de sauvegarde contient des numéros de téléphone. Il est protégé par les autorisations du compte du dossier choisi, pas par un mot de passe PartyPlanner.',
    automaticTiming:
      'Android choisit le moment des tentatives en arrière plan. Les sauvegardes après une modification restent prioritaires.',
    disabled: 'Sauvegarde désactivée',
    upToDate: 'Sauvegarde à jour',
    pending: 'Sauvegarde en attente',
    failed: 'Échec de la sauvegarde',
    noSuccess: 'Aucune sauvegarde réussie pour le moment.',
    lastSuccess: (value: string) => `Dernière réussite : ${value}`,
    chooseFolder: 'Choisir un dossier',
    changeFolder: 'Changer de dossier',
    disable: 'Désactiver la sauvegarde',
    backupNow: 'Sauvegarder maintenant',
    restore: 'Restaurer',
    retry: 'Réessayer',
    messages: 'Messages',
    blockedPhones: 'Numéros bloqués',
    operationError: 'Impossible de terminer cette opération. Les données locales sont inchangées.',
    restored: (events: number, registrations: number, attendance: number, blocked: number) =>
      `${events} ${events === 1 ? 'événement' : 'événements'}, ${registrations} ${registrations === 1 ? 'inscription' : 'inscriptions'}, ${attendance} ${attendance === 1 ? 'arrivée' : 'arrivées'} et ${blocked} ${blocked === 1 ? 'numéro bloqué' : 'numéros bloqués'} restaurés.`,
  },
  form: { unavailable: 'indisponible' },
} as const;
