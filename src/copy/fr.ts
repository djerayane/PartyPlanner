export const fr = {
  navigation: {
    events: 'Événements',
    onboarding: 'Configuration',
    newEvent: 'Nouvel événement',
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
      'La sauvegarde automatique est facultative. Avant de choisir un dossier, PartyPlanner expliquera quelles données seront sauvegardées.',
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
  form: { unavailable: 'indisponible' },
} as const;
