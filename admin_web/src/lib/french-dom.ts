// The French dictionary and the DOM translation engine. This module is large,
// so nothing imports it statically: `french-dom-runtime.ts` (the hook every
// console mounts) loads it only when the page is in French.

import { applyCustomerHead, setTabTitle } from "./page-head.ts";
import { translateAuditSummary } from "./audit-summaries.ts";
import { currentWebLanguage } from "./language.ts";

export { resolveLang } from "./language.ts";

const CUSTOMER_SHIPPING_TRANSLATIONS: Record<string, string> = {
  "Services & coverage": "Services et couverture",
  "Identity and verification": "Identité et vérification",
  "Availability, pickup, rates, and routes":
    "Disponibilité, collecte, tarifs et itinéraires",
  "Identity, branding, customer-facing details, and verification.":
    "Identité, image de marque, informations destinées aux clients et vérification.",
  "Manage what you offer, how customers are served, and where each service is available.":
    "Gérez vos services, la façon dont les clients sont servis et les zones où chaque service est disponible.",
  "Saving settings...": "Enregistrement des paramètres...",
  "Save service settings": "Enregistrer les paramètres des services",
  "You can review these settings. Only the business owner can change service availability and pricing.":
    "Vous pouvez consulter ces paramètres. Seul le propriétaire de l’entreprise peut modifier la disponibilité et les tarifs des services.",
  "0 of 6 services active": "0 service actif sur 6",
  "1 of 6 services active": "1 service actif sur 6",
  "2 of 6 services active": "2 services actifs sur 6",
  "3 of 6 services active": "3 services actifs sur 6",
  "4 of 6 services active": "4 services actifs sur 6",
  "5 of 6 services active": "5 services actifs sur 6",
  "6 of 6 services active": "6 services actifs sur 6",
  "0 of 7 services active": "0 service actif sur 7",
  "1 of 7 services active": "1 service actif sur 7",
  "2 of 7 services active": "2 services actifs sur 7",
  "3 of 7 services active": "3 services actifs sur 7",
  "4 of 7 services active": "4 services actifs sur 7",
  "5 of 7 services active": "5 services actifs sur 7",
  "6 of 7 services active": "6 services actifs sur 7",
  "7 of 7 services active": "7 services actifs sur 7",
  "Products, stock, QR tags, and shop sales.": "Produits, stock, étiquettes QR et ventes de la boutique.",
  "Select a service to reveal only the settings it needs.":
    "Sélectionnez un service pour afficher uniquement les paramètres dont il a besoin.",
  "1 · Services": "1 · Services",
  "Country routes, barrel prices, and delivery estimates.":
    "Itinéraires par pays, tarifs des barils et délais de livraison.",
  "Open shared loads on your active barrel routes.":
    "Ouvrez des chargements partagés sur vos itinéraires de barils actifs.",
  "Air and sea rates, departure days, and pickup.":
    "Tarifs aériens et maritimes, jours de départ et collecte.",
  "Vehicle listings, customer holds, and purchases.":
    "Annonces de véhicules, blocages clients et achats.",
  "Country coverage and customer quote requests.":
    "Couverture par pays et demandes de devis clients.",
  "Facility capacity, rates, and vehicle pickup.":
    "Capacité du site, tarifs et collecte de véhicules.",
  Active: "Actif",
  "Not offered": "Non proposé",
  "Service rules": "Règles des services",
  "Pricing, pickup, and facility details stay with the service they control.":
    "Les tarifs, la collecte et les informations du site restent associés au service qu’ils contrôlent.",
  "2 · Rules": "2 · Règles",
  "Car sales · paid holds": "Vente de voitures · blocages payants",
  "Set how customers pay to reserve a vehicle temporarily.":
    "Définissez comment les clients paient pour réserver temporairement un véhicule.",
  "Maximum hold days": "Nombre maximal de jours de blocage",
  "Freight · customer pickup": "Fret · collecte chez le client",
  "Offer collection from a customer address and calculate the fee consistently.":
    "Proposez la collecte à l’adresse du client et calculez les frais de manière cohérente.",
  "Home pickup · all services": "Collecte à domicile · tous les services",
  "Collecting items from the customer’s address instead of them bringing it to you. Each service either follows your shared plan or sets its own.":
    "Enlever les articles à l’adresse du client au lieu qu’il vous les apporte. Chaque service suit votre plan partagé ou définit le sien.",
  "Use one shared plan": "Utiliser un plan partagé",
  "Services set to “follow the shared plan” below are priced by these settings.":
    "Les services réglés sur « suivre le plan partagé » ci-dessous sont tarifés selon ces réglages.",
  "Each service, one at a time": "Chaque service, un par un",
  "Taking pickups:": "Collectes assurées :",
  "No service is taking pickups.": "Aucun service n’assure de collecte.",
  "Customers bring everything to you.":
    "Les clients vous apportent tout sur place.",
  "Customers bring these to you:": "Les clients vous apportent ceux-ci :",
  "Follow the shared plan": "Suivre le plan partagé",
  "Set its own pickup fees": "Définir ses propres frais de collecte",
  "No pickup for this service": "Pas de collecte pour ce service",
  "No pickup: the shared plan above is off. Turn it on, or give this service its own fees.":
    "Pas de collecte : le plan partagé ci-dessus est désactivé. Activez-le ou donnez à ce service ses propres frais.",
  "Takes pickups on these fees, whether or not the shared plan is on.":
    "Assure les collectes à ces frais, que le plan partagé soit activé ou non.",
  "Use shared plan": "Utiliser le plan partagé",
  "Custom settings": "Réglages personnalisés",
  "No pickup": "Pas de collecte",
  "By borough (NYC)": "Par arrondissement (NYC)",
  "Maximum pickup distance (miles) — required":
    "Distance maximale de collecte (miles) — obligatoire",
  "e.g. 25": "p. ex. 25",
  "e.g. MSKU1234567": "ex. MSKU1234567",
  "One price for any pickup within your maximum distance. Addresses beyond it are refused, never surcharged.":
    "Un prix unique pour toute collecte dans votre distance maximale. Les adresses au-delà sont refusées, jamais surfacturées.",
  "Flat pickup fee (USD)": "Frais fixes de collecte (USD)",
  "Fee = base fee + per-mile rate × driving distance, never below your minimum. Addresses beyond your maximum distance are refused.":
    "Frais = frais de base + tarif au mile × distance routière, jamais en dessous de votre minimum. Les adresses au-delà de votre distance maximale sont refusées.",
  "Where your pickups start from": "Point de départ de vos collectes",
  "Per mile (USD)": "Par mile (USD)",
  "One flat fee per borough you serve. Leave a borough blank to not serve it — the customer's address decides which fee applies.":
    "Un tarif fixe par arrondissement desservi. Laissez un arrondissement vide pour ne pas le desservir — l’adresse du client détermine le tarif appliqué.",
  "Not served": "Non desservi",
  "Set one flat pickup fee for every borough you serve.":
    "Définissez un tarif de collecte fixe pour chaque arrondissement desservi.",
  "Fee = base fee + per-kilometre rate × driving distance. Zero rates mean free pickup.":
    "Frais = frais de base + tarif au kilomètre × distance routière. Des tarifs à zéro signifient une collecte gratuite.",
  "Maximum distance (km)": "Distance maximale (km)",
  "Customers bring freight to your business. Turn pickup on to configure collection pricing.":
    "Les clients apportent le fret à votre entreprise. Activez la collecte pour configurer sa tarification.",
  "Car parking · facility": "Stationnement · site",
  "Keep capacity, customer rates, location, and pickup together.":
    "Regroupez la capacité, les tarifs clients, l’emplacement et la collecte.",
  "Vehicle pickup on": "Collecte de véhicule activée",
  "Vehicle pickup off": "Collecte de véhicule désactivée",
  "Parking address": "Adresse du stationnement",
  "Parking country": "Pays du stationnement",
  "Parking country options": "Options de pays du stationnement",
  "Parking state": "État du stationnement",
  "Parking state options": "Options d’État du stationnement",
  "State or region": "État ou région",
  "Parking city": "Ville du stationnement",
  "Parking city options": "Options de ville du stationnement",
  "No states match your search.": "Aucun État ne correspond à votre recherche.",
  "No cities match your search.": "Aucune ville ne correspond à votre recherche.",
  "Search or choose a state": "Rechercher ou choisir un État",
  "Search or choose a city": "Rechercher ou choisir une ville",
  "Total parking spaces": "Nombre total de places",
  "Blocked spaces": "Places bloquées",
  "Daily rate (USD)": "Tarif journalier (USD)",
  "Minimum stay (days)": "Durée minimale (jours)",
  "Weekly rate (USD, optional)": "Tarif hebdomadaire (USD, facultatif)",
  "Monthly rate (USD, optional)": "Tarif mensuel (USD, facultatif)",
  "Vehicle pickup fee (USD)": "Frais de collecte du véhicule (USD)",
  "Parking instructions": "Instructions de stationnement",
  "Entry instructions, hours, or customer notes":
    "Instructions d’accès, horaires ou notes pour les clients",
  "Country coverage & route pricing":
    "Couverture par pays et tarification des itinéraires",
  "Choose countries, customer rates, departure days, and delivery estimates.":
    "Choisissez les pays, les tarifs clients, les jours de départ et les délais de livraison.",
  "4 · Coverage": "4 · Couverture",
  "Office locations": "Lieux de dépôt",
  "Add every physical location customers can bring items to.":
    "Ajoutez chaque lieu physique où les clients peuvent apporter leurs articles.",
  "Extra offices are optional. Customers use headquarters unless you add more drop-off locations.":
    "Les bureaux supplémentaires sont facultatifs. Les clients utilisent le siège, sauf si vous ajoutez d’autres lieux de dépôt.",
  "3 · Locations": "3 · Lieux",
  "Add location": "Ajouter un lieu",
  "Customers choosing “bring to office” pick from these locations. Add every branch customers can physically drop items off at.":
    "Les clients qui choisissent « apporter au bureau » choisissent parmi ces lieux. Ajoutez chaque succursale où les clients peuvent déposer leurs articles en personne.",
  "Extra offices are optional. Customers already drop off at your headquarters address unless you add another location.":
    "Les bureaux supplémentaires sont facultatifs. Les clients déposent déjà à l’adresse du siège, sauf si vous ajoutez un autre lieu.",
  "No office locations yet": "Aucun lieu de dépôt pour le moment",
  "No extra office locations yet":
    "Aucun bureau supplémentaire pour le moment",
  "Add at least one so customers can drop off items in person.":
    "Ajoutez-en au moins un pour que les clients puissent déposer leurs articles en personne.",
  "Headquarters is the default drop-off. Add another location only if customers can drop off at more than one place.":
    "Le siège est le lieu de dépôt par défaut. Ajoutez un autre lieu uniquement si les clients peuvent déposer à plusieurs endroits.",
  "Add your first location": "Ajoutez votre premier lieu",
  "No address on file": "Aucune adresse enregistrée",
  Pause: "Suspendre",
  Reactivate: "Réactiver",
  "Location paused.": "Lieu suspendu.",
  "Location reactivated.": "Lieu réactivé.",
  "Edit location": "Modifier le lieu",
  "Add office location": "Ajouter un lieu de dépôt",
  "Where can customers drop off items in person?":
    "Où les clients peuvent-ils déposer leurs articles en personne ?",
  "Location name": "Nom du lieu",
  "e.g. Bronx Warehouse": "p. ex. Entrepôt du Bronx",
  "Enter a name for this location.": "Saisissez un nom pour ce lieu.",
  "Enter an address.": "Saisissez une adresse.",
  "Location saved.": "Lieu enregistré.",
  "Save location": "Enregistrer le lieu",
  "Service settings saved": "Paramètres des services enregistrés",
  "Business profile is still loading.":
    "Le profil de l’entreprise est encore en cours de chargement.",
  "Only the business owner can change service settings.":
    "Seul le propriétaire de l’entreprise peut modifier les paramètres des services.",
  "Complete the parking location, capacity, and pricing.":
    "Complétez l’emplacement, la capacité et les tarifs du stationnement.",
  "Service coverage by country": "Couverture des services par pays",
  "Choose which services customers can request in each country.":
    "Choisissez les services que les clients peuvent demander dans chaque pays.",
  "serving customers": "desservant les clients",
  "Add country": "Ajouter un pays",
  "Services your business offers": "Services proposés par votre entreprise",
  "Country coverage is configured separately below.":
    "La couverture par pays est configurée séparément ci-dessous.",
  "Freight — Air": "Fret — Aérien",
  "Freight — Sea": "Fret — Maritime",
  "No shipping or transport services enabled":
    "Aucun service d’expédition ou de transport activé",
  "Manage services": "Gérer les services",
  "Search countries or services…": "Rechercher des pays ou des services…",
  "Search countries or services": "Rechercher des pays ou des services",
  "Choose your business services first":
    "Choisissez d’abord les services de votre entreprise",
  "Enable barrel shipping, freight, or car transport before configuring country coverage.":
    "Activez l’expédition de barils, le fret ou le transport de véhicules avant de configurer la couverture par pays.",
  "Manage business services": "Gérer les services de l’entreprise",
  "No country coverage yet": "Aucune couverture par pays pour le moment",
  "Add a country, then choose exactly which services customers can request there.":
    "Ajoutez un pays, puis choisissez précisément les services que les clients peuvent y demander.",
  "Add your first country": "Ajouter votre premier pays",
  "No countries match your search":
    "Aucun pays ne correspond à votre recherche",
  "Try another country or service name.":
    "Essayez un autre pays ou un autre nom de service.",
  "Clear search": "Effacer la recherche",
  "Coverage and customer rates": "Couverture et tarifs clients",
  Delivery: "Livraison",
  Status: "Statut",
  Action: "Action",
  "No services configured": "Aucun service configuré",
  Barrel: "Baril",
  Air: "Aérien",
  Sea: "Maritime",
  Quotes: "Devis",
  "Not set": "Non défini",
  "No estimate needed": "Aucune estimation nécessaire",
  Paused: "Suspendu",
  Configure: "Configurer",
  "Pause all": "Tout suspendre",
  "All services paused for this country.":
    "Tous les services sont suspendus pour ce pays.",
  "Configure country": "Configurer le pays",
  "Add country coverage": "Ajouter une couverture pays",
  "Choose a country and the services available there.":
    "Choisissez un pays et les services qui y sont disponibles.",
  "Available in this country": "Disponible dans ce pays",
  "available in this country": "disponible dans ce pays",
  "Turn on only the services customers can request for this route.":
    "Activez uniquement les services que les clients peuvent demander pour cet itinéraire.",
  "Set the customer price for each barrel.":
    "Définissez le prix client pour chaque baril.",
  "Set the customer rate per kilogram for air freight.":
    "Définissez le tarif client par kilogramme pour le fret aérien.",
  "Set the customer rate per kilogram for sea freight.":
    "Définissez le tarif client par kilogramme pour le fret maritime.",
  "Air freight departure days": "Jours de départ du fret aérien",
  "Sea freight departure days": "Jours de départ du fret maritime",
  "Optional. Choose the regular days this service departs.":
    "Facultatif. Choisissez les jours de départ habituels de ce service.",
  Monday: "Lundi",
  Tuesday: "Mardi",
  Wednesday: "Mercredi",
  Thursday: "Jeudi",
  Friday: "Vendredi",
  Saturday: "Samedi",
  Sunday: "Dimanche",
  Mon: "Lun",
  Tue: "Mar",
  Wed: "Mer",
  Thu: "Jeu",
  Fri: "Ven",
  Sat: "Sam",
  Sun: "Dim",
  "Typical delivery": "Livraison habituelle",
  "Typical delivery (air)": "Livraison habituelle (aérien)",
  "Typical delivery (sea)": "Livraison habituelle (maritime)",
  days: "jours",
  "Regular departure days": "Jours de départ habituels",
  "Car transport quotes": "Devis de transport de véhicules",
  "Customers can request a quote. You set the route price when responding.":
    "Les clients peuvent demander un devis. Vous fixez le prix de l’itinéraire lors de votre réponse.",
  "Estimated delivery (optional)": "Livraison estimée (facultatif)",
  "Minimum days": "Jours minimum",
  "Maximum days": "Jours maximum",
  "Customer route note (optional)":
    "Note d’itinéraire pour les clients (facultatif)",
  "e.g. Door-to-door delivery in Conakry included":
    "p. ex. Livraison porte-à-porte à Conakry incluse",
  // Pickup details per destination (destination form, destination-pickup.ts).
  "Pickup in this country": "Retrait dans ce pays",
  "Where customers collect their goods. The ready-for-pickup WhatsApp message gives these. Without them, customers are told to ask at your business phone number.":
    "Où les clients récupèrent leurs marchandises. Le message WhatsApp « prêt à récupérer » les indique. Sans eux, les clients sont invités à demander au numéro de téléphone de votre entreprise.",
  // Asked when a container is marked ready for pickup and its destination
  // has no pickup place (containers-panel.tsx), and said on Today and in
  // the destination list.
  "Where do customers pick up?": "Où les clients récupèrent-ils ?",
  "The WhatsApp message tells customers where to collect and which number to call. This destination has no pickup place yet:":
    "Le message WhatsApp indique aux clients où récupérer et quel numéro appeler. Cette destination n’a pas encore de lieu de retrait :",
  "Pickup phone": "Téléphone de collecte",
  "Saved for every package going to this destination. You can change it in Destinations.":
    "Enregistré pour tous les colis vers cette destination. Vous pouvez le modifier dans Destinations.",
  "Send without it": "Envoyer sans",
  "Save and mark ready": "Enregistrer et marquer prêt",
  "Add the pickup address.": "Ajoutez l’adresse de collecte.",
  "Add the pickup phone.": "Ajoutez le téléphone de collecte.",
  "Destinations with no pickup place": "Destinations sans lieu de retrait",
  "No pickup place yet": "Pas encore de lieu de retrait",
  "No pickup phone yet": "Pas encore de téléphone de collecte",
  "No pickup address yet": "Pas encore d’adresse de collecte",
  "Pickup city (optional)": "Ville de collecte (facultatif)",
  "Pickup phone (optional)": "Téléphone de collecte (facultatif)",
  "e.g. Conakry": "p. ex. Conakry",
  "e.g. Madina, near the market": "p. ex. Madina, près du marché",
  "The pickup city can be at most 80 characters.":
    "La ville de collecte peut compter au plus 80 caractères.",
  "The pickup address can be at most 200 characters.":
    "L’adresse de collecte peut compter au plus 200 caractères.",
  "The pickup phone needs its country code, like +224 620 00 00 00.":
    "Le téléphone de collecte doit comporter l’indicatif du pays, comme +224 620 00 00 00.",
  "service visible to customers": "service visible pour les clients",
  "services visible to customers": "services visibles pour les clients",
  "Configuration saved.": "Configuration enregistrée.",
  "Saving configuration...": "Enregistrement de la configuration...",
  "Save configuration": "Enregistrer la configuration",
  "Barrel fee": "Tarif par baril",
  "Air / kg": "Aérien / kg",
  "Sea / kg": "Maritime / kg",
  "Barrel min": "Baril min",
  "Barrel max": "Baril max",
  "Air min": "Aérien min",
  "Air max": "Aérien max",
  "Sea min": "Maritime min",
  "Sea max": "Maritime max",
  "Car quotes": "Devis de transport",
  "Choose at least one service for this country.":
    "Choisissez au moins un service pour ce pays.",
  "Enter an air freight price per kilogram greater than zero.":
    "Saisissez un tarif de fret aérien par kilogramme supérieur à zéro.",
  "Enter a sea freight price per kilogram greater than zero.":
    "Saisissez un tarif de fret maritime par kilogramme supérieur à zéro.",
  "Add a destination": "Ajouter une destination",
  "Add another destination": "Ajouter une autre destination",
  "Add each destination, business, receiver, and barrel quantity to one order.":
    "Ajoutez chaque destination, entreprise, destinataire et quantité de barils à une seule commande.",
  "Add to order": "Ajouter à la commande",
  "Address suggestions": "Suggestions d’adresses",
  // Split customer address fields (docs/PLAN-2026-08-backlog.md item 1).
  "Street address": "Adresse (rue)",
  "Pickup street address": "Adresse de collecte (rue)",
  "Exact pickup street address (optional)":
    "Adresse exacte de collecte (facultatif)",
  "Apartment, suite, or unit (optional)":
    "Appartement, bureau ou unité (facultatif)",
  "Apartment numbers are rarely in the suggestion — add yours here.":
    "Les numéros d’appartement figurent rarement dans la suggestion — ajoutez le vôtre ici.",
  "ZIP or postal code": "Code postal",
  "Select a state": "Sélectionnez un État",
  "Select a country": "Sélectionnez un pays",
  "locations available — choose one":
    "lieux disponibles — choisissez-en un",
  "Address suggestions are unavailable. Enter the complete address to continue.":
    "Les suggestions d’adresses sont indisponibles. Saisissez l’adresse complète pour continuer.",
  "Almost there": "Vous y êtes presque",
  "Barrel order": "Commande de barils",
  barrel: "baril",
  barrels: "barils",
  "Barrels for this destination": "Barils pour cette destination",
  "Check pickup price": "Vérifier le tarif de collecte",
  "Checking pickup availability...":
    "Vérification de la disponibilité de la collecte...",
  "Choose the country, business, receiver, and quantity.":
    "Choisissez le pays, l’entreprise, le destinataire et la quantité.",
  "Confirmed from the pickup address.":
    "Confirmée à partir de l’adresse de collecte.",
  "Destination shipments": "Expéditions de destination",
  "destination shipment": "expédition de destination",
  "destination shipments": "expéditions de destination",
  "Different pickups": "Collectes différentes",
  "Edit destination": "Modifier la destination",
  "Each pickup fee is shown for its destination shipment.":
    "Chaque frais de collecte est indiqué pour son expédition de destination.",
  "Enter a complete address.": "Saisissez une adresse complète.",
  "Enter a complete pickup address.":
    "Saisissez une adresse de collecte complète.",
  "Enter a complete pickup address to check availability and price.":
    "Saisissez une adresse de collecte complète pour vérifier la disponibilité et le tarif.",
  "Enter a pickup address": "Saisissez une adresse de collecte",
  "Enter an address": "Saisissez une adresse",
  "Enter a pickup address to see the complete total.":
    "Saisissez une adresse de collecte pour voir le total complet.",
  "How should these destination shipments be collected?":
    "Comment ces expéditions de destination doivent-elles être collectées ?",
  "Pickup available": "Collecte disponible",
  "Pickup details": "Détails de collecte",
  "Pickup total": "Total de la collecte",
  Shipping: "Expédition",
  "Same pickup": "Même collecte",
  "Searching addresses...": "Recherche d’adresses...",
  "Save destination": "Enregistrer la destination",
  "Send barrels": "Envoyer des barils",
  "Service area": "Zone desservie",
  "Start typing a pickup address":
    "Commencez à saisir une adresse de collecte",
  "Start typing an address": "Commencez à saisir une adresse",
  "The barrel order could not be started. Check the details and try again.":
    "La commande de barils n’a pas pu être démarrée. Vérifiez les informations et réessayez.",
  "The shared pickup fee is charged once per destination shipment.":
    "Les frais de collecte partagée sont facturés une fois par expédition de destination.",
  "No matching addresses. Keep typing or enter the complete address.":
    "Aucune adresse correspondante. Continuez à saisir ou entrez l’adresse complète.",
  "Total barrels": "Nombre total de barils",
  "Total pending": "Total en attente",
  "Available balance will be applied first.":
    "Le solde disponible sera appliqué en premier.",
  "We couldn’t check pickup availability. Check the address and try again.":
    "Nous n’avons pas pu vérifier la disponibilité de la collecte. Vérifiez l’adresse et réessayez.",
  "Who is sending this barrel order?":
    "Qui envoie cette commande de barils ?",
  "Calculate pickup & continue": "Calculer la collecte et continuer",
  "Close account access": "Fermer l’accès au compte",
  "Compare services and prepare your request.":
    "Comparez les services et préparez votre demande.",
  "Enter a New York pickup address":
    "Saisissez une adresse de collecte à New York",
  "Pickup option": "Option de collecte",
  "Pick up": "Collecte",
  "Bring to office": "Apporter au bureau",
  "Drop off at": "Déposer à",
  "Drop off at the business office": "Déposer au bureau de l’entreprise",
  "Detected from the address. Change it only if needed.":
    "Détecté à partir de l’adresse. Modifiez-le seulement si nécessaire.",
  "Pickup pricing is based on the selected New York City borough.":
    "Le tarif de collecte dépend de l’arrondissement de New York sélectionné.",
  "Enter a valid New York City pickup address to see the complete total.":
    "Saisissez une adresse de collecte valide à New York pour voir le total complet.",
  "Include a New York City borough or ZIP code.":
    "Indiquez un arrondissement de New York ou un code postal.",
  "Pickup time must be in the future.":
    "L’heure de collecte doit être dans le futur.",
  "Loading pickup pricing...":
    "Chargement du tarif de collecte...",
  "Pickup pricing could not be loaded. Try again or choose office drop-off.":
    "Le tarif de collecte n’a pas pu être chargé. Réessayez ou choisissez le dépôt au bureau.",
  "Retry pickup pricing": "Réessayer le tarif de collecte",
  "Waiting for a valid NYC address":
    "En attente d’une adresse valide à New York",
  "Detected from the address or ZIP code.":
    "Détecté à partir de l’adresse ou du code postal.",
  "Select borough": "Sélectionnez un arrondissement",
  "Bring the barrel to": "Apportez le baril à",
  "Explore services": "Découvrir les services",
  "Open my workspace": "Ouvrir mon espace client",
  "Prepare your service request": "Préparez votre demande de service",
  "Access your Laawol account": "Accédez à votre compte Laawol",
  "Sign in to open your workspace, or create an account if you are new to Laawol.":
    "Connectez-vous pour ouvrir votre espace, ou créez un compte si vous découvrez Laawol.",
  "Save your barrel request": "Enregistrez votre demande de baril",
  "Save your car request": "Enregistrez votre demande de voiture",
  "Save your car transport request":
    "Enregistrez votre demande de transport de véhicule",
  "Save your freight request": "Enregistrez votre demande de fret",
  "Save your parking request": "Enregistrez votre demande de stationnement",
  "Save your shared-barrel request":
    "Enregistrez votre demande de baril partagé",
  "Saved recipients": "Destinataires enregistrés",
  "Securing your account and restoring the request...":
    "Sécurisation de votre compte et restauration de la demande...",
  "Sign in or create a free account to save this request and continue. Your details will stay here.":
    "Connectez-vous ou créez un compte gratuit pour enregistrer cette demande et continuer. Vos informations resteront ici.",
  "Sign in to browse shares": "Se connecter pour voir les parts",
  "Sign in to save & continue": "Se connecter pour enregistrer et continuer",
  "Sign in to see available shared barrels":
    "Connectez-vous pour voir les barils partagés disponibles",
  "Sign in to see parking": "Se connecter pour voir le stationnement",
  "You can still prepare a new shared-barrel request before creating an account.":
    "Vous pouvez toujours préparer une nouvelle demande de baril partagé avant de créer un compte.",
  "What's in the box?":
    "Qu'y a-t-il dans le colis ?",
  "Add an item":
    "Ajouter un article",
  "Name the item":
    "Nommez l'article",
  "Whole box weight (kg), if you know it":
    "Poids total du colis (kg), si vous le connaissez",
  "Anything else the businesses should know?":
    "Autre chose que les entreprises devraient savoir ?",
  "Packing, condition, timing - whatever helps them price it.":
    "Emballage, état, délais - tout ce qui les aide à fixer un prix.",
  "Everything not listed above, weighed together.":
    "Tout ce qui n'est pas listé ci-dessus, pesé ensemble.",
  ", by weight":
    ", au poids",
  "What else is in the box?":
    "Quoi d'autre dans le colis ?",
  "Add another priced item":
    "Ajouter un autre article au prix fixé",
  "Other goods, weighed":
    "Autres marchandises, au poids",
  "Box estimate":
    "Estimation du colis",
  "once the business weighs the box.":
    "une fois le colis pesé par l'entreprise.",
  "is weighed by this business - include it in the weighed kilos instead.":
    "est pesé par cette entreprise - incluez-le plutôt dans les kilos pesés.",
  "has no price from this business - ask for a price instead.":
    "n'a pas de prix chez cette entreprise - demandez plutôt un prix.",
  "This box could not be priced. Adjust the list.":
    "Ce colis n'a pas pu être tarifé. Ajustez la liste.",
  "your price ×":
    "votre prix ×",
  "weighed with the rest":
    "pesé avec le reste",
  "no price set":
    "aucun prix fixé",
  "Other goods":
    "Autres marchandises",
  "kg weighed at your rate":
    "kg pesés à votre tarif",
  "weighed goods - no weight given":
    "marchandises au poids - poids non indiqué",
  "Use suggested":
    "Utiliser la suggestion",
  "List at most 10 kinds of item in one box.":
    "Indiquez au plus 10 types d'articles par colis.",
  "Pick each item's category from the list.":
    "Choisissez la catégorie de chaque article dans la liste.",
  "Name each item in under 60 characters.":
    "Nommez chaque article en moins de 60 caractères.",
  "Item counts must be between 1 and 99.":
    "Les quantités doivent être entre 1 et 99.",
  "Charged at":
    "Facturé à",
  "In the box": "Dans le colis",
  "kg other goods": "kg d'autres marchandises",
  "1 business has answered with a price.":
    "1 entreprise a répondu avec un prix.",
  "businesses have answered with a price.":
    "entreprises ont répondu avec un prix.",
  "Enter the email you gave with this request to see the prices and choose one.":
    "Entrez l'e-mail donné avec cette demande pour voir les prix et en choisir un.",
  "No prices yet. Businesses have been asked, and answers usually arrive within a day. Enter the email you gave to open this request on this device.":
    "Pas encore de prix. Les entreprises ont été sollicitées ; les réponses arrivent généralement sous un jour. Entrez l'e-mail donné pour ouvrir cette demande sur cet appareil.",
  "See prices and choose":
    "Voir les prix et choisir",
  "Open my request":
    "Ouvrir ma demande",
  "Opening...":
    "Ouverture...",
  "The email you gave with the request":
    "L'e-mail donné avec la demande",
  "Enter the email you gave with the request.":
    "Entrez l'e-mail donné avec la demande.",
  "That sale is not available.": "Cette vente n’est pas disponible.",
  "That did not work. Check the email and try again.":
    "Cela n'a pas fonctionné. Vérifiez l'e-mail et réessayez.",
  "Continue to booking": "Continuer vers la réservation",
  "is the price you accepted from this business for this parcel. That is the amount charged.":
    "est le prix que vous avez accepté de cette entreprise pour ce colis. C'est le montant facturé.",
  "Agreed price": "Prix convenu",
  "Your price request was sent.": "Votre demande de prix a été envoyée.",
  "business on this route was asked.":
    "entreprise sur cet itinéraire a été sollicitée.",
  "businesses on this route were asked.":
    "entreprises sur cet itinéraire ont été sollicitées.",
  "Keep your request number": "Conservez votre numéro de demande",
  "Track this request": "Suivre cette demande",
  "Send another request": "Envoyer une autre demande",
  "answers arrive by email, and this number follows the request.":
    "les réponses arrivent par e-mail et ce numéro suit la demande.",
  "Your request is ready to continue.":
    "Votre demande est prête à continuer.",
  "Shipping services": "Services d’expédition",
  "Move what matters, with a business you choose":
    "Transportez ce qui compte avec l’entreprise de votre choix",
  "Compare approved providers, review every detail, and pay securely when payment is required.":
    "Comparez les prestataires approuvés, vérifiez chaque détail et payez en toute sécurité lorsqu’un paiement est requis.",
  "Send one or more barrels": "Envoyez un ou plusieurs barils",
  "Air or sea by weight": "Par avion ou bateau, selon le poids",
  "Request a business quote": "Demandez un devis à une entreprise",
  "Shipping options could not be loaded. Try again.":
    "Les options d’expédition n’ont pas pu être chargées. Réessayez.",
  "We couldn't securely load barrel and freight destinations. Refresh and try again. Local previews must be registered with Firebase App Check.":
    "Nous n’avons pas pu charger les destinations de barils et de fret de manière sécurisée. Actualisez la page et réessayez. Les aperçus locaux doivent être enregistrés auprès de Firebase App Check.",
  "We couldn't securely load car transport providers. Refresh and try again. Local previews must be registered with Firebase App Check.":
    "Nous n’avons pas pu charger les prestataires de transport automobile de manière sécurisée. Actualisez la page et réessayez. Les aperçus locaux doivent être enregistrés auprès de Firebase App Check.",
  "Shipping destinations could not be loaded":
    "Les destinations d’expédition n’ont pas pu être chargées",
  "Car transport providers could not be loaded":
    "Les prestataires de transport automobile n’ont pas pu être chargés",
  "Retry": "Réessayer",
  "Loading shipping options...": "Chargement des options d’expédition...",
  "Barrel shipping is temporarily unavailable":
    "L’expédition de barils est temporairement indisponible",
  "No approved barrel destinations are available right now.":
    "Aucune destination approuvée pour les barils n’est disponible actuellement.",
  "Choose an approved business and destination. Your total is calculated securely by Laawol.":
    "Choisissez une entreprise approuvée et une destination. Votre total est calculé de manière sécurisée par Laawol.",
  "Send a barrel": "Envoyer un baril",
  "Destination country": "Pays de destination",
  "Where are you sending the barrel?": "Vers quel pays envoyez-vous le baril ?",
  "Choose a country": "Choisissez un pays",
  "Search or choose a country": "Recherchez ou choisissez un pays",
  "Search or choose a destination":
    "Recherchez ou choisissez une destination",
  "Search destination or provider":
    "Recherchez une destination ou un prestataire",
  "Search country": "Rechercher un pays",
  "Destination country options": "Options de pays de destination",
  "Destination & provider options":
    "Options de destination et de prestataire",
  "Country options": "Options de pays",
  "Phone country options": "Options de pays du téléphone",
  "No countries match your search.":
    "Aucun pays ne correspond à votre recherche.",
  "No destination countries match your search.":
    "Aucun pays de destination ne correspond à votre recherche.",
  "Shipping business": "Entreprise d’expédition",
  "Approved businesses shipping to":
    "Entreprises approuvées expédiant vers",
  "Change country": "Modifier le pays",
  "Choose a shipping business": "Choisissez une entreprise d’expédition",
  "approved businesses available": "entreprises approuvées disponibles",
  "per barrel": "par baril",
  "Shipment details": "Détails de l’envoi",
  "Tell us who is sending and receiving.":
    "Indiquez-nous qui envoie et qui reçoit.",
  "Change": "Modifier",
  "Sender name": "Nom de l’expéditeur",
  "Destination and business": "Destination et entreprise",
  "Choose a destination and business":
    "Choisissez une destination et une entreprise",
  "Choose an approved provider. Each rate comes directly from that business.":
    "Choisissez un prestataire approuvé. Chaque tarif provient directement de cette entreprise.",
  "Selected provider": "Prestataire sélectionné",
  "Business quote": "Devis de l’entreprise",
  "Price provided after review": "Prix fourni après examen",
  "Price provided after review. No payment is due when you submit this request.":
    "Prix fourni après examen. Aucun paiement n’est dû lorsque vous envoyez cette demande.",
  "Price per barrel": "Prix par baril",
  "Estimated shipping": "Expédition estimée",
  "Pickup is added at secure checkout when requested.":
    "La collecte est ajoutée lors du paiement sécurisé lorsqu’elle est demandée.",
  "Number of barrels": "Nombre de barils",
  "Enter the receiver phone number.":
    "Saisissez le numéro de téléphone du destinataire.",
  "Enter a valid international phone number.":
    "Saisissez un numéro de téléphone international valide.",
  "Receiver phone must match the destination country. Use the WhatsApp option below for a number from another country.":
    "Le téléphone du destinataire doit correspondre au pays de destination. Utilisez l’option WhatsApp ci-dessous pour un numéro d’un autre pays.",
  "Include the country calling code for a WhatsApp number.":
    "Incluez l’indicatif du pays pour un numéro WhatsApp.",
  "This receiver uses a WhatsApp number from another country":
    "Ce destinataire utilise un numéro WhatsApp d’un autre pays",
  "The number must include its international calling code.":
    "Le numéro doit inclure son indicatif téléphonique international.",
  "Barrels": "Barils",
  "Request pickup": "Demander la collecte",
  "Choose an address and appointment time.":
    "Choisissez une adresse et une heure de rendez-vous.",
  "Any remaining amount continues to secure payment.":
    "Tout montant restant sera réglé par paiement sécurisé.",
  "Continue to secure payment": "Continuer vers le paiement sécurisé",
  "Use available balance": "Utiliser le solde disponible",
  "Do not use": "Ne pas utiliser",
  "Drop off": "Dépôt sur place",
  "The barrel shipment could not be started. Check the details and try again.":
    "L’expédition du baril n’a pas pu être lancée. Vérifiez les détails et réessayez.",
  "Choose air or sea freight. The approved business verifies the final weight before settlement.":
    "Choisissez le fret aérien ou maritime. L’entreprise approuvée vérifie le poids final avant le règlement.",
  "Send freight": "Envoyer du fret",
  "Shipping method": "Mode d’expédition",
  "Air freight": "Fret aérien",
  "Sea freight": "Fret maritime",
  "Air freight rate": "Tarif du fret aérien",
  "Sea freight rate": "Tarif du fret maritime",
  "Rate per kg": "Tarif par kg",
  "Rate unavailable": "Tarif indisponible",
  "Estimated freight": "Fret estimé",
  "Shipping subtotal": "Sous-total de l’expédition",
  "Pickup quote pending. Sign in to calculate the full estimate.":
    "Devis de collecte en attente. Connectez-vous pour calculer l’estimation complète.",
  "Final weight is verified by the selected business before settlement.":
    "Le poids final est vérifié par l’entreprise sélectionnée avant le règlement.",
  "Estimated weight (kg)": "Poids estimé (kg)",
  "Estimated weight": "Poids estimé",
  "Live pickup quote": "Devis de collecte en direct",
  "The fee comes directly from the selected business's pickup rules.":
    "Les frais proviennent directement des règles de collecte de l’entreprise sélectionnée.",
  "Get pickup quote": "Obtenir le devis de collecte",
  "Calculating...": "Calcul en cours...",
  "Pickup quote": "Devis de collecte",
  "Pickup is not available from this business. Choose drop off or another provider.":
    "La collecte n’est pas disponible auprès de cette entreprise. Choisissez le dépôt sur place ou un autre prestataire.",
  "This freight mode is temporarily unavailable":
    "Ce mode de fret est temporairement indisponible",
  "No approved businesses currently have a rate for this freight mode.":
    "Aucune entreprise approuvée ne propose actuellement de tarif pour ce mode de fret.",
  "That destination is not available for this freight mode. Choose another destination.":
    "Cette destination n’est pas disponible pour ce mode de fret. Choisissez une autre destination.",
  "That business is not available for this freight mode. Choose another business.":
    "Cette entreprise n’est pas disponible pour ce mode de fret. Choisissez une autre entreprise.",
  "The freight shipment could not be started. Check the details and try again.":
    "L’expédition de fret n’a pas pu être lancée. Vérifiez les détails et réessayez.",
  "The pickup quote could not be calculated. Check the address and try again.":
    "Le devis de collecte n’a pas pu être calculé. Vérifiez l’adresse et réessayez.",
  "Verified-weight balances": "Soldes après vérification du poids",
  "Complete a balance after the business confirms final weight.":
    "Réglez le solde après confirmation du poids final par l’entreprise.",
  "Opening payment...": "Ouverture du paiement...",
  "Pay balance": "Payer le solde",
  "The freight balance payment could not be started. Try again.":
    "Le paiement du solde de fret n’a pas pu être lancé. Réessayez.",
  "Request car transport": "Demander le transport d’une voiture",
  "Send the vehicle details to an approved business. They will review your request and provide the price.":
    "Envoyez les détails du véhicule à une entreprise approuvée. Elle examinera votre demande et fournira le prix.",
  "Vehicle owner": "Propriétaire du véhicule",
  "Contact phone": "Téléphone de contact",
  "Car make": "Marque de la voiture",
  "For example, Toyota": "Par exemple, Toyota",
  "Car model": "Modèle de la voiture",
  "For example, RAV4": "Par exemple, RAV4",
  "Car year": "Année de la voiture",
  "VIN number (optional)": "Numéro VIN (facultatif)",
  "Preferred transport date (optional)":
    "Date de transport souhaitée (facultatif)",
  "Pickup address (optional)": "Adresse de collecte (facultatif)",
  "Street, city, state, ZIP code": "Rue, ville, État, code postal",
  "Notes for the business (optional)": "Notes pour l’entreprise (facultatif)",
  "Share vehicle condition or pickup details":
    "Indiquez l’état du véhicule ou les détails de collecte",
  "Request business quote": "Demander un devis à l’entreprise",
  "Preferred date": "Date souhaitée",
  Flexible: "Flexible",
  "The transport request could not be submitted. Check the details and try again.":
    "La demande de transport n’a pas pu être envoyée. Vérifiez les détails et réessayez.",
  "Car transport is temporarily unavailable":
    "Le transport de voitures est temporairement indisponible",
  "No approved car transport businesses are available right now.":
    "Aucune entreprise approuvée de transport de voitures n’est disponible actuellement.",
  "No approved shared-barrel destinations are available right now.":
    "Aucune destination approuvée pour les barils partagés n’est disponible actuellement.",
  "That car listing is no longer available. Choose another listing.":
    "Cette annonce automobile n’est plus disponible. Choisissez une autre annonce.",
  "Request received": "Demande reçue",
  "Your car transport quote is underway":
    "Votre devis de transport de voiture est en préparation",
  "The selected business will review the vehicle and destination before setting a price.":
    "L’entreprise sélectionnée examinera le véhicule et la destination avant de fixer un prix.",
  "Tracking code:": "Code de suivi :",
  "Start another request": "Commencer une autre demande",
  "Selected from the address": "Sélectionné à partir de l’adresse",
  "Pickup date and time": "Date et heure de collecte",
  "Start typing a New York pickup address":
    "Commencez à saisir une adresse de collecte à New York",
  "The request timed out. Try again.": "La demande a expiré. Réessayez.",
  "Your request is open for quotes":
    "Votre demande est ouverte aux devis",
  "Eligible approved businesses serving this route can now review the vehicle and send you a quote.":
    "Les entreprises approuvées admissibles qui desservent cet itinéraire peuvent maintenant examiner le véhicule et vous envoyer un devis.",
  "Tell us about the route and vehicle":
    "Décrivez-nous l’itinéraire et le véhicule",
  "Complete one request. Eligible approved businesses will send prices and timing for you to compare.":
    "Remplissez une seule demande. Les entreprises approuvées admissibles vous enverront leurs tarifs et délais à comparer.",
  Route: "Itinéraire",
  "Where is the vehicle now, and which country is it going to?":
    "Où se trouve le véhicule maintenant et vers quel pays va-t-il ?",
  "Pickup area": "Zone de collecte",
  "City, state or province, postal code":
    "Ville, État ou province, code postal",
  "Businesses see this general area when preparing quotes.":
    "Les entreprises voient cette zone générale lorsqu’elles préparent leurs devis.",
  "Exact pickup address (optional)":
    "Adresse exacte de collecte (facultatif)",
  "Ready for carrier matching":
    "Prêt pour la mise en relation avec des transporteurs",
  "Your request will be shared only with eligible approved businesses serving this route.":
    "Votre demande sera partagée uniquement avec les entreprises approuvées admissibles qui desservent cet itinéraire.",
  "These details help businesses prepare an accurate quote.":
    "Ces renseignements aident les entreprises à préparer un devis précis.",
  "Can the vehicle be driven?": "Le véhicule peut-il rouler ?",
  "Yes, it runs": "Oui, il roule",
  "Yes, it drives": "Oui, elle roule",
  "No, it does not drive": "Non, elle ne roule pas",
  "Nothing is paid now. The business sends you its price for the car first.": "Rien n’est payé maintenant. L’entreprise vous envoie d’abord son prix pour la voiture.",
  "No, it needs assistance": "Non, il nécessite une assistance",
  "Preferences and contact": "Préférences et coordonnées",
  "Tell businesses when and how you would like to move it.":
    "Indiquez aux entreprises quand et comment vous souhaitez le transporter.",
  "Transport method": "Mode de transport",
  "Open transport": "Transport ouvert",
  "Enclosed transport": "Transport fermé",
  "Preferred pickup date (optional)":
    "Date de collecte souhaitée (facultatif)",
  "My dates are flexible": "Mes dates sont flexibles",
  "Businesses may suggest a nearby pickup date.":
    "Les entreprises peuvent proposer une date de collecte proche.",
  "Notes for carriers (optional)":
    "Notes pour les transporteurs (facultatif)",
  "Share access details, vehicle condition, or timing needs":
    "Indiquez les détails d’accès, l’état du véhicule ou vos besoins de calendrier",
  "Review your quote request": "Vérifiez votre demande de devis",
  "No payment is due when you send this request.":
    "Aucun paiement n’est dû lors de l’envoi de cette demande.",
  "Exact pickup address": "Adresse exacte de collecte",
  "Vehicle condition": "État du véhicule",
  "Runs and drives": "Roule et fonctionne",
  "Needs assistance": "Nécessite une assistance",
  "Preferred pickup": "Collecte souhaitée",
  "Request quotes": "Demander des devis",
  "Sign in to send request": "Se connecter pour envoyer la demande",
  "Sending request...": "Envoi de la demande...",
  "How it works": "Fonctionnement",
  "One secure request": "Une demande sécurisée",
  "Your contact details stay private until a quote is selected.":
    "Vos coordonnées restent privées jusqu’à la sélection d’un devis.",
  "Compare real quotes": "Comparez de vrais devis",
  "Review total price, timing, method, and terms together.":
    "Comparez ensemble le prix total, les délais, le mode et les conditions.",
  "Choose your carrier": "Choisissez votre transporteur",
  "You decide which approved business should handle the vehicle.":
    "Vous choisissez l’entreprise approuvée qui prendra en charge le véhicule.",
  "No payment today": "Aucun paiement aujourd’hui",
  "Sending a request only starts the quote process.":
    "L’envoi d’une demande démarre uniquement le processus de devis.",
  "Your quote requests": "Vos demandes de devis",
  "Carrier selected": "Transporteur sélectionné",
  "Compare carrier quotes": "Comparer les devis des transporteurs",
  "Your selected quote and next transport step are shown below.":
    "Votre devis sélectionné et la prochaine étape du transport sont affichés ci-dessous.",
  "Compare the complete offer before choosing a business.":
    "Comparez l’offre complète avant de choisir une entreprise.",
  "Quote request": "Demande de devis",
  "Choose quote request": "Choisir une demande de devis",
  "Time to offer": "Horaire à proposer",
  "Pickup area not provided": "Zone de collecte non indiquée",
  "Destination not provided": "Destination non indiquée",
  "quote received": "devis reçu",
  "quotes received": "devis reçus",
  "Some quotes could not be loaded. Try again.":
    "Certains devis n’ont pas pu être chargés. Réessayez.",
  "Carriers are reviewing your request":
    "Les transporteurs examinent votre demande",
  "We’ll show every quote here and notify you when one arrives.":
    "Nous afficherons chaque devis ici et vous avertirons dès son arrivée.",
  "This request is closed": "Cette demande est fermée",
  "No new quotes can be submitted.":
    "Aucun nouveau devis ne peut être envoyé.",
  "Approved carrier": "Transporteur approuvé",
  "Approved business": "Entreprise approuvée",
  Selected: "Sélectionné",
  "Total quote": "Devis total",
  "No payment due until the next confirmed step.":
    "Aucun paiement n’est dû avant la prochaine étape confirmée.",
  "Estimated delivery": "Livraison estimée",
  "Quote expiry": "Expiration du devis",
  "No expiry provided": "Aucune date d’expiration indiquée",
  "Terms and inclusions": "Conditions et inclusions",
  "No additional terms provided.":
    "Aucune condition supplémentaire indiquée.",
  "not provided": "non indiquée",
  "This quote has expired.": "Ce devis a expiré.",
  "Selecting carrier...": "Sélection du transporteur...",
  "Not selected": "Non sélectionné",
  "Choose this carrier": "Choisir ce transporteur",
  "Choose this carrier?": "Choisir ce transporteur ?",
  "Choose this carrier and quoted total?":
    "Choisir ce transporteur et ce montant ?",
  "Choose carrier": "Choisir le transporteur",
  "Keep comparing": "Continuer à comparer",
  "Cancel quote request": "Annuler la demande de devis",
  "Cancelling request...": "Annulation de la demande...",
  "Cancel this quote request?": "Annuler cette demande de devis ?",
  "Cancel this quote request? Businesses will no longer be able to submit or revise quotes.":
    "Annuler cette demande de devis ? Les entreprises ne pourront plus envoyer ni réviser de devis.",
  "Businesses will no longer be able to submit or revise quotes.":
    "Les entreprises ne pourront plus envoyer ni réviser de devis.",
  "Cancel request": "Annuler la demande",
  "Keep request": "Conserver la demande",
  "The carrier could not be selected. Try again.":
    "Le transporteur n’a pas pu être sélectionné. Réessayez.",
  "The quote request could not be cancelled. Try again.":
    "La demande de devis n’a pas pu être annulée. Réessayez.",
  "We couldn’t load your transport requests. Try again.":
    "Nous n’avons pas pu charger vos demandes de transport. Réessayez.",
  "Loading your quote requests...":
    "Chargement de vos demandes de devis...",
  "approved business is currently available for car transport. Route eligibility is confirmed securely when you submit.":
    "entreprise approuvée est actuellement disponible pour le transport de véhicules. L’admissibilité de l’itinéraire est confirmée de façon sécurisée lors de l’envoi.",
  "approved businesses are currently available for car transport. Route eligibility is confirmed securely when you submit.":
    "entreprises approuvées sont actuellement disponibles pour le transport de véhicules. L’admissibilité de l’itinéraire est confirmée de façon sécurisée lors de l’envoi.",
};

// The business Today page (components/business/today-view.tsx and the
// labels in lib/business-today.ts).
const BUSINESS_TODAY_TRANSLATIONS: Record<string, string> = {
  "vs last month": "par rapport au mois dernier",
  "No figure last month": "Aucun chiffre le mois dernier",
  "Money collected this month": "Argent encaissé ce mois-ci",
  "By service": "Par service",
  "By method": "Par mode de paiement",
  "No payments recorded this month yet.": "Aucun paiement enregistré ce mois-ci pour l’instant.",
  "Last month": "Mois dernier",
  "Still owed by customers": "Reste dû par les clients",
  "Counter payments (cash, Zelle, card in person and the rest) and online card payments, by the day they were received.":
    "Paiements au comptoir (espèces, Zelle, carte en personne et autres) et paiements en ligne par carte, selon le jour de leur réception.",
  "Some payments could not be counted, so these totals may be low. Refresh in a moment.":
    "Certains paiements n’ont pas pu être comptés : ces totaux peuvent être sous-estimés. Actualisez dans un instant.",
  "Compared with": "Comparé à",
  "New York time": "Heure de New York",
  "Nothing is waiting on you right now.": "Rien ne vous attend pour le moment.",
  "This list could not be loaded.": "Cette liste n’a pas pu être chargée.",
  "Counting what is waiting…": "Décompte de ce qui est en attente…",
  "Open containers": "Ouvrir les conteneurs",
  "Containers in progress": "Conteneurs en cours",
  "No container is loading or at sea.": "Aucun conteneur en chargement ni en mer.",
  "See every open container": "Voir tous les conteneurs en cours",
  "Some figures could not be loaded. Refresh in a moment.":
    "Certains chiffres n’ont pas pu être chargés. Actualisez dans un instant.",
  "Cars shipped": "Voitures embarquées",
  "Containers sailed": "Conteneurs partis",
  "Open now": "Ouverts actuellement",
  "Money collected": "Argent encaissé",
  "Cars in the lot": "Voitures sur le parc",
  Spaces: "Places",
  "Package requests to answer": "Demandes de colis à traiter",
  "Packages waiting for a container": "Colis en attente d’un conteneur",
  "Containers loading": "Conteneurs en chargement",
  "Open barrel orders": "Commandes de barils en cours",
  "Open freight orders": "Commandes de fret en cours",
  "Car purchases in progress": "Achats de voitures en cours",
  "Open transport requests": "Demandes de transport en cours",
  "Unpaid package balances": "Soldes de colis impayés",
  "Open invoices": "Factures ouvertes",
  "Parking balances due": "Soldes de stationnement dus",
  "Shop credit to collect": "Crédit boutique à encaisser",
  "Shop credit": "Crédit boutique",
  "Online (card)": "En ligne (carte)",
  "Barrels & packages": "Barils et colis",
  "Lot jobs": "Travaux du parc",
  "Online orders": "Commandes en ligne",
};

// Search-first address entry (docs/ADDRESS_ENTRY.md). Shared by the text and
// attribute (placeholder, aria-label) dictionaries.
const ADDRESS_ENTRY_TRANSLATIONS: Record<string, string> = {
  "Start typing your address": "Commencez à taper votre adresse",
  "Use my current location": "Utiliser ma position actuelle",
  "Enter the address yourself": "Saisir l’adresse moi-même",
  "Apt, suite, floor (optional)": "Appartement, étage (facultatif)",
  "United States": "États-Unis",
  "No suggestions right now. You can type the address.":
    "Pas de suggestions pour l’instant. Vous pouvez taper l’adresse.",
  "Add the building number.": "Ajoutez le numéro de l’immeuble.",
  "We could not load that address. Try another or enter it yourself.":
    "Nous n’avons pas pu charger cette adresse. Essayez-en une autre ou saisissez-la vous-même.",
  "Search instead": "Rechercher plutôt",
};

// "How this page works" page videos (docs/PAGE_VIDEOS.md, components/page-video.tsx). The component renders
// these already in the page's language (lib/page-videos.ts PAGE_VIDEO_COPY, data-no-translate) because its
// "Got it" is "J'ai compris" (elsewhere "Got it" is "Compris"); listed so the dictionary agrees with it.
// "Close" -> "Fermer" is already in the main table. Shared by the text and attribute dictionaries.
const PAGE_VIDEO_TRANSLATIONS: Record<string, string> = {
  "How this page works": "Comment marche cette page",
  "Watch how": "Voir comment",
  "Tap for sound": "Touchez pour le son",
};

// Guinea -> USA by air (docs/GUINEA_TO_USA.md §9): the customer form, the /e/ page and the console.
// Shared by the text and attribute dictionaries.
const TO_US_TRANSLATIONS: Record<string, string> = {
  "From the USA to Africa": "Des USA vers l’Afrique",
  "By plane only": "Par avion seulement",
  "Where are you now?": "Où êtes-vous maintenant ?",
  "I have the package": "J’ai le colis",
  "Someone is sending it to me": "Quelqu’un me l’envoie",
  "I am in the USA. I receive.": "Je suis aux USA. Je reçois.",
  "Their WhatsApp number": "Son numéro WhatsApp",
  "Receiver in the USA": "Destinataire aux USA",
  "Name of the person in the USA": "Nom de la personne aux USA",
  "Their phone number": "Son numéro de téléphone",
  "Where does the person in America live?": "Où vit la personne en Amérique ?",
  "Where do you live?": "Où habitez-vous ?",
  "Choose the state": "Choisissez l’État",
  "Choose the city": "Choisissez la ville",
  "Street (optional)": "Rue (facultatif)",
  "ZIP code (optional)": "Code postal (facultatif)",
  "Who pays?": "Qui paie ?",
  "I pay": "Je paie",
  "The other person pays": "L’autre personne paie",
  "You pay the business, not Laawol.": "Vous payez l’entreprise, pas Laawol.",
  "Nothing to pay now. You pay the business, not Laawol.": "Rien à payer maintenant. Vous payez l’entreprise, pas Laawol.",
  "The people": "Les deux personnes",
  "Send the address on WhatsApp": "Envoyer l’adresse sur WhatsApp",
  // Errors (lib/package-requests.ts REQUEST_ERROR_MESSAGES).
  "Say who you are.": "Dites qui vous êtes.",
  "Say who pays.": "Dites qui paie.",
  "Enter the city.": "Entrez la ville.",
  "Choose the state.": "Choisissez l’État.",
  "Enter 5 numbers.": "Entrez 5 chiffres.",
  "This business does not fly from Guinea now.": "Cette entreprise ne fait pas Guinée → USA en ce moment.",
  "Choose one business.": "Choisissez une seule entreprise.",
  "Update the app to see this.": "Mettez l’app à jour pour voir ceci.",
  // The console's hand-over (components/business/to-us-request.tsx).
  "How the receiver gets it": "Comment le destinataire le reçoit",
  "Mail it on": "Envoyer par la poste",
  "Mailing price (receiver pays)": "Prix de l’envoi (payé par le destinataire)",
  // The route settings card (components/business/to-us-route-panel.tsx).
  "We ship from Guinea to the USA by air": "Nous expédions de la Guinée vers les USA par avion",
  "Drop-off office in Conakry": "Bureau de dépôt à Conakry",
  "Hours": "Horaires",
  "Packages arrive in": "Les colis arrivent à",
  "Air prices for this route": "Prix avion pour ce trajet",
  "Set up by Laawol": "Configuré par Laawol",
  "Could not load. Try again.": "Chargement impossible. Réessayez.",
  // The route settings and the hand-over (lib/to-us-route.ts TO_US_SETTINGS_MESSAGES).
  "Enter your office address in Conakry.": "Entrez l’adresse de votre bureau à Conakry.",
  "Enter the office phone with its country code.": "Entrez le téléphone du bureau avec son indicatif.",
  "Enter the US city where packages arrive.": "Entrez la ville des USA où arrivent les colis.",
  "Choose the US state where packages arrive.": "Choisissez l’État des USA où arrivent les colis.",
  "Add at least one air price for this route.": "Ajoutez au moins un prix avion pour ce trajet.",
  "Choose pickup or mail it on.": "Choisissez le retrait ou l’envoi par la poste.",
  "Enter a mailing price between $0 and $10,000.": "Entrez un prix d’envoi entre 0 $ et 10 000 $.",
  "This request is not a Guinea to USA request.": "Cette demande n’est pas une demande Guinée → USA.",
  // The redesign of 2026-12-19 (owner's ChatGPT design + his changes): customer screens.
  "By sea or plane": "Par bateau ou avion",
  "I send the package": "J’envoie le colis",
  "I receive the package": "Je reçois le colis",
  "I am in the USA": "Je suis aux USA",
  "You send": "Vous envoyez",
  "This person sends": "Cette personne envoie",
  "Their name": "Son nom",
  "You receive in the USA": "Vous recevez aux USA",
  "The person in the USA": "La personne aux USA",
  "Your phone": "Votre téléphone",
  "Their phone": "Son téléphone",
  "Type the city": "Tapez la ville",
  "What’s inside?": "Que contient le colis ?",
  "Now tap what is in it too: clothes, food, a phone…": "Touchez aussi ce qu’il y a dedans : vêtements, aliments, téléphone…",
  "How heavy is it all together?": "Combien ça pèse en tout ?",
  "Or type the kilos": "Ou écrivez les kilos",
  "I don’t know": "Je ne sais pas",
  "The business will weigh it.": "L’entreprise va le peser.",
  "Say how heavy it is, or tap I don’t know.": "Dites combien ça pèse, ou touchez Je ne sais pas.",
  "The customer did not give the weight.": "Le client n’a pas donné le poids.",
  "Items with a set price": "Articles à prix fixe",
  "What did you pay for it?": "Combien l’avez-vous payé ?",
  "The business prices electronics on what they cost.": "L’entreprise fixe le prix de l’électronique selon sa valeur.",
  "Price for one": "Prix pour un",
  "Purchase price": "Prix d’achat",
  "Currency": "Devise",
  "Which one? (optional)": "Lequel ? (facultatif)",
  "Write the price you paid.": "Écrivez le prix payé.",
  "Write the price with numbers only.": "Écrivez le prix avec des chiffres seulement.",
  "Pick a business": "Choisissez une entreprise",
  "Price coming": "Prix à venir",
  "Last look": "Dernière vérification",
  "By plane": "En avion",
  "Your role": "Votre rôle",
  "Contents": "Ce qu’il y a dedans",
  "Open in Maps": "Ouvrir dans Maps",
  "Call the office": "Appeler le bureau",
  "The company sends you its price.": "L’entreprise vous envoie son prix.",
  "You say yes.": "Vous dites oui.",
  "We show you where to bring the package.": "Nous vous montrons où apporter le colis.",
  "Mailing": "Envoi par la poste",
  "Air price": "Tarif aérien",
  "Choose how it reaches the receiver.": "Choisissez comment le colis arrive au destinataire.",
  // The console: the Air shipment card and the route settings.
  "Air shipment": "Envoi par avion",
  "Sender in Guinea": "Expéditeur en Guinée",
  "Mailing price (USD)": "Prix de l’envoi (USD)",
  "Route settings": "Paramètres du trajet",
  "Route on": "Trajet actif",
  "Office in Conakry": "Bureau à Conakry",
  "Office name": "Nom du bureau",
  "Arrival city": "Ville d’arrivée",
  "Air prices": "Prix avion",
  "Office hours": "Horaires du bureau",
};

// The simple business request screen (docs/BUSINESS_REQUEST_SIMPLE.md). Text and attributes.
const SIMPLE_REQUEST_TRANSLATIONS: Record<string, string> = {
  "What they send": "Ce qu’ils envoient",
  "Ask about it": "Poser une question",
  "We can't take it": "Impossible de le prendre",
  "Price separately": "Prix séparés",
  "More options": "Plus d’options",
  "An item is free": "Un article est offert",
  "Show my normal price": "Montrer mon prix normal",
  "Customer weighed it": "Pesé par le client",
  "See all photos": "Voir toutes les photos",
  "Where this price stands": "Où en est ce prix",
  "Priced by weight": "Prix selon le poids",
};

export const TEXT_TRANSLATIONS: Record<string, string> = {
  ...SIMPLE_REQUEST_TRANSLATIONS,
  ...ADDRESS_ENTRY_TRANSLATIONS,
  ...TO_US_TRANSLATIONS,
  // Laawol points (customer/points-panel.tsx).
  "Points": "Points",
  "Laawol points and rewards": "Points Laawol et récompenses",
  "See my points": "Voir mes points",
  "Badges": "Badges",
  "Unlocked": "Débloqué",
  "Your points will show here after your first package.": "Vos points s’afficheront ici après votre premier colis.",
  "Invite a friend": "Inviter un ami",
  "You get 200 points when their first package of $25 or more is delivered and paid.": "Vous gagnez 200 points quand leur premier colis de 25 $ ou plus est livré et payé.",
  "Code:": "Code :",
  "Share on WhatsApp": "Partager sur WhatsApp",
  "Who invited you?": "Qui vous a invité ?",
  "First confirm your phone number. It is added to this same account, no need to sign out.":
    "Confirmez d'abord votre numéro de téléphone. Il est ajouté à ce même compte, inutile de vous déconnecter.",
  "Confirm my phone number": "Confirmer mon numéro",
  "Use code": "Utiliser le code",
  "How Laawol points work": "Comment fonctionnent les points Laawol",
  "Earn 1 point for every $1": "Gagnez 1 point pour chaque 1 $",
  "Send a package through Laawol: the app, the website or Laawol's WhatsApp. Once it is delivered and paid, you get 1 point for every dollar you paid.": "Envoyez un colis avec Laawol : l’application, le site ou le WhatsApp de Laawol. Une fois livré et payé, vous recevez 1 point pour chaque dollar payé.",
  "If a payment is cancelled or the price changes, your points change with it. You always see why in your history.": "Si un paiement est annulé ou si le prix change, vos points changent aussi. Vous voyez toujours pourquoi dans votre historique.",
  "Bonus points": "Points bonus",
  "Joining Laawol +100": "Inscription à Laawol +100",
  "Your first package +100": "Votre premier colis +100",
  "Complete your profile (name and home country) +50": "Complétez votre profil (nom et pays d’origine) +50",
  "A friend you invited gets their first package of $25 or more +200": "Un ami que vous avez invité reçoit son premier colis de 25 $ ou plus +200",
  "Invite code or link": "Code ou lien d’invitation",
  "Home country": "Pays d’origine",
  "Home country options": "Options de pays d’origine",
  "+25 Rate the company after each delivery": "+25 Donnez votre avis après chaque livraison",
  "Rate this company": "Donner un avis sur cette entreprise",
  "+25 Laawol points": "+25 points Laawol",
  "You rated this company": "Vous avez noté cette entreprise",
  "New badge": "Nouveau badge",
  "See my badges": "Voir mes badges",
  "Points earned": "Points gagnés",
  "Your level counts every point you have ever earned.": "Votre niveau compte tous les points que vous avez déjà gagnés.",
  "Coming soon: use your Laawol points for discounts and free shipping.": "Bientôt : utilisez vos points Laawol pour des réductions et l’expédition gratuite.",
  "Points have no cash value and can't be exchanged for money. Laawol may update this program.": "Les points n’ont aucune valeur en argent et ne peuvent pas être échangés contre de l’argent. Laawol peut modifier ce programme.",
  "Invitation security": "Sécurité de l’invitation",
  // One door: a car in Send a package (admin_web/src/lib/package-cars.ts).
  "Send a package or a car": "Envoyer un colis ou une voiture",
  "Add a car": "Ajouter une voiture à envoyer",
  "Add another car": "Ajouter une autre voiture",
  "Remove this car": "Retirer cette voiture",
  "Remove the car": "Retirer la voiture",
  "Price on request": "Prix sur demande",
  "Price on request. The business sends you its price on WhatsApp. You can add up to 3 cars, with your barrels and boxes.": "Prix sur demande. L’entreprise vous envoie son prix sur WhatsApp. Vous pouvez ajouter jusqu’à 3 voitures, avec vos barils et vos boîtes.",
  "Loading the car list...": "Chargement de la liste des voitures...",
  "The car list could not load.": "La liste des voitures n’a pas pu se charger.",
  "Does it run and drive?": "Roule-t-elle ?",
  "Transport (optional)": "Transport (facultatif)",
  "No preference": "Pas de préférence",
  "Choose the make, model and year of each car.": "Choisissez la marque, le modèle et l’année de chaque voiture.",
  "A VIN has 17 letters and numbers (no I, O or Q).": "Un numéro VIN compte 17 lettres et chiffres (ni I, ni O, ni Q).",
  "Photo of the car": "Photo de la voiture",
  "Add a photo of the car.": "Ajoutez une photo de la voiture.",
  "Add a photo of each car.": "Ajoutez une photo de chaque voiture.",
  "Price for one or for all": "Prix pour un ou pour tous",
  "One photo is needed, up to 5. A picture from the seller works too. Only the business sees them.": "Il faut une photo, 5 au plus. Une photo du vendeur convient aussi. Seule l’entreprise les voit.",
  "This business does not ship cars. Remove the car or choose another business.": "Cette entreprise n’expédie pas de voitures. Retirez la voiture ou choisissez une autre entreprise.",
  "A request can hold at most 3 cars.": "Une demande peut contenir au plus 3 voitures.",
  "Doesn't ship cars — packages only": "N’expédie pas de voitures — colis seulement",
  "Ships cars only": "Expédie des voitures uniquement",
  "This business ships cars only. Remove the other items or choose another business.": "Cette entreprise expédie des voitures uniquement. Retirez les autres articles ou choisissez une autre entreprise.",
  "Remove the other items": "Retirer les autres articles",
  "The business will contact you to arrange the hand-over": "L’entreprise vous contactera pour organiser la remise",
  "Enter the VIN of each car.": "Saisissez le NIV de chaque voiture.",
  "Two of the cars have the same VIN.": "Deux des voitures ont le même NIV.",
  "This VIN is already waiting or on a container. Check the VIN, or leave the car out if it did not come.": "Ce NIV est déjà en attente ou sur un conteneur. Vérifiez le NIV, ou retirez la voiture si elle n’est pas venue.",
  "The request changed while you were receiving it. Open it again.": "La demande a changé pendant la réception. Ouvrez-la de nouveau.",
  "Each car becomes its own line with its own tracking code. Type the VIN (at least 6 characters) and the price.": "Chaque voiture devient une ligne à part avec son propre code de suivi. Saisissez le NIV (au moins 6 caractères) et le prix.",
  "Tracking codes": "Codes de suivi",
  "You are not taking package requests. Customers can still send you cars here. Turn package requests on in Request settings; open requests continue either way.": "Vous ne prenez pas de demandes de colis. Les clients peuvent toujours vous envoyer des voitures ici. Activez les demandes de colis dans les réglages des demandes ; les demandes en cours continuent dans tous les cas.",
  // Send a package: price lists, comparison, drop-off windows (docs/PACKAGE_PRICE_LIST.md).
  "See your request": "Voir votre demande",
  "See your price": "Voir votre prix",
  "The business sends you the price": "L’entreprise vous envoie le prix",
  "You get a tracking code once the business has your goods.": "Vous recevez un code de suivi dès que l’entreprise a vos colis.",
  "See the price from each business that ships there, pick one, and say when you will bring it. Nothing is paid now.": "Voyez le prix de chaque entreprise qui expédie vers cette destination, choisissez-en une et dites quand vous l’apporterez. Rien n’est payé maintenant.",
  "How should it travel?": "Comment doit-il voyager ?",
  // The first screens, simpler (lib/package-form-start.ts): country buttons, the list of every other country.
  "Nothing to pay now.": "Rien à payer maintenant.",
  "Another country": "Un autre pays",
  "Change the country": "Changer de pays",
  "Phones, laptops and small boxes": "Téléphones, ordinateurs et petits cartons",
  "Barrels, big boxes and cars": "Barils, gros cartons et voitures",
  "Choose Sea or Air.": "Choisissez Bateau ou Avion.",
  "You can still send it another way:": "Vous pouvez quand même l'envoyer autrement :",
  "Check your request": "Vérifiez votre demande",
  // The check before Send (docs/AI_REQUEST_CHECK.md); its questions arrive already translated.
  "Quick check": "Petite vérification",
  "Send anyway": "Envoyer quand même",
  "Answer the question to send.": "Répondez à la question pour envoyer.",
  "Answer the question to continue.": "Répondez à la question pour continuer.",
  // "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10): every request checked before Send.
  "Fix this to send": "Corrigez ceci pour envoyer",
  "Checking your request...": "Nous vérifions votre demande...",
  "Travels": "Il voyage",
  "Going to": "Pays d’arrivée",
  "Add each thing you will hand over. You see every business's price for them next.": "Ajoutez chaque chose que vous remettrez. Vous verrez ensuite le prix de chaque entreprise.",
  "At each business's barrel price": "Prix du baril de chaque entreprise",
  "Priced by the pound": "Au prix par livre",
  "Weighed at drop-off": "Pesé au dépôt",
  "Size": "Taille",
  "Weight in pounds": "Poids en livres",
  "You see the price after you send": "Vous voyez le prix après l’envoi",
  "Add each thing you will hand over. You see the prices after you send.": "Ajoutez chaque chose que vous remettrez. Vous voyez les prix après l’envoi.",
  "You accept the price": "Vous acceptez le prix",
  "Open your request and say yes. Nothing is agreed before that.": "Ouvrez votre demande et dites oui. Rien n’est décidé avant.",
  "Add each thing you will hand over. If a price is not shown, you get it after you send.":
    "Ajoutez chaque chose que vous remettrez. Si un prix n’est pas affiché, vous le recevez après l’envoi.",
  "Anything not listed. The business sends you its price on WhatsApp.": "Tout ce qui n’est pas listé. L’entreprise vous envoie son prix sur WhatsApp.",
  "Add something else": "Ajouter autre chose",
  "The pickup fee depends on the address. You see each business's fee next.": "Les frais de collecte dépendent de l’adresse. Vous verrez ensuite les frais de chaque entreprise.",
  "Pays back if lost": "Rembourse en cas de perte",
  "Picks up": "Vient chercher",
  "Doesn't pick up there": "Ne fait pas de collecte à cette adresse",
  "Compare businesses": "Comparer les entreprises",
  "Choose the companies": "Choisissez les entreprises",
  "No business takes it that way. Go back and change how it gets there.": "Aucune entreprise ne le prend ainsi. Revenez en arrière et changez la façon dont il arrive.",
  "These are today's prices. Items that are weighed get their final price at the counter.": "Ce sont les prix d’aujourd’hui. Les articles pesés reçoivent leur prix final au comptoir.",
  "Includes a pickup fee of": "Comprend des frais de collecte de",
  "The business will send you the price for the items to quote on WhatsApp.": "L’entreprise vous enverra sur WhatsApp le prix des articles à estimer.",
  "Choose a day": "Choisissez un jour",
  "Time window": "Plage horaire",
  "Show only": "Afficher seulement",
  "Best match": "Meilleure correspondance",
  "Lowest price": "Prix le plus bas",
  "Highest rated": "Mieux notées",
  "Soonest departure": "Départ le plus proche",
  "Has a rating": "A une note",
  "Getting pickup prices...": "Calcul des frais de collecte...",
  "When will you bring it?": "Quand l’apporterez-vous ?",
  "When should they come?": "Quand l’entreprise doit-elle venir ?",
  "You pay when the business collects. The final price is set then, once items are weighed.": "Vous payez quand l’entreprise vient chercher. Le prix final est fixé à ce moment, une fois les articles pesés.",
  "Uploading photos...": "Envoi des photos...",
  "Remove one": "Retirer un",
  "Add one": "Ajouter un",
  "Choose a country.": "Choisissez un pays.",
  "No time left that day. Pick another day.": "Plus de créneau ce jour-là. Choisissez un autre jour.",
  "No business matches these filters.": "Aucune entreprise ne correspond à ces filtres.",
  "Save new time": "Enregistrer le nouvel horaire",
  "Sent by sea": "Envoyé par bateau",
  "Sent by air": "Envoyé par avion",
  "Your new time is saved.": "Votre nouvel horaire est enregistré.",
  "Pick a new time": "Choisir un nouvel horaire",
  "This business does not fly packages there.": "Cette entreprise n’envoie pas de colis par avion vers cette destination.",
  "Choose a time window of up to 2 hours in opening hours.": "Choisissez une plage de 2 heures au plus, dans les heures d’ouverture.",
  "Choose what kind of goods it is.": "Choisissez de quel type de marchandise il s’agit.",
  "This business does not pick up at that address.": "Cette entreprise ne fait pas de collecte à cette adresse.",
  "That address is too far for this business.": "Cette adresse est trop éloignée pour cette entreprise.",
  "This business has not set where pickups start.": "Cette entreprise n’a pas indiqué d’où partent les collectes.",
  "Save your package request": "Enregistrez votre demande d’envoi de colis",
  "Finish setting up your access": "Terminez la configuration de votre accès",
  "Your password is ready. Verify the invited email, then Laawol will activate the platform or business role assigned to you.":
    "Votre mot de passe est prêt. Vérifiez le courriel invité, puis Laawol activera le rôle de plateforme ou d’entreprise qui vous a été attribué.",
  "Password created": "Mot de passe créé",
  "Your password is never shared with the inviter.":
    "Votre mot de passe n’est jamais partagé avec la personne qui vous invite.",
  "Verify invited email": "Vérifier le courriel invité",
  "This confirms the invitation belongs to the signed-in person.":
    "Cela confirme que l’invitation appartient à la personne connectée.",
  "Activate assigned access": "Activer l’accès attribué",
  "Laawol opens the correct workspace and permissions.":
    "Laawol ouvre l’espace de travail et les autorisations appropriés.",
  "Verification email sent. Open the link, then return here to continue.":
    "Courriel de vérification envoyé. Ouvrez le lien, puis revenez ici pour continuer.",
  "Firebase has not confirmed the email yet. Open the verification link, then try again.":
    "Firebase n’a pas encore confirmé le courriel. Ouvrez le lien de vérification, puis réessayez.",
  "Activating access...": "Activation de l’accès...",
  "Activate my access": "Activer mon accès",
  "I verified — continue": "J’ai vérifié — continuer",
  "Sign out and use another account":
    "Se déconnecter et utiliser un autre compte",
  "Too many verification emails were requested. Wait a few minutes and try again.":
    "Trop de courriels de vérification ont été demandés. Attendez quelques minutes, puis réessayez.",
  "The access service could not be reached. Check your connection and try again.":
    "Le service d’accès n’a pas pu être joint. Vérifiez votre connexion et réessayez.",
  "No active invitation was found for this account. Ask the sender to resend it.":
    "Aucune invitation active n’a été trouvée pour ce compte. Demandez à l’expéditeur de la renvoyer.",
  "More than one active invitation was found. Ask Laawol support to choose the correct access.":
    "Plusieurs invitations actives ont été trouvées. Demandez à l’assistance Laawol de choisir l’accès approprié.",
  "This invitation has expired or was cancelled. Ask the sender to resend it.":
    "Cette invitation a expiré ou a été annulée. Demandez à l’expéditeur de la renvoyer.",
  "This invitation cannot be activated yet. Ask the sender to resend it.":
    "Cette invitation ne peut pas encore être activée. Demandez à l’expéditeur de la renvoyer.",
  "We could not activate this invitation. Try again or ask the sender to resend it.":
    "Nous n’avons pas pu activer cette invitation. Réessayez ou demandez à l’expéditeur de la renvoyer.",
  ...CUSTOMER_SHIPPING_TRANSLATIONS,
  ...BUSINESS_TODAY_TRANSLATIONS,
  ...PAGE_VIDEO_TRANSLATIONS,
  "Quote on eligible customer requests, then manage accepted jobs separately.":
    "Répondez aux demandes admissibles des clients, puis gérez séparément les transports acceptés.",
  "Quote opportunities": "Possibilités de devis",
  "Accepted jobs": "Transports acceptés",
  "Transport marketplace data could not be loaded.":
    "Les données de la place de marché du transport n’ont pas pu être chargées.",
  "Transport marketplace data could not be loaded. Refresh and try again.":
    "Les données de la place de marché du transport n’ont pas pu être chargées. Actualisez la page et réessayez.",
  "Search vehicle transport": "Rechercher un transport de véhicule",
  "Search route, vehicle, or reference":
    "Rechercher un itinéraire, un véhicule ou une référence",
  "Search customer, vehicle, or reference":
    "Rechercher un client, un véhicule ou une référence",
  "No quote opportunities right now":
    "Aucune possibilité de devis pour le moment",
  "Eligible customer requests will appear here when they match your service area.":
    "Les demandes admissibles des clients apparaîtront ici lorsqu’elles correspondront à votre zone de service.",
  "No quote opportunities match this search.":
    "Aucune possibilité de devis ne correspond à cette recherche.",
  "New request": "Nouvelle demande",
  "Quote selected": "Devis sélectionné",
  "Quote submitted": "Devis envoyé",
  "Quote withdrawn": "Devis retiré",
  "Needs quote": "Devis requis",
  "Requested method": "Mode demandé",
  "Quote deadline": "Date limite du devis",
  "Your quote": "Votre devis",
  "Revise quote": "Réviser le devis",
  "Submit new quote": "Envoyer un nouveau devis",
  "Send quote": "Envoyer le devis",
  "Withdrawing...": "Retrait...",
  "Withdraw quote": "Retirer le devis",
  "Withdraw this quote?": "Retirer ce devis ?",
  "Withdraw this quote? The customer will no longer be able to select it.":
    "Retirer ce devis ? Le client ne pourra plus le sélectionner.",
  "The customer will no longer be able to select it.":
    "Le client ne pourra plus le sélectionner.",
  "Keep quote": "Conserver le devis",
  "Quote withdrawn.": "Devis retiré.",
  "The quote could not be withdrawn. Try again.":
    "Le devis n’a pas pu être retiré. Réessayez.",
  "This customer chose your quote. The job is now under Accepted jobs.":
    "Ce client a choisi votre devis. Le transport se trouve maintenant dans Transports acceptés.",
  "No accepted transport jobs yet":
    "Aucun transport accepté pour le moment",
  "When a customer chooses your quote, the complete job will appear here.":
    "Lorsqu’un client choisit votre devis, le transport complet apparaît ici.",
  "No accepted jobs match this search.":
    "Aucun transport accepté ne correspond à cette recherche.",
  "Accepted quote": "Devis accepté",
  "Container on file": "Conteneur enregistré",
  "Update job status": "Mettre à jour le statut du transport",
  // The console offers only the moves the transition table allows, so these
  // sentences describe why nothing is on offer rather than reporting a
  // refusal after the fact.
  "This job is on a status the transport workflow did not set, so no transport action applies here.":
    "Cette mission est à un statut qui ne vient pas du transport : aucune action de transport ne s’applique ici.",
  "This job is finished. There is nothing left to move.":
    "Cette mission est terminée. Il n’y a plus rien à faire avancer.",
  "That is not a status a transport job can be moved to.":
    "Ce n’est pas un statut vers lequel un transport peut être déplacé.",
  "A transport job cannot move between those two statuses.":
    "Un transport ne peut pas passer de l’un à l’autre de ces deux statuts.",
  "Add the container number before marking this transport in transit.":
    "Ajoutez le numéro de conteneur avant de mettre ce transport en transit.",
  "This job was already on that status.":
    "Cette mission était déjà à ce statut.",
  "Structured quote": "Devis structuré",
  "Revise transport quote": "Réviser le devis de transport",
  "Send transport quote": "Envoyer un devis de transport",
  "Total quote (USD)": "Devis total (USD)",
  "For example, 1250": "Par exemple, 1 250",
  "Enter the complete customer price, including your known fees.":
    "Saisissez le prix total pour le client, y compris tous les frais connus.",
  "Estimated pickup date": "Date de collecte estimée",
  "Estimated delivery date": "Date de livraison estimée",
  "Explain what is included, timing assumptions, and any conditions.":
    "Expliquez ce qui est inclus, les hypothèses de délai et les éventuelles conditions.",
  "Sending quote...": "Envoi du devis...",
  "Save revised quote": "Enregistrer le devis révisé",
  "Quote sent to the customer.": "Devis envoyé au client.",
  "Enter a valid quote amount.": "Saisissez un montant de devis valide.",
  "Pickup and delivery dates are required.":
    "Les dates de collecte et de livraison sont obligatoires.",
  "Estimated delivery must be after pickup.":
    "La livraison estimée doit être postérieure à la collecte.",
  "The quote could not be sent. Check the details and try again.":
    "Le devis n’a pas pu être envoyé. Vérifiez les informations et réessayez.",
  "The transport status could not be updated. Try again.":
    "Le statut du transport n’a pas pu être mis à jour. Réessayez.",
  "Return to card": "Retour vers la carte",
  "Move your available balance back to your payment card.":
    "Renvoyez votre solde disponible vers votre carte de paiement.",
  "The full available balance is reserved for refund. Laawol confirms the final amount securely on the server.":
    "La totalité du solde disponible est réservée au remboursement. Laawol confirme le montant final de façon sécurisée sur le serveur.",
  " is already being returned.": " est déjà en cours de remboursement.",
  "Your return to card was requested. We will send an update when it is processed.":
    "Votre retour vers la carte a été demandé. Nous vous informerons lorsqu’il sera traité.",
  "The return to card could not be requested. Try again.":
    "Le retour vers la carte n’a pas pu être demandé. Réessayez.",
  "Request return to card": "Demander le retour vers la carte",
  "Return ": "Renvoyer ",
  " to the original card?": " vers la carte d’origine ?",
  "Requesting return...": "Demande de retour...",
  "Confirm card return": "Confirmer le retour vers la carte",
  "Copy tracking number": "Copier le numéro de suivi",
  "Tracking number copied": "Numéro de suivi copié",
  "Open carrier tracking": "Ouvrir le suivi du transporteur",
  "The tracking number could not be copied. Select and copy it manually.":
    "Le numéro de suivi n’a pas pu être copié. Sélectionnez-le et copiez-le manuellement.",
  "Shipment tracking": "Suivi des expéditions",
  "Follow your Laawol status from pickup to delivery.":
    "Suivez le statut Laawol de la collecte à la livraison.",
  "Search tracking": "Rechercher un suivi",
  "Tracking number, destination, or business":
    "Numéro de suivi, destination ou entreprise",
  "No tracked shipments match your search.":
    "Aucune expédition suivie ne correspond à votre recherche.",
  "Tracking number": "Numéro de suivi",
  "Destination not set": "Destination non définie",
  "Leave a review": "Laisser un avis",
  "Review submitted": "Avis envoyé",
  "Choose a star rating.": "Choisissez une note en étoiles.",
  "Add a short comment.": "Ajoutez un court commentaire.",
  "Could not submit your review.": "Impossible d’envoyer votre avis.",
  "How was your experience with this business?":
    "Comment s’est passée votre expérience avec cette entreprise ?",
  "Submitting...": "Envoi en cours...",
  "Submit review": "Envoyer l’avis",
  "Close review form": "Fermer le formulaire d’avis",
  "Show reviews": "Afficher les avis",
  "Hide reviews": "Masquer les avis",
  "The attachment could not be sent.":
    "La pièce jointe n’a pas pu être envoyée.",
  "Real people, one secure conversation.":
    "De vraies personnes, une conversation sécurisée.",
  "Ask about one of your Laawol orders and see replies here in real time, with photos and files.":
    "Posez une question sur l’une de vos commandes Laawol et consultez les réponses ici en temps réel, avec photos et fichiers.",
  "Start a support request": "Démarrer une demande d’assistance",
  "Support is taking longer to load. Try again.":
    "Le chargement de l’assistance prend plus de temps. Réessayez.",
  "Your support conversations could not be loaded.":
    "Vos conversations d’assistance n’ont pas pu être chargées.",
  "The support request could not be opened. Try again.":
    "La demande d’assistance n’a pas pu être ouverte. Réessayez.",
  "Loading support conversations...":
    "Chargement des conversations d’assistance...",
  "No support conversations yet.":
    "Aucune conversation d’assistance pour le moment.",
  "Open an order and choose support when you need help.":
    "Ouvrez une commande et choisissez l’assistance lorsque vous avez besoin d’aide.",
  "Laawol order": "Commande Laawol",
  "Open conversation": "Ouvrir la conversation",
  "Get help with an order": "Obtenir de l’aide pour une commande",
  "The selected provider and Laawol support can reply here.":
    "Le prestataire sélectionné et l’assistance Laawol peuvent répondre ici.",
  "Related order": "Commande concernée",
  "Normal": "Normale",
  "Urgent": "Urgente",
  "Service blocked": "Service bloqué",
  "What do you need help with?": "Pour quoi avez-vous besoin d’aide ?",
  "Share the details that will help us answer.":
    "Partagez les détails qui nous aideront à répondre.",
  "Opening conversation...": "Ouverture de la conversation...",
  "Open support conversation": "Ouvrir une conversation d’assistance",
  "Back to support conversations": "Retour aux conversations d’assistance",
  "Secure support": "Assistance sécurisée",
  "Support conversation": "Conversation d’assistance",
  "This conversation is taking longer to load. Try again.":
    "Le chargement de cette conversation prend plus de temps. Réessayez.",
  "This support conversation could not be loaded.":
    "Cette conversation d’assistance n’a pas pu être chargée.",
  "Your message could not be sent. Try again.":
    "Votre message n’a pas pu être envoyé. Réessayez.",
  "Loading conversation...": "Chargement de la conversation...",
  "Send a message to start this conversation.":
    "Envoyez un message pour démarrer cette conversation.",
  "Write a message...": "Écrivez un message...",
  "Send message": "Envoyer le message",
  "Sending message...": "Envoi du message...",
  "Text chat is available on web. For files or photos, use the mobile app.":
    "Le chat texte est disponible sur le web. Pour les fichiers ou les photos, utilisez l’application mobile.",
  "Welcome, ": "Bienvenue, ",
  "Create account": "Créer un compte",
  "Create your customer account": "Créez votre compte client",
  "Listing a business?": "Vous inscrivez une entreprise ?",
  "Apply on laawoldigital.com": "Faites la demande sur laawoldigital.com",
  "Reset your password": "Réinitialisez votre mot de passe",
  "Full name": "Nom complet",
  "Phone number": "Numéro de téléphone",
  "Phone country": "Pays du téléphone",
  "International number:": "Numéro international :",
  "I accept the ": "J’accepte les ",
  "Terms of Service": "Conditions d’utilisation",
  " and ": " et la ",
  "Privacy Policy": "Politique de confidentialité",
  "Please wait...": "Veuillez patienter...",
  "Send reset email": "Envoyer l’email de réinitialisation",
  "Forgot password?": "Mot de passe oublié ?",
  "Back to sign in": "Retour à la connexion",
  "Password reset email sent. Check your inbox.":
    "Email de réinitialisation envoyé. Consultez votre boîte de réception.",
  "Enter a valid phone number with 7 to 15 digits.":
    "Saisissez un numéro de téléphone valide de 7 à 15 chiffres.",
  "Accept the terms and privacy policy to continue.":
    "Acceptez les conditions et la politique de confidentialité pour continuer.",
  "An account already exists with this email. Sign in instead.":
    "Un compte existe déjà avec cet email. Connectez-vous plutôt.",
  "Check the information you entered and try again.":
    "Vérifiez les renseignements saisis et réessayez.",
  "We could not complete this request. Try again.":
    "Nous n’avons pas pu terminer cette demande. Réessayez.",
  "Verify your email to keep your account secure.":
    "Vérifiez votre email pour sécuriser votre compte.",
  "Send verification email": "Envoyer l’email de vérification",
  "Verification email sent. Check your inbox.":
    "Email de vérification envoyé. Consultez votre boîte de réception.",
  "The verification email could not be sent. Try again.":
    "L’email de vérification n’a pas pu être envoyé. Réessayez.",
  "Search car listings": "Rechercher des voitures",
  "Make, model, year, business, or location":
    "Marque, modèle, année, entreprise ou emplacement",
  "No cars match your search.": "Aucune voiture ne correspond à votre recherche.",
  "No cars match your search and filters.":
    "Aucune voiture ne correspond à votre recherche et vos filtres.",
  "Sort by": "Trier par",
  "Newest": "Plus récent",
  "Price: low to high": "Prix : croissant",
  "Price: high to low": "Prix : décroissant",
  "Year: newest first": "Année : la plus récente d’abord",
  "Year: oldest first": "Année : la plus ancienne d’abord",
  "Mileage: low to high": "Kilométrage : croissant",
  "Mileage: high to low": "Kilométrage : décroissant",
  "Filters": "Filtres",
  "Any make": "Toute marque",
  "Any condition": "Tout état",
  "Any body type": "Tout type de carrosserie",
  "Any transmission": "Toute transmission",
  "Any fuel type": "Tout type de carburant",
  "Any drivetrain": "Toute transmission motrice",
  "Any business": "Toute entreprise",
  "Any location": "Tout emplacement",
  "Location": "Emplacement",
  "Min": "Min",
  "Max": "Max",
  "Min $": "Min $",
  "Max $": "Max $",
  "Clear all filters": "Effacer tous les filtres",
  "Sold by": "Vendu par",
  "Back to listings": "Retour aux annonces",
  "Zoom in": "Zoomer",
  "Zoom in on photo": "Zoomer sur la photo",
  "Previous photo": "Photo précédente",
  "Next photo": "Photo suivante",
  "Close zoomed photo": "Fermer la photo agrandie",
  "Clean title": "Titre propre",
  "Favorites could not be loaded.":
    "Les favoris n’ont pas pu être chargés.",
  "The favorite could not be updated. Try again.":
    "Le favori n’a pas pu être mis à jour. Réessayez.",
  "Remove car from favorites": "Retirer la voiture des favoris",
  "Add car to favorites": "Ajouter la voiture aux favoris",
  "Approved business": "Entreprise approuvée",
  "View details": "Voir les détails",
  "Close car details": "Fermer les détails de la voiture",
  "Buy this car": "Acheter cette voiture",
  "Reserve with a deposit": "Réserver avec un acompte",
  "Reserve a viewing": "Réserver une visite",
  "Choose a time to visit the approved business.":
    "Choisissez une heure pour visiter l’entreprise approuvée.",
  "Review your contact details before secure payment.":
    "Vérifiez vos coordonnées avant le paiement sécurisé.",
  "Appointment requests": "Demandes de rendez-vous",
  "Appointment time": "Heure du rendez-vous",
  "Review & pay": "Vérifier et payer",
  "Request progress": "Progression de la demande",
  "Review request": "Vérifier la demande",
  "Opening secure payment...": "Ouverture du paiement sécurisé...",
  "Opening...": "Ouverture...",
  "Pay now": "Payer maintenant",
  "That did not open. Try again in a moment.":
    "Cela ne s’est pas ouvert. Réessayez dans un instant.",
  "Subscribe container tracking before marking this barrel in transit.":
    "Abonnez le suivi du conteneur avant de marquer ce baril comme en transit.",
  "Enter a container, booking, or bill of lading number (at least 4 characters) before marking this barrel in transit.":
    "Entrez un numéro de conteneur, de réservation ou de connaissement (au moins 4 caractères) avant de marquer ce baril comme en transit.",
  "This update was rejected. If you are marking the barrel in transit, save a container or bill of lading number first.":
    "Cette mise à jour a été refusée. Si vous marquez le baril comme en transit, enregistrez d’abord un numéro de conteneur ou de connaissement.",
  "The shipment could not be updated. Try again.":
    "L’expédition n’a pas pu être mise à jour. Réessayez.",
  "Back": "Retour",
  "Reserve viewing": "Réserver la visite",
  "Continue to deposit": "Continuer vers l’acompte",
  "Continue to purchase": "Continuer vers l’achat",
  "Car": "Voiture",
  "The request could not be completed. Check the details and try again.":
    "La demande n’a pas pu être terminée. Vérifiez les détails et réessayez.",
  "I understand that the selected business is the independent service provider responsible for fulfillment, timing, and performance.":
    "Je comprends que l’entreprise sélectionnée est le prestataire indépendant responsable de l’exécution, des délais et de la qualité du service.",
  "The weight you enter is an estimate. If the business confirms a different weight after pickup, Laawol will try to automatically charge the card you use today for any additional amount due. If that charge doesn’t go through, you’ll need to open the app to complete payment before your shipment can continue. If your shipment weighs less, you’ll be refunded automatically.":
    "Le poids que vous indiquez est une estimation. Si l’entreprise confirme un poids différent après la prise en charge, Laawol tentera de facturer automatiquement la carte utilisée aujourd’hui pour tout montant supplémentaire dû. Si cette charge échoue, vous devrez ouvrir l’application pour finaliser le paiement avant que votre expédition puisse continuer. Si votre expédition pèse moins, vous serez automatiquement remboursé.",
  "The secure payment page could not be opened.":
    "La page de paiement sécurisé n’a pas pu être ouverte.",
  "The payment request timed out. Try again.":
    "La demande de paiement a expiré. Réessayez.",
  "Profile saved.": "Profil enregistré.",
  "Your profile could not be saved. Try again.":
    "Votre profil n’a pas pu être enregistré. Réessayez.",
  "Save profile": "Enregistrer le profil",
  "Phone verified": "Téléphone vérifié",
  "Phone not verified": "Téléphone non vérifié",
  "Not verified": "Non vérifié",
  "Verify your phone number": "Vérifiez votre numéro de téléphone",
  "We will text a 6-digit code to":
    "Nous enverrons un code à 6 chiffres par SMS au",
  "your phone": "votre téléphone",
  "Standard messaging rates may apply.":
    "Les frais de messagerie standard peuvent s’appliquer.",
  "Send verification code": "Envoyer le code de vérification",
  "Sending verification code...": "Envoi du code de vérification...",
  "Verification code sent. Enter the 6-digit code below.":
    "Code de vérification envoyé. Saisissez le code à 6 chiffres ci-dessous.",
  "6-digit verification code": "Code de vérification à 6 chiffres",
  "Verify phone": "Vérifier le téléphone",
  "Verifying phone...": "Vérification du téléphone...",
  "Resend code": "Renvoyer le code",
  "The phone number changed. Send a new verification code.":
    "Le numéro de téléphone a changé. Envoyez un nouveau code de vérification.",
  "Enter a valid international phone number and try again.":
    "Saisissez un numéro international valide et réessayez.",
  "Phone verification is not configured for this local address. Add it to Firebase Authorized domains.":
    "La vérification du téléphone n’est pas configurée pour cette adresse locale. Ajoutez-la aux domaines autorisés Firebase.",
  "Phone verification is not configured for this website. Contact Laawol support.":
    "La vérification du téléphone n’est pas configurée pour ce site. Contactez l’assistance Laawol.",
  "The phone security check could not start. Refresh the page and try again.":
    "Le contrôle de sécurité du téléphone n’a pas pu démarrer. Actualisez la page et réessayez.",
  "Phone verification is not enabled. Contact Laawol support.":
    "La vérification du téléphone n’est pas activée. Contactez l’assistance Laawol.",
  "Too many verification attempts. Wait a few minutes and try again.":
    "Trop de tentatives de vérification. Attendez quelques minutes puis réessayez.",
  "SMS verification is temporarily unavailable. Try again later.":
    "La vérification par SMS est temporairement indisponible. Réessayez plus tard.",
  "This phone number is already linked to another Laawol account.":
    "Ce numéro de téléphone est déjà lié à un autre compte Laawol.",
  "Phone verification is taking longer than expected. Try again.":
    "La vérification du téléphone prend plus de temps que prévu. Réessayez.",
  "The verification code could not be sent. Check the phone number and try again.":
    "Le code de vérification n’a pas pu être envoyé. Vérifiez le numéro puis réessayez.",
  "Use an international phone number beginning with +.":
    "Utilisez un numéro international commençant par +.",
  "Verification code sent.": "Code de vérification envoyé.",
  "The verification code could not be sent. Try again.":
    "Le code de vérification n’a pas pu être envoyé. Réessayez.",
  "Save and verify": "Enregistrer et vérifier",
  "Verification code": "Code de vérification",
  "Verifying...": "Vérification...",
  "Verify": "Vérifier",
  "Phone number verified.": "Numéro de téléphone vérifié.",
  "The code is invalid or expired. Request a new code.":
    "Le code est invalide ou expiré. Demandez un nouveau code.",
  "Delete account": "Supprimer le compte",
  "Current password": "Mot de passe actuel",
  "Request account deletion": "Demander la suppression du compte",
  "Requesting...": "Envoi de la demande...",
  "Enter your password to request deletion. Required transaction records may be retained for legal and accounting obligations.":
    "Saisissez votre mot de passe pour demander la suppression. Les dossiers de transaction requis peuvent être conservés pour des obligations légales et comptables.",
  "Account deletion requested. Laawol will complete it within 30 days.":
    "Suppression du compte demandée. Laawol la terminera sous 30 jours.",
  "The deletion request could not be submitted. Check your password.":
    "La demande de suppression n’a pas pu être envoyée. Vérifiez votre mot de passe.",
  "Payment confirmed": "Paiement confirmé",
  "Your payment was confirmed and your order is up to date.":
    "Votre paiement a été confirmé et votre commande est à jour.",
  "Payment was not completed": "Le paiement n’a pas été effectué",
  "The payment failed or expired. You can safely try again.":
    "Le paiement a échoué ou expiré. Vous pouvez réessayer en toute sécurité.",
  "Payment cancelled": "Paiement annulé",
  "You left the secure payment page before completing payment.":
    "Vous avez quitté la page de paiement sécurisé avant de terminer.",
  "Payment link is invalid": "Le lien de paiement est invalide",
  "Open your customer workspace to review your orders.":
    "Ouvrez votre espace client pour consulter vos commandes.",
  "Sign in to check payment": "Connectez-vous pour vérifier le paiement",
  "Use the same Laawol account that started this payment.":
    "Utilisez le même compte Laawol qui a lancé ce paiement.",
  "Payment confirmation is taking longer":
    "La confirmation du paiement prend plus de temps",
  "Your order is safe. Check it again from your customer workspace.":
    "Votre commande est sécurisée. Vérifiez-la depuis votre espace client.",
  "Confirming your payment": "Confirmation de votre paiement",
  "Stripe is securely confirming the payment with Laawol.":
    "Stripe confirme le paiement de manière sécurisée auprès de Laawol.",
  "Return to customer workspace": "Retourner à l’espace client",
  "Your tracking number": "Votre numéro de suivi",
  "Track this shipment": "Suivre cet envoi",
  "Contact support": "Contacter l’assistance",
  "Reference: ": "Référence : ",
  Reference: "Référence",
  "Open order details": "Ouvrir les détails de la commande",
  "Service provider": "Prestataire de services",
  "Close order details": "Fermer les détails de la commande",
  "Cancel request": "Annuler la demande",
  "Cancelling...": "Annulation...",
  "The request could not be cancelled. Try again.":
    "La demande n’a pas pu être annulée. Réessayez.",
  "Customer workspace": "Espace client",
  "Shop, track, and manage your Laawol services from any device.":
    "Achetez, suivez et gérez vos services Laawol depuis n’importe quel appareil.",
  "Customer sections": "Sections client",
  "Home": "Accueil",
  "Your activity at a glance": "Votre activité en un coup d’œil",
  "Browse cars": "Parcourir les voitures",
  "Listings from approved businesses": "Annonces d’entreprises approuvées",
  "Orders & tracking": "Commandes et suivi",
  "Shipping and vehicle services": "Expédition et services automobiles",
  "Balance and transactions": "Solde et transactions",
  "Profile": "Profil",
  "Account and security": "Compte et sécurité",
  "Customer account": "Compte client",
  "Your mobile and web activity stays together in the same Laawol account.":
    "Votre activité mobile et web reste réunie dans le même compte Laawol.",
  "View orders": "Voir les commandes",
  "Open orders": "Commandes en cours",
  "All activity": "Toute l’activité",
  "Loading car listings...": "Chargement des annonces de voitures...",
  "Car listings could not be loaded.": "Les annonces de voitures n’ont pas pu être chargées.",
  "No active car listings are available right now.":
    "Aucune annonce de voiture active n’est disponible pour le moment.",
  "Location not provided": "Emplacement non fourni",
  "Loading your activity...": "Chargement de votre activité...",
  "You do not have any activity here yet.": "Vous n’avez encore aucune activité ici.",
  "Freight shipment": "Expédition de fret",
  "Available balance": "Solde disponible",
  "Transactions": "Transactions",
  "Account": "Compte",
  "Profile editing and account security controls are coming to the web workspace next.":
    "La modification du profil et les contrôles de sécurité du compte arrivent prochainement dans l’espace web.",
  "We could not load all of your activity.":
    "Nous n’avons pas pu charger toute votre activité.",
  "This account role is not supported. Contact Laawol support.":
    "Ce rôle de compte n’est pas pris en charge. Contactez l’assistance Laawol.",
  "Sign in to open your customer, business, or platform workspace.":
    "Connectez-vous pour ouvrir votre espace client, entreprise ou plateforme.",
  "Sign in to open your business workspace.":
    "Connectez-vous pour ouvrir votre espace entreprise.",
  "Sign in to open your platform workspace.":
    "Connectez-vous pour ouvrir votre espace plateforme.",
  "Expand navigation": "Développer la navigation",
  "Collapse navigation": "Réduire la navigation",
  "Administration Laawol Digital": "Administration Laawol Digital",
  "Action failed.": "L’action a échoué.",
  "A Stripe payment could not be reconciled safely.":
    "Un paiement Stripe n’a pas pu être rapproché de manière sûre.",
  Active: "Actif",
  "Active listings:": "Annonces actives :",
  "active of": "actives sur",
  Available: "Disponible",
  "Active on public site": "Actif sur le site public",
  Add: "Ajouter",
  "Add featured business": "Ajouter une entreprise mise en avant",
  "Add your first destination": "Ajouter votre première destination",
  "Add your first listing": "Ajouter votre première annonce",
  Address: "Adresse",
  "Admin console": "Console admin",
  "All records": "Tous les dossiers",
  "Barrel records:": "Dossiers de barils :",
  "barrel ·": "baril ·",
  "freight records": "dossier(s) de fret",
  "Freight records:": "Dossiers de fret :",
  "item is waiting across approvals, logistics, and finance.":
    "élément attend une action parmi les approbations, la logistique et les finances.",
  "items are waiting across approvals, logistics, and finance.":
    "éléments attendent une action parmi les approbations, la logistique et les finances.",
  listings: "annonces",
  "open of": "ouverts sur",
  "Open records:": "Dossiers ouverts :",
  purchase: "achat",
  "purchase records": "dossier(s) d’achat",
  "Purchase records:": "Dossiers d’achat :",
  Queues: "Files",
  records: "dossiers",
  "by status": "par statut",
  business: "entreprise",
  refund: "remboursement",
  shipment: "expédition",
  "All statuses": "Tous les statuts",
  "All title disclosures": "Toutes les déclarations de titre",
  Analytics: "Analyses",
  Apply: "Appliquer",
  "Approve extension": "Approuver la prolongation",
  "Approve this business? Customers will be able to see and use this business after approval.":
    "Approuver cette entreprise ? Les clients pourront voir et utiliser cette entreprise après approbation.",
  "Approve this hold extension request?":
    "Approuver cette demande de prolongation de réservation ?",
  "Approve this shared-barrel join request?":
    "Approuver cette demande de participation au baril partagé ?",
  Approved: "Approuvé",
  "Awaiting Balance Payment": "En attente du paiement du solde",
  "Approved featured businesses": "Entreprises mises en avant approuvées",
  "Available on the Pro plan — spots pricing, listing, and response issues and how to fix them.":
    "Disponible avec le forfait Pro : repère les problèmes de prix, d’annonces et de réponse, puis indique comment les corriger.",
  "Barrel shipments": "Expéditions de barils",
  "Barrel shipping": "Expédition de barils",
  Barrels: "Barils",
  Shares: "Parts",
  Accepted: "Acceptées",
  "Per share": "Par part",
  Origin: "Origine",
  Deadline: "Date limite",
  "Roll to business-held": "Confier à l’entreprise",
  Business: "Entreprise",
  Businesses: "Entreprises",
  "Businesses by status": "Entreprises par statut",
  "Business account is not configured.":
    "Le compte entreprise n’est pas configuré.",
  "Business dashboard": "Tableau de bord entreprise",
  "Business commission overrides": "Commissions spécifiques par entreprise",
  "Business commissions reset": "Commissions des entreprises réinitialisées",
  "Business commissions saved": "Commissions des entreprises enregistrées",
  "Who pays Stripe's fee?": "Qui paie les frais de Stripe ?",
  "Platform (default)": "Plateforme (par défaut)",
  "Business pays Stripe fee": "L’entreprise paie les frais Stripe",
  "Platform pays Stripe fee": "La plateforme paie les frais Stripe",
  "Platform (default): the business is paid net of the platform fee only. Stripe's own processing fee comes out of the platform's cut, not the business's payout.":
    "Plateforme (par défaut) : l’entreprise est payée nette des frais de " +
    "plateforme uniquement. Les frais de traitement propres à Stripe sont " +
    "prélevés sur la part de la plateforme, pas sur le versement de " +
    "l’entreprise.",
  "Business: the customer's payment goes directly to the business's own Stripe account. Stripe's processing fee is deducted from their balance, and only the platform fee is automatically routed to the platform. Requires the business to have finished Stripe Connect onboarding, otherwise this falls back to Platform automatically.":
    "Entreprise : le paiement du client va directement au compte Stripe de " +
    "l’entreprise. Les frais de traitement Stripe sont déduits de son " +
    "solde, et seuls les frais de plateforme sont automatiquement " +
    "acheminés vers la plateforme. Nécessite que l’entreprise ait terminé " +
    "l’intégration Stripe Connect, sinon cela revient automatiquement à " +
    "Plateforme.",
  "Business has consented to being featured":
    "L’entreprise a accepté d’être mise en avant",
  "Bypass Laawol documents and approve this business? Stripe is complete, and this override will be saved on the verification review.":
    "Contourner les documents Laawol et approuver cette entreprise ? Stripe est terminé, et cette exception sera enregistrée dans l’examen de vérification.",
  "Business name": "Nom de l’entreprise",
  "Business profile": "Profil de l’entreprise",
  Buyer: "Acheteur",
  Cancel: "Annuler",
  "Cancel & refund": "Annuler et rembourser",
  "Cancel this purchase and queue the deposit refund?":
    "Annuler cet achat et mettre le remboursement de l’acompte en file ?",
  "Cancel this shared barrel pool?": "Annuler ce baril partagé ?",
  "Car parking": "Stationnement de voitures",
  "Car sales": "Vente de voitures",
  "Car transport": "Transport de voitures",
  "Choose a business": "Choisir une entreprise",
  City: "Ville",
  "Changes Requested": "Modifications demandées",
  Clear: "Effacer",
  Close: "Fermer",
  Completed: "Terminé",
  Contact: "Contact",
  "Contact email": "Email du contact",
  "Contact name": "Nom du contact",
  "Contact phone": "Téléphone du contact",
  Country: "Pays",
  "Country pricing": "Prix par pays",
  "Create destination": "Créer la destination",
  "Create this platform manager account?":
    "Créer ce compte gestionnaire de plateforme ?",
  "Create this staff account with the selected permissions?":
    "Créer ce compte employé avec les autorisations sélectionnées ?",
  "Create listing": "Créer l’annonce",
  "Create parking": "Créer le stationnement",
  "Create transport": "Créer le transport",
  Created: "Créé",
  "Current default": "Valeur par défaut actuelle",
  "Current plan": "Forfait actuel",
  "Customer purchases": "Achats clients",
  Purchase: "Achat",
  Destination: "Destination",
  Destinations: "Destinations",
  "Document upload failed.": "Le téléversement du document a échoué.",
  "Document upload payload is required.":
    "Le contenu du document à téléverser est requis.",
  "Escalate this case to the admin team?":
    "Transférer ce dossier à l’équipe admin ?",
  "Display name": "Nom public",
  "Download CSV": "Télécharger CSV",
  Default: "Par défaut",
  Edit: "Modifier",
  "Edit featured business": "Modifier l’entreprise mise en avant",
  "Edit listing": "Modifier l’annonce",
  "Edit parking": "Modifier le stationnement",
  "Edit transport": "Modifier le transport",
  Email: "Email",
  "Enabled services": "Services activés",
  "Export CSV": "Exporter CSV",
  "Export receipts": "Exporter les reçus",
  Featured: "Mises en avant",
  "Featured max": "Maximum affiché",
  "Featured heading": "Titre des mises en avant",
  "Featured subheading": "Sous-titre des mises en avant",
  "Featuring requests": "Demandes de mise en avant",
  Finance: "Finances",
  "Financing note": "Note de financement",
  Free: "Gratuit",
  "Generate insights": "Générer les recommandations",
  Growth: "Croissance",
  Gross: "Brut",
  Headline: "Titre",
  "Homepage cap": "Limite accueil",
  "Homepage content": "Contenu de l’accueil",
  Hidden: "Masqué",
  Hide: "Masquer",
  "Hold deposits": "Acomptes de blocage",
  "Hold until": "Blocage jusqu’au",
  Inactive: "Inactif",
  "In transit": "En transit",
  Listings: "Annonces",
  "Loading insights…": "Chargement des recommandations…",
  "Loading website content...": "Chargement du contenu du site...",
  "Logo URL": "URL du logo",
  Make: "Marque",
  "Mark collected": "Marquer encaissé",
  "Mark this paid hold as sold?":
    "Marquer cette réservation payée comme vendue ?",
  "Mark this purchase as completed?": "Marquer cet achat comme terminé ?",
  "Mark this shared barrel balance as collected?":
    "Marquer ce solde de baril partagé comme encaissé ?",
  "Mark sold": "Marquer vendu",
  "This hold cannot be marked sold until payment has succeeded.":
    "Cette réservation ne peut pas être marquée vendue tant que le paiement n’a pas abouti.",
  "This purchase cannot be marked sold until payment has succeeded.":
    "Cet achat ne peut pas être marqué vendu tant que le paiement n’a pas abouti.",
  Message: "Message",
  Model: "Modèle",
  Mode: "Mode",
  Name: "Nom",
  "Needs action": "Action requise",
  "Not set": "Non défini",
  "New destination": "Nouvelle destination",
  "New listing": "Nouvelle annonce",
  "New parking": "Nouveau stationnement",
  "New transport": "Nouveau transport",
  "New transport request": "Nouvelle demande de transport",
  // Titles of the business-facing notifications sent when money lands for a
  // service, so a paid order does not wait for someone to open the console.
  "Barrel shipment paid": "Expédition de baril payée",
  "Freight payment received": "Paiement de fret reçu",
  "Car payment received": "Paiement de véhicule reçu",
  "Parking payment received": "Paiement de stationnement reçu",
  "Transport payment received": "Paiement de transport reçu",
  No: "Non",
  "No AI insights yet": "Aucune recommandation IA pour le moment",
  "No destinations yet": "Aucune destination pour le moment",
  "No destinations match your search.":
    "Aucune destination ne correspond à votre recherche.",
  "No enabled services found.": "Aucun service activé trouvé.",
  "No featuring requests yet.":
    "Aucune demande de mise en avant pour le moment.",
  "No listings yet": "Aucune annonce pour le moment",
  "No listings match your search.":
    "Aucune annonce ne correspond à votre recherche.",
  "No parking records match this filter.":
    "Aucun dossier de stationnement ne correspond à ce filtre.",
  "No parked cars yet": "Aucune voiture stationnée pour le moment",
  "No purchases match this filter.": "Aucun achat ne correspond à ce filtre.",
  "No purchases yet": "Aucun achat pour le moment",
  "No rows loaded yet.": "Aucune ligne chargée pour le moment.",
  "No services are enabled yet.": "Aucun service n’est encore activé.",
  "No shipments match this filter.":
    "Aucune expédition ne correspond à ce filtre.",
  "No transport requests match this filter.":
    "Aucune demande de transport ne correspond à ce filtre.",
  "No transport requests yet": "Aucune demande de transport pour le moment",
  Operations: "Opérations",
  "Operations mix": "Répartition des opérations",
  Order: "Commande",
  Owner: "Propriétaire",
  Parking: "Stationnement",
  "Page not found": "Page introuvable",
  "This page does not exist or has moved.":
    "Cette page n’existe pas ou a été déplacée.",
  "Back to console": "Retour à la console",
  "Parked cars": "Voitures stationnées",
  Password: "Mot de passe",
  Pending: "En attente",
  Payment: "Paiement",
  Payout: "Versement",
  "Payment reconciliation needs attention":
    "Le rapprochement d’un paiement nécessite une intervention",
  People: "Équipe",
  Phone: "Téléphone",
  Price: "Prix",
  "Price (USD)": "Prix (USD)",
  "Price settlement": "Règlement du prix",
  "Profile and services": "Profil et services",
  "Public website contact": "Contact du site public",
  Publish: "Publier",
  Purchases: "Achats",
  "Ready to publish.": "Prêt à publier.",
  "Rebuilt title?": "Titre reconstruit ?",
  "Rebuilt title": "Titre reconstruit",
  "Rebuilt title:": "Titre reconstruit :",
  "Rebuilt title: Yes": "Titre reconstruit : Oui",
  "Rebuilt title: No": "Titre reconstruit : Non",
  "Rebuilt title: Not provided": "Titre reconstruit : Non renseigné",
  "Rebuilt title yes": "Titre reconstruit oui",
  "Rebuilt title no": "Titre reconstruit non",
  "Rebuilt title Not provided": "Titre reconstruit non renseigné",
  Reject: "Rejeter",
  "Reject this hold extension request?":
    "Rejeter cette demande de prolongation de réservation ?",
  "Reject this shared-barrel join request?":
    "Rejeter cette demande de participation au baril partagé ?",
  "Reopen this support case?": "Rouvrir ce dossier de support ?",
  "Request changes from this business? They will need to respond before approval.":
    "Demander des modifications à cette entreprise ? Elle devra répondre avant l’approbation.",
  "Request more information on this support case?":
    "Demander plus d’informations sur ce dossier de support ?",
  "Resolve this support case?": "Résoudre ce dossier de support ?",
  Remove: "Supprimer",
  "Refund due": "Remboursement dû",
  "Refund processing": "Remboursement en cours",
  Requests: "Demandes",
  Review: "Vérifier",
  Retry: "Réessayer",
  Save: "Enregistrer",
  "Save business application rule changes?":
    "Enregistrer les changements des règles de candidature entreprise ?",
  "Save default barrel pricing and destination changes?":
    "Enregistrer les changements des tarifs et destinations par défaut des barils ?",
  "Save homepage content changes to the public website?":
    "Enregistrer les changements de la page d’accueil sur le site public ?",
  "Save internal platform branding changes?":
    "Enregistrer les changements d’image de marque interne ?",
  "Save platform notification settings? Email and SMS routing may change.":
    "Enregistrer les paramètres de notification plateforme ? L’acheminement email et SMS peut changer.",
  "Save public website contact changes?":
    "Enregistrer les changements des contacts publics du site ?",
  "Save role and permission changes? Admin access may change immediately.":
    "Enregistrer les changements de rôles et d’autorisations ? L’accès admin peut changer immédiatement.",
  "Save these business profile changes? Public details, services, or paid hold pricing may change.":
    "Enregistrer ces modifications du profil entreprise ? Les informations publiques, les services ou les tarifs de réservation peuvent changer.",
  "Save this shared-barrel capacity adjustment?":
    "Enregistrer cet ajustement de capacité du baril partagé ?",
  "Save your admin profile changes?":
    "Enregistrer les changements de votre profil admin ?",
  "Seal this shared barrel pool into a shipment?":
    "Sceller ce baril partagé en expédition ?",
  "Seal this underfilled pool into a shipment?":
    "Sceller ce baril incomplet en expédition ?",
  "Save changes": "Enregistrer les modifications",
  "Save content": "Enregistrer le contenu",
  "Save featured": "Enregistrer la mise en avant",
  Search: "Rechercher",
  "Select city": "Sélectionnez une ville",
  "Select color": "Sélectionnez une couleur",
  "Select condition": "Sélectionnez l’état",
  "Select make": "Sélectionnez la marque",
  "Select make first": "Sélectionnez d’abord une marque",
  "Select model": "Sélectionnez le modèle",
  "Select model first": "Sélectionnez d’abord un modèle",
  "Select year": "Sélectionnez l’année",
  "Select whether this vehicle has a rebuilt title.":
    "Indiquez si ce véhicule a un titre reconstruit.",
  "Select country": "Sélectionnez un pays",
  "Select state": "Sélectionnez un État",
  "Select state first": "Sélectionnez d’abord un État",
  Send: "Envoyer",
  Services: "Services",
  "Services intro": "Introduction des services",
  Settings: "Paramètres",
  Show: "Afficher",
  "Show featured businesses": "Afficher les entreprises mises en avant",
  "Sign out": "Déconnexion",
  Staff: "Personnel",
  State: "État",
  Status: "Statut",
  Subheadline: "Sous-titre",
  Support: "Assistance",
  "Support email": "Email d’assistance",
  "Support phone": "Téléphone d’assistance",
  Sold: "Vendu",
  Settled: "Réglé",
  "Settlement processing": "Règlement en cours",
  Tools: "Outils",
  Today: "Aujourd’hui",
  Transport: "Transport",
  "Transport & shipping": "Transport et expédition",
  // Business sidebar since the Shipping page (business-sidebar.ts).
  Money: "Caisse",
  Waiting: "À charger",
  "See in Waiting": "Voir dans À charger",
  "Barrel orders": "Commandes de barils",
  "Transport jobs": "Missions de transport",
  "Requests, waiting list, containers, deliveries": "Demandes, liste d’attente, conteneurs, livraisons",
  "Shipping steps": "Étapes de l’expédition",
  "Got it": "Compris",
  "Transport date": "Date de transport",
  "Upgrade to Pro": "Passer à Pro",
  "Upload logo": "Téléverser le logo",
  "View site": "Voir le site",
  Website: "Site web",
  "The connection is slow. We could not safely load your account role.":
    "La connexion est lente. Nous n’avons pas pu charger votre rôle de compte en toute sécurité.",
  "We could not open your console": "Nous n’avons pas pu ouvrir votre console",
  "Retry without signing out or losing your session.":
    "Réessayez sans vous déconnecter ni perdre votre session.",
  "Weight confirmed": "Poids confirmé",
  "Weight confirmed by": "Poids confirmé par",
  "Weight verification": "Vérification du poids",
  "Website URL": "URL du site web",
  Year: "Année",
  Yes: "Oui",
  You: "Vous",
  "Not provided": "Non renseigné",
  "Required. Buyers will see this disclosure.":
    "Obligatoire. Les acheteurs verront cette information.",
  Unknown: "Inconnu",
  "Opening console...": "Ouverture de la console...",
  "Parked vehicle": "Véhicule stationné",
  "Auction:": "Enchères :",
  "· by staff": "· par l’équipe",
  "Show more": "Afficher plus",
  "Console Laawol Digital": "Console Laawol Digital",
  "Sign in to manage the platform or your business workspace.":
    "Connectez-vous pour gérer la plateforme ou l’espace de votre entreprise.",
  "Sign in": "Connexion",
  "Sign out? You will need to sign in again to continue.":
    "Se déconnecter ? Vous devrez vous reconnecter pour continuer.",
  "Log in": "Se connecter",
  "Signing in...": "Connexion...",
  "Email or password is incorrect.":
    "L’email ou le mot de passe est incorrect.",
  "Too many attempts. Try again later.":
    "Trop de tentatives. Réessayez plus tard.",
  "Network error. Check your connection and try again.":
    "Erreur réseau. Vérifiez votre connexion et réessayez.",
  "Your account profile is missing. Contact Laawol support.":
    "Votre profil de compte est introuvable. Contactez l’assistance Laawol.",
  "This console is restricted to platform administrators, business owners, and business staff.":
    "Cette console est réservée aux administrateurs de la plateforme, aux propriétaires d’entreprise et au personnel d’entreprise.",
  "Access management": "Gestion des accès",
  "Access role": "Rôle d’accès",
  "Admin access role": "Rôle d’accès admin",
  "Account settings": "Paramètres du compte",
  "Accounts by role": "Comptes par rôle",
  Activate: "Activer",
  "Active listings": "Annonces actives",
  "Active destinations need a barrel shipping fee greater than 0.":
    "Les destinations actives doivent avoir un tarif d’expédition de baril supérieur à 0.",
  "Active (visible to customers)": "Actif (visible par les clients)",
  "Activity & requests": "Activité et demandes",
  "Add a car you're storing to start a parking record.":
    "Ajoutez une voiture que vous gardez pour créer un dossier de stationnement.",
  "Add a shipping price greater than zero before activating.":
    "Ajoutez un prix d’expédition supérieur à zéro avant d’activer.",
  "Add at least one photo.": "Ajoutez au moins une photo.",
  "Add country list": "Ajouter la liste des pays",
  "Add destination": "Ajouter une destination",
  "Add people": "Ajouter des personnes",
  "Add photos": "Ajouter des photos",
  "Add role": "Ajouter un rôle",
  "Add the countries you ship barrels to and set a price for each.":
    "Ajoutez les pays vers lesquels vous expédiez des barils et définissez un prix pour chacun.",
  "Add your first vehicle to start selling on the marketplace.":
    "Ajoutez votre premier véhicule pour commencer à vendre sur la marketplace.",
  "Admin profile": "Profil admin",
  "Admin access removed": "Accès administrateur retiré",
  "Admin role updated": "Rôle admin mis à jour",
  "Admin sections": "Sections admin",
  Administrator: "Administrateur",
  Admins: "Administrateurs",
  "Admins & customers": "Administrateurs et clients",
  "Admins assigned to it keep dashboard-only access until you reassign them.":
    "Les admins qui y sont affectés conservent un accès tableau de bord uniquement jusqu’à leur réaffectation.",
  "All business transactions": "Toutes les transactions d’entreprise",
  "All businesses": "Toutes les entreprises",
  "All service records": "Tous les dossiers de service",
  "All services": "Tous les services",
  "All sources": "Toutes les sources",
  "Allow reassignment of explicit IDs that already have a wrong/default businessId":
    "Autoriser la réaffectation des IDs explicites qui ont déjà un businessId incorrect ou par défaut",
  Amount: "Montant",
  "Applicants must upload verification documents":
    "Les candidats doivent téléverser des documents de vérification",
  "Application rules saved": "Règles de candidature enregistrées",
  Applications: "Candidatures",
  "Apply reviewed car IDs": "Appliquer les IDs de voitures vérifiés",
  Appointment: "Rendez-vous",
  "Approved partners": "Partenaires approuvés",
  Assign: "Attribuer",
  "Assign existing account…": "Attribuer un compte existant…",
  "Assign one owner for accountability.":
    "Attribuez un propriétaire responsable.",
  "Auto-approve new businesses":
    "Approuver automatiquement les nouvelles entreprises",
  "Awaiting partner approval": "En attente d’approbation du partenaire",
  "Awaiting estimate payment": "En attente du paiement estimé",
  "Awaiting weight": "En attente du poids",
  "Awaiting weight confirmation": "En attente de confirmation du poids",
  "Awaiting balance payment": "En attente du paiement du solde",
  "Balance payment pending": "Paiement du solde en cours",
  "Balance due": "Solde dû",
  "Barrel and shared-load shipping with clear destination pricing.":
    "Expédition de barils et chargements partagés avec prix clairs par destination.",
  "Barrel shipment": "Expédition de baril",
  "Barrel shipment status emails": "Emails de statut d’expédition de baril",
  "Barrel shipping price must be zero or more.":
    "Le prix d’expédition de baril doit être égal ou supérieur à zéro.",
  "Barrels customers send through your business appear here.":
    "Les barils envoyés par les clients via votre entreprise apparaissent ici.",
  "Barrels, transport, parking": "Barils, transport, stationnement",
  "Barrels, freight, transport, parking": "Barils, fret, transport, stationnement",
  "Shared barrel pool": "Baril partagé",
  "Shared barrel pools": "Barils partagés",
  "Shared pools need one active priced destination before you can start one.":
    "Les barils partagés nécessitent une destination active avec tarif avant de pouvoir commencer.",
  "Shared barrel refund due": "Remboursement de baril partagé à traiter",
  "Shared barrel balance": "Solde de baril partagé",
  "Shared barrel balance collected": "Solde de baril partagé encaissé",
  "Shared barrel balance collected.": "Solde de baril partagé encaissé.",
  "Shared barrel balance due": "Solde de baril partagé à encaisser",
  "Shared balances due": "Soldes partagés à encaisser",
  "Balance due amount": "Montant des soldes dus",
  "Blocked pending settlement": "Bloqué en attente du règlement",
  Blocked: "Bloqué",
  Body: "Carrosserie",
  "Body type": "Type de carrosserie",
  "Branding saved": "Image de marque enregistrée",
  "Built-in": "Intégré",
  "Business application": "Candidature d’entreprise",
  "Business application requirements": "Exigences de candidature d’entreprise",
  "Business application waiting for review":
    "Candidature d’entreprise en attente d’examen",
  "Business approved with document bypass":
    "Entreprise approuvée avec contournement des documents",
  "Business destination list seeded":
    "Liste des destinations de l’entreprise initialisée",
  "Business for destination seed":
    "Entreprise pour l’initialisation des destinations",
  "Business head": "Responsable d’entreprise",
  "Business ID is required.": "L’ID de l’entreprise est requis.",
  "Business inventory": "Inventaire des entreprises",
  "Business lifecycle emails": "Emails du cycle de vie entreprise",
  "Business listings": "Annonces de l’entreprise",
  "Business membership updated": "Adhésion à l’entreprise mise à jour",
  "Business network": "Réseau d’entreprises",
  "Business notification": "Notification d’entreprise",
  "Business people": "Équipe de l’entreprise",
  "Business profile created": "Profil d’entreprise créé",
  "Business profile saved": "Profil d’entreprise enregistré",
  "Business profile was not found.":
    "Le profil de l’entreprise est introuvable.",
  "Business saved": "Entreprise enregistrée",
  "Business sections": "Sections de l’entreprise",
  "Business services": "Services de l’entreprise",
  "Business staff created": "Personnel d’entreprise créé",
  "Business status": "Statut de l’entreprise",
  "Business status updated": "Statut de l’entreprise mis à jour",
  "Business support request": "Demande d’assistance entreprise",
  "Business setup": "Configuration entreprise",
  "Business user": "Utilisateur entreprise",
  "Business logo": "Logo de l’entreprise",
  "Business name is required.": "Le nom de l’entreprise est requis.",
  "Headquarters address": "Adresse du siège",
  "This is the default drop-off address for customers. Extra office locations are optional.":
    "C’est l’adresse de dépôt par défaut pour les clients. Les bureaux supplémentaires sont facultatifs.",
  "Business street address": "Adresse de l’entreprise",
  "Headquarters country options": "Options de pays du siège",
  "Headquarters state options": "Options d’État du siège",
  "Headquarters city options": "Options de ville du siège",
  "A complete headquarters address is required (street, city, and country).":
    "Une adresse de siège complète est requise (rue, ville et pays).",
  "A US state is required for a United States headquarters address.":
    "Un État américain est requis pour une adresse de siège aux États-Unis.",
  "A street address is required for the business headquarters.":
    "Une adresse (rue) est requise pour le siège de l’entreprise.",
  "A city is required for the business headquarters.":
    "Une ville est requise pour le siège de l’entreprise.",
  "A country is required for the business headquarters.":
    "Un pays est requis pour le siège de l’entreprise.",
  "Business country options": "Options de pays de l’entreprise",
  "Business state options": "Options d’État de l’entreprise",
  "Business city options": "Options de ville de l’entreprise",
  "Postal code": "Code postal",
  "Postal code (optional)": "Code postal (facultatif)",
  "State or region (optional)": "État ou région (facultatif)",
  "How your business appears to customers, and your car-hold pricing.":
    "Comment votre entreprise apparaît aux clients et vos tarifs de blocage de voiture.",
  "Logo / profile image": "Logo / image de profil",
  "Saved — choose a file to replace.":
    "Enregistré — choisissez un fichier pour le remplacer.",
  "Customers recognize you by this image.":
    "Les clients vous reconnaissent grâce à cette image.",
  "Choose image": "Choisir une image",
  "Logo on package labels": "Logo sur les étiquettes de colis",
  "WhatsApp number:": "Numéro WhatsApp :",
  "On": "Activé",
  "Switched off": "Mis hors service",
  "The label printer prints in black only. This is how your logo will print at the top of every package label.":
    "L’imprimante d’étiquettes imprime uniquement en noir. Voici comment votre logo sera imprimé en haut de chaque étiquette de colis.",
  "No label logo yet. Labels print without one.": "Pas encore de logo d’étiquette. Les étiquettes s’impriment sans logo.",
  "Preview: not saved yet.": "Aperçu : pas encore enregistré.",
  "Save label logo": "Enregistrer le logo d’étiquette",
  "Change logo": "Changer le logo",
  "Choose logo": "Choisir un logo",
  "Remove the logo from your labels?": "Retirer le logo de vos étiquettes ?",
  "Yes, remove": "Oui, retirer",
  "Label logo saved. Your next labels print with it.": "Logo d’étiquette enregistré. Vos prochaines étiquettes l’imprimeront.",
  "Label logo removed.": "Logo d’étiquette retiré.",
  "Could not save the label logo. Try again.": "Impossible d’enregistrer le logo d’étiquette. Réessayez.",
  "Label logo, as it prints": "Logo d’étiquette, tel qu’il s’imprime",
  "This picture could not be opened. Use a PNG or JPG.": "Impossible d’ouvrir cette image. Utilisez un PNG ou un JPG.",
  "Nothing in this picture would print. Use a logo with dark parts.": "Rien dans cette image ne s’imprimerait. Utilisez un logo avec des parties foncées.",
  "This logo is too detailed to save. Try a simpler picture.": "Ce logo est trop détaillé pour être enregistré. Essayez une image plus simple.",
  "The label logo must be a PNG picture.": "Le logo d’étiquette doit être une image PNG.",
  "The label logo is too big. Use a smaller picture.": "Le logo d’étiquette est trop grand. Utilisez une image plus petite.",
  Identity: "Identité",
  "Service note": "Note de service",
  "Services you offer": "Services proposés",
  "Select at least one service.": "Sélectionnez au moins un service.",
  "Car-hold pricing": "Tarif de blocage de voiture",
  "Pricing mode": "Mode de tarification",
  "Flat fee": "Frais fixe",
  "Flat hold fee (USD)": "Frais fixe de blocage (USD)",
  "Daily hold rate (USD)": "Tarif quotidien de blocage (USD)",
  "Max hold days": "Jours de blocage max.",
  "Enter valid paid hold pricing.":
    "Saisissez un tarif de blocage payant valide.",
  "Freight pickup": "Enlèvement du fret",
  "Offer to collect parcels from your customer's address, and choose how the fee is calculated.":
    "Proposez de récupérer les colis à l’adresse de votre client et choisissez le mode de calcul des frais.",
  "Offer freight pickup": "Proposer l’enlèvement du fret",
  "Pickup pricing model": "Modèle de tarification de l’enlèvement",
  "By distance": "Par distance",
  "By borough": "Par arrondissement",
  "Fee = base fee + per-km rate × driving distance from your address. Leave rates at 0 to offer free pickup.":
    "Frais = frais de base + tarif au km × distance de conduite depuis votre adresse. Laissez les tarifs à 0 pour un enlèvement gratuit.",
  "Pickup origin address": "Adresse de départ de l’enlèvement",
  "Defaults to your business address": "Par défaut, l’adresse de votre entreprise",
  "Base fee (USD)": "Frais de base (USD)",
  "Per km (USD)": "Par km (USD)",
  "Minimum fee (USD)": "Frais minimum (USD)",
  "Max distance (km)": "Distance max (km)",
  "0 = no limit": "0 = aucune limite",
  "Set a flat pickup fee for each New York City borough you serve. Leave blank for boroughs you don't cover.":
    "Définissez un tarif d’enlèvement fixe pour chaque arrondissement de New York que vous desservez. Laissez vide ceux que vous ne couvrez pas.",
  "Set a pickup fee for at least one borough, or turn off freight pickup.":
    "Définissez un tarif d’enlèvement pour au moins un arrondissement, ou désactivez l’enlèvement du fret.",
  "Business approved": "Entreprise approuvée",
  "Business changes requested": "Modifications demandées à l’entreprise",
  "Business verification saved": "Vérification de l’entreprise enregistrée",
  "Bypass platform docs and approve":
    "Contourner les documents plateforme et approuver",
  "(preview only)": "(aperçu uniquement)",
  "Stripe status refreshed": "Statut Stripe actualisé",
  "Complete Stripe verification and required platform documents before approval.":
    "Terminez la vérification Stripe et les documents plateforme requis avant l’approbation.",
  Verification: "Vérification",
  "Verification document emails": "Emails de documents de vérification",
  "Verification document uploaded": "Document de vérification téléversé",
  "Verification documents": "Documents de vérification",
  "Everything required has been verified by Laawol.":
    "Tous les éléments requis ont été vérifiés par Laawol.",
  "Required Laawol service documents are complete.":
    "Les documents de service requis par Laawol sont terminés.",
  "Upload the documents Laawol admins need before approving your business.":
    "Téléversez les documents dont les admins Laawol ont besoin avant d’approuver votre entreprise.",
  "Upload only the service documents Laawol admins need. Stripe collects identity, tax, legal, and bank details.":
    "Téléversez uniquement les documents de service nécessaires aux admins Laawol. Stripe collecte l’identité, les informations fiscales et légales, ainsi que les coordonnées bancaires.",
  "Choose a document first.": "Choisissez d’abord un document.",
  "Documents must be PDF, Word, or image files under 20 MB.":
    "Les documents doivent être des fichiers PDF, Word ou image de moins de 20 Mo.",
  "Admin note:": "Note admin :",
  "Admin request:": "Demande admin :",
  "Choose document": "Choisir un document",
  "Upload document": "Téléverser le document",
  "Ready to approve": "Prêt à approuver",
  "Request changes": "Demander des modifications",
  "Documents still need review": "Des documents doivent encore être vérifiés",
  "Stripe setup or platform documents still need review":
    "La configuration Stripe ou les documents plateforme doivent encore être vérifiés",
  "Every required document is verified or marked not applicable.":
    "Chaque document requis est vérifié ou marqué sans objet.",
  "Stripe and required Laawol service documents are complete.":
    "Stripe et les documents de service requis par Laawol sont terminés.",
  "approval item must be completed before approval.":
    "élément d’approbation doit être terminé avant l’approbation.",
  "approval items must be completed before approval.":
    "éléments d’approbation doivent être terminés avant l’approbation.",
  "document must be verified before approval.":
    "document doit être vérifié avant l’approbation.",
  "documents must be verified before approval.":
    "documents doivent être vérifiés avant l’approbation.",
  "Stripe complete": "Stripe terminé",
  "Stripe blocked": "Stripe bloqué",
  "docs verified": "documents vérifiés",
  "service docs": "documents de service",
  complete: "terminés",
  Required: "Requis",
  "Platform docs": "Documents plateforme",
  "Missing or insufficient permissions.":
    "Autorisations manquantes ou insuffisantes.",
  Missing: "Manquant",
  "Needs review": "À vérifier",
  Verified: "Vérifié",
  Submitted: "Envoyé",
  "Needs Changes": "Modifications requises",
  "Needs changes": "Modifications requises",
  "Not applicable": "Sans objet",
  "Stripe verification": "Vérification Stripe",
  "Identity, legal, tax, and bank details":
    "Identité, informations légales et fiscales, coordonnées bancaires",
  "Action required": "Action requise",
  "Not started": "Non commencé",
  "Stripe setup required": "Configuration Stripe requise",
  "Stripe verification complete": "Vérification Stripe terminée",
  "Stripe action required": "Action Stripe requise",
  "Stripe review pending": "Vérification Stripe en attente",
  "Stripe collects owner identity, business legal/tax information, and bank details so Laawol does not ask for those documents here.":
    "Stripe collecte l’identité du propriétaire, les informations légales/fiscales de l’entreprise et les coordonnées bancaires afin que Laawol ne demande pas ces documents ici.",
  "Stripe has enabled this business for payouts. Laawol only needs to review service-specific documents.":
    "Stripe a activé les versements pour cette entreprise. Laawol doit seulement vérifier les documents propres aux services.",
  "Send the business back to Stripe for identity, tax, legal, or bank updates instead of collecting those files in Laawol.":
    "Renvoyez l’entreprise vers Stripe pour les mises à jour d’identité, fiscales, légales ou bancaires au lieu de collecter ces fichiers dans Laawol.",
  "Stripe is still reviewing this business. Refresh the Stripe status before approving the business.":
    "Stripe vérifie encore cette entreprise. Actualisez le statut Stripe avant d’approuver l’entreprise.",
  "No Stripe account connected yet":
    "Aucun compte Stripe connecté pour le moment",
  "Account:": "Compte :",
  "Stripe requirement due": "exigence Stripe requise",
  "Stripe requirements due": "exigences Stripe requises",
  "pending with Stripe": "en attente chez Stripe",
  "Refresh Stripe status": "Actualiser le statut Stripe",
  "No Laawol service documents required":
    "Aucun document de service Laawol requis",
  "Stripe still handles identity, tax, legal, and bank checks.":
    "Stripe gère toujours les vérifications d’identité, fiscales, légales et bancaires.",
  "The selected services do not require extra Laawol licenses or authority documents.":
    "Les services sélectionnés n’exigent pas de licences ou documents d’autorisation supplémentaires pour Laawol.",
  "The services selected for this business do not require extra Laawol licenses or authority documents.":
    "Les services sélectionnés pour cette entreprise n’exigent pas de licences ou documents d’autorisation supplémentaires pour Laawol.",
  "Send Stripe updates through Stripe. Laawol only needs the current warehouse proof before approval.":
    "Envoyez les mises à jour Stripe via Stripe. Laawol a seulement besoin de la preuve d’entrepôt actuelle avant l’approbation.",
  "Complete Stripe updates in Stripe. Laawol only needs current freight or warehouse authority here.":
    "Terminez les mises à jour Stripe dans Stripe. Ici, Laawol a seulement besoin d’une autorisation de fret ou d’entrepôt actuelle.",
  "Upload a current agreement or freight-forwarder authority.":
    "Téléversez un accord actuel ou une autorisation de transitaire.",
  "Agreement must show current year.":
    "L’accord doit indiquer l’année en cours.",
  "Open document": "Ouvrir le document",
  "Open this shared barrel pool?": "Ouvrir ce baril partagé ?",
  "Roll this pool into business-held matching?":
    "Basculer ce baril vers la mise en relation gérée par l’entreprise ?",
  "Uploaded:": "Téléversé :",
  "No file uploaded yet": "Aucun fichier téléversé pour le moment",
  "Review status": "Statut de vérification",
  "Verify submitted": "Vérifier les documents envoyés",
  "Save checklist": "Enregistrer la liste",
  "Approve business": "Approuver l’entreprise",
  "Verify every required document before approval.":
    "Vérifiez chaque document requis avant l’approbation.",
  "Freight (parcels)": "Fret (colis)",
  "Freight status and settlement are controlled by the verified business workflow. Admins can review and escalate exceptions here.":
    "Le statut et le règlement du fret sont gérés par le processus vérifié de l’entreprise. Les administrateurs peuvent examiner et escalader les exceptions ici.",
  Freight: "Fret",
  "Freight shipments": "Expéditions de fret",
  "Freight shipment updated.": "Expédition de fret mise à jour.",
  "Estimated weight": "Poids estimé",
  "Verified weight": "Poids confirmé",
  "Rate locked at booking": "Tarif fixé lors de la réservation",
  "Final total": "Total final",
  Settlement: "Règlement",
  "Enter verified weight": "Saisir le poids confirmé",
  "Confirm weight and final price": "Confirmer le poids et le prix final",
  "Confirm the parcel weight before fulfillment.": "Confirmez le poids du colis avant l’expédition.",
  "Waiting for customer payment. Fulfillment remains locked.": "En attente du paiement du client. L’expédition reste bloquée.",
  "This shipment was paid with its order, so the whole order is cancelled":
    "Cette expédition a été payée avec sa commande ; toute la commande est donc annulée.",
  "Settlement needs attention. Contact support before fulfillment.": "Le règlement nécessite une intervention. Contactez l’assistance avant l’expédition.",
  "Fulfillment is locked until payment succeeds.":
    "L’expédition est bloquée jusqu’à ce que le paiement aboutisse.",
  "The customer's saved card is charged when you mark this shipment arrived.":
    "La carte enregistrée du client est débitée lorsque vous marquez cette expédition comme arrivée.",
  "Mark it arrived first - the customer's saved card is charged on arrival, and completion unlocks once it settles.":
    "Marquez-la d’abord comme arrivée — la carte enregistrée du client est débitée à l’arrivée, et la clôture se débloque une fois le règlement effectué.",
  "Finish payment": "Terminer le paiement",
  "Card saved": "Carte enregistrée",
  "Due on arrival": "Dû à l’arrivée",
  "Fulfillment is locked until the verified weight is settled.": "L’expédition est bloquée jusqu’au règlement du poids confirmé.",
  "Enter a verified weight greater than zero.": "Saisissez un poids confirmé supérieur à zéro.",
  "Verified weight and final price saved.": "Poids confirmé et prix final enregistrés.",
  "Could not confirm the weight. Try again.": "Impossible de confirmer le poids. Réessayez.",
  "No price change": "Aucun changement de prix",
  "Parcel shipping queue": "File d’expédition des colis",
  "Paid parcel shipments will appear here for fulfillment.":
    "Les expéditions de colis payées apparaîtront ici pour traitement.",
  "Search freight tracking, sender, receiver…":
    "Rechercher par suivi, expéditeur ou destinataire…",
  "No freight shipments yet": "Aucune expédition de fret pour le moment",
  "Configure air or sea rates under Destinations so customers can book freight.":
    "Configurez les tarifs aériens ou maritimes dans Destinations afin que les clients puissent réserver du fret.",
  "No freight shipments match this filter.":
    "Aucune expédition de fret ne correspond à ce filtre.",
  "Air freight": "Fret aérien",
  "Sea freight": "Fret maritime",
  Reserved: "Réservé",
  Succeeded: "Réussi",
  "Air freight per kg (USD)": "Fret aérien par kg (USD)",
  "Sea freight per kg (USD)": "Fret maritime par kg (USD)",
  Weight: "Poids",
  Rate: "Tarif",
  "Set barrel and freight prices for each country you serve.":
    "Définissez les tarifs de barils et de fret pour chaque pays desservi.",
  "Add the countries you ship to and set barrel or freight prices.":
    "Ajoutez les pays desservis et définissez les tarifs de barils ou de fret.",
  "Enter an air or sea freight price per kilogram greater than zero.":
    "Saisissez un tarif de fret aérien ou maritime par kilogramme supérieur à zéro.",
  "Add an air or sea freight price before activating.":
    "Ajoutez un tarif de fret aérien ou maritime avant l’activation.",
  "Government-issued owner ID": "Pièce d’identité officielle du propriétaire",
  "Passport, driver license, state ID, or national ID matching the business owner.":
    "Passeport, permis de conduire, pièce d’identité d’État ou carte nationale correspondant au propriétaire de l’entreprise.",
  "Business registration": "Enregistrement de l’entreprise",
  "State registration, DBA, articles of organization, or equivalent legal registration.":
    "Enregistrement d’État, DBA, statuts de société ou enregistrement légal équivalent.",
  "Tax ID confirmation": "Confirmation d’identifiant fiscal",
  "EIN letter, resale certificate, tax registration, or local equivalent.":
    "Lettre EIN, certificat de revente, enregistrement fiscal ou équivalent local.",
  "Business address proof": "Preuve d’adresse de l’entreprise",
  "Lease, utility bill, bank statement, or official mail for the operating address.":
    "Bail, facture de service public, relevé bancaire ou courrier officiel pour l’adresse d’exploitation.",
  "Payout bank proof": "Preuve du compte bancaire de versement",
  "Voided check, bank letter, or Stripe account ownership proof for payouts.":
    "Chèque annulé, lettre bancaire ou preuve de propriété du compte Stripe pour les versements.",
  "Freight or shipping authority": "Autorisation de fret ou d’expédition",
  "Freight-forwarder license, warehouse agreement, customs broker agreement, or receiving-partner proof.":
    "Licence de transitaire, accord d’entrepôt, accord de courtier en douane ou preuve de partenaire de réception.",
  "Dealer license or sales authorization":
    "Licence de concessionnaire ou autorisation de vente",
  "Dealer license, reseller authorization, auction access proof, or local vehicle sales permit.":
    "Licence de concessionnaire, autorisation de revendeur, preuve d’accès aux enchères ou permis local de vente de véhicules.",
  "Parking facility proof": "Preuve du site de stationnement",
  "Lot lease, property ownership, facility insurance, or written parking authorization.":
    "Bail du terrain, titre de propriété, assurance du site ou autorisation écrite de stationnement.",
  "Transport insurance and authority": "Assurance et autorisation de transport",
  "Commercial auto policy, transporter authority, USDOT/MC registration, or carrier agreement.":
    "Police auto commerciale, autorisation de transporteur, enregistrement USDOT/MC ou accord de transporteur.",
  "Invalid verification document ID": "ID de document de vérification invalide",
  "Invalid verification document status":
    "Statut de document de vérification invalide",
  "Verification documents must be a list":
    "Les documents de vérification doivent être une liste",
  "At least one verification document is required":
    "Au moins un document de vérification est requis",
  "Document storage path does not match the business":
    "Le chemin de stockage du document ne correspond pas à l’entreprise",
  "Document download URL is required":
    "L’URL de téléchargement du document est requise",
  "Document file size is required":
    "La taille du fichier du document est requise",
  "Only operations admins can review business verification documents":
    "Seuls les admins opérations peuvent vérifier les documents d’entreprise",
  "Active inventory value": "Valeur du stock actif",
  "AI advisor + lower fees": "Conseiller IA + frais réduits",
  "Business AI advisor": "Conseiller IA entreprise",
  "Business contact not set": "Coordonnées non définies",
  "Could not generate recommendations.":
    "Impossible de générer les recommandations.",
  "Could not start payment.": "Impossible de démarrer le paiement.",
  Critical: "Critique",
  "Finding:": "Constat :",
  "Generate new recommendations from your latest business data.":
    "Générez de nouvelles recommandations à partir des dernières données de votre entreprise.",
  "Generate recommendations": "Générer les recommandations",
  "Generate your first set of recommendations.":
    "Générez votre première série de recommandations.",
  "Get the AI advisor, deeper analytics, and reduced platform fees as you grow.":
    "Obtenez le conseiller IA, des analyses plus poussées et des frais de plateforme réduits pendant votre croissance.",
  High: "Élevé",
  "Holds and buyers": "Blocages et acheteurs",
  "Included tools": "Outils inclus",
  "Laawol Digital Console": "Console Laawol Digital",
  "Listings, destinations, barrels, purchases, parking, transport, people, and support.":
    "Annonces, destinations, barils, achats, stationnement, transport, personnel et assistance.",
  Low: "Faible",
  Medium: "Moyen",
  "Needs attention": "À traiter",
  "No urgent operational items right now.":
    "Aucun point opérationnel urgent pour le moment.",
  "Open shipments": "Expéditions ouvertes",
  "Operational statuses": "Statuts opérationnels",
  "Owners and staff": "Propriétaires et personnel",
  "Owners and staff linked to": "Propriétaires et personnel liés à",
  "Invite staff": "Inviter du personnel",
  "Invite staff and choose what each person can manage.":
    "Invitez du personnel et choisissez ce que chaque personne peut gérer.",
  "No team members yet": "Aucun membre de l’équipe pour l’instant",
  "Permissions — what this staff member can manage":
    "Permissions : ce que ce membre du personnel peut gérer",
  "team members": "membres de l’équipe",
  "team member": "membre de l’équipe",
  "Payment session started.": "Session de paiement démarrée.",
  "Plan and AI advisor": "Forfait et conseiller IA",
  "Plan and advisor": "Forfait et conseiller",
  Pinned: "Épinglés",
  "Recommendations generated.": "Recommandations générées.",
  Recommendation: "Recommandation",
  "Recommended action:": "Action recommandée :",
  "Requests and replies": "Demandes et réponses",
  "Routes and pricing": "Trajets et tarifs",
  "Shipping queue": "File d’expédition",
  "Stored cars": "Voitures stationnées",
  "Support requests": "Demandes d’assistance",
  "This account is not linked to a business.":
    "Ce compte n’est lié à aucune entreprise.",
  "This business is currently": "Cette entreprise est actuellement",
  "This business is currently changes requested. Complete Stripe setup and any requested profile details while it waits for platform approval.":
    "Des modifications ont été demandées pour cette entreprise. Terminez la configuration Stripe et complétez les informations de profil demandées pendant l’attente de l’approbation de la plateforme.",
  "This business is currently pending. Complete Stripe setup and any requested profile details while it waits for platform approval.":
    "Cette entreprise est en attente. Terminez la configuration Stripe et complétez les informations de profil demandées pendant l’attente de l’approbation de la plateforme.",
  "This business is currently changes requested. Stripe setup is complete. Open Profile to upload the verification documents we still need before it can be approved.":
    "Des modifications ont été demandées pour cette entreprise. La configuration Stripe est terminée. Ouvrez Profil pour téléverser les documents de vérification qu’il nous manque avant l’approbation.",
  "This business is currently pending. Stripe setup is complete. Open Profile to upload the verification documents we still need before it can be approved.":
    "Cette entreprise est en attente. La configuration Stripe est terminée. Ouvrez Profil pour téléverser les documents de vérification qu’il nous manque avant l’approbation.",
  "This business is currently rejected. Stripe setup is complete. Open Profile to upload the verification documents we still need before it can be approved.":
    "Cette entreprise a été refusée. La configuration Stripe est terminée. Ouvrez Profil pour téléverser les documents de vérification qu’il nous manque avant l’approbation.",
  "This business is currently changes requested. Stripe setup and your documents are in, so nothing more is needed from you while it waits for platform approval.":
    "Des modifications ont été demandées pour cette entreprise. La configuration Stripe et vos documents sont enregistrés : vous n’avez plus rien à faire pendant l’attente de l’approbation de la plateforme.",
  "This business is currently pending. Stripe setup and your documents are in, so nothing more is needed from you while it waits for platform approval.":
    "Cette entreprise est en attente. La configuration Stripe et vos documents sont enregistrés : vous n’avez plus rien à faire pendant l’attente de l’approbation de la plateforme.",
  "This business is currently rejected. Stripe setup and your documents are in, so nothing more is needed from you while it waits for platform approval.":
    "Cette entreprise a été refusée. La configuration Stripe et vos documents sont enregistrés : vous n’avez plus rien à faire pendant l’attente de l’approbation de la plateforme.",
  "This business is currently rejected. Complete Stripe setup and any requested profile details while it waits for platform approval.":
    "Cette entreprise a été refusée. Consultez les informations demandées et contactez l’assistance Laawol si vous avez besoin d’aide.",
  "Upgrade to Pro to unlock the advisor.":
    "Passez à Pro pour débloquer le conseiller.",
  "Vehicle moves": "Déplacements de véhicules",
  "Vehicles for sale": "Voitures à vendre",
  Workspace: "Espace de travail",
  "You can review setup data here while it waits for platform approval.":
    "Vous pouvez vérifier les données de configuration ici pendant l’attente d’approbation par la plateforme.",
  "Your included tools": "Vos outils inclus",
  "Your plan, benefits, and AI recommendations for your business.":
    "Votre forfait, vos avantages et les recommandations IA pour votre entreprise.",
  active: "actif",
  approved: "approuvé",
  cancelled: "annulé",
  "changes requested": "modifications demandées",
  closed: "fermé",
  collected_by_business: "encaissé par l’entreprise",
  completed: "terminé",
  inactive: "inactif",
  in_transit: "en transit",
  pending: "en attente",
  refund_pending: "remboursement en attente",
  rejected: "rejeté",
  reserved: "réservé",
  resolved: "résolu",
  sold: "vendu",
  "Businesses & applications": "Entreprises et candidatures",
  "Buyer phone": "Téléphone de l’acheteur",
  "Cancel &amp; refund": "Annuler et rembourser",
  Cancelled: "Annulé",
  "Cancelled — deposit refund queued with the platform.":
    "Annulé : remboursement de l’acompte mis en file côté plateforme.",
  "Car make, model, and year are required.":
    "La marque, le modèle et l’année du véhicule sont requis.",
  "Car purchase": "Achat de voiture",
  "Car purchase status emails": "Emails de statut d’achat de voiture",
  "Car purchases": "Achats de voitures",
  "Cars you list appear in the marketplace once approved.":
    "Les voitures que vous publiez apparaissent dans la marketplace après approbation.",
  "Cars, parking, transport, and shipping support for customers moving between the U.S. and West Africa.":
    "Voitures, stationnement, transport et expédition pour les clients entre les États-Unis et l’Afrique de l’Ouest.",
  "Cars, parking, transport, and shipping support for the road home.":
    "Voitures, stationnement, transport et expédition pour la route vers le pays.",
  "Cars, parking, transport, barrel shipping":
    "Voitures, stationnement, transport, expédition de barils",
  "Changes requested": "Modifications demandées",
  "Choose a business before sending.":
    "Choisissez une entreprise avant d’envoyer.",
  "Choose a business before uploading a logo.":
    "Choisissez une entreprise avant de téléverser un logo.",
  "Choose a business.": "Choisissez une entreprise.",
  "Choose at least one service for this business.":
    "Choisissez au moins un service pour cette entreprise.",
  "Choose business": "Choisir une entreprise",
  "City, state, ZIP": "Ville, État, code postal",
  "Clear filters": "Effacer les filtres",
  "Close account settings": "Fermer les paramètres du compte",
  Closed: "Fermé",
  Code: "Code",
  "Collection note (optional)": "Note d’encaissement (facultatif)",
  Complete: "Terminé",
  Condition: "État",
  "Configure how the console works. Create roles, decide what each one can see and do, and limit them to specific services.":
    "Configurez le fonctionnement de la console. Créez des rôles, décidez ce que chacun peut voir et faire, puis limitez-les à des services précis.",
  Confirm: "Confirmer",
  "Confirm card return for RF-17": "Confirmer le retour de carte pour RF-17",
  Confirmed: "Confirmé",
  "Confirming phone...": "Confirmation du téléphone...",
  "Contact only": "Contact uniquement",
  "Customer no-show": "Client absent",
  "Contact-only support references":
    "Références d’assistance contact uniquement",
  Contacts: "Contacts",
  "Content manager": "Responsable du contenu",
  "Copied!": "Copié !",
  Create: "Créer",
  "Create business": "Créer une entreprise",
  "Create business profile": "Créer le profil d’entreprise",
  "Create profile": "Créer le profil",
  "Create staff": "Créer le personnel",
  "Created from existing marketplace or operations records.":
    "Créé à partir des dossiers existants de marketplace ou d’opérations.",
  "Creating...": "Création...",
  "Customer accounts": "Comptes clients",
  "Customer email": "Email du client",
  "Customer name": "Nom du client",
  "Customer phone": "Téléphone du client",
  Customers: "Clients",
  "Customers and help": "Clients et aide",
  Reviews: "Avis",
  "Ratings and customer feedback": "Évaluations et avis clients",
  "Customer ratings and comments for completed orders appear here.":
    "Les évaluations et commentaires des clients pour les commandes terminées apparaissent ici.",
  "No reviews yet": "Aucun avis pour le moment",
  "Customers can leave a review once you mark their order completed.":
    "Les clients peuvent laisser un avis une fois que vous avez marqué leur commande comme terminée.",
  Published: "Publié",
  Flagged: "Signalé",
  Removed: "Supprimé",
  average: "moyenne",
  reviews: "avis",
  review: "avis",
  flags: "signalements",
  flag: "signalement",
  "Flagged reviews": "Avis signalés",
  Dismiss: "Ignorer",
  "Remove review": "Supprimer l'avis",
  "Review removed": "Avis supprimé",
  "Flag dismissed": "Signalement ignoré",
  Days: "Jours",
  Deactivate: "Désactiver",
  "Default barrel price (USD)": "Prix de baril par défaut (USD)",
  "Default barrel pricing & destinations":
    "Prix de baril et destinations par défaut",
  Delete: "Supprimer",
  "Delete role": "Supprimer le rôle",
  "Deleting...": "Suppression...",
  Delivery: "Livraison",
  "Barrel delivery days must be positive whole numbers, with max greater than or equal to min.":
    "Les jours de livraison pour le baril doivent être des nombres entiers positifs, avec un maximum supérieur ou égal au minimum.",
  "Air freight delivery days must be positive whole numbers, with max greater than or equal to min.":
    "Les jours de livraison pour le fret aérien doivent être des nombres entiers positifs, avec un maximum supérieur ou égal au minimum.",
  "Sea freight delivery days must be positive whole numbers, with max greater than or equal to min.":
    "Les jours de livraison pour le fret maritime doivent être des nombres entiers positifs, avec un maximum supérieur ou égal au minimum.",
  "Delivery estimate": "Estimation de livraison",
  "Delivery max (days)": "Livraison max (jours)",
  "Delivery min (days)": "Livraison min (jours)",
  Delivered: "Livré",
  Deposit: "Acompte",
  "Describe the request, what the customer needs, and any deadline.":
    "Décrivez la demande, le besoin du client et toute échéance.",
  "Describe the vehicle, history, condition, extras…":
    "Décrivez le véhicule, l’historique, l’état, les options…",
  Description: "Description",
  "Destination activated.": "Destination activée.",
  "Destination business or country ID is missing.":
    "L’ID de l’entreprise ou du pays de destination est manquant.",
  "Destination countries": "Pays de destination",
  "Destination country seed complete":
    "Initialisation des pays de destination terminée",
  "Destination deactivated.": "Destination désactivée.",
  "Destination details": "Détails de destination",
  "Destination setup needed": "Configuration de destination requise",
  "Destination saved.": "Destination enregistrée.",
  "Destination updated": "Destination mise à jour",
  Details: "Détails",
  Disabled: "Désactivé",
  "Dismiss account settings": "Fermer les paramètres du compte",
  Down: "Descendre",
  Drivetrain: "Transmission motrice",
  Draft: "Brouillon",
  "Drop-off": "Dépôt",
  "Dry run": "Simulation",
  "Edit public site copy and curate the small approved set of businesses shown on the marketing homepage.":
    "Modifiez le contenu du site public et sélectionnez le petit groupe d’entreprises approuvées affichées sur l’accueil marketing.",
  "Email not verified": "Email non vérifié",
  Ended: "Terminé",
  "Enter a barrel shipping price greater than zero.":
    "Saisissez un prix d’expédition de baril supérieur à zéro.",
  "Enter a barrel shipping price of zero or more.":
    "Saisissez un prix d’expédition de baril de zéro ou plus.",
  "Enter a phone number first.": "Saisissez d’abord un numéro de téléphone.",
  "Enter a request message.": "Saisissez un message de demande.",
  "Enter a request subject.": "Saisissez un sujet de demande.",
  "Enter a title or make and model.":
    "Saisissez un titre ou une marque et un modèle.",
  "Enter a valid min/max delivery day range.":
    "Saisissez une plage de jours de livraison min/max valide.",
  "Enter a valid price.": "Saisissez un prix valide.",
  "Enter both min and max barrel delivery days, or leave both empty.":
    "Saisissez les jours minimum et maximum pour le baril, ou laissez les deux champs vides.",
  "Enter both min and max air freight delivery days, or leave both empty.":
    "Saisissez les jours minimum et maximum pour le fret aérien, ou laissez les deux champs vides.",
  "Enter both min and max sea freight delivery days, or leave both empty.":
    "Saisissez les jours minimum et maximum pour le fret maritime, ou laissez les deux champs vides.",
  "Every queue is clear. Browse a business workspace to review activity.":
    "Toutes les files sont vides. Ouvrez un espace entreprise pour examiner l’activité.",
  "Every service request across all businesses, in one place. Pick a service to focus, or browse them all.":
    "Toutes les demandes de service de toutes les entreprises, au même endroit. Choisissez un service à examiner ou parcourez-les tous.",
  Expired: "Expiré",
  "Explicit car IDs": "IDs de voitures explicites",
  "Extension approved.": "Prolongation approuvée.",
  "Extension rejected.": "Prolongation rejetée.",
  Exterior: "Extérieur",
  "Exterior color": "Couleur extérieure",
  "Featured business published": "Entreprise mise en avant publiée",
  "Featured business removed": "Entreprise mise en avant supprimée",
  "Featured business updated": "Entreprise mise en avant mise à jour",
  "Featured order updated": "Ordre de mise en avant mis à jour",
  Features: "Équipements",
  Fee: "Frais",
  Filtered: "Filtré",
  "Finance manager": "Responsable finance",
  "Finance queue": "File finance",
  "Find country": "Trouver un pays",
  "Find destination": "Trouver une destination",
  "Firebase Auth user listing is unavailable. Showing profile and activity records.":
    "La liste des utilisateurs Firebase Auth est indisponible. Affichage des profils et dossiers d’activité.",
  "Firebase SMS confirms this phone on the signed-in admin account.":
    "Firebase SMS confirme ce téléphone sur le compte admin connecté.",
  Forfeited: "Confisqué",
  Forfeiture: "Confiscation",
  Fuel: "Carburant",
  "Fuel type": "Type de carburant",
  Full: "Complet",
  "Global contacts": "Contacts globaux",
  Halted: "Arrêté",
  "Hero eyebrow": "Surtitre du héros",
  "Hide details": "Masquer les détails",
  "Hold date reached — mark this vehicle sold, or mark the customer as a no-show.":
    "Date de blocage atteinte : marquez ce véhicule vendu ou marquez le client absent.",
  "Hold marked sold.": "Blocage marqué vendu.",
  "Hold pricing": "Prix de blocage",
  "Hold review required": "Vérification du blocage requise",
  "Holds, viewings, and buyers appear here as customers reserve your cars.":
    "Les blocages, visites et acheteurs apparaissent ici lorsque les clients réservent vos voitures.",
  "In progress": "En cours",
  "In review": "En examen",
  "Inferred from operational records": "Déduit des dossiers opérationnels",
  Interior: "Intérieur",
  "Interior color": "Couleur intérieure",
  "Internal platform branding": "Image de marque interne de la plateforme",
  "Invalid email or password.": "Email ou mot de passe invalide.",
  "Ledger rows": "Lignes du registre",
  "Legacy business name": "Ancien nom d’entreprise",
  "Legacy car backfill applied": "Rattrapage des anciennes voitures appliqué",
  "Legacy car backfill dry run complete":
    "Simulation du rattrapage des anciennes voitures terminée",
  "Legacy car listing backfill":
    "Rattrapage des anciennes annonces de voitures",
  "Limited to services": "Limité aux services",
  "Listing sale state": "État de vente de l’annonce",
  "Listings by business": "Annonces par entreprise",
  "Loading...": "Chargement...",
  "Make and model": "Marque et modèle",
  Manage: "Gérer",
  "Manage platform administrators and global customer support. Business-linked people and records live under Businesses.":
    "Gérez les administrateurs de la plateforme et l’assistance client globale. Les personnes et dossiers liés à une entreprise se trouvent sous Entreprises.",
  "Manage destinations": "Gérer les destinations",
  "Marketplace filters": "Filtres marketplace",
  "Marketplace listing": "Annonce marketplace",
  "Marketplace manager": "Responsable marketplace",
  "Mark customer no-show": "Marquer le client absent",
  "Mark hold sold": "Marquer le blocage vendu",
  "Marked no-show.": "Marqué absent.",
  "Message sent": "Message envoyé",
  Mileage: "Kilométrage",
  "Needs your attention": "Requiert votre attention",
  Network: "Réseau",
  "Network health": "Santé du réseau",
  "New business application emails":
    "Emails de nouvelle candidature d’entreprise",
  "New role": "Nouveau rôle",
  "No barrel shipments yet": "Aucune expédition de baril pour le moment",
  "No shared barrel pools yet": "Aucun baril partagé pour le moment",
  "No shared barrel pools match this filter.":
    "Aucun baril partagé ne correspond à ce filtre.",
  "No business destination rows are loaded. Use Production tools to seed destinations for a business.":
    "Aucune ligne de destination d’entreprise n’est chargée. Utilisez les outils de production pour initialiser les destinations d’une entreprise.",
  "No business people assigned yet.":
    "Aucune personne d’entreprise affectée pour le moment.",
  "No business profiles are currently loaded.":
    "Aucun profil d’entreprise n’est actuellement chargé.",
  "No business support requests have been sent yet.":
    "Aucune demande d’assistance entreprise n’a encore été envoyée.",
  "No businesses loaded": "Aucune entreprise chargée",
  "No businesses match this search.":
    "Aucune entreprise ne correspond à cette recherche.",
  "No car listings are currently loaded.":
    "Aucune annonce de voiture n’est actuellement chargée.",
  "No contact-only references match this search.":
    "Aucune référence contact uniquement ne correspond à cette recherche.",
  "No customer accounts match this search.":
    "Aucun compte client ne correspond à cette recherche.",
  "No customer contact": "Aucun contact client",
  "No default destinations yet.":
    "Aucune destination par défaut pour le moment.",
  "No delivery estimate": "Aucune estimation de livraison",
  "No destinations match this search.":
    "Aucune destination ne correspond à cette recherche.",
  "No email": "Aucun email",
  "No finance records are loaded yet.":
    "Aucun dossier financier n’est encore chargé.",
  "No finance rows match the current filters.":
    "Aucune ligne finance ne correspond aux filtres actuels.",
  "No legacy shipment pricing rows are loaded. Destination country coverage is shown on the right.":
    "Aucune ancienne ligne de prix d’expédition n’est chargée. La couverture des pays de destination est affichée à droite.",
  "No listings from this business match the current filters.":
    "Aucune annonce de cette entreprise ne correspond aux filtres actuels.",
  "No listings match the current marketplace filters.":
    "Aucune annonce ne correspond aux filtres marketplace actuels.",
  "No open approvals, shipments, or purchases are currently loaded.":
    "Aucune approbation, expédition ou achat ouvert n’est actuellement chargé.",
  "No owner assigned": "Aucun propriétaire affecté",
  "No phone": "Aucun téléphone",
  "No photo": "Aucune photo",
  "No platform administrators match this search.":
    "Aucun administrateur de plateforme ne correspond à cette recherche.",
  "No public featured businesses have been approved yet.":
    "Aucune entreprise publique mise en avant n’a encore été approuvée.",
  "No records": "Aucun dossier",
  "No records match the current filters.":
    "Aucun dossier ne correspond aux filtres actuels.",
  "No records yet": "Aucun dossier pour le moment",
  "No related business records are currently loaded.":
    "Aucun dossier d’entreprise associé n’est actuellement chargé.",
  "No sections match this filter.": "Aucune section ne correspond à ce filtre.",
  "No service records are currently loaded.":
    "Aucun dossier de service n’est actuellement chargé.",
  "No show": "Absent",
  "No staff assigned.": "Aucun membre du personnel affecté.",
  "No-show": "Absence",
  None: "Aucun",
  "Not confirmed": "Non confirmé",
  "Not required": "Non requis",
  "Not requested": "Non demandé",
  "Note for customers (optional)": "Note pour les clients (facultatif)",
  "Notification preferences saved": "Préférences de notification enregistrées",
  "Notifications & email preferences": "Notifications et préférences email",
  "Notification delivery audit": "Audit des notifications envoyées",
  "Track queued, sent, failed, and provider setup states for email and SMS notifications. Retry only after the matching provider is connected.":
    "Suivez les notifications email et SMS en file, envoyées, échouées et en attente de configuration fournisseur. Réessayez seulement après avoir connecté le fournisseur correspondant.",
  "Delivery audit could not load":
    "Impossible de charger l’audit des notifications",
  "Search deliveries": "Rechercher les envois",
  "Action needed": "Action requise",
  Queued: "En file",
  Processing: "En cours",
  Sent: "Envoyé",
  Failed: "Échec",
  "Provider setup": "Configuration fournisseur",
  "No recipient": "Aucun destinataire",
  "Opted out": "Désabonné",
  Channel: "Canal",
  Provider: "Fournisseur",
  Recipient: "Destinataire",
  "Provider status": "Statut fournisseur",
  Event: "Événement",
  General: "Général",
  "Retry delivery": "Réessayer l’envoi",
  "Delivery retry queued": "Nouvelle tentative mise en file",
  "No delivery records yet": "Aucun envoi enregistré pour le moment",
  "No delivery records match this search.":
    "Aucun envoi ne correspond à cette recherche.",
  "Loading delivery records…": "Chargement des envois…",
  Notification: "Notification",
  "Support case update": "Mise à jour du dossier d’assistance",
  "A support case needs attention.":
    "Un dossier d’assistance nécessite une action.",
  "Support case needs more information":
    "Le dossier d’assistance nécessite plus d’informations",
  "Support case resolved": "Dossier d’assistance résolu",
  "Support case reopened": "Dossier d’assistance rouvert",
  "Your support case was resolved.": "Votre dossier d’assistance a été résolu.",
  "A support case was reopened.": "Un dossier d’assistance a été rouvert.",
  "SMTP authentication failed": "Échec de l’authentification SMTP",
  "Shipment update": "Mise à jour d’expédition",
  "Your barrel shipment changed status.":
    "Le statut de votre expédition de baril a changé.",
  "SMS sender provider is not connected.":
    "Le fournisseur d’envoi SMS n’est pas connecté.",
  "Account approved": "Compte approuvé",
  "Your business is approved.": "Votre entreprise est approuvée.",
  "Notify admins of new applications":
    "Notifier les admins des nouvelles candidatures",
  "Email sender provider": "Fournisseur d’envoi email",
  "No email sender connected": "Aucun expéditeur email connecté",
  "Firebase Trigger Email extension": "Extension Firebase Trigger Email",
  "Use the Firebase provider only after the extension is installed and configured.":
    "Utilisez le fournisseur Firebase seulement après l’installation et la configuration de l’extension.",
  "Ready to test": "Prêt à tester",
  "Setup needed": "Configuration requise",
  "Email provider": "Fournisseur email",
  "Firebase Trigger Email must be installed with the Firestore collection set to mail and valid SMTP credentials.":
    "Firebase Trigger Email doit être installé avec la collection Firestore définie sur mail et des identifiants SMTP valides.",
  "Open Firebase Extensions": "Ouvrir Firebase Extensions",
  "Setup guide": "Guide de configuration",
  "Email test queued": "Test email mis en file",
  "Send email test": "Envoyer un test email",
  "SMS provider": "Fournisseur SMS",
  "A Firestore SMS worker must process smsMessages records and write delivery status back to each record.":
    "Un worker SMS Firestore doit traiter les enregistrements smsMessages et écrire le statut de livraison sur chaque enregistrement.",
  "SMS test queued": "Test SMS mis en file",
  "Send SMS test": "Envoyer un test SMS",
  "Push to your phone": "Notification sur votre téléphone",
  "Sends a test notification to every phone signed in to your account in the Laawol app.": "Envoie une notification de test à chaque téléphone connecté à votre compte dans l’application Laawol.",
  "Send a test push": "Envoyer une notification de test",
  "Test business": "Entreprise de test",
  "Test": "Test",
  "Left out of reports": "Exclue des rapports",
  "Counted in reports": "Comptée dans les rapports",
  "No longer marked as test": "N’est plus marqué comme test",
  "Marked as test": "Marqué comme test",
  "Count in reports": "Compter dans les rapports",
  "Mark as test": "Marquer comme test",
  "Test account": "Compte de test",
  "Test push sent to your phone": "Notification de test envoyée à votre téléphone",
  "No phone is signed in to your account with notifications on. Open the Laawol app on your phone, sign in, and allow notifications.": "Aucun téléphone n’est connecté à votre compte avec les notifications activées. Ouvrez l’application Laawol sur votre téléphone, connectez-vous et autorisez les notifications.",
  "Google refused the push for every phone on your account. Open the Laawol app on your phone again to refresh it.": "Google a refusé la notification pour tous les téléphones de votre compte. Rouvrez l’application Laawol sur votre téléphone pour l’actualiser.",
  "Laawol Digital test notification": "Notification de test Laawol Digital",
  "This confirms your notification provider is connected.":
    "Cela confirme que votre fournisseur de notifications est connecté.",
  "Connect the Firebase Trigger Email provider before testing.":
    "Connectez le fournisseur Firebase Trigger Email avant de tester.",
  "Connect the Firestore SMS queue provider before testing.":
    "Connectez le fournisseur de file SMS Firestore avant de tester.",
  "Choose email or SMS for the notification test":
    "Choisissez email ou SMS pour le test de notification",
  "Choose email or SMS for the notification test.":
    "Choisissez email ou SMS pour le test de notification.",
  "Your admin account needs a valid email before testing email.":
    "Votre compte admin doit avoir un email valide avant de tester l’email.",
  "Your admin account needs a phone number before testing SMS.":
    "Votre compte admin doit avoir un numéro de téléphone avant de tester le SMS.",
  "The notification test could not be queued.":
    "Le test de notification n’a pas pu être mis en file.",
  "Email delivery queue": "File d’envoi email",
  "Queues email through the Firebase mail collection.":
    "Met en file les emails via la collection Firebase mail.",
  "Email notifications": "Notifications par email",
  "Records email deliveries; provider selection controls actual sending.":
    "Enregistre les livraisons email; le choix du fournisseur contrôle l’envoi réel.",
  Open: "Ouvert",
  "Open pooled barrels, approve joiners, and seal full barrels into tracked shipments.":
    "Ouvrez des barils groupés, approuvez les participants et scellez les barils complets en expéditions suivies.",
  "Open account settings": "Ouvrir les paramètres du compte",
  "Open application": "Ouvrir la candidature",
  "Open by status": "Ouverts par statut",
  "Open console": "Ouvrir la console",
  "Open purchase": "Ouvrir l’achat",
  "Open shipment": "Ouvrir l’expédition",
  "Opening admin console...": "Ouverture de la console admin...",
  "Operations manager": "Responsable opérations",
  Optional: "Facultatif",
  "Optional old display name": "Ancien nom public facultatif",
  Overview: "Vue d’ensemble",
  "Owner email": "Email du propriétaire",
  "Owner name": "Nom du propriétaire",
  "Owner name is required.": "Le nom du propriétaire est requis.",
  "Owner phone": "Téléphone du propriétaire",
  Owners: "Propriétaires",
  "Paid hold": "Blocage payé",
  "Paid holds": "Blocages payés",
  Paid: "Payé",
  Parked: "Stationné",
  "Parked car": "Voiture stationnée",
  "Parking date": "Date de stationnement",
  "Parking record created.": "Dossier de stationnement créé.",
  "Parking record updated.": "Dossier de stationnement mis à jour.",
  "Parking status updated.": "Statut de stationnement mis à jour.",
  "Partner workspaces": "Espaces partenaires",
  Payments: "Paiements",
  "Pending amount": "Montant en attente",
  "Pending document review": "Vérification des documents en attente",
  "Pending payment": "Paiement en attente",
  "Pending purchases": "Achats en attente",
  "Pending refund amount": "Montant de remboursement en attente",
  "Pending refunds": "Remboursements en attente",
  "awaiting payout": "en attente de versement",
  "card return": "retour de carte",
  "Pending seal": "En attente de scellement",
  "People & access": "Équipe et accès",
  "Per day": "Par jour",
  "Partially filled": "Partiellement rempli",
  "Phone confirmation": "Confirmation du téléphone",
  "Phone confirmed": "Téléphone confirmé",
  "Phone verification code sent": "Code de vérification téléphone envoyé",
  "Photo URL": "URL de la photo",
  "Pick a partner to manage its people, listings, services, payments, and support history in one place.":
    "Choisissez un partenaire pour gérer son équipe, ses annonces, ses services, ses paiements et son historique d’assistance au même endroit.",
  "Pick-up": "Collecte",
  "Pickup address": "Adresse de collecte",
  "Pickup borough": "Arrondissement de collecte",
  "Pickup fee": "Frais de collecte",
  "Pickup fee ($)": "Frais de collecte ($)",
  "Includes the pickup fee": "Comprend les frais de collecte",
  "Pickup time": "Heure de collecte",
  "Platform Administrator": "Administrateur de plateforme",
  "Platform admins": "Administrateurs plateforme",
  "Platform manager": "Responsable plateforme",
  "Platform manager created": "Responsable plateforme créé",
  "Platform name": "Nom de la plateforme",
  "Push notifications": "Notifications push",
  "Preview Administrator": "Aperçu administrateur",
  "Preview data": "Données d’aperçu",
  "Price is negotiable": "Prix négociable",
  "Price per barrel (USD)": "Prix par baril (USD)",
  "Pricing &amp; status": "Prix et statut",
  "Pricing is pending review for this shipment.":
    "Le prix de cette expédition est en attente d’examen.",
  "Pricing rows": "Lignes de prix",
  "Primary CTA href": "Lien du CTA principal",
  "Primary CTA label": "Libellé du CTA principal",
  Priority: "Priorité",
  "Production console for platform administrators.":
    "Console de production pour les administrateurs de plateforme.",
  "Production setup tools": "Outils de configuration production",
  "Production tools": "Outils production",
  "Profile only": "Profil uniquement",
  "Profile photo": "Photo de profil",
  "Profile photo uploaded": "Photo de profil téléversée",
  "Profile updated": "Profil mis à jour",
  "Ready to review": "Prêt à examiner",
  "Ready for pickup": "Prêt à récupérer",
  Receiver: "Destinataire",
  "Receiver name": "Nom du destinataire",
  "Receiver phone": "Téléphone du destinataire",
  "Recent activity": "Activité récente",
  "Recent business support requests":
    "Demandes récentes d’assistance entreprise",
  Record: "Dossier",
  Records: "Dossiers",
  Refresh: "Actualiser",
  "Refresh Auth": "Actualiser Auth",
  "Refund decision emails": "Emails de décision de remboursement",
  "Refund pending": "Remboursement en attente",
  Refunded: "Remboursé",
  "Related:": "Associé :",
  "Remove to customer": "Retourner au client",
  "Reply to support requests": "Répondre aux demandes d’assistance",
  Requested: "Demandé",
  "All pool statuses": "Tous les statuts de baril partagé",
  "Add an active barrel destination with a price before starting a shared pool.":
    "Ajoutez une destination de baril active avec un prix avant d’ouvrir un baril partagé.",
  "Adjusted total shares cannot be below reserved shares.":
    "Le total ajusté ne peut pas être inférieur aux parts réservées.",
  "Adjusted total shares must be between 2 and 4.":
    "Le total ajusté des parts doit être entre 2 et 4.",
  "Adjust inspected shares": "Ajuster les parts inspectées",
  "Adjust shares": "Ajuster les parts",
  Air: "Aérien",
  Approve: "Approuver",
  "Approval mode": "Mode d’approbation",
  "Auto approve": "Approbation automatique",
  "Business-held": "Géré par l’entreprise",
  "Business earnings": "Revenus entreprise",
  "Business payout": "Versement entreprise",
  "A Stripe payout account is connected. Stripe may still be checking the bank account or requesting more details before payouts can start.":
    "Un compte de versement Stripe est connecté. Stripe peut encore vérifier le compte bancaire ou demander plus de détails avant d’activer les versements.",
  "Checking status...": "Vérification du statut...",
  "Charges not verified": "Paiements non vérifiés",
  "Charges verified": "Paiements vérifiés",
  "Choose a shared barrel pool.": "Choisissez un baril partagé.",
  "Choose a future matching deadline.":
    "Choisissez une date limite de mise en relation future.",
  "Choose a destination.": "Choisissez une destination.",
  "Contents note": "Note sur le contenu",
  "Current shares": "Parts actuelles",
  "Customer drop-off": "Dépôt client",
  "Customer-posted, drop-off, and business-held consolidation pools will appear here.":
    "Les regroupements publiés par les clients, déposés ou gérés par l’entreprise apparaîtront ici.",
  "Drop-off pools need 1 reserved share and at least 1 open share.":
    "Les barils déposés nécessitent 1 part réservée et au moins 1 part ouverte.",
  "Enter at least 1 max joiner.": "Saisissez au moins 1 participant maximum.",
  "Explain measured capacity or packing mismatch":
    "Expliquez la capacité mesurée ou l’écart de chargement",
  "Inspected total shares": "Total des parts inspectées",
  "Inspection note": "Note d’inspection",
  "Inspection note is required.": "La note d’inspection est requise.",
  "Inspection note:": "Note d’inspection :",
  "Joiner accepted.": "Participant accepté.",
  "Joiner rejected.": "Participant rejeté.",
  "Join deadline": "Date limite d’inscription",
  "Last inspection": "Dernière inspection",
  "Manual approval": "Approbation manuelle",
  "Max joiners": "Participants max.",
  "Open pool": "Ouvrir le baril",
  "Optional packing note": "Note de colis facultative",
  "Only active shared barrel pools can be adjusted.":
    "Seuls les barils partagés actifs peuvent être ajustés.",
  "Pool capacity adjusted.": "Capacité du baril ajustée.",
  "Pool cancelled.": "Baril partagé annulé.",
  "Pool is required.": "Le baril partagé est requis.",
  "Pool origin": "Origine du baril",
  "Register with Stripe so Laawol can verify the business and send payouts securely.":
    "Inscrivez-vous avec Stripe afin que Laawol puisse vérifier l’entreprise et envoyer les versements en toute sécurité.",
  "Start Stripe registration": "Démarrer l’inscription Stripe",
  "Connected, pending verification": "Connecté, vérification en attente",
  "Continue in Stripe": "Continuer dans Stripe",
  "Continue Stripe setup": "Continuer la configuration Stripe",
  "Set up Stripe to continue": "Configurer Stripe pour continuer",
  "Finish Stripe setup to continue":
    "Terminer la configuration Stripe pour continuer",
  "Before your business can be approved for paid services, create your secure Stripe account for identity, tax, legal, and bank verification.":
    "Avant que votre entreprise puisse être approuvée pour les services payants, créez votre compte Stripe sécurisé pour la vérification d’identité, fiscale, légale et bancaire.",
  "Your Stripe account exists, but Stripe still needs verification details before Laawol can approve payouts or send customer payments to your business.":
    "Votre compte Stripe existe, mais Stripe a encore besoin d’informations de vérification avant que Laawol puisse approuver les versements ou envoyer les paiements clients à votre entreprise.",
  "Required first step": "Première étape obligatoire",
  "Opening Stripe...": "Ouverture de Stripe...",
  "Stripe setup help": "Aide à la configuration Stripe",
  "Complete Stripe setup and any requested profile details while it waits for platform approval.":
    "Terminez la configuration Stripe et les détails de profil demandés pendant l’attente de l’approbation de la plateforme.",
  "Stuck with Stripe setup?": "Bloqué dans la configuration Stripe ?",
  "Use Continue in Stripe to finish identity, tax, legal, and bank questions. Return here and refresh the status after submitting.":
    "Utilisez Continuer dans Stripe pour terminer les questions d’identité, fiscales, légales et bancaires. Revenez ici et actualisez le statut après l’envoi.",
  "Stripe help center": "Centre d’aide Stripe",
  "Contact Laawol support": "Contacter l’assistance Laawol",
  "Do not upload identity, tax, legal, or bank files to Laawol. Stripe must collect those details in its secure onboarding flow.":
    "Ne téléversez pas de fichiers d’identité, fiscaux, légaux ou bancaires dans Laawol. Stripe doit collecter ces informations dans son parcours d’inscription sécurisé.",
  "Could not refresh payout status.":
    "Impossible d’actualiser le statut des versements.",
  "Could not refresh Stripe payout status. Open Stripe setup again or contact Laawol support.":
    "Impossible d’actualiser le statut de versement Stripe. Ouvrez à nouveau la configuration Stripe ou contactez l’assistance Laawol.",
  "Could not start Stripe onboarding.":
    "Impossible de démarrer l’inscription Stripe.",
  "All business commissions saved":
    "Commissions de toutes les entreprises enregistrées",
  "Business overrides are used before the default platform transaction fee.":
    "Les réglages par entreprise sont appliqués avant les frais de transaction plateforme par défaut.",
  "Commission (%)": "Commission (%)",
  "Enter a platform fee greater than 0 and less than 100.":
    "Saisissez des frais de plateforme supérieurs à 0 et inférieurs à 100.",
  "Gross received": "Montant brut reçu",
  "Recipient name": "Nom du destinataire",
  "Refresh status": "Actualiser le statut",
  "Reserved shares": "Parts réservées",
  "Reserved shares must leave at least 1 share open.":
    "Les parts réservées doivent laisser au moins 1 part ouverte.",
  "Pool sealed into a shipment.": "Baril scellé en expédition.",
  "Platform fee": "Frais plateforme",
  "Platform fee (%)": "Frais plateforme (%)",
  "Platform fee saved": "Frais plateforme enregistrés",
  "Custom rate for your business": "Tarif personnalisé pour votre entreprise",
  "May vary by service on our default rate.":
    "Peut varier selon le service, sur notre tarif par défaut.",
  "Who pays Stripe's processing fee": "Qui paie les frais de traitement Stripe",
  "Your account is set to pay Stripe's processing fee directly, but this only takes effect once your Stripe payout setup is complete - until then, payments still use the default (Laawol pays Stripe's fee).":
    "Votre compte est configuré pour payer directement les frais de " +
    "traitement Stripe, mais cela ne prend effet qu’une fois votre " +
    "configuration des versements Stripe terminée - en attendant, les " +
    "paiements utilisent toujours le mode par défaut (Laawol paie les " +
    "frais Stripe).",
  "Platform fees": "Frais plateforme",
  "Platform transaction fee": "Frais de transaction plateforme",
  "Use default for selected": "Utiliser la valeur par défaut pour la sélection",
  "Paid transactions": "Transactions payées",
  "Payout setup required": "Configuration des versements requise",
  Payouts: "Versements",
  "Payouts enabled": "Versements activés",
  "Pending payments": "Paiements en attente",
  "Pending transactions": "Transactions en attente",
  "Sender, receiver, and receiver phone are required for drop-off pools.":
    "L’expéditeur, le destinataire et le téléphone du destinataire sont requis pour les dépôts client.",
  Service: "Service",
  "Sender name": "Nom de l’expéditeur",
  "Save adjustment": "Enregistrer l’ajustement",
  "Seal pool": "Sceller le baril",
  "Seal underfilled": "Sceller partiellement",
  Sealed: "Scellé",
  Sea: "Maritime",
  "Ship mode": "Mode d’expédition",
  "Shared barrel pool opened.": "Baril partagé ouvert.",
  "Start pool": "Ouvrir un baril",
  "Start shared barrel pool": "Ouvrir un baril partagé",
  "Total shares": "Nombre total de parts",
  "Total shares must be between 2 and 4.":
    "Le nombre total de parts doit être entre 2 et 4.",
  Underfilled: "Partiellement rempli",
  "Underfilled pool sealed into a shipment.":
    "Baril partiellement rempli scellé en expédition.",
  "Update total shares only after physical inspection. The total cannot be lower than already reserved shares.":
    "Ajustez le nombre total de parts seulement après inspection physique. Le total ne peut pas être inférieur aux parts déjà réservées.",
  "Stripe did not return an onboarding link.":
    "Stripe n’a pas renvoyé de lien d’inscription.",
  "Working...": "Traitement...",
  "2 halves": "2 moitiés",
  "3 shares": "3 parts",
  "4 quarters": "4 quarts",
  "Require at least one service": "Exiger au moins un service",
  "Require business address": "Exiger l’adresse de l’entreprise",
  "Require business documents": "Exiger les documents de l’entreprise",
  "Require phone number": "Exiger le numéro de téléphone",
  "Review business": "Examiner l’entreprise",
  "Review each business first, then inspect and control the listings that business published.":
    "Examinez d’abord chaque entreprise, puis inspectez et contrôlez les annonces qu’elle a publiées.",
  "Review note": "Note d’examen",
  Reviewed: "Examiné",
  "Role name": "Nom du rôle",
  Roles: "Rôles",
  "Roles & configuration": "Rôles et configuration",
  "Roles & permissions": "Rôles et permissions",
  "Roles & permissions saved": "Rôles et permissions enregistrés",
  "Run a dry run or enter explicit car IDs before applying.":
    "Lancez une simulation ou saisissez des IDs de voitures explicites avant d’appliquer.",
  "Run setup utilities that already exist in the Firebase backend.":
    "Lancez les utilitaires de configuration déjà présents dans le backend Firebase.",
  "Running...": "Exécution...",
  "Sales contact": "Contact vente",
  Saved: "Enregistré",
  "Saving profile...": "Enregistrement du profil...",
  "Saving...": "Enregistrement...",
  "Schedule a vehicle transport to get started.":
    "Planifiez un transport de véhicule pour commencer.",
  "Schedule and track car transport for your customers.":
    "Planifiez et suivez le transport de voitures pour vos clients.",
  Scheduled: "Planifié",
  "Search businesses": "Rechercher des entreprises",
  "Search to narrow the list.": "Recherchez pour réduire la liste.",
  "Search customer, business, phone, tracking, status":
    "Rechercher client, entreprise, téléphone, suivi, statut",
  "Search records": "Rechercher des dossiers",
  "Search title, VIN, stock, make, contact":
    "Rechercher titre, VIN, stock, marque, contact",
  "Search users": "Rechercher des utilisateurs",
  "Secondary CTA href": "Lien du CTA secondaire",
  "Secondary CTA label": "Libellé du CTA secondaire",
  "Seed selected business destinations":
    "Initialiser les destinations de l’entreprise sélectionnée",
  "Set up destinations": "Configurer les destinations",
  "Select a business first.": "Sélectionnez d’abord une entreprise.",
  "Select a business to open its workspace.":
    "Sélectionnez une entreprise pour ouvrir son espace.",
  "Select a destination country.": "Sélectionnez un pays de destination.",
  "Select a supported country.": "Sélectionnez un pays pris en charge.",
  "Select at least one business.": "Sélectionnez au moins une entreprise.",
  "Select at least one listing.": "Sélectionnez au moins une annonce.",
  "Select body type": "Sélectionner le type de carrosserie",
  "Select drivetrain": "Sélectionner la transmission motrice",
  "Select fuel type": "Sélectionner le carburant",
  "Select transmission": "Sélectionner la transmission",
  "Send a code and enter it before confirming.":
    "Envoyez un code et saisissez-le avant de confirmer.",
  "Send code": "Envoyer le code",
  Sender: "Expéditeur",
  "Sender address": "Adresse de l’expéditeur",
  "Sender email": "Email de l’expéditeur",
  "Sender phone": "Téléphone de l’expéditeur",
  "Sending phone code...": "Envoi du code téléphone...",
  "Service load": "Charge de service",
  "Service operations": "Opérations de service",
  "Service types": "Types de service",
  "Set a price per country so customers can ship barrels there.":
    "Définissez un prix par pays afin que les clients puissent y envoyer des barils.",
  "Select results": "Sélectionner les résultats",
  "Set as cover": "Définir comme couverture",
  "Set all businesses": "Appliquer à toutes les entreprises",
  "Set selected": "Appliquer aux entreprises sélectionnées",
  "Setup utilities": "Utilitaires de configuration",
  "Shipment pricing": "Prix d’expédition",
  "Shipment updated.": "Expédition mise à jour.",
  Shipments: "Expéditions",
  "Shipping defaults saved": "Paramètres d’expédition par défaut enregistrés",
  "Shipping destinations": "Destinations d’expédition",
  "Shipping fee": "Frais d’expédition",
  Showing: "Affichage",
  of: "sur",
  "finance rows": "lignes financières",
  "visible amount": "montant visible",
  "Sign in before confirming your phone.":
    "Connectez-vous avant de confirmer votre téléphone.",
  "Sign in before uploading a profile photo.":
    "Connectez-vous avant de téléverser une photo de profil.",
  "Sign in failed. Try again or contact support.":
    "Connexion échouée. Réessayez ou contactez l’assistance.",
  "Signed in": "Connecté",
  "Site content": "Contenu du site",
  "Skip manual review (not recommended)":
    "Ignorer l’examen manuel (non recommandé)",
  "SMS code": "Code SMS",
  "SMS sender provider": "Fournisseur d’envoi SMS",
  "No SMS sender connected": "Aucun expéditeur SMS connecté",
  "Firestore SMS queue": "File SMS Firestore",
  "Use the queue provider only after an SMS worker or extension is connected.":
    "Utilisez le fournisseur de file seulement après la connexion d’un worker ou d’une extension SMS.",
  "SMS delivery queue": "File d’envoi SMS",
  "Queues phone notifications only for users who opt in.":
    "Met en file les notifications téléphone uniquement pour les utilisateurs inscrits.",
  "SMS notifications": "Notifications SMS",
  "Records phone deliveries only for users who opt in; provider selection controls actual sending.":
    "Enregistre les livraisons téléphone uniquement pour les utilisateurs inscrits; le choix du fournisseur contrôle l’envoi réel.",
  "Sold amount": "Montant vendu",
  "Sold date": "Date de vente",
  "Sold email": "Email de vente",
  "Sold notes": "Notes de vente",
  "Sold phone": "Téléphone de vente",
  "Sold to": "Vendu à",
  Specifications: "Caractéristiques",
  "Status updated.": "Statut mis à jour.",
  Stock: "Stock",
  "Stock number": "Numéro de stock",
  "Stripe is complete. If the remaining Laawol documents are not needed for this business, use the bypass approval action so the override is recorded on the verification review.":
    "Stripe est terminé. Si les documents Laawol restants ne sont pas nécessaires pour cette entreprise, utilisez l’approbation avec contournement afin que l’exception soit enregistrée dans l’examen de vérification.",
  "Street address (optional)": "Adresse (facultatif)",
  Subject: "Sujet",
  "Super admin": "Super admin",
  "Access not configured": "Accès non configuré",
  "Remove admin access": "Retirer l’accès admin",
  "Support admin": "Admin assistance",
  "Support case status emails": "Emails de statut des dossiers d’assistance",
  "Support contacts": "Contacts d’assistance",
  "Support escalation emails": "Emails d’escalade d’assistance",
  "Support message emails": "Emails de messages d’assistance",
  "Support request": "Demande d’assistance",
  "Support request sent": "Demande d’assistance envoyée",
  System: "Système",
  Tagline: "Slogan",
  Team: "Équipe",
  "These fields are public. Keep private platform settings in Settings; only marketing-safe contact details belong here.":
    "Ces champs sont publics. Gardez les paramètres privés de plateforme dans Paramètres; seuls les contacts adaptés au marketing doivent figurer ici.",
  "These people were found on shipments, purchases, refunds, or service records. They are not editable accounts unless Firebase Auth has a matching user.":
    "Ces personnes ont été trouvées dans des expéditions, achats, remboursements ou dossiers de service. Ce ne sont pas des comptes modifiables sauf si Firebase Auth possède un utilisateur correspondant.",
  "These settings stay in the admin and app configuration. Public website copy and marketing contact details are managed from Website.":
    "Ces paramètres restent dans la configuration admin et app. Le contenu du site public et les contacts marketing sont gérés dans Site web.",
  "This business has no destination list yet. Add the country list, then activate only the countries this business ships to.":
    "Cette entreprise n’a pas encore de liste de destinations. Ajoutez la liste des pays, puis activez uniquement ceux desservis par cette entreprise.",
  "This business has no marketplace listings loaded.":
    "Aucune annonce marketplace n’est chargée pour cette entreprise.",
  "This business was inferred from existing marketplace or operations records. Create a profile document before assigning people or editing status.":
    "Cette entreprise a été déduite de dossiers marketplace ou opérationnels existants. Créez un document de profil avant d’affecter des personnes ou de modifier le statut.",
  "This console is restricted to platform administrators.":
    "Cette console est réservée aux administrateurs de la plateforme.",
  "This role can view finance records but cannot send business support requests.":
    "Ce rôle peut voir les dossiers financiers mais ne peut pas envoyer de demandes d’assistance entreprise.",
  "This percentage is kept by the platform from each paid customer transaction before calculating the business payout. It is saved to the live payment pricing record used by backend checkout functions.":
    "Ce pourcentage est conservé par la plateforme sur chaque transaction client payée avant de calculer le versement de l’entreprise. Il est enregistré dans le tarif de paiement actif utilisé par les fonctions de paiement backend.",
  "No paid business transactions are loaded yet.":
    "Aucune transaction entreprise payée n’est chargée pour le moment.",
  Title: "Titre",
  "Too many failed attempts. Try again later.":
    "Trop de tentatives échouées. Réessayez plus tard.",
  Total: "Total",
  "Total cost": "Coût total",
  "Total cost (USD)": "Coût total (USD)",
  "Total records": "Total des dossiers",
  "Tracking code": "Code de suivi",
  Transmission: "Transmission",
  "Transport created.": "Transport créé.",
  "Transport request": "Demande de transport",
  "Transport requests": "Demandes de transport",
  "Transport updated.": "Transport mis à jour.",
  "Trusted services from registered businesses":
    "Services de confiance proposés par des entreprises inscrites",
  "Unassigned business": "Entreprise non affectée",
  "Unassigned listings": "Annonces non affectées",
  Unsaved: "Non enregistré",
  "Untitled role": "Rôle sans titre",
  Upload: "Téléverser",
  Up: "Monter",
  "Update failed.": "Échec de la mise à jour.",
  "Update status": "Mettre à jour le statut",
  Updated: "Mis à jour",
  "Updated by": "Mis à jour par",
  "Updating destination...": "Mise à jour de la destination...",
  "Updating...": "Mise à jour...",
  "Upload photo": "Téléverser une photo",
  "Uploading photo...": "Téléversement de la photo...",
  "Uploading...": "Téléversement...",
  "Used in the admin header and audit/account context.":
    "Utilisé dans l’en-tête admin et le contexte audit/compte.",
  "User deleted": "Utilisateur supprimé",
  "User profile created": "Profil utilisateur créé",
  "User role updated": "Rôle utilisateur mis à jour",
  Vehicle: "Véhicule",
  "Vehicle sales": "Vente de véhicules",
  "Vehicle transport": "Transport de véhicule",
  View: "Voir",
  "View only": "Lecture seule",
  Viewing: "Visite",
  "Viewing scheduled": "Visite planifiée",
  Viewings: "Visites",
  "Website contact saved": "Contact du site enregistré",
  "Website content saved": "Contenu du site enregistré",
  "What needs you now": "Ce qui vous attend maintenant",
  "What should the business handle?": "Que doit gérer l’entreprise ?",
  WhatsApp: "WhatsApp",
  "When customers book barrels to your destinations, they show up here to manage.":
    "Lorsque les clients réservent des barils vers vos destinations, ils apparaissent ici pour gestion.",
  "When customers reserve a viewing or pay a hold deposit, they show up here.":
    "Lorsque les clients réservent une visite ou paient un acompte de blocage, ils apparaissent ici.",
  "Wrong/default ownership fixes require explicit car IDs.":
    "Les corrections de propriété incorrecte/par défaut exigent des IDs de voitures explicites.",
  "You have view access to people. Managing administrators, roles, and accounts requires the Super admin or User-management privilege.":
    "Vous avez un accès en lecture à l’équipe. La gestion des administrateurs, rôles et comptes exige le privilège Super admin ou Gestion utilisateurs.",
  "Your listings": "Vos annonces",
  "ZIP / postal code": "Code postal",
  "/ barrel": "/ baril",
  Senegal: "Sénégal",
  "Confirm contents, prohibited items, and shared liability before starting the pool.":
    "Confirmez le contenu, les articles interdits et la responsabilité partagée avant d’ouvrir le baril.",
  "Contents note is required for drop-off pools.":
    "La note de contenu est requise pour les barils déposés.",
  "Choose a future join deadline.":
    "Choisissez une date limite d’inscription future.",
  "Could not open the pool. Check your connection and try again.":
    "Impossible d’ouvrir le baril. Vérifiez votre connexion et réessayez.",
  "Business-held pools must start with 0 reserved shares.":
    "Les barils détenus par l’entreprise doivent commencer avec 0 part réservée.",
  "Contents and weight were reviewed with the customer.":
    "Le contenu et le poids ont été vérifiés avec le client.",
  "Describe packed contents": "Décrivez le contenu emballé",
  "Drop-off weight must fit the reserved shares.":
    "Le poids du dépôt doit correspondre aux parts réservées.",
  "Inspected weight (kg)": "Poids inspecté (kg)",
  "No prohibited or unsafe items were accepted.":
    "Aucun article interdit ou dangereux n’a été accepté.",
  "Max joiners must fit the open shares.":
    "Le nombre maximal de participants doit correspondre aux parts ouvertes.",
  "Opening pool...": "Ouverture du baril...",
  "Required for customer drop-off pools.":
    "Obligatoire pour les barils déposés par un client.",
  "Security check failed. Refresh the page and try again.":
    "La vérification de sécurité a échoué. Actualisez la page et réessayez.",
  "You do not have permission to open shared barrel pools for this business.":
    "Vous n’avez pas l’autorisation d’ouvrir des barils partagés pour cette entreprise.",
  "Your session expired. Sign in again and retry.":
    "Votre session a expiré. Reconnectez-vous et réessayez.",
  "The customer accepted shared-barrel liability and inspection rules.":
    "Le client a accepté la responsabilité du baril partagé et les règles d’inspection.",
  "20 kg per share max": "20 kg maximum par part",
  // ---- Marketplace support cases (business + admin consoles) ----
  "Customer support": "Assistance client",
  "Admin help": "Aide admin",
  "Customers and admin help": "Clients et aide admin",
  "Manage customer order conversations and reach the admin team from one support inbox.":
    "Gérez les conversations de commandes clients et contactez l’équipe admin depuis une seule boîte de support.",
  "New admin request": "Nouvelle demande admin",
  "Customer order cases and admin help requests will appear here.":
    "Les dossiers de commandes clients et les demandes d’aide admin apparaîtront ici.",
  "Admin support case opened": "Dossier d’assistance admin ouvert",
  "What do you need from the admin team?":
    "De quoi avez-vous besoin de la part de l’équipe admin ?",
  "Add the details, order reference, payout issue, or policy question.":
    "Ajoutez les détails, la référence de commande, le problème de versement ou la question de politique.",
  "Business context": "Contexte entreprise",
  "Case type": "Type de dossier",
  "business admin support": "assistance admin entreprise",
  "Write a reply...": "Écrire une réponse...",
  "Order conversations": "Conversations de commande",
  "Escalated support": "Assistance escaladée",
  "Escalated cases": "Dossiers escaladés",
  "Cases customers or businesses escalated to the admin team.":
    "Dossiers que les clients ou les entreprises ont escaladés vers l’équipe admin.",
  "Conversations with customers about their orders. You are first-line support.":
    "Conversations avec les clients à propos de leurs commandes. Vous êtes le premier niveau d’assistance.",
  "Show resolved": "Afficher les résolus",
  "Search cases…": "Rechercher des dossiers…",
  "No support cases": "Aucun dossier d’assistance",
  "Escalated cases will appear here.":
    "Les dossiers escaladés apparaîtront ici.",
  "When a customer opens a case for one of your orders, it shows up here.":
    "Lorsqu’un client ouvre un dossier pour l’une de vos commandes, il apparaît ici.",
  "No messages yet": "Aucun message pour l’instant",
  "Loading…": "Chargement…",
  "Select a case to read the conversation and reply.":
    "Sélectionnez un dossier pour lire la conversation et répondre.",
  "Loading conversation…": "Chargement de la conversation…",
  "No messages in this case yet.":
    "Aucun message dans ce dossier pour l’instant.",
  "Internal notes (admin only)": "Notes internes (admin uniquement)",
  "No internal notes yet.": "Aucune note interne pour l’instant.",
  "Add a private note for the admin team...":
    "Ajouter une note privée pour l’équipe admin...",
  "Add note": "Ajouter une note",
  "Write a reply to the customer…": "Rédigez une réponse au client…",
  "Send reply": "Envoyer la réponse",
  "Request more info": "Demander plus d’informations",
  "Mark resolved": "Marquer comme résolu",
  Reopen: "Rouvrir",
  "Claim case": "Prendre en charge",
  "Escalate to admin": "Escalader vers un admin",
  "Confirm escalation": "Confirmer l’escalade",
  Reason: "Motif",
  "You have read-only access to support cases.":
    "Vous avez un accès en lecture seule aux dossiers d’assistance.",
  "Support case": "Dossier d’assistance",
  Customer: "Client",
  Platform: "Plateforme",
  Attachment: "Pièce jointe",
  "Customer unresponsive": "Client injoignable",
  "Payment dispute": "Litige de paiement",
  "Need admin decision": "Décision d’un admin requise",
  "Suspected fraud": "Fraude présumée",
  "Safety concern": "Problème de sécurité",
  "Other / cannot resolve": "Autre / impossible à résoudre",
  // ---- Support activity timeline + claim/ownership ----
  Activity: "Activité",
  "No recorded activity yet.": "Aucune activité enregistrée pour l’instant.",
  "Claimed by you": "Pris en charge par vous",
  "Claimed by": "Pris en charge par",
  Claimed: "Pris en charge",
  "another admin": "un autre admin",
  "Take over": "Reprendre",
  "You can still reply.": "Vous pouvez tout de même répondre.",
  Someone: "Quelqu’un",
  "opened the case": "a ouvert le dossier",
  "reopened the case": "a rouvert le dossier",
  replied: "a répondu",
  "shared an attachment": "a partagé une pièce jointe",
  "claimed the case": "a pris en charge le dossier",
  "escalated to admin": "a escaladé vers un admin",
  "requested more info": "a demandé plus d’informations",
  "resolved the case": "a résolu le dossier",
  "added an internal note": "a ajouté une note interne",
  "Order context": "Contexte de la commande",
  "Laawol support": "Assistance Laawol",
  "Loading order…": "Chargement de la commande…",
  Tracking: "Suivi",
  Quantity: "Quantité",
  Photo: "Photo",
  File: "Fichier",
  "Sending…": "Envoi…",
  "Vehicle & shipping services": "Services automobiles et d’expédition",
  "Plan the next step with confidence": "Planifiez la prochaine étape en toute confiance",
  "Compare live availability, review the provider, and pay securely without leaving your Laawol account.":
    "Comparez les disponibilités en direct, vérifiez le prestataire et payez en toute sécurité depuis votre compte Laawol.",
  "Choose a service": "Choisir un service",
  "Shared barrels": "Barils partagés",
  "Find secure parking": "Trouver un stationnement sécurisé",
  "Search approved providers for your exact parking dates.":
    "Recherchez des prestataires approuvés pour vos dates exactes de stationnement.",
  "Enter a city": "Saisissez une ville",
  "Start date": "Date de début",
  "End date": "Date de fin",
  "I need vehicle pickup": "J’ai besoin de la collecte du véhicule",
  "Searching parking...": "Recherche de stationnement...",
  "Search parking": "Rechercher un stationnement",
  "Parking options could not be loaded. Try again.":
    "Les options de stationnement n’ont pas pu être chargées. Réessayez.",
  "No parking is available for these dates.":
    "Aucun stationnement n’est disponible à ces dates.",
  "Try another city or adjust your dates.":
    "Essayez une autre ville ou modifiez vos dates.",
  "Available parking": "Stationnements disponibles",
  spaces: "places",
  "Estimated total": "Total estimé",
  "miles away": "miles de distance",
  "Daily rate": "Tarif journalier",
  Pickup: "Collecte",
  "Not available": "Indisponible",
  "Reserve this space": "Réserver cette place",
  "The parking reservation could not be started. Check the details and try again.":
    "La réservation de stationnement n’a pas pu démarrer. Vérifiez les renseignements et réessayez.",
  "Add your vehicle details, then review the provider and dates.":
    "Ajoutez les renseignements du véhicule, puis vérifiez le prestataire et les dates.",
  "Parking dates": "Dates de stationnement",
  "Continue to secure payment": "Continuer vers le paiement sécurisé",
  "Reserve parking": "Réserver le stationnement",
  "Car make": "Marque du véhicule",
  "Car model": "Modèle du véhicule",
  "Car year": "Année du véhicule",
  "VIN number": "Numéro VIN",
  "17-character VIN": "VIN à 17 caractères",
  "Open shared barrels": "Barils partagés ouverts",
  "Reserve one or more available shares with an approved provider.":
    "Réservez une ou plusieurs parts disponibles auprès d’un prestataire approuvé.",
  "Post a shared barrel": "Publier un baril partagé",
  "Search open shared barrels": "Rechercher des barils partagés ouverts",
  "Destination, business, or tracking code":
    "Destination, entreprise ou code de suivi",
  "Open shared barrels are taking too long to load.":
    "Le chargement des barils partagés ouverts prend trop de temps.",
  "Open shared barrels could not be loaded.":
    "Les barils partagés ouverts n’ont pas pu être chargés.",
  "Loading open shared barrels...": "Chargement des barils partagés ouverts...",
  "No shared barrels are open right now.":
    "Aucun baril partagé n’est ouvert pour le moment.",
  "Post one and invite others to share the space.":
    "Publiez-en un et invitez d’autres personnes à partager l’espace.",
  "No shared barrels match your search.":
    "Aucun baril partagé ne correspond à votre recherche.",
  "Already joined": "Déjà rejoint",
  "Request a share": "Demander une part",
  "My shared barrels": "Mes barils partagés",
  "Follow your requests, balances, and next available actions.":
    "Suivez vos demandes, soldes et prochaines actions disponibles.",
  "Your shared barrels are taking too long to load.":
    "Le chargement de vos barils partagés prend trop de temps.",
  "Your shared barrels could not be loaded.":
    "Vos barils partagés n’ont pas pu être chargés.",
  "Loading your shared barrels...": "Chargement de vos barils partagés...",
  "You have not joined a shared barrel yet.":
    "Vous n’avez pas encore rejoint de baril partagé.",
  "Pay balance": "Payer le solde",
  "Cancel this shared barrel?": "Annuler ce baril partagé ?",
  "Leave this shared barrel?": "Quitter ce baril partagé ?",
  "Keep it": "Le conserver",
  "Yes, cancel": "Oui, annuler",
  "Yes, leave": "Oui, quitter",
  "Cancel pool": "Annuler le baril",
  "Leave pool": "Quitter le baril",
  "The shared barrel could not be cancelled. Try again.":
    "Le baril partagé n’a pas pu être annulé. Réessayez.",
  "You could not leave this shared barrel. Try again.":
    "Vous n’avez pas pu quitter ce baril partagé. Réessayez.",
  "Shared barrel": "Baril partagé",
  "Shared barrel availability": "Disponibilité du baril partagé",
  "open shares": "parts ouvertes",
  "Deposit per share": "Acompte par part",
  "Full price per share": "Prix total par part",
  "Your request": "Votre demande",
  "Shared-barrel destinations could not be loaded. Try again.":
    "Les destinations de barils partagés n’ont pas pu être chargées. Réessayez.",
  "The shared barrel could not be posted. Check the details and try again.":
    "Le baril partagé n’a pas pu être publié. Vérifiez les renseignements et réessayez.",
  "The share request could not be started. Check the details and try again.":
    "La demande de part n’a pas pu démarrer. Vérifiez les renseignements et réessayez.",
  "Select a destination": "Sélectionner une destination",
  "Open part of your barrel to other customers traveling to the same destination.":
    "Ouvrez une partie de votre baril à d’autres clients allant vers la même destination.",
  "Reserve available space and send your deposit securely.":
    "Réservez l’espace disponible et envoyez votre acompte en toute sécurité.",
  "Your shares": "Vos parts",
  "Shares requested": "Parts demandées",
  "Secure card payment": "Paiement sécurisé par carte",
  "All content and shared-liability acknowledgements confirmed":
    "Tous les engagements relatifs au contenu et à la responsabilité partagée sont confirmés",
  "Continue to share deposit": "Continuer vers l’acompte de partage",
  "Loading destinations...": "Chargement des destinations...",
  "Destination & provider": "Destination et prestataire",
  "Street, city, state, postal code": "Rue, ville, État, code postal",
  "Contents description": "Description du contenu",
  "Describe what will be placed in your share":
    "Décrivez ce qui sera placé dans votre part",
  "Shares you keep": "Parts que vous conservez",
  "Required acknowledgements": "Engagements obligatoires",
  "My contents description is complete and accurate.":
    "Ma description du contenu est complète et exacte.",
  "I will not include prohibited or dangerous items.":
    "Je n’inclurai aucun article interdit ou dangereux.",
  "I accept the limits and responsibilities of shared-barrel service.":
    "J’accepte les limites et responsabilités du service de baril partagé.",
  "The balance payment could not be started. Try again.":
    "Le paiement du solde n’a pas pu démarrer. Réessayez.",
  "Review the verified balance before opening secure payment.":
    "Vérifiez le solde confirmé avant d’ouvrir le paiement sécurisé.",
  "Continue to balance payment": "Continuer vers le paiement du solde",
  "Pay shared-barrel balance": "Payer le solde du baril partagé",
  "Verified balance due": "Solde confirmé dû",
  "This amount was calculated by the provider after the barrel was sealed.":
    "Ce montant a été calculé par le prestataire après la fermeture du baril.",
  "Search every account, business membership, invitation, and deletion request from one directory.":
    "Recherchez chaque compte, adhésion d’entreprise, invitation et demande de suppression dans un même répertoire.",
  "Security check required": "Contrôle de sécurité requis",
  "Verify your admin email to manage people":
    "Vérifiez votre courriel d’administrateur pour gérer les personnes",
  "The directory, invitations, roles, and account security stay locked until Firebase confirms the email for this signed-in administrator.":
    "Le répertoire, les invitations, les rôles et la sécurité des comptes restent verrouillés jusqu’à ce que Firebase confirme le courriel de cet administrateur connecté.",
  "Admin email verification actions":
    "Actions de vérification du courriel administrateur",
  "Sending verification email...":
    "Envoi du courriel de vérification...",
  "Verification email sent": "Courriel de vérification envoyé",
  "Checking verification...": "Vérification en cours...",
  "I verified — check again": "J’ai vérifié — contrôler à nouveau",
  "Verification email sent. Open the link, then check again here.":
    "Courriel de vérification envoyé. Ouvrez le lien, puis vérifiez à nouveau ici.",
  "Email verified. People & access is now unlocked.":
    "Courriel vérifié. La gestion des personnes et des accès est maintenant déverrouillée.",
  "We still can’t confirm verification. Open the email link, then try again.":
    "Nous ne pouvons pas encore confirmer la vérification. Ouvrez le lien du courriel, puis réessayez.",
  "Too many verification requests were sent. Wait a few minutes, then try again.":
    "Trop de demandes de vérification ont été envoyées. Attendez quelques minutes, puis réessayez.",
  "The verification request could not reach Firebase. Check your connection and try again.":
    "La demande de vérification n’a pas pu joindre Firebase. Vérifiez votre connexion et réessayez.",
  "Email verification could not be completed right now. Try again.":
    "La vérification du courriel n’a pas pu être effectuée pour le moment. Réessayez.",
  "People management is locked": "La gestion des personnes est verrouillée",
  "Verify once to safely open the directory and all access controls.":
    "Effectuez la vérification une fois pour ouvrir en toute sécurité le répertoire et tous les contrôles d’accès.",
  Invitations: "Invitations",
  "Roles & security": "Rôles et sécurité",
  Locked: "Verrouillé",
  "Search people, email, phone, or business":
    "Rechercher une personne, un courriel, un téléphone ou une entreprise",
  "Person type": "Type de personne",
  "Filter by person type": "Filtrer par type de personne",
  "How they joined": "Origine du compte",
  "Filter by how they joined": "Filtrer par origine du compte",
  "Added by a business": "Ajouté par une entreprise",
  "Joined on their own": "Inscription personnelle",
  "Named by another customer": "Indiqué par un autre client",
  "more to load": "d’autres à charger",
  "All people": "Toutes les personnes",
  "Platform administrators": "Administrateurs de plateforme",
  "Business owners": "Propriétaires d’entreprise",
  "Business staff": "Personnel d’entreprise",
  "Pending invitations": "Invitations en attente",
  "Missing profiles": "Profils manquants",
  "Account status": "Statut du compte",
  "Filter by account status": "Filtrer par statut du compte",
  Unverified: "Non vérifié",
  Suspended: "Suspendu",
  Invited: "Invité",
  "Pending deletion": "Suppression en attente",
  "Reference only": "Référence uniquement",
  "You have view access to people. Managing invitations, roles, account security, and deletion requests requires the Super admin or User-management privilege.":
    "Vous disposez d’un accès en consultation aux personnes. La gestion des invitations, des rôles, de la sécurité des comptes et des demandes de suppression nécessite le privilège Super administrateur ou Gestion des utilisateurs.",
  "People could not be loaded.":
    "Impossible de charger les personnes.",
  "People are taking too long to load. Refresh and try again.":
    "Le chargement des personnes prend trop de temps. Actualisez la page et réessayez.",
  "People directory": "Répertoire des personnes",
  Directory: "Répertoire",
  "All account types": "Tous les types de comptes",
  "Loading people and access...":
    "Chargement des personnes et des accès...",
  "Loading complete person details...":
    "Chargement des renseignements complets de la personne...",
  "Person details could not be loaded.":
    "Impossible de charger les renseignements de la personne.",
  "Person details are taking too long to load. Try again.":
    "Le chargement des renseignements de la personne prend trop de temps. Réessayez.",
  "No people match these filters":
    "Aucune personne ne correspond à ces filtres",
  "Clear a filter or search for another email or phone.":
    "Effacez un filtre ou recherchez un autre courriel ou numéro de téléphone.",
  "No contact information": "Aucune coordonnée",
  "Platform admin": "Administrateur de plateforme",
  "Business person": "Membre d’entreprise",
  Invitation: "Invitation",
  "Contact reference": "Référence de contact",
  "Select a person": "Sélectionner une personne",
  "Identity, access, security, and activity will appear here.":
    "L’identité, les accès, la sécurité et l’activité apparaîtront ici.",
  "Identity & security": "Identité et sécurité",
  "Authentication and verification state":
    "État de l’authentification et de la vérification",
  "Email verification": "Vérification du courriel",
  Authentication: "Authentification",
  "Firebase Auth": "Authentification Firebase",
  "Not reported": "Non renseigné",
  "Last sign-in": "Dernière connexion",
  "Send password reset": "Envoyer la réinitialisation du mot de passe",
  "Password reset sent": "Réinitialisation du mot de passe envoyée",
  "Roles & memberships": "Rôles et adhésions",
  "Platform and business access": "Accès à la plateforme et aux entreprises",
  "Platform admin role": "Rôle d’administrateur de plateforme",
  "Your own admin role cannot be changed here.":
    "Votre propre rôle administrateur ne peut pas être modifié ici.",
  "The last super admin cannot be suspended or demoted.":
    "Le dernier super administrateur ne peut pas être suspendu ni rétrogradé.",
  "Account role": "Rôle du compte",
  "Business membership": "Adhésion à l’entreprise",
  "Business membership role": "Rôle d’adhésion à l’entreprise",
  "Business owner": "Propriétaire d’entreprise",
  "Business ownership": "Propriété de l’entreprise",
  "This makes the selected person the business owner and moves the current owner to staff. A last business owner cannot be removed without a transfer.":
    "Cette action désigne la personne sélectionnée comme propriétaire et fait passer le propriétaire actuel au rôle de personnel. Le dernier propriétaire ne peut pas être retiré sans transfert.",
  "Transfer ownership": "Transférer la propriété",
  "No platform or business access is assigned.":
    "Aucun accès à la plateforme ou à une entreprise n’est attribué.",
  "Invitation awaiting acceptance":
    "Invitation en attente d’acceptation",
  "Access starts only after the recipient accepts the invitation.":
    "L’accès commence uniquement après l’acceptation de l’invitation par le destinataire.",
  "Marketplace activity": "Activité de la place de marché",
  "Linked orders, requests, and support records":
    "Commandes, demandes et dossiers d’assistance liés",
  "Marketplace record": "Dossier de la place de marché",
  "Service record": "Dossier de service",
  "No marketplace activity is linked to this person.":
    "Aucune activité de la place de marché n’est liée à cette personne.",
  "Deletion requested": "Suppression demandée",
  "Date not reported": "Date non renseignée",
  "Deletion request needs review":
    "La demande de suppression doit être examinée",
  "Confirm any required record retention before completing this request.":
    "Confirmez toute conservation obligatoire des dossiers avant de terminer cette demande.",
  "Review deletion request": "Examiner la demande de suppression",
  "Deletion request reviewed": "Demande de suppression examinée",
  "Finalize account deletion": "Finaliser la suppression du compte",
  "Account deletion finalized": "Suppression du compte finalisée",
  "Account access is suspended": "L’accès au compte est suspendu",
  "The person cannot sign in until an authorized admin restores access.":
    "La personne ne peut pas se connecter tant qu’un administrateur autorisé n’a pas rétabli l’accès.",
  "Suspend account": "Suspendre le compte",
  "Restore account": "Rétablir le compte",
  "Revoke sessions": "Révoquer les sessions",
  "Sessions revoked": "Sessions révoquées",
  "A matching Auth account is required before access can be assigned.":
    "Un compte d’authentification correspondant est requis avant d’attribuer un accès.",
  "Resend invitation": "Renvoyer l’invitation",
  "Cancel invitation": "Annuler l’invitation",
  "Invitation resent": "Invitation renvoyée",
  "Invitation revoked": "Invitation révoquée",
  "Sign in as another authorized admin to change your own access.":
    "Connectez-vous avec un autre compte administrateur autorisé pour modifier votre propre accès.",
  "Invite person": "Inviter une personne",
  "Close invitation": "Fermer l’invitation",
  "Invite a person": "Inviter une personne",
  "They will create their own password after accepting the email invitation.":
    "Cette personne créera son propre mot de passe après avoir accepté l’invitation par courriel.",
  "Access type": "Type d’accès",
  "Access to authorized admin console sections":
    "Accès aux sections autorisées de la console d’administration",
  "Staff access for one business":
    "Accès du personnel pour une entreprise",
  people: "personnes",
  "Email address": "Adresse courriel",
  "Phone number (optional)": "Numéro de téléphone (facultatif)",
  "Select a business": "Sélectionner une entreprise",
  "Ownership can be transferred after the invitation is accepted.":
    "La propriété peut être transférée après l’acceptation de l’invitation.",
  "Business permissions": "Autorisations de l’entreprise",
  "Grant only the tools this person needs. Access can be adjusted later.":
    "Accordez uniquement les outils nécessaires. L’accès pourra être modifié ultérieurement.",
  "Invite staff to": "Inviter du personnel à",
  "Business staff invitation sent":
    "Invitation du personnel d’entreprise envoyée",
  "This person will set their own password from an expiring email invitation for":
    "Cette personne créera son propre mot de passe à partir d’une invitation par courriel à durée limitée pour",
  "No password is collected. The person will set one from the expiring email invitation.":
    "Aucun mot de passe n’est recueilli. La personne en créera un à partir de l’invitation par courriel à durée limitée.",
  "No password is collected here. The invitation expires and access remains inactive until it is accepted.":
    "Aucun mot de passe n’est recueilli ici. L’invitation expire et l’accès reste inactif jusqu’à son acceptation.",
  "Send invitation": "Envoyer l’invitation",
  "Sending...": "Envoi en cours...",
  "· not yet offered": "· pas encore proposé",
  "Invitation sent": "Invitation envoyée",
  "This person already has staff or admin access somewhere in the system. Remove their existing access first, then invite them again.":
    "Cette personne a déjà un accès employé ou administrateur ailleurs dans le système. Supprimez d’abord son accès existant, puis invitez-la à nouveau.",
  "There's already a pending invitation for this person. Resend or cancel it instead of sending a new one.":
    "Une invitation est déjà en attente pour cette personne. Renvoyez-la ou annulez-la au lieu d’en envoyer une nouvelle.",
  "The invitation could not be sent. Try again.":
    "L’invitation n’a pas pu être envoyée. Réessayez.",
  "Invitations sent — waiting for the person to accept":
    "Invitations envoyées — en attente de l’acceptation de la personne",
  "Team members": "Membres de l’équipe",
  "Awaiting reply": "En attente de réponse",
  // "Expired" is already carried above for listing badges; a second entry
  // here would break the dictionary's no-duplicate-keys rule.
  "Invitation expired": "Invitation expirée",
  "The link no longer works. Resend it to issue a new one.":
    "Le lien ne fonctionne plus. Renvoyez-le pour en générer un nouveau.",
  "Link expires": "Le lien expire le",
  "Link expired — resend to renew":
    "Lien expiré — renvoyez-le pour le renouveler",
  "No expiry recorded": "Aucune expiration enregistrée",
  "Send date not reported": "Date d’envoi non indiquée",
  "Invited to manage": "Invité à gérer",
  "No sections selected": "Aucune section sélectionnée",
  "Pending invitations could not be loaded.":
    "Les invitations en attente n’ont pas pu être chargées.",
  "Sent with the plain Firebase template — connect an email sender for the branded invitation.":
    "Envoyée avec le modèle Firebase brut — connectez un expéditeur de courriel pour l’invitation personnalisée.",
  "The invitation email could not be delivered. Resend it.":
    "Le courriel d’invitation n’a pas pu être remis. Renvoyez-le.",
  "Invitation cancelled": "Invitation annulée",
  "Loading more...": "Chargement en cours…",
  "Load more people": "Afficher plus de personnes",
  "More people could not be loaded. Try again.":
    "Impossible de charger davantage de personnes. Réessayez.",
  "Marketplace-wide people search could not be completed.":
    "La recherche de personnes dans toute la place de marché n’a pas pu être effectuée.",
  Notifications: "Notifications",
  "Mark all read": "Tout marquer comme lu",
  "No notifications yet": "Aucune notification pour le moment",
  "Notification preferences": "Préférences de notification",
  "Your notification preferences": "Vos préférences de notification",
  "Save preferences": "Enregistrer les préférences",
  "Notification preferences saved.": "Préférences de notification enregistrées.",
  "Your preferences could not be saved. Try again.":
    "Vos préférences n’ont pas pu être enregistrées. Réessayez.",
  "Alerts sent to your phone or browser":
    "Alertes envoyées à votre téléphone ou navigateur",
  "Updates sent to your email address":
    "Mises à jour envoyées à votre adresse courriel",
  "Text messages for account activity":
    "Messages texte pour l’activité du compte",
  "Car purchase and reservation updates":
    "Mises à jour des achats et réservations de véhicules",
  "Purchases, parking, and reservation status":
    "État des achats, du stationnement et des réservations",
  "Shipment updates": "Mises à jour des expéditions",
  "Barrel and freight shipment status":
    "État des expéditions de barils et de fret",
  "Refund and balance changes": "Remboursements et changements de solde",
  "Business updates": "Mises à jour de l’entreprise",
  "Application, verification, and account status":
    "État de la candidature, de la vérification et du compte",
  "Tracking updates": "Mises à jour de suivi",
  "Add update": "Ajouter une mise à jour",
  "What happened (e.g. Departed origin port)":
    "Ce qui s’est passé (ex. Départ du port d’origine)",
  "Location (optional)": "Lieu (facultatif)",
  "Notes (optional)": "Remarques (facultatif)",
  "Saving…": "Enregistrement…",
  "Save update": "Enregistrer la mise à jour",
  "No updates yet.": "Aucune mise à jour pour le moment.",
  "Please describe what happened.": "Veuillez décrire ce qui s’est passé.",
  "Could not add update.": "Impossible d’ajouter la mise à jour.",
  "Automated tracking active": "Suivi automatique actif",
  "Automated updates are not yet flowing for this carrier account. Add manual updates below in the meantime.":
    "Les mises à jour automatiques ne sont pas encore actives pour ce compte transporteur. Ajoutez des mises à jour manuelles ci-dessous en attendant.",
  "Automated container tracking": "Suivi automatique du conteneur",
  "Enter the container, booking, or bill of lading number from the carrier to get automatic tracking updates.":
    "Entrez le numéro de conteneur, de réservation ou de connaissement du transporteur pour obtenir des mises à jour de suivi automatiques.",
  "Container / booking / BOL number (e.g. MSKU1234567)":
    "Numéro de conteneur / réservation / connaissement (ex. MSKU1234567)",
  // The number and SCAC are now labelled fields rather than placeholder-only,
  // so the label text is what renders once a value is typed in.
  "Container / booking / BOL number":
    "Numéro de conteneur / réservation / connaissement",
  "Carrier SCAC code · optional": "Code SCAC du transporteur · facultatif",
  "Carrier SCAC code (optional)": "Code SCAC du transporteur (facultatif)",
  // The SCAC is now picked from the ocean carrier catalog rather than typed,
  // with a free-text escape for carriers outside it.
  "Carrier · optional": "Transporteur · facultatif",
  "Carrier SCAC code": "Code SCAC du transporteur",
  "Another carrier — enter the code":
    "Un autre transporteur — saisissez le code",
  "No carrier matches your search.":
    "Aucun transporteur ne correspond à votre recherche.",
  "Search carrier or code": "Rechercher un transporteur ou un code",
  "Ocean carrier options": "Options de transporteur maritime",
  "Starting…": "Démarrage…",
  "Start tracking": "Démarrer le suivi",
  "Save number": "Enregistrer le numéro",
  "Saving number…": "Enregistrement du numéro…",
  "Container number saved. You can now mark this barrel in transit.":
    "Numéro de conteneur enregistré. Vous pouvez maintenant marquer ce baril comme en transit.",
  "Automated tracking is optional. Save the number to mark the barrel in transit without a carrier subscription.":
    "Le suivi automatique est facultatif. Enregistrez le numéro pour marquer le baril comme en transit sans abonnement transporteur.",
  "Enter a valid tracking number.": "Entrez un numéro de suivi valide.",
  "Could not start tracking.": "Impossible de démarrer le suivi.",
};

// Pickup-plan validation errors are "<section label>: <message>" strings, so
// the exact-match table needs every combination.
// Business-entered parking (docs/PLAN-2026-08-backlog.md item 5). Proper
// nouns that are written the same in both languages - Zelle, Venmo, Cash App -
// are deliberately absent: an identity entry translates to itself and would
// break the convergence guarantee this file's test enforces.
Object.assign(TEXT_TRANSLATIONS, {
  "Record a parked car": "Enregistrer une voiture stationnée",
  "Record the car": "Enregistrer la voiture",
  "Parked car recorded": "Voiture stationnée enregistrée",
  "Recording...": "Enregistrement en cours...",
  "Amount due": "Montant dû",
  "Amount recorded": "Montant enregistré",
  "Payment status": "Statut du paiement",
  "Payment link": "Lien de paiement",
  "Copy payment link": "Copier le lien de paiement",
  "Link copied": "Lien copié",
  "Share card": "Partager la carte",
  "Edit numbers": "Modifier les numéros",
  "Add numbers": "Ajouter des numéros",
  "Your numbers on the card": "Vos numéros sur la carte",
  "Numbers on this card": "Numéros sur cette carte",
  "Your sign-in number is always on the card:": "Votre numéro de connexion est toujours sur la carte :",
  "Their sign-in number is always on the card:": "Son numéro de connexion est toujours sur la carte :",
  "Label": "Libellé",
  "Number": "Numéro",
  "Remove this number": "Retirer ce numéro",
  "Add a number": "Ajouter un numéro",
  "A number from outside the US needs its country code, like +224.": "Un numéro hors des États-Unis doit commencer par son indicatif, comme +224.",
  "The numbers were not saved. Try again.": "Les numéros n’ont pas été enregistrés. Réessayez.",
  "Save numbers": "Enregistrer les numéros",
  "Add the country code, like +224": "Ajoutez l’indicatif du pays, comme +224",
  "This is not a phone number": "Ce n’est pas un numéro de téléphone",
  "Making the picture…": "Création de l’image…",
  "Picture ready: tap to share": "Image prête : touchez pour partager",
  "Picture saved": "Image enregistrée",
  "Could not make the picture. Try again": "Impossible de créer l’image. Réessayez",
  "Received via": "Reçu par",
  "Mark payment received": "Marquer le paiement comme reçu",
  "Payment recorded.": "Paiement enregistré.",
  "This parking was already marked paid.":
    "Ce stationnement était déjà marqué comme payé.",
  "The payment could not be recorded.":
    "Le paiement n’a pas pu être enregistré.",
  "The car could not be recorded.": "La voiture n’a pas pu être enregistrée.",
  "The payment link could not be copied. Select and copy it manually.":
    "Le lien de paiement n’a pas pu être copié. Sélectionnez-le et copiez-le manuellement.",
  "Done": "Terminé",
  "Customer email (optional)": "Email du client (facultatif)",
  "VIN (optional)": "VIN (facultatif)",
  "Select a make": "Sélectionnez une marque",
  "Select a model": "Sélectionnez un modèle",
  "Select a year": "Sélectionnez une année",
  "How does this parking get paid?":
    "Comment ce stationnement est-il payé ?",
  "Customer pays us directly (Zelle/cash)":
    "Le client nous paie directement (Zelle/espèces)",
  "Send the customer a payment link":
    "Envoyer un lien de paiement au client",
  "We record what the customer owes you and take no cut. You mark it received when the money arrives.":
    "Nous enregistrons ce que le client vous doit et ne prenons aucune commission. Vous le marquez comme reçu à l’arrivée de l’argent.",
  "We bill the customer for you and send you the rest.":
    "Nous facturons le client pour vous et vous versons le reste.",
  "Send this link to the customer so they can pay. It stays valid until they use it.":
    "Envoyez ce lien au client pour qu’il puisse payer. Il reste valide jusqu’à son utilisation.",
  "The customer pays your business directly. We record the amount and never bill it. Use Mark payment received once the money arrives.":
    "Le client paie votre entreprise directement. Nous enregistrons le montant sans jamais le facturer. Utilisez Marquer le paiement comme reçu à l’arrivée de l’argent.",
  "Awaiting payment to the business": "En attente du paiement à l’entreprise",
  "Paid to the business": "Payé à l’entreprise",
  "Payment link sent": "Lien de paiement envoyé",
  "Payment link paid": "Lien de paiement payé",
  "Nothing to collect": "Rien à encaisser",
  "Zelle transfer": "Virement Zelle",
  "Cash payment": "Paiement en espèces",
  "Paper check": "Chèque papier",
  "Card in person": "Carte en personne",
  "Another method": "Une autre méthode",
  "Choose a business before recording a car.":
    "Choisissez une entreprise avant d’enregistrer une voiture.",
  "Enter the customer's name.": "Saisissez le nom du client.",
  "Enter the customer's phone number.":
    "Saisissez le numéro de téléphone du client.",
  "Enter a valid email address.": "Saisissez une adresse email valide.",
  "A payment link needs a phone number or an email address.":
    "Un lien de paiement nécessite un numéro de téléphone ou une adresse email.",
  "Choose how this parking gets paid.":
    "Choisissez comment ce stationnement est payé.",
  "Select the car make.": "Sélectionnez la marque de la voiture.",
  "Select the car model.": "Sélectionnez le modèle de la voiture.",
  "Select the car year.": "Sélectionnez l’année de la voiture.",
  "Select a valid car year.":
    "Sélectionnez une année de voiture valide.",
  "Choose the day the car arrives.":
    "Choisissez le jour d’arrivée de la voiture.",
  "Choose the day the car leaves.":
    "Choisissez le jour de départ de la voiture.",
  "The end date cannot be before the start date.":
    "La date de fin ne peut pas précéder la date de début.",
});

// Monthly volume (volume-views.tsx; the admin and business Volume pages).
// "Volume" is the same word in French, so it has no entry. Months render
// already formatted for the page's language, outside the dictionary.
Object.assign(TEXT_TRANSLATIONS, {
  "Pieces and containers by month": "Colis et conteneurs par mois",
  "Pieces received and containers shipped": "Colis reçus et conteneurs expédiés",
  "Pieces received": "Colis reçus",
  "Barrels · Packages · Cars": "Barils · Cartons et autres · Voitures",
  "Containers shipped": "Conteneurs expédiés",
  "Customer lines": "Envois clients",
  "By business": "Par entreprise",
  // Volume's "packages" are the boxes and other things (a piece is a "colis").
  Packages: "Cartons et autres",
  Cars: "Voitures",
  Pieces: "Colis",
  "Avg / container": "Moy. / conteneur",
  "Pieces received, last 12 months": "Colis reçus, 12 derniers mois",
  "Your volume this month": "Votre volume ce mois-ci",
  "Containers shipped in": "Conteneurs expédiés en",
  "No containers shipped in": "Aucun conteneur expédié en",
  "Nothing was received or shipped in": "Rien n’a été reçu ni expédié en",
  "vs previous month": "par rapport au mois précédent",
  "No earlier month to compare": "Aucun mois précédent à comparer",
  "avg pieces per container": "colis en moyenne par conteneur",
  "customer loads received": "envois clients reçus",
  "containers in": "conteneurs en",
  "Insights": "Aperçus",
  "What works, worked out nightly": "Ce qui fonctionne, calculé chaque nuit",
  "What works: how requests move, how fast businesses answer, who comes back, and where requests are lost. Worked out each night.": "Ce qui fonctionne : comment avancent les demandes, la rapidité des réponses des entreprises, qui revient et où les demandes se perdent. Calculé chaque nuit.",
  "Updated": "Mis à jour",
  "Refresh now": "Actualiser maintenant",
  "Refreshing…": "Actualisation…",
  "Could not refresh. Try again.": "Actualisation impossible. Réessayez.",
  "Could not load the insights. Try again in a moment.": "Impossible de charger les analyses. Réessayez dans un instant.",
  "No insights yet. They are worked out each night, or press Refresh now.": "Pas encore d’analyses. Elles sont calculées chaque nuit, ou appuyez sur Actualiser maintenant.",
  "Some older records were not counted because there were too many. Numbers may be a little low.": "Certains anciens enregistrements n’ont pas été comptés car il y en avait trop. Les chiffres peuvent être un peu bas.",
  "Nothing in this period yet.": "Rien sur cette période pour le moment.",
  "Request funnel": "Entonnoir des demandes",
  "Requests created in the last 30 days, and how far they got.": "Demandes créées ces 30 derniers jours, et jusqu’où elles sont allées.",
  "Requests created": "Demandes créées",
  "Priced": "Chiffrées",
  "Delivered or paid": "Livrées ou payées",
  "of all requests": "de toutes les demandes",
  "of the step before": "de l’étape précédente",
  "Delivered:": "Livrées :",
  "Fully paid:": "Payées en totalité :",
  "Business response speed": "Rapidité de réponse des entreprises",
  "Median time from a request to the first estimate, last 30 days. Prices sent automatically are not counted.": "Délai médian entre une demande et le premier devis, sur les 30 derniers jours. Les prix envoyés automatiquement ne sont pas comptés.",
  "Median wait": "Attente médiane",
  "Answered": "Répondu",
  "Automatic": "Automatique",
  "Still waiting": "Toujours en attente",
  "Repeat customers": "Clients fidèles",
  "Customers, by sender phone, with two or more requests or packages in the last 90 days.": "Clients, selon le téléphone de l’expéditeur, avec au moins deux demandes ou colis ces 90 derniers jours.",
  "Came back": "Revenus",
  "All customers": "Tous les clients",
  "Money by business": "Argent par entreprise",
  "Package prices and what was paid, for packages received in the last 30 days.": "Prix des colis et sommes payées, pour les colis reçus ces 30 derniers jours.",
  "Money by route": "Argent par destination",
  "The same packages, by destination country.": "Les mêmes colis, par pays de destination.",
  "Country": "Pays",
  "Where customers come from": "D’où viennent les clients",
  "Requests in the last 30 days, by what was recorded when they were sent.": "Demandes des 30 derniers jours, selon ce qui a été enregistré à l’envoi.",
  "Sent from": "Envoyé depuis",
  "How they found the business": "Comment ils ont trouvé l’entreprise",
  "Source": "Source",
  "Requests": "Demandes",
  "Ads and campaigns:": "Publicités et campagnes :",
  "Not tracked yet": "Pas encore suivi",
  "Lost requests": "Demandes perdues",
  "Requests closed without a package in the last 30 days.": "Demandes clôturées sans colis ces 30 derniers jours.",
  "Declined by the business": "Refusées par l’entreprise",
  "Declined by the customer": "Refusées par le client",
  "By reason": "Par raison",
  "Recount the last 12 months": "Recompter les 12 derniers mois",
  "Recounting…": "Recomptage…",
  "Recounted.": "Recomptage terminé.",
  "Could not recount. Try again.": "Le recomptage a échoué. Réessayez.",
  "Showing the first 200 containers.": "Affichage des 200 premiers conteneurs.",
  "Pieces count in the month they were received; containers in the month they sailed (New York time).":
    "Les colis comptent le mois de leur réception ; les conteneurs, le mois de leur départ (heure de New York).",
  "Pieces by month": "Colis par mois",
  // The separate tiles, the business picker and the month list.
  "Avg pieces per container": "Moyenne de colis par conteneur",
  "No containers to average": "Aucun conteneur pour la moyenne",
  "Choose a month": "Choisir un mois",
  "Choose a business to see its own tiles and containers.":
    "Choisissez une entreprise pour voir ses propres chiffres et conteneurs.",
  "See this business only": "Voir seulement cette entreprise",
});

// Laawol bills (billing-views.tsx, platform-billing.ts; docs/PLATFORM_BILLING.md).
// Amounts, counts, months, names and notes render data-no-translate; these
// are the words around them. "Bills" is "Facturation": "Factures" already
// reads back as Invoices.
Object.assign(TEXT_TRANSLATIONS, {
  Bills: "Facturation",
  "What businesses owe Laawol": "Ce que les entreprises doivent à Laawol",
  "What each business owes Laawol for the month under its own deal. Counted in the month received (New York time).":
    "Ce que chaque entreprise doit à Laawol pour le mois selon son propre contrat. Compté le mois de réception (heure de New York).",
  "Try other rates": "Essayer d’autres tarifs",
  "Working out the bills…": "Calcul des montants dus…",
  "Bills as of": "Montants dus au",
  "Bills could not be loaded. Try again.": "Les montants dus n’ont pas pu être chargés. Réessayez.",
  "Bills are taking longer than usual. Try again in a moment.":
    "Le calcul prend plus de temps que d’habitude. Réessayez dans un instant.",
  "Owed this month": "Dû ce mois-ci",
  "with a deal": "avec un contrat",
  "Paid this month": "Payé ce mois-ci",
  "Unpaid to date": "Impayé à ce jour",
  "closed months": "mois clôturés",
  "Commission taken": "Commission prélevée",
  "online payments, this month": "paiements en ligne, ce mois-ci",
  "Not every business is counted yet. Show more below, or refresh in a moment.":
    "Toutes les entreprises ne sont pas encore comptées. Affichez-en plus ci-dessous ou actualisez dans un instant.",
  "Businesses in": "Entreprises en",
  "No business had a deal or activity in": "Aucune entreprise n’avait de contrat ni d’activité en",
  "Choose a business to see its bill, payments and deal.":
    "Choisissez une entreprise pour voir ce qu’elle doit, ses paiements et son contrat.",
  "Total earned this month (owed + commission):": "Total gagné ce mois-ci (dû + commission) :",
  "businesses.": "entreprises.",
  "Changed since closed": "Modifié depuis la clôture",
  "No deal": "Aucun contrat",
  "No deal yet": "Pas encore de contrat",
  "Shipped cars": "Voitures expédiées",
  "Shop items": "Articles de boutique",
  "Flat fee": "Forfait",
  "Monthly minimum": "Minimum mensuel",
  "Monthly cap": "Plafond mensuel",
  "per barrel": "par baril",
  "per package": "par carton ou autre",
  "per car": "par voiture",
  "of the price": "du prix",
  "of parking billed": "du stationnement facturé",
  "per item": "par article",
  "a month": "par mois",
  "No deal for this month. Only the commission counts.":
    "Aucun contrat pour ce mois. Seule la commission compte.",
  "Barrels received": "Barils reçus",
  "Packages received": "Cartons et autres reçus",
  "Shop items sold": "Articles vendus en boutique",
  "with no price": "sans prix",
  "at the minimum": "au minimum",
  "cars on the lot": "voitures sur le parc",
  "Flat monthly fee": "Forfait mensuel",
  "Raised to the monthly minimum": "Porté au minimum mensuel",
  "Lowered to the monthly cap": "Ramené au plafond mensuel",
  "Owed to Laawol": "Dû à Laawol",
  "Commission already taken": "Commission déjà prélevée",
  "Online payments this month": "Paiements en ligne ce mois-ci",
  "Total earned": "Total gagné",
  "How it is charged": "Mode de facturation",
  "No charge": "Aucuns frais",
  "Per barrel": "Par baril",
  "Per package": "Par carton ou autre",
  "Percent of the package price": "Pourcentage du prix du carton ou autre",
  "Per shipped car": "Par voiture expédiée",
  "Per car on the lot in the month": "Par voiture sur le parc dans le mois",
  "Per car per day on the lot": "Par voiture et par jour sur le parc",
  "Per car per day": "Par voiture et par jour",
  "per car per day": "par voiture et par jour",
  "Each day a car is on the lot counts, the same days as the parking invoices.": "Chaque jour où une voiture est sur le parc compte, les mêmes jours que les factures de stationnement.",
  "Days cars were parked": "Jours de stationnement des voitures",
  "Percent of parking billed": "Pourcentage du stationnement facturé",
  "Percent of shop sales": "Pourcentage des ventes de la boutique",
  "of shop sales": "des ventes de la boutique",
  "Of the month's shop sales, after discounts. Voided sales do not count.":
    "Sur les ventes de la boutique du mois, après remises. Les ventes annulées ne comptent pas.",
  "Shop sales": "Ventes de la boutique",
  "Per item sold": "Par article vendu",
  "Every month": "Chaque mois",
  "Charges and the flat fee are added up, raised to the minimum, then held to the cap. Commission is never counted in them.":
    "Les frais et le forfait sont additionnés, portés au minimum, puis limités au plafond. La commission n’y est jamais comptée.",
  "Percent of the price": "Pourcentage du prix",
  "Minimum per package": "Minimum par carton ou autre",
  "Optional. A package with no price pays this.": "Facultatif. Un carton ou autre sans prix paie ce montant.",
  "Percent of the car's shipping price": "Pourcentage du prix d'expédition de la voiture",
  "of the car's shipping price": "du prix d'expédition de la voiture",
  "Percent of the shipping price": "Pourcentage du prix d'expédition",
  "Minimum per car": "Minimum par voiture",
  "Optional. A car with no price pays this.": "Facultatif. Une voiture sans prix paie ce montant.",
  "Cars shipped for": "Voitures expédiées pour",
  "Cars with no price": "Voitures sans prix",
  "Car shipping prices": "Prix d'expédition des voitures",
  "Per car": "Par voiture",
  "A car on the lot any day of the month counts once.":
    "Une voiture présente sur le parc un jour du mois compte une fois.",
  "Per item": "Par article",
  "Optional.": "Facultatif.",
  "Optional. Owed even in a quiet month.": "Facultatif. Dû même lors d’un mois calme.",
  "Enter an amount greater than $0.": "Saisissez un montant supérieur à 0 $.",
  "Enter an amount of $0 or more.": "Saisissez un montant de 0 $ ou plus.",
  "Enter a percentage above 0 and up to 100.": "Saisissez un pourcentage supérieur à 0 et jusqu’à 100.",
  "The monthly minimum cannot be above the cap.": "Le minimum mensuel ne peut pas dépasser le plafond.",
  "Change the deal": "Modifier le contrat",
  "Starts with the month of": "Commence avec le mois de",
  "Months before keep the deal they had. A closed month never changes.":
    "Les mois précédents gardent leur contrat. Un mois clôturé ne change jamais.",
  "Save the deal": "Enregistrer le contrat",
  "Keep the note under 300 characters.": "La note doit faire moins de 300 caractères.",
  "Deal saved.": "Contrat enregistré.",
  "Paid on": "Payé le",
  "Still owed for this month:": "Reste dû pour ce mois :",
  "Reopen this month?": "Rouvrir ce mois ?",
  "Keep it closed": "Le laisser clôturé",
  "Reopen the month": "Rouvrir le mois",
  "Reopening…": "Réouverture…",
  "The closed amount": "Le montant clôturé",
  "stays in the history. The bill becomes live again until the month is closed again.":
    "reste dans l’historique. Le montant redevient évolutif jusqu’à la prochaine clôture du mois.",
  "Say why.": "Indiquez pourquoi.",
  "Month reopened. The bill is live again.": "Mois rouvert. Le montant est de nouveau évolutif.",
  "The records changed since this month was closed.":
    "Les données ont changé depuis la clôture de ce mois.",
  "since you closed": "depuis la clôture",
  "Worked out today, the bill would be": "Calculé aujourd’hui, le montant serait de",
  "The closed amount is what is owed.": "C’est le montant clôturé qui est dû.",
  "Packages with no price": "Cartons et autres sans prix",
  "Package prices": "Prix des cartons et autres",
  "Parking billed": "Stationnement facturé",
  "Try a different deal": "Essayer un autre contrat",
  "Starts from this business's deal. Change anything, then calculate: nothing is saved.":
    "Part du contrat de cette entreprise. Modifiez ce que vous voulez puis calculez : rien n’est enregistré.",
  "Start from the current deal": "Repartir du contrat actuel",
  Calculate: "Calculer",
  "Calculating…": "Calcul…",
  "With the current deal": "Avec le contrat actuel",
  "With this deal": "Avec ce contrat",
  Difference: "Écart",
  "Deal replaces commission": "Le contrat remplace la commission",
  "Some records are still being counted. Refresh in a moment before closing this month.":
    "Certaines données sont encore en cours de comptage. Actualisez dans un instant avant de clôturer ce mois.",
  "Past months not closed yet:": "Mois passés pas encore clôturés :",
  "They count toward unpaid only once closed.": "Ils ne comptent dans l’impayé qu’une fois clôturés.",
  "Nothing to show for this business.": "Rien à afficher pour cette entreprise.",
  "Bill for": "Montant dû pour",
  Overpaid: "Trop-perçu",
  "The amount is final.": "Le montant est définitif.",
  "This month is still running: the bill is live.": "Ce mois est en cours : le montant évolue.",
  Reopened: "Rouvert",
  "Closed amount": "Montant clôturé",
  "Close month": "Clôturer le mois",
  "Closing…": "Clôture…",
  "Month closed.": "Mois clôturé.",
  "No payment recorded for this month.": "Aucun paiement enregistré pour ce mois.",
  "Recorded by": "Enregistré par",
  "Voided by": "Invalidé par",
  "Voiding…": "Invalidation…",
  "Payment voided.": "Paiement invalidé.",
  Deal: "Contrat",
  "In effect since": "En vigueur depuis",
  "Online-payment commission": "Commission sur les paiements en ligne",
  "The deal replaces the commission: this business's platform fee is 0%.":
    "Le contrat remplace la commission : les frais de plateforme de cette entreprise sont de 0 %.",
  "The commission is kept alongside the deal.": "La commission est conservée en plus du contrat.",
  "Keep the commission": "Garder la commission",
  "The deal replaces it": "Le contrat la remplace",
  "The deal now replaces the commission.": "Le contrat remplace désormais la commission.",
  "The commission is back alongside the deal.": "La commission s’applique de nouveau en plus du contrat.",
  "Deal history": "Historique du contrat",
  "No deal recorded yet.": "Aucun contrat enregistré pour l’instant.",
  "In effect from": "En vigueur à partir de",
  Saved: "Enregistré le",
  "No deal for this month.": "Aucun contrat pour ce mois.",
  "No charges: nothing owed from this month.": "Aucuns frais : rien n’est dû à partir de ce mois.",
  "Month by month": "Mois par mois",
  "Unpaid to date (closed months):": "Impayé à ce jour (mois clôturés) :",
  "No month closed or paid yet.": "Aucun mois clôturé ou payé pour l’instant.",
  "One rate card on every business with a deal or activity this month. Nothing is saved.":
    "Une grille de tarifs appliquée à chaque entreprise ayant un contrat ou une activité ce mois-ci. Rien n’est enregistré.",
  "Rate card": "Grille de tarifs",
  "With this rate card in": "Avec cette grille en",
  "With this rate card": "Avec cette grille",
  "No business had a deal or activity this month.":
    "Aucune entreprise n’avait de contrat ni d’activité ce mois-ci.",
  "Some records are still being counted. Calculate again in a moment.":
    "Certaines données sont encore en cours de comptage. Recalculez dans un instant.",
  Card: "Carte",
  "Bank transfer": "Virement bancaire",
  "Nothing owed": "Rien à payer",
  "Only finance admins can read bills.": "Seuls les administrateurs finance peuvent consulter les montants dus.",
  "Only super admins can change bills.": "Seuls les super administrateurs peuvent modifier la facturation.",
  "Unknown business.": "Entreprise inconnue.",
  "Choose a month.": "Choisissez un mois.",
  "Check the deal and try again.": "Vérifiez le contrat et réessayez.",
  "Choose how the charge is counted.": "Choisissez comment les frais sont comptés.",
  "Enter a minimum of $0 or more.": "Saisissez un minimum de 0 $ ou plus.",
  "Enter a cap greater than $0.": "Saisissez un plafond supérieur à 0 $.",
  "Choose the month the deal starts.": "Choisissez le mois où le contrat commence.",
  "A deal can start up to 24 months back or 12 months ahead.":
    "Un contrat peut commencer jusqu’à 24 mois en arrière ou 12 mois à l’avance.",
  "That month is closed. Start the deal in an open month.":
    "Ce mois est clôturé. Faites commencer le contrat dans un mois ouvert.",
  "This business has too many deal changes.": "Cette entreprise a trop de changements de contrat.",
  "Choose keep or replace.": "Choisissez garder ou remplacer.",
  "Choose the day it was paid (not in the future).": "Choisissez le jour du paiement (pas dans le futur).",
  "Choose how it was paid.": "Choisissez le mode de paiement.",
  "A month can be closed once it is over.": "Un mois ne peut être clôturé qu’une fois terminé.",
  "This month is already closed.": "Ce mois est déjà clôturé.",
  "This month is not closed.": "Ce mois n’est pas clôturé.",
  "That is more than this month still owes.": "C’est plus que ce qui reste dû pour ce mois.",
  "This month has too many payments.": "Ce mois a trop de paiements.",
  "Some records are still being counted. Try again in a moment.":
    "Certaines données sont encore en cours de comptage. Réessayez dans un instant.",
  "That payment was already voided.": "Ce paiement a déjà été invalidé.",
  "Unknown payment.": "Paiement inconnu.",
  "That did not work. Try again.": "Cela n’a pas fonctionné. Réessayez.",
});

// Business assistant chat panel (assistant-panel.tsx). "Assistant" is spelled
// the same in both languages, so it is deliberately absent - an identity entry
// would break the convergence guarantee this file's test enforces.
Object.assign(TEXT_TRANSLATIONS, {
  "Chat help for daily operations":
    "Aide par chat pour les opérations quotidiennes",
  Declined: "Refusé",
  "What the assistant can do": "Ce que l’assistant peut faire",
  "Check which cars are parked and their payment status.":
    "Vérifiez quelles voitures sont stationnées et le statut de leur paiement.",
  "Record a walk-up parking entry for a customer.":
    "Enregistrez un stationnement sans réservation pour un client.",
  "Mark a parking as paid or re-check a payment link.":
    "Marquez un stationnement comme payé ou revérifiez un lien de paiement.",
  "Add tracking updates to a shipment.":
    "Ajoutez des mises à jour de suivi à une expédition.",
  "Every change is shown here for your confirmation before it runs.":
    "Chaque modification est affichée ici pour votre confirmation avant d’être exécutée.",
  "The assistant is typing...": "L’assistant écrit...",
  "Ends": "Se termine le",
  "Cancel payment link": "Annuler le lien de paiement",
  "Payment link cancelled.": "Lien de paiement annulé.",
  "This payment link was already cancelled.": "Ce lien de paiement était déjà annulé.",
  "The payment link could not be cancelled.": "Le lien de paiement n’a pas pu être annulé.",
  "Paid records cannot be edited": "Les enregistrements payés ne peuvent pas être modifiés",
  // Server-returned assistant errors reach the bubble verbatim, so they need
  // entries here too or a French user reads an English failure.
  "The assistant is not configured yet": "L’assistant n’est pas encore configuré",
  "The assistant is unavailable": "L’assistant est indisponible",
  "Paid": "Payé",
  "Not paid": "Non payé",
  "This link was already used to pay. Nothing further is owed.":
    "Ce lien a déjà servi au paiement. Plus rien n’est dû.",
  "The assistant could not reply. Try again.":
    "L’assistant n’a pas pu répondre. Réessayez.",
  "The assistant is unavailable in preview mode.":
    "L’assistant est indisponible en mode aperçu.",
  // Floating assistant bubble (assistant-widget.tsx). Its header title is the
  // bare word "Assistant", which is identical in French, so it stays out of
  // this dictionary; the subtitle reuses "Chat help for daily operations"
  // above rather than adding a second wording for the same idea.
  "Open the assistant": "Ouvrir l’assistant",
  "Close the assistant": "Fermer l’assistant",
  // Parked cars: printable paper, and the one filter that answers both
  // "where is this car" and "have we been paid". "Paid", "Not paid" and
  // "Payment" are already above — repeating them here would be a duplicate
  // key, not a second entry.
  "Parking status": "Statut du stationnement",
  "Print receipt": "Imprimer le reçu",
  "Print invoice": "Imprimer la facture",
  "Preparing...": "Préparation en cours...",
  "Open the document": "Ouvrir le document",
  "The document could not be prepared.":
    "Le document n’a pas pu être préparé.",
  "The document is not ready yet. Try again in a moment.":
    "Le document n’est pas encore prêt. Réessayez dans un instant.",
  "Your browser blocked the document window. Allow pop-ups for this site, or use the link on the card.":
    "Votre navigateur a bloqué la fenêtre du document. Autorisez les fenêtres contextuelles pour ce site ou utilisez le lien sur la fiche.",
  // Full edit of a walk-up parking, and re-sending a link that never landed.
  // "Start date", "End date", "Payment link", "Customer email", "Customer
  // phone", "Owner name" and "Save changes" are already in the dictionary
  // above — repeating them here would be a duplicate key, not a second entry.
  "Payment method": "Mode de paiement",
  "Direct payment (Zelle or cash)": "Paiement direct (Zelle ou espèces)",
  "Resend link": "Renvoyer le lien",
  "Nobody was contacted: this customer has no email address or phone number on file. Add one, then re-send.":
    "Personne n'a été contacté : ce client n'a ni adresse e-mail ni numéro de téléphone enregistré. Ajoutez-en un, puis renvoyez le lien.",
  "Payment link re-sent by email.": "Lien de paiement renvoyé par courriel.",
  "Payment link re-sent by text.": "Lien de paiement renvoyé par SMS.",
  "Payment link re-sent by email and text.":
    "Lien de paiement renvoyé par courriel et par SMS.",
  "The payment link could not be re-sent.":
    "Le lien de paiement n’a pas pu être renvoyé.",
  "The parking record could not be updated.":
    "Le dossier de stationnement n’a pas pu être mis à jour.",
  "Open a parking record to edit it.":
    "Ouvrez un dossier de stationnement pour le modifier.",
  "This parking has been paid for and can no longer be edited.":
    "Ce stationnement a été payé et ne peut plus être modifié.",
  "The amount changed, so a new payment link was issued and the customer was notified of the new amount.":
    "Le montant a changé : un nouveau lien de paiement a été émis et le client a été informé du nouveau montant.",
  "The amount is recalculated from your parking rates when you save. If it changes on a payment-link parking, we issue a new link and tell the customer.":
    "Le montant est recalculé à partir de vos tarifs de stationnement lors de l’enregistrement. S’il change sur un stationnement avec lien de paiement, nous émettons un nouveau lien et prévenons le client.",
});

// Per-service platform commission overrides in the admin console
// (src/lib/business-service-fees.ts). The three source labels are the three
// levels functions/platform_fees.js resolves through, so they have to read as
// clearly distinct in French too - an admin who confuses them edits the wrong
// level.
Object.assign(TEXT_TRANSLATIONS, {
  "Per-service commission overrides": "Commissions spécifiques par service",
  "Inherit every service": "Hériter pour tous les services",
  "A rate set here applies to one service only. Every other service keeps the blanket rate for this business, and services with no rate of their own fall back to the platform default.":
    "Un taux défini ici s’applique à un seul service. Tous les autres services conservent le taux global de cette entreprise, et les services sans taux propre reviennent à la valeur par défaut de la plateforme.",
  "Leave a box empty to inherit": "Laissez une case vide pour hériter",
  "An empty box removes the override; 0% is a real rate that takes nothing.":
    "Une case vide supprime la dérogation ; 0 % est un taux réel qui ne prélève rien.",
  "Select a business to review and edit its per-service commissions.":
    "Sélectionnez une entreprise pour consulter et modifier ses commissions par service.",
  "No businesses match your search.":
    "Aucune entreprise ne correspond à votre recherche.",
  "Business options": "Options d’entreprise",
  "Search or choose a business": "Rechercher ou choisir une entreprise",
  "Effective rate": "Taux effectif",
  "In force": "Niveau appliqué",
  "Override (%)": "Dérogation (%)",
  "Service override": "Dérogation par service",
  "Business rate": "Taux de l’entreprise",
  "Platform default": "Valeur par défaut de la plateforme",
  "Inherited from": "Hérité de",
  Inherit: "Hériter",
  "commission override percent": "pourcentage de la commission spécifique",
  "Car deposit": "Acompte de voiture",
  "Hold extension": "Prolongation de blocage",
  "Enter a commission of at least 0% and under 100%, or leave it empty to inherit.":
    "Saisissez une commission d’au moins 0 % et inférieure à 100 %, ou laissez le champ vide pour hériter.",
  "Service commission saved": "Commission du service enregistrée",
  "Service commission cleared": "Commission du service supprimée",
  "Per-service commissions cleared": "Commissions par service supprimées",
});

// Platform commission summary on the admin Finance page. The page used to show
// only gross, customer-facing amounts, so the owner could not tell what the
// platform itself had made; these are the strings that finally say it.
// "Business", "Service", "Pending", "Records", "Unassigned business" and the
// five service names are already in the dictionary above — repeating them here
// would be duplicate keys, not second entries.
Object.assign(TEXT_TRANSLATIONS, {
  "What the platform has earned, and anything waiting on a decision.":
    "Ce que la plateforme a gagné, et ce qui attend une décision.",
  "Commission & returns": "Commissions et remboursements",
  "Businesses earning": "Entreprises génératrices",
  "Show everything again": "Tout réafficher",
  "Show every business again": "Réafficher toutes les entreprises",
  "Show every service again": "Réafficher tous les services",
  "Platform commission": "Commission de la plateforme",
  "Commission earned": "Commission encaissée",
  "Commission pending": "Commission en attente",
  "Gross volume": "Volume brut",
  "Not commissionable": "Sans commission",
  "Collected from orders the customer has paid":
    "Encaissée sur les commandes déjà payées par le client",
  "Expected once these customers pay":
    "Attendue une fois que ces clients auront payé",
  "What customers were charged, not platform income":
    "Ce qui a été facturé aux clients, et non les revenus de la plateforme",
  "Direct and Zelle payments the platform never bills":
    "Paiements directs et Zelle que la plateforme ne facture jamais",
  "Direct and Zelle payments are recorded so the business has paper, but the platform never bills them and takes no cut, so they are counted here and nowhere else.":
    "Les paiements directs et Zelle sont enregistrés pour que l’entreprise ait une trace, mais la plateforme ne les facture jamais et ne prend aucune commission : ils sont comptés ici et nulle part ailleurs.",
  "No commission has been recorded yet. Once a business takes a paid order, what the platform earned appears here.":
    "Aucune commission n’a encore été enregistrée. Dès qu’une entreprise reçoit une commande payée, ce que la plateforme a gagné apparaît ici.",
  "Commission over time": "Commission dans le temps",
  "Commission by business": "Commission par entreprise",
  "Commission by service": "Commission par service",
  "Commission share": "Part de la commission",
  Earned: "Encaissé",
  // "Per day" is already in the dictionary above.
  "Per month": "Par mois",
  "No periods": "Aucune période",
  "No dated records yet, so there is nothing to chart.":
    "Aucun dossier daté pour l’instant : il n’y a rien à représenter.",
  "Show these numbers as a table": "Afficher ces chiffres sous forme de tableau",
  "Commission earned and pending per period":
    "Commission encaissée et en attente par période",
  "No business has produced a commissionable record yet.":
    "Aucune entreprise n’a encore produit de dossier donnant lieu à commission.",
  "No service has produced a commissionable record yet.":
    "Aucun service n’a encore produit de dossier donnant lieu à commission.",
  // Prefixed at runtime by a record count, so only the fixed tail is a key.
  "records carry no usable date, so they are in the totals above but not in this chart.":
    "dossiers ne portent aucune date exploitable : ils figurent dans les totaux ci-dessus mais pas dans ce graphique.",
});

// Car-viewing negotiation (functions/car_viewing.js + the two consoles). Both
// halves are here: the strings the consoles render themselves, and the
// sentences `actOnCarViewing` throws — those come back from the server already
// written for the reader and are shown verbatim, so they need French too or a
// French user gets an English refusal. "Viewing scheduled" and "Cancelled" are
// already in the dictionary above; repeating them would be duplicate keys.
Object.assign(TEXT_TRANSLATIONS, {
  // Statuses and who owes the reply.
  "Viewing requested": "Visite demandée",
  "Other times offered": "Autres horaires proposés",
  "Viewing declined": "Visite refusée",
  "Viewing request expired": "Demande de visite expirée",
  "Viewing appointment": "Rendez-vous de visite",
  "Viewing status": "Statut de la visite",
  "Agreed time": "Horaire convenu",
  "Waiting on": "En attente de",
  "Waiting on the seller": "En attente du vendeur",
  "Waiting on the buyer": "En attente de l’acheteur",
  "Your reply is needed": "Votre réponse est attendue",
  "Reply by": "Répondre avant le",
  // The times on the table, and the boxes for offering others.
  "Pick a time to accept": "Choisissez un horaire à accepter",
  "Times on the table": "Horaires proposés",
  "Too soon": "Trop proche",
  "Add another time": "Ajouter un autre horaire",
  "Time you would like": "Horaire souhaité",
  "Send these times": "Envoyer ces horaires",
  "Send this time": "Envoyer cet horaire",
  "Discard these times": "Abandonner ces horaires",
  "Discard this time": "Abandonner cet horaire",
  // Actions.
  "Accept this time": "Accepter cet horaire",
  "Offer other times": "Proposer d’autres horaires",
  "Offer a different time": "Proposer un autre horaire",
  "Propose a new time": "Proposer un nouvel horaire",
  Decline: "Refuser",
  "Viewing done": "Visite effectuée",
  "Cancel viewing": "Annuler la visite",
  "Negotiation history": "Historique des échanges",
  // The audit trail. Buyer and seller rather than you and them, because both
  // consoles read the same lines.
  "Buyer proposed a time": "L’acheteur a proposé un horaire",
  "Buyer accepted a time": "L’acheteur a accepté un horaire",
  "Buyer cancelled the viewing": "L’acheteur a annulé la visite",
  "Seller offered other times": "Le vendeur a proposé d’autres horaires",
  "Seller accepted a time": "Le vendeur a accepté un horaire",
  "Seller declined the request": "Le vendeur a refusé la demande",
  "Seller cancelled the viewing": "Le vendeur a annulé la visite",
  "Viewing updated": "Visite mise à jour",
  // What the consoles say after an action.
  "Viewing confirmed.": "Visite confirmée.",
  "Viewing cancelled.": "Visite annulée.",
  "Viewing declined.": "Visite refusée.",
  "Viewing marked completed.": "Visite marquée comme terminée.",
  "Times sent to the buyer.": "Horaires envoyés à l’acheteur.",
  "Your time was sent to the seller.": "Votre horaire a été envoyé au vendeur.",
  "The viewing could not be updated. Try again.":
    "La visite n’a pas pu être mise à jour. Réessayez.",
  // Why fewer actions than usual are on offer.
  "This viewing is closed. Nothing more can be arranged on it.":
    "Cette visite est close. Plus rien ne peut y être organisé.",
  "Nobody answered in time, so this proposal can no longer be used.":
    "Personne n’a répondu à temps : cette proposition n’est plus utilisable.",
  "This listing is no longer active, so no new time can be agreed. Cancelling is still possible.":
    "Cette annonce n’est plus active : aucun nouvel horaire ne peut être convenu. L’annulation reste possible.",
  "Viewings cannot be changed within an hour of the appointment.":
    "Une visite ne peut pas être modifiée dans l’heure qui précède le rendez-vous.",
  "You have offered as many times as this booking allows. Take one of the times on the table, or cancel the viewing.":
    "Vous avez proposé autant d’horaires que cette réservation le permet. Retenez l’un des horaires proposés ou annulez la visite.",
  // Refusals thrown by actOnCarViewing, shown to the user exactly as they
  // arrive. The wording matches VIEWING_ERROR_MESSAGES on the server.
  "This record is not a viewing appointment":
    "Ce dossier n’est pas un rendez-vous de visite",
  "This viewing is already closed": "Cette visite est déjà close",
  "This proposal has expired. Please propose a new time":
    "Cette proposition a expiré. Proposez un nouvel horaire",
  "You are waiting on the other party to respond":
    "Vous attendez la réponse de l’autre partie",
  "You cannot take that action on this viewing":
    "Vous ne pouvez pas effectuer cette action sur cette visite",
  "Choose one of the times that was offered":
    "Choisissez l’un des horaires proposés",
  "Viewing times must be more than an hour away":
    "Les horaires de visite doivent être à plus d’une heure",
  "Viewings cannot be changed within an hour of the appointment":
    "Une visite ne peut pas être modifiée dans l’heure qui précède le rendez-vous",
  "This car is no longer available to view":
    "Cette voiture n’est plus disponible à la visite",
  "This has gone back and forth enough - accept a time, decline, or cancel":
    "Les échanges ont assez duré : acceptez un horaire, refusez ou annulez",
  "Too many times offered at once": "Trop d’horaires proposés à la fois",
  "Choose a viewing time": "Choisissez un horaire de visite",
  "That viewing time is not valid": "Cet horaire de visite n’est pas valide",
  "Unknown action": "Action inconnue",
  "Action not allowed": "Action non autorisée",
  "Viewing not found": "Visite introuvable",
  "Viewing and action are required": "La visite et l’action sont obligatoires",
});

// What is in the parcel, what it is worth, and who stands behind it. Three
// screens share these strings: the business's own settings, the freight
// booking form, and the card a customer compares businesses on. The category
// names and hints come back from the server (functions/freight_categories.js)
// and are rendered verbatim, so they need French here or a French customer
// picks from an English list.
Object.assign(TEXT_TRANSLATIONS, {
  // The platform's category list, as both consoles show it.
  "General goods": "Marchandises générales",
  "Household items, gifts, anything not listed below":
    "Articles ménagers, cadeaux, tout ce qui n’est pas listé ci-dessous",
  "Clothes and fabric": "Vêtements et tissus",
  "Clothing, shoes, cloth, bedding":
    "Vêtements, chaussures, tissu, literie",
  Food: "Alimentation",
  "Dry and packaged food only":
    "Aliments secs et emballés uniquement",
  "Papers, certificates, printed matter":
    "Papiers, certificats, imprimés",
  "Cosmetics and liquids": "Cosmétiques et liquides",
  "Creams, perfumes, hair products":
    "Crèmes, parfums, produits capillaires",
  Electronics: "Électronique",
  "Phones, laptops, tablets, chargers":
    "Téléphones, ordinateurs portables, tablettes, chargeurs",
  "Fragile items": "Objets fragiles",
  "Glass, ceramics, anything breakable":
    "Verre, céramique, tout ce qui est cassable",
  // The business's settings card.
  "Freight · what you carry": "Fret · ce que vous transportez",
  "Price each kind of goods, and say whether you pay for a parcel you lose.":
    "Tarifez chaque type de marchandise et indiquez si vous remboursez un colis perdu.",
  "Item categories": "Catégories d’articles",
  "Categories are how a customer finds the thing they are sending. The list is the platform’s, so a customer can compare you with another business on the same words.":
    "Les catégories permettent au client de retrouver ce qu’il envoie. La liste appartient à la plateforme, afin qu’un client puisse vous comparer à une autre entreprise avec les mêmes mots.",
  "What each thing costs is set on the item itself, under “What you carry, and what it costs” below.":
    "Le prix de chaque chose se règle sur l’article lui-même, sous « Ce que vous transportez, et ce que cela coûte » ci-dessous.",
  "Your own categories": "Vos propres catégories",
  "Add one only for goods the standard list genuinely misses - auto parts, building materials, live plants.":
    "N’en ajoutez que pour des marchandises que la liste standard oublie vraiment : pièces auto, matériaux de construction, plantes vivantes.",
  "Customers see your extra rows after the standard ones. Up to 6.":
    "Les clients voient vos lignes supplémentaires après les lignes standard. Jusqu’à 6.",
  "Category name": "Nom de la catégorie",
  "What it covers": "Ce qu’elle couvre",
  "Remove this category": "Supprimer cette catégorie",
  "Add a category": "Ajouter une catégorie",
  "If a parcel is lost": "Si un colis est perdu",
  "Nothing extra is charged for this. You price each item above according to what it is worth to carry, so the risk is already in your rate.":
    "Rien n’est facturé en plus pour cela. Vous fixez le prix de chaque article ci-dessus selon ce qu’il vaut à transporter : le risque est donc déjà dans votre tarif.",
  "If you cover parcels and one goes missing, you make good on it with the customer. If you do not cover them, the customer gets nothing back, and they are told so before they book.":
    "Si vous couvrez les colis et que l’un d’eux disparaît, vous dédommagez le client. Si vous ne les couvrez pas, le client ne reçoit rien, et il en est informé avant de réserver.",
  "You make good on the parcel, not Laawol, and the policy in force on the day the customer booked is the one that is judged.":
    "C’est vous qui dédommagez pour le colis, pas Laawol, et c’est la politique en vigueur le jour de la réservation du client qui fait foi.",
  "Do you pay for a lost parcel?": "Remboursez-vous un colis perdu ?",
  "No, parcels are not covered": "Non, les colis ne sont pas couverts",
  "Yes, I cover a parcel I lose": "Oui, je couvre un colis que je perds",
  // Delivering the parcel to the receiver's own address at the destination.
  "Do you deliver to the receiver at the destination?":
    "Livrez-vous au destinataire à l’arrivée ?",
  "By default the receiver collects the parcel from you at the destination. If you deliver, customers of yours can choose that at booking and give the receiver’s address.":
    "Par défaut, le destinataire récupère le colis chez vous à l’arrivée. Si vous livrez, vos clients peuvent le choisir à la réservation et indiquer l’adresse du destinataire.",
  "Each fee is flat - the same wherever in that place you take it - and is added to what the customer pays at booking. It is not recalculated when you confirm the weight.":
    "Chaque tarif est forfaitaire — le même où que vous alliez dans cet endroit — et s’ajoute à ce que le client paie à la réservation. Il n’est pas recalculé lorsque vous confirmez le poids.",
  "The receiver collects it from us": "Le destinataire le récupère chez nous",
  "We can deliver to their address": "Nous pouvons livrer à son adresse",
  // The places a business delivers to at one destination, priced one by one.
  "Places you deliver to, and what each costs":
    "Les endroits où vous livrez, et le prix de chacun",
  "List the quartiers you serve and the fee for each: Cosa $20, Koloma $10. The customer picks one at booking and pays that fee.":
    "Listez les quartiers que vous desservez et le tarif de chacun : Cosa 20 $, Koloma 10 $. Le client en choisit un à la réservation et paie ce tarif.",
  "Leave the list empty to charge one price anywhere in this country instead.":
    "Laissez la liste vide pour appliquer un seul tarif partout dans ce pays.",
  "Place name": "Nom de l’endroit",
  "Delivery fee (USD)": "Frais de livraison (USD)",
  "Add a place": "Ajouter un endroit",
  "Delivery fee anywhere in this country (USD)":
    "Frais de livraison partout dans ce pays (USD)",
  "Add somewhere you deliver to, or turn delivery off.":
    "Ajoutez un endroit où vous livrez, ou désactivez la livraison.",
  "A delivery fee must be between $0 and $500.":
    "Des frais de livraison doivent être compris entre 0 $ et 500 $.",
  "Every place you deliver to needs a name.":
    "Chaque endroit où vous livrez a besoin d’un nom.",
  "You can list up to 40 places.":
    "Vous pouvez lister jusqu’à 40 endroits.",
  "Two places on the list share the same name.":
    "Deux endroits de la liste portent le même nom.",
  "Choose where the parcel is being delivered to.":
    "Choisissez où le colis est livré.",
  // Refusals the settings form raises before the server can.
  "You can add up to 6 categories of your own.":
    "Vous pouvez ajouter jusqu’à 6 catégories qui vous sont propres.",
  "Give every item category you add a name.":
    "Donnez un nom à chaque catégorie d’articles que vous ajoutez.",
  "A category you add cannot reuse the name of a standard category.":
    "Une catégorie que vous ajoutez ne peut pas reprendre le nom d’une catégorie standard.",
  "Two of the categories you added have the same name. Give each one its own.":
    "Deux des catégories que vous avez ajoutées portent le même nom. Donnez-en un propre à chacune.",
  // Each row: what this business carries, and what it costs.
  "What you carry, and what it costs":
    "Ce que vous transportez, et ce que cela coûte",
  "Each row says what you charge to carry that thing. An item you have not listed cannot be booked instantly; the customer asks you for a quote instead.":
    "Chaque ligne indique ce que vous facturez pour transporter cette chose. Un article que vous n’avez pas listé ne peut pas être réservé immédiatement ; le client vous demande alors un devis.",
  "A known object can have a set price - “iPhone 16, $50” - and the customer is never asked what it weighs. Goods that vary every time are priced by weight at your rate for the destination.":
    "Un objet connu peut avoir un prix fixe — « iPhone 16, 50 $ » — et on ne demande jamais au client ce qu’il pèse. Les marchandises qui varient à chaque fois sont tarifées au poids, à votre tarif pour la destination.",
  "Cover is a separate question, answered once above for every parcel you carry. The customer is charged nothing for it, so price each row for what it is worth to you to carry.":
    "La couverture est une question à part, à laquelle vous répondez une seule fois ci-dessus pour tous les colis que vous transportez. Le client ne paie rien pour cela, alors tarifez chaque ligne selon ce qu’elle vaut à transporter pour vous.",
  "A row you list but never price behaves the same way as one you never listed: the customer asks you for a price, and you answer it under Price requests.":
    "Une ligne que vous listez sans jamais la tarifer se comporte comme une ligne jamais listée : le client vous demande un prix, et vous y répondez sous Demandes de prix.",
  "How is this priced?": "Comment est-ce tarifé ?",
  "A set price": "Un prix fixe",
  "By weight": "Au poids",
  "Price (USD)": "Prix (USD)",
  "Covers up to (kg)": "Couvre jusqu’à (kg)",
  "Leave this blank and your price covers the parcel however heavy it is.":
    "Laissez ce champ vide et votre prix couvre le colis quel que soit son poids.",
  "Give a weight and you weigh it at drop-off: anything over that is charged at your per-kg rate for the destination, on top of the price.":
    "Indiquez un poids et vous le pesez au dépôt : tout ce qui dépasse est facturé à votre tarif au kilo pour la destination, en plus du prix.",
  "Any weight": "Quel que soit le poids",
  "Anything else in this category": "Tout le reste de cette catégorie",
  "Price it and everything in this category you did not name is bookable at that price.":
    "Tarifez-le et tout ce que vous n’avez pas nommé dans cette catégorie devient réservable à ce prix.",
  "Leave it unpriced and a customer sending something you did not list asks you for a price instead, and you answer it under Price requests.":
    "Laissez-le sans tarif et un client qui envoie une chose que vous n’avez pas listée vous demande un prix, auquel vous répondez sous Demandes de prix.",
  "Ask me for a price": "Demandez-moi un prix",
  "What it is": "Ce que c'est",
  "Add an item": "Ajouter un article",
  "No items yet": "Aucun article pour l’instant",
  // The freight booking form.
  "What are you sending?": "Qu’envoyez-vous ?",
  "does not pay for a lost parcel.": "ne rembourse pas un colis perdu.",
  "Nothing is charged for protection, and nothing is owed if the parcel goes missing.":
    "Rien n’est facturé pour la protection, et rien n’est dû si le colis disparaît.",
  "If this is lost,": "En cas de perte,",
  "pays you back for it. The business pays you, not Laawol.":
    "vous rembourse pour celui-ci. C’est l’entreprise qui vous paie, pas Laawol.",
  "What you are sending": "Ce que vous envoyez",
  // A known object has one published price, so no weight is ever asked for.
  "Set price": "Prix fixe",
  "is the set price for this item.": "est le prix fixe pour cet article.",
  // The same sentence when the row has a name the business typed.
  "is the set price for": "est le prix fixe pour",
  "It covers up to": "Il couvre jusqu’à",
  "kg. The business weighs it at drop-off, and anything over that is charged at":
    "kg. L’entreprise le pèse au dépôt, et tout ce qui dépasse est facturé à",
  "It covers the parcel whatever it weighs.":
    "Il couvre le colis quel que soit son poids.",
  "Covers up to": "Couvre jusqu’à",
  "Over that, per kg": "Au-delà, par kg",
  "This price is final for this item.":
    "Ce prix est définitif pour cet article.",
  "The business weighs it at drop-off and charges per kg for anything over the included weight.":
    "L’entreprise le pèse au dépôt et facture au kilo tout ce qui dépasse le poids inclus.",
  "This item has a set price that covers up to":
    "Cet article a un prix fixe qui couvre jusqu’à",
  "kg. The business weighs the parcel at drop-off, and if it comes in heavier, Laawol will try to automatically charge the card you use today for the extra kilos at":
    "kg. L’entreprise pèse le colis au dépôt, et s’il est plus lourd, Laawol tentera de débiter automatiquement la carte utilisée aujourd’hui pour les kilos supplémentaires à",
  "/ kg. If that charge doesn’t go through, you’ll need to open the app to complete payment before your shipment can continue.":
    "/ kg. Si ce débit échoue, vous devrez ouvrir l’application pour finaliser le paiement avant que votre expédition puisse continuer.",
  "This item has a set price that covers the parcel whatever it weighs. Nothing is weighed and nothing is settled afterwards - what you pay today is the whole price.":
    "Cet article a un prix fixe qui couvre le colis quel que soit son poids. Rien n’est pesé et rien n’est régularisé ensuite : ce que vous payez aujourd’hui est le prix complet.",
  // Where the parcel ends up at the destination.
  "Where does the receiver get it?": "Où le destinataire le récupère-t-il ?",
  "The receiver collects it": "Le destinataire le récupère",
  "Deliver it to their address": "Le livrer à son adresse",
  "The business takes the parcel to the receiver once it arrives.":
    "L’entreprise apporte le colis au destinataire dès son arrivée.",
  "The receiver picks the parcel up from the business at the destination.":
    "Le destinataire récupère le colis auprès de l’entreprise à l’arrivée.",
  "Where is it being delivered to?": "Où est-il livré ?",
  "Choose a place": "Choisissez un endroit",
  "The business delivers to these places, and each has its own fee.":
    "L’entreprise livre à ces endroits, et chacun a son propre tarif.",
  "Receiver’s address": "Adresse du destinataire",
  "Include the neighbourhood and a landmark nearby, so the driver can find it by asking.":
    "Indiquez le quartier et un point de repère proche, pour que le chauffeur puisse le trouver en demandant.",
  "At the destination": "À l’arrivée",
  "Delivery to the receiver": "Livraison au destinataire",
  "Deliver to the receiver": "Livrer au destinataire",
  "Address not provided": "Adresse non fournie",
  "collected at booking": "encaissé à la réservation",
  "Out for delivery": "En cours de livraison",
  "Landed, and on its way to the receiver's address":
    "Arrivé, et en route vers l’adresse du destinataire",
  "Delivered to the receiver's address":
    "Livré à l’adresse du destinataire",
  // The one line that lets a customer compare cover before choosing.
  "Protection": "Protection",
  "Protection included": "Protection incluse",
  "Pays you back if it is lost": "Vous rembourse en cas de perte",
  "This business does not pay for a lost parcel":
    "Cette entreprise ne rembourse pas un colis perdu",
  "Free": "Offert",
  // The item picker's last row, and the one that always leads somewhere.
  "What is the item?": "Quel est l’article ?",
  "Choose the item": "Choisissez l’article",
  "Something else": "Autre chose",
  // Asking the businesses on the route what they charge, when nobody has
  // published a price for this parcel.
  "Ask for a price": "Demander un prix",
  "No business on this route has priced this parcel.":
    "Aucune entreprise sur cet itinéraire n’a tarifé ce colis.",
  "Describe it and every approved business on this route can answer with what it charges and whether it covers it if it is lost.":
    "Décrivez-le et chaque entreprise approuvée sur cet itinéraire peut répondre avec son tarif et si elle le couvre en cas de perte.",
  "The more the business knows, the closer the price it can give you.":
    "Plus l’entreprise en sait, plus le prix qu’elle vous donne sera juste.",
  "Weight (kg), if you know it": "Poids (kg), si vous le connaissez",
  "Sign in to ask for a price": "Connectez-vous pour demander un prix",
  "Sending your request...": "Envoi de votre demande...",
  "The price request could not be sent. Try again.":
    "La demande de prix n’a pas pu être envoyée. Réessayez.",
  "We couldn’t load your price requests. Try again.":
    "Nous n’avons pas pu charger vos demandes de prix. Réessayez.",
  "Some prices could not be loaded. Try again.":
    "Certains prix n’ont pas pu être chargés. Réessayez.",
  "You chose a price": "Vous avez choisi un prix",
  "Waiting for prices": "En attente de prix",
  Reference: "Référence",
  "Your parcel": "Votre colis",
  "The businesses on this route have your request. Each one that answers appears here, and you will be told when a price arrives.":
    "Les entreprises de cet itinéraire ont votre demande. Chacune qui répond apparaît ici, et vous serez prévenu dès qu’un prix arrive.",
  "Price to send it": "Prix pour l’envoyer",
  "Accept this price": "Accepter ce prix",
  "Accepting...": "Acceptation...",
  Chosen: "Choisi",
  "Not chosen": "Non retenu",
  "That price could not be accepted. Try again.":
    "Ce prix n’a pas pu être accepté. Réessayez.",
  // The business side of the same conversation.
  "Booked shipments": "Expéditions réservées",
  "Price requests": "Demandes de prix",
  "No one is waiting on a price": "Personne n’attend de prix",
  "When a customer asks what you charge for something you have not listed, it arrives here and you answer with a number.":
    "Quand un client demande votre tarif pour une chose que vous n’avez pas listée, la demande arrive ici et vous répondez par un montant.",
  "You answered": "Vous avez répondu",
  "Waiting on you": "En attente de votre réponse",
  Category: "Catégorie",
  "Weight given": "Poids indiqué",
  "Not given": "Non indiqué",
  Asked: "Demandé le",
  "No description given": "Aucune description fournie",
  "What you charge (USD)": "Ce que vous facturez (USD)",
  "Do you cover this parcel if it is lost?":
    "Couvrez-vous ce colis en cas de perte ?",
  "No, I do not cover this parcel": "Non, je ne couvre pas ce colis",
  "Yes, I cover this parcel": "Oui, je couvre ce colis",
  "This parcel is not in your item list, so this price carries its own promise. Say no and the customer is told plainly that you do not cover it.":
    "Ce colis ne figure pas dans votre liste d’articles, donc ce prix porte son propre engagement. Répondez non et le client est clairement informé que vous ne le couvrez pas.",
  "The customer is charged nothing for it, so price the parcel for what it is worth to you to carry.":
    "Le client ne paie rien pour cela, alors tarifez le colis selon ce qu’il vaut à transporter pour vous.",
  "Note for the customer (optional)": "Note pour le client (facultatif)",
  "Send your price": "Envoyer votre prix",
  "Change your price": "Modifier votre prix",
  "Sending your price...": "Envoi de votre prix...",
  // docs/ARRIVE_BY.md: "When do you need it?" and "Arrives in about".
  "When do you need it?": "Pour quand en avez-vous besoin ?",
  "No rush": "Pas pressé",
  "By a date": "Avant une date",
  "Choose the date": "Choisissez la date",
  "Before New Year": "Avant le Nouvel An",
  "Before Korité": "Avant la Korité",
  "Before Tabaski": "Avant la Tabaski",
  "Sea usually takes 4 to 8 weeks. Air is faster.": "Par mer, c'est souvent 4 à 8 semaines. L'avion est plus rapide.",
  "This is very soon. The companies will tell you if they can.": "C'est très bientôt. Les entreprises vous diront si elles peuvent.",
  "Switch to Air": "Passer à l'avion",
  "When you need it": "Pour quand",
  "Arrives in about": "Arrive en environ",
  "Counting from drop-off": "À compter du dépôt",
  "Choose how long it takes to arrive.": "Choisissez le délai d'arrivée.",
  "Answer Yes, Maybe or Too late.": "Répondez Oui, Peut-être ou Trop tard.",
  "Estimate, not a promise": "Estimation, pas une promesse",
  "Maybe": "Peut-être",
  "Too late": "Trop tard",
  "Your price was sent to the customer.":
    "Votre prix a été envoyé au client.",
  "The price could not be sent. Try again.":
    "Le prix n’a pas pu être envoyé. Réessayez.",
  // What the callable refuses a quote for, in the same words it uses.
  "Enter what you charge to send this":
    "Saisissez ce que vous facturez pour envoyer cela",
  "That price is outside what this platform handles":
    "Ce prix dépasse ce que cette plateforme traite",
  "Say whether you cover this parcel if it is lost":
    "Indiquez si vous couvrez ce colis en cas de perte",
  "Keep the note under 1000 characters":
    "Limitez la note à 1000 caractères",
  "Describe what is being sent": "Décrivez ce qui est envoyé",
  "Keep the description under 2000 characters":
    "Limitez la description à 2000 caractères",
  "That request could not be read":
    "Cette demande n’a pas pu être lue",
});

// The refusals a priced row raises. The row name is
// whatever the business typed into it, so only the sentence around the name
// is known ahead of time and substring translation carries the rest.
Object.assign(TEXT_TRANSLATIONS, {
  "enter a set price between $0.01 and $10,000.":
    "saisissez un prix fixe entre 0,01 $ et 10 000 $.",
  "the weight the price covers must be between 0 and 200 kg.":
    "le poids couvert par le prix doit être compris entre 0 et 200 kg.",
  "anything else": "tout le reste",
  // The fulfillment queue, where a set-price parcel never meets a scale.
  Pricing: "Tarification",
  "This shipment has a set price. Fulfillment unlocks once payment settles.":
    "Cette expédition a un prix fixe. Le traitement se débloque dès que le paiement est régularisé.",
});

Object.assign(TEXT_TRANSLATIONS, {
  "No sign-in required": "Aucune connexion requise",
  "Track a booking": "Suivre une commande",
  "Enter the number from your Laawol confirmation or receipt.":
    "Saisissez le numéro indiqué dans votre confirmation ou reçu Laawol.",
  "Booking lookup": "Recherche de commande",
  "Use a Laawol code such as BS-K7M4P2.":
    "Utilisez un code Laawol comme BS-K7M4P2.",
  "Booking or tracking number": "Numéro de réservation ou de suivi",
  "Spaces and lowercase letters are accepted.":
    "Les espaces et les lettres minuscules sont acceptés.",
  "Checking your tracking number…": "Recherche de votre numéro de suivi…",
  Track: "Suivre",
  "Enter a booking or tracking number.":
    "Saisissez un numéro de réservation ou de suivi.",
  "Enter a valid booking or tracking number.":
    "Saisissez un numéro de réservation ou de suivi valide.",
  "We couldn’t find that number. Check it and try again.":
    "Nous n’avons pas trouvé ce numéro. Vérifiez-le et réessayez.",
  "Too many attempts. Wait a few minutes and try again.":
    "Trop de tentatives. Attendez quelques minutes avant de réessayer.",
  "Tracking is unavailable right now. Try again.":
    "Le suivi est indisponible pour le moment. Réessayez.",
  "Tracking result": "Résultat du suivi",
  "Barrel shipment": "Expédition de baril",
  "Freight shipment": "Expédition de fret",
  "Car transport": "Transport de voitures",
  "Car parking": "Stationnement de voiture",
  "Shared barrel": "Baril partagé",
  "Freight quote request": "Demande de devis de fret",
  // A container line followed by its CL- code: loaded, at sea, landed.
  "Container shipment": "Expédition en conteneur",
  "Tracked shipment": "Envoi suivi",
  // The staff view of a package above the public tracking result
  // (package-staff-view.tsx, package-staff.ts). Mirrors the app's pkg* ARB
  // strings. "What it is", "Quantity", "Owner", "Receiver", "Container",
  // "Destination", "Sailed", "Arrived", "Business stock", "No phone" and the
  // WhatsApp summaries are already above.
  Package: "Colis",
  "Staff view": "Vue de l’équipe",
  "Loading the package…": "Chargement du colis…",
  "This package could not be loaded. Check your connection and try again.":
    "Ce colis n’a pas pu être chargé. Vérifiez votre connexion et réessayez.",
  "This code is not on any of your containers. The public tracking result is below.":
    "Ce code ne figure dans aucun de vos conteneurs. Le résultat du suivi public est ci-dessous.",
  "No container line has this code. The public tracking result is below.":
    "Aucune ligne de conteneur ne porte ce code. Le résultat du suivi public est ci-dessous.",
  "Only your team sees this. The customer's public tracking result is below.":
    "Seule votre équipe voit ceci. Le résultat du suivi public du client est ci-dessous.",
  Kind: "Nature",
  VIN: "NIV",
  "No name": "Sans nom",
  "No receiver recorded.": "Aucun destinataire enregistré.",
  "No destination yet": "Pas encore de destination",
  "Loading the container…": "Chargement du conteneur…",
  Call: "Appeler",
  "WhatsApp updates": "Mises à jour WhatsApp",
  "No update has been sent yet. The first goes out when the container sails.":
    "Aucune mise à jour envoyée pour l’instant. La première part quand le conteneur prend la mer.",
  "Last update: left port": "Dernière mise à jour : parti du port",
  "Last update: at the destination port": "Dernière mise à jour : au port de destination",
  "Last update: arrived": "Dernière mise à jour : arrivé",
  "Last update: ready for pickup": "Dernière mise à jour : prêt à récupérer",
  "Last update: received": "Dernière mise à jour : reçu",
  "Latest update": "Dernière mise à jour",
  // One person's outcome on the last update, as whole sentences.
  "Customer: sent": "Client : envoyée",
  "Customer: failed to send": "Client : échec de l’envoi",
  "Customer: waiting for WhatsApp to be connected": "Client : en attente de la connexion WhatsApp",
  "Customer: waiting for WhatsApp to approve the message": "Client : en attente de l’approbation du message par WhatsApp",
  "Customer: queued to send": "Client : en file d’attente",
  "Customer: sending": "Client : envoi en cours",
  "Customer: retrying after a failed try": "Client : nouvel essai après un échec",
  "Customer: not sent, no phone": "Client : non envoyée, pas de téléphone",
  "Customer: not sent, updates switched off": "Client : non envoyée, mises à jour désactivées",
  "Customer: not sent, the phone has no country code": "Client : non envoyée, le téléphone n’a pas d’indicatif pays",
  "Customer: not sent": "Client : non envoyée",
  "Receiver: sent": "Destinataire : envoyée",
  "Receiver: failed to send": "Destinataire : échec de l’envoi",
  // "Send again" and the counter warning (docs/WHATSAPP_RESEND.md).
  "Send again": "Renvoyer",
  "Sent again": "Renvoyé",
  "WhatsApp is not connected yet.": "WhatsApp n’est pas encore connecté.",
  "There is no message to send again yet.": "Il n’y a pas encore de message à renvoyer.",
  "Could not send again. Try again.": "Impossible de renvoyer. Réessayez.",
  "WhatsApp could not reach this number": "WhatsApp n’a pas pu joindre ce numéro",
  "Check the number with the customer while they are here. A corrected number gets the message by itself.": "Vérifiez le numéro avec le client pendant qu’il est là. Un numéro corrigé reçoit le message automatiquement.",
  "Fix the number": "Corriger le numéro",
  "Receiver: waiting for WhatsApp to be connected": "Destinataire : en attente de la connexion WhatsApp",
  "Receiver: waiting for WhatsApp to approve the message": "Destinataire : en attente de l’approbation du message par WhatsApp",
  "Receiver: queued to send": "Destinataire : en file d’attente",
  // Send receipt on a package (docs/PACKAGE_RECEIPT_SEND.md).
  "Send receipt": "Envoyer le reçu",
  "The receipt goes to the sender": "Le reçu est envoyé à l’expéditeur",
  "The receipt goes to the sender.": "Le reçu est envoyé à l’expéditeur.",
  "How to send": "Comment l’envoyer",
  "Text message": "Texto",
  "Show QR": "Afficher le QR",
  "Send again on WhatsApp": "Renvoyer sur WhatsApp",
  "Sends the receipt PDF to the sender on WhatsApp": "Envoie le reçu en PDF à l’expéditeur sur WhatsApp",
  "Sends the receipt PDF to the sender on WhatsApp.": "Envoie le reçu en PDF à l’expéditeur sur WhatsApp.",
  "Getting the receipt link…": "Récupération du lien du reçu…",
  "Sent by text": "Envoyé par texto",
  "The text could not be sent either": "Le texto n’a pas pu être envoyé non plus",
  "The customer agreed to texts from Laawol. Laawol sends the text with the receipt link.": "Le client a accepté les textos de Laawol. Laawol envoie le texto avec le lien du reçu.",
  "The customer no longer wants texts": "Le client ne veut plus de textos",
  "Read this to the customer, and record their answer. No text goes out before they say yes:": "Lisez ceci au client et enregistrez sa réponse. Aucun texto ne part avant qu’il dise oui :",
  "Read this to the customer": "Lisez ceci au client",
  "Ask later": "Demander plus tard",
  "Texts from Laawol": "Textos de Laawol",
  "This number replied STOP. The customer has to text START to +1 (866) 346-6017 first.": "Ce numéro a répondu STOP. Le client doit d’abord envoyer START au +1 (866) 346-6017.",
  "Text delivered": "Texto remis",
  "The customer said yes": "Le client a dit oui",
  "The customer said no": "Le client a dit non",
  "Their yes is saved. They get a confirmation text.": "Son accord est enregistré. Il reçoit un texto de confirmation.",
  "Saved. No text will be sent to this number.": "Enregistré. Aucun texto ne sera envoyé à ce numéro.",
  "Could not save the answer. Try again.": "Impossible d’enregistrer la réponse. Réessayez.",
  "Laawol can only text US numbers. Send the receipt on WhatsApp, by email, or show the QR.": "Laawol ne peut écrire par texto qu’aux numéros américains. Envoyez le reçu sur WhatsApp, par e-mail, ou montrez le QR.",
  "Ask the customer first. No text goes out before they say yes.": "Demandez d’abord au client. Aucun texto ne part avant qu’il dise oui.",
  "“Laawol Digital can text you about your package at this number: your receipt, and an update when your package is received, has left, is ready and is delivered, if we cannot reach you on WhatsApp. Up to about 6 texts per package. Message and data rates may apply. Reply HELP for help or STOP to stop at any time. Our terms and privacy policy are at laawoldigital.com/sms-en.html. Do you agree to receive these texts from Laawol Digital, yes or no?”": "« Laawol Digital peut vous écrire par texto à ce numéro au sujet de votre colis : votre reçu, et une nouvelle quand le colis est reçu, parti, prêt et remis, si nous ne pouvons pas vous joindre sur WhatsApp. Environ 6 textos au plus par colis. Des frais de messages et de données peuvent s’appliquer. Répondez HELP pour de l’aide ou STOP pour arrêter à tout moment. Nos conditions et notre politique de confidentialité sont sur laawoldigital.com/sms.html. Acceptez-vous de recevoir ces textos de Laawol Digital, oui ou non ? »",
  "Send text message": "Envoyer le texto",
  "Opens your Messages app with the text and the receipt link filled in.": "Ouvre votre application Messages avec le texte et le lien du reçu déjà remplis.",
  "Text from this phone": "Texto depuis ce téléphone",
  "Opens your mail app with a message to": "Ouvre votre application de messagerie avec un message pour",
  "and the receipt link.": "et le lien du reçu.",
  "Write the email": "Écrire l’e-mail",
  "QR code of the receipt link": "QR code du lien du reçu",
  "The customer scans this with the phone camera to open the receipt.": "Le client le scanne avec l’appareil photo de son téléphone pour ouvrir le reçu.",
  "Receipt link": "Lien du reçu",
  "Open / Print": "Ouvrir / Imprimer",
  "Text sent.": "Texto envoyé.",
  "Package receipts": "Reçus de colis",
  "Staff press Send receipt": "Le personnel appuie sur Envoyer le reçu",
  "The confirmation goes out on its own. The receipt goes only when staff press Send receipt on the package.": "La confirmation part toute seule. Le reçu ne part que lorsque le personnel appuie sur Envoyer le reçu sur le colis.",
  "Send it automatically with the confirmation": "L’envoyer automatiquement avec la confirmation",
  "Package price": "Prix d’un colis",
  "A price for each item": "Un prix par article",
  "One price for the whole package": "Un seul prix pour tout le colis",
  "With one price, staff type a single amount for everything the customer drops off. It is shared equally among the pieces.": "Avec un seul prix, le personnel saisit un seul montant pour tout ce que le client dépose. Il est réparti également entre les pièces.",
  "The receipt goes to the sender with the confirmation, without a click.": "Le reçu est envoyé à l’expéditeur avec la confirmation, sans clic.",
  "Could not save. Only the business owner or an admin can change this. Try again.": "Impossible d’enregistrer. Seul le propriétaire ou un administrateur de l’entreprise peut modifier cela. Réessayez.",
  "This package has no sender phone number. Add one, or send the receipt by email or show the QR.": "Ce colis n’a pas de numéro de téléphone d’expéditeur. Ajoutez-en un, ou envoyez le reçu par e-mail ou montrez le QR.",
  "This package has no sender phone number. Add one, or use Email or Show QR.": "Ce colis n’a pas de numéro de téléphone d’expéditeur. Ajoutez-en un, ou utilisez E-mail ou Afficher le QR.",
  "Texting from Laawol is not set up yet. Use Text from this phone instead.": "L’envoi de texto par Laawol n’est pas encore configuré. Utilisez plutôt Texto depuis ce téléphone.",
  "The receipt was just sent this way. Wait a minute before sending it again.": "Le reçu vient d’être envoyé de cette façon. Attendez une minute avant de le renvoyer.",
  "This package was removed, so there is no receipt to send.": "Ce colis a été supprimé, il n’y a donc pas de reçu à envoyer.",
  "WhatsApp is not connected yet. Send the receipt by text or email, or show the QR.": "WhatsApp n’est pas encore connecté. Envoyez le reçu par texto ou par e-mail, ou montrez le QR.",
  "The text could not be sent. Try again, or use Text from this phone.": "Le texto n’a pas pu être envoyé. Réessayez, ou utilisez Texto depuis ce téléphone.",
  "Could not send the receipt. Try again.": "Impossible d’envoyer le reçu. Réessayez.",
  "Could not get the receipt link. Try again.": "Impossible d’obtenir le lien du reçu. Réessayez.",
  "name@example.com": "nom@exemple.com",
  "Receiver: sending": "Destinataire : envoi en cours",
  "Receiver: retrying after a failed try": "Destinataire : nouvel essai après un échec",
  "Receiver: not sent, no phone": "Destinataire : non envoyée, pas de téléphone",
  "Receiver: not sent, updates switched off": "Destinataire : non envoyée, mises à jour désactivées",
  "Receiver: not sent, the phone has no country code": "Destinataire : non envoyée, le téléphone n’a pas d’indicatif pays",
  "Receiver: not sent": "Destinataire : non envoyée",
  "Reprint labels": "Réimprimer les étiquettes",
  "Open in business console": "Ouvrir dans la console entreprise",
  "In the container": "Dans le conteneur",
  "At sea": "En mer",
  "Received and loaded into the container": "Reçu et chargé dans le conteneur",
  "The container has sailed": "Le conteneur est parti",
  // A package that flies: the tracking page's own four steps (never "container" or "at sea").
  "Air shipment": "Envoi par avion",
  "Waiting for a flight": "En attente d’un vol",
  "Received, waiting for a flight": "Reçu, en attente d’un vol",
  "Booked on a flight": "Réservé sur un vol",
  "Received and booked on a flight": "Reçu et réservé sur un vol",
  "In the air": "En vol",
  "The flight has left": "Le vol est parti",
  "The container has reached its destination": "Le conteneur est arrivé à destination",
  "Ready to collect at the destination": "Prêt à être récupéré à destination",
  Booked: "Réservé",
  "In progress": "En cours",
  Ready: "Prêt",
  Complete: "Terminé",
  Updated: "Mis à jour",
  "Not available": "Non disponible",
  "For your privacy, only the booking status is shown here.":
    "Pour protéger votre vie privée, seul le statut de la commande est affiché ici.",
  // A sailed container's details on the public tracking result.
  "For your privacy, only the shipment status and shipping details are shown here.":
    "Pour protéger votre vie privée, seuls le statut de l’envoi et les informations d’expédition sont affichés ici.",
  "Shipping details": "Informations d’expédition",
  "You can also follow it with these on the shipping line’s website.":
    "Vous pouvez aussi le suivre avec ces informations sur le site de la compagnie maritime.",
  "Shipping line": "Compagnie maritime",
  "Booking number": "Numéro de réservation",
  "Get the Laawol app": "Télécharger l’application Laawol",
  "Track another": "Suivre un autre envoi",
  // On the tracking result card, in both the guest lookup and the signed-in
  // one. Missed on the first pass because the label is inside a ternary
  // rather than sitting in the markup as plain text.
  "Copy number": "Copier le numéro",
  "Copy VIN": "Copier le NIV",
  "Copy name": "Copier le nom",
  // Guest checkout: booking and paying without an account.
  "Book without an account. We use these details to send your receipt and tracking number, and to reach you about this shipment.":
    "Réservez sans compte. Ces informations nous servent à vous envoyer votre reçu et votre numéro de suivi, et à vous joindre au sujet de cet envoi.",
  "Enter your full name": "Saisissez votre nom complet",
  "Enter a valid email address": "Saisissez une adresse e-mail valide",
  "Enter a valid phone number": "Saisissez un numéro de téléphone valide",
  "Continue as guest": "Continuer en tant qu'invité",
  "Continue": "Continuer",
  "Price agreed": "Prix convenu",
  "Your price is agreed. Fill in the receiver and the address below to finish the booking and pay that price.":
    "Votre prix est convenu. Renseignez le destinataire et l'adresse ci-dessous pour terminer la réservation et payer ce prix.",
  "How would you like to continue?": "Comment souhaitez-vous continuer ?",
  "One moment...": "Un instant...",
  "We could not continue. Check your connection and try again.":
    "Nous n'avons pas pu continuer. Vérifiez votre connexion et réessayez.",
  "We could not start guest checkout. Try again, or use a Laawol account.":
    "Nous n'avons pas pu démarrer le paiement en tant qu'invité. Réessayez, ou utilisez un compte Laawol.",
  "Your tracking number arrives by email. Keep it to follow this booking.":
    "Votre numéro de suivi arrive par e-mail. Conservez-le pour suivre cette réservation.",
  "Use a Laawol account instead": "Utiliser plutôt un compte Laawol",
  "Continue as a guest, or use a Laawol account. Either way your request stays exactly as you filled it in.":
    "Continuez en tant qu'invité ou utilisez un compte Laawol. Dans les deux cas, votre demande reste telle que vous l'avez remplie.",
  "or": "ou",
  "Copied": "Copié",
  "More details in your account": "Plus de détails dans votre compte",
  "Sign in to see your own receipts, payment details, and complete order history.":
    "Connectez-vous pour voir vos propres reçus, les détails de paiement et l’historique complet de vos commandes.",
  "Create account": "Créer un compte",
  // The "Get the Laawol app" banner under a tracking result
  // (get-app-banner.tsx, store labels in app-store-links.ts).
  "Follow every shipment in the Laawol app":
    "Suivez chaque expédition dans l’application Laawol",
  "Get a notification at each step and keep all your orders in one place.":
    "Recevez une notification à chaque étape et retrouvez toutes vos commandes au même endroit.",
  "Download on the App Store": "Télécharger dans l’App Store",
  "Get it on Google Play": "Disponible sur Google Play",
  // The app moments on the customer site (get-app-banner.tsx, lib/app-promo.ts):
  // the sent screen, the prices page and the tracking pages.
  "Get the app": "Téléchargez l’application",
  "The Laawol app": "L’application Laawol",
  "Get the app for alerts on your phone.":
    "Téléchargez l’application pour recevoir les alertes sur votre téléphone.",
  "See your prices in the Laawol app": "Voyez vos prix dans l’application Laawol",
  "After installing, tap your WhatsApp link again.":
    "Après l’installation, touchez de nouveau votre lien WhatsApp.",
  "Get updates in the app": "Suivez chaque étape dans l’application",
  "Open the app": "Ouvrir l’application",
  "Download on the": "Télécharger dans l’",
  "Get it on": "Disponible sur",
  "Laawol app icon": "Icône de l’application Laawol",
  "Free on Google Play": "Gratuit sur Google\u00a0Play",
  "Get the Laawol app on Google Play": "Installer l’application Laawol depuis Google Play",
  "This booking was cancelled.": "Cette commande a été annulée.",
  "Your booking is confirmed": "Votre commande est confirmée",
  "The service is underway": "Le service est en cours",
  "The service is ready for its final step":
    "Le service est prêt pour sa dernière étape",
  "The service is complete": "Le service est terminé",
  "Check a booking without signing in.":
    "Consultez une commande sans vous connecter.",
  "Open your account": "Ouvrir votre compte",
});

const PICKUP_ERROR_LABELS: Record<string, string> = {
  "Shared pickup plan": "Plan de collecte partagé",
  "Barrel shipping pickup": "Collecte expédition de barils",
  "Freight pickup": "Collecte fret",
  "Car parking pickup": "Collecte stationnement",
  "Car transport pickup": "Collecte transport de voitures",
};
const PICKUP_ERROR_MESSAGES: Record<string, string> = {
  "pickup by borough is only available to New York businesses.":
    "la collecte par arrondissement n’est disponible que pour les entreprises de New York.",
  "set a pickup fee for at least one borough.":
    "définissez un tarif de collecte pour au moins un arrondissement.",
  "the maximum pickup distance (miles) is required.":
    "la distance maximale de collecte (miles) est obligatoire.",
  "enter the flat pickup fee.": "saisissez le tarif fixe de collecte.",
  "enter the base fee.": "saisissez les frais de base.",
  "enter the per-mile fee.": "saisissez le tarif au mile.",
  "enter the minimum fee.": "saisissez les frais minimum.",
  "enter the pickup origin address.":
    "saisissez l’adresse de départ de la collecte.",
};
for (const [label, frLabel] of Object.entries(PICKUP_ERROR_LABELS)) {
  for (const [message, frMessage] of Object.entries(PICKUP_ERROR_MESSAGES)) {
    TEXT_TRANSLATIONS[`${label}: ${message}`] = `${frLabel} : ${frMessage}`;
  }
}

// "Didn't send": the notice under the request forms and the console's Requests tab (docs/UNSENT_REQUESTS.md).
Object.assign(TEXT_TRANSLATIONS, {
  "We keep what you type so we can help you if you don't finish.": "Nous gardons ce que vous écrivez pour vous aider si vous ne terminez pas.",
  "Didn't send": "Pas envoyées",
  "Sent requests": "Demandes envoyées",
  "Which ones": "Lesquelles",
  "Called": "Appelées",
  "Mark called": "Marquer comme appelé",
  "Sent a request later": "Demande envoyée plus tard",
  "No country code": "Sans indicatif du pays",
  "Stopped at:": "Arrêté à :",
  "Everything they typed": "Tout ce qui a été écrit",
  "Screens seen": "Écrans vus",
  "Show staff and tests": "Montrer l’équipe et les tests",
  "Nobody left a request unsent in the last 30 days.": "Aucune demande laissée sans envoi ces 30 derniers jours.",
  "Price paid": "Prix payé",
  "Where they are": "Où se trouve la personne",
  "From country": "Pays de départ",
  "To country": "Pays d’arrivée",
  "To city": "Ville d’arrivée",
  "Sea or air": "Bateau ou avion",
  "Sender's name": "Nom de l’expéditeur",
  "Sender's number": "Numéro de l’expéditeur",
  "Sender's number as typed": "Numéro de l’expéditeur tel qu’écrit",
  "Sender's number country": "Pays du numéro de l’expéditeur",
  "Sender's email": "E-mail de l’expéditeur",
  "Sender's address": "Adresse de l’expéditeur",
  "Sender's city": "Ville de l’expéditeur",
  "Receiver's number": "Numéro du destinataire",
  "Receiver's number as typed": "Numéro du destinataire tel qu’écrit",
  "Receiver's number country": "Pays du numéro du destinataire",
  "Receiver's state": "État du destinataire",
  "Receiver's city": "Ville du destinataire",
  "Receiver's street": "Rue du destinataire",
  "Receiver's apartment": "Appartement du destinataire",
  "Receiver's ZIP code": "Code postal du destinataire",
  "Receiver's address": "Adresse du destinataire",
  "How it reaches the receiver": "Comment le destinataire le reçoit",
  "What they are sending": "Ce qui est envoyé",
  "Other things, in their words": "Autres choses, avec ses mots",
  "Car VIN": "NIV de la voiture",
  "Weight entered": "Poids indiqué",
  "Device brand": "Marque de l’appareil",
  "Device model": "Modèle de l’appareil",
  "Device condition": "État de l’appareil",
  "Photos added": "Photos ajoutées",
  "Drop off or pickup": "Dépôt ou collecte",
  "Business chosen": "Entreprise choisie",
  "Drop-off day": "Jour du dépôt",
  "Drop-off time": "Heure du dépôt",
  "Needed by": "Voulu pour le",
  "Where is it going": "La destination",
  "Where the person is now": "Où se trouve la personne maintenant",
  "Sender's name and WhatsApp": "Nom et WhatsApp de l’expéditeur",
  "Receiver's name, phone and address": "Nom, téléphone et adresse du destinataire",
  "What is inside": "Le contenu",
  "What was paid for it": "Le prix payé",
  "How the business gets it": "Comment l’entreprise le reçoit",
  "Choosing a business": "Choix de l’entreprise",
  "Day and time": "Jour et heure",
  "Names and numbers, then Send": "Noms et numéros, puis Envoyer",
  "Last look before Send": "Dernière vérification avant d’envoyer",
  "Is it electronic?": "Est-ce électronique ?",
});

// Lot ledger, subscription billing, and the parking/attribution copy added
// for the Keren workbook feature. Static visible strings only — composed
// strings that embed a name or amount pass through untranslated by design.
Object.assign(TEXT_TRANSLATIONS, {
  "Lot ledger": "Registre du parc",
  "Activity, expenses, reports": "Activité, dépenses, rapports",
  "Every job the lot billed for, what it costs to run, and the month-by-month picture — in one place.":
    "Chaque prestation facturée par le parc, ce qu’il coûte à exploiter et la vue mois par mois — au même endroit.",
  "Activity": "Activité",
  "Expenses": "Dépenses",
  "Reports": "Rapports",
  "Activity log": "Journal d’activité",
  "Record activity": "Enregistrer une activité",
  "Activities & rates": "Activités et tarifs",
  "Awaiting payment": "En attente de paiement",
  "Website links sent and not settled": "Liens web envoyés et non réglés",
  "All activities": "Toutes les activités",
  "One-off jobs": "Prestations ponctuelles",
  "VIN, customer, phone": "VIN, client, téléphone",
  "Vehicle": "Véhicule",
  "Customer": "Client",
  "Date": "Date",
  "Fee": "Frais",
  "Expense": "Dépense",
  "Supplier / detail": "Fournisseur / détail",
  "How it behaves": "Comportement",
  "Standard rate": "Tarif standard",
  "Priced for this job": "Tarifé pour ce travail",
  "Edit": "Modifier",
  "Void": "Invalider",
  "History": "Historique",
  "Chase payment": "Relancer le paiement",
  "Chase": "Relancer",
  "Voided": "Invalidé",
  "Log a job the lot billed for.":
    "Enregistrer une prestation facturée par le parc.",
  "Edit this activity": "Modifier cette activité",
  "Changing the fee on an unpaid link re-issues it at the new amount.":
    "Modifier les frais d’un lien impayé le réémet au nouveau montant.",
  "What was done": "Ce qui a été fait",
  "Choose an activity": "Choisir une activité",
  "Something else — one-off": "Autre chose — ponctuel",
  "Say what was done": "Décrivez ce qui a été fait",
  "From your activity list; edit to price this job.":
    "D’après votre liste d’activités ; modifiez pour tarifer ce travail.",
  "Phone": "Téléphone",
  "Car make": "Marque",
  "Car model": "Modèle",
  "Car year": "Année",
  "Select a make": "Choisir une marque",
  "Select a model": "Choisir un modèle",
  "Select a year": "Choisir une année",
  "Auction house": "Maison d’enchères",
  "Charge through the website": "Facturer via le site web",
  "A payment link goes to the customer and the money lands in your account.":
    "Un lien de paiement est envoyé au client et l’argent arrive sur votre compte.",
  "The link goes by text and email.":
    "Le lien est envoyé par SMS et par e-mail.",
  "Paid outside the website": "Payé hors du site web",
  "Cash, Zelle, a check. Record who took it.":
    "Espèces, Zelle, un chèque. Indiquez qui a reçu le paiement.",
  "How it was paid": "Mode de paiement",
  "Received by": "Reçu par",
  "entered by": "saisi par",
  "Choose staff": "Choisir un membre",
  "Save changes": "Enregistrer les modifications",
  "Add expense line": "Ajouter une ligne de dépense",
  "A line marked same every month fills itself in; a line that changes every month starts empty.":
    "Une ligne « identique chaque mois » se remplit d’elle-même ; une ligne « change chaque mois » démarre vide.",
  "Changes every month": "Change chaque mois",
  "Same every month": "Identique chaque mois",
  "Add purchase": "Ajouter un achat",
  "Add a purchase": "Ajouter un achat",
  "No proof needed": "Aucun justificatif requis",
  "Proof missing": "Justificatif manquant",
  "View receipt": "Voir le reçu",
  "Change": "Modifier",
  "Save": "Enregistrer",
  "Cancel": "Annuler",
  "Done": "Terminé",
  "Add": "Ajouter",
  "Remove": "Retirer",
  "Not used yet": "Pas encore utilisé",
  "Add an activity": "Ajouter une activité",
  "$0 means a receipt is never required.":
    "0 $ signifie qu’aucun justificatif n’est jamais requis.",
  "Name": "Nom",
  "Amount": "Montant",
  "Paid by": "Payé par",
  "Note": "Note",
  "Receipt": "Reçu",
  "Void this entry": "Invalider cette entrée",
  "It stays on the record (struck through) and drops out of the totals — it is never deleted. Other staff see who voided it and why.":
    "Elle reste dans le registre (barrée) et sort des totaux — elle n’est jamais supprimée. Les autres membres voient qui l’a invalidée et pourquoi.",
  "Reason (optional)": "Motif (facultatif)",
  "Void entry": "Invalider l’entrée",
  // The VIN duplicate rule (lot-vin-duplicates.ts). The sentences that carry
  // a job, a code or a date are built in the page's language there.
  "Possible duplicates": "Doublons possibles",
  "The same car with the same job more than once. Void the one entered by mistake — it stays on the record, struck through.":
    "La même voiture avec le même travail plus d’une fois. Invalidez celle saisie par erreur — elle reste dans le registre, barrée.",
  "Same customer — likely entered twice": "Même client — probablement saisi deux fois",
  "Different customers — may be a resale; void only if entered by mistake":
    "Clients différents — peut-être une revente ; n’invalidez que si c’est une erreur de saisie",
  "Different customers": "Clients différents",
  "Open it": "L’ouvrir",
  "That entry could not be opened.": "Impossible d’ouvrir cette entrée.",
  "Change history": "Historique des modifications",
  "Every edit and void on this entry, most recent first.":
    "Chaque modification et invalidation de cette entrée, la plus récente en premier.",
  "No changes recorded — nothing has been edited or voided.":
    "Aucune modification enregistrée — rien n’a été modifié ni invalidé.",
  // Every one of these begins with a standalone "No", and the dictionary maps
  // a bare "No" to "Non" - so without the whole sentence as a key the regex
  // renders "Non activity recorded for this scope yet." Longest-first
  // alternation is what makes the full sentence win.
  "No activity recorded for this scope yet.":
    "Aucune activité enregistrée pour cette période.",
  "No changes recorded yet — nothing has been paid, reverted or edited.":
    "Aucune modification enregistrée — rien n’a encore été payé, annulé " +
    "ni modifié.",
  "No expense lines yet.": "Aucune ligne de dépense pour l’instant.",
  "Edited": "Modifié",
  // An activity row names who entered it, and on a cash job who took the
  // money. Both read as a bare preposition in front of a person's name, so
  // each arrives as its own text node — there is no longer phrase to key on.
  "By": "Par",
  "by": "par",
  // Undoing money marked received off-platform: the button and its tooltip.
  "Mark not received": "Marquer comme non reçu",
  "Set back to not received": "Rétablir en non reçu",
  // Lot ledger scoreboard. The headings are sentence case in the source
  // and uppercased by CSS, so these are the strings the DOM carries.
  "Generated": "Facturé",
  "Collected": "Encaissé",
  "Owed": "Dû",
  "Jobs": "Prestations",
  // Activity log filters.
  "All money": "Tous les montants",
  "This month": "Ce mois-ci",
  "Last 3 months": "3 derniers mois",
  "Custom range": "Période personnalisée",
  // The lede under those filters. The month it names is interpolated, so
  // the sentence reaches the DOM as its own node either side of it.
  "The cards above cover the same range.":
    "Les cartes ci-dessus couvrent la même période.",
  "· owed only": "· dû uniquement",
  "· collected only": "· encaissé uniquement",
  "Month by month": "Mois par mois",
  // The lot ledger's Reports tab. The chart hint and the year tiles were
  // English-only; the parked-car income line is new.
  "Activity revenue": "Recettes des prestations",
  "Parked-car income": "Revenus du stationnement",
  "Collected in": "Encaissé en",
  "Where the revenue comes from": "D’où viennent les recettes",
  "Generated so far": "Généré à ce jour",
  "Already paid": "Déjà payé",
  "Money yet to come": "Argent encore à venir",
  "Overdue": "En retard",
  "Activity revenue (teal), parked-car income collected that month (light teal), expenses (amber), running net (red).":
    "Recettes des prestations (bleu-vert), revenus du stationnement encaissés ce mois-là (bleu-vert clair), dépenses (ambre), résultat cumulé (rouge).",
  "Year in summary": "Bilan annuel",
  "Net profit": "Bénéfice net",
  "Margin": "Marge",
  "Net": "Net",
  // Billing plan (admin console)
  "Billing plan": "Formule de facturation",
  "Plan": "Formule",
  "Per-transaction commission (default)":
    "Commission par transaction (par défaut)",
  "Flat monthly fee — whichever is smaller":
    "Forfait mensuel — le plus avantageux",
  "Monthly fee ($)": "Forfait mensuel ($)",
  "Set plan": "Appliquer la formule",
  "Reset to commission": "Revenir à la commission",
  // Parking optional end date
  "End date (optional)": "Date de fin (facultatif)",
  "Leave blank if you don’t know when the car leaves — the stay stays open and you bill it any time.":
    "Laissez vide si vous ne savez pas quand la voiture repart — le séjour reste ouvert et vous le facturez à tout moment.",
  "Leave blank for an open-ended stay — bill it through today whenever you like.":
    "Laissez vide pour un séjour à durée indéterminée — facturez-le jusqu’à aujourd’hui quand vous voulez.",
});

Object.assign(TEXT_TRANSLATIONS, {
  "Received by the website": "Reçu par le site web",
  "Paid on the platform": "Payé sur la plateforme",
  "Payment received in person": "Paiement reçu en personne",
  "Car left today": "Voiture repartie aujourd’hui",
  "Open-ended": "Durée indéterminée",
  "Nothing to bill": "Rien à facturer",
  "Leaves": "Départ",
  "Billed through": "Facturé jusqu’au",
  "Unbilled": "Non facturé",
  "Nothing yet": "Rien pour l’instant",
  "Revenue": "Recettes",
  "On a flat monthly fee, Laawol absorbs Stripe’s per-transaction fee and the business keeps 100% of every payout during the month. At month end the business is charged the smaller of its accrued cost (commission it would have paid + the Stripe fees Laawol absorbed) or the flat monthly fee, on its saved card. Applies to the whole business immediately.":
    "Avec un forfait mensuel, Laawol prend en charge les frais Stripe par transaction et l’entreprise conserve 100 % de chaque versement pendant le mois. En fin de mois, l’entreprise est débitée du plus petit des deux montants entre son coût cumulé (la commission qu’elle aurait payée + les frais Stripe pris en charge par Laawol) et le forfait mensuel, sur sa carte enregistrée. S’applique immédiatement à toute l’entreprise.",
});

// Review fixes for the lot ledger: locked payment fields on edit, the
// customer's own payment in the change history, and the alert labels.
Object.assign(TEXT_TRANSLATIONS, {
  "the customer, on the website": "le client, sur le site web",
  "How it gets paid": "Mode de règlement",
  "Change that from Chase payment, not here: it closes the other path so the customer can't pay twice.":
    "Modifiez-le depuis Relancer le paiement, pas ici : cela ferme l’autre voie pour que le client ne paie pas deux fois.",
  "Paid, so the amount is locked. Void this entry and record a new one if the price was wrong.":
    "Payé : le montant est verrouillé. Invalidez cette entrée et enregistrez-en une nouvelle si le prix était faux.",
  "Ledger entry voided": "Entrée du registre invalidée",
  "Ledger entry edited": "Entrée du registre modifiée",
  "Ledger payment received": "Paiement du registre reçu",
  "Saved customers": "Clients enregistrés",
  "Their cars:": "Leurs véhicules :",
  "Receipt": "Reçu",
  "Invoice": "Facture",
  "The document is not ready yet. Try again in a moment.":
    "Le document n’est pas encore prêt. Réessayez dans un instant.",
  "A cancelled or voided entry has no receipt or invoice.":
    "Une entrée annulée ou invalidée n’a ni reçu ni facture.",
  "Priced for its leave date when it was recorded; nothing accrues day by day.":
    "Tarifé jusqu’à sa date de départ lors de l’enregistrement ; rien ne s’accumule au jour le jour.",
  "This entry was voided. Record a new one instead.":
    "Cette entrée a été invalidée. Enregistrez-en une nouvelle à la place.",
  "This entry is paid, so the amount can't change. Void it and record a new one if the price was wrong.":
    "Cette entrée est payée : le montant ne peut pas changer. Invalidez-la et enregistrez-en une nouvelle si le prix était faux.",
  "Use Chase payment to change how this gets paid; it closes the other path so the customer can't pay twice.":
    "Utilisez Relancer le paiement pour changer le mode de règlement ; cela ferme l’autre voie pour que le client ne paie pas deux fois.",
});

// Instalments on a lot activity: an activity type that records no vehicle,
// the balance a part-paid row carries, and the part-payment path in the chase
// modal. Every value here was checked against the dictionary in both
// directions — the engine replaces substrings longest-first, so a new French
// value must not sit inside an existing one, and must not contain an English
// key that would re-translate it.
Object.assign(TEXT_TRANSLATIONS, {
  // Activities & rates: does this kind of job involve a car at all?
  "Records a vehicle": "Enregistre un véhicule",
  "A job done without a car — lending an auction account, say — needs an activity that records no vehicle. The form then stops asking for a VIN.":
    "Une prestation réalisée sans voiture — le prêt d’un compte d’enchères, par exemple — demande une activité qui n’enregistre aucun véhicule. Le formulaire cesse alors de demander un VIN.",
  // The balance badge. "Paid" and "Not paid" are already here, from the
  // parking ledger whose vocabulary this shares.
  "Part paid": "Partiellement payé",
  "Still owed": "Reste dû",
  // Chase payment: how much of the balance actually came in.
  "The whole balance": "La totalité du solde",
  "Part of it — they paid some of it now":
    "Une partie seulement — ils viennent d’en payer une partie",
  "Amount received": "Montant reçu",
  "More than the balance is recorded as the balance.":
    "Un montant supérieur au solde est enregistré comme le solde.",
  "The rest stays owed and can be collected again later, here or on the customer’s payment link.":
    "Le reste demeure dû et pourra être encaissé plus tard, ici ou sur le lien de paiement du client.",
  "Record part payment": "Enregistrer un paiement partiel",
  "Part payment recorded.": "Paiement partiel enregistré.",
  "This entry is no longer on screen. Close this and open it again.":
    "Cette entrée n’est plus affichée. Fermez cette fenêtre et rouvrez-la.",
  // What the instalment form refuses, in sentences rather than codes.
  "Enter how much came in.": "Indiquez le montant reçu.",
  "Say which staff member took the payment.":
    "Indiquez quel membre du personnel a reçu le paiement.",
  "This entry was cancelled, so there is nothing to collect.":
    "Cette entrée a été annulée : il n’y a rien à encaisser.",
  "This entry has no fee to collect.":
    "Cette entrée n’a aucun montant à encaisser.",
  "This entry is already paid in full.":
    "Cette entrée est déjà intégralement payée.",
  "A card payment has to be at least $20.00.":
    "Un paiement par carte doit être d’au moins 20,00 $.",
  // The chase modal's own header, which had no French of its own.
  "Record payment": "Enregistrer le paiement",
  "Mark this activity's money as received.":
    "Marquer l’argent de cette activité comme reçu.",
  // Containers — the business's own loading lists (containers-panel.tsx,
  // container-manifest.ts, vin-lookup.ts). Whole sentences, longest first
  // where one contains another, so the substring pass never leaves a hybrid.
  "VIN (selling a car? start here)": "VIN (vous vendez une voiture ? commencez ici)",
  "17 characters — fills in the car below": "17 caractères — remplit la voiture ci-dessous",
  "What it is for": "Pour quoi",
  "The whole invoice": "Toute la facture",
  "Filled from an existing record:": "Rempli depuis un dossier existant :",
  "Month end": "Fin de mois",
  "Save the month as PDF": "Enregistrer le mois en PDF",
  "This month so far. Each car's bill is that month's days at its rate; payments recorded on the car pay the oldest month first.":
    "Ce mois-ci à ce jour. La facture de chaque voiture est le nombre de jours du mois à son tarif ; les paiements enregistrés sur la voiture règlent d’abord le mois le plus ancien.",
  "Each car's bill is that month's days at its rate, plus anything still unpaid from before. Payments recorded on the car pay the oldest month first, so a bill turns to paid by itself.":
    "La facture de chaque voiture est le nombre de jours du mois à son tarif, plus ce qui reste impayé des mois précédents. Les paiements enregistrés sur la voiture règlent d’abord le mois le plus ancien, donc une facture passe à payée d’elle-même.",
  "Month totals": "Totaux du mois",
  "Cars on the lot": "Voitures au parking",
  "still owing": "doivent encore",
  "Billed": "Facturé",
  "for the month": "pour le mois",
  "toward the month": "pour le mois",
  "by the cars below": "par les voitures ci-dessous",
  "from before": "des mois précédents",
  "Which cars": "Quelles voitures",
  "Who owes": "Qui doit",
  "Every car": "Toutes les voitures",
  "No car was on the lot that month.": "Aucune voiture n’était au parking ce mois-là.",
  "Nobody owes anything for this month.": "Personne ne doit rien pour ce mois.",
  "Nobody has paid for this month yet.": "Personne n’a encore payé pour ce mois.",
  "customers this month": "clients ce mois-ci",
  "Online": "En ligne",
  "Due": "Dû",
  "still parked": "toujours garée",
  "left": "partie",
  "paid": "payé",
  "Save the bill as PDF": "Enregistrer la facture en PDF",
  "Copy the bill as text": "Copier la facture en texte",
  "Open the car to record a payment": "Ouvrir la voiture pour enregistrer un paiement",
  "The PDF could not be made. Try again.": "Le PDF n’a pas pu être créé. Réessayez.",
  "Copy is blocked here. Use Save as PDF instead.": "La copie est bloquée ici. Utilisez plutôt Enregistrer en PDF.",
  "Previous month": "Mois précédent",
  "Next month": "Mois suivant",
  "View the month as PDF": "Voir le mois en PDF",
  "View the bill as PDF": "Voir la facture en PDF",
  "View PDF": "Voir le PDF",
  "Open in a new tab": "Ouvrir dans un nouvel onglet",
  "Saved to your downloads.": "Enregistré dans vos téléchargements.",
  "Sharing is not available here. Download it instead.": "Le partage n’est pas disponible ici. Téléchargez-le plutôt.",
  "Print": "Imprimer",
  "Download": "Télécharger",
  "Share": "Partager",
  "customers still owe": "clients doivent encore",
  "by the customers below": "par les clients ci-dessous",
  "Which customers": "Quels clients",
  "Everyone": "Tout le monde",
  "View bill": "Voir la facture",
  "Copy text": "Copier le texte",
  "this month": "ce mois-ci",
  "registered to": "enregistrée au nom de",
  "unpaid from before": "impayé des mois précédents",
  "paid in full": "payé en totalité",
  "Mark all paid": "Tout marquer payé",
  "Each line is recorded the same way a payment is recorded by hand, so it shows on the car or the activity, in its history, and in your reports.": "Chaque ligne est enregistrée comme un paiement saisi à la main : elle apparaît sur la voiture ou l’activité, dans son historique et dans vos rapports.",
  "Total to record": "Total à enregistrer",
  "Who took the money?": "Qui a reçu l’argent ?",
  "Say who received the money.": "Indiquez qui a reçu l’argent.",
  "paid by card link, not included": "payé par lien carte, non inclus",
  "These did not save:": "Ceux-ci n’ont pas été enregistrés :",
  "booked online, not included": "réservée en ligne, non incluse",
  "already paid": "déjà payés",
  "Invoices & receipts": "Factures et reçus",
  "Invoices": "Factures",
  "Receipts and what is owed": "Reçus et sommes dues",
  "New invoice": "Nouvelle facture",
  "Open invoice": "Ouvrir la facture",
  "Edit invoice": "Modifier la facture",
  "All invoices": "Toutes les factures",
  "Invoice opened. Add the first line.": "Facture ouverte. Ajoutez la première ligne.",
  "Invoice updated.": "Facture mise à jour.",
  "Invoice deleted.": "Facture supprimée.",
  "Invoice totals": "Totaux de la facture",
  "Invoice summary": "Résumé des factures",
  "Invoice date": "Date de la facture",
  "Owed to you": "Ce qu’on vous doit",
  "across open invoices": "sur les factures ouvertes",
  "on all invoices": "sur toutes les factures",
  "overdue": "en retard",
  "Number, title, customer, phone": "Numéro, titre, client, téléphone",
  "Search invoices": "Rechercher des factures",
  "What you sold and what has been paid, typed by you. Send the PDF over WhatsApp; the balance updates here as payments come in.":
    "Ce que vous avez vendu et ce qui a été payé, saisi par vous. Envoyez le PDF par WhatsApp ; le solde se met à jour ici au fil des paiements.",
  "No invoices yet. Open one the next time you sell something.": "Aucune facture pour l’instant. Ouvrez-en une à votre prochaine vente.",
  "No invoices match this filter.": "Aucune facture ne correspond à ce filtre.",
  "Nothing on this invoice yet. Add the first line.": "Rien sur cette facture pour l’instant. Ajoutez la première ligne.",
  "No payment recorded yet.": "Aucun paiement enregistré pour l’instant.",
  "Save as PDF": "Enregistrer en PDF",
  "Copy as text": "Copier en texte",
  "Record a payment": "Enregistrer un paiement",
  "Pay the whole balance": "Régler tout le solde",
  "Payment recorded — paid in full. This is now a receipt.": "Paiement enregistré — payé en totalité. C’est maintenant un reçu.",
  "Payment reverted.": "Paiement annulé.",
  "Revert payment": "Annuler le paiement",
  "Reverted": "Annulé",
  "PDF handed to the share sheet.": "PDF transmis au menu de partage.",
  "PDF saved to your downloads.": "PDF enregistré dans vos téléchargements.",
  "Copied — paste it into WhatsApp.": "Copié — collez-le dans WhatsApp.",
  "Copy is blocked here. Select the text and copy it yourself.": "La copie est bloquée ici. Sélectionnez le texte et copiez-le vous-même.",
  "Reads inside WhatsApp without opening anything. Send the PDF too for the paper.":
    "Se lit dans WhatsApp sans rien ouvrir. Envoyez aussi le PDF pour le document.",
  "Every change on this invoice, most recent first.": "Chaque modification de cette facture, la plus récente en premier.",
  "Who it is for and when it is due. Lines and payments are edited on the invoice itself.":
    "Pour qui et pour quand. Les lignes et paiements se modifient sur la facture elle-même.",
  "One invoice per deal. Give it a short title and say who it is for; the lines come next.":
    "Une facture par affaire. Donnez-lui un titre court et dites pour qui ; les lignes viennent ensuite.",
  "e.g. 2014 Corolla, or Barrels to Conakry": "ex. Corolla 2014, ou Barils pour Conakry",
  "e.g. 2014 Toyota Corolla, or Barrels to Conakry": "ex. Toyota Corolla 2014, ou Barils pour Conakry",
  "Leave blank if there is no deadline.": "Laissez vide s’il n’y a pas d’échéance.",
  "Notes on the paper": "Notes sur le document",
  "e.g. Sold as is. Title handed over on full payment.": "ex. Vendu en l’état. Titre remis au paiement complet.",
  "Add a line": "Ajouter une ligne",
  "Edit line": "Modifier la ligne",
  "anything you sold: a car, barrels, tyres, a service.": "tout ce que vous avez vendu : une voiture, des barils, des pneus, un service.",
  "Price for one ($)": "Prix unitaire ($)",
  "VIN (cars only)": "VIN (voitures uniquement)",
  "17 characters, printed on the paper": "17 caractères, imprimé sur le document",
  "Line updated.": "Ligne mise à jour.",
  "Qty × each": "Qté × unité",
  "Received": "Reçu le",
  "How": "Comment",
  "Amount received ($)": "Montant reçu ($)",
  "How it arrived": "Comment il est arrivé",
  "still owed.": "encore dû.",
  "Paid in full": "Payé en totalité",
  "No due date": "Pas d’échéance",
  "Copy phone": "Copier le téléphone",
  "Cash App": "Cash App",
  "Cash": "Espèces",
  "Venmo": "Venmo",
  "Zelle": "Zelle",
  "Check": "Chèque",
  "Payment reverted": "Paiement annulé",
  "Line changed": "Ligne modifiée",
  "Opened": "Ouverte",
  "Give the invoice a short title (what it is for).": "Donnez un titre court à la facture (à quoi elle sert).",
  "Say who the invoice is for.": "Dites pour qui est la facture.",
  "The invoice date is not a real date.": "La date de la facture n’est pas une vraie date.",
  "The due date is not a real date.": "La date d’échéance n’est pas une vraie date.",
  "The due date is before the invoice date.": "La date d’échéance précède la date de la facture.",
  "Say what the line is.": "Dites ce qu’est la ligne.",
  "Enter how many (at least one).": "Indiquez combien (au moins un).",
  "Enter the price for one.": "Indiquez le prix unitaire.",
  "That amount is larger than an invoice can carry.": "Ce montant dépasse ce qu’une facture peut porter.",
  "A VIN is 17 letters and digits.": "Un VIN compte 17 lettres et chiffres.",
  "Enter the amount received.": "Indiquez le montant reçu.",
  "Say how the payment arrived.": "Dites comment le paiement est arrivé.",
  "The payment date is not a real date.": "La date du paiement n’est pas une vraie date.",
  "That is more than what is still owed.": "C’est plus que ce qui reste dû.",
  "That invoice no longer exists.": "Cette facture n’existe plus.",
  "That line no longer exists.": "Cette ligne n’existe plus.",
  "That payment no longer exists.": "Ce paiement n’existe plus.",
  "That payment was already reverted.": "Ce paiement a déjà été annulé.",
  "Remove the lines and payments before deleting.": "Retirez les lignes et paiements avant de supprimer.",
  "Containers": "Conteneurs",
  "Loading lists and sailings": "Listes de chargement et départs",
  "Your own loading lists: what went into each box, when it sailed, and when it landed. Customers do not see this.":
    "Vos propres listes de chargement : ce qui est entré dans chaque boîte, quand elle est partie et quand elle est arrivée. Les clients ne voient pas ceci.",
  "Open the loading list": "Ouvrir la liste de chargement",
  "The loading list is not ready yet. Try again in a moment.":
    "La liste de chargement n’est pas encore prête. Réessayez dans un instant.",
  "Loading list": "Liste de chargement",
  "All containers": "Tous les conteneurs",
  "New container": "Nouveau conteneur",
  "Edit container": "Modifier le conteneur",
  "Start container": "Créer le conteneur",
  "Add a note": "Ajouter une note",
  "Mark shipped": "Marquer expédié",
  "Mark arrived": "Marquer arrivé",
  "Mark ready for pickup": "Marquer prêt à récupérer",
  "Marked as shipped.": "Marqué comme expédié.",
  "Marked as arrived.": "Marqué comme arrivé.",
  "Marked ready for pickup.": "Marqué prêt à récupérer.",
  "Container updated.": "Conteneur mis à jour.",
  "Container started.": "Conteneur créé.",
  "Container deleted.": "Conteneur supprimé.",
  "Undo shipped": "Annuler l’expédition",
  "Back to loading.": "Remis en chargement.",
  "This container is still loading.": "Ce conteneur est encore en chargement.",
  "This container arrived with cars on it, so it can't go back to loading.":
    "Ce conteneur est arrivé avec des voitures, il ne peut pas revenir en chargement.",
  "Only the owner can put a shipped container back to loading.":
    "Seul le propriétaire peut remettre en chargement un conteneur expédié.",
  "Container number": "Numéro de conteneur",
  "Booking / BL reference": "Référence de réservation / BL",
  "Working name": "Nom de travail",
  "Optional once there is a container or booking number.":
    "Facultatif dès qu’il y a un numéro de conteneur ou de réservation.",
  "Give the container a working name, or its container or booking number.":
    "Donnez au conteneur un nom de travail, ou son numéro de conteneur ou de réservation.",
  "Not chosen yet": "Pas encore choisie",
  "Your destinations": "Vos destinations",
  "Every other country": "Tous les autres pays",
  "Your destinations come from Services & coverage.":
    "Vos destinations viennent de Services et couverture.",
  "Four letters and seven digits, when the shipping line sends it.":
    "Quatre lettres et sept chiffres, quand la compagnie maritime l’envoie.",
  // The container's shipping line (containers-panel.tsx).
  "Not sure — guess from the container number":
    "Pas sûr — la deviner à partir du numéro de conteneur",
  "Tracking couldn't find the shipping line — choose it to start tracking.":
    "Le suivi n’a pas trouvé la compagnie maritime — choisissez-la pour lancer le suivi.",
  "Choose shipping line": "Choisir la compagnie maritime",
  "Choose the shipping line from the list.":
    "Choisissez la compagnie maritime dans la liste.",
  "Give it a working name now; the container number can come later.":
    "Donnez-lui un nom de travail maintenant ; le numéro de conteneur peut venir plus tard.",
  "Name, number, reference and destination stay editable until it ships.":
    "Le nom, le numéro, la référence et la destination restent modifiables jusqu’au départ.",
  "The list is the record of what went. A correction after sailing is written beside it, as a note.":
    "La liste est le registre de ce qui est parti. Une correction après le départ s’écrit à côté, sous forme de note.",
  "On board": "À bord",
  "cars · barrels · other": "voitures · barils · autres",
  "Every state": "Tous les états",
  "Every destination": "Toutes les destinations",
  "Loading": "En chargement",
  "Shipped": "Expédié",
  "Arrived": "Arrivé",
  "Started": "Démarré",
  "Sailed": "Parti",
  "Container": "Conteneur",
  "No containers yet. Start one when you begin loading a box.":
    "Aucun conteneur pour l’instant. Créez-en un quand vous commencez à charger une boîte.",
  "No containers match this filter.": "Aucun conteneur ne correspond à ce filtre.",
  "Nothing loaded matches that search.":
    "Aucun chargement ne correspond à cette recherche.",
  "Nothing loaded yet. Add the first line.":
    "Rien de chargé pour l’instant. Ajoutez la première ligne.",
  "This container has no lines.": "Ce conteneur n’a aucune ligne.",
  "Lines": "Lignes",
  "Cargo": "Cargaison",
  "Whose": "À qui",
  "Added": "Ajouté",
  "Business stock — your own goods, nobody to name":
    "Stock de l’entreprise — vos propres marchandises, personne à nommer",
  "Business stock": "Stock de l’entreprise",
  "A customer's — say who": "À un client — dites qui",
  "Add line": "Ajouter la ligne",
  "Line added.": "Ligne ajoutée.",
  "Line removed.": "Ligne retirée.",
  "Line moved.": "Ligne déplacée.",
  "Line added": "Ligne ajoutée",
  "Line removed": "Ligne retirée",
  "Line moved": "Ligne déplacée",
  "Deleted": "Supprimé",
  "Changed": "Changé",
  "— what went in, and whose it is.": "— ce qui est entré, et à qui c’est.",
  "A car": "Une voiture",
  "How many barrels": "Combien de barils",
  "Receiver at destination": "Destinataire à l’arrivée",
  "Receiver's phone": "Téléphone du destinataire",
  "Other number (optional)": "Autre numéro (facultatif)",
  "The customer's other number doesn't look like a phone number.": "L’autre numéro du client ne ressemble pas à un numéro de téléphone.",
  "The receiver's other number doesn't look like a phone number.": "L’autre numéro du destinataire ne ressemble pas à un numéro de téléphone.",
  "The name written on it": "Le nom écrit dessus",
  "Several customers' barrels in one go? Save each customer's share and add the next.":
    "Des barils de plusieurs clients d’un coup ? Enregistrez la part de chaque client, puis ajoutez le suivant.",
  "Save & add another": "Enregistrer et ajouter un autre",
  "Add & close": "Ajouter et fermer",
  "Added so far:": "Ajouté jusqu’ici :",
  "What it is": "Ce que c’est",
  "How many": "Combien",
  "Go to that container": "Aller à ce conteneur",
  "Move line": "Déplacer la ligne",
  "goes to another container that is still loading.":
    "va vers un autre conteneur encore en chargement.",
  "No other container is loading right now. Start one first.":
    "Aucun autre conteneur n’est en chargement pour le moment. Créez-en un d’abord.",
  "Move to": "Déplacer vers",
  "Choose a container": "Choisir un conteneur",
  "Moving...": "Déplacement...",
  "Every change on this container, most recent first.":
    "Chaque modification de ce conteneur, la plus récente en premier.",
  "No changes recorded yet.": "Aucune modification enregistrée pour l’instant.",
  "someone not on your team": "quelqu’un hors de votre équipe",
  "an unknown user": "un utilisateur inconnu",
  // The server's refusals, verbatim (container_manifest.js CONTAINER_MESSAGES).
  "Give the container a name to find it by.":
    "Donnez un nom au conteneur pour le retrouver.",
  "A container number is four letters and seven digits, like MSKU1234567. Booking numbers and bills of lading go in the reference field.":
    "Un numéro de conteneur, c’est quatre lettres et sept chiffres, comme MSKU1234567. Les numéros de réservation et les connaissements vont dans le champ référence.",
  "That is not a state a container can be in.":
    "Ce n’est pas un état possible pour un conteneur.",
  "A container only moves forward: loading, then shipped, then arrived.":
    "Un conteneur n’avance que dans un sens : en chargement, puis expédié, puis arrivé.",
  "Choose where this container is going before it ships.":
    "Choisissez où va ce conteneur avant son départ.",
  "Nothing is on this container yet, so it can't ship.":
    "Rien n’est encore dans ce conteneur, il ne peut donc pas partir.",
  "This container has shipped. Its list is the record of what went; add a note instead of changing it.":
    "Ce conteneur est parti. Sa liste est le registre de ce qui est parti ; ajoutez une note au lieu de la modifier.",
  "This container has lines on it. Remove them first, or leave it.":
    "Ce conteneur contient des lignes. Retirez-les d’abord, ou laissez-le.",
  "Container not found.": "Conteneur introuvable.",
  "That line is no longer on the container.":
    "Cette ligne n’est plus sur le conteneur.",
  "Say what this line is: a car, barrels, or something else.":
    "Dites ce qu’est cette ligne : une voiture, des barils ou autre chose.",
  "Enter the VIN.": "Saisissez le VIN.",
  "Enter how many.": "Indiquez combien.",
  "Say what it is.": "Dites ce que c’est.",
  "Say whose this is: a customer, or your own stock.":
    "Dites à qui c’est : un client, ou votre propre stock.",
  "Enter the customer's name.": "Saisissez le nom du client.",
  "This car is already on another container that hasn't arrived.":
    "Cette voiture est déjà dans un autre conteneur qui n’est pas encore arrivé.",
  "You can only move a line to a container that is still loading.":
    "Vous ne pouvez déplacer une ligne que vers un conteneur encore en chargement.",
  // Filling a vehicle from its VIN (vin-lookup.ts), shared by the ledger's
  // record form and the container line form. The middle of each hint is the
  // car itself, so the fixed halves are the keys.
  "Looking up the VIN…": "Recherche du VIN…",
  "Couldn't reach the VIN service. Enter the vehicle by hand.":
    "Impossible de joindre le service VIN. Saisissez le véhicule à la main.",
  "Couldn't read that VIN. Enter the vehicle by hand.":
    "Impossible de lire ce VIN. Saisissez le véhicule à la main.",
  "VIN reads": "Le VIN indique",
  "— we don't carry that make; pick the closest.":
    "— nous n’avons pas cette marque ; choisissez la plus proche.",
  "Filled the make from VIN:": "Marque remplie depuis le VIN :",
  "Filled from VIN:": "Rempli depuis le VIN :",
  "Filled from an existing record": "Rempli depuis une fiche existante",
  "— set the model/year.": "— indiquez le modèle et l’année.",
  "You can change anything below.": "Vous pouvez tout modifier ci-dessous.",
  // The car form's first question and the list of parked cars it opens.
  "Is this car parked in your lot?": "Cette voiture est-elle garée dans votre parc ?",
  "Pick the car from your lot. It fills the VIN and the owner.":
    "Choisissez la voiture dans votre parc. Cela remplit le VIN et le propriétaire.",
  "No cars are parked in your lot right now.":
    "Aucune voiture n’est garée dans votre parc en ce moment.",
  "No parked car matches that filter.":
    "Aucune voiture garée ne correspond à ce filtre.",
  "Enter the VIN instead": "Saisir le VIN à la place",
  "Pick another car": "Choisir une autre voiture",
  // A line's contacts and WhatsApp updates (containers-panel.tsx). The two
  // phone refusals are the server's sentences, verbatim.
  "The customer's phone doesn't look like a phone number.":
    "Le téléphone du client ne ressemble pas à un numéro de téléphone.",
  "The receiver's phone doesn't look like a phone number.":
    "Le téléphone du destinataire ne ressemble pas à un numéro de téléphone.",
  "Send this person WhatsApp updates about this shipment":
    "Envoyer à cette personne des mises à jour WhatsApp sur cet envoi",
  // Package forms (owner, 2026-10-21): the sender may be the receiver.
  "Sender is the receiver": "L’expéditeur est le destinataire",
  "Add the country code so WhatsApp updates can reach this number.":
    "Ajoutez l’indicatif du pays pour que les mises à jour WhatsApp puissent atteindre ce numéro.",
  "This number is too short to receive WhatsApp updates.":
    "Ce numéro est trop court pour recevoir les mises à jour WhatsApp.",
  "WhatsApp updates: customer and receiver":
    "Mises à jour WhatsApp : client et destinataire",
  "WhatsApp updates: customer": "Mises à jour WhatsApp : client",
  "WhatsApp updates: receiver": "Mises à jour WhatsApp : destinataire",
  "No WhatsApp updates": "Aucune mise à jour WhatsApp",
  "Customer's phone needs a country code":
    "Il manque l’indicatif du pays au téléphone du client",
  "Receiver's phone needs a country code":
    "Il manque l’indicatif du pays au téléphone du destinataire",
  "Edit contacts": "Modifier les contacts",
  "— who it belongs to, who collects it, and who hears about it.":
    "— à qui c’est, qui le récupère et qui est tenu informé.",
  "Names and phone numbers can be corrected at any time, even after the container has sailed.":
    "Les noms et numéros de téléphone peuvent être corrigés à tout moment, même après le départ du conteneur.",
  "Save contacts": "Enregistrer les contacts",
  "Contacts updated.": "Contacts mis à jour.",
  "Contacts edited": "Contacts modifiés",
  // Editing a whole line (containers-panel.tsx), reusing the add-line form.
  "Save line": "Enregistrer la ligne",
  // Package labels for a container or one line (containers-panel.tsx).
  "Print labels": "Imprimer les étiquettes",
  "Labels for": "Étiquettes pour",
  "— only this line's packages.": "— uniquement les colis de cette ligne.",
  "— a QR code and tracking code for every package on this container.":
    "— un code QR et un code de suivi pour chaque colis de ce conteneur.",
  "Label format": "Format des étiquettes",
  "Letter sheet — Avery 5524 weatherproof, 6 per page":
    "Feuille Lettre — Avery 5524 résistante aux intempéries, 6 par page",
  "Thermal printer 4×6": "Imprimante thermique 4×6",
  "Labels per piece": "Étiquettes par colis",
  "2 — one for each side (recommended)": "2 — une pour chaque côté (recommandé)",
  "1 — to replace a single torn label": "1 — pour remplacer une seule étiquette déchirée",
  "Use weatherproof polyester or vinyl labels and cover each one with clear packing tape. On a thermal printer use thermal-transfer labels with a resin ribbon; direct-thermal labels fade in a hot container.":
    "Utilisez des étiquettes en polyester ou en vinyle résistantes aux intempéries et couvrez chacune de ruban adhésif transparent. Sur une imprimante thermique, utilisez des étiquettes à transfert thermique avec un ruban résine ; les étiquettes thermiques directes s’effacent dans un conteneur chaud.",
  "Open labels": "Ouvrir les étiquettes",
  "Your browser blocked the new tab.": "Votre navigateur a bloqué le nouvel onglet.",
  "Open the labels page": "Ouvrir la page des étiquettes",
  "The labels are not ready yet. Try again in a moment.":
    "Les étiquettes produit ne sont pas encore prêtes. Réessayez dans un instant.",
  // Paged lists and server-counted totals (paged-query, TotalsStatus).
  "Load more": "Charger plus",
  "This list is taking longer than usual to load. Check your connection and try again.":
    "Cette liste met plus de temps que d’habitude à se charger. Vérifiez votre connexion et réessayez.",
  "Counting the totals…": "Calcul des totaux…",
  "Totals as of": "Totaux au",
  "Some records are still being counted. Refresh in a moment.":
    "Certains enregistrements sont encore en cours de décompte. Actualisez dans un instant.",
  "Totals could not be loaded. Try again.": "Les totaux n’ont pas pu être chargés. Réessayez.",
  "Totals are taking longer than usual. Try again in a moment.":
    "Les totaux prennent plus de temps que d’habitude. Réessayez dans un instant.",
  "These totals cover the records loaded so far. Load more to include older stays.":
    "Ces totaux couvrent les enregistrements chargés jusqu’ici. Chargez-en plus pour inclure les séjours plus anciens.",
  "Not every record is loaded yet. Load more to include the rest.":
    "Tous les enregistrements ne sont pas encore chargés. Chargez-en plus pour inclure le reste.",
  Other: "Autre",
  "Other prices (optional)": "Autres prix (facultatif)",
  // Waiting packages: dropped off at the counter before a container is chosen
  // (waiting-packages-panel.tsx, package-payment-dialog.tsx,
  // add-waiting-packages-dialog.tsx, lib/waiting-packages.ts and
  // container-manifest.ts). Whole sentences; the ones that carry a country or
  // a count are built per language in waiting-packages.ts instead.
  "Waiting list": "Liste d’attente",
  "Container lists": "Listes de conteneurs",
  "Register a package": "Enregistrer un colis",
  "Edit package": "Modifier le colis",
  "Remove package": "Retirer le colis",
  "Package saved.": "Colis enregistré.",
  "Package saved:": "Colis enregistré :",
  "Package updated.": "Colis mis à jour.",
  "Package removed.": "Colis retiré.",
  "Packages customers dropped off before a container was chosen. Print the label now; add them to a container that goes to the same country when it is loading.":
    "Colis déposés par des clients avant le choix d’un conteneur. Imprimez l’étiquette maintenant ; ajoutez-les à un conteneur qui va dans le même pays quand il est en chargement.",
  "No packages are waiting. Register one when a customer drops it off.":
    "Aucun colis n’attend. Enregistrez-en un quand un client le dépose.",
  "No packages are waiting.": "Aucun colis n’est en attente.",
  "No packages are waiting for a container.": "Aucun colis n’attend de conteneur.",
  "No waiting package matches that search.": "Aucun colis en attente ne correspond à cette recherche.",
  "Correct what was written on it.": "Corrigez ce qui est écrit dessus.",
  "What the customer dropped off. It waits here until a container takes it.":
    "Ce que le client a déposé. Il attend ici qu’un conteneur le prenne.",
  "The customer and the receiver get a WhatsApp message when the package is registered, when the container ships and when it arrives. Adding it to a container sends nothing.":
    "Le client et le destinataire reçoivent un message WhatsApp à l’enregistrement du colis, au départ du conteneur et à son arrivée. L’ajouter à un conteneur n’envoie rien.",
  "Save & add another for the same customer": "Enregistrer et en ajouter un autre pour le même client",
  "Save & print label": "Enregistrer et imprimer l’étiquette",
  "Pay on arrival": "Paiement à l’arrivée",
  "No price yet": "Pas encore de prix",
  Unpaid: "Impayé",
  Partial: "Partiel",
  "Save price": "Enregistrer le prix",
  "Price saved.": "Prix enregistré.",
  "still owed": "restant dû",
  "No payments recorded yet.": "Aucun paiement enregistré pour le moment.",
  "Tick at least one package.": "Cochez au moins un colis.",
  "Add waiting packages": "Ajouter des colis en attente",
  "— tick the packages that go on this container.": "— cochez les colis qui vont dans ce conteneur.",
  "Select all matching": "Sélectionner tous les résultats",
  "Add to container": "Ajouter au conteneur",
  "Adding...": "Ajout en cours...",
  "Send back to waiting": "Remettre en attente",
  "Package sent back to waiting.": "Colis remis en attente.",
  "Waiting for a container": "En attente d’un conteneur",
  "Received, waiting for a container": "Reçu, en attente d’un conteneur",
  "Size and price": "Taille et prix",
  "Package size": "Taille du colis",
  "That package is already on a container.": "Ce colis est déjà dans un conteneur.",
  // The server's refusals for waiting packages (container_manifest.js CONTAINER_MESSAGES).
  "This car is already waiting for a container.": "Cette voiture attend déjà un conteneur.",
  "Choose where this package is going.": "Choisissez où va ce colis.",
  "Set a price before recording a payment.": "Définissez un prix avant d’enregistrer un paiement.",
  "Choose someone on your team as the person who took the payment.":
    "Choisissez un membre de votre équipe comme personne ayant reçu le paiement.",
  // The register form's "Money received now?" section.
  "Money received now?": "Argent reçu maintenant ?",
  "Enter a price first to record money received now.":
    "Saisissez d’abord un prix pour enregistrer l’argent reçu maintenant.",
  "Amount ($)": "Montant ($)",
  "A package can only go on a container headed to the same country.":
    "Un colis ne peut aller que dans un conteneur à destination du même pays.",
  "Enter the length, width and height in inches, or leave all three empty.":
    "Saisissez la longueur, la largeur et la hauteur en pouces, ou laissez les trois vides.",
  "This package is waiting for a container. Add it to one from the waiting list.":
    "Ce colis attend un conteneur. Ajoutez-le à un conteneur depuis la liste d’attente.",
  "That package is not on a container.": "Ce colis n’est pas dans un conteneur.",
  "Choose between 1 and 100 packages.": "Choisissez entre 1 et 100 colis.",
  "Payments are recorded for this package. Revert them first.":
    "Des paiements sont enregistrés pour ce colis. Annulez-les d’abord.",
  "Enter the price in dollars, more than zero.": "Saisissez le prix en dollars, supérieur à zéro.",
  "The price can't be less than what has been paid.":
    "Le prix ne peut pas être inférieur à ce qui a été payé.",
  "The price can't be less than the pickup fee.":
    "Le prix ne peut pas être inférieur aux frais de collecte.",
  "That amount is larger than a package can carry.": "Ce montant dépasse ce qu’un colis peut porter.",
  "Choose where this container is going before adding packages to it.":
    "Choisissez où va ce conteneur avant d’y ajouter des colis.",
  "Main destination": "Destination principale",
  "Make main": "Définir comme principale",
  "Main destination saved.": "Destination principale enregistrée.",
  "Main destination cleared.": "Destination principale retirée.",
  "A QR code, tracking code and both phone numbers for each of the selected packages.":
    "Un code QR, un code de suivi et les deux numéros de téléphone pour chacun des colis sélectionnés.",
  "— a QR code, tracking code and both phone numbers.":
    "— un code QR, un code de suivi et les deux numéros de téléphone.",
});

// Pieces on lines (docs/WAITING_PACKAGES.md "Pieces", "Split across
// containers"): the shared pieces editor, the register form, the split
// stepper, group money and the public tracking page's parts. Sentences that
// carry a count are built per language in piece-drafts.ts / waiting-packages.ts.
Object.assign(TEXT_TRANSLATIONS, {
  "Remove this piece": "Retirer ce colis",
  "What is in it (optional)": "Ce qu’il contient (facultatif)",
  "What is in it": "Ce qu’il contient",
  "Add another piece": "Ajouter un autre colis",
  "Barrels, boxes or other things": "Barils, boîtes ou autres choses",
  "All the pieces for one receiver are one package. Save & add another keeps the sender, for a different receiver or country.":
    "Tous les colis pour un même destinataire forment un seul envoi. « Enregistrer et ajouter un autre » garde l’expéditeur, pour un autre destinataire ou un autre pays.",
  "Save without printing": "Enregistrer sans imprimer",
  "Set each piece's price in Edit package.": "Fixez le prix de chaque colis dans « Modifier le colis ».",
  "Save pay on arrival": "Enregistrer le paiement à l’arrivée",
  "Added to the container": "Ajouté au conteneur",
  "Print new labels for the pieces that stay and put them on those pieces. No message is sent now; each part gets its own departed and ready-for-pickup messages.":
    "Imprimez de nouvelles étiquettes pour les colis qui restent et collez-les sur ces colis. Aucun message n’est envoyé maintenant ; chaque partie reçoit ses propres messages de départ et de mise à disposition.",
  "Print labels for the pieces that stay": "Imprimer les étiquettes des colis qui restent",
  "The pieces that stay wait with their own code. No message is sent now; each part gets its own departed and ready-for-pickup messages. Print new labels for the pieces that stay.":
    "Les colis qui restent attendent avec leur propre code. Aucun message n’est envoyé maintenant ; chaque partie reçoit ses propres messages de départ et de mise à disposition. Imprimez de nouvelles étiquettes pour les colis qui restent.",
  "Several customers' pieces in one go? Save each customer's share and add the next.":
    "Les colis de plusieurs clients d’un coup ? Enregistrez la part de chaque client, puis ajoutez la suivante.",
  Split: "Partagé",
  // The public tracking page (guest-tracking.tsx).
  "This shipment travels in parts": "Cet envoi voyage en plusieurs parties",
  "Each part has its own code and its own updates.": "Chaque partie a son propre code et ses propres mises à jour.",
  "Final price": "Prix final",
  Balance: "Solde",
  "For your privacy, only the shipment status, its payment and shipping details are shown here.":
    "Pour votre confidentialité, seuls le statut de l’envoi, son paiement et les détails d’expédition sont affichés ici.",
  // The server's refusals for pieces (container_manifest.js CONTAINER_MESSAGES).
  "Add at least one piece.": "Ajoutez au moins un colis.",
  "A package can have at most 60 pieces.": "Un envoi peut compter au plus 60 colis.",
  "Say what each piece is: a barrel, a box, or something else.":
    "Indiquez ce qu’est chaque colis : un baril, un carton ou autre chose.",
  "Say what each box or item is.": "Indiquez ce que contient chaque boîte ou ce qu’est chaque article.",
  "Keep each piece's description to 120 characters.":
    "Limitez la description de chaque colis à 120 caractères.",
  "Enter a piece's length, width and height in inches, or leave all three empty.":
    "Saisissez la longueur, la largeur et la hauteur d’un colis en pouces, ou laissez les trois vides.",
  "Enter each piece's price in dollars, zero or more.":
    "Saisissez le prix de chaque colis en dollars, zéro ou plus.",
  "Choose how many pieces go in: from 1 to the number the package has.":
    "Choisissez combien de colis partent : de 1 au nombre que compte l’envoi.",
  "Other parts of this package are still listed. Remove them first.":
    "D’autres parties de cet envoi sont encore listées. Retirez-les d’abord.",
});

// Inventory (docs/INVENTORY.md): the products, stock, tags and counter-sales
// console, its public tag page and the sentences the server's refusals map to.
Object.assign(TEXT_TRANSLATIONS, {
  "Enter the product's name.": "Saisissez le nom du produit.",
  "The product's name is too long.": "Le nom du produit est trop long.",
  "Type the product's code to confirm the deletion.":
    "Saisissez le code du produit pour confirmer la suppression.",
  "A link to a picture on the web. Leave empty for none.":
    "Un lien vers une image sur le web. Laissez vide s’il n’y en a pas.",
  "A sale was rung up for more than the count showed, so the count went to 0. Count the shelf and set the real number to clear this mark.":
    "Une vente a dépassé la quantité affichée, donc la quantité est passée à 0. Comptez le rayon et définissez le vrai nombre pour effacer cette marque.",
  "Add at least one product to the sale.": "Ajoutez au moins un produit à la vente.",
  "Add stock / set count": "Ajouter du stock / définir la quantité",
  "Add stock or set the count": "Ajouter du stock ou définir la quantité",
  "Add stock that arrived": "Ajouter le stock arrivé",
  "Add stock": "Ajouter du stock",
  "All products": "Tous les produits",
  "Archive": "Archiver",
  "Archived": "Archivé",
  "Best sellers": "Meilleures ventes",
  "Change what is shown at the counter. The count changes through Add stock.":
    "Modifiez ce qui s’affiche au comptoir. La quantité change avec Ajouter du stock.",
  "Choose between 1 and 500 tags.": "Choisissez entre 1 et 500 étiquettes.",
  "Confirm the deletion first.": "Confirmez d’abord la suppression.",
  "Copy code": "Copier le code",
  "Cost ($)": "Coût ($)",
  "Cost": "Coût",
  "Could not reach Laawol. Check your connection and try again.":
    "Impossible de joindre Laawol. Vérifiez votre connexion et réessayez.",
  "Count after": "Quantité après",
  "Count saved.": "Quantité enregistrée.",
  "Count set": "Quantité définie",
  "Count was off": "Quantité inexacte",
  "Delete the product": "Supprimer le produit",
  "Delete this product?": "Supprimer ce produit ?",
  "Discount": "Remise",
  "Each tag is a QR code only, made for a 2 × 1 inch thermal label. Anyone who scans it with a phone camera sees a plain page with no product details; staff scanning it in the Laawol app can sell it.":
    "Chaque étiquette est un simple code QR, prévu pour une étiquette thermique de 2 × 1 pouce. Quiconque la scanne avec l’appareil photo d’un téléphone voit une page neutre sans détail sur le produit ; le personnel qui la scanne dans l’application Laawol peut vendre le produit.",
  "Edit product": "Modifier le produit",
  "Enter how many are in stock, a whole number from 0.":
    "Saisissez la quantité en stock, un nombre entier à partir de 0.",
  "Enter how many are sold, a whole number above zero.":
    "Saisissez la quantité vendue, un nombre entier supérieur à zéro.",
  "Enter how many to add, a whole number above zero.":
    "Saisissez la quantité à ajouter, un nombre entier supérieur à zéro.",
  "Enter the cost in dollars, or leave it empty.":
    "Saisissez le coût en dollars, ou laissez le champ vide.",
  "Enter the low-stock number as a whole number, or leave it empty.":
    "Saisissez le seuil de stock bas en nombre entier, ou laissez le champ vide.",
  "Enter the number you counted, a whole number from 0.":
    "Saisissez le nombre compté, un nombre entier à partir de 0.",
  "Enter the price it sold at, in dollars.": "Saisissez le prix de vente, en dollars.",
  "Every sale rung up at the counter in the Laawol app. Open one to see what each product was listed at and what it sold for. Voiding a sale puts its stock back and keeps it here, marked.":
    "Toutes les ventes encaissées au comptoir dans l’application Laawol. Ouvrez-en une pour voir le prix catalogue de chaque produit et son prix de vente. Annuler une vente remet son stock en place et la garde ici, marquée.",
  "Filter products": "Filtrer les produits",
  "Flagged as low at or below this number, and always at 0.":
    "Signalé comme bas à ce nombre ou en dessous, et toujours à 0.",
  "From 1 to 500, all with the same code.": "De 1 à 500, toutes avec le même code.",
  "How many in stock": "Quantité en stock",
  "How many tags": "Nombre d’étiquettes",
  "How many to add": "Quantité à ajouter",
  "If you may sell it again, archive it instead: it disappears from selling and keeps its history.":
    "Si vous pouvez le revendre, archivez-le plutôt : il disparaît de la vente et son historique est conservé.",
  "In stock now": "En stock actuellement",
  "In stock": "En stock",
  "Inventory is not switched on for this business.":
    "L’inventaire n’est pas activé pour cette entreprise.",
  "Inventory lists": "Listes d’inventaire",
  "Inventory": "Inventaire",
  "Keep the sale": "Garder la vente",
  "Last changed": "Dernière modification",
  "Line total": "Total de la ligne",
  "List price": "Prix catalogue",
  "Low at": "Bas à",
  "Low only at 0": "Bas seulement à 0",
  "Low stock at": "Stock bas à",
  "Low stock": "Stock bas",
  "Name, category or code": "Nom, catégorie ou code",
  "New product": "Nouveau produit",
  "No archived products.": "Aucun produit archivé.",
  "No changes to the count yet.": "Aucun changement de quantité pour l’instant.",
  "No cost entered": "Aucun coût saisi",
  "No product has a count that was off.": "Aucun produit n’a une quantité inexacte.",
  "No product matches that search.": "Aucun produit ne correspond à cette recherche.",
  "No products yet. Add your first product, then print its tag.":
    "Aucun produit pour l’instant. Ajoutez votre premier produit, puis imprimez son étiquette.",
  "No products.": "Aucun produit.",
  "No sales yet. They appear here once staff sell a product in the app.":
    "Aucune vente pour l’instant. Elles apparaissent ici dès que le personnel vend un produit dans l’application.",
  "Nothing is running low.": "Aucun produit n’est en stock bas.",
  "Number counted": "Nombre compté",
  "One product, one tag. Each size or colour is its own product.":
    "Un produit, une étiquette. Chaque taille ou couleur est un produit à part.",
  "Open tags": "Ouvrir les étiquettes produit",
  "Open the tags page": "Ouvrir la page des étiquettes produit",
  "Out of stock": "Rupture de stock",
  "Paid with": "Payé avec",
  "Photo link": "Lien de la photo",
  "Print tags": "Imprimer les étiquettes produit",
  "Product archived. It is hidden from selling and its history is kept.":
    "Produit archivé. Il est masqué de la vente et son historique est conservé.",
  "Product deleted.": "Produit supprimé.",
  "Product figures": "Chiffres du produit",
  "Product is back on sale.": "Le produit est de nouveau en vente.",
  "Product saved.": "Produit enregistré.",
  "Product updated.": "Produit mis à jour.",
  "Product": "Produit",
  "Products": "Produits",
  "Products, stock and counter sales": "Produits, stock et ventes au comptoir",
  "Profit": "Bénéfice",
  "Recount it and set the count.": "Recomptez-le et définissez la quantité.",
  "Running low": "Bientôt épuisés",
  "Sale voided": "Vente annulée",
  "Sale voided. The stock went back.": "Vente annulée. Le stock a été remis.",
  "Sale": "Vente",
  "Sales": "Ventes",
  "Sales summary": "Résumé des ventes",
  "Sales totals": "Totaux des ventes",
  "Save & print tags": "Enregistrer et imprimer les étiquettes",
  "Save the count": "Enregistrer la quantité",
  "Say how the customer paid.": "Indiquez comment le client a payé.",
  "Search products": "Rechercher des produits",
  "Set the count after counting the shelf": "Définir la quantité après avoir compté le rayon",
  "Setting the count corrects it and clears the count-was-off mark.":
    "Définir la quantité la corrige et efface la marque de quantité inexacte.",
  "Shop staff tag": "Étiquette du personnel du magasin",
  "Sign in again to continue.": "Reconnectez-vous pour continuer.",
  "Sold at": "Prix de vente",
  "Starting count": "Quantité de départ",
  "Stock added": "Stock ajouté",
  "Stock added.": "Stock ajouté.",
  "Stock after this": "Stock après ce changement",
  "Stock history": "Historique du stock",
  "Summary period": "Période du résumé",
  "Tag code": "Code de l’étiquette",
  "That product is archived. Unarchive it before selling it.":
    "Ce produit est archivé. Désarchivez-le avant de le vendre.",
  "That product no longer exists.": "Ce produit n’existe plus.",
  "That sale is larger than the system can record.":
    "Cette vente dépasse ce que le système peut enregistrer.",
  "That sale no longer exists.": "Cette vente n’existe plus.",
  "That sale was already voided.": "Cette vente a déjà été annulée.",
  "The category is too long.": "La catégorie est trop longue.",
  "The change did not save.": "La modification n’a pas été enregistrée.",
  "The code is": "Le code est",
  "The note is too long.": "La note est trop longue.",
  "The photo link must be a web address that starts with https://.":
    "Le lien de la photo doit être une adresse web commençant par https://.",
  "The products you sell. Each has one tag: staff scan it in the Laawol app to sell it at the counter, and the count goes down with every sale.":
    "Les produits que vous vendez. Chacun a une étiquette : le personnel la scanne dans l’application Laawol pour le vendre au comptoir, et la quantité diminue à chaque vente.",
  "The tags are not ready yet. Try again in a moment.":
    "Les étiquettes ne sont pas encore prêtes. Réessayez dans un instant.",
  "This cannot be undone. The product and its tags stop working. Sales already made keep its name and price in the history.":
    "Cette action est irréversible. Le produit et ses étiquettes ne fonctionnent plus. Les ventes déjà faites gardent son nom et son prix dans l’historique.",
  "This tag is for the shop's staff. Open it in the Laawol app.":
    "Cette étiquette est réservée au personnel du magasin. Ouvrez-la dans l’application Laawol.",
  "Type the product code to confirm": "Saisissez le code du produit pour confirmer",
  "Unarchive": "Désarchiver",
  "Void the sale": "Annuler la vente",
  "Void this sale": "Annuler cette vente",
  "Void this sale?": "Annuler cette vente ?",
  "Voiding...": "Annulation de la vente...",
  "What happened": "Ce qui s’est passé",
  "What it cost you. Only used to work out profit.":
    "Ce que le produit vous a coûté. Sert uniquement à calculer le bénéfice.",
  "You do not have access to Inventory. Ask the owner to add it to your permissions.":
    "Vous n’avez pas accès à l’inventaire. Demandez au propriétaire de l’ajouter à vos autorisations.",
  "from the costs you entered": "d’après les coûts saisis",
  "in discounts": "de remises",
  "items sold": "articles vendus",
  "what was taken at the counter": "ce qui a été encaissé au comptoir",
});

// The platform admin's Inventory switch on a business (docs/INVENTORY.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Inventory service": "Service d’inventaire",
  "Inventory is on": "L’inventaire est activé",
  "Inventory is off": "L’inventaire est désactivé",
  "Switch Inventory on": "Activer l’inventaire",
  "Switch Inventory off": "Désactiver l’inventaire",
  "Inventory switched on": "Inventaire activé",
  "Inventory switched off": "Inventaire désactivé",
  "Requested Inventory": "Inventaire demandé",
});

// Inventory v2 (docs/INVENTORY.md, "Categories and stores (v2)"): the
// categories manager and breakdown, the stores manager, per-store stock,
// transfers, the owner's store access on People, and the refusals the server
// raises for them. Short words ("Store", "Stores") are exact keys; the regex
// only reaches them inside text that has no entry of its own.
Object.assign(TEXT_TRANSLATIONS, {
  "Categories": "Catégories",
  "Uncategorized": "Sans catégorie",
  "All categories": "Toutes les catégories",
  "Filter by category": "Filtrer par catégorie",
  "No category": "Aucune catégorie",
  "Add a new category": "Ajouter une nouvelle catégorie",
  "New category name": "Nom de la nouvelle catégorie",
  "Archived categories": "Catégories archivées",
  "Save the name": "Enregistrer le nom",
  "Rename": "Renommer",
  "Restore": "Restaurer",
  "Group your products. The same list is used in every store. A category is archived, never deleted: its products keep it.":
    "Regroupez vos produits. La même liste sert dans tous les magasins. Une catégorie est archivée, jamais supprimée : ses produits la gardent.",
  "No categories yet. Add the first one above, or add one while you create a product.":
    "Aucune catégorie pour l’instant. Ajoutez la première ci-dessus, ou ajoutez-en une en créant un produit.",
  "Category added.": "Catégorie ajoutée.",
  "Category renamed.": "Catégorie renommée.",
  "Category archived. Its products keep it.": "Catégorie archivée. Ses produits la gardent.",
  "Category restored.": "Catégorie restaurée.",
  "Items sold": "Articles vendus",
  "Stores": "Magasins",
  "Store": "Magasin",
  "By store": "Par magasin",
  "All stores": "Tous les magasins",
  "Filter by store": "Filtrer par magasin",
  "No store": "Aucun magasin",
  "New store": "Nouveau magasin",
  "Edit store": "Modifier le magasin",
  "Store name": "Nom du magasin",
  "Add a store": "Ajouter un magasin",
  "Add store": "Ajouter le magasin",
  "Archived stores": "Magasins archivés",
  "Your products and counts are in one store today. Add another store to count the stock of each one separately.":
    "Vos produits et vos quantités sont dans un seul magasin aujourd’hui. Ajoutez un autre magasin pour compter le stock de chacun séparément.",
  "Stock is counted in each store. Staff work in their home store; you can let someone work in all of them from People.":
    "Le stock est compté dans chaque magasin. Le personnel travaille dans son magasin d’attache ; vous pouvez autoriser quelqu’un à travailler dans tous depuis Équipe.",
  "No store added yet. Your products stay in your main store until you add one.":
    "Aucun magasin ajouté pour l’instant. Vos produits restent dans votre magasin principal tant que vous n’en ajoutez pas.",
  "Store added.": "Magasin ajouté.",
  "Store updated.": "Magasin mis à jour.",
  "Store archived.": "Magasin archivé.",
  "Store restored.": "Magasin restauré.",
  "How many in stock in each store": "Quantité en stock dans chaque magasin",
  "Flagged as low in a store at or below this number, and always at 0.":
    "Signalé comme bas dans un magasin à ce nombre ou en dessous, et toujours à 0.",
  "You have no home store yet. Ask the owner to assign one before adding stock.":
    "Vous n’avez pas encore de magasin d’attache. Demandez au propriétaire de vous en attribuer un avant d’ajouter du stock.",
  "You have no home store yet. Ask the owner to assign one in People, then the products and sales of your store appear here.":
    "Vous n’avez pas encore de magasin d’attache. Demandez au propriétaire de vous en attribuer un dans Équipe : les produits et les ventes de votre magasin apparaîtront ensuite ici.",
  "No sales from this store in the sales loaded so far.":
    "Aucune vente de ce magasin parmi les ventes chargées jusqu’ici.",
  "Move stock": "Déplacer du stock",
  "Move stock between stores": "Déplacer du stock entre magasins",
  "The total does not change: what leaves one store arrives in the other.":
    "Le total ne change pas : ce qui sort d’un magasin arrive dans l’autre.",
  "Choose a product": "Choisir un produit",
  "From store": "Du magasin",
  "To store": "Vers le magasin",
  "Choose a store": "Choisir un magasin",
  "How many to move": "Quantité à déplacer",
  "After this": "Après ce déplacement",
  "Stock moved": "Stock déplacé",
  "Stock moved.": "Stock déplacé.",
  "Inventory stores": "Magasins de l’inventaire",
  "Home store": "Magasin d’attache",
  "No home store": "Aucun magasin d’attache",
  "Works in all stores": "Travaille dans tous les magasins",
  "Save store access": "Enregistrer l’accès aux magasins",
  "Store access saved": "Accès aux magasins enregistré",
  // The server's refusals for categories and stores, and the checks made before the call.
  "Enter a whole number from 0 for each store, or leave it empty.":
    "Saisissez un nombre entier à partir de 0 pour chaque magasin, ou laissez le champ vide.",
  "Choose which store.": "Choisissez le magasin.",
  "Choose the product to move.": "Choisissez le produit à déplacer.",
  "Choose the store it leaves and the store it goes to.":
    "Choisissez le magasin d’où il part et celui où il arrive.",
  "Enter how many to move, a whole number above zero.":
    "Saisissez la quantité à déplacer, un nombre entier supérieur à zéro.",
  "The store's name is too long.": "Le nom du magasin est trop long.",
  "The address or phone number is too long.":
    "L’adresse ou le numéro de téléphone est trop long.",
  "Choose a home store, or let this person work in all stores.":
    "Choisissez un magasin d’attache, ou autorisez cette personne à travailler dans tous les magasins.",
  "Enter the category's name.": "Saisissez le nom de la catégorie.",
  "You already have a category with that name.": "Vous avez déjà une catégorie portant ce nom.",
  "That category no longer exists.": "Cette catégorie n’existe plus.",
  "Enter the store's name.": "Saisissez le nom du magasin.",
  "That store no longer exists.": "Ce magasin n’existe plus.",
  "That store is archived. Restore it first.": "Ce magasin est archivé. Restaurez-le d’abord.",
  "That store still has stock. Move it to another store first.":
    "Ce magasin a encore du stock. Déplacez-le d’abord vers un autre magasin.",
  "You can only work in your own store.": "Vous ne pouvez travailler que dans votre propre magasin.",
  "You have no home store yet. Ask the owner to assign one.":
    "Vous n’avez pas encore de magasin d’attache. Demandez au propriétaire de vous en attribuer un.",
  "Choose two different stores.": "Choisissez deux magasins différents.",
  "There are not enough in the store it leaves to move that many.":
    "Il n’y en a pas assez dans le magasin d’où il part pour en déplacer autant.",
  "Only the owner can do this.": "Seul le propriétaire peut faire cela.",
});

// Inventory v3 (docs/INVENTORY.md, "Brands and quick entry (v3)"): the brands
// manager and breakdown, the brand picker and filter, "Save and add another
// like it", and the refusals the server raises for brands. "Brand" is feminine
// in French ("marque").
Object.assign(TEXT_TRANSLATIONS, {
  "Brand": "Marque",
  "Brands": "Marques",
  "All brands": "Toutes les marques",
  "No brand": "Aucune marque",
  "Filter by brand": "Filtrer par marque",
  "Add a new brand": "Ajouter une nouvelle marque",
  "New brand name": "Nom de la nouvelle marque",
  "Brand name": "Nom de la marque",
  "Archived brands": "Marques archivées",
  "A brand goes in front of a product's name, like “Jordan 11”. The same list is used in every store. A brand is archived, never deleted: its products keep it.":
    "Une marque se place devant le nom d’un produit, comme « Jordan 11 ». La même liste sert dans tous les magasins. Une marque est archivée, jamais supprimée : ses produits la gardent.",
  "No brands yet. Add the first one above, or add one while you create a product.":
    "Aucune marque pour l’instant. Ajoutez la première ci-dessus, ou ajoutez-en une en créant un produit.",
  "Brand added.": "Marque ajoutée.",
  "Brand renamed.": "Marque renommée.",
  "Brand archived. Its products keep it.": "Marque archivée. Ses produits la gardent.",
  "Brand restored.": "Marque restaurée.",
  "Brand, name, category or code": "Marque, nom, catégorie ou code",
  "Type the name without the brand. The brand you pick below is shown in front of it.":
    "Saisissez le nom sans la marque. La marque choisie ci-dessous s’affiche devant.",
  "Save and add another like it": "Enregistrer et en ajouter un autre semblable",
  // The server's refusals for brands, and the checks made before the call.
  "The brand is too long.": "La marque est trop longue.",
  "Enter the brand's name.": "Saisissez le nom de la marque.",
  "You already have a brand with that name.": "Vous avez déjà une marque portant ce nom.",
  "That brand no longer exists.": "Cette marque n’existe plus.",
});

// Inventory v4: credit sales (credit block, Credit owed, payment and collector
// dialogs) and the sales history.
Object.assign(TEXT_TRANSLATIONS, {
  "Enter the customer's name and phone number.": "Saisissez le nom et le numéro de téléphone du client.",
  "Enter the customer's phone number with its country code.": "Saisissez le numéro de téléphone du client avec son indicatif pays.",
  "A notification when someone else rings up a sale": "Une notification quand quelqu’un d’autre enregistre une vente",
  "All sales": "Toutes les ventes",
  "Average sale": "Vente moyenne",
  "By collector": "Par encaisseur",
  "By customer": "Par client",
  "By payment method": "Par moyen de paiement",
  "By seller": "Par vendeur",
  "Change collector": "Changer l’encaisseur",
  "Change the collector": "Changer la personne qui encaisse",
  "Choose who collects the rest: someone of this business.": "Choisissez qui encaisse le reste : une personne de cette entreprise.",
  "Choose who received the money: someone of this business.": "Choisissez qui a reçu l’argent : une personne de cette entreprise.",
  "Collector saved.": "Encaisseur enregistré.",
  "Collected by": "Encaissé par",
  "Credit I collect": "Crédits que j’encaisse",
  "Credit open": "Crédit ouvert",
  "Credit overdue": "Crédit en retard",
  "Credit paid off": "Crédit soldé",
  "Credit paid": "Crédit payé",
  "Credit payment reverted": "Paiement de crédit annulé",
  "Credit payment": "Paiement de crédit",
  "Credit still owed": "Crédit encore dû",
  "Credit totals": "Totaux du crédit",
  "Credit details": "Détails du crédit",
  "Credit owed": "Crédit dû",
  "Customer name or phone": "Nom ou téléphone du client",
  "Day": "Jour",
  "Week": "Semaine",
  "Month": "Mois",
  "Due date": "Date d’échéance",
  "Enter the amount received, more than zero.": "Saisissez le montant reçu, supérieur à zéro.",
  "Every collector": "Tous les encaisseurs",
  "Filter by collector": "Filtrer par encaisseur",
  "Filter sales by credit": "Filtrer les ventes par crédit",
  "Range start": "Début de la période",
  "Range end": "Fin de la période",
  "Gross profit": "Bénéfice brut",
  "Group credit": "Regrouper le crédit",
  "History period": "Période de l’historique",
  "Money was already collected on this credit. Revert those payments before voiding the sale.": "De l’argent a déjà été encaissé sur ce crédit. Annulez ces paiements avant d’annuler la vente.",
  "Next period": "Période suivante",
  "Previous period": "Période précédente",
  "No credit matches this filter.": "Aucun crédit ne correspond à ce filtre.",
  "No payments since the sale.": "Aucun paiement depuis la vente.",
  "No sales in this period.": "Aucune vente sur cette période.",
  "No sales match this filter in the sales loaded so far.": "Aucune vente ne correspond à ce filtre parmi les ventes chargées.",
  "Nobody owes the shop anything. Sales on credit appear here until they are paid.": "Personne ne doit rien à la boutique. Les ventes à crédit apparaissent ici jusqu’à leur paiement.",
  "Nothing happened in this period.": "Rien ne s’est passé sur cette période.",
  "Oldest due first": "Échéance la plus ancienne d’abord",
  "On credit": "À crédit",
  "Overdue only": "En retard seulement",
  "Paid now": "Payé maintenant",
  "Pay all that is owed": "Payer tout ce qui est dû",
  "Period totals": "Totaux de la période",
  "When": "Quand",
  "Pick a day": "Choisir un jour",
  "Remove the due date": "Retirer l’échéance",
  "Sales at my store": "Ventes de mon magasin",
  // Fleet alerts to admins (notification preferences; docs/FLEET.md section 18).
  "Fleet alerts": "Alertes Flotte",
  "New plates, drivers and payments, grouped; anything that needs you at once.": "Nouvelles plaques, nouveaux chauffeurs et paiements, regroupés ; ce qui demande votre action, tout de suite.",
  "Only what needs me": "Seulement ce qui est à faire",
  "Off": "Désactivées",
  // Staff activity alerts (notification preferences): a car parked / a package
  // saved by someone else of the business.
  "Cars parked by my team": "Voitures garées par mon équipe",
  "A notification when someone else of the business parks a car": "Une notification quand quelqu’un d’autre de l’entreprise gare une voiture",
  "Packages saved by my team": "Colis enregistrés par mon équipe",
  "A notification when someone else of the business saves a package": "Une notification quand quelqu’un d’autre de l’entreprise enregistre un colis",
  // Platform activity alerts (admin console "My alerts"): cars parked,
  // packages saved and shop sales in every business, for platform admins.
  "My alerts": "Mes alertes",
  "Platform activity": "Activité de la plateforme",
  "A push when a car is parked, a package saved or a shop sale is made in any business (grouped every 10 minutes)": "Une notification quand une voiture est garée, un colis enregistré ou une vente faite en boutique dans n’importe quelle entreprise (regroupées toutes les 10 minutes)",
  "Platform activity alerts on": "Alertes d’activité de la plateforme activées",
  "Platform activity alerts off": "Alertes d’activité de la plateforme désactivées",
  "Sales by day": "Ventes par jour",
  "Sales by hour": "Ventes par heure",
  "Sales by month": "Ventes par mois",
  "Sales history": "Historique des ventes",
  "Sales the customer has not finished paying, oldest due date first. Open one to record a payment or change who collects it.": "Les ventes que le client n’a pas fini de payer, l’échéance la plus ancienne d’abord. Ouvrez-en une pour enregistrer un paiement ou changer qui l’encaisse.",
  "Search credit": "Rechercher un crédit",
  "Show range": "Afficher la période",
  "That is more than the customer still owes.": "C’est plus que ce que le client doit encore.",
  "That sale was not made on credit.": "Cette vente n’a pas été faite à crédit.",
  "The amount paid now must be less than the sale total.": "Le montant payé maintenant doit être inférieur au total de la vente.",
  "The credit details could not be read.": "Les informations du crédit n’ont pas pu être lues.",
  "The due date must be today or later.": "L’échéance doit être aujourd’hui ou plus tard.",
  "The new collector gets a notification. Past the due date, the collector and the owner are reminded every three days until it is paid.": "Le nouvel encaisseur reçoit une notification. Après l’échéance, l’encaisseur et le propriétaire reçoivent un rappel tous les trois jours jusqu’au paiement.",
  "The newest events of this period are shown.": "Les événements les plus récents de cette période sont affichés.",
  "Top brands": "Meilleures marques",
  "Top categories": "Meilleures catégories",
  "Top products": "Meilleurs produits",
  "Total sales": "Total des ventes",
  "When a sale on credit is given to you to collect, and when it is overdue": "Quand une vente à crédit vous est confiée à encaisser, et quand elle est en retard",
  "Who collects it": "Qui l’encaisse",
  "everything sold": "tout ce qui a été vendu",
  "Choose who received the money": "Choisissez qui a reçu l’argent",
  // Switching a sale between paid and credit (v6).
  "Switch to credit": "Passer à crédit",
  "Switch to paid": "Passer en payée",
  "Put this sale on credit": "Passer cette vente à crédit",
  "Mark this sale as paid": "Marquer cette vente comme payée",
  "The customer did not pay it all. Say who owes the rest. What was paid at the time keeps how it was paid and who received it.":
    "Le client n’a pas tout payé. Indiquez qui doit le reste. Ce qui a été payé au moment de la vente garde son mode de paiement et la personne qui l’a reçu.",
  "How much did they pay at the time? ($)": "Combien a-t-il payé au moment de la vente ? ($)",
  "Customer phone (optional)": "Téléphone du client (facultatif)",
  "The collector gets a notification. Past the due date, the collector and the owner are reminded every three days until it is paid.":
    "La personne qui encaisse reçoit une notification. Après l’échéance, elle et le propriétaire reçoivent un rappel tous les trois jours jusqu’au paiement.",
  "Switches between paid and credit": "Passages entre payée et crédit",
  "Choose whether the sale becomes a credit sale or a paid sale.": "Choisissez si la vente devient une vente à crédit ou une vente payée.",
  "This sale is already on credit.": "Cette vente est déjà à crédit.",
  "This sale is already paid in full.": "Cette vente est déjà entièrement payée.",
  "Money was already collected on this credit, so it can't become a paid sale. Use Record a payment for what is still owed.":
    "De l’argent a déjà été encaissé sur ce crédit, elle ne peut donc pas devenir une vente payée. Utilisez Enregistrer un paiement pour ce qui reste dû.",
  "This sale was switched too many times.": "Cette vente a été modifiée trop de fois.",
});

// Zelle bank check (docs/ZELLE_BANK_CHECK.md): the owner's bank card, the
// Check Zelle button on payment rows, and the server's refusals.
Object.assign(TEXT_TRANSLATIONS, {
  "Bank for Zelle checks": "Banque pour vérifier les Zelle",
  "Connect the business's bank so staff can check a Zelle payment at the counter without calling you. Laawol only reads deposits; it cannot move money. Staff never see your balance or other transactions.":
    "Connectez la banque de l’entreprise pour que l’équipe puisse vérifier un paiement Zelle au comptoir sans vous appeler. Laawol lit seulement les dépôts ; il ne peut pas déplacer d’argent. L’équipe ne voit jamais votre solde ni vos autres opérations.",
  "Connect bank": "Connecter la banque",
  Reconnect: "Reconnecter",
  Disconnect: "Déconnecter la banque",
  "Connecting…": "Connexion…",
  "Check window": "Fenêtre de vérification",
  "Staff look for a deposit of exactly the payment's amount, this many minutes before or after it was recorded.":
    "L’équipe cherche un dépôt du montant exact du paiement, jusqu’à ce nombre de minutes avant ou après son enregistrement.",
  "Disconnect the bank? Staff can no longer check Zelle payments until you connect it again.":
    "Déconnecter la banque ? L’équipe ne pourra plus vérifier les paiements Zelle tant que vous ne la reconnectez pas.",
  "Bank connected.": "Banque connectée.",
  "Bank disconnected.": "Banque déconnectée.",
  "Check window saved.": "Fenêtre de vérification enregistrée.",
  "Last read": "Dernière lecture",
  "Not read yet": "Pas encore lue",
  "The bank needs you to sign in again before staff can check Zelle payments.":
    "La banque vous demande de vous reconnecter avant que l’équipe puisse vérifier les paiements Zelle.",
  "The bank connected, but its history is still being prepared. Checks work in a few minutes.":
    "La banque est connectée, mais son historique est encore en préparation. Les vérifications fonctionneront dans quelques minutes.",
  "Loading the bank…": "Chargement de la banque…",
  Connected: "Connectée",
  "Sign in again": "Reconnexion nécessaire",
  "Not connected": "Non connectée",
  "Check Zelle": "Vérifier le Zelle",
  "Checking…": "Vérification…",
  "Zelle confirmed": "Zelle confirmé",
  "Not found yet": "Pas encore trouvé",
  "Check again": "Vérifier à nouveau",
  "No deposit of this amount has arrived yet. Ask the customer to wait a minute, then check again.":
    "Aucun dépôt de ce montant n’est encore arrivé. Demandez au client de patienter une minute, puis vérifiez à nouveau.",
  "Several deposits of this amount arrived. Pick the one from this customer:":
    "Plusieurs dépôts de ce montant sont arrivés. Choisissez celui de ce client :",
  "This one": "Celui-ci",
  "The bank check did not finish. Try again.": "La vérification bancaire n’a pas abouti. Réessayez.",
  // The server's refusals (zelle-check.ts ZELLE_MESSAGES).
  "Only the business owner can manage the bank connection.":
    "Seul le propriétaire de l’entreprise peut gérer la connexion bancaire.",
  "This account cannot use the bank check for this business.":
    "Ce compte ne peut pas utiliser la vérification bancaire de cette entreprise.",
  "No bank is connected for Zelle checks. Ask the owner to connect one.":
    "Aucune banque n’est connectée pour vérifier les Zelle. Demandez au propriétaire d’en connecter une.",
  "The bank needs the owner to sign in to it again.":
    "La banque demande au propriétaire de s’y reconnecter.",
  "That payment was not recorded as Zelle.": "Ce paiement n’a pas été enregistré comme Zelle.",
  "That payment could not be found.": "Ce paiement est introuvable.",
  "That payment was voided or reverted.": "Ce paiement a été annulé.",
  "That kind of payment cannot be checked.": "Ce type de paiement ne peut pas être vérifié.",
  "The check window must be between 2 and 60 minutes.":
    "La fenêtre de vérification doit être comprise entre 2 et 60 minutes.",
  "Say which app is connecting: ios, android or web.":
    "Indiquez quelle application se connecte : ios, android ou web.",
  "The bank sign-in did not finish. Try connecting again.":
    "La connexion à la banque n’a pas abouti. Réessayez de connecter.",
  "That bank login has no checking or savings account.":
    "Cet accès bancaire n’a ni compte courant ni compte d’épargne.",
  "That deposit does not match this payment.": "Ce dépôt ne correspond pas à ce paiement.",
  "That deposit already confirmed another payment.": "Ce dépôt a déjà confirmé un autre paiement.",
  "The bank could not be reached. Try again.": "Impossible de joindre la banque. Réessayez.",
  "You can only check payments of your own store.":
    "Vous ne pouvez vérifier que les paiements de votre propre magasin.",
  "Inventory is not switched on for this business.":
    "L’inventaire n’est pas activé pour cette entreprise.",
  "You do not have access to this payment.": "Vous n’avez pas accès à ce paiement.",
  "The check did not reach Laawol. Check the connection and try again.":
    "La vérification n’a pas atteint Laawol. Vérifiez la connexion et réessayez.",
  "The bank sign-in window could not open. Try again.":
    "La fenêtre de connexion à la banque n’a pas pu s’ouvrir. Réessayez.",
});

// Check bank any time (docs/ZELLE_BANK_CHECK.md): the header button, the
// dialog, "Use for a sale", the owner's usage and monthly limit, the admin's
// bill (deal lines and the month's bank usage) and the new refusals.
Object.assign(TEXT_TRANSLATIONS, {
  "Check bank": "Vérifier la banque",
  "Connect a bank for Zelle checks": "Connecter une banque pour vérifier les Zelle",
  "The bank needs you to sign in again": "La banque vous demande de vous reconnecter",
  "Connect a bank": "Connecter une banque",
  "Reconnect the bank": "Reconnecter la banque",
  "See whether a Zelle payment reached the business's bank before you record it.":
    "Voyez si un paiement Zelle est arrivé à la banque de l’entreprise avant de l’enregistrer.",
  "Exact amount": "Montant exact",
  "When was it sent?": "Quand a-t-il été envoyé ?",
  "Last 15 minutes": "15 dernières minutes",
  "Last hour": "Dernière heure",
  "Check now": "Vérifier maintenant",
  "Deposit received": "Dépôt reçu",
  "Several deposits of this amount arrived. Ask the customer which one is theirs:":
    "Plusieurs dépôts de ce montant sont arrivés. Demandez au client lequel est le sien :",
  "Not yet": "Pas encore",
  "No deposit of this amount has arrived in that time yet. Ask the customer to wait a minute, then check again.":
    "Aucun dépôt de ce montant n’est encore arrivé sur cette période. Demandez au client de patienter une minute, puis vérifiez à nouveau.",
  "This month's limit of paid bank refreshes is reached, so new deposits may take longer to show.":
    "La limite mensuelle d’actualisations bancaires payantes est atteinte : les nouveaux dépôts peuvent mettre plus de temps à apparaître.",
  "Checking again on its own every 20 seconds for 3 minutes.":
    "Nouvelle vérification automatique toutes les 20 secondes pendant 3 minutes.",
  "Use for a sale": "Utiliser pour une vente",
  "Enter the exact amount that was sent.": "Saisissez le montant exact qui a été envoyé.",
  "Searching…": "Recherche…",
  "Use this one": "Utiliser celui-ci",
  "Not now": "Pas maintenant",
  "Package payment": "Paiement de colis",
  "Recent payments of this amount": "Paiements récents de ce montant",
  "Search results": "Résultats de la recherche",
  "No sale or payment of exactly this amount is waiting. Record the sale as Zelle first, or search for it.":
    "Aucune vente ni aucun paiement de ce montant exact n’est en attente. Enregistrez d’abord la vente en Zelle, ou recherchez-la.",
  "Nothing of this amount matches that search.": "Rien de ce montant ne correspond à cette recherche.",
  "Used for this payment. It now shows as Zelle confirmed.":
    "Utilisé pour ce paiement. Il apparaît maintenant comme Zelle confirmé.",
  "That payment was already confirmed by the bank.": "Ce paiement a déjà été confirmé par la banque.",
  // The month's usage and the owner's monthly limit (bank-usage-summary.tsx, bank-zelle-card.tsx).
  Checks: "Vérifications",
  "Paid refreshes": "Actualisations payantes",
  "Estimated cost": "Coût estimé",
  "By team member": "Par membre de l’équipe",
  "Team member": "Membre de l’équipe",
  "No bank checks this month yet.": "Aucune vérification bancaire ce mois-ci pour l’instant.",
  "This month's limit is reached: checks still work, but new deposits can take longer to show.":
    "La limite du mois est atteinte : les vérifications fonctionnent toujours, mais les nouveaux dépôts peuvent mettre plus de temps à apparaître.",
  "Monthly limit of paid refreshes": "Limite mensuelle d’actualisations payantes",
  "Each check may ask the bank for new deposits, which costs about $0.12. Past this many a month, checks still work but only read what the bank already sent, so new deposits can take longer to show. 0 means never pay for a refresh.":
    "Chaque vérification peut demander les nouveaux dépôts à la banque, ce qui coûte environ 0,12 $. Au-delà de ce nombre par mois, les vérifications fonctionnent toujours mais lisent seulement ce que la banque a déjà envoyé : les nouveaux dépôts peuvent donc mettre plus de temps à apparaître. 0 signifie ne jamais payer d’actualisation.",
  "Monthly limit saved.": "Limite mensuelle enregistrée.",
  "Enter a whole number from 0 to 1000.": "Saisissez un nombre entier de 0 à 1000.",
  // The new refusals (zelle-check.ts ZELLE_MESSAGES, BANK_ERROR_MESSAGES).
  "That kind of bank check is not known.": "Ce type de vérification bancaire est inconnu.",
  "Choose when it was sent: last 15 minutes, last hour or today.":
    "Choisissez quand il a été envoyé : 15 dernières minutes, dernière heure ou aujourd’hui.",
  "The monthly limit must be a whole number from 0 to 1000.":
    "La limite mensuelle doit être un nombre entier de 0 à 1000.",
  "That payment is not for the same amount as the deposit.": "Ce paiement n’est pas du même montant que le dépôt.",
  "The bank is busy right now. Try again in a minute.": "La banque est occupée pour le moment. Réessayez dans une minute.",
  "The bank's history is still being prepared. Try again in a few minutes.":
    "L’historique de la banque est encore en préparation. Réessayez dans quelques minutes.",
  // Platform billing: the two bank deal lines and the bill's bank usage (billing-views.tsx).
  "a month with a connected bank": "par mois avec une banque connectée",
  "per paid refresh": "par actualisation payante",
  "No bank was connected this month.": "Aucune banque n’était connectée ce mois-ci.",
  "Bank checks this month": "Vérifications bancaires ce mois-ci",
  "Bank connected": "Banque connectée",
  "No bank connected": "Aucune banque connectée",
  "Estimated cost is what Plaid bills for the paid refreshes ($0.12 each). Checks themselves are free.":
    "Le coût estimé correspond à ce que Plaid facture pour les actualisations payantes (0,12 $ chacune). Les vérifications elles-mêmes sont gratuites.",
  "Bank connection": "Connexion bancaire",
  "Per month with a connected bank": "Par mois avec une banque connectée",
  "Charged for a month in which the business had its bank connected for Zelle checks.":
    "Facturé pour un mois où la banque de l’entreprise était connectée pour vérifier les Zelle.",
  "Bank checks": "Vérifications bancaires",
  "Per paid bank refresh": "Par actualisation bancaire payante",
  "A check that asks the bank for new deposits is a paid refresh. Re-checks that only read are free.":
    "Une vérification qui demande les nouveaux dépôts à la banque est une actualisation payante. Les vérifications qui ne font que relire sont gratuites.",
  "Per paid refresh": "Par actualisation payante",
  "Paid bank refreshes": "Actualisations bancaires payantes",
});

// Package requests (docs/PACKAGE_REQUESTS.md): the customer's request form
// and estimate page, and the console's Requests view, Expected list and
// request settings.
Object.assign(TEXT_TRANSLATIONS, {
  ". A higher total asks them to confirm again; a lower one is only told.": ". Un total plus élevé lui demande de confirmer à nouveau ; un total plus bas lui est seulement signalé.",
  "A plan, not an appointment: come any time during opening hours.": "C’est un projet, pas un rendez-vous : venez à tout moment pendant les heures d’ouverture.",
  "A request can hold at most 20 pieces.": "Une demande peut contenir au plus 20 colis.",
  "Accept package requests": "Accepter les demandes d’envoi",
  "Add at least one piece.": "Ajoutez au moins un colis.",
  "Add your business address or an office location first.": "Ajoutez d’abord l’adresse de votre entreprise ou un lieu de dépôt.",
  "Afternoon": "Après-midi",
  "Any goods. The business sends you an estimate first.": "Tout type de marchandise. L’entreprise vous envoie d’abord une estimation.",
  "Areas covered:": "Zones desservies :",
  "Areas you cover": "Zones que vous desservez",
  "Back to the request form": "Retour à la demande",
  "Barrel price on estimate": "Prix du baril sur estimation",
  "Barrels only, at the business's price.": "Barils uniquement, au prix de l’entreprise.",
  "Barrels, boxes and more": "Barils, boîtes et plus",
  "Barrels, boxes or anything else. The business sends you an estimate on WhatsApp before you hand anything over.": "Barils, boîtes ou autre chose. L’entreprise vous envoie une estimation sur WhatsApp avant que vous ne remettiez quoi que ce soit.",
  "Bring it in": "Je l’apporte",
  "Card payment for barrels": "Paiement par carte pour les barils",
  "Change the link (once)": "Modifier le lien (une seule fois)",
  "Choose a country and a business.": "Choisissez un pays et une entreprise.",
  "Choose a day in the next 60 days.": "Choisissez un jour dans les 60 prochains jours.",
  "Choose a language.": "Choisissez une langue.",
  "Choose a location": "Choisir un lieu",
  "Choose a pickup day in the next 60 days.": "Choisissez un jour de collecte dans les 60 prochains jours.",
  "Choose a time of day for the pickup.": "Choisissez un moment de la journée pour la collecte.",
  "Choose a valid pickup day and time.": "Choisissez un jour et un moment de collecte valides.",
  "Choose how the goods reach the business.": "Choisissez comment la marchandise arrive à l’entreprise.",
  "Choose how the money arrived.": "Choisissez comment l’argent a été reçu.",
  "Choose someone from your team.": "Choisissez une personne de votre équipe.",
  "Choose what each piece is.": "Indiquez ce qu’est chaque colis.",
  "Choose where you will drop it off.": "Choisissez où vous le déposerez.",
  "Choose who took the money.": "Choisissez qui a reçu l’argent.",
  "Closes": "Ferme à",
  "Collect from me": "Venez le chercher",
  "Confirm the final price of each piece. This registers the package and sends the received message on WhatsApp.": "Confirmez le prix final de chaque colis. Cela enregistre l’envoi et envoie le message de réception sur WhatsApp.",
  "Confirm the final price. This registers the package and sends the received message on WhatsApp.": "Confirmez le prix final. Cela enregistre l’envoi et envoie le message de réception sur WhatsApp.",
  "Confirming...": "Confirmation...",
  "Customer agreed by phone": "Client d’accord par téléphone",
  "Customer confirmed the estimate": "Le client a confirmé l’estimation",
  "Customer not reachable on WhatsApp — call them.": "Client injoignable sur WhatsApp — appelez-le.",
  "Customer said no": "Le client a refusé",
  "Customer said no thanks": "Le client a dit non merci",
  "Customers ask on your request link. Send each one an estimate on WhatsApp; confirmed requests wait in the Waiting list as Expected.": "Les clients font leur demande sur votre lien. Envoyez à chacun une estimation sur WhatsApp ; les demandes confirmées attendent dans la liste d’attente comme Attendues.",
  "Customers who bring goods in plan a day you are open. A location without hours is not offered.": "Les clients qui apportent leurs colis choisissent un jour d’ouverture. Un lieu sans horaires n’est pas proposé.",
  "Decline request": "Refuser la demande",
  "Drop-off location": "Lieu de dépôt",
  "Enter a valid amount.": "Saisissez un montant valide.",
  "Enter a valid pickup fee.": "Saisissez des frais de collecte valides.",
  "Enter the pickup address.": "Saisissez l’adresse de collecte.",
  "Enter the receiver's name.": "Saisissez le nom du destinataire.",
  "Enter the receiver's phone number with its country code.": "Saisissez le numéro du destinataire avec son indicatif pays.",
  "Enter your WhatsApp number with its country code.": "Saisissez votre numéro WhatsApp avec son indicatif pays.",
  "Enter your name.": "Saisissez votre nom.",
  "Estimate": "Estimation",
  "Estimate from": "Estimation de",
  "Estimate sent": "Estimation envoyée",
  "Estimate sent on WhatsApp.": "Estimation envoyée sur WhatsApp.",
  "Estimate sent. The customer is told the price went down.": "Estimation envoyée. Le client est informé que le prix a baissé.",
  "Estimate sent. The price went up, so the customer confirms again.": "Estimation envoyée. Le prix a augmenté, le client doit confirmer à nouveau.",
  "Evening": "Soir",
  "Every piece needs a price.": "Chaque colis doit avoir un prix.",
  "Expected": "Attendus",
  "Final price ($)": "Prix final ($)",
  "Give a reason.": "Indiquez une raison.",
  "Good news: the price went down. Nothing to do, your confirmation stands.": "Bonne nouvelle : le prix a baissé. Rien à faire, votre confirmation reste valable.",
  "How customers ask you to take a package.": "Comment les clients vous demandent de prendre un envoi.",
  "How will the business get it?": "Comment l’entreprise le récupère-t-elle ?",
  "How would you like to pay?": "Comment souhaitez-vous payer ?",
  "I drop it off at the business": "Je le dépose sur place",
  "I no longer need this": "Je n’en ai plus besoin",
  "In the shop": "En boutique",
  "Let customers pay barrels by card when they book": "Permettre aux clients de payer les barils par carte à la réservation",
  "Link name (optional)": "Nom du lien (facultatif)",
  "Loading businesses...": "Chargement des entreprises...",
  "Loading your estimate...": "Chargement de votre estimation...",
  "Marked as agreed by phone. It is now Expected in the Waiting list.": "Marqué comme accepté par téléphone. Il est maintenant attendu dans la liste d’attente.",
  "Morning": "Matin",
  "Needs estimate": "Estimation à faire",
  "No business is taking requests right now. Please check again soon.": "Aucune entreprise ne prend de demandes pour le moment. Revenez bientôt.",
  "No estimate is waiting for a customer.": "Aucune estimation n’attend de client.",
  "No request needs an estimate.": "Aucune demande n’attend d’estimation.",
  "No thanks": "Non merci",
  "Not uploaded": "Non envoyée",
  "Note for the driver (optional)": "Note pour le chauffeur (facultatif)",
  "One line per thing you hand over. Several things packed in one box are one piece.": "Une ligne par chose remise. Plusieurs objets emballés dans une même boîte font un seul colis.",
  "One of the answers is too long.": "Une des réponses est trop longue.",
  "One of the photos could not be used. Add it again.": "Une des photos n’a pas pu être utilisée. Ajoutez-la à nouveau.",
  "Only the business owner can change these settings.": "Seul le propriétaire de l’entreprise peut modifier ces réglages.",
  "Opening hours": "Heures d’ouverture",
  "Opening hours need a start before the end.": "Les heures d’ouverture doivent commencer avant la fin.",
  "Opening…": "Ouverture…",
  "Opens": "Ouvre à",
  "Optional, up to 5 photos. Only the business sees them.": "Facultatif, jusqu’à 5 photos. Seule l’entreprise les voit.",
  "Paid online": "Payé en ligne",
  "Paid online by card": "Payé en ligne par carte",
  "Paid online. The business is expecting you.": "Payé en ligne. L’entreprise vous attend.",
  "Paid orders arrive in the Waiting list as Expected — paid online.": "Les commandes payées arrivent dans la liste d’attente comme Attendues — payées en ligne.",
  "Pay at drop-off or pickup": "Payer au dépôt ou à la collecte",
  "Pay barrels now by card": "Payer les barils maintenant par carte",
  "Photo from the customer": "Photo du client",
  "One price for everything": "Un seul prix pour le tout",
  "The customer sees one total instead of a price per item.": "Le client voit un seul total au lieu d’un prix par article.",
  "From your price list": "De votre liste de prix",
  "Needs your price": "À vous de fixer le prix",
  "Normal price ($, optional)": "Prix normal ($, facultatif)",
  "Price for everything": "Prix pour le tout",
  "Shared equally between the items on the receipt.": "Réparti à parts égales entre les articles sur le reçu.",
  "The customer sees a discount:": "Le client voit une remise :",
  // A discount "only if they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md).
  "Only if they send everything": "Seulement s’il envoie tout",
  "If they bring less, the price goes back to normal. You can still keep the discount.": "S’il apporte moins, le prix redevient normal. Vous pouvez quand même garder la remise.",
  "The customer is sending less. The price is back to normal. You can still send a discount.": "Le client envoie moins. Le prix est redevenu normal. Vous pouvez encore envoyer une remise.",
  "The discount was only for everything on the list.": "La remise était seulement pour toute la liste.",
  "Some items did not come. You kept the discount.": "Des articles ne sont pas venus. Vous avez gardé la remise.",
  "Some items did not come, so the price is back to normal.": "Des articles ne sont pas venus, donc le prix est redevenu normal.",
  "Use the normal price": "Utiliser le prix normal",
  "Keep the discount": "Garder la remise",
  "This price is for everything on your list.": "Ce prix est pour toute votre liste.",
  "Sending less? The price can change.": "Vous envoyez moins ? Le prix peut changer.",
  "I will send less": "J’envoie moins",
  "What will you send?": "Qu’allez-vous envoyer ?",
  "Not sending": "Pas envoyé",
  "One less": "Un de moins",
  "One more": "Un de plus",
  "New price": "Nouveau prix",
  "The discount was for everything on your list.": "La remise était pour toute votre liste.",
  "Keep at least one thing, or tap No thanks below.": "Gardez au moins une chose, ou touchez Non merci plus bas.",
  "Send only these": "Envoyer seulement ça",
  "You changed your list. The discount was for everything, so this is the normal price.": "Vous avez changé votre liste. La remise était pour tout, donc c’est le prix normal.",
  "This list cannot be changed here. Message the business.": "Cette liste ne peut pas être changée ici. Écrivez à l’entreprise.",
  "Nothing was taken off the list.": "Rien n’a été retiré de la liste.",
  "The price changed. Look at the new price first.": "Le prix a changé. Regardez d’abord le nouveau prix.",
  "The customer took items off the list": "Le client a retiré des articles de la liste",
  "The customer is sending less": "Le client envoie moins",
  "Price back to normal (the discount was for everything)": "Prix redevenu normal (la remise était pour tout)",
  "In the total": "Inclus dans le total",
  "Known so far": "Connu pour l’instant",
  // Waiting requests (docs/WAITING_REQUESTS.md).
  "Answer now": "Répondre maintenant",
  "New package request": "Nouvelle demande d'envoi",
  "Silence": "Silence",
  "Turn on sound": "Activer le son",
  "Later": "Plus tard",
  "Remind me in 10 min": "Me rappeler dans 10 min",
  "Comparing prices": "Compare les prix",
  'Customers see "Often slow to answer" when requests go unanswered.': "Les clients voient « Répond souvent lentement » quand les demandes restent sans réponse.",
  "Waiting too long": "En attente depuis trop longtemps",
  "Requests with no price after 4 hours, oldest first.": "Demandes sans prix après 4 heures, les plus anciennes d’abord.",
  "No request is waiting more than 4 hours.": "Aucune demande n’attend depuis plus de 4 heures.",
  "The business will price this": "L’entreprise fixera ce prix",
  "This is not the full price yet. The business will price the rest and send you the full price on WhatsApp before you bring anything.": "Ce n’est pas encore le prix complet. L’entreprise chiffre le reste et vous envoie le prix complet sur WhatsApp avant que vous apportiez quoi que ce soit.",
  "You save": "Vous économisez",
  "Every line needs a price. Tick Free for a line you give for free.": "Chaque ligne doit avoir un prix. Cochez Offert pour une ligne gratuite.",
  "The normal price cannot be lower than your price.": "Le prix normal ne peut pas être plus bas que votre prix.",
  "Enter the price for everything.": "Saisissez le prix pour le tout.",
  "This photo could not be opened": "Impossible d’ouvrir cette photo",
  "Photo of the piece": "Photo du colis",
  "Photos are still uploading...": "Les photos sont encore en cours d’envoi...",
  "Picked up · Received": "Collecté · Reçu",
  "Piece": "Colis",
  "Preferred day": "Jour souhaité",
  "Enter a price for every piece.": "Indiquez un prix pour chaque colis.",
  "Enter the package's price: more than $0.": "Indiquez le prix du colis : plus de 0 $.",
  "QR code": "Code QR",
  "QR code of the request link": "Code QR du lien de demande",
  "Reason:": "Raison :",
  "Received & print labels": "Reçu et imprimer les étiquettes",
  "Receiver's name": "Nom du destinataire",
  "Refresh the page and send again.": "Actualisez la page et renvoyez.",
  "Reminder sent": "Rappel envoyé",
  "Remove photo": "Retirer la photo",
  "Remove this piece": "Retirer ce colis",
  "Request": "Demande",
  "Request cancelled": "Demande annulée",
  "Request cancelled.": "Demande annulée.",
  "Request declined": "Demande refusée",
  "Request declined.": "Demande refusée.",
  "Request expired": "Demande expirée",
  "Request filters": "Filtres des demandes",
  "Request link": "Lien de demande",
  "Request sent": "Demande envoyée",
  "Request sent by the customer": "Demande envoyée par le client",
  "Request settings": "Réglages des demandes",
  "Request settings saved.": "Réglages des demandes enregistrés.",
  "Save settings": "Enregistrer les réglages",
  "Save the request settings first.": "Enregistrez d’abord les réglages des demandes.",
  "Say what each box or item is.": "Indiquez ce que contient chaque boîte ou ce qu’est chaque article.",
  "Say which areas you pick up from.": "Indiquez les zones où vous collectez.",
  "See your estimate": "Voir votre estimation",
  "Send a package": "Envoyer un colis",
  "Send estimate on WhatsApp": "Envoyer l’estimation sur WhatsApp",
  "Send request": "Envoyer la demande",
  "Sizes are inches, all three or none.": "Les dimensions sont en pouces, les trois ou aucune.",
  "Someone else is writing the estimate.": "Quelqu’un d’autre rédige l’estimation.",
  "Someone sent a newer estimate. Reload it first.": "Quelqu’un a envoyé une estimation plus récente. Rechargez-la d’abord.",
  "Tell the business why (optional)": "Dites à l’entreprise pourquoi (facultatif)",
  "That amount is too large.": "Ce montant est trop élevé.",
  "That is more than the price.": "C’est plus que le prix.",
  "That link is already taken.": "Ce lien est déjà pris.",
  "That location is not one of yours.": "Ce lieu ne fait pas partie des vôtres.",
  "That piece is not on the request.": "Ce colis ne fait pas partie de la demande.",
  "The business confirms the pickup time and any pickup fee in its estimate.": "L’entreprise confirme l’heure de collecte et les éventuels frais de collecte dans son estimation.",
  "The business declined this request.": "L’entreprise a refusé cette demande.",
  "The business has received your goods.": "L’entreprise a reçu vos colis.",
  "The business is closed that day.": "L’entreprise est fermée ce jour-là.",
  "The business is writing your estimate. You will get it on WhatsApp.": "L’entreprise rédige votre estimation. Vous la recevrez sur WhatsApp.",
  "The business picks it up": "L’entreprise vient le chercher",
  "The business will send you an estimate": "L’entreprise vous enverra une estimation",
  "The business will send you an estimate for the rest.": "L’entreprise vous enverra une estimation pour le reste.",
  "The business writes your estimate": "L’entreprise rédige votre estimation",
  "The customer confirmed": "Le client a confirmé",
  "The customer sees the reason on their estimate page. No WhatsApp is sent.": "Le client voit la raison sur sa page d’estimation. Aucun WhatsApp n’est envoyé.",
  "The request link can only be changed once.": "Le lien de demande ne peut être modifié qu’une seule fois.",
  "There is no estimate to confirm yet.": "Il n’y a pas encore d’estimation à confirmer.",
  "This business does not pick up.": "Cette entreprise ne fait pas de collecte.",
  "This business does not ship there any more.": "Cette entreprise n’expédie plus vers cette destination.",
  "This business has no drop-off hours yet.": "Cette entreprise n’a pas encore d’horaires de dépôt.",
  "This business is not taking requests right now.": "Cette entreprise ne prend pas de demandes pour le moment.",
  "This estimate changed — see the new one.": "Cette estimation a changé — voyez la nouvelle.",
  "This estimate changed. See the new one.": "Cette estimation a changé. Voyez la nouvelle.",
  "This is an estimate. You pay when the business collects; the final price is set then.": "Ceci est une estimation. Vous payez à la collecte ; le prix final est fixé à ce moment-là.",
  "This request has expired. Send a new one if you still need it.": "Cette demande a expiré. Envoyez-en une nouvelle si vous en avez encore besoin.",
  "This request is closed.": "Cette demande est close.",
  "This request was cancelled.": "Cette demande a été annulée.",
  "This request was paid by card. Refund the barrel order instead.": "Cette demande a été payée par carte. Remboursez plutôt la commande de barils.",
  "Time of day": "Moment de la journée",
  "Too many requests. Please wait and try again.": "Trop de demandes. Patientez puis réessayez.",
  "Took over the estimate": "A repris l’estimation",
  "Turning this off stops new requests. Open requests continue.": "Désactiver arrête les nouvelles demandes. Les demandes en cours continuent.",
  "Up to 5 photos per piece.": "Jusqu’à 5 photos par colis.",
  "Use 3 to 40 lowercase letters, digits or dashes.": "Utilisez 3 à 40 lettres minuscules, chiffres ou tirets.",
  "Waiting for WhatsApp to approve the message.": "En attente de l’approbation du message par WhatsApp.",
  "Waiting for customer": "En attente du client",
  "We could not find that business.": "Nous n’avons pas trouvé cette entreprise.",
  "We could not find that request.": "Nous n’avons pas trouvé cette demande.",
  "We could not load the businesses. Check your connection and try again.": "Nous n’avons pas pu charger les entreprises. Vérifiez votre connexion et réessayez.",
  "We could not reach Laawol. Check your connection and try again.": "Nous n’avons pas pu joindre Laawol. Vérifiez votre connexion et réessayez.",
  "We pick up": "Nous collectons",
  "What happens next": "La suite",
  "What is it?": "Qu’est-ce que c’est ?",
  "When do you plan to come?": "Quand prévoyez-vous de venir ?",
  "Where is it going?": "Où va-t-il ?",
  "Where to bring it": "Où l’apporter",
  "Who is sending it?": "Qui l’envoie ?",
  "Who receives it?": "Qui le reçoit ?",
  "You are not taking new requests. Turn them on in Request settings; open requests continue either way.": "Vous ne prenez pas de nouvelles demandes. Activez-les dans les réglages des demandes ; les demandes en cours continuent dans tous les cas.",
  "You bring it in": "Vous l’apportez",
  "You confirm the estimate": "Vous confirmez l’estimation",
  "You confirmed this estimate. The business is expecting you.": "Vous avez confirmé cette estimation. L’entreprise vous attend.",
  "You get it on WhatsApp, with a link to confirm it.": "Vous le recevez sur WhatsApp, avec un lien pour le confirmer.",
  "You planned": "Vous avez prévu",
  "You said no thanks to this estimate.": "Vous avez dit non merci à cette estimation.",
  "Your WhatsApp number": "Votre numéro WhatsApp",
  "Your estimate is on its way": "Votre estimation arrive",
  "Your estimate, ready to confirm.": "Votre estimation, prête à confirmer.",
  "Your link is made from your business name when you first save.": "Votre lien est créé à partir du nom de votre entreprise au premier enregistrement.",
  "Your name": "Votre nom",
  "Your request code": "Votre code de demande",
  "e.g. Bronx, Harlem, Newark": "ex. Bronx, Harlem, Newark",
  "e.g. We no longer ship there": "ex. Nous n’expédions plus là-bas",
  "e.g. clothes, a TV, a generator": "ex. des vêtements, une télé, un groupe électrogène",
  "is writing the estimate": "rédige l’estimation",
  "Copy": "Copier",
  "Package received": "Colis reçu",
  "Received at the counter": "Reçu au comptoir",
  "Pieces changed at Received": "Colis modifiés à la réception",
  "Add a piece": "Ajouter un colis",
  "Remove": "Retirer",
  "planned": "prévu",
  // Release 1.0.17 click-through: a collect request's note and real pickup
  // time, and the WhatsApp-not-connected state.
  "Pickup scheduled": "Collecte fixée",
  "Note:": "Note :",
  "WhatsApp is not connected yet. The message goes once it is.": "WhatsApp n’est pas encore connecté. Le message partira dès qu’il le sera.",
  "Pickup day": "Jour de collecte",
  "The customer sees this day and time on their estimate.": "Le client voit ce jour et ce moment sur son estimation.",
  "The business comes": "L’entreprise passe",
  "Paid online. The business will come to collect it.": "Payé en ligne. L’entreprise viendra le chercher.",
  "You confirmed this estimate. The business will come to collect it.": "Vous avez confirmé cette estimation. L’entreprise viendra le chercher.",
});

// The one-question screens of "Send a package" (lib/request-step-screens.ts), the app's own words
// (my_flutter_app/lib/l10n/app_fr.arb sqs*): Listen, the handoff photos, the pickup address screen,
// the picture tiles and "Need help?".
Object.assign(TEXT_TRANSLATIONS, {
  "Listen": "Écouter",
  "Stop": "Arrêter",
  "Need help? Message us on WhatsApp": "Besoin d’aide ? Écrivez-nous sur WhatsApp",
  "How does it get to the company?": "Comment le colis arrive chez l’entreprise ?",
  "Tap one picture.": "Touchez une photo.",
  "Tap the picture.": "Touchez la photo.",
  "I bring it to the company's office": "Je l’apporte au bureau de l’entreprise",
  "The company comes to my home": "L’entreprise vient chez moi",
  "Here, no company picks up yet.": "Ici, aucune entreprise ne vient chercher le colis pour l’instant.",
  "You pick the day after this.": "Vous choisissez le jour ensuite.",
  "Not offered by this business": "Non proposé par cette entreprise",
  "Where do they pick it up?": "Où viennent-ils le chercher ?",
  "Start typing. Then tap your address.": "Commencez à écrire. Puis touchez votre adresse.",
  "Use where you are now, or type your address.": "Utilisez l’endroit où vous êtes, ou écrivez votre adresse.",
  "Use where I am now": "Utiliser l’endroit où je suis",
  "Finding where you are...": "Recherche de l’endroit où vous êtes...",
  "or type it": "ou écrivez-la",
  "Your browser did not share where you are. Type the address below.": "Votre navigateur n’a pas partagé l’endroit où vous êtes. Écrivez l’adresse ci-dessous.",
  "We could not find where you are. Type the address below.": "Nous n’avons pas trouvé l’endroit où vous êtes. Écrivez l’adresse ci-dessous.",
  "We could not find a street address here. Type it below.": "Nous n’avons pas trouvé d’adresse ici. Écrivez-la ci-dessous.",
  "Something went wrong. Type the address below.": "Un problème est survenu. Écrivez l’adresse ci-dessous.",
  "Tap a picture. Tap + for one more.": "Touchez une image. Touchez + pour en ajouter un.",
  "Check the highlighted fields.": "Vérifiez les champs signalés.",
});

// Inventory v5: store transfers (docs/INVENTORY.md "Store transfers (v5)"):
// the Transfers view, the New transfer / Receive / Settle differences /
// Cancel dialogs, the new stock-history labels, the "Store transfers"
// notification preference, and the refusals the server raises for them.
// Sentences with counts, store or product names are built per language in
// inventory-transfers.ts and rendered data-no-translate. "Received" alone is
// avoided on these screens (the dictionary reads it as a date label).
Object.assign(TEXT_TRANSLATIONS, {
  "Transfers": "Transferts",
  "New transfer": "Nouveau transfert",
  "All transfers": "Tous les transferts",
  "Drafts": "Brouillons",
  "Disputed": "En litige",
  "Received this month": "Reçus ce mois-ci",
  "Value at cost": "Valeur au coût",
  "Needs your decision": "À vous de décider",
  "Transfer totals": "Totaux des transferts",
  "Transfer filter": "Filtre des transferts",
  "No transfers yet. Send stock to another store with New transfer.": "Aucun transfert pour l’instant. Envoyez du stock à un autre magasin avec Nouveau transfert.",
  "Nothing is in transit.": "Rien n’est en route.",
  "Nothing is waiting for a decision.": "Rien n’attend de décision.",
  "No drafts.": "Aucun brouillon.",
  "No transfer for this store.": "Aucun transfert pour ce magasin.",
  "Open a transfer to see what was sent, what arrived and who did what.": "Ouvrez un transfert pour voir ce qui a été envoyé, ce qui est arrivé et qui a fait quoi.",
  "Receive": "Réceptionner",
  "Settle differences": "Régler les écarts",
  "Discard draft": "Abandonner le brouillon",
  "Cancel transfer": "Annuler le transfert",
  "Result": "Résultat",
  "Note from the receiving store:": "Note du magasin qui a reçu :",
  "Track record": "Suivi du transfert",
  "Nothing recorded yet.": "Rien d’enregistré pour l’instant.",
  "That transfer is not available.": "Ce transfert n’est pas disponible.",
  "Continue the draft": "Reprendre le brouillon",
  "The stock leaves the store when you send. The other store confirms what arrived.": "Le stock quitte le magasin à l’envoi. L’autre magasin confirme ce qui est arrivé.",
  "Add a product": "Ajouter un produit",
  "Type a brand, name or code": "Tapez une marque, un nom ou un code",
  "Matching products": "Produits correspondants",
  "No products yet. Type a product's name above to add it.": "Aucun produit pour l’instant. Tapez le nom d’un produit ci-dessus pour l’ajouter.",
  "That's all of them. You can't send more than the store has.": "C’est tout le stock. Vous ne pouvez pas envoyer plus que ce que le magasin a.",
  "More than the store has. Lower it to send.": "Plus que ce que le magasin a. Baissez le nombre pour envoyer.",
  "Take this product out to send.": "Retirez ce produit pour envoyer.",
  "One less": "Un de moins",
  "One more": "Un de plus",
  "How many to send": "Combien envoyer",
  "How many arrived": "Combien sont arrivés",
  "Take it out": "Le retirer",
  "Loading the store counts…": "Chargement des stocks du magasin…",
  "The destination team and the owner are notified when you send.": "L’équipe du magasin de destination et le propriétaire sont prévenus à l’envoi.",
  "Save draft": "Enregistrer le brouillon",
  "Open transfer": "Ouvrir le transfert",
  "Draft saved. Nothing is reserved until you send it.": "Brouillon enregistré. Rien n’est réservé tant que vous ne l’envoyez pas.",
  "Transfer sent.": "Transfert envoyé.",
  "Check the box against this list. If a number is different, change it before you confirm.": "Vérifiez le carton avec cette liste. Si un nombre est différent, changez-le avant de confirmer.",
  "Once confirmed, these items can be sold in this store. Need tags? Print them from the product when you put it on the shelf.": "Une fois confirmés, ces articles peuvent être vendus dans ce magasin. Besoin d’étiquettes ? Imprimez-les depuis le produit au moment de les mettre en rayon.",
  "What happened? (optional)": "Que s’est-il passé ? (facultatif)",
  "e.g. The box arrived opened": "ex. Le carton est arrivé ouvert",
  "They stay off the shelves until the owner decides what happened. What arrived can be sold now.": "Ils restent hors des rayons jusqu’à la décision du propriétaire. Ce qui est arrivé peut être vendu dès maintenant.",
  "Go back": "Revenir",
  "Confirm received": "Confirmer la réception",
  "Received. The owner was told about the missing items.": "Réception enregistrée. Le propriétaire a été prévenu des articles manquants.",
  "Received. The items can be sold in this store now.": "Réception enregistrée. Les articles peuvent être vendus dans ce magasin dès maintenant.",
  "These can't be sold anywhere until you decide.": "Ils ne peuvent être vendus nulle part tant que vous n’avez pas décidé.",
  "Write off": "Passer en perte",
  "Reason for write-off": "Motif de la perte",
  "Lost in transit": "Perdu en route",
  "Damaged": "Endommagé",
  "Stolen": "Volé",
  "Note (optional)": "Note (facultative)",
  "What you know about it": "Ce que vous en savez",
  "Every missing item is decided. This transfer is settled.": "Chaque article manquant a été décidé. Ce transfert est réglé.",
  "Only the owner and staff who work in all stores can settle differences. Reminders go out every 2 days until it is settled.": "Seuls le propriétaire et le personnel de tous les magasins peuvent régler les écarts. Un rappel part tous les 2 jours jusqu’au règlement.",
  "Returned to the store it came from.": "Renvoyé au magasin d’origine.",
  "Written off.": "Passé en perte.",
  "Cancel this transfer?": "Annuler ce transfert ?",
  "Discard this draft?": "Abandonner ce brouillon ?",
  "Nothing was reserved, so no count changes.": "Rien n’était réservé : aucun stock ne change.",
  "Discarding the draft...": "Abandon du brouillon...",
  "Draft discarded.": "Brouillon abandonné.",
  "Transfer cancelled. The items are back in the store they left.": "Transfert annulé. Les articles sont de retour dans le magasin d’origine.",
  "Send to another store": "Envoyer à un autre magasin",
  // Stock history (the old one-step move reads "Instant transfer").
  "Instant transfer": "Transfert immédiat",
  "Sent to another store": "Envoyé à un autre magasin",
  "Received from another store": "Reçu d’un autre magasin",
  "Transfer cancelled: back in stock": "Transfert annulé : de retour en stock",
  "Returned after a transfer": "Renvoyé après un transfert",
  "Written off after a transfer": "Passé en perte après un transfert",
  // Notification preference.
  "Store transfers": "Transferts entre magasins",
  "When stock is sent to your store, and when items of a transfer didn't arrive": "Quand du stock est envoyé à votre magasin, et quand des articles d’un transfert ne sont pas arrivés",
  // The server's refusals (INVENTORY_MESSAGES) and the transfer-specific wording (TRANSFER_FAILURE_MESSAGES).
  "This transfer was already sent. Open it from the list.": "Ce transfert a déjà été envoyé. Ouvrez-le depuis la liste.",
  "This transfer is no longer in transit.": "Ce transfert n’est plus en route.",
  "Nothing is missing on that line.": "Rien ne manque sur cette ligne.",
  "That line was already decided.": "Cette ligne a déjà été décidée.",
  "A transfer in transit or waiting for review comes from or goes to this store. Settle it first.": "Un transfert en route ou à vérifier part de ce magasin ou y arrive. Réglez-le d’abord.",
  "This product is in a transfer that is in transit or waiting for review. Settle it first.": "Ce produit est dans un transfert en route ou à vérifier. Réglez-le d’abord.",
  "That product is not in this transfer.": "Ce produit n’est pas dans ce transfert.",
  "You can't receive more than was sent.": "Vous ne pouvez pas recevoir plus que ce qui a été envoyé.",
  "Choose why the items are written off.": "Choisissez pourquoi les articles sont passés en perte.",
  "Choose to return the items or write them off.": "Choisissez de renvoyer les articles ou de les passer en perte.",
  "Add at least one product.": "Ajoutez au moins un produit.",
  "A transfer holds at most 100 products.": "Un transfert contient au plus 100 produits.",
  "The request could not be sent. Close this window and try again.": "La demande n’a pas pu être envoyée. Fermez cette fenêtre et réessayez.",
  "Already confirmed by the destination.": "Déjà confirmé par le magasin de destination.",
  "This transfer was cancelled.": "Ce transfert a été annulé.",
  "This transfer has not been sent yet.": "Ce transfert n’a pas encore été envoyé.",
  "Those items were already returned.": "Ces articles ont déjà été renvoyés.",
  "Those items were already written off.": "Ces articles ont déjà été passés en perte.",
  "Some products have fewer in the store now. Each line shows the most you can send.": "Certains produits sont moins nombreux dans le magasin maintenant. Chaque ligne indique le maximum que vous pouvez envoyer.",
  "A product in this transfer is archived. Unarchive it or take it out.": "Un produit de ce transfert est archivé. Désarchivez-le ou retirez-le.",
  "A product in this transfer no longer exists. Take it out.": "Un produit de ce transfert n’existe plus. Retirez-le.",
  "Enter a whole number for each product.": "Saisissez un nombre entier pour chaque produit.",
  "A line asks for more than the store has. Lower it to send.": "Une ligne demande plus que ce que le magasin a. Baissez-la pour envoyer.",
});

// Phone accounts (docs/PHONE_ACCOUNTS.md): phone sign-in, the tracking
// page's app-first section and sign-in hints, My packages, the profile's
// WhatsApp verification, staff phone flags and the People sign-in filter.
Object.assign(TEXT_TRANSLATIONS, {
  // Sign in with your phone (console-router.tsx, phone-sign-in.tsx).
  "Sign in with your phone": "Se connecter avec son téléphone",
  "Use email instead": "Se connecter avec un courriel",
  // Scan to load refusals (container-manifest.ts).
  "That is not something loading can do.": "Ce n’est pas une action possible pendant le chargement.",
  "That is not a package code.": "Ce n’est pas un code de colis.",
  "This scan could not be sent. Scan the label again.": "Ce scan n’a pas pu être envoyé. Scannez l’étiquette à nouveau.",
  "No package of yours has that code.": "Aucun de vos colis n’a ce code.",
  "This package was already delivered.": "Ce colis a déjà été livré.",
  "This package is on another container.": "Ce colis est sur un autre conteneur.",
  "For staff who were invited by phone. Owners sign in with their email and password.": "Pour le personnel invité par téléphone. Les propriétaires se connectent avec leur courriel et leur mot de passe.",
  "We’ll send a 6-digit code to your phone on WhatsApp.":
    "Nous enverrons un code à 6 chiffres sur WhatsApp à votre téléphone.",
  "We’ll send a 6-digit code to your phone by text.":
    "Nous enverrons un code à 6 chiffres sur votre téléphone par SMS.",
  "Send code by text": "Recevoir le code par SMS",
  "Send it on WhatsApp instead": "Recevoir plutôt sur WhatsApp",
  "Send code on WhatsApp": "Recevoir le code sur WhatsApp",
  "Sending code...": "Envoi du code...",
  "Send it by text instead": "Recevoir plutôt un SMS",
  "Sending text...": "Envoi du SMS...",
  "Text me a code": "M’envoyer un code par SMS",
  "We sent a code on WhatsApp to the number ending in":
    "Nous avons envoyé un code sur WhatsApp au numéro se terminant par",
  "Sending a code on WhatsApp to the number ending in":
    "Envoi d’un code sur WhatsApp au numéro se terminant par",
  "We’ll send a code on WhatsApp to the number ending in":
    "Nous enverrons un code sur WhatsApp au numéro se terminant par",
  "We sent a code by text to": "Nous avons envoyé un code par SMS au",
  "A text needs your full number. Type the number that ends in":
    "Un SMS a besoin de votre numéro complet. Saisissez le numéro qui se termine par",
  "Back to the WhatsApp code": "Revenir au code WhatsApp",
  "Use another number": "Utiliser un autre numéro",
  "6-digit code": "Code à 6 chiffres",
  "Verify and sign in": "Vérifier et se connecter",
  "Signing you in...": "Connexion à votre compte...",
  "Send a new code in": "Nouveau code possible dans",
  "Send a new code": "Envoyer un nouveau code",
  "You’re signed in. Opening your account...":
    "Vous êtes connecté. Ouverture de votre compte...",
  "WhatsApp codes are not available right now, so we use a text message.":
    "Les codes WhatsApp ne sont pas disponibles pour le moment : nous utilisons un SMS.",
  "Enter your full number with its country code.":
    "Saisissez votre numéro complet avec l’indicatif du pays.",
  "Ask for a new code.": "Demandez un nouveau code.",
  // Refusals of the phoneAccount callable (phone-accounts.ts).
  "Enter a valid phone number.": "Saisissez un numéro de téléphone valide.",
  "Add your country code: choose the country, then type the number.":
    "Ajoutez l’indicatif du pays : choisissez le pays, puis saisissez le numéro.",
  "We couldn’t find that package. Check the code and try again.":
    "Nous n’avons pas trouvé ce colis. Vérifiez le code et réessayez.",
  "This package has no number we can send a code to.":
    "Ce colis n’a aucun numéro auquel envoyer un code.",
  "Too many codes were asked for.": "Trop de codes ont été demandés.",
  "WhatsApp codes are not available right now. We can send a text instead.":
    "Les codes WhatsApp ne sont pas disponibles pour le moment. Nous pouvons envoyer un SMS à la place.",
  "Sign in first, then try again.": "Connectez-vous d’abord, puis réessayez.",
  "That code is not right.": "Ce code n’est pas le bon.",
  "That code has expired. Ask for a new one.": "Ce code a expiré. Demandez-en un nouveau.",
  "Too many wrong codes. Ask for a new one.": "Trop de codes erronés. Demandez-en un nouveau.",
  "That code is no longer valid. Ask for a new one.":
    "Ce code n’est plus valide. Demandez-en un nouveau.",
  "This number already belongs to another Laawol account. Sign in with that number instead, or use a different number.":
    "Ce numéro appartient déjà à un autre compte Laawol. Connectez-vous plutôt avec ce numéro, ou utilisez un autre numéro.",
  "This code was asked for by another account. Ask for a new one.":
    "Ce code a été demandé par un autre compte. Demandez-en un nouveau.",
  "Use your email and password to sign in to this account.":
    "Utilisez votre e-mail et votre mot de passe pour vous connecter à ce compte.",
  "We could not confirm the number. Verify it again.":
    "Nous n’avons pas pu confirmer le numéro. Vérifiez-le à nouveau.",
  "Add and verify your phone number to see your packages.":
    "Ajoutez et vérifiez votre numéro de téléphone pour voir vos colis.",
  "That package could not be found. Refresh and try again.":
    "Ce colis est introuvable. Actualisez et réessayez.",
  "Something went wrong. Check your connection and try again.":
    "Une erreur s’est produite. Vérifiez votre connexion et réessayez.",
  "You can ask again in": "Vous pourrez redemander dans",
  "Attempts left:": "Essais restants :",
  "Wait a few minutes and try again.": "Patientez quelques minutes et réessayez.",
  // The tracking page (get-app-banner.tsx, guest-tracking.tsx).
  "Track it in the Laawol app": "Suivez-le dans l’application Laawol",
  "After installing, tap Track in WhatsApp again.":
    "Après l’installation, touchez de nouveau Suivre dans WhatsApp.",
  "Is this your package?": "Ce colis est-il le vôtre ?",
  "Sign in with a code to see every package sent with your number.":
    "Connectez-vous avec un code pour voir tous les colis envoyés avec votre numéro.",
  "Sign in as the number ending in": "Se connecter avec le numéro se terminant par",
  "Package request": "Demande d’envoi de colis",
  // My packages (my-packages.tsx, customer-console.tsx).
  // My activity: Orders & tracking and My packages merged (2026-12-12).
  "My activity": "Mon activité",
  "Nothing here yet.": "Rien ici pour l’instant.",
  "Packages, orders, cars and parking": "Colis, commandes, voitures et parking",
  "View my activity": "Voir mon activité",
  "Add your phone number to also see packages businesses recorded with it":
    "Ajoutez votre numéro de téléphone pour voir aussi les colis enregistrés avec lui par des entreprises",
  "Search by tracking code or business": "Rechercher par code de suivi ou entreprise",
  "Search packages": "Rechercher des colis",
  "No package matches your search.": "Aucun colis ne correspond à votre recherche.",
  "My packages": "Mes colis",
  "Packages sent with your number": "Colis envoyés avec votre numéro",
  "Packages businesses recorded with your number ending in":
    "Colis enregistrés par des entreprises avec votre numéro se terminant par",
  "Packages businesses recorded with your phone number.":
    "Colis enregistrés par des entreprises avec votre numéro de téléphone.",
  "Loading your packages...": "Chargement de vos colis...",
  "Businesses record packages with your phone number. Verify it once in your profile.":
    "Les entreprises enregistrent les colis avec votre numéro de téléphone. Vérifiez-le une fois dans votre profil.",
  "Open profile": "Ouvrir le profil",
  "No packages yet. When a business records a package with your number, it shows here.":
    "Aucun colis pour l’instant. Quand une entreprise enregistre un colis avec votre numéro, il apparaît ici.",
  "Nothing you sent yet.": "Aucun envoi de votre part pour l’instant.",
  "Coming to you": "En route vers vous",
  "Packages someone is sending to your number.":
    "Colis que quelqu’un envoie à votre numéro.",
  "A Laawol business": "Une entreprise Laawol",
  "You are the sender and the receiver.": "Vous êtes l’expéditeur et le destinataire.",
  "This isn't mine": "Ce n’est pas à moi",
  // A parked car's card in My packages: status words (Parked, Cancelled and Voided already exist).
  Left: "Partie",
  "Thanks. We removed it from your list and asked the business to check the number.":
    "Merci. Nous l’avons retiré de votre liste et avons demandé à l’entreprise de vérifier le numéro.",
  // The profile's phone verification (customer-console.tsx).
  "Verify on WhatsApp instead": "Vérifier plutôt sur WhatsApp",
  "Code sent on WhatsApp. Enter the 6-digit code below.":
    "Code envoyé sur WhatsApp. Saisissez le code à 6 chiffres ci-dessous.",
  "Phone number verified. Packages recorded with it are now in My activity.":
    "Numéro de téléphone vérifié. Les colis enregistrés avec ce numéro sont maintenant dans Mon activité.",
  "This number is on packages a business recorded. Adding it to your account...":
    "Ce numéro figure sur des colis enregistrés par une entreprise. Ajout à votre compte...",
  "For your security, sign out, sign in again with your phone, then request deletion.":
    "Pour votre sécurité, déconnectez-vous, reconnectez-vous avec votre téléphone, puis demandez la suppression.",
  "You signed in with your phone, so no password is needed. Required transaction records may be retained for legal and accounting obligations.":
    "Vous vous êtes connecté avec votre téléphone : aucun mot de passe n’est nécessaire. Les dossiers de transaction requis peuvent être conservés pour des obligations légales et comptables.",
  // Staff: the server's flags next to a phone (phone-flags.tsx, package-staff-view.tsx).
  "Add the country code": "Ajoutez l’indicatif du pays",
  "The person says this number isn't theirs - check it":
    "La personne dit que ce numéro n’est pas le sien - vérifiez-le",
  // The business notification reportShipmentNotMine sends (its body has the
  // tracking code between the two halves).
  "A customer says a number isn't theirs": "Un client dit qu’un numéro n’est pas le sien",
  "Someone who signed in with the number on": "Une personne connectée avec le numéro de",
  "says it isn't theirs. Check the number.": "dit qu’il n’est pas le sien. Vérifiez le numéro.",
  // Admin People: the sign-in filter and email-less accounts.
  "Sign-in": "État de connexion",
  "Not signed in yet": "Pas encore connecté",
  "No email on this account: the person signs in with a code sent to their phone, so there is no password to reset.":
    "Aucun courriel sur ce compte : la personne se connecte avec un code envoyé sur son téléphone, il n’y a donc pas de mot de passe à réinitialiser.",
});

// Staff invited by phone (docs/STAFF_PHONE_INVITES.md): the invite forms
// (People panel, admin console), the pending list, and the /j/<token> page.
// Staff is "membre de l’équipe".
Object.assign(TEXT_TRANSLATIONS, {
  "Invited as": "Invité sous le nom",
  "Can manage": "Peut gérer",
  "Phone (WhatsApp)": "Téléphone (WhatsApp)",
  "Send the invitation by": "Envoyer l’invitation par",
  "WhatsApp number": "Numéro WhatsApp",
  "Which store?": "Quel magasin ?",
  "By WhatsApp": "Par WhatsApp",
  "Enter the person's full name.": "Saisissez le nom complet de la personne.",
  "Enter the person's WhatsApp number with its country code.":
    "Saisissez le numéro WhatsApp de la personne avec l’indicatif du pays.",
  "Enter the person's email address.": "Saisissez l’adresse courriel de la personne.",
  "Choose which store this person works in.": "Choisissez le magasin où travaille cette personne.",
  "Choose a business first.": "Choisissez d’abord une entreprise.",
  "Invitation sent on WhatsApp to": "Invitation envoyée sur WhatsApp au",
  "WhatsApp message not sent yet - share this link":
    "Message WhatsApp pas encore envoyé - partagez ce lien",
  "Send it to the person yourself. It opens the invitation, and they sign in with a code sent to their number.":
    "Envoyez-le vous-même à la personne. Il ouvre l’invitation, et elle se connecte avec un code envoyé à son numéro.",
  "Invitation link": "Lien d’invitation",
  "Copy link": "Copier le lien",
  "Select the link to copy it": "Sélectionnez le lien pour le copier",
  "Enter a valid WhatsApp number.": "Saisissez un numéro WhatsApp valide.",
  "Add the country code: choose the country, then type the number.":
    "Ajoutez l’indicatif : choisissez le pays, puis saisissez le numéro.",
  "That store no longer exists. Refresh and choose another.":
    "Ce magasin n’existe plus. Actualisez et choisissez-en un autre.",
  "Only the business owner can invite staff.":
    "Seul le propriétaire de l’entreprise peut inviter des membres de l’équipe.",
  "That business could not be found. Refresh and try again.":
    "Cette entreprise est introuvable. Actualisez et réessayez.",
  "By phone, the person gets a WhatsApp message with an Accept button and signs in with a code sent to that number - no password. By email, they set their own password from an expiring email invitation.":
    "Par téléphone, la personne reçoit un message WhatsApp avec un bouton Accepter et se connecte avec un code envoyé à ce numéro - sans mot de passe. Par courriel, elle crée son propre mot de passe depuis une invitation qui expire.",
  "Business staff accept by phone with a WhatsApp code, or by email with their own password. Platform admins use email.":
    "Les membres de l’équipe d’une entreprise acceptent par téléphone avec un code WhatsApp, ou par courriel avec leur propre mot de passe. Les administrateurs de la plateforme utilisent le courriel.",
  "No password is needed. The person gets a WhatsApp message with an Accept button and signs in with a code sent to that number. The invitation expires and access remains inactive until it is accepted.":
    "Aucun mot de passe n’est nécessaire. La personne reçoit un message WhatsApp avec un bouton Accepter et se connecte avec un code envoyé à ce numéro. L’invitation expire et l’accès reste inactif tant qu’elle n’est pas acceptée.",
  "No password is needed. The person gets a WhatsApp message with an Accept button and signs in with a code sent to that number.":
    "Aucun mot de passe n’est nécessaire. La personne reçoit un message WhatsApp avec un bouton Accepter et se connecte avec un code envoyé à ce numéro.",
  "Invited by WhatsApp: the person signs in with a code sent to their number.":
    "Invitation par WhatsApp : la personne se connecte avec un code envoyé à son numéro.",
  // The invitation page (staff-invite-page.tsx).
  "Staff invitation": "Invitation de membre de l’équipe",
  "invited you to join": "vous invite à rejoindre",
  "You’re invited to join": "Vous êtes invité à rejoindre",
  "on Laawol as staff.": "sur Laawol en tant que membre de l’équipe.",
  "Accept with the number ending in": "Accepter avec le numéro se terminant par",
  "We’ll send a code on WhatsApp to that number. No password is needed.":
    "Nous enverrons un code sur WhatsApp à ce numéro. Aucun mot de passe n’est nécessaire.",
  "Accept invitation": "Accepter l’invitation",
  "Accepting the invitation...": "Acceptation de l’invitation...",
  "You are signed in with another account. This invitation is for the number ending in":
    "Vous êtes connecté avec un autre compte. Cette invitation est pour le numéro se terminant par",
  "Sign out to continue": "Se déconnecter pour continuer",
  "Signing out...": "Déconnexion...",
  "You joined the team. Opening your business console...":
    "Vous avez rejoint l’équipe. Ouverture de votre console entreprise...",
  "Opening the invitation...": "Ouverture de l’invitation...",
  "The invitation could not be loaded. Check your connection and try again.":
    "L’invitation n’a pas pu être chargée. Vérifiez votre connexion et réessayez.",
  "This invitation link is not valid. Ask the business for a new invitation.":
    "Ce lien d’invitation n’est pas valide. Demandez une nouvelle invitation à l’entreprise.",
  "Open Laawol": "Ouvrir Laawol",
  "This invitation has expired. Ask the business for a new invitation.":
    "Cette invitation a expiré. Demandez une nouvelle invitation à l’entreprise.",
  "This invitation was cancelled. Ask the business for a new invitation.":
    "Cette invitation a été annulée. Demandez une nouvelle invitation à l’entreprise.",
  "This invitation was already accepted. If that was not you, ask the business for a new invitation.":
    "Cette invitation a déjà été acceptée. Si ce n’était pas vous, demandez une nouvelle invitation à l’entreprise.",
  "This invitation is no longer active. Ask the business for a new invitation.":
    "Cette invitation n’est plus active. Demandez une nouvelle invitation à l’entreprise.",
  "This invitation was cancelled or already used. Ask the business for a new invitation.":
    "Cette invitation a été annulée ou déjà utilisée. Demandez une nouvelle invitation à l’entreprise.",
  "You are signed in with another number. Sign out, then accept with the invited number.":
    "Vous êtes connecté avec un autre numéro. Déconnectez-vous, puis acceptez avec le numéro invité.",
  "This account already has business or admin access. Ask the business to invite another number.":
    "Ce compte a déjà un accès entreprise ou administrateur. Demandez à l’entreprise d’inviter un autre numéro.",
  "Sign in with the invited number, then accept again.":
    "Connectez-vous avec le numéro invité, puis acceptez à nouveau.",
  "We could not accept this invitation. Try again.":
    "Nous n’avons pas pu accepter cette invitation. Réessayez.",
  // "Join <business>" after a normal sign-in (pending-invitations-prompt.tsx).
  "as staff.": "en tant que membre de l’équipe.",
  "as an admin.": "en tant qu’administrateur.",
  "Laawol Digital administration": "l’administration de Laawol Digital",
  "Join": "Rejoindre",
  "Joining...": "Adhésion en cours...",
  "Not now": "Pas maintenant",
});

// Sign in with Google (google-sign-in-button.tsx, social-sign-in.ts): the
// button on every console sign-in and its failures.
Object.assign(TEXT_TRANSLATIONS, {
  "Continue with Google": "Continuer avec Google",
  "Opening Google...": "Ouverture de Google...",
  "This email already has a Laawol account. Sign in with your email and password once, and Google will be linked to it.":
    "Cet e-mail a déjà un compte Laawol. Connectez-vous une fois avec votre e-mail et votre mot de passe, et Google y sera associé.",
  "This account is disabled. Contact Laawol support.":
    "Ce compte est désactivé. Contactez l’assistance Laawol.",
  "Google sign-in is not available here right now. Sign in with your email instead.":
    "La connexion avec Google n’est pas disponible ici pour le moment. Connectez-vous plutôt avec votre e-mail.",
  "We couldn’t sign you in with Google. Try again, or sign in another way.":
    "Nous n’avons pas pu vous connecter avec Google. Réessayez ou connectez-vous autrement.",
  "We couldn’t finish setting up your account. Try again.":
    "Nous n’avons pas pu terminer la création de votre compte. Réessayez.",
});

// Package delivered at the destination (container-delivery.ts,
// package-delivery.tsx, deliveries-panel.tsx, the server's
// container_delivery.js): the Deliveries tab and permission, the Mark
// delivered dialog, the undo, and every refusal.
Object.assign(TEXT_TRANSLATIONS, {
  Deliveries: "Livraisons",
  "Mark packages delivered": "Marquer les colis comme livrés",
  "Hand packages over at the destination": "Remettre les colis à destination",
  "Find a package by the code on its label, check who collects it, and mark it delivered.":
    "Trouvez un colis grâce au code sur son étiquette, vérifiez qui le récupère et marquez-le comme livré.",
  "Package code": "Code du colis",
  "Find package": "Trouver le colis",
  "That is not a package code. Codes look like CL-K7M4P2.":
    "Ce n’est pas un code de colis. Les codes ressemblent à CL-K7M4P2.",
  "You can also scan the label's QR code with your phone camera.":
    "Vous pouvez aussi scanner le code QR de l’étiquette avec l’appareil photo de votre téléphone.",
  "This code is not on any of your packages. Check it and try again.":
    "Ce code ne correspond à aucun de vos colis. Vérifiez-le et réessayez.",
  "Mark delivered": "Marquer comme livré",
  "Mark delivered anyway": "Marquer comme livré quand même",
  "Marking delivered…": "Marquage comme livré…",
  "Picked up by": "Récupéré par",
  "The receiver, unless someone collects for them.":
    "Le destinataire, sauf si quelqu’un le récupère à sa place.",
  "Mark it delivered anyway? The balance stays on the package.":
    "Le marquer comme livré quand même ? Le solde reste dû sur le colis.",
  "Undo delivery": "Annuler la livraison",
  "Undoing…": "Annulation en cours…",
  "Handed over by": "Remis par",
  "Ready to hand over.": "Prêt à être remis.",
  "It can be marked delivered once its container is ready for pickup.":
    "Il pourra être marqué comme livré quand son conteneur sera prêt à récupérer.",
  "Delivery undone": "Livraison annulée",
  "Last update: delivered": "Dernière mise à jour : livré",
  // Refusals (details.reason).
  "That is not something a package delivery can do.":
    "Ce n’est pas une action possible pour la livraison d’un colis.",
  "A package can be marked delivered once its container is ready for pickup.":
    "Un colis peut être marqué comme livré une fois son conteneur prêt à récupérer.",
  "This package still has an unpaid balance. Confirm to mark it delivered anyway.":
    "Ce colis a encore un solde impayé. Confirmez pour le marquer comme livré quand même.",
  "Keep the name of who collected it to 120 characters.":
    "Limitez le nom de la personne qui l’a récupéré à 120 caractères.",
  "That package no longer exists.": "Ce colis n’existe plus.",
  "Your account is not allowed to do this. Ask the business owner.":
    "Votre compte n’est pas autorisé à faire ceci. Demandez au propriétaire de l’entreprise.",
  "The delivery did not save. Check your connection and try again.":
    "La livraison n’a pas été enregistrée. Vérifiez votre connexion et réessayez.",
  // Results.
  "Marked delivered.": "Marqué comme livré.",
  "This package was already marked delivered.": "Ce colis était déjà marqué comme livré.",
  "Delivery undone.": "Livraison annulée.",
  "This package was not marked delivered.": "Ce colis n’était pas marqué comme livré.",
});

// Loading lists on a container's page (container-loading-lists.ts). The chip
// labels, the "Scanned / By hand / Moved" words and the counted sentences are
// built per language there; these are the strings the page leaves to the DOM.
Object.assign(TEXT_TRANSLATIONS, {
  "Search code, name or phone": "Rechercher un code, un nom ou un téléphone",
  "Filter packages": "Filtrer les colis",
  "Take off": "Retirer",
  "Set this container's destination to see what's still waiting.":
    "Définissez la destination de ce conteneur pour voir ce qui attend encore.",
  "Still to load": "Reste à charger",
  "Packages waiting for this container's destination. Add puts the whole package on the container.":
    "Colis en attente pour la destination de ce conteneur. Ajouter met le colis entier sur le conteneur.",
  "Nothing is waiting for this destination.": "Aucun colis n’attend pour cette destination.",
  "Nothing matches that search.": "Rien ne correspond à cette recherche.",
  "Every package has been scanned.": "Tous les colis ont été scannés.",
});

// Two-way WhatsApp in Support (whatsapp-conversations.ts, whatsapp-thread.tsx,
// support-cases-panel.tsx, message-customer.tsx, notification switches).
Object.assign(TEXT_TRANSLATIONS, {
  // The inbox: states, lists and filters.
  "Needs reply": "Réponse attendue",
  "Asking which business": "Choix de l’entreprise",
  "All conversations": "Toutes les conversations",
  "WhatsApp conversations": "Conversations WhatsApp",
  "Every conversation on Laawol's WhatsApp number, for every business.":
    "Toutes les conversations du numéro WhatsApp de Laawol, pour toutes les entreprises.",
  "Answer customers who write to you on WhatsApp.":
    "Répondez aux clients qui vous écrivent sur WhatsApp.",
  "Support lists": "Listes d’assistance",
  "Escalated": "Transmis à l’admin",
  "All cases": "Tous les dossiers d’assistance",
  "Preview: sample conversations. Nothing is sent.":
    "Aperçu : conversations d’exemple. Rien n’est envoyé.",
  "Conversation state": "État de la conversation",
  "No WhatsApp conversations": "Aucune conversation WhatsApp",
  "Conversations appear here when customers write to the WhatsApp number.":
    "Les conversations apparaissent ici quand des clients écrivent au numéro WhatsApp.",
  "Unread messages": "Messages non lus",
  "Select a conversation to read it and reply.":
    "Sélectionnez une conversation pour la lire et y répondre.",
  "Belongs to": "Concerne",
  "Stopped updates": "Mises à jour arrêtées",
  "The customer sent STOP. Package updates are paused until they send START.":
    "Le client a envoyé STOP. Les mises à jour des colis sont suspendues jusqu’à ce qu’il envoie START.",
  // The customer's packages.
  "Customer's packages": "Colis du client",
  "Loading packages…": "Chargement des colis…",
  "The packages could not be loaded.": "Les colis n’ont pas pu être chargés.",
  "No package of this business has this number.":
    "Aucun colis de cette entreprise n’a ce numéro.",
  // Messages, ticks and files.
  "Private note": "Note privée",
  "Only your team sees this": "Visible uniquement par votre équipe",
  "Automatic reply": "Réponse automatique",
  "Read by the customer": "Lu par le client",
  "Not delivered": "Non distribué",
  "Waits for the customer to write — we sent them a WhatsApp asking them to reply":
    "En attente d’un message du client — nous lui avons envoyé un WhatsApp lui demandant de répondre",
  "Waits for the customer to write. They stopped updates, so we could not ask them to reply.":
    "En attente d’un message du client. Il a arrêté les mises à jour, nous n’avons donc pas pu lui demander de répondre.",
  "Will be delivered when the customer writes": "Sera distribué quand le client écrira",
  "The customer stopped updates": "Le client a arrêté les mises à jour",
  "File deleted after 12 months": "Fichier supprimé après 12 mois",
  "File not available": "Fichier indisponible",
  "File too large": "Fichier trop volumineux",
  "The file could not be downloaded": "Le fichier n’a pas pu être téléchargé",
  "This conversation was handed over. New messages from the customer go to the new inbox.":
    "Cette conversation a été transférée. Les nouveaux messages du client vont dans la nouvelle boîte de réception.",
  "No messages yet.": "Aucun message pour l’instant.",
  // The composer.
  "Write a reply or a note": "Écrire une réponse ou une note",
  "Reply on WhatsApp": "Répondre sur WhatsApp",
  "Write a note only your team sees…": "Écrivez une note visible uniquement par votre équipe…",
  "Adding…": "Ajout…",
  "Photo or video": "Photo ou vidéo",
  "Record voice note": "Enregistrer un message vocal",
  "Recording…": "Enregistrement en cours…",
  "Stop recording": "Arrêter l’enregistrement",
  "Discard recording": "Jeter l’enregistrement",
  "Send voice note": "Envoyer le message vocal",
  "This browser records in a format WhatsApp cannot play as a voice note. It will arrive as a file.":
    "Ce navigateur enregistre dans un format que WhatsApp ne lit pas comme message vocal. Il arrivera sous forme de fichier.",
  "The microphone is not available. Allow it in your browser and try again.":
    "Le microphone n’est pas disponible. Autorisez-le dans votre navigateur et réessayez.",
  "Customers see": "Les clients voient",
  "Name customers see on WhatsApp": "Nom affiché aux clients sur WhatsApp",
  "Your first name": "Votre prénom",
  "Empty uses your first name. Your messages are signed with this name and the business name.":
    "Vide, votre prénom est utilisé. Vos messages sont signés avec ce nom et celui de l’entreprise.",
  "Mark done": "Marquer terminé",
  "Hand over": "Transférer la conversation",
  "Hand over to": "Transférer à",
  "Note for them (optional)": "Note pour eux (facultatif)",
  "Handing over…": "Transfert en cours…",
  "Confirm hand over": "Confirmer le transfert",
  "The list could not be loaded. Try again.": "La liste n’a pas pu être chargée. Réessayez.",
  "No other inbox can take this conversation.":
    "Aucune autre boîte de réception ne peut reprendre cette conversation.",
  // A package update's ticks ("Receiver ✓✓ Read"); "Delivered" is shared.
  "Read": "Lu",
  "You can hand it to Laawol, or to another business that has a package for this customer.":
    "Vous pouvez la transférer à Laawol, ou à une autre entreprise qui a un colis pour ce client.",
  // What each action reports (admin toasts, busy labels).
  "WhatsApp reply sent": "Réponse WhatsApp envoyée",
  "Private note added": "Note privée ajoutée",
  "WhatsApp file sent": "Fichier WhatsApp envoyé",
  "Voice note sent": "Message vocal envoyé",
  "Conversation marked done": "Conversation marquée terminée",
  "Conversation reopened": "Conversation rouverte",
  "Conversation handed over": "Conversation transférée",
  "Display name saved": "Nom affiché enregistré",
  "WhatsApp inbox mode changed": "Mode de la boîte WhatsApp modifié",
  // Laawol's inbox mode.
  "Who answers new WhatsApp conversations": "Qui répond aux nouvelles conversations WhatsApp",
  "The inbox mode could not be loaded.": "Le mode de la boîte de réception n’a pas pu être chargé.",
  "WhatsApp inbox mode": "Mode de la boîte WhatsApp",
  "Current mode": "Mode actuel",
  "Switching…": "Changement…",
  "Laawol only": "Laawol uniquement",
  "Switch to Laawol only": "Passer en Laawol uniquement",
  "Switch to Businesses": "Passer en mode Entreprises",
  "Every conversation comes to Laawol. Each one records the business it belongs to, and businesses do not see it.":
    "Toutes les conversations arrivent chez Laawol. Chacune indique l’entreprise concernée, et les entreprises ne la voient pas.",
  "Each conversation goes to the business whose package it is. Laawol still sees every conversation, and numbers no business knows come to Laawol.":
    "Chaque conversation va à l’entreprise à qui appartient le colis. Laawol voit toujours toutes les conversations, et les numéros qu’aucune entreprise ne connaît arrivent chez Laawol.",
  // "Message customer" on Shipping.
  "Message customer": "Écrire au client",
  "The conversation could not be opened. Try again.":
    "La conversation n’a pas pu être ouverte. Réessayez.",
  // Notification switches.
  "WhatsApp messages": "Messages WhatsApp",
  "A notification when a customer writes on WhatsApp. Off until you turn it on.":
    "Une notification quand un client écrit sur WhatsApp. Désactivé tant que vous ne l’activez pas.",
  "A notification when a customer writes on WhatsApp. On unless you turn it off.":
    "Une notification quand un client écrit sur WhatsApp. Activé sauf si vous le désactivez.",
  "A notification when a customer writes to Laawol's WhatsApp inbox. On unless you turn it off.":
    "Une notification quand un client écrit à la boîte WhatsApp de Laawol. Activé sauf si vous le désactivez.",
  "WhatsApp message alerts on": "Alertes de messages WhatsApp activées",
  "WhatsApp message alerts off": "Alertes de messages WhatsApp désactivées",
});

// Air packages (W2) (docs/AIR_PACKAGES.md): the Mark delivered dialog's
// pickup code, override and money collected; the Deliveries page's arrivals;
// the Proof switches; the counter's request lookup; the tracking page's
// flight block and photos; and every proof refusal.
Object.assign(TEXT_TRANSLATIONS, {
  // Mark delivered (package-delivery.tsx).
  "Pickup code": "Code de retrait",
  "The 4-digit code in the receiver's ready-for-pickup message.":
    "Le code à 4 chiffres dans le message « prêt à récupérer » du destinataire.",
  "Deliver without a code": "Livrer sans code",
  "The package will show Delivered without code. Say who collected it and take their photo.":
    "Le colis affichera « Livré sans code ». Indiquez qui l’a récupéré et prenez sa photo.",
  "Who collected it": "Qui l’a récupéré",
  "Photo of the person collecting": "Photo de la personne qui récupère",
  "Photo of the handover (optional)": "Photo de la remise (facultatif)",
  "Which lot?": "Quel parc ?",
  "Full access: everything the owner can do here, including settings, prices and staff. Transferring the business and its Stripe and bank stay the owner's.": "Accès complet : tout ce que le propriétaire peut faire ici, y compris les réglages, les prix et l’équipe. Le transfert de l’entreprise, Stripe et la banque restent au propriétaire.",
  "Full access": "Accès complet",
  "Settle for a lower amount": "Régler pour un montant inférieur",
  "Give a discount": "Accorder une remise",
  "Change rate": "Changer le tarif",
  "New daily rate": "Nouveau tarif journalier",
  "Other price": "Autre prix",
  "Pick a rate…": "Choisissez un tarif…",
  "Daily rate ($)": "Tarif journalier ($)",
  "Starting date": "Date d’effet",
  "e.g. 10.00": "ex. 10,00",
  "Save rate": "Enregistrer le tarif",
  "Undo rate change": "Annuler le changement de tarif",
  "Rate history": "Historique du tarif",
  "Rate changed.": "Tarif modifié.",
  "Rate change undone.": "Changement de tarif annulé.",
  "From the day the car was parked up to the day it left.": "Du jour où la voiture a été garée jusqu’au jour où elle est partie.",
  "From the day the car was parked up to 31 days from today.": "Du jour où la voiture a été garée jusqu’à 31 jours après aujourd’hui.",
  "The day the car was parked changes the rate for the whole stay.": "Le jour où la voiture a été garée change le tarif pour tout le séjour.",
  "That car was not found.": "Cette voiture est introuvable.",
  "The rate can only be changed on a car the business entered. Customer-booked stays are priced in Stripe.": "Le tarif ne peut être changé que sur une voiture saisie par l’entreprise. Les séjours réservés par le client sont facturés dans Stripe.",
  "The rate can only be changed on a car the business records payments for (cash, Zelle...). Online and payment-link cars are priced in Stripe.": "Le tarif ne peut être changé que sur une voiture dont l’entreprise enregistre les paiements (espèces, Zelle...). Les voitures en ligne et par lien de paiement sont facturées dans Stripe.",
  "This car is priced by the week or month, not by the day. Its rate cannot be changed here.": "Cette voiture est facturée à la semaine ou au mois, pas au jour. Son tarif ne peut pas être changé ici.",
  "Enter a daily rate between $0.01 and $1,000.00.": "Saisissez un tarif journalier entre 0,01 $ et 1 000,00 $.",
  "That price card no longer exists. Pick another or type the price.": "Cette fiche de prix n’existe plus. Choisissez-en une autre ou saisissez le prix.",
  "That price card has a different rate. Pick it again.": "Cette fiche de prix a un autre tarif. Choisissez-la à nouveau.",
  "Pick a valid starting date.": "Choisissez une date de début valide.",
  "The rate cannot start before the day the car was parked.": "Le tarif ne peut pas commencer avant le jour où la voiture a été garée.",
  "The rate cannot start after the day the car left.": "Le tarif ne peut pas commencer après le jour où la voiture est partie.",
  "The rate can start at most 31 days from today.": "Le tarif peut commencer au plus 31 jours après aujourd’hui.",
  "This rate already applies from that day. Nothing would change.": "Ce tarif s’applique déjà à partir de ce jour. Rien ne changerait.",
  "The new total is less than what was paid and discounted on this car. Undo a discount or change the date first.": "Le nouveau total est inférieur à ce qui a été payé et remisé sur cette voiture. Annulez d’abord une remise ou changez la date.",
  "That rate change was not found. It may already be undone.": "Ce changement de tarif est introuvable. Il est peut-être déjà annulé.",
  "Give discount": "Accorder la remise",
  "Settle": "Régler",
  "Owed today:": "Dû aujourd’hui :",
  "· the days keep adding up from tomorrow.": "· les jours continuent de s’ajouter à partir de demain.",
  "Amount paid now ($)": "Montant payé maintenant ($)",
  "Amount paid now": "Montant payé maintenant",
  "Discount ($)": "Remise ($)",
  "Discount amount": "Montant de la remise",
  "Why (required)": "Pourquoi (obligatoire)",
  "Why the discount was agreed": "Pourquoi la remise a été accordée",
  "e.g. Agreed with the owner, long stay": "ex. Accord avec le propriétaire, long séjour",
  "e.g. 1500": "ex. 1500",
  "e.g. 500": "ex. 500",
  "Discount −": "Remise −",
  "· Left to pay": "· Reste à payer",
  "· Left": "· Reste",
  "Settled. The discount is on the bill.": "Réglé. La remise figure sur la facture.",
  "Discount given.": "Remise accordée.",
  "Discount undone.": "Remise annulée.",
  "Undo discount": "Annuler la remise",
  "This payment is part of a month settlement. Undo the settlement instead.": "Ce paiement fait partie d’un règlement du mois. Annulez plutôt le règlement.",
  "A payment brought in from the spreadsheet cannot be undone here.": "Un paiement importé du tableur ne peut pas être annulé ici.",
  "Full or part payment": "Paiement total ou partiel",
  "Payment kind": "Type de paiement",
  "The bill is": "La facture est de",
  "Type what the customer pays now: the rest is recorded as a discount and the bill closes at $0.": "Saisissez ce que le client paie maintenant : le reste est enregistré comme remise et la facture se ferme à 0 $.",
  "Settled for less · discount": "Réglé pour moins · remise",
  "The amount paid must be less than the bill. For the full amount, record a normal payment.": "Le montant payé doit être inférieur à la facture. Pour le montant total, enregistrez un paiement normal.",
  "The amount must at least pay the lot jobs on this bill: a discount only comes off parking.": "Le montant doit au moins couvrir les travaux de cette facture : une remise ne s’applique qu’au stationnement.",
  "Say why the bill was settled for less.": "Indiquez pourquoi la facture a été réglée pour moins.",
  "Discounts this month": "Remises ce mois-ci",
  "Discount on": "Remise sur",
  "discount": "remise",
  "A discount can only be given on a car the business records payments for (cash, Zelle...). Online and payment-link cars are paid in Stripe.": "Une remise ne peut être accordée que sur une voiture dont l’entreprise enregistre les paiements (espèces, Zelle...). Les voitures payées en ligne ou par lien de paiement sont payées via Stripe.",
  "Say why the discount was agreed.": "Indiquez pourquoi la remise a été accordée.",
  "Enter the discount amount.": "Saisissez le montant de la remise.",
  "This car owes nothing right now.": "Cette voiture ne doit rien pour le moment.",
  "That is more than this car owes. Enter at most what is owed.": "C’est plus que ce que doit cette voiture. Saisissez au plus le montant dû.",
  "The amount paid must be less than what is owed. For the full amount, record a normal payment.": "Le montant payé doit être inférieur au montant dû. Pour le montant total, enregistrez un paiement normal.",
  "Say who took the money.": "Indiquez qui a pris l’argent.",
  "What this car owes has changed. Check the amount and try again.": "Le montant dû par cette voiture a changé. Vérifiez le montant et réessayez.",
  "That discount was not found.": "Cette remise est introuvable.",
  "That discount was already undone.": "Cette remise a déjà été annulée.",
  "This car record was voided.": "Cette fiche de voiture a été annulée.",
  "This car has an agreed discount. Record its payments on the car instead of sending a payment link.": "Cette voiture a une remise convenue. Enregistrez ses paiements sur la voiture au lieu d’envoyer un lien de paiement.",
  "Give full access": "Donner l’accès complet",
  "Remove full access": "Retirer l’accès complet",
  "Full access given": "Accès complet donné",
  "Full access removed": "Accès complet retiré",
  "Only the business owner or a Laawol super admin can change full access.": "Seul le propriétaire de l’entreprise ou un super administrateur Laawol peut modifier l’accès complet.",
  "Full access is for staff of this business.": "L’accès complet est réservé à l’équipe de cette entreprise.",
  "Parking lots": "Parcs de stationnement",
  "Collected this month": "Encaissé ce mois-ci",
  "Move to another lot": "Déplacer vers un autre parc",
  "Move car": "Déplacer la voiture",
  "Moved to the other lot.": "Déplacée vers l’autre parc.",
  "The car could not be moved. Try again.": "La voiture n’a pas pu être déplacée. Réessayez.",
  "Where your cars stand. Prices are the same in every lot; each lot has its own spaces.": "Où se trouvent vos voitures. Les prix sont les mêmes dans tous les parcs ; chaque parc a ses propres places.",
  "Add a lot": "Ajouter un parc",
  "at the business's parking address": "à l’adresse de stationnement de l’entreprise",
  "Edit lot": "Modifier le parc",
  "Online bookings go to": "Les réservations en ligne vont à",
  "When that lot is full, a booking goes to the next lot with room.": "Quand ce parc est complet, la réservation va au parc suivant qui a de la place.",
  "Lot name": "Nom du parc",
  "Leave the address empty when the lot is at your business's parking address. Customers see the lot's name and address on their receipt.": "Laissez l’adresse vide si le parc est à l’adresse de stationnement de votre entreprise. Les clients voient le nom et l’adresse du parc sur leur reçu.",
  "Open: cars can be parked here": "Ouvert : on peut y garer des voitures",
  "Save lot": "Enregistrer le parc",
  "The lot could not be saved. Try again.": "Le parc n’a pas pu être enregistré. Réessayez.",
  "That could not be saved. Try again.": "Cela n’a pas pu être enregistré. Réessayez.",
  "Give the lot a name.": "Donnez un nom au parc.",
  "Another lot already has that name.": "Un autre parc porte déjà ce nom.",
  "Enter how many spaces the lot has, zero or more.": "Indiquez le nombre de places du parc, zéro ou plus.",
  "Blocked spaces must be zero or more, and no more than the lot has.": "Les places bloquées doivent être zéro ou plus, sans dépasser celles du parc.",
  "That lot was not found. Refresh and try again.": "Ce parc est introuvable. Actualisez et réessayez.",
  "That lot is closed. Choose another lot.": "Ce parc est fermé. Choisissez un autre parc.",
  "That lot is full. Choose another lot.": "Ce parc est complet. Choisissez un autre parc.",
  "There are still cars in that lot. Move them to another lot first.": "Il reste des voitures dans ce parc. Déplacez-les d’abord vers un autre parc.",
  "A business that parks cars needs at least one open lot.": "Une entreprise qui gare des voitures a besoin d’au moins un parc ouvert.",
  "That is the most lots a business can have.": "C’est le nombre maximal de parcs pour une entreprise.",
  "Photo of the handover": "Photo de la remise",
  "The sender and the receiver get this photo on WhatsApp.":
    "L’expéditeur et le destinataire reçoivent cette photo sur WhatsApp.",
  "Photo of the person who collected it": "Photo de la personne qui l’a récupéré",
  "Uploading photo…": "Envoi de la photo…",
  "Retake photo": "Reprendre la photo",
  "Take photo": "Prendre une photo",
  "Collected now ($)": "Encaissé maintenant ($)",
  "US dollars taken at handover, if any. It is recorded as a cash payment on the package.":
    "Dollars US reçus à la remise, le cas échéant. Enregistrés comme paiement en espèces sur le colis.",
  "Delivered without code": "Livré sans code",
  "Collected at handover": "Encaissé à la remise",
  // Refusals (container_delivery.js DELIVERY_MESSAGES, package_proof.js REFUSAL, container_manifest.js).
  "Enter the amount collected in dollars, zero or more.":
    "Entrez le montant encaissé en dollars, zéro ou plus.",
  "Add at least one photo of the package.": "Ajoutez au moins une photo du colis.",
  "Check the item list: a name up to 60 characters, a quantity from 1 to 99, and an optional serial number.":
    "Vérifiez la liste des articles : un nom de 60 caractères maximum, une quantité de 1 à 99 et un numéro de série facultatif.",
  "Enter a weight between 0.1 and 2000 lb.": "Entrez un poids entre 0,1 et 2000 lb.",
  "Enter a declared value of $0 or more.": "Entrez une valeur déclarée de 0 $ ou plus.",
  "The pickup code does not match. Ask the receiver for the code in their message, or deliver without a code.":
    "Le code de retrait ne correspond pas. Demandez au destinataire le code reçu dans son message, ou livrez sans code.",
  "Delivering without a code needs the name of the person collecting and a photo.":
    "Livrer sans code demande le nom de la personne qui récupère et une photo.",
  "An air waybill is 6 to 20 letters, digits or dashes, like 176-12345678.":
    "Une lettre de transport aérien compte 6 à 20 lettres, chiffres ou tirets, comme 176-12345678.",
  "The sender reported a problem with this package. Confirm to load it anyway.":
    "L’expéditeur a signalé un problème avec ce colis. Confirmez pour le charger quand même.",
  "Check the proof settings: each switch is on or off.":
    "Vérifiez les réglages de preuve : chaque interrupteur est activé ou désactivé.",
  // Deliveries page (deliveries-panel.tsx).
  "Arrived · to hand over": "Arrivés · à remettre",
  "Every shipment ready for pickup and the packages still on it.":
    "Chaque envoi prêt à récupérer et les colis qui s’y trouvent encore.",
  "Nothing is waiting to be handed over.": "Rien n’attend d’être remis.",
  Shipment: "Envoi",
  // Proof settings (package-requests-panel.tsx, lib/package-requests.ts).
  Proof: "Preuve",
  "Photos required at drop-off": "Photos obligatoires au dépôt",
  "A package taken at the counter needs at least one photo before it is saved. A received request keeps the customer's photos.":
    "Un colis pris au comptoir doit avoir au moins une photo avant d’être enregistré. Une demande reçue garde les photos du client.",
  "Ask the sender to confirm by WhatsApp": "Demander à l’expéditeur de confirmer par WhatsApp",
  "Right after drop-off the sender gets the first photo and the item list with OK / Something's wrong. No answer ships the package as Not confirmed.":
    "Juste après le dépôt, l’expéditeur reçoit la première photo et la liste des articles avec OK / Something's wrong. Sans réponse, le colis part comme Non confirmé.",
  "Pickup code at delivery": "Code de retrait à la livraison",
  "Each package gets a 4-digit code, sent to the receiver when it is ready for pickup. Without it the agent must name who collected and take a photo.":
    "Chaque colis reçoit un code à 4 chiffres, envoyé au destinataire quand il est prêt à récupérer. Sans ce code, l’agent doit indiquer qui a récupéré et prendre une photo.",
  // The counter's request lookup (ExpectedRequestsSection).
  "Enter the customer's code": "Entrez le code du client",
  "Looking up…": "Recherche en cours…",
  "Open request": "Ouvrir la demande",
  "That is not a request code. Codes look like R-K7M4P.":
    "Ce n’est pas un code de demande. Les codes ressemblent à R-K7M4P.",
  "No request with that code for this business.":
    "Aucune demande avec ce code pour cette entreprise.",
  // Tracking page (guest-tracking.tsx): a flight, and the package's photos.
  Flight: "Vol",
  "Your package travels by air. Here is the flight it is on.":
    "Votre colis voyage par avion. Voici le vol qui le transporte.",
  Airline: "Compagnie aérienne",
  "Air waybill": "Lettre de transport aérien",
  "Photos of the package": "Photos du colis",
  "Photos of this package: at drop-off, what was sent on WhatsApp, and at delivery.":
    "Les photos de ce colis : au dépôt, ce qui a été envoyé sur WhatsApp et à la livraison.",
  "Sent by WhatsApp": "Envoyé par WhatsApp",
  "At delivery": "À la livraison",
  "Open full size": "Ouvrir en taille réelle",
  // Asking several businesses for a price (docs/ASK_BUSINESSES.md): customer pages and console.
  "Often slow to answer": "Répond souvent lentement",
  "Nothing is paid now.": "Rien n’est payé maintenant.",
  "Prices so far": "Prix reçus jusqu’ici",
  "We message you on WhatsApp when a new price arrives.": "Nous vous écrivons sur WhatsApp quand un nouveau prix arrive.",
  "These could not take your request, so they were not asked:": "Celles-ci ne peuvent pas prendre votre demande, elles n’ont donc pas été sollicitées :",
  "Businesses have until": "Les entreprises ont jusqu’au",
  "to answer. You can choose now or wait.": "pour répondre. Vous pouvez choisir maintenant ou attendre.",
  "See your prices": "Voir vos prix",
  "You can close this page. The link is in your WhatsApp.": "Vous pouvez fermer cette page. Le lien est dans votre WhatsApp.",
  "One request. Each business sends you its price. You pick one.": "Une seule demande. Chaque entreprise vous envoie son prix. Vous en choisissez une.",
  "Sending to": "Envoi à",
  "What they will see": "Ce qu’elles verront",
  "By sea": "Par mer",
  "Pickup: they see the area only, never your street": "Collecte : elles voient seulement le quartier, jamais votre rue",
  "You drop it off at the business": "Vous le déposez sur place",
  "Your name, number and address stay hidden until you choose a business. Nobody calls you to sell.": "Votre nom, votre numéro et votre adresse restent cachés jusqu’à ce que vous choisissiez une entreprise. Personne ne vous appelle pour vendre.",
  "Loading your prices...": "Chargement de vos prix...",
  "Back to prices": "Retour aux prix",
  "The price changed. Check it, then choose.": "Le prix a changé. Vérifiez-le, puis choisissez.",
  "The price changed. See the new price below.": "Le prix a changé. Voyez le nouveau prix ci-dessous.",
  "Request code": "Code de la demande",
  "Pay when it is picked up.": "Payez à la collecte.",
  "Pay when you drop it off.": "Payez au dépôt.",
  "Choose another business": "Choisir une autre entreprise",
  "You cancelled this request": "Vous avez annulé cette demande",
  "No business sent a price": "Aucune entreprise n’a envoyé de prix",
  "These prices have ended": "Ces prix sont terminés",
  "The businesses were told. Your package details are saved.": "Les entreprises ont été prévenues. Les détails de votre colis sont enregistrés.",
  "Nobody answered in time. Your package details are saved.": "Personne n’a répondu à temps. Les détails de votre colis sont enregistrés.",
  "You didn't choose a business in time. Your package details are saved.": "Vous n’avez pas choisi d’entreprise à temps. Les détails de votre colis sont enregistrés.",
  "Prices that ended": "Prix terminés",
  "See your new prices": "Voir vos nouveaux prix",
  "Asking...": "Envoi...",
  "Ask again": "Demander à nouveau",
  "Start a new request": "Commencer une nouvelle demande",
  "Sends the same request to the same businesses. Nothing to retype.": "Envoie la même demande aux mêmes entreprises. Rien à retaper.",
  "Your prices": "Vos prix",
  "Your prices, ready to choose.": "Vos prix, prêts à choisir.",
  "Sort prices": "Trier les prix",
  "Leaves first": "Part en premier",
  "Best rated": "Les mieux notées",
  "Waiting for their price": "En attente de son prix",
  "Not for them": "Pas pour elle",
  "Did not answer": "N’a pas répondu",
  "No price sent": "Pas de prix envoyé",
  "Your choice": "Votre choix",
  "From its price list": "Selon sa liste de prix",
  "Choose": "Choisir",
  "Your answer:": "Votre réponse :",
  "Your answer": "Votre réponse",
  "Send answer": "Envoyer ma réponse",
  "When you choose, the other businesses are told for you.": "Quand vous choisissez, les autres entreprises sont prévenues à votre place.",
  "Cancel this request": "Annuler cette demande",
  "Cancel this request? The businesses are told and your prices end.": "Annuler cette demande ? Les entreprises sont prévenues et vos prix prennent fin.",
  "Asking several businesses is not available right now. Choose one business.": "Demander à plusieurs entreprises n’est pas disponible pour le moment. Choisissez une seule entreprise.",
  "Fewer than two of these businesses can take this request. Choose one business.": "Moins de deux de ces entreprises peuvent prendre cette demande. Choisissez une seule entreprise.",
  "Too many businesses are selected. Select fewer and try again.": "Trop d’entreprises sont sélectionnées. Sélectionnez-en moins et réessayez.",
  "You already asked businesses for a price to this country. Your prices and the link to choose come on WhatsApp.": "Vous avez déjà demandé un prix à des entreprises pour ce pays. Vos prix et le lien pour choisir arrivent sur WhatsApp.",
  "We could not find that request for prices.": "Nous n’avons pas trouvé cette demande de prix.",
  "This request for prices is closed.": "Cette demande de prix est clôturée.",
  "That price is not available any more. Choose another business.": "Ce prix n’est plus disponible. Choisissez une autre entreprise.",
  "It is too late to change: your package was picked up or dropped off, or the prices have ended.": "Il est trop tard pour changer : votre colis a été récupéré ou déposé, ou les prix sont terminés.",
  "You already paid this business by card. Contact it to change.": "Vous avez déjà payé cette entreprise par carte. Contactez-la pour changer.",
  "The time to answer this request is over.": "Le délai pour répondre à cette demande est écoulé.",
  "Do not write a phone number, link or email. Laawol passes messages on.": "N’écrivez pas de numéro de téléphone, de lien ni d’e-mail. Laawol transmet les messages.",
  "You already asked this customer six questions.": "Vous avez déjà posé six questions à ce client.",
  "Choose a question or write one.": "Choisissez une question ou écrivez-en une.",
  // Request fixes (docs/REQUEST_FIXES.md): a question about one item, a line
  // the business cannot take, the reason for a higher price.
  "You already asked about this item. Wait for the answer.": "Vous avez déjà posé une question sur cet article. Attendez la réponse.",
  "That item is not on the request any more. Close this and open it again.": "Cet article n’est plus sur la demande. Fermez puis rouvrez.",
  "Write your answer.": "Écrivez votre réponse.",
  "You cannot take any item. Use Not for us instead.": "Vous ne prenez aucun article. Utilisez plutôt Pas pour nous.",
  "The customer already agreed. Take the item off when you receive the package, or cancel the request.": "Le client a déjà accepté. Retirez l’article à la réception du colis, ou annulez la demande.",
  "The price is higher than the one you sent. Choose why.": "Le prix est plus élevé que celui que vous avez envoyé. Choisissez pourquoi.",
  "Say why the price is higher, in a few words.": "Dites en quelques mots pourquoi le prix est plus élevé.",
  "More items than I counted": "Plus d’articles que j’avais compté",
  "Bigger or heavier than I thought": "Plus grand ou plus lourd que je pensais",
  "I typed the wrong number": "J’ai tapé le mauvais chiffre",
  "Another reason": "Une autre raison",
  // Air: what is inside (docs/PACKAGE_INSIDE.md).
  "Packages": "Colis",
  "Package": "Colis",
  "Add a package": "Ajouter un colis",
  "Tap what is inside each package. The business sends you its price on WhatsApp.": "Touchez ce qu’il y a dans chaque colis. L’entreprise vous envoie son prix sur WhatsApp.",
  "By sea, for a thing that is not a barrel, a box or a car. The business sends you its price on WhatsApp.": "Par bateau, pour une chose qui n’est ni un baril, ni une boîte, ni une voiture. L’entreprise vous envoie son prix sur WhatsApp.",
  "Write the name of the thing.": "Écrivez le nom de la chose.",
  "e.g. a TV, a generator, a mattress": "ex. une télé, un groupe électrogène, un matelas",
  "A photo, if you can. With a photo the business can give its price faster.": "Une photo, si vous pouvez. Avec une photo, l’entreprise donne son prix plus vite.",
  "What is inside?": "Qu’y a-t-il dedans ?",
  "Tap every picture that fits.": "Touchez chaque image qui correspond.",
  "Phones and electronics": "Téléphones et électronique",
  "Priced on the price you bought it for.": "Prix selon le prix que vous l’avez acheté.",
  "What price did you buy it for?": "À quel prix l’avez-vous acheté ?",
  "What price did you buy one for?": "À quel prix avez-vous acheté un seul ?",
  "Write the real price you paid. The business can check it.": "Écrivez le vrai prix payé. L’entreprise peut le vérifier.",
  "If it gets lost, you cannot get back more than this price.": "En cas de perte, on ne peut pas vous rembourser plus que ce prix.",
  "See today’s price": "Voir le prix d’aujourd’hui",
  "Write the price you paid.": "Écrivez le prix payé.",
  "Writes in French": "Écrit en français",
  "Writes in English": "Écrit en anglais",
  "Which phone?": "Quel téléphone ?",
  "Choose the brand": "Choisissez la marque",
  "Another brand": "Une autre marque",
  "Which model?": "Quel modèle ?",
  "Choose the model": "Choisissez le modèle",
  "I don’t know the model": "Je ne connais pas le modèle",
  "Not in the list": "Pas dans la liste",
  "Write which phone it is": "Écrivez quel téléphone c’est",
  "New or second hand?": "Neuf ou d’occasion ?",
  "Brand new": "Neuf",
  "Second hand": "D’occasion",
  "Tap new or second hand.": "Choisissez neuf ou d’occasion.",
  "Choose or write the brand and model.": "Choisissez ou écrivez la marque et le modèle.",
  "Write the brand and model of each phone, tablet or laptop.": "Écrivez la marque et le modèle de chaque téléphone, tablette ou ordinateur.",
  "Say if each phone or electronic item is new or second hand.": "Dites si chaque téléphone ou appareil électronique est neuf ou d’occasion.",
  "Write the price you paid, in dollars.": "Écrivez le prix payé, en dollars.",
  "Everything else": "Tout le reste",
  "Weighed when you bring it.": "Pesé quand vous l’apportez.",
  "What is the other thing?": "Quelle est l’autre chose ?",
  "e.g. a rice cooker": "ex. un cuiseur à riz",
  "Which one?": "Lequel ?",
  "e.g. iPhone 13": "ex. iPhone 13",
  "e.g. HP 15": "ex. HP 15",
  "e.g. iPad 9": "ex. iPad 9",
  "e.g. PlayStation 5": "ex. PlayStation 5",
  "Say what the other thing is.": "Dites quelle est l’autre chose.",
  "Do you know the weight?": "Connaissez-vous le poids ?",
  "(optional)": "(facultatif)",
  "If you write it, the business can tell you the price before you come.": "Si vous l’écrivez, l’entreprise peut vous dire le prix avant que vous veniez.",
  "Tap what is inside.": "Touchez ce qu’il y a dedans.",
  "Tap what is inside again.": "Touchez à nouveau ce qu’il y a dedans.",
  "Tap what is inside each package.": "Touchez ce qu’il y a dans chaque colis.",
  "Say how many, from 1 to 50.": "Indiquez combien, de 1 à 50.",
  "Write the price you paid for each phone or electronic item.": "Écrivez le prix payé pour chaque téléphone ou appareil électronique.",
  "Inside": "Dedans",
  "Price it on the value.": "Fixez le prix selon la valeur.",
  "Weigh it at drop-off.": "Pesez-le au dépôt.",
  "Send a photo": "Envoyer une photo",
  "How many?": "Combien ?",
  "What size?": "Quelle taille ?",
  "Ask about this item": "Poser une question sur cet article",
  "Ask for a better price": "Demander un meilleur prix",
  "What price would work for you?": "Quel prix vous conviendrait ?",
  "Too late to bargain. You can still choose this price.": "Trop tard pour négocier. Vous pouvez encore choisir ce prix.",
  "This is their best price.": "C’est leur meilleur prix.",
  "The customer asks for a better price": "Le client demande un meilleur prix",
  "I can do...": "Je peux faire...",
  "Your price": "Votre prix",
  "This is my best price": "C’est mon meilleur prix",
  "Send my price": "Envoyer mon prix",
  "Sending your answer...": "Envoi de votre réponse...",
  "Between what the customer asks and your price.": "Entre ce que le client demande et votre prix.",
  "Bargaining": "Négociation",
  "The customer did not ask for a better price.": "Le client n’a pas demandé de meilleur prix.",
  "Answer sent.": "Réponse envoyée.",
  "Let customers ask for a better price": "Laisser les clients demander un meilleur prix",
  "Customers may ask for up to this much off": "Les clients peuvent demander jusqu’à ce rabais",
  "Open settings": "Ouvrir les réglages",
  "Type the price you want.": "Écrivez le prix que vous voulez.",
  "Type a price lower than the price now.": "Écrivez un prix plus bas que le prix actuel.",
  "That is too low. Try a higher price.": "C’est trop bas. Essayez un prix plus haut.",
  "That is too low. You can still choose their price.": "C’est trop bas. Vous pouvez toujours choisir leur prix.",
  "You already asked this business for a better price.": "Vous avez déjà demandé un meilleur prix à cette entreprise.",
  "This business does not bargain.": "Cette entreprise ne négocie pas.",
  "This business has not sent a price yet.": "Cette entreprise n’a pas encore envoyé de prix.",
  "You already chose this price.": "Vous avez déjà choisi ce prix.",
  "This was already answered.": "Cette demande a déjà reçu une réponse.",
  "Your price must be lower than the price now and higher than what the customer asked.": "Votre prix doit être plus bas que le prix actuel et plus haut que ce que le client demande.",
  "Choose a percent from 5 to 50.": "Choisissez un pourcentage de 5 à 50.",
  "What do you need to know?": "Que voulez-vous savoir ?",
  "Your own words (optional)": "Vos propres mots (facultatif)",
  "Goes through Laawol's WhatsApp, in the customer's language. Do not write a phone number, link or email.": "Passe par le WhatsApp de Laawol, dans la langue du client. N’écrivez pas de numéro, de lien ni d’e-mail.",
  "Question sent. The answer shows on this item.": "Question envoyée. La réponse s’affiche sur cet article.",
  "The customer sent the photo": "Le client a envoyé la photo",
  "The customer says:": "Le client dit :",
  "We cannot take this": "Nous ne pouvons pas le prendre",
  "You do not take this item": "Vous ne prenez pas cet article",
  "Price for the items you take": "Prix pour les articles que vous prenez",
  "The customer is told which items you do not take.": "Le client est informé des articles que vous ne prenez pas.",
  "This price is higher than the one you sent": "Ce prix est plus élevé que celui que vous avez envoyé",
  "The customer sees the old price, the new price and your reason.": "Le client voit l’ancien prix, le nouveau prix et votre raison.",
  "Why is it higher?": "Pourquoi est-il plus élevé ?",
  "Choose a reason": "Choisissez une raison",
  "Say why": "Dites pourquoi",
  "More details (optional)": "Plus de détails (facultatif)",
  "You can correct your price until the customer chooses. A higher price needs a reason.": "Vous pouvez corriger votre prix jusqu’à ce que le client choisisse. Un prix plus élevé demande une raison.",
  "Photo sent. Thank you.": "Photo envoyée. Merci.",
  "Why:": "Pourquoi :",
  "Not taken": "Non pris",
  "The customer has not chosen you yet.": "Le client ne vous a pas encore choisi.",
  "Name and number appear when the customer chooses you": "Le nom et le numéro apparaissent quand le client vous choisit",
  "The number appears when the customer accepts the price": "Le numéro apparaît quand le client accepte le prix",
  "Customer not reachable on WhatsApp yet.": "Client pas encore joignable sur WhatsApp.",
  "Only the customer can accept this price. Their number appears when they do.": "Seul le client peut accepter ce prix. Son numéro apparaît à ce moment-là.",
  "You asked:": "Vous avez demandé :",
  "The customer answered:": "Le client a répondu :",
  "No answer yet": "Pas encore de réponse",
  "Total sent": "Total envoyé",
  "Your list price was sent for you": "Votre prix de liste a été envoyé pour vous",
  "Nothing to do. If you want this customer, you can send a lower price.": "Rien à faire. Si vous voulez ce client, vous pouvez envoyer un prix plus bas.",
  "Change my price": "Changer mon prix",
  "Send price": "Envoyer le prix",
  "Not for us": "Pas pour nous",
  "Ask the customer a question": "Poser une question au client",
  "Goes through Laawol's WhatsApp. Your number stays private too.": "Passe par le WhatsApp de Laawol. Votre numéro reste privé aussi.",
  "Goes through Laawol's WhatsApp. Do not write a phone number, link or email.": "Passe par le WhatsApp de Laawol. N’écrivez pas de numéro de téléphone, de lien ni d’e-mail.",
  "Your question": "Votre question",
  "Send question": "Envoyer la question",
  "Question sent. The customer answers on the page we sent.": "Question envoyée. Le client répond sur la page que nous lui avons envoyée.",
  "Customer chose another business": "Le client a choisi une autre entreprise",
  "Customer did not choose": "Le client n’a pas choisi",
  "You did not answer in time": "Vous n’avez pas répondu à temps",
  "Prices sent this month": "Prix envoyés ce mois-ci",
  "Answer rate": "Taux de réponse",
  "Prices to several businesses": "Prix demandés à plusieurs entreprises",
  "Total the customer sees": "Total que le client voit",
  "Usual price on Laawol": "Prix habituel sur Laawol",
  "From prices customers chose in the last 90 days. Not from this request.": "D’après les prix choisis par les clients ces 90 derniers jours. Pas d’après cette demande.",
  "The customer also sees your rating and your next container.": "Le client voit aussi votre note et votre prochain conteneur.",
  "Other businesses never see your price.": "Les autres entreprises ne voient jamais votre prix.",
  "Your price is held for 48 hours.": "Votre prix est garanti 48 heures.",
  "Price sent. We tell you as soon as the customer chooses.": "Prix envoyé. Nous vous prévenons dès que le client choisit.",
  "You can add a reason. It is optional.": "Vous pouvez ajouter un motif. C’est facultatif.",
  "Marked as not for you.": "Marqué comme pas pour vous.",
  "The customer chose you": "Le client vous a choisi",
  // Ask for a photo (docs/PACKAGE_REQUESTS.md, "Ask for a photo").
  "Photo asked for": "Photo demandée",
  "Sent. The business will send your price.": "Envoyée. L’entreprise vous enverra votre prix.",
  "Add a photo": "Ajouter une photo",
  "Add another photo": "Ajouter une autre photo",
  "Choose a photo (an image file).": "Choisissez une photo (un fichier image).",
  "That photo could not be read. Try another one.": "Cette photo n’a pas pu être lue. Essayez-en une autre.",
  "That photo is too large. Try another one.": "Cette photo est trop lourde. Essayez-en une autre.",
  "No photo yet": "Pas encore de photo",
  "Still without a photo:": "Toujours sans photo :",
  "These pieces have no photo:": "Ces articles n’ont pas de photo :",
  "Waiting for photo": "En attente de photo",
  "The customer sent the photo.": "Le client a envoyé la photo.",
  "Ask for a photo": "Demander une photo",
  "Or send the customer this link yourself:": "Ou envoyez vous-même ce lien au client :",
  "Open WhatsApp": "Ouvrir WhatsApp",
  "You can still send the estimate without the photo.": "Vous pouvez quand même envoyer l’estimation sans la photo.",
  "Could not copy. Select the link and copy it.": "Copie impossible. Sélectionnez le lien et copiez-le.",
  "Asked. The customer got a WhatsApp message.": "Demande envoyée. Le client a reçu un message WhatsApp.",
  "Asked, but WhatsApp could not send it. Copy the link or open WhatsApp to send it yourself.": "Demande enregistrée, mais WhatsApp n’a pas pu l’envoyer. Copiez le lien ou ouvrez WhatsApp pour l’envoyer vous-même.",
  "A photo can only be asked for while the request waits for your price.": "Une photo ne peut être demandée que tant que la demande attend votre prix.",
  "You asked a moment ago. You can ask again in a little while.": "Vous avez demandé il y a un instant. Vous pourrez redemander dans un moment.",
  "Every piece already has a photo.": "Chaque article a déjà une photo.",
  "Keep the note to 200 characters.": "Gardez la note à 200 caractères.",
  "The business did not ask for a photo of that piece.": "L’entreprise n’a pas demandé de photo de cet article.",
  "Use a JPEG, PNG or WebP photo.": "Utilisez une photo JPEG, PNG ou WebP.",
  "Asked the customer for a photo": "Photo demandée au client",
  "Customer added a photo": "Le client a ajouté une photo",
});

// The send form: photo reminder on a piece, and the kept draft on this device
// (docs/PACKAGE_REQUESTS.md "Form clarity"). The dialog, "Show more" and the
// business sentences are built in code with both languages
// (package-photo-reminder.ts, package-compare.ts) and are not here.
Object.assign(TEXT_TRANSLATIONS, {
  "Add a photo. The business can price it right away when it can see it.": "Ajoutez une photo. L’entreprise peut donner son prix tout de suite quand elle le voit.",
  "Only the business sees them.": "Seule l’entreprise les voit.",
  "Continue where you left off?": "Reprendre où vous en étiez ?",
  "Start over": "Recommencer",
  "Add your photos again.": "Ajoutez de nouveau vos photos.",
  // "Send now, add the photo later": the business console (the customer's words are built in code).
  "Photo coming": "Photo à venir",
  "The customer said they will add a photo.": "Le client a dit qu’il ajoutera une photo.",
  "Sent without a photo, the customer will add it": "Envoyée sans photo, le client l’ajoutera",
  "Reminded the customer to add a photo": "Rappel envoyé au client pour ajouter une photo",
});

// Batch 3 (customer form clarity): car lists, compare wording, "collecte" everywhere in French.
Object.assign(TEXT_TRANSLATIONS, {
  "Other (type it)": "Autre (à saisir)",
  "Use the code on your receipt or WhatsApp message, such as CL-K7M4P2 or BS-K7M4P2.": "Utilisez le code de votre reçu ou de votre message WhatsApp, par exemple CL-K7M4P2 ou BS-K7M4P2.",
  "Example: CL-K7M4P2": "Exemple : CL-K7M4P2",
  "Other services": "Autres services",
  "Sending from another country?": "Vous envoyez depuis un autre pays ?",
  // Boîte everywhere in the customer form (the shared box-designer and request strings).
  "Boxes": "Boîtes",
  "Add a box": "Ajouter une boîte",
  "See your box": "Voir votre boîte",
  "Hide your box": "Masquer votre boîte",
  "See the box": "Voir la boîte",
  "Hide the box": "Masquer la boîte",
  "Box designer": "Concepteur de boîte",
  "Box size": "Taille de la boîte",
  "How many boxes": "Combien de boîtes",
  "Barrels, boxes and more": "Barils, boîtes et plus",
  "Barrels, boxes or other things": "Barils, boîtes ou autres choses",
  "Say what each box or item is.": "Indiquez ce que contient chaque boîte ou ce qu’est chaque article.",
  "Choose a box size.": "Choisissez une taille de boîte.",
  "Box inches must be 1 to 120 in each direction.": "Les pouces de la boîte doivent aller de 1 à 120 dans chaque sens.",
  "Barrels, boxes or anything else. The business sends you an estimate on WhatsApp before you hand anything over.": "Barils, boîtes ou autre chose. L’entreprise vous envoie une estimation sur WhatsApp avant que vous ne remettiez quoi que ce soit.",
  "One line per thing you hand over. Several things packed in one box are one piece.": "Une ligne par chose remise. Plusieurs objets emballés dans une même boîte font un seul colis.",
  "Price on request. The business sends you its price on WhatsApp. You can add up to 3 cars, with your barrels and boxes.": "Prix sur demande. L’entreprise vous envoie son prix sur WhatsApp. Vous pouvez ajouter jusqu’à 3 voitures, avec vos barils et vos boîtes.",
  "You bring it in": "Je le dépose sur place",
  "Type the make": "Saisissez la marque",
  "Type the make.": "Saisissez la marque.",
  "Type the model.": "Saisissez le modèle.",
  "Type the model": "Saisissez le modèle",
  "Choose the make.": "Choisissez la marque.",
  "Choose the model.": "Choisissez le modèle.",
  "Choose the year.": "Choisissez l’année.",
  "Offers pickup": "Propose la collecte",
  "Price so far": "Prix pour l’instant",
  "Collect from me": "Collecte chez moi",
  "See the price from each business that ships there, pick one, and say when you will bring it.":
    "Voyez le prix de chaque entreprise qui expédie vers cette destination, choisissez-en une et dites quand vous l’apporterez.",
  "At each business's barrel price": "Prix du baril de chaque entreprise",
});

export const ATTRIBUTE_TRANSLATIONS: Record<string, string> = {
  ...SIMPLE_REQUEST_TRANSLATIONS,
  // The check before Send (docs/AI_REQUEST_CHECK.md §10): the photo shown next to a question.
  "The photo this question is about": "La photo dont parle la question",
  ...ADDRESS_ENTRY_TRANSLATIONS,
  ...TO_US_TRANSLATIONS,
  ...PAGE_VIDEO_TRANSLATIONS,
  "Example: show the label": "Exemple : montrez l’étiquette",
  "Your photo": "Votre photo",
  "Invite code": "Code d’invitation",
  // Laawol bills (billing-views.tsx).
  "Open this business's bill": "Ouvrir le montant dû de cette entreprise",
  "The records changed since this month was closed":
    "Les données ont changé depuis la clôture de ce mois",
  "What was wrong": "Ce qui n’allait pas",
  // People: the sign-in filter's label.
  "Filter by sign-in": "Filtrer par état de connexion",
  "Inventory service": "Service d’inventaire",
  "17 characters": "17 caractères",
  "VIN, owner, make": "VIN, propriétaire, marque",
  "Filter parked cars": "Filtrer les voitures garées",
  // Placeholder on the part-payment note.
  "e.g. first instalment": "p. ex. premier versement",
  "Add a photo by URL": "Ajouter une photo par URL",
  "Apt 4B": "App. 4B",
  "Choose quote request": "Choisir une demande de devis",
  "City, state or province, postal code":
    "Ville, État ou province, code postal",
  "Collapse navigation": "Réduire la navigation",
  "Copy payment link": "Copier le lien de paiement",
  "Copy tracking code": "Copier le code de suivi",
  "Booking progress": "Progression de la commande",
  "Example: BS-K7M4P2": "Exemple : BS-K7M4P2",
  "Customer name": "Nom du client",
  "Delivery status": "Statut de livraison",
  "Describe the parcel: what it is, how many, how it is packed.":
    "Décrivez le colis : ce que c’est, combien, comment il est emballé.",
  "Email address": "Adresse courriel",
  "what cover on a quote means":
    "ce que signifie la couverture sur un devis",
  "what the catch-all row does":
    "à quoi sert la ligne fourre-tout",
  "Leave blank if you are not sure": "Laissez vide si vous n’êtes pas sûr",
  "Note for the customer": "Note pour le client",
  "Explain missing documents, expiry issues, or why a document is not applicable.":
    "Expliquez les documents manquants, les problèmes d’expiration ou pourquoi un document est sans objet.",
  "Expand navigation": "Développer la navigation",
  "Explain what is included, timing assumptions, and any conditions.":
    "Expliquez ce qui est inclus, les hypothèses de délai et les éventuelles conditions.",
  "Filter business sections": "Filtrer les sections entreprise",
  "Filter services...": "Filtrer les services...",
  "Message the assistant": "Écrivez à l’assistant",
  "Message the assistant...": "Écrivez à l’assistant...",
  "No-show note (optional)": "Note d’absence (facultatif)",
  "Phone number": "Numéro de téléphone",
  Pin: "Épingler",
  "Search car, buyer, phone, status…":
    "Rechercher voiture, acheteur, téléphone, statut…",
  "Search customer, vehicle, or reference":
    "Rechercher un client, un véhicule ou une référence",
  "Search destinations…": "Rechercher des destinations…",
  "Search make, model, status…": "Rechercher marque, modèle, statut…",
  "Search route, vehicle, or reference":
    "Rechercher un itinéraire, un véhicule ou une référence",
  "Search tracking, owner, car, VIN…":
    "Rechercher suivi, propriétaire, voiture, VIN…",
  "Search tracking, sender, receiver, phone…":
    "Rechercher suivi, expéditeur, destinataire, téléphone…",
  "Search vehicle transport": "Rechercher un transport de véhicule",
  "Share access details, vehicle condition, or timing needs":
    "Indiquez les détails d’accès, l’état du véhicule ou vos besoins de calendrier",
  "Signed-in account": "Compte connecté",
  Unpin: "Désépingler",
  "Verification document summary": "Résumé des documents de vérification",
  "What is included, how long it takes":
    "Ce qui est inclus, le délai",
  "What your business is known for…":
    "Ce pour quoi votre entreprise est connue…",
  // Containers panel: placeholders, titles and aria-labels.
  "Filter by state": "Filtrer par état",
  "Filter by destination": "Filtrer par destination",
  "Search loaded cargo": "Rechercher dans le chargement",
  "Sailing 3 Oct, box 2": "Départ 3 oct., boîte 2",
  "e.g. tires, a generator": "p. ex. pneus, un groupe électrogène",
  "Move to another container": "Déplacer vers un autre conteneur",
  "Remove line": "Retirer la ligne",
  // Waiting packages: placeholders, titles and aria-labels.
  "Search waiting packages": "Rechercher dans les colis en attente",
  "Length (in)": "Longueur (po)",
  "Width (in)": "Largeur (po)",
  "Height (in)": "Hauteur (po)",
  "Price ($)": "Prix ($)",
  optional: "facultatif",
  "New packages open on this country": "Les nouveaux colis s’ouvrent sur ce pays",
  // Pieces on lines: aria-labels and placeholders.
  "What this piece is": "Ce qu’est ce colis",
  "e.g. a TV, a generator": "p. ex. une télé, un groupe électrogène",
  "e.g. clothes, shoes": "p. ex. vêtements, chaussures",
  "One piece fewer": "Un colis de moins",
  "One piece more": "Un colis de plus",
  // Check bank: the search under "Use for a sale" (placeholder and aria-label).
  "Customer, items or tracking code": "Client, articles ou code de suivi",
  "Search by customer, items or tracking code": "Rechercher par client, articles ou code de suivi",
  "name@example.com": "nom@exemple.com",
  "QR code of the receipt link": "QR code du lien du reçu",
  "Send receipt": "Envoyer le reçu",
  "How to send": "Comment l’envoyer",
};

// Several English strings share one French translation ("Annulé" is the
// French for both "Cancelled" and "Reverted"). The reverse map used to be a
// plain reduce, so whichever entry happened to be defined LAST won, and a
// cancelled order read "Reverted" in English. Every French value with more
// than one English source must name its English here; french-dom.test.ts fails
// on any new ambiguous pair that is not resolved in this table.
export const REVERSE_PREFERENCES: Record<string, string> = {
  // Calls through Laawol: the business's "Call back" and the customer's "Call again" are one French word.
  Rappeler: "Call back",
  "Message vocal envoyé": "Voice note sent",
  // The "Didn't send" box labels say in French what these older labels say.
  "Comment le destinataire le reçoit": "How the receiver gets it",
  "Ville d’arrivée": "Arrival city",
  "Pays d’arrivée": "Going to",
  "Nom de l’expéditeur": "Sender name",
  "Adresse de l’expéditeur": "Sender address",
  "Adresse du destinataire": "Receiver’s address",
  "Poids indiqué": "Weight given",
  "Choix de l’entreprise": "Asking which business",
  // Guinea -> USA's "ZIP code (optional)" says what the older address form's label says.
  "Code postal (facultatif)": "Postal code (optional)",
  // Support's button and the request messages' mic say the same in French.
  "Enregistrer un message vocal": "Record voice note",
  // "Ajouter un colis" also says "Add a package" (air, docs/PACKAGE_INSIDE.md).
  "Ajouter un colis": "Add a piece",
  "Je le dépose sur place": "I drop it off at the business",
  "Ajouter une photo": "Add a photo",
  // "I paid everything" (docs/TEAM_SETTLE.md) shares these with older copy.
  "Annuler": "Cancel",
  "Remboursé": "Refunded",
  "En attente de": "Waiting on",
  "Annuler le paiement": "Revert payment",
  "Ce paiement est introuvable.": "That payment could not be found.",
  "Annuler ce paiement ?": "Undo this payment?",
  // "Packages" (the Volume pages) and "Package" share "Colis".
  "Colis": "Package",
  // "Remove" and the loading lists' "Take off" share "Retirer".
  "Retirer": "Remove",
  "Suspendu": "Suspended",
  "Ajouter une destination": "Add destination",
  "Adresse exacte de collecte (facultatif)": "Exact pickup address (optional)",
  "Code postal": "Postal code",
  "Sélectionnez un État": "Select a state",
  "Sélectionnez un pays": "Select a country",
  "Collecte": "Pickup",
  "Prix convenu": "Agreed price",
  "Pays de destination": "Destination country",
  "Modifier": "Edit",
  "Mode d’expédition": "Shipping method",
  "Marque": "Make",
  "Modèle": "Model",
  "Année": "Year",
  "Rue, ville, État, code postal": "Street, city, state, postal code",
  "Envoi de la demande...": "Sending request...",
  "Entreprise approuvée": "Approved business",
  "Envoi en cours...": "Sending...",
  "Non vérifié": "Not verified",
  "Vérifier": "Verify",
  "Paiement annulé": "Payment cancelled",
  "En attente du paiement du solde": "Awaiting balance payment",
  "Annuler et rembourser": "Cancel & refund",
  "Annuler ce baril partagé ?": "Cancel this shared barrel?",
  "Choisir une entreprise": "Choose a business",
  "Modifications demandées": "Changes requested",
  "Terminé": "Completed",
  "Générer les recommandations": "Generate recommendations",
  "Titre": "Title",
  "Action requise": "Action required",
  "Voitures stationnées": "Parked cars",
  "Équipe": "Team",
  "État": "State",
  "Poids confirmé": "Weight confirmed",
  "Non renseigné": "Not provided",
  "Console Laawol Digital": "Laawol Digital Console",
  "Baril partagé": "Shared barrel",
  "Barils partagés": "Shared barrels",
  "Envoyé": "Sent",
  "Modifications requises": "Needs changes",
  "Ouvrir le document": "Open document",
  "Réservé": "Reserved",
  "Annulé": "Cancelled",
  "Fermer les paramètres du compte": "Close account settings",
  "Supprimé": "Deleted",
  "avis": "reviews",
  "En cours": "In progress",
  "Destinataire": "Receiver",
  "Partiellement rempli": "Partially filled",
  "Administrateur de plateforme": "Platform admin",
  "Nom du destinataire": "Receiver name",
  "Téléphone du destinataire": "Receiver's phone",
  "Frais plateforme": "Platform fee",
  "Ajouter une note": "Add a note",
  "Inviter une personne": "Invite a person",
  "Reçu par": "Received by",
  "Mode de paiement": "Payment method",
  "Encaissé": "Collected",
  "Ajouter un achat": "Add a purchase",
  "Facturé": "Billed",
  "Dû": "Due",
  "Indiquez le montant reçu.": "Enter the amount received.",
  "pour le mois": "for the month",
};

/** French values with more than one distinct English source, and those
 * sources in definition order. */
export function ambiguousReverseTranslations(
  ...dictionaries: Record<string, string>[]
): Array<[string, string[]]> {
  const sources = new Map<string, string[]>();
  for (const dictionary of dictionaries) {
    for (const [english, french] of Object.entries(dictionary)) {
      const list = sources.get(french) ?? [];
      if (!list.includes(english)) list.push(english);
      sources.set(french, list);
    }
  }
  return [...sources].filter(([, list]) => list.length > 1);
}

/** French -> English. An ambiguous French value takes its REVERSE_PREFERENCES
 * entry; anything else keeps its first definition, so the result never depends
 * on which block of this file was appended last. */
export function buildReverseDictionary(
  dictionaries: Record<string, string>[],
  preferences: Record<string, string> = REVERSE_PREFERENCES,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const dictionary of dictionaries) {
    for (const [english, french] of Object.entries(dictionary)) {
      if (!(french in result)) result[french] = english;
    }
  }
  for (const [french, english] of Object.entries(preferences)) {
    if (french in result) result[french] = english;
  }
  return result;
}

// Air packages (W1) - docs/AIR_PACKAGES.md: air shipments on the Containers
// step, the proof on a package (photos, what is inside, weight, declared
// value), the three ticks, the sender's problem flag and the customs list.
// Appended last so the parallel delivery/settings work (W2) merges cleanly.
Object.assign(TEXT_TRANSLATIONS, {
  // The container form and detail, when it flies.
  "Shipment": "Envoi",
  "New shipment": "Nouvel envoi",
  "Edit shipment": "Modifier l’envoi",
  "Start shipment": "Créer l’envoi",
  "Shipment started.": "Envoi créé.",
  "Shipment deleted.": "Envoi supprimé.",
  "This shipment has no lines.": "Cet envoi n’a aucune ligne.",
  "How it travels": "Par mer ou par avion",
  "Air waybill": "Lettre de transport aérien",
  "Airline": "Compagnie aérienne",
  "By air": "Par avion",
  "Departed": "Date de départ",
  "Give it a working name now; the air waybill can come later.":
    "Donnez-lui un nom provisoire ; la lettre de transport aérien pourra venir plus tard.",
  "Name, waybill, airline, reference and destination stay editable until it departs.":
    "Nom, LTA, compagnie, référence et destination restent modifiables jusqu’au départ.",
  "Optional once there is an air waybill or booking number.":
    "Facultatif dès qu’il y a une lettre de transport aérien ou un numéro de réservation.",
  "Letters, digits and dashes, 6 to 20 of them, from the airline's waybill.":
    "Lettres, chiffres et tirets, de 6 à 20, d’après la LTA de la compagnie.",
  "An air waybill is 6 to 20 letters, digits or dashes, like 176-12345678.":
    "Une lettre de transport aérien compte 6 à 20 lettres, chiffres ou tirets, comme 176-12345678.",
  // The customs list.
  "Customs list": "Liste douanière",
  "The customs list is not ready yet. Try again in a moment.":
    "La liste douanière n’est pas encore prête. Réessayez dans un instant.",
  // The proof editor.
  "At least one photo of the package is required.":
    "Au moins une photo du colis est obligatoire.",
  "Optional. Up to 5 photos of the package as dropped off.":
    "Facultatif. Jusqu’à 5 photos du colis tel que déposé.",
  "Add photo": "Ajouter une photo",
  "Photo of the package": "Photo du colis déposé",
  "What's inside": "Contenu",
  "Optional. The sender confirms this list and customs read it.":
    "Facultatif. L’expéditeur confirme cette liste et la douane la lit.",
  "Item": "Article",
  "Qty": "Qté",
  "Serial / IMEI": "Série / IMEI",
  "Remove item": "Retirer l’article",
  "Add item": "Nouvel article",
  "Weight (lb)": "Poids (lb)",
  "Declared value ($)": "Valeur déclarée ($)",
  "Whole dollars. Never printed on the label.":
    "Dollars entiers. Jamais imprimé sur l’étiquette.",
  "That file is not a photo.": "Ce fichier n’est pas une photo.",
  "That photo could not be read.": "Cette photo n’a pas pu être lue.",
  "That photo is too large.": "Cette photo est trop lourde.",
  "Sign in again to add photos.": "Reconnectez-vous pour ajouter des photos.",
  "Wait for the photos to finish uploading.":
    "Attendez la fin de l’envoi des photos.",
  // The server's proof refusals (package_proof.REFUSAL).
  "Add at least one photo of the package.": "Ajoutez au moins une photo du colis.",
  "Check the item list: a name up to 60 characters, a quantity from 1 to 99, and an optional serial number.":
    "Vérifiez la liste des articles : un nom de 60 caractères au plus, une quantité de 1 à 99 et un numéro de série facultatif.",
  "Enter a weight between 0.1 and 2000 lb.": "Saisissez un poids entre 0,1 et 2000 lb.",
  "Enter a declared value of $0 or more.": "Saisissez une valeur déclarée de 0 $ ou plus.",
  // The ticks, the problem flag and the Missing proof filter.
  "Proof": "Preuves",
  "Missing proof": "Preuves manquantes",
  "All": "Tous",
  "Every waiting package has its proof.": "Chaque colis en attente a ses preuves.",
  "Sender reported a problem": "L’expéditeur a signalé un problème",
  "The sender tapped Something's wrong on the confirmation message. Loading this package warns but never blocks.":
    "L’expéditeur a appuyé sur Something's wrong dans le message de confirmation. Le chargement de ce colis avertit mais ne bloque jamais.",
  // The staff view's proof section.
  "No drop-off photo.": "Aucune photo de dépôt.",
  "Not listed": "Non renseigné",
  "Not weighed": "Non pesé",
  "Declared value": "Valeur déclarée",
  "Not declared": "Non déclarée",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Flight Friday 7 Nov": "Vol du vendredi 7 nov.",
  "e.g. 176-12345678": "ex. 176-12345678",
  "e.g. iPhone 13": "ex. iPhone 13",
});

// Parking month end: the whole-month estimate of the current month.
Object.assign(TEXT_TRANSLATIONS, {
  "So far": "Jusqu’à aujourd’hui",
  "Whole month (estimate)": "Mois entier (estimation)",
  "estimate, whole month": "estimation, mois entier",
  "Estimate for the whole month: cars still parked are counted to the month's last day, at their daily rate. Nothing is saved, and payments are recorded on the real bill.":
    "Estimation pour le mois entier : les voitures encore garées sont comptées jusqu’au dernier jour du mois, à leur tarif journalier. Rien n’est enregistré, et les paiements se notent sur la vraie facture.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Count up to": "Compter jusqu’à",
});

// Staff expenses come off their parking bill (docs/STAFF_EXPENSE_CREDIT.md):
// month end's lines and "Business owes", Paid back, the People page's
// Parking bill link, Today's titles and the server's refusals.
Object.assign(TEXT_TRANSLATIONS, {
  "Staff expenses are not taken off these bills: your account cannot see the lot's expenses.":
    "Les dépenses du personnel ne sont pas déduites de ces factures : votre compte ne voit pas les dépenses du parc.",
  "Less staff expenses": "Dépenses du personnel déduites",
  "off staff parking bills": "des factures de parking du personnel",
  "Less expenses": "Dépenses déduites",
  "paid for the lot in earlier months": "payées pour le parc les mois précédents",
  "paid for the lot": "payées pour le parc",
  "expenses this month": "dépenses ce mois-ci",
  "expense this month": "dépense ce mois-ci",
  "before expenses": "avant les dépenses",
  "Less expenses — covered by the staff member's lot expenses, not recorded":
    "Dépenses déduites — couvertes par les dépenses du parc de l’employé, non enregistrées",
  "Business owes": "L’entreprise doit",
  "Lot expenses staff paid out of their own pocket, still owed after their parking bill.":
    "Dépenses du parc payées par le personnel de sa poche, encore dues après sa facture de parking.",
  "The business owes its staff nothing for this month.": "L’entreprise ne doit rien à son personnel pour ce mois.",
  "Parking bill": "Facture de parking",
  "No parking bill this month": "Pas de facture de parking ce mois-ci",
  "no parking bill this month": "pas de facture de parking ce mois-ci",
  "No parking bill": "Pas de facture de parking",
  "credit bigger than the bill": "crédit supérieur à la facture",
  "owed": "dû",
  "Paid back in": "Remboursé en",
  "Paid back on": "Remboursé le",
  "Paid back": "Rembourser",
  "Record paid back": "Enregistrer le remboursement",
  "given by": "donné par",
  "Given by": "Donné par",
  "Who gave the money?": "Qui a donné l’argent ?",
  "How it was given": "Comment il a été donné",
  "Amount ($)": "Montant ($)",
  "Record the money the business gave back for lot expenses. It lowers what the business owes; a mistake is voided, never deleted.":
    "Enregistrez l’argent rendu par l’entreprise pour les dépenses du parc. Il réduit ce que l’entreprise doit ; une erreur est invalidée, jamais supprimée.",
  "At most": "Au plus",
  "what the business owes on this report.": "ce que l’entreprise doit sur ce rapport.",
  "Void this paid-back record?": "Invalider ce remboursement ?",
  "The business will owe this amount again. The record stays in the history, marked void.":
    "L’entreprise devra de nouveau ce montant. L’enregistrement reste dans l’historique, marqué invalidé.",
  "Paid-back record voided.": "Remboursement invalidé.",
  "paid back to": "remboursés à",
  "Recorded": "Enregistré",
  "your team member": "votre employé",
  "Say who gave the money.": "Indiquez qui a donné l’argent.",
  // The People page: each person's parking bill.
  "Not linked": "Non liée",
  "Lot expenses this person pays come off this bill at month end.":
    "Les dépenses du parc payées par cette personne sont déduites de cette facture en fin de mois.",
  "Link": "Lier",
  "Unlink": "Délier",
  "Link a parking bill": "Lier une facture de parking",
  "Choose the parking customer whose monthly bill this person pays. Their lot expenses come off that bill; whatever is left, the business owes them.":
    "Choisissez le client du parking dont cette personne paie la facture mensuelle. Ses dépenses du parc y sont déduites ; le reste, l’entreprise le lui doit.",
  "Find a customer": "Trouver un client",
  "The parked cars could not be loaded.": "Les voitures garées n’ont pas pu être chargées.",
  "No parking customer matches.": "Aucun client du parking ne correspond.",
  "No car was parked in the last twelve months.": "Aucune voiture n’a été garée ces douze derniers mois.",
  "Suggested": "Suggérés",
  "Everyone else": "Tous les autres",
  "parked cars": "voitures garées",
  "parked car": "voiture garée",
  "Linked": "Liée",
  "Likely match": "Correspondance probable",
  "Parking bill linked": "Facture de parking liée",
  "Parking bill unlinked": "Facture de parking déliée",
  // Today's titles for these ledger changes.
  "Staff paid back for expenses": "Personnel remboursé de ses dépenses",
  "Staff payback voided": "Remboursement du personnel invalidé",
  // The server's refusals (staff-expense-console.ts STAFF_CREDIT_REFUSAL_COPY).
  "That person is no longer on this business's team.": "Cette personne ne fait plus partie de l’équipe de cette entreprise.",
  "That is more than the business owes this person.": "C’est plus que ce que l’entreprise doit à cette personne.",
  "That paid-back record no longer exists.": "Ce remboursement n’existe plus.",
  "That paid-back record was already voided.": "Ce remboursement a déjà été invalidé.",
  "Choose how the money was given.": "Choisissez comment l’argent a été donné.",
  "Choose the day it was paid back, today or earlier.": "Choisissez le jour du remboursement, aujourd’hui ou avant.",
  "Only the business owner can link a parking bill.": "Seul le propriétaire de l’entreprise peut lier une facture de parking.",
  "Choose the parking customer to link.": "Choisissez le client du parking à lier.",
  "This console is out of date. Reload the page and try again.": "Cette console n’est plus à jour. Rechargez la page et réessayez.",
  "It did not save. Check your connection and try again.": "Rien n’a été enregistré. Vérifiez votre connexion et réessayez.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Void this paid-back record": "Invalider ce remboursement",
  "Amount paid back": "Montant remboursé",
  "Find a parking customer": "Trouver un client du parking",
  "Name or phone": "Nom ou téléphone",
});

// Voiding a parked car or a whole expense line (void-record.tsx): the record
// stays, struck through, and drops out of the totals. The reason and the
// name in "Voided · reason · by · date" are user data, never translated.
Object.assign(TEXT_TRANSLATIONS, {
  "Void this car": "Invalider cette voiture",
  "Void this car — it stays on the record (struck through) and drops out of the totals; it is never deleted. Other staff see who voided it and why.":
    "Invalider cette voiture — elle reste dans le registre (barrée) et sort des totaux ; elle n’est jamais supprimée. Les autres membres voient qui l’a invalidée et pourquoi.",
  "Void car": "Invalider la voiture",
  "Car voided.": "Voiture invalidée.",
  "The car could not be voided.": "La voiture n’a pas pu être invalidée.",
  "This car was voided and can no longer be changed.":
    "Cette voiture a été invalidée et ne peut plus être modifiée.",
  "Void this line": "Invalider cette ligne",
  "Void this line — it stays on the record (struck through) and drops out of every month's totals. It is never deleted.":
    "Invalider cette ligne — elle reste dans le registre (barrée) et sort des totaux de chaque mois. Elle n’est jamais supprimée.",
  "Void line": "Invalider la ligne",
  "Void this line's purchases first.":
    "Invalidez d’abord les achats de cette ligne.",
  "Already voided.": "Déjà invalidé.",
  "Voided.": "Invalidé.",
  // "Stop after this month" on an expense line. The sentences that carry a
  // month are built in the page's language (lot-ledger.ts).
  "Stop this line": "Arrêter cette ligne",
  "Stop after this month": "Arrêter après ce mois",
  "Resume": "Remettre en route",
  "Line stopped.": "Ligne arrêtée.",
  "Line resumed.": "Ligne reprise.",
  "The line could not be stopped.": "La ligne n’a pas pu être arrêtée.",
  "The line could not be resumed.": "La ligne n’a pas pu être reprise.",
  "Pick a valid month.": "Choisissez un mois valide.",
  "This line has purchases after that month.":
    "Cette ligne a des achats après ce mois.",
  // "Paid by" on a lot expense: the business, or a person from a month on
  // (EXPENSE_PAID_BY.md). The card's "Paid by Yao since Oct 2026" is built in
  // the page's language (lot-ledger.ts).
  "The business": "L’entreprise",
  "Starting": "À partir de",
  "Each month from then on counts as paid by this person (it comes off what they owe). Months before keep who paid them.":
    "À partir de ce mois, chaque mois compte comme payé par cette personne (cela vient en déduction de ce qu’elle doit). Les mois précédents gardent la personne qui les a payés.",
  "Only a monthly line has someone who pays it each month.":
    "Seule une ligne mensuelle a quelqu’un qui la paie chaque mois.",
  "Pick someone on the team, or the business.":
    "Choisissez quelqu’un de l’équipe, ou l’entreprise.",
  "Pick a month from when this line started.":
    "Choisissez un mois à partir du début de cette ligne.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Void this car": "Invalider cette voiture",
  "Void this line": "Invalider cette ligne",
  "Stop after this month": "Arrêter après ce mois",
  "Resume this line": "Remettre cette ligne en route",
  "e.g. entered twice, wrong amount": "ex. saisi deux fois, mauvais montant",
});

// A staff member's bill lists the earlier months' part of the expenses that
// came off it, so the lines add up to "Less expenses".
Object.assign(TEXT_TRANSLATIONS, {
  "Expenses from earlier months": "Dépenses des mois précédents",
});

// Parking customers on WhatsApp (docs/PARKING_WHATSAPP.md §3): the switch in
// the parking settings, the welcome to current customers, a car's WhatsApp
// messages, and the money block + app offer on the Track page. The sentences
// that carry a number or a date are built in the page's language
// (parking-whatsapp.ts, guest-tracking.ts).
Object.assign(TEXT_TRANSLATIONS, {
  "Send WhatsApp messages to parking customers":
    "Envoyer des messages WhatsApp aux clients du stationnement",
  "The owner of a car hears from you on WhatsApp when it is parked and gets a receipt for every payment. Nothing is sent while this is off.":
    "Le propriétaire d’une voiture reçoit un message WhatsApp de votre part quand elle est garée, et un reçu pour chaque paiement. Rien n’est envoyé tant que ceci est désactivé.",
  "Only the business owner can change this.":
    "Seul le propriétaire de l’entreprise peut modifier ceci.",
  "Saved.": "Enregistré.",
  "Send welcome to current customers":
    "Envoyer le message de bienvenue aux clients actuels",
  "Each phone number gets one WhatsApp message that lists its cars, with a link to follow them. Numbers that were already welcomed are not selected.":
    "Chaque numéro de téléphone reçoit un seul message WhatsApp qui liste ses voitures, avec un lien pour les suivre. Les numéros déjà accueillis ne sont pas sélectionnés.",
  "Loading customers…": "Chargement des clients…",
  "No customer is parked in the lot right now.":
    "Aucun client n’a de voiture dans le parking pour le moment.",
  "Already welcomed": "Déjà accueilli",
  "Select all": "Tout sélectionner",
  "Select none": "Tout désélectionner",
  "Turn on WhatsApp messages for parking customers first.":
    "Activez d’abord les messages WhatsApp pour les clients du stationnement.",
  "Only the business owner can send the welcome.":
    "Seul le propriétaire de l’entreprise peut envoyer le message de bienvenue.",
  "That did not work. Try again.": "Cela n’a pas fonctionné. Réessayez.",
  "WhatsApp messages": "Messages WhatsApp",
  "No WhatsApp message has been sent for this car.":
    "Aucun message WhatsApp n’a été envoyé pour cette voiture.",
  "Loading messages…": "Chargement des messages…",
  "The messages could not be loaded.": "Les messages n’ont pas pu être chargés.",
  "Car parked message": "Message de voiture garée",
  "Payment receipt": "Reçu de paiement",
  "Welcome message": "Message de bienvenue",
  "Waiting to be sent": "En attente d’envoi",
  "Not sent": "Non envoyé",
  "Paused: the customer asked to stop":
    "En pause : le client a demandé l’arrêt",
  "Skipped": "Ignoré",
  "Parking balance": "Solde du stationnement",
  "Balance owed now": "Solde dû maintenant",
  "Parked since": "Garée depuis",
  "Left on": "Partie le",
  "Days so far": "Jours jusqu’à présent",
  "Days parked": "Jours de stationnement",
  "Amount so far": "Montant jusqu’à présent",
  "See your car, what you owe and every receipt in the app. Sign in with your WhatsApp number.":
    "Voyez votre voiture, ce que vous devez et chaque reçu dans l’application. Connectez-vous avec votre numéro WhatsApp.",
  "For your privacy, only the booking status and the parking balance are shown here.":
    "Pour votre confidentialité, seuls le statut de la réservation et le solde du stationnement sont affichés ici.",
});

// "Send on WhatsApp" on a parked car, its refusals, the car-left message kind
// and the note after a corrected number (docs/PARKING_LEFT_WHATSAPP.md §2-§4).
// The status line with its date is built in the page's language
// (parking-whatsapp-send.ts).
Object.assign(TEXT_TRANSLATIONS, {
  "Send on WhatsApp": "Envoyer sur WhatsApp",
  "Sent on WhatsApp.": "Envoyé sur WhatsApp.",
  "Not delivered. Check the number.": "Non distribué. Vérifiez le numéro.",
  "This customer asked to stop WhatsApp messages.":
    "Ce client a demandé l’arrêt des messages WhatsApp.",
  "Saved. The last message will be resent to the new number.":
    "Enregistré. Le dernier message sera renvoyé au nouveau numéro.",
  "This car's customer can't be messaged (a team member's car, a voided car, or an online booking).":
    "Le client de cette voiture ne peut pas être contacté (voiture d’un membre de l’équipe, voiture annulée ou réservation en ligne).",
  "Add the customer's WhatsApp number first.":
    "Ajoutez d’abord le numéro WhatsApp du client.",
  "Add the country code to the number.":
    "Ajoutez l’indicatif du pays au numéro.",
  "This car's message was sent 5 times today. Try again tomorrow.":
    "Le message de cette voiture a été envoyé 5 fois aujourd’hui. Réessayez demain.",
  "Car left message": "Message de sortie de voiture",
  "Nothing changed.": "Rien n’a changé.",
  "A team member's car takes its name and number from the team member.":
    "La voiture d’un membre de l’équipe prend le nom et le numéro de ce membre.",
  "Only cars the business recorded can be changed here.":
    "Seules les voitures enregistrées par l’entreprise peuvent être modifiées ici.",
  "This car was voided.": "Cette voiture a été annulée.",
  "This car is paid. You can only correct the customer's name, phone and email.":
    "Cette voiture est payée. Vous pouvez seulement corriger le nom, le téléphone et l’e-mail du client.",
  "Edit contact": "Modifier le contact",
});

// "Ships by: Sea · Air" on the package forms (ships-by.tsx), the Air/Sea
// filter of the Waiting list and the refusals when a package goes the wrong
// way (docs/AIR_PACKAGES.md §7). "Sea" and "Air" reuse the freight words.
Object.assign(TEXT_TRANSLATIONS, {
  "Ships by": "Expédié par",
  "No waiting package ships that way.": "Aucun colis en attente n’est expédié de cette façon.",
  "This package is marked to go by sea; this is a flight. Change the package's Ships by first.":
    "Ce colis est prévu par bateau ; ceci est un envoi par avion. Modifiez d’abord « Expédié par » du colis.",
  "This package is marked to go by air; this is a sea container. Change the package's Ships by first.":
    "Ce colis est prévu par avion ; ceci est un conteneur maritime. Modifiez d’abord « Expédié par » du colis.",
  "This package is on a container already, so it goes the way that one goes. Take it off first to change Ships by.":
    "Ce colis est déjà sur un conteneur : il voyage comme lui. Retirez-le d’abord pour changer « Expédié par ».",
  "Choose how the package ships: sea or air.": "Choisissez comment le colis est expédié : par bateau ou par avion.",
});
Object.assign(TEXT_TRANSLATIONS, {
  // Said, not asked, on the register form of an air-only business.
  "Ships by air": "Expédié par avion",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Ships by": "Expédié par",
  "Ships by air": "Expédié par avion",
  "Customers are told to ask at your business phone number.":
    "Les clients sont invités à demander au numéro de téléphone de votre entreprise.",
  "Filter by how packages ship": "Filtrer selon le mode d’expédition",
});

// The big SEA / AIR label on every request a business sees
// (docs/REQUEST_REMINDERS.md §3, ShipModeLabel in ships-by.tsx).
Object.assign(TEXT_TRANSLATIONS, {
  "SEA": "MER",
  "AIR": "AVION",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Travels by sea": "Voyage par bateau",
  "Travels by air": "Voyage par avion",
});

// Staff balances (docs/STAFF_BALANCES.md): Money -> Staff balances, the
// hand-overs between people, the Business account and its refusals.
Object.assign(TEXT_TRANSLATIONS, {
  "Staff balances": "Soldes du personnel",
  "Who holds or owes what": "Qui détient ou doit quoi",
  "Hand over money": "Remettre de l’argent",
  "Opening amount": "Montant d’ouverture",
  "What counts as the business's money": "Ce qui compte comme l’argent de l’entreprise",
  "Lot jobs": "Travaux du parc",
  "Packages and containers": "Colis et conteneurs",
  "Shop sales": "Ventes de la boutique",
  "Untick money that belongs to the person who took it, like their own car sales.": "Décochez l’argent qui appartient à la personne qui l’a reçu, comme ses propres ventes de voitures.",
  "The business owner chooses what counts.": "Le propriétaire de l’entreprise choisit ce qui compte.",
  "Saved. The balances now count only what is ticked.": "Enregistré. Les soldes ne comptent plus que ce qui est coché.",
  "Only the business owner can choose what counts as the business's money.": "Seul le propriétaire de l’entreprise peut choisir ce qui compte comme l’argent de l’entreprise.",
  "Choose what counts as the business's money.": "Choisissez ce qui compte comme l’argent de l’entreprise.",
  "Loading the balances…": "Chargement des soldes…",
  "The balances could not be loaded.": "Les soldes n’ont pas pu être chargés.",
  "Loading the balances is taking too long. Try again.":
    "Le chargement des soldes prend trop de temps. Réessayez.",
  "Who is holding the business's money, who owes it and who it owes. Everyone on the team sees every balance.":
    "Qui détient l’argent de l’entreprise, qui lui en doit et à qui elle en doit. Toute l’équipe voit tous les soldes.",
  "Held by the team": "Détenu par l’équipe",
  "Team owes the business": "L’équipe doit à l’entreprise",
  "The business owes the team": "L’entreprise doit à l’équipe",
  "Money handed to you. Confirm it once you have it.":
    "De l’argent qui vous a été remis. Confirmez-le dès que vous l’avez reçu.",
  "Money handed to you to confirm": "Argent qui vous a été remis, à confirmer",
  "Balances": "Soldes",
  "No team members to show yet.": "Aucun membre de l’équipe à afficher pour le moment.",
  "Person": "Personne",
  "Money held": "Argent détenu",
  "Expenses owed to them": "Dépenses qui leur sont dues",
  "Waiting for you to confirm": "En attente de votre confirmation",
  "Owes the business": "Doit à l’entreprise",
  "The business owes them": "L’entreprise lui doit",
  "Settled up": "À jour",
  "Business account": "Compte de l’entreprise",
  "Business account (Zelle, transfer, card)": "Compte de l’entreprise (Zelle, virement, carte)",
  "Business account (the owner confirms)": "Compte de l’entreprise (le propriétaire confirme)",
  "Me (I hold the money)": "Moi (je garde l’argent)",
  "Zelle, transfer and card payments, and money handed to the business":
    "Paiements Zelle, par virement et par carte, et argent remis à l’entreprise",
  "Received so far": "Reçu jusqu’à présent",
  "Waiting to be confirmed": "À confirmer",
  "Hand-overs": "Remises d’argent",
  "No hand-over has been recorded yet.": "Aucune remise d’argent n’a encore été enregistrée.",
  "Waiting for confirmation": "En attente de confirmation",
  "Bank deposit": "Dépôt bancaire",
  "Breakdown": "Détail des calculs",
  "Payments collected": "Paiements encaissés",
  "Handed over (confirmed)": "Remis (confirmé)",
  "Received from others (confirmed)": "Reçu d’autres personnes (confirmé)",
  "Money held now": "Argent détenu actuellement",
  "Collected by method": "Encaissé par mode de paiement",
  "Nothing collected yet.": "Rien n’a encore été encaissé.",
  "Handed over, waiting for the receiver": "Remis, en attente du destinataire",
  "Handed to them, waiting for their confirmation":
    "Remis à cette personne, en attente de sa confirmation",
  "Expenses they paid for the lot": "Dépenses payées par cette personne pour le parc",
  "Used for their own parking": "Utilisé pour son parking",
  "Bills paid": "Factures payées",
  "Own parking": "Son parking",
  "Handed over": "Remis",
  "That month": "Ce mois",
  "Running total": "Total cumulé",
  "Owes": "Doit",
  "collected": "encaissé le",
  "monthly": "mensuel",
  "Handed to": "Remis à",
  "Received from": "Reçu de",
  "Paid back to them": "Remboursé à cette personne",
  "Nothing recorded this month.": "Rien d’enregistré ce mois-ci.",
  "Money counts in the month its bill was for. A positive total is what they owe the business.":
    "L’argent compte dans le mois de la facture concernée. Un total positif est ce que la personne doit à l’entreprise.",
  "Net is the money held plus the parking bill, minus what the business owes for expenses.":
    "Le net est l’argent détenu plus la facture de parking, moins ce que l’entreprise doit pour les dépenses.",
  "You are the one giving the money.": "C’est vous qui remettez l’argent.",
  "Give to": "Remettre à",
  "Choose who receives it": "Choisissez qui le reçoit",
  "How it was handed over": "Comment il a été remis",
  "Photo of the slip or screenshot (optional)": "Photo du reçu ou capture d’écran (facultatif)",
  "The person you choose must confirm they received it. Until then your balance does not change.":
    "La personne choisie doit confirmer qu’elle l’a reçu. D’ici là, votre solde ne change pas.",
  "Record hand-over": "Enregistrer la remise",
  "Money already handed to the business before Staff balances existed.":
    "Argent déjà remis à l’entreprise avant les soldes du personnel.",
  "Choose a team member": "Choisissez un membre de l’équipe",
  "It is recorded and confirmed right away, and lowers what this person is holding by the amount.":
    "Il est enregistré et confirmé tout de suite, et réduit de ce montant ce que cette personne détient.",
  "Record opening amount": "Enregistrer le montant d’ouverture",
  "Decline this hand-over?": "Refuser cette remise ?",
  "The giver keeps the money on their balance. You can leave a note to tell them why.":
    "La personne qui l’a remis le garde sur son solde. Vous pouvez laisser une note pour lui expliquer pourquoi.",
  "Note (optional)": "Note (facultative)",
  "Decline hand-over": "Refuser la remise",
  "Void this hand-over?": "Invalider cette remise ?",
  "It stays in the history, marked void, and no balance changes because of it.":
    "Elle reste dans l’historique, marquée invalidée, et aucun solde ne change à cause d’elle.",
  "Reason (optional)": "Motif (facultatif)",
  "Void hand-over": "Invalider la remise",
  "Hand-over confirmed.": "Remise confirmée.",
  "Hand-over declined.": "Remise refusée.",
  "Hand-over recorded. It waits for the receiver to confirm.":
    "Remise enregistrée. Elle attend la confirmation du destinataire.",
  "Opening amount recorded.": "Montant d’ouverture enregistré.",
  "Hand-over voided.": "Remise invalidée.",
  "Choose the team member.": "Choisissez le membre de l’équipe.",
  "You cannot hand money to yourself.": "Vous ne pouvez pas vous remettre de l’argent à vous-même.",
  "Choose how the money was handed over.": "Choisissez comment l’argent a été remis.",
  "Choose who is receiving the money: a team member or the Business account.":
    "Choisissez qui reçoit l’argent : un membre de l’équipe ou le compte de l’entreprise.",
  "Only the person this money was handed to can confirm or decline it. For the Business account, that is the business owner.":
    "Seule la personne à qui cet argent a été remis peut le confirmer ou le refuser. Pour le compte de l’entreprise, c’est le propriétaire.",
  "This hand-over was already answered or voided. Refresh the page.":
    "Cette remise a déjà reçu une réponse ou a été invalidée. Actualisez la page.",
  "Only the business owner can set an opening amount.":
    "Seul le propriétaire de l’entreprise peut définir un montant d’ouverture.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Void this hand-over": "Invalider cette remise",
  "Photo of the hand-over slip": "Photo du reçu de la remise",
});

Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Pay at the office, or Zelle …": "Payez au bureau, ou Zelle …",
  "Send invoices": "Envoyer les factures",
});
// Monthly parking invoices on WhatsApp (docs/PARKING_INVOICES.md §3).
Object.assign(TEXT_TRANSLATIONS, {
  "Payment instructions": "Instructions de paiement",
  "Shown on monthly invoices, e.g. Pay at the office, or Zelle 347-555-0100 (Your business name).":
    "Affichées sur les factures mensuelles, par exemple : Payez au bureau, ou Zelle 347-555-0100 (Nom de votre entreprise).",
  "Save instructions": "Enregistrer les instructions",
  "Send invoices": "Envoyer les factures",
  "Each customer gets one WhatsApp invoice with a PDF that covers all of their cars. A team member gets a statement instead: the same bill, less the expenses they paid for the lot, plus the cash they hold for the business. Look through the list, then send. If nobody has sent them by the 3rd, they go out automatically.":
    "Chaque client reçoit une facture WhatsApp avec un PDF qui couvre toutes ses voitures. Un membre de l’équipe reçoit un relevé à la place : la même facture, moins les dépenses qu’il a payées pour le parc, plus l’argent qu’il garde pour l’entreprise. Parcourez la liste, puis envoyez. Si personne ne les a envoyées d’ici le 3, elles partent automatiquement.",
  "Loading invoices…": "Chargement des factures…",
  "No customer needs an invoice for this month.": "Aucun client n’a besoin d’une facture pour ce mois.",
  "Not prepared yet. The list shows who would get an invoice.":
    "Pas encore préparé. La liste montre qui recevrait une facture.",
  "Sending is in progress. Refresh in a minute to see the result.":
    "L’envoi est en cours. Actualisez dans une minute pour voir le résultat.",
  "Already sent": "Déjà envoyée",
  "Still parked": "Toujours garée",
  "Refresh": "Actualiser",
  "Send these invoices now? Customers get them on WhatsApp right away and this cannot be undone.":
    "Envoyer ces factures maintenant ? Les clients les reçoivent tout de suite sur WhatsApp et c’est irréversible.",
  "Yes, send": "Oui, envoyer",
  "The send stopped to stay within its time limit. Send again to finish the rest.":
    "L’envoi s’est arrêté pour respecter sa limite de temps. Envoyez de nouveau pour terminer le reste.",
  "Monthly invoice": "Facture mensuelle",
  "Only the business owner can send invoices.": "Seul le propriétaire de l’entreprise peut envoyer les factures.",
  "Invoices can only be sent for the month that just ended.":
    "Les factures ne peuvent être envoyées que pour le mois qui vient de se terminer.",
  "Payment instructions can be at most 300 characters.":
    "Les instructions de paiement ne peuvent pas dépasser 300 caractères.",
});

// Staff statements (docs/PARKING_INVOICES.md §6): a team member's Month end
// card and WhatsApp statement carry the same numbers.
Object.assign(TEXT_TRANSLATIONS, {
  "Statement": "Relevé",
  "Owes the business": "Doit à l’entreprise",
  "The business owes them": "L’entreprise leur doit",
  "Settled": "Réglé",
  "parking and jobs": "stationnement et travaux",
  "expenses": "dépenses",
  "cash held": "argent détenu",
  "Cash held for the business": "Argent détenu pour l’entreprise",
  "money they took in for the business by the end of the month and have not handed over since":
    "argent qu’ils ont encaissé pour l’entreprise avant la fin du mois et qu’ils n’ont pas remis depuis",
  "Included in the statement of": "Inclus dans le relevé de",
  "Checking the cash team members hold…": "Vérification de l’argent détenu par les membres de l’équipe…",
  "The cash team members hold could not be checked, so their bills show without it.":
    "L’argent détenu par les membres de l’équipe n’a pas pu être vérifié ; leurs factures s’affichent sans lui.",
  "Not sent: no number to reach": "Non envoyé : aucun numéro joignable",
  "no phone number": "aucun numéro de téléphone",
  "number needs a country code": "le numéro doit avoir un indicatif de pays",
  "same number as another recipient": "même numéro qu’un autre destinataire",
});

// Month end's "Business owes" counting the cash staff hold (owner, 2026-10-30).
Object.assign(TEXT_TRANSLATIONS, {
  "Lot expenses staff paid out of their own pocket, after their parking bill and the business money they hold.":
    "Dépenses du parking payées par l’équipe de sa poche, après sa facture de parking et l’argent de l’entreprise qu’elle détient.",
  "holds for the business": "détient pour l’entreprise",
  "Expenses owed": "Dépenses dues",
  "Holding": "Détient",
  "Staff hold": "L’équipe détient",
  "Cash held is as of today, from Staff balances.": "L’argent détenu est celui d’aujourd’hui, d’après Soldes du personnel.",
  "Checking the cash staff hold…": "Vérification de l’argent détenu par l’équipe…",
  "The cash staff hold could not be checked; showing expenses only.":
    "L’argent détenu par l’équipe n’a pas pu être vérifié ; seules les dépenses sont affichées.",
});

// Part of a month bill paid at once (docs/PARKING_BILL_PAYMENTS.md): Record
// a payment on the Month end card, the payments listed on it, Undo, and the
// server's refusals (parking-bill-payment.ts BILL_PAYMENT_MESSAGES). Money,
// names and dates sit in their own elements, so the sentences are split
// around them.
Object.assign(TEXT_TRANSLATIONS, {
  "Payments recorded on bills could not be loaded.":
    "Les paiements enregistrés sur les factures n’ont pas pu être chargés.",
  "Payments on this bill": "Paiements sur cette facture",
  "Undone": "Annulé",
  "Covered:": "Couvert :",
  "received by": "reçu par",
  "Undo payment": "Annuler ce paiement",
  "Undo this payment?": "Annuler ce paiement ?",
  "It comes off every car and job it paid.": "Il est retiré de chaque voiture et de chaque tâche qu’il a payées.",
  "Payment recorded": "Paiement enregistré",
  "Payment undone.": "Le paiement a été annulé.",
  "Left on the bill:": "Reste sur la facture :",
  "Receipt sent on WhatsApp.": "Reçu envoyé sur WhatsApp.",
  "The WhatsApp receipt could not be sent.": "Le reçu WhatsApp n’a pas pu être envoyé.",
  "It pays the oldest charges first, and is kept as one payment you can undo.":
    "Il paie d’abord les frais les plus anciens, et reste un seul paiement que vous pouvez annuler.",
  "Most you can record:": "Maximum à enregistrer :",
  "Type the amount received to see what it pays off.": "Saisissez le montant reçu pour voir ce qu’il paie.",
  "Pays off:": "Paie :",
  // The server's refusals.
  "That is more than this bill owes": "C’est plus que ce que cette facture doit",
  "Record what is owed and give the rest back.": "Enregistrez ce qui est dû et rendez le reste.",
  "That is more than this bill owes. Record what is owed and give the rest back.":
    "C’est plus que ce que cette facture doit. Enregistrez ce qui est dû et rendez le reste.",
  "Nothing on this bill can be paid here.": "Rien sur cette facture ne peut être payé ici.",
  "This customer has no bill for this month.": "Ce client n’a pas de facture pour ce mois.",
  "The bill changed while you were on it. Refresh and try again.":
    "La facture a changé pendant que vous la consultiez. Actualisez et réessayez.",
  "Say who took the money so it can be reconciled.": "Indiquez qui a pris l’argent pour qu’il puisse être rapproché.",
  "Pick a month that has started.": "Choisissez un mois commencé.",
  "This payment was not found.": "Nous n’avons pas trouvé ce paiement.",
  "This payment was already undone.": "Ce paiement est déjà annulé.",
  "A car or job in this payment was marked paid in full afterwards. Undo that first.":
    "Une voiture ou une tâche de ce paiement a été marquée payée en totalité ensuite. Annulez d’abord cela.",
  "This payment covers lot activities: it needs the ledger permission.":
    "Ce paiement couvre des activités du parc : il faut la permission du registre.",
});

// "I paid everything" (docs/TEAM_SETTLE.md): the team member's Month end
// card, its confirm / decline / undo, "Paid them back", and the server's
// refusals (team-settle.ts SETTLE_MESSAGES). Money and names sit in their
// own elements.
Object.assign(TEXT_TRANSLATIONS, {
  "Month settlement": "Règlement du mois",
  "I paid everything": "J’ai tout payé",
  "Record that they paid everything": "Enregistrer qu’il a tout payé",
  "Paid them back": "Remboursé",
  "Paid back — recorded.": "Remboursement enregistré.",
  "Waiting for": "En attente de",
  "to confirm": "pour confirmer",
  "Confirmed": "Confirmé",
  "Not confirmed": "Non confirmé",
  "Confirm": "Confirmer",
  "Decline": "Refuser",
  "Undo": "Annuler",
  "Cancel payment": "Annuler le paiement",
  "Cash held": "Espèces détenues",
  "Parking and jobs": "Stationnement et travaux",
  "The statement was": "Le relevé était de",
  "Everything": "Tout",
  "Only the cash I hold": "Seulement les espèces que je détiens",
  "Only my parking": "Seulement mon stationnement",
  "Amount paid ($)": "Montant payé ($)",
  "Amount paid": "Montant payé",
  "Amount paid back ($)": "Montant remboursé ($)",
  "Amount paid back": "Montant remboursé",
  "Who received it": "Qui l’a reçu",
  "Left to pay": "Reste à payer",
  "Payment recorded.": "Paiement enregistré.",
  "Payment confirmed.": "Paiement confirmé.",
  "Payment declined.": "Paiement refusé.",
  "Sent. It counts once the person who received it confirms.": "Envoyé. Il compte dès que la personne qui l’a reçu confirme.",
  "It counts once the person who received the money confirms. The amount and what it is for are kept as you send them.":
    "Il compte dès que la personne qui a reçu l’argent confirme. Le montant et son objet sont conservés tels que vous les envoyez.",
  "Decline this payment?": "Refuser ce paiement ?",
  "Why (optional)": "Pourquoi (facultatif)",
  "Cancel this payment?": "Annuler ce paiement ?",
  "It will not count. Nobody is told.": "Il ne comptera pas. Personne n’est prévenu.",
  "It takes off the parking payment and the cash hand-over together. Nobody is told.":
    "Il retire ensemble le paiement du stationnement et la remise d’espèces. Personne n’est prévenu.",
  "The business owes them": "L’entreprise lui doit",
  "It is recorded as paid back for their expenses.": "Il est enregistré comme remboursement de ses dépenses.",
  "Owner": "Propriétaire",
  "Enter how much was paid.": "Saisissez le montant payé.",
  "That is more than this statement asks for. Pay what is owed, or pick what it is for.":
    "C’est plus que ce que ce relevé demande. Payez ce qui est dû, ou choisissez l’objet du paiement.",
  "Nothing is owed for that. Pick something else.": "Rien n’est dû pour cela. Choisissez autre chose.",
  "Choose what the payment is for: everything, only the cash, or only the parking.":
    "Choisissez l’objet du paiement : tout, seulement les espèces ou seulement le stationnement.",
  "Choose how the money was paid.": "Choisissez comment l’argent a été payé.",
  "Pick a month that has started (yyyy-mm).": "Choisissez un mois commencé (aaaa-mm).",
  "This person has no statement for this month.": "Cette personne n’a pas de relevé pour ce mois.",
  "Choose the owner, someone with Full access, or the Business account.":
    "Choisissez le propriétaire, une personne avec accès complet ou le compte de l’entreprise.",
  "You can only say you paid for yourself. Ask the owner to record it for someone else.":
    "Vous ne pouvez déclarer un paiement que pour vous-même. Demandez au propriétaire de l’enregistrer pour quelqu’un d’autre.",
  "This payment was not found.": "Ce paiement est introuvable.",
  "Only the person who received this money can answer it.": "Seule la personne qui a reçu cet argent peut répondre.",
  "This payment was already answered.": "Ce paiement a déjà reçu une réponse.",
  "This payment is already undone or declined.": "Ce paiement est déjà annulé ou refusé.",
  "The parking bill changed since it was filed, so it cannot be confirmed as it was. Decline it and ask for a new one.":
    "La facture de stationnement a changé depuis l’envoi : elle ne peut pas être confirmée telle quelle. Refusez-la et demandez-en une nouvelle.",
  "Only the owner or someone with Full access can do this.": "Seul le propriétaire ou une personne avec accès complet peut faire cela.",
  "The business does not owe this person anything for this month.": "L’entreprise ne doit rien à cette personne pour ce mois.",
  "That is more than the business owes this person.": "C’est plus que ce que l’entreprise doit à cette personne.",
  "Your account is not allowed to do this.": "Votre compte n’est pas autorisé à faire cela.",
  "That did not save. Try again.": "L’enregistrement a échoué. Réessayez.",
});
// "Whose car?" on parking: a team member's own car (docs/PARKING_TEAM_CARS.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Whose car?": "À qui est la voiture ?",
  "Someone else": "Quelqu’un d’autre",
  "Choose a team member…": "Choisissez un membre de l’équipe…",
  "Their parking goes on their Staff balances. No WhatsApp is sent.":
    "Leur parking est porté à leur solde du personnel. Aucun message WhatsApp n’est envoyé.",
  "Team car": "Voiture de l’équipe",
  "Former team member": "Ancien membre de l’équipe",
  "Choose which team member's car this is.": "Choisissez de quel membre de l’équipe est cette voiture.",
  "This person is not on this business's team.": "Cette personne ne fait pas partie de l’équipe de cette entreprise.",
});
// Business price lists: Shipping > Price list, Coming today, the weigh-in at
// Received, planned departures, Found on Laawol (docs/PACKAGE_PRICE_LIST.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Price list": "Liste de prix",
  "Price list saved.": "Liste de prix enregistrée.",
  "Price list saved. The business is asked to check it.":
    "Liste de prix enregistrée. L’entreprise est invitée à la vérifier.",
  "Thanks. Your price list is confirmed.": "Merci. Votre liste de prix est confirmée.",
  "What you charge to send a package, by country, for sea and for air. Customers see these prices when they compare businesses.":
    "Ce que vous facturez pour envoyer un colis, par pays, par mer et par avion. Les clients voient ces prix lorsqu’ils comparent les entreprises.",
  "Laawol set up these prices. The business has not checked them yet.":
    "Laawol a préparé ces prix. L’entreprise ne les a pas encore vérifiés.",
  "Laawol set up your prices. Please check them.":
    "Laawol a préparé vos prix. Veuillez les vérifier.",
  "Looks right": "C’est bon",
  "Save or discard your changes first.": "Enregistrez ou annulez d’abord vos modifications.",
  "No destination countries yet. Add the countries you ship to under Services & coverage, then price them here.":
    "Aucun pays de destination pour l’instant. Ajoutez les pays où vous expédiez dans Services et couverture, puis tarifez-les ici.",
  "The price list could not be loaded, so it cannot be changed right now.":
    "La liste de prix n’a pas pu être chargée ; elle ne peut pas être modifiée pour l’instant.",
  "You are all set. The business is expecting you.": "Tout est prêt. L’entreprise vous attend.",
  "You are all set. The business will come to collect it.": "Tout est prêt. L’entreprise viendra le récupérer.",
  "Try again": "Essayer de nouveau",
  "Only the business owner can change the price list.":
    "Seul le propriétaire de l’entreprise peut modifier la liste de prix.",
  "Nothing priced yet for this route. Customers see it as “ask me”.":
    "Rien n’est encore tarifé pour cet itinéraire. Les clients voient « sur demande ».",
  "Items and prices": "Articles et prix",
  "A fixed price for each item. “Covers up to” is optional: leave it empty when the price is the same at any weight. The extra pounds are charged at the item's category rate per pound below, else the General goods rate. With neither, you type the price at the counter.":
    "Un prix fixe pour chaque article. « Couvre jusqu’à » est facultatif : laissez-le vide quand le prix est le même quel que soit le poids. Les livres en plus sont facturées au tarif par livre de la catégorie de l’article ci-dessous, sinon au tarif des Marchandises générales. Sans l’un ni l’autre, vous saisissez le prix au comptoir.",
  "Covers up to (lb)": "Couvre jusqu’à (lb)",
  "No items priced.": "Aucun article tarifé.",
  "Price per pound": "Prix par livre",
  "For goods sold by weight, such as clothes or food. Leave a category empty to quote it by hand.":
    "Pour les marchandises vendues au poids, comme les vêtements ou la nourriture. Laissez une catégorie vide pour la chiffrer à la main.",
  "Departure days": "Jours de départ",
  "The regular days a flight leaves. Customers see the next one. A planned date on a flight takes over.":
    "Les jours habituels de départ d’un vol. Les clients voient le prochain. Une date prévue sur un vol prend le dessus.",
  "The regular days a container leaves. Customers see the next one. A planned date on a container takes over.":
    "Les jours habituels de départ d’un conteneur. Les clients voient le prochain. Une date prévue sur un conteneur prend le dessus.",
  "How often": "Fréquence",
  "Counting from the week of": "À compter de la semaine du",
  "Save price list": "Enregistrer la liste de prix",
  "Discard changes": "Annuler les modifications",
  "Saving sends every country at once. Open requests that use a changed price get a new estimate.":
    "L’enregistrement envoie tous les pays à la fois. Les demandes ouvertes qui utilisent un prix modifié reçoivent un nouveau devis.",
  "Checked: looks right": "Vérifié : c’est bon",
  "Coming today": "Attendus aujourd’hui",
  "Any time today": "À tout moment aujourd’hui",
  "Weigh at the counter": "Peser au comptoir",
  "Type what the scale says (all the pieces of a line together). The price below follows the price list, and you can still change it.":
    "Saisissez ce qu’indique la balance (toutes les pièces d’une ligne ensemble). Le prix ci-dessous suit la liste de prix, et vous pouvez toujours le modifier.",
  "No price per pound for the extra weight. Type the price.":
    "Pas de prix par livre pour le poids en plus. Saisissez le prix.",
  "Planned departure": "Départ prévu",
  "Optional. Customers comparing businesses see it as the next departure.":
    "Facultatif. Les clients qui comparent les entreprises le voient comme le prochain départ.",
  "Found on Laawol": "Trouvés sur Laawol",
  "customer lines from Laawol’s comparison": "envois clients venus de la comparaison Laawol",
  "The price list could not be read.": "La liste de prix n’a pas pu être lue.",
  "That country is not one you ship to.": "Ce pays ne fait pas partie de ceux où vous expédiez.",
  "Choose Sea or Air.": "Choisissez Maritime ou Aérien.",
  "Too many countries in one price list.": "Trop de pays dans une seule liste de prix.",
  "A route can hold at most 60 items.": "Un itinéraire peut contenir 60 articles au plus.",
  "Give every item a name.": "Donnez un nom à chaque article.",
  "An item name is too long (60 characters).":
    "Le nom d’un article est trop long (60 caractères).",
  "Two items have the same name.": "Deux articles ont le même nom.",
  "Choose a category for every item.": "Choisissez une catégorie pour chaque article.",
  "Enter a price between $0.01 and $10,000.": "Saisissez un prix entre 0,01 $ et 10 000 $.",
  "The weight a price covers must be 0 to 500 lb.":
    "Le poids couvert par un prix doit être de 0 à 500 lb.",
  "Enter a price per pound between $0.01 and $1,000.":
    "Saisissez un prix par livre entre 0,01 $ et 1 000 $.",
  "Pick the days it leaves, and how many weeks apart.":
    "Choisissez les jours de départ et l’écart en semaines.",
  "That item is no longer on the price list.": "Cet article n’est plus sur la liste de prix.",
  "Enter how many (1 to 50).": "Saisissez la quantité (1 à 50).",
  "Enter the weight in pounds (0.1 to 2,000).": "Saisissez le poids en livres (0,1 à 2 000).",
  "Box sizes are priced for Sea only.": "Les tailles de carton ne sont tarifées que par voie maritime.",
  "Enter a box price between $0.01 and $10,000.": "Saisissez un prix de carton entre 0,01 $ et 10 000 $.",
  "Choose a box size.": "Choisissez une taille de boîte.",
  "Box inches must be 1 to 120 in each direction.": "Les pouces de la boîte doivent aller de 1 à 120 dans chaque sens.",
  "Pick a real day for the planned departure.": "Choisissez un jour réel pour le départ prévu.",
  "Something went wrong. Try again.": "Une erreur s’est produite. Réessayez.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "e.g. Phone": "ex. Téléphone",
  "$ per lb": "$ par lb",
});
// ==== Kilos (docs/SHIPPING_SIMPLE_HOME.md K) START ====
Object.assign(TEXT_TRANSLATIONS, {
  // The price list editor: one unit for the whole list.
  "Price list unit": "Unité de la liste de prix",
  "Price per kilo": "Prix par kilo",
  "Covers up to (kg)": "Couvre jusqu’à (kg)",
  "A fixed price for each item. “Covers up to” is optional: leave it empty when the price is the same at any weight. The extra kilos are charged at the item's category rate per kilo below, else the General goods rate. With neither, you type the price at the counter.":
    "Un prix fixe pour chaque article. « Couvre jusqu’à » est facultatif : laissez-le vide quand le prix est le même quel que soit le poids. Les kilos en plus sont facturés au tarif par kilo de la catégorie de l’article ci-dessous, sinon au tarif des Marchandises générales. Sans l’un ni l’autre, vous saisissez le prix au comptoir.",
  "Your prices are now per kg. The amounts did not change. Check them.":
    "Vos prix sont maintenant au kg. Les montants n’ont pas changé. Vérifiez-les.",
  "Your prices are now per lb. The amounts did not change. Check them.":
    "Vos prix sont maintenant à la livre (lb). Les montants n’ont pas changé. Vérifiez-les.",
  // Refusals on a kilo list or weight.
  "Enter the weight in kilos (0.1 to 900).": "Saisissez le poids en kilos (0,1 à 900).",
  "Choose pounds or kilos.": "Choisissez livres ou kilos.",
  "The weight a price covers must be 0 to 500 kg.": "Le poids couvert par un prix doit être de 0 à 500 kg.",
  "Enter a price per kilo between $0.01 and $1,000.": "Saisissez un prix par kilo entre 0,01 $ et 1 000 $.",
  "Enter a weight between 0.1 and 900 kg.": "Saisissez un poids entre 0,1 et 900 kg.",
  // The weight on a package, and at the counter.
  "Weight (kg)": "Poids (kg)",
  "Weight unit": "Unité de poids",
  "No price per kilo for the extra weight. Type the price.":
    "Pas de prix par kilo pour le poids en plus. Saisissez le prix.",
  // The customer's form.
  "Priced by the kilo": "Au prix par kilo",
  "Weight in kilos": "Poids en kilos",
  "Pounds (lb)": "Livres (lb)",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "$ per kg": "$ par kg",
  "$ per pound": "$ par livre",
  "$ per kilo": "$ par kilo",
  "Weigh in pounds": "Peser en livres",
  "Weigh in kilos": "Peser en kilos",
});
// ==== Kilos END ====
// ==== Box sizes, the box designer and Pay now (docs/PACKAGE_BOX_SIZES_PAY_NOW.md) START ====
Object.assign(TEXT_TRANSLATIONS, {
  // The box designer.
  "Drag to spin": "Faites glisser pour tourner",
  // Freight folded into Send a package (docs/PACKAGE_PRICE_LIST.md decision 12).
  "Freight (retired)": "Fret (retiré)",
  "Enable barrel shipping or car transport before configuring country coverage.":
    "Activez l’expédition de barils ou le transport de véhicules avant de configurer la couverture par pays.",
  "Sneaker (12 in)": "Basket (12 po)",
  "Person (5 ft 6 in)": "Personne (5 pi 6 po)",
  "Grid squares are 1 ft": "Chaque carré de la grille mesure 1 pi",
  "Ruler: a mark every foot": "Règle : un repère par pied",
  "Length": "Longueur",
  "Width": "Largeur",
  "Height": "Hauteur",
  "Slide up to 60 in, or type up to 120 in.": "Faites glisser jusqu’à 60 po, ou saisissez jusqu’à 120 po.",
  // A box on Send a package.
  "Boxes": "Boîtes",
  "Priced by size, not weight. Staff confirm the size when you drop it off.":
    "Prix selon la taille, pas le poids. Le personnel confirme la taille au dépôt.",
  "Pick the closest size. Not sure? Estimate it in 3D next to a person.":
    "Choisissez la taille la plus proche. Pas sûr ? Estimez-la en 3D à côté d’une personne.",
  "How many of this size?": "Combien de cette taille ?",
  "Not sure of the size? Estimate it in 3D": "Pas sûr de la taille ? Estimez-la en 3D",
  "Use the picture instead": "Choisir une image à la place",
  "Add a box": "Ajouter une boîte",
  "Optional, up to 3 photos. Only the business sees them.": "Facultatif, jusqu’à 3 photos. Seule l’entreprise les voit.",
  // The request page.
  "See your box": "Voir votre boîte",
  "Hide your box": "Masquer votre boîte",
  "Pay by card now": "Payer par carte maintenant",
  "Paying online is optional. You can still pay at the counter in cash or by Zelle.":
    "Payer en ligne est facultatif. Vous pouvez toujours payer au comptoir, en espèces ou par Zelle.",
  "Balance due at the counter": "Solde à payer au comptoir",
  // The business: price list, settings, request detail.
  "Box sizes": "Tailles de carton",
  "Laawol sets the sizes for every business; you set the price of each. Customers pick a size (or type the inches) and see your price. Staff confirm the size at the counter, at today's price. Leave a size empty to quote it by hand.":
    "Laawol fixe les tailles pour toutes les entreprises ; vous fixez le prix de chacune. Les clients choisissent une taille (ou saisissent les dimensions) et voient votre prix. Le personnel confirme la taille au comptoir, au prix du jour. Laissez une taille vide pour la chiffrer à la main.",
  "Extra large: you quote it": "Très grande : vous la chiffrez",
  "Let customers pay online by card (optional)": "Permettre aux clients de payer en ligne par carte (facultatif)",
  "Customers get an optional link to pay by card once the price is final. You pay the card fee (2.9% + 30¢). Without Stripe, Laawol collects and pays you every Monday.":
    "Les clients reçoivent un lien facultatif pour payer par carte une fois le prix définitif. Vous payez les frais de carte (2,9 % + 0,30 $). Sans Stripe, Laawol encaisse et vous verse chaque lundi.",
  "Stripe is connected: card payments go straight to your account.":
    "Stripe est connecté : les paiements par carte vont directement sur votre compte.",
  "Stripe is not connected: Laawol collects the card payments and pays you every Monday. See Laawol owes you under This month.":
    "Stripe n’est pas connecté : Laawol encaisse les paiements par carte et vous verse chaque lundi. Voir « Laawol vous doit » sous Ce mois-ci.",
  "Details": "Détails",
  "See the box": "Voir la boîte",
  "Hide the box": "Masquer la boîte",
  "No inches given": "Dimensions non indiquées",
  "Charged on your Stripe account": "Débité sur votre compte Stripe",
  "Laawol collects and pays you on Mondays": "Laawol encaisse et vous verse chaque lundi",
  "Refund": "Remboursement",
  "Refunding...": "Remboursement...",
  "The pay link was sent again.": "Le lien de paiement a été renvoyé.",
  "Refund the card payment": "Rembourser le paiement par carte",
  "The card is refunded at once. The card fee is not returned by Stripe.":
    "La carte est remboursée immédiatement. Stripe ne rend pas les frais de carte.",
  "Up to": "Jusqu’à",
  "Amount ($)": "Montant ($)",
  "Reason": "Motif",
  "e.g. Damaged in transit": "p. ex. Endommagé pendant le transport",
  "Refunded. The customer is told on WhatsApp.": "Remboursé. Le client est prévenu sur WhatsApp.",
  "This request was not paid online.": "Cette demande n’a pas été payée en ligne.",
  "That is more than is left to refund.": "C’est plus que ce qu’il reste à rembourser.",
  "Enter an amount to refund.": "Saisissez un montant à rembourser.",
  "Only the owner, an admin or staff who can void may do this.":
    "Seuls le propriétaire, un administrateur ou le personnel autorisé à annuler peuvent le faire.",
  "Give a reason.": "Indiquez un motif.",
  "The reason is too long.": "Le motif est trop long.",
  // Bills: Laawol owes you, and the admin's payouts.
  "Laawol owes you": "Laawol vous doit",
  "Card payments Laawol collected for you, paid out by Zelle or bank every Monday for the week before (Monday to Sunday, New York time). Card fees, refunds and chargebacks are taken off.":
    "Les paiements par carte que Laawol a encaissés pour vous, versés par Zelle ou virement chaque lundi pour la semaine précédente (du lundi au dimanche, heure de New York). Les frais de carte, remboursements et contestations sont déduits.",
  "Owed to you now": "Dû maintenant",
  "Your unpaid Laawol bill of": "Votre montant Laawol impayé de",
  "is taken out of the next payout.": "est déduit du prochain versement.",
  "Week of": "Semaine du",
  "Paid out on": "Versé le",
  "Still collecting. Paid out on": "Encaissement en cours. Versé le",
  "Nothing to pay this week": "Rien à verser cette semaine",
  "Goes onto the Laawol bill": "Porté sur le montant dû à Laawol",
  "Pay now payouts": "Versements Payer maintenant",
  "Card payments Laawol collected for businesses without their own Stripe. Send each business what is due by Zelle or bank, then tap Paid out.":
    "Paiements par carte que Laawol a encaissés pour les entreprises sans Stripe. Envoyez à chacune ce qui est dû par Zelle ou virement, puis touchez Versé.",
  "No payout is due.": "Aucun versement n’est dû.",
  "Due to businesses": "Dû aux entreprises",
  "Paid out": "Versé",
  "Put on the bill": "Porter sur le montant dû",
  "Put on the Laawol bill": "Porter sur le montant dû à Laawol",
  "Recently paid out": "Versés récemment",
  "How you paid": "Comment vous avez payé",
  "Reference (optional)": "Référence (facultatif)",
  "e.g. Zelle confirmation number": "p. ex. numéro de confirmation Zelle",
  "This week nets to less than nothing, so it is charged on the business's Laawol bill. No money is sent.":
    "Cette semaine est négative : elle est portée sur le montant dû par l’entreprise à Laawol. Aucun argent n’est envoyé.",
  "Send the money first, then record how you paid. Any unpaid Laawol bill is taken out and recorded as a bill payment.":
    "Envoyez d’abord l’argent, puis indiquez comment vous avez payé. Tout montant Laawol impayé est déduit et enregistré comme paiement.",
  "Put on the business's Laawol bill.": "Porté sur le montant dû par l’entreprise à Laawol.",
  "Paid out. The business gets a receipt on WhatsApp.": "Versé. L’entreprise reçoit un reçu sur WhatsApp.",
  "Payouts are taking longer than usual. Try again in a moment.": "Les versements prennent plus de temps que d’habitude. Réessayez dans un instant.",
  "Payouts could not be loaded. Try again.": "Les versements n’ont pas pu être chargés. Réessayez.",
  "Choose how you paid.": "Indiquez comment vous avez payé.",
  "The reference is too long.": "La référence est trop longue.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Box designer": "Concepteur de boîte",
  "Box size": "Taille de la boîte",
  "How many boxes": "Combien de boîtes",
  "Length slider, inches": "Curseur de longueur, en pouces",
  "Width slider, inches": "Curseur de largeur, en pouces",
  "Height slider, inches": "Curseur de hauteur, en pouces",
  "e.g. Damaged in transit": "p. ex. Endommagé pendant le transport",
  "e.g. Zelle confirmation number": "p. ex. numéro de confirmation Zelle",
});
// ==== Box sizes, the box designer and Pay now END ====
// ==== Fleet: the plate is the fleet's, the car is usually the driver's (2026-11-15) START ====
Object.assign(TEXT_TRANSLATIONS, {
  "Plates": "Plaques",
  "Plates and who has them": "Les plaques et qui les a",
  "Search plates": "Rechercher des plaques",
  "Which plates": "Quelles plaques",
  "Loading plates…": "Chargement des plaques…",
  "No plate matches. Change the search or the filters.": "Aucune plaque ne correspond. Modifiez la recherche ou les filtres.",
  "No plates yet.": "Pas encore de plaque.",
  "Edit plate": "Modifier la plaque",
  "Add plate": "Ajouter une plaque",
  "Save plate": "Enregistrer la plaque",
  "All plates": "Retour aux plaques",
  "Who had this plate": "Qui a eu cette plaque",
  "No driver has had this plate yet.": "Aucun chauffeur n’a encore eu cette plaque.",
  "No plates in this list.": "Aucune plaque dans cette liste.",
  "No plate": "Pas de plaque",
  "Current plate": "Plaque actuelle",
  "Plate returned": "Plaque rendue",
  "No plate right now.": "Pas de plaque en ce moment.",
  "Give a plate": "Donner une plaque",
  "Give the plate": "Donner la plaque",
  "Every plate has a driver. Add a plate first, or get one back.": "Toutes les plaques ont un chauffeur. Ajoutez d’abord une plaque, ou récupérez-en une.",
  "Choose a plate…": "Choisir une plaque…",
  "When a plate is returned mid-period": "Quand une plaque est rendue en cours de période",
  "First plate": "Première plaque",
  "Plate given": "Plaque donnée",
  "This driver has not had a plate yet.": "Ce chauffeur n’a pas encore eu de plaque.",
  "This plate already has a driver. Get it back first.": "Cette plaque a déjà un chauffeur. Récupérez-la d’abord.",
  "A plate returned mid-period is billed for the days used.": "Une plaque rendue en cours de période est facturée pour les jours utilisés.",
  "A plate returned mid-period is billed the full period.": "Une plaque rendue en cours de période est facturée pour la période entière.",
  "Car on this plate": "Voiture sur cette plaque",
});
Object.assign(TEXT_TRANSLATIONS, {
  "Cars this plate has been on": "Voitures qui ont porté cette plaque",
  "No car is recorded on this plate yet.": "Aucune voiture n’est encore enregistrée sur cette plaque.",
  "Whose car": "À qui est la voiture",
  "You changed the car on this plate": "Vous avez changé la voiture sur cette plaque",
  "The plate moved to another car": "La plaque est passée sur une autre voiture",
  "Since (leave empty for today)": "Depuis (laissez vide pour aujourd’hui)",
  "Same car: I am fixing a mistake": "Même voiture : je corrige une erreur",
  "When the plate moves, the car it was on stays in the plate's history.": "Quand la plaque change de voiture, l’ancienne voiture reste dans l’historique de la plaque.",
  "Say whether the plate moved to another car or you are fixing a mistake.": "Dites si la plaque est passée sur une autre voiture ou si vous corrigez une erreur.",
});
// ==== Fleet: plates END ====
// ==== Label printer (Web Bluetooth, PM-241) START ====
Object.assign(TEXT_TRANSLATIONS, {
  // The labels dialog (container-labels-dialog.tsx). The progress and
  // failure sentences carry counts and are built in label-printer-status.ts.
  "Label printer": "Imprimante d’étiquettes",
  "Print on label printer": "Imprimer sur l’imprimante d’étiquettes",
  "Printing...": "Impression...",
  "Prints straight to the label printer (Phomemo PM-241 or M421) over Bluetooth: one label per piece, with no print window.":
    "Imprime directement sur l’imprimante d’étiquettes (Phomemo PM-241 ou M421) par Bluetooth : une étiquette par colis, sans fenêtre d’impression.",
  "Phomemo PM-241 or M421": "Phomemo PM-241 ou M421",
  "Use Chrome to print straight to the label printer, or the Laawol app on iPhone.":
    "Utilisez Chrome pour imprimer directement sur l’imprimante d’étiquettes, ou l’application Laawol sur iPhone.",
  // The beta "other 4x6 Bluetooth printer" choice (label-printer-picker.tsx).
  "Printer type": "Type d’imprimante",
  "Other 4×6 Bluetooth printer (beta)": "Autre imprimante Bluetooth 4×6 (bêta)",
  "Beta: this may not work with every printer, and it cannot tell us that a label came out. It needs Chrome on Mac, Windows or Android (not Safari on iPhone).":
    "Bêta : cela peut ne pas fonctionner avec toutes les imprimantes, et elle ne peut pas nous confirmer qu’une étiquette est sortie. Il faut Chrome sur Mac, Windows ou Android (pas Safari sur iPhone).",
  "If a label does not print, copy the printer details and send them to Laawol.":
    "Si une étiquette ne s’imprime pas, copiez les détails de l’imprimante et envoyez-les à Laawol.",
  "Copy printer details": "Copier les détails de l’imprimante",
  "Printer details copied. Send them to Laawol.": "Détails de l’imprimante copiés. Envoyez-les à Laawol.",
  "Could not copy automatically. Select the text below and copy it.":
    "Copie automatique impossible. Sélectionnez le texte ci-dessous et copiez-le.",
  "Nothing to copy yet. Try printing a label first, then copy the details.":
    "Rien à copier pour l’instant. Essayez d’abord d’imprimer une étiquette, puis copiez les détails.",
  "The label did not print. Copy the details below and send them to Laawol so we can support your printer.":
    "L’étiquette ne s’est pas imprimée. Copiez les détails ci-dessous et envoyez-les à Laawol pour que nous puissions prendre en charge votre imprimante.",
  "Printer details": "Détails de l’imprimante",
});
// ==== Label printer (Web Bluetooth, PM-241) END ====
// ==== Business cards (docs/BUSINESS_CARDS.md) ====
// The words printed on a card itself (Direct, Office, Scan to save) are set
// in the page's language by business-card-face.tsx, not here: a card is the
// business's own data and is never run through this dictionary.
Object.assign(TEXT_TRANSLATIONS, {
  "Business cards": "Cartes de visite",
  "A card for each person, to share or print": "Une carte par personne, à partager ou à imprimer",
  "A card for the business and each person. Share the link, or print ten to a sheet.":
    "Une carte pour l’entreprise et pour chaque personne. Partagez le lien, ou imprimez-en dix par feuille.",
  "Cards are not shown in preview.": "Les cartes ne s’affichent pas dans l’aperçu.",
  "The cards did not load.": "Les cartes ne se sont pas chargées.",
  "Your card": "Votre carte",
  "Team card": "Carte d’équipe",
  "The business's card": "La carte de l’entreprise",
  "No phone number on this account yet, so the card shows the office number only.":
    "Ce compte n’a pas encore de numéro de téléphone : la carte n’affiche que le numéro du bureau.",
  "Open card": "Ouvrir la carte",
  "Print cards": "Imprimer les cartes",
  "How your cards look": "L’apparence de vos cartes",
  "Plain white": "Blanc uni",
  "Full color": "En couleurs",
  "Main color": "Couleur principale",
  "Second color": "Deuxième couleur",
  "Picture": "Image",
  "No picture": "Sans image",
  "Line under the name": "Ligne sous le nom",
  "Leave empty to use your services.": "Laissez vide pour utiliser vos services.",
  "Services on the back": "Services au dos",
  "One per line, six at most.": "Un par ligne, six au maximum.",
  "Save card": "Enregistrer la carte",
  "Card saved.": "Carte enregistrée.",
  "The card was not saved.": "La carte n’a pas été enregistrée.",
  "The line under the name is too long.": "La ligne sous le nom est trop longue.",
  "List six services at most.": "Indiquez six services au maximum.",
  "One of the services is too long.": "L’un des services est trop long.",
  "Print at 100% on Letter paper, both sides, then cut along the marks.":
    "Imprimez à 100 % sur du papier Lettre, recto verso, puis coupez le long des repères.",
  "Opening the card…": "Ouverture de la carte…",
  "This card is not in use": "Cette carte n’est pas utilisée",
  "Check the code on the card, or ask the business for a new one.":
    "Vérifiez le code sur la carte, ou demandez-en une nouvelle à l’entreprise.",
  "The card did not open": "La carte ne s’est pas ouverte",
  "Check your connection and try again.": "Vérifiez votre connexion et réessayez.",
  "Turn the card over": "Retourner la carte",
  "Save contact": "Enregistrer le contact",
  "Call or message": "Appeler ou écrire",
  "Do business with us": "Faire affaire avec nous",
  "Send a package and see prices": "Envoyer un colis et voir les prix",
  "Track a package": "Suivre un colis",
  "Visit the website": "Visiter le site web",
  "Get your own card with Laawol": "Obtenez votre carte avec Laawol",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Message on WhatsApp": "Écrire sur WhatsApp",
  "Print sheet": "Feuille à imprimer",
  "Car sales · Parking · Shipping": "Vente de voitures · Stationnement · Expédition",
});
// ==== Business cards END ====
// ==== Air-only business (docs/SHIPPING_SIMPLE_HOME.md W) START ====
// What an air-only business reads where the others read "container"
// (lib/air-only.ts). No entry here may say "conteneur".
Object.assign(TEXT_TRANSLATIONS, {
  "Requests, packages, shipments, deliveries": "Demandes, colis, expéditions, livraisons",
  "Packages here": "Colis ici",
  "Customer, receiver or phone": "Client, destinataire ou téléphone",
  "Packages customers dropped off that have not left yet. Print the label now; add them to a shipment going to the same country when it is ready.":
    "Les colis déposés par les clients et pas encore partis. Imprimez l’étiquette maintenant ; ajoutez-les à une expédition vers le même pays quand elle est prête.",
  "What the customer dropped off. It stays here until you send it.":
    "Ce que le client a déposé. Il reste ici jusqu’à ce que vous l’envoyiez.",
  "The customer and the receiver get a WhatsApp message when the package is registered, when it leaves and when it arrives. Adding it to a shipment sends nothing.":
    "Le client et le destinataire reçoivent un message WhatsApp quand le colis est enregistré, quand il part et quand il arrive. L’ajouter à une expédition n’envoie rien.",
  "Your own shipment lists: what went on each one, when it left, and when it landed. Customers do not see this.":
    "Vos propres listes d’expédition : ce qui est parti dans chacune, quand elle est partie et quand elle est arrivée. Les clients ne voient pas ceci.",
  "No shipments yet. Start one when packages are ready to leave.":
    "Aucune expédition pour l’instant. Créez-en une quand des colis sont prêts à partir.",
  "Not sent yet": "Pas encore envoyé",
  "Shipments in progress": "Expéditions en cours",
  "See shipments": "Voir les expéditions",
  "No shipment is loading or on the way.": "Aucune expédition en préparation ou en route.",
  "See every open shipment": "Voir toutes les expéditions en cours",
  "Packages not sent yet": "Colis pas encore envoyés",
  "Shipments loading": "Expéditions en préparation",
  "Shipments sent": "Expéditions parties",
  "All shipments": "Toutes les expéditions",
  "Packages waiting for this shipment's destination. Add puts the whole package on the shipment.":
    "Colis en attente pour la destination de cette expédition. Ajouter met le colis entier dans l’expédition.",
  "Set this shipment's destination to see what's still waiting.":
    "Définissez la destination de cette expédition pour voir ce qui attend encore.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Customer, receiver or phone": "Client, destinataire ou téléphone",
});

// Fleet (TLC plate leasing, docs/FLEET.md): the business console's Fleet
// pages, the server's refusal sentences (lib/fleet.ts FLEET_REFUSALS) and the
// platform admin's Fleet switch. Names, plates, phones, money and dates sit in
// data-no-translate elements, so only the copy is listed.
Object.assign(TEXT_TRANSLATIONS, {
  "Fleet": "Flotte",
  // Fleet page (docs/FLEET.md section 15).
  "A deposit of the same amount came in. Give it to them.": "Un dépôt du même montant est arrivé. Donnez-le-lui.",
  "A friend drove it that day:": "Un ami l’a conduite ce jour-là :",
  "A name, a phone, a plate, or a plate and a day: T712 Oct 3": "Un nom, un téléphone, une plaque, ou une plaque et un jour : T712 3 oct.",
  "A ticket, a repair, a fee": "Une amende, une réparation, des frais",
  "Add the diamond and registration dates so Laawol can warn you in time.": "Ajoutez les dates du diamant et de l’immatriculation pour que Laawol vous prévienne à temps.",
  "All caught up": "Tout est à jour",
  "Cash, Zelle or other": "Espèces, Zelle ou autre",
  "Charge this ticket": "Facturer cette amende",
  "Days idle:": "Jours sans chauffeur :",
  "Days left:": "Jours restants :",
  "Days since it ran out:": "Jours depuis l’expiration :",
  "Decide": "Décider",
  "Diamond ran out": "Diamant expiré",
  "Diamond runs out": "Le diamant expire",
  "Driver:": "Chauffeur :",
  "Drivers and payments from Excel": "Chauffeurs et paiements depuis Excel",
  "Drivers with no plate now": "Chauffeurs sans plaque en ce moment",
  "Drivers, plates and payments": "Chauffeurs, plaques et paiements",
  "Every driver already has a plate. Add a driver first.": "Chaque chauffeur a déjà une plaque. Ajoutez d’abord un chauffeur.",
  "Fleet sections": "Sections de la flotte",
  "Give to a driver": "Donner à un chauffeur",
  "Had it since": "L’a depuis le",
  "Had it:": "L’a eue :",
  "Laawol needs you to look at it.": "Laawol a besoin que vous la regardiez.",
  "Late:": "En retard :",
  "Left the company": "A quitté l’entreprise",
  "Look at it": "La regarder",
  "Most money first": "Le plus d’argent en premier",
  "Name, phone, licence": "Nom, téléphone, licence",
  "Needs you": "À faire",
  // Fleet form pick lists (docs/FLEET.md section 16).
  "Pick from the list": "Choisir dans la liste",
  "Add a new company…": "Ajouter une nouvelle société…",
  "Add a new insurer…": "Ajouter un nouvel assureur…",
  "Add someone new…": "Ajouter une autre personne…",
  "Keep the same day": "Garder le même jour",
  "Monday": "lundi",
  "Tuesday": "mardi",
  "Wednesday": "mercredi",
  "Thursday": "jeudi",
  "Friday": "vendredi",
  "Saturday": "samedi",
  "Sunday": "dimanche",
  "Details (optional)": "Détails (facultatif)",
  "Say what it is for": "Dites à quoi cela correspond",
  "Plate, day, ticket number": "Plaque, jour, numéro de l’amende",
  "Ticket": "Amende",
  "Toll": "Péage",
  "Damage repair": "Réparation de dégâts",
  "Insurance deductible": "Franchise d’assurance",
  "Choose a state": "Choisissez un État",
  "Choose a city": "Choisissez une ville",
  "Choose the state first": "Choisissez d’abord l’État",
  "Other city": "Autre ville",
  "City name": "Nom de la ville",
  "Choose a make": "Choisissez une marque",
  "Choose a model": "Choisissez un modèle",
  "Choose the make first": "Choisissez d’abord la marque",
  "Choose a year": "Choisissez une année",
  "Choose the model first": "Choisissez d’abord le modèle",
  "Filled from the VIN.": "Rempli à partir du NIV.",
  "Filled the make from the VIN. Pick the model and year.": "Marque remplie à partir du NIV. Choisissez le modèle et l’année.",
  "The VIN is for a make that is not in the list. Pick the closest.": "Ce NIV correspond à une marque absente de la liste. Choisissez la plus proche.",
  "This VIN could not be read. Pick the car from the lists.": "Ce NIV n’a pas pu être lu. Choisissez la voiture dans les listes.",
  "The VIN service did not answer. Pick the car from the lists.": "Le service NIV n’a pas répondu. Choisissez la voiture dans les listes.",
  "Reading the VIN…": "Lecture du NIV…",
  "Saved as": "Enregistré comme",
  "Pick the make, model and year to replace it.": "Choisissez la marque, le modèle et l’année pour le remplacer.",
  "Due day of the month": "Jour d’échéance du mois",
  "Late fee applies on day of the month": "Les frais de retard s’appliquent le jour du mois",
  "New": "Nouveau",
  "No driver": "Pas de chauffeur",
  "No driver has had it yet.": "Aucun chauffeur ne l’a encore eue.",
  "No driver matches.": "Aucun chauffeur ne correspond.",
  "No driver pays from this name yet.": "Aucun chauffeur ne paie encore depuis ce nom.",
  "No plate now": "Pas de plaque en ce moment",
  "Nobody had this plate that day.": "Personne n’avait cette plaque ce jour-là.",
  "Nothing matches. Try a name, a phone number or a plate.": "Rien ne correspond. Essayez un nom, un numéro de téléphone ou une plaque.",
  "Nothing needs you right now.": "Rien ne demande votre attention pour le moment.",
  "Open driver": "Ouvrir le chauffeur",
  "Open plate": "Ouvrir la plaque",
  "Owed now:": "Dû maintenant :",
  "Pay a driver": "Payer un chauffeur",
  "Plate fees missed, about:": "Frais de plaque perdus, environ :",
  "Plate, car and paperwork dates": "Plaque, voiture et dates des papiers",
  "Registration ran out": "Immatriculation expirée",
  "Registration runs out": "L’immatriculation expire",
  "Search drivers and plates": "Rechercher des chauffeurs et des plaques",
  "See which": "Voir lesquelles",
  "Show all": "Tout afficher",
  "That day has not come yet.": "Ce jour n’est pas encore arrivé.",
  "The bank could not be read just now, so deposits are not in this list. They are on the Payments tab once it loads.": "La banque n’a pas pu être lue pour le moment, les dépôts ne sont donc pas dans cette liste. Ils apparaissent dans l’onglet Paiements une fois chargé.",
  "The bank took back": "La banque a repris",
  "Update the date": "Mettre à jour la date",
  "Which driver?": "Quel chauffeur ?",
  "came in from": "reçu de",
  "had this plate.": "avait cette plaque.",
  "has no driver": "n’a pas de chauffeur",
  "keep the payment or undo it.": "gardez le paiement ou annulez-le.",
  "paperwork date is missing": "date de papiers manque",
  "paperwork dates are missing": "dates de papiers manquent",
  "sent a payment screenshot": "a envoyé une capture de paiement",
  "that had paid": "qui avait payé",
  "See details": "Voir le détail",
  "Fleet payments, Drivers, Plates and Paperwork are now tabs of this one page. The gear opens Fleet settings, and New adds a driver, a plate, a payment or a charge.": "Paiements, Chauffeurs, Plaques et Papiers sont maintenant des onglets de cette seule page. La roue dentée ouvre les réglages de la flotte, et Nouveau ajoute un chauffeur, une plaque, un paiement ou des frais.",
  "Fleet payments": "Paiements de la flotte",
  "Who paid each month": "Qui a payé chaque mois",
  "Drivers": "Chauffeurs",
  "Drivers, bills and payments": "Chauffeurs, factures et paiements",
  "Fleet cars": "Voitures de la flotte",
  "Cars and who had them": "Voitures et qui les a eues",
  "Paperwork": "Papiers",
  "Registration and diamond dates": "Dates d’immatriculation et de diamant",
  "Fleet settings": "Paramètres de la flotte",
  "Late fee, rules, import": "Frais de retard, règles, import",
  "Fleet: collected this month": "Flotte : encaissé ce mois-ci",
  "Fleet: owed now": "Flotte : dû maintenant",
  "Fleet: late drivers": "Flotte : chauffeurs en retard",
  "Payments by month": "Paiements par mois",
  "Show earlier months": "Afficher les mois précédents",
  "Loading drivers…": "Chargement des chauffeurs…",
  "The drivers could not be loaded. Refresh in a moment.": "Les chauffeurs n’ont pas pu être chargés. Réessayez dans un instant.",
  "No driver matches that search.": "Aucun chauffeur ne correspond à cette recherche.",
  "No drivers yet.": "Aucun chauffeur pour le moment.",
  "Driver": "Chauffeur",
  "Total": "Total",
  "Add driver": "Ajouter un chauffeur",
  "Status": "Statut",
  "Credit": "Crédit",
  "Active": "Actif",
  "Left": "A quitté",
  "Edit driver": "Modifier le chauffeur",
  "Save driver": "Enregistrer le chauffeur",
  // Shipping a container: the day and the mattresses (docs/CONTAINER_SHIP_DAY.md).
  "Pick the day it was shipped.": "Choisissez le jour de l’expédition.",
  "The shipped date cannot be after today.": "La date d’expédition ne peut pas être après aujourd’hui.",
  "The shipped date cannot be more than a year ago.": "La date d’expédition ne peut pas remonter à plus d’un an.",
  "Mark it shipped first; the shipped date can be changed after that.": "Marquez-le d’abord comme expédié ; la date d’expédition pourra être changée ensuite.",
  "Enter the king and queen mattresses as whole numbers from 0 to 999.": "Saisissez les matelas king et queen en nombres entiers de 0 à 999.",
  "King mattresses": "Matelas king",
  "Queen mattresses": "Matelas queen",
  "Mattresses": "Matelas",
  "Packing around the cars": "Protection autour des voitures",
  "Packing": "Calage",
  "Around the cars": "Autour des voitures",
  "Mattresses packed around the cars": "Matelas placés autour des voitures",
  "Shipped date": "Date d’expédition",
  "The day it departed. Today unless it left earlier.": "Le jour du départ. Aujourd’hui, sauf s’il est parti plus tôt.",
  "The day it sailed. Today unless it left earlier.": "Le jour où il a pris la mer. Aujourd’hui, sauf s’il est parti plus tôt.",
  "Mark as shipped": "Marquer comme expédié",
  "The list is locked once it departs. Customers are told on WhatsApp.": "La liste est verrouillée dès le départ. Les clients sont prévenus sur WhatsApp.",
  "The list is locked once it sails. Customers are told on WhatsApp.": "La liste est verrouillée dès qu’il prend la mer. Les clients sont prévenus sur WhatsApp.",
  "The shipped date and the mattresses can be corrected later with Edit.": "La date d’expédition et les matelas peuvent être corrigés plus tard avec Modifier.",
  "The list is the record of what went and stays locked. The shipped date, the mattresses and the notes can still be corrected.": "La liste est le relevé de ce qui est parti et reste verrouillée. La date d’expédition, les matelas et les notes peuvent encore être corrigés.",
  "TLC licence": "Licence TLC",
  // A driver's witness (docs/FLEET.md section 19).
  "Witness": "Témoin",
  "The person who came with the driver. Check their ID and write down what it says.":
    "La personne venue avec le chauffeur. Vérifiez sa pièce d’identité et notez ce qui y est écrit.",
  "Witness's full name": "Nom complet du témoin",
  "Witness's phone": "Téléphone du témoin",
  "How the witness knows the driver": "Lien du témoin avec le chauffeur",
  "Family member": "Membre de la famille",
  "Friend": "Ami(e)",
  "Co-worker": "Collègue",
  "Kind of ID shown": "Pièce d’identité présentée",
  "Driver's license": "Permis de conduire",
  "State ID": "Carte d’identité d’État",
  "Passport": "Passeport",
  "Other ID": "Autre pièce d’identité",
  "ID number": "Numéro de la pièce",
  "After saving, add a photo of the witness's ID under Office notes and files.":
    "Après l’enregistrement, ajoutez une photo de la pièce d’identité du témoin dans Notes et fichiers du bureau.",
  "No witness on file": "Aucun témoin enregistré",
  "Add the witness": "Ajouter le témoin",
  "Enter the witness's full name.": "Saisissez le nom complet du témoin.",
  "Enter the witness's phone number with its area code.": "Saisissez le numéro de téléphone du témoin avec son indicatif.",
  "Choose how the witness knows the driver.": "Choisissez le lien du témoin avec le chauffeur.",
  "Enter the witness's street, city and state.": "Saisissez la rue, la ville et l’État du témoin.",
  "Choose the kind of ID the witness showed.": "Choisissez la pièce d’identité présentée par le témoin.",
  "Enter the number on the witness's ID.": "Saisissez le numéro de la pièce d’identité du témoin.",
  "The witness cannot be the driver. Enter another person's phone number.":
    "Le témoin ne peut pas être le chauffeur. Saisissez le numéro d’une autre personne.",
  "Add the witness's full name, phone, relationship, address and ID.":
    "Ajoutez le nom complet, le téléphone, le lien, l’adresse et la pièce d’identité du témoin.",
  "City": "Ville",
  "State": "État",
  "ZIP code": "Code postal",
  "Notes": "Notes",
  "Edit details": "Modifier les détails",
  "All drivers": "Tous les chauffeurs",
  "Owed now": "Dû à ce jour",
  "Late": "Retard",
  "Next due": "Prochaine échéance",
  "Since": "Depuis",
  "a week": "par semaine",
  "Due weekday": "Jour d’échéance (semaine)",
  "Due day": "Jour d’échéance",
  "Car returned": "Voiture rendue",
  "No car right now.": "Pas de voiture en ce moment.",
  "Give a car": "Donner une voiture",
  "Bills": "Les factures",
  "No bills yet.": "Aucune facture pour le moment.",
  "Bill": "Intitulé",
  "Open": "À payer",
  "Waived": "Annulée",
  "Waive": "Annuler la facture",
  "Payments": "Paiements",
  "No payments yet.": "Aucun paiement pour le moment.",
  "Method": "Méthode",
  "Other": "Autre",
  "Imported": "Importé",
  "Add a charge": "Ajouter des frais",
  "was more than they owed and went to their credit, which pays their next bill.":
    "dépassait ce qu’il devait et est allé sur son crédit, qui paiera sa prochaine facture.",
  "It was spread over their open bills, oldest first.": "Il a été réparti sur ses factures ouvertes, les plus anciennes d’abord.",
  "Add charge": "Ajouter les frais",
  "What for": "Motif des frais",
  "Due on": "Échéance le",
  "Give the car": "Donner la voiture",
  "Choose a car…": "Choisir une voiture…",
  "Rent ($)": "Loyer ($)",
  "Rent is paid": "Le loyer se paie",
  "Monthly": "Mensuel",
  "Weekly": "Hebdomadaire",
  "Due weekday (1 = Monday … 7 = Sunday)": "Jour d’échéance (1 = lundi … 7 = dimanche)",
  "Due day of the month (1–28)": "Jour d’échéance du mois (1–28)",
  "Every car has a driver. Add a car first, or return one.": "Chaque voiture a un chauffeur. Ajoutez d’abord une voiture, ou faites-en rendre une.",
  "Returned on": "Rendue le",
  "Mark as returned": "Marquer comme rendue",
  "The car is back.": "La voiture est de retour.",
  "they had paid for days they did not use went to their credit.": "payés pour des jours non utilisés sont allés sur son crédit.",
  "A car returned mid-period is billed for the days used.": "Une voiture rendue en cours de période est facturée pour les jours utilisés.",
  "A car returned mid-period is billed the full period.": "Une voiture rendue en cours de période est facturée pour la période complète.",
  "Waive this bill": "Annuler cette facture",
  "Waive it": "L’annuler",
  "Keep the bill": "Garder la facture",
  "Keep the payment": "Garder le paiement",
  "Undo the payment": "Défaire le paiement",
  "Undoing...": "Retrait du paiement...",
  "The payment stays in the history, marked undone.": "Le paiement reste dans l’historique, marqué comme annulé.",
  "Cars": "Voitures",
  "Add car": "Ajouter une voiture",
  "Loading cars…": "Chargement des voitures…",
  "No car matches that search.": "Aucune voiture ne correspond à cette recherche.",
  "No cars yet.": "Aucune voiture pour le moment.",
  "Plate": "Plaque",
  "Company": "Société",
  "Driver now": "Chauffeur actuel",
  "Registration": "Immatriculation",
  "Diamond": "Diamant",
  "With a driver": "Avec un chauffeur",
  "Edit car": "Modifier la voiture",
  "Save car": "Enregistrer le véhicule",
  "Vehicle type": "Type de véhicule",
  "VIN": "NIV",
  "Registration expires": "Fin d’immatriculation",
  "Diamond expires": "Fin du diamant",
  "Insurer": "Assureur",
  "Policy number": "Numéro de police",
  "Monthly premium ($)": "Prime mensuelle ($)",
  "Monthly premium": "Prime mensuelle",
  "Insurance due day": "Jour d’échéance de l’assurance",
  "Insurance paid by": "Assurance payée par",
  "Who owns the car": "À qui appartient la voiture",
  "The company": "La société",
  "The driver": "Le chauffeur",
  "Insurance is on autopay": "L’assurance est en prélèvement automatique",
  "Insurance on autopay": "Assurance en prélèvement automatique",
  "Yes": "Oui",
  "No": "Non",
  "All cars": "Retour aux voitures",
  "Who had this car": "Qui a eu cette voiture",
  "No driver has had this car yet.": "Aucun chauffeur n’a encore eu cette voiture.",
  "From": "Du",
  "To": "Au",
  "Rent": "Loyer",
  "Now": "Maintenant",
  "Expired": "Expiré",
  "Due in 60 days": "Échéance sous 60 jours",
  "Missing": "Manquant",
  "OK": "OK",
  "No cars in this list.": "Aucune voiture dans cette liste.",
  "Late fee ($, 0 for none)": "Frais de retard ($, 0 pour aucun)",
  "Late fee applies on day of the month (1–28)": "Les frais de retard s’appliquent le jour du mois (1–28)",
  "First month the late fee applies": "Premier mois où les frais de retard s’appliquent",
  "When a car is returned mid-period": "Quand une voiture est rendue en cours de période",
  "Bill the full period": "Facturer la période complète",
  "Bill the days used": "Facturer les jours utilisés",
  "Zelle name shown to drivers": "Nom Zelle affiché aux chauffeurs",
  "Zelle email or phone shown to drivers": "E-mail ou téléphone Zelle affiché aux chauffeurs",
  "Drivers see only this business": "Les chauffeurs ne voient que cette entreprise",
  "On: a Fleet driver sees this business's pages and services on Laawol, and no other business. Other customers are not affected.":
    "Activé : un chauffeur de la flotte voit les pages et services de cette entreprise sur Laawol, et aucune autre entreprise. Les autres clients ne sont pas concernés.",
  "Import from spreadsheet": "Importer depuis un tableur",
  "Export your Fleet sheet as a CSV file and choose it here. Nothing is saved until you confirm: first you see what would be imported.":
    "Exportez votre feuille Fleet en fichier CSV et choisissez-la ici. Rien n’est enregistré avant votre confirmation : vous voyez d’abord ce qui serait importé.",
  "CSV file": "Fichier CSV",
  "Reading the file…": "Lecture du fichier…",
  "That file has no rows to import. Export the sheet as CSV, with its header row.":
    "Ce fichier ne contient aucune ligne à importer. Exportez la feuille en CSV, avec sa ligne d’en-tête.",
  "Imported.": "Importé.",
  "records were written.": "enregistrements ont été écrits.",
  "What would be imported": "Ce qui serait importé",
  "Assignments": "Attributions",
  "Payments total": "Total des paiements",
  "Owed bills": "Factures dues",
  "Warnings": "Avertissements",
  "More warnings not shown:": "Autres avertissements non affichés :",
  "Import for real": "Importer pour de bon",
  "Importing...": "Importation...",
  "Only a Fleet admin can change the Fleet settings.": "Seul un administrateur Fleet peut modifier les paramètres de la flotte.",
  "Fleet is not shown in preview.": "Fleet n’est pas affiché dans l’aperçu.",
  "Fleet is not switched on for this business.": "Fleet n’est pas activé pour cette entreprise.",
  "Only a Fleet admin can do this.": "Seul un administrateur Fleet peut faire cela.",
  "That record was not found.": "Cet enregistrement est introuvable.",
  "This car already has a driver. Return it first.": "Cette voiture a déjà un chauffeur. Faites-la d’abord rendre.",
  "Some details are missing or not valid.": "Certains détails sont manquants ou invalides.",
  "Enter an amount.": "Saisissez un montant.",
  "That payment was already undone.": "Ce paiement a déjà été retiré.",
  "Only an open bill can be waived.": "Seule une facture ouverte peut être annulée.",
  "This staff account is not allowed to manage Fleet.": "Ce compte du personnel n’est pas autorisé à gérer Fleet.",
  "Fleet service": "Service Fleet",
  // Company names hidden until they answer (docs/HIDE_BUSINESS_NAMES.md).
  "What customers see before they send":
    "Ce que les clients voient avant l’envoi",
  "Company names":
    "Noms des entreprises",
  "When hidden, guests do not choose a company. Their request goes to every company that can take it, and they see the ones that send a price. Customers signed in to an account still see the companies and choose.":
    "Si c’est caché, les visiteurs sans compte ne choisissent pas d’entreprise. Leur demande part à toutes les entreprises qui peuvent la prendre, et ils voient celles qui envoient un prix. Les clients connectés à un compte voient toujours les entreprises et choisissent.",
  "Guests do not see company names":
    "Les visiteurs sans compte ne voient pas les noms",
  "Everyone sees company names":
    "Tout le monde voit les noms des entreprises",
  "Have an account? Sign in to choose the companies.":
    "Vous avez un compte ? Connectez-vous pour choisir les entreprises.",
  "Hide company names":
    "Cacher les noms des entreprises",
  "Show company names":
    "Montrer les noms des entreprises",
  "Company names are hidden":
    "Les noms des entreprises sont cachés",
  "Company names are shown":
    "Les noms des entreprises sont visibles",
  "Nobody answered":
    "Personne n’a répondu",
  "No company sent a price after 1 hour. Call them.":
    "Aucune entreprise n’a envoyé de prix après 1 heure. Appelez-les.",
  "The pickup fee depends on the address. You see it with your price.":
    "Les frais de collecte dépendent de l’adresse. Vous les voyez avec votre prix.",
  "No company takes it that way. Choose the other way, or go back and change the items.":
    "Aucune entreprise ne le prend de cette façon. Choisissez l’autre façon, ou revenez changer les articles.",
  "No company picks up at that address. Try another address, or bring it in.":
    "Aucune entreprise ne vient chercher à cette adresse. Essayez une autre adresse, ou apportez-le.",
  "We are working on it. No company can take this yet. Try another way to send it, or another country.":
    "Nous y travaillons. Aucune entreprise ne peut encore prendre cet envoi. Essayez une autre façon de l’envoyer, ou un autre pays.",
  "Sends the same request again. Nothing to retype.":
    "Envoie la même demande encore une fois. Rien à retaper.",
  // Settings > Barrel prices (docs/HIDE_BARREL_PRICES.md).
  "Barrel prices": "Prix des barils",
  "When hidden, customers still choose a barrel. They see the price after they send the request, and accept it. This is for all businesses.":
    "Quand ils sont cachés, les clients choisissent toujours un baril. Ils voient le prix après l’envoi de la demande, puis ils l’acceptent. C’est pour toutes les entreprises.",
  "Customers see barrel prices": "Les clients voient les prix des barils",
  "Customers do not see barrel prices": "Les clients ne voient pas les prix des barils",
  "Hide barrel prices": "Cacher les prix des barils",
  "Show barrel prices": "Montrer les prix des barils",
  "Barrel prices are hidden": "Les prix des barils sont cachés",
  "Barrel prices are shown": "Les prix des barils sont visibles",
  "Loading settings…": "Chargement des réglages…",
  "Could not load this setting. Reload the page.": "Ce réglage n’a pas pu être chargé. Rechargez la page.",
  "Air shipping": "Service avion",
  "Air is on": "L’avion est activé",
  "Send to another company": "Envoyer à une autre entreprise",
  "Which company?": "Quelle entreprise ?",
  "Sent to": "Envoyé à",
  "No other company takes this kind of request there.": "Aucune autre entreprise ne prend ce genre de demande là-bas.",
  "The time to answer is over, or the customer already chose.": "Le temps pour répondre est fini, ou le client a déjà choisi.",
  "This company already has the request.": "Cette entreprise a déjà la demande.",
  "This company cannot take this request.": "Cette entreprise ne peut pas prendre cette demande.",
  "This request was sent to one company only.": "Cette demande a été envoyée à une seule entreprise.",
  "It was not sent. Try again in a moment.": "Ce n’est pas parti. Réessayez dans un instant.",
  "Air for some countries": "Avion pour certains pays",
  "By air to": "Par avion vers",
  "Air is off": "L’avion est désactivé",
  "Switch Air on": "Activer l’avion",
  "Switch Air off": "Désactiver l’avion",
  "Air switched on": "Avion activé",
  "Air switched off": "Avion désactivé",
  "Fleet is on": "Fleet est activé",
  "Fleet is off": "Fleet est désactivé",
  "Switch Fleet on": "Activer Fleet",
  "Switch Fleet off": "Désactiver Fleet",
  "Fleet switched on": "Fleet activé",
  "Fleet switched off": "Fleet désactivé",
  // The driver profile: track record, office notes and files, friends.
  "Joined": "Arrivée",
  "With the company": "Dans l’entreprise depuis",
  "Current car": "Voiture actuelle",
  "Track record": "Parcours",
  "Nothing in the record yet.": "Rien dans le parcours pour l’instant.",
  "First car": "Première voiture",
  "Car given": "Voiture donnée",
  "Rent changed": "Loyer modifié",
  "TLC licence changed": "Licence TLC modifiée",
  "Old licence": "Ancienne licence",
  "Friend drove the car": "Un ami a conduit la voiture",
  "Friend drove": "Un ami a conduit",
  "Late fee": "Frais de retard",
  "Charge": "Frais ajoutés",
  "Bill waived": "Facture annulée",
  "Office note": "Note du bureau",
  "Driver added": "Chauffeur ajouté",
  "Driver details edited": "Détails du chauffeur modifiés",
  "The file could not be opened.": "Le fichier n’a pas pu être ouvert.",
  "The file could not be uploaded. Try again.": "Le fichier n’a pas pu être envoyé. Réessayez.",
  "Office notes and files": "Notes et fichiers du bureau",
  "Add a note": "Ajouter une note",
  "Only the office sees notes and files. Drivers never do.": "Seul le bureau voit les notes et les fichiers. Les chauffeurs ne les voient jamais.",
  "No notes yet.": "Aucune note pour l’instant.",
  "Remove this note? It stays on the list, greyed out.": "Retirer cette note ? Elle reste dans la liste, en grisé.",
  "Save note": "Enregistrer la note",
  "Files (images or PDF, up to 10 MB each)": "Fichiers (images ou PDF, 10 Mo maximum chacun)",
  "Friends who drove": "Amis qui ont conduit",
  "Add a friend": "Ajouter un ami",
  "Your driver stays responsible for the rent and for any ticket charged to them.": "Votre chauffeur reste responsable du loyer et de toute contravention mise à sa charge.",
  "No friend has driven this car yet.": "Aucun ami n’a encore conduit cette voiture.",
  "Remove this friend period?": "Retirer cette période d’ami ?",
  "Save friend": "Enregistrer l’ami",
  "This driver has not had a car yet.": "Ce chauffeur n’a pas encore eu de voiture.",
  "Friend's full name": "Nom complet de l’ami",
  "First day": "Premier jour",
  "Last day": "Dernier jour",
  "Another friend already has this car on those days.": "Un autre ami a déjà cette voiture sur ces jours.",
  "That note was already removed.": "Cette note a déjà été retirée.",
  "Write a note or attach a file.": "Écrivez une note ou joignez un fichier.",
  "A file is not allowed (images or PDF, up to 10 MB).": "Un fichier n’est pas autorisé (images ou PDF, 10 Mo maximum).",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Search drivers": "Rechercher des chauffeurs",
  "Search cars": "Rechercher dans les voitures",
  "Search name, phone or plate": "Rechercher un nom, un téléphone ou une plaque",
  "Search plate, company or driver": "Rechercher une plaque, une société ou un chauffeur",
  "Fleet service": "Service Fleet",
});
// ==== Air-only business END ====
// ==== Month end table (design A, 2026-11-12) ====
Object.assign(TEXT_TRANSLATIONS, {
  "Invoices on WhatsApp": "Factures sur WhatsApp",
  "Invoices ready to send on WhatsApp": "Factures prêtes à envoyer sur WhatsApp",
  "Invoices sent:": "Factures envoyées :",
  "Delivered or read:": "Remises ou lues :",
  "Waiting for WhatsApp:": "En attente de WhatsApp :",
  "Not delivered:": "Non remises :",
  "If nobody sends them, they go out on their own on the 3rd.": "Si personne ne les envoie, elles partent toutes seules le 3.",
  "Show the ones not delivered": "Voir celles non remises",
  "Review and send": "Vérifier et envoyer",
  "Hide the list": "Masquer la liste",
  "Search customers": "Rechercher des clients",
  "Which lot": "Quel parking",
  "All lots": "Tous les parkings",
  "Sort by": "Trier par",
  "Most owed first": "Le plus dû d’abord",
  "Name A–Z": "Nom de A à Z",
  "Most cars": "Le plus de voitures",
  "Owes from before": "Doit des mois précédents",
  "Invoice not delivered": "Facture non remise",
  "No customer matches. Change the search or the filters.": "Aucun client ne correspond. Changez la recherche ou les filtres.",
  "From before": "Mois précédents",
  "Invoice on WhatsApp": "Facture sur WhatsApp",
  "Lot activities:": "Activités du parking :",
  "Customers shown:": "Clients affichés :",
  "Total due on this list:": "Total dû sur cette liste :",
  "Due now": "À payer maintenant",
  "Owed to them": "On leur doit",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Search name, phone, car or VIN": "Rechercher un nom, un téléphone, une voiture ou un VIN",
  "Search customers": "Rechercher des clients",
  "Invoices on WhatsApp": "Factures sur WhatsApp",
  "Customer list": "Liste des clients",
  "Bill for the selected customer": "Facture du client choisi",
  "Close the bill": "Fermer la facture",
});
// ==== Approve without Stripe (super admin, 2026-11-12) ====
Object.assign(TEXT_TRANSLATIONS, {
  "Approve without Stripe": "Approuver sans Stripe",
  "Business approved without Stripe": "Entreprise approuvée sans Stripe",
  "Stripe is not set up yet. As a super admin you can approve this business now: card payments are kept by Laawol and paid out once the business connects Stripe. Missing Laawol documents are bypassed too, and the override is saved on the verification review.":
    "Stripe n’est pas encore configuré. En tant que super admin, vous pouvez approuver cette entreprise maintenant : les paiements par carte sont gardés par Laawol et versés quand l’entreprise connecte Stripe. Les documents Laawol manquants sont aussi contournés, et l’exception est enregistrée dans l’examen de vérification.",
});
// ==== Fleet: pay-day bank checks and Zelle deposits (2026-11-12) ====
Object.assign(TEXT_TRANSLATIONS, {
  "Pay-day bank checks": "Vérifications de banque les jours de paiement",
  "Zelle deposits pay drivers' bills by themselves when Laawol recognizes the driver. The bank tells Laawol about new deposits a few times a day for free. On pay days you can have Laawol ask the bank more often, so payments show up within minutes. Each ask is a paid bank check.":
    "Les dépôts Zelle paient les factures des chauffeurs automatiquement quand Laawol reconnaît le chauffeur. La banque informe Laawol des nouveaux dépôts quelques fois par jour, gratuitement. Les jours de paiement, Laawol peut interroger la banque plus souvent pour que les paiements apparaissent en quelques minutes. Chaque demande est une vérification de banque payante.",
  "Connect the business's bank first (Profile, Bank for Zelle checks).": "Connectez d’abord la banque de l’entreprise (Profil, Banque pour les vérifications Zelle).",
  "How often on pay days": "Fréquence les jours de paiement",
  "Off: only when the bank updates": "Désactivé : seulement quand la banque se met à jour",
  "Every hour": "Toutes les heures",
  "Every 15 minutes": "Toutes les 15 minutes",
  "Every 30 minutes": "Toutes les 30 minutes",
  "Every 60 minutes": "Toutes les 60 minutes",
  "Until": "Heure de fin",
  "Pay days (day of the month)": "Jours de paiement (jour du mois)",
  "Also every Monday (weekly drivers)": "Aussi chaque lundi (chauffeurs à la semaine)",
  "checks a month": "vérifications par mois",
  "checks a pay day ×": "vérifications par jour de paiement ×",
  "pay days ×": "jours de paiement ×",
  "a check. Added to your Laawol bill.": "la vérification. Ajouté à votre facture Laawol.",
  "No extra cost: deposits pay drivers when the bank updates, a few times a day.": "Aucun coût supplémentaire : les dépôts paient les chauffeurs quand la banque se met à jour, quelques fois par jour.",
  "Save the schedule": "Enregistrer le calendrier",
  "Zelle from the bank": "Zelle depuis la banque",
  "Check bank now": "Vérifier la banque maintenant",
  "Connect the business's bank (Profile, Bank for Zelle checks) and Zelle deposits pay drivers' bills by themselves.": "Connectez la banque de l’entreprise (Profil, Banque pour les vérifications Zelle) et les dépôts Zelle paieront les factures des chauffeurs automatiquement.",
  "Deposits from known drivers pay their bills by themselves.": "Les dépôts des chauffeurs connus paient leurs factures automatiquement.",
  "Last pay-day check": "Dernière vérification du jour de paiement",
  "No deposit is waiting for a driver.": "Aucun dépôt n’attend un chauffeur.",
  "pending at the bank": "en attente à la banque",
  "Pick the driver…": "Choisir le chauffeur…",
  "Pay this driver": "Payer ce chauffeur",
  "Pick the driver who sent it.": "Choisissez le chauffeur qui l’a envoyé.",
  "Bank checked. New deposits from known drivers are now paid.": "Banque vérifiée. Les nouveaux dépôts des chauffeurs connus sont payés.",
  "This month's bank-check limit is reached: Laawol reads what the bank already sent.": "La limite mensuelle de vérifications de banque est atteinte : Laawol lit ce que la banque a déjà envoyé.",
  "Laawol does not know this sender yet: pick the driver once and it is remembered.": "Laawol ne connaît pas encore cet expéditeur : choisissez le chauffeur une fois et il sera retenu.",
  "That deposit was already used for another payment.": "Ce dépôt a déjà servi pour un autre paiement.",
  "The bank details took too long to load. Try again.": "Les détails de la banque ont mis trop de temps à charger. Réessayez.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Driver who sent it": "Chauffeur qui l’a envoyé",
});
Object.assign(TEXT_TRANSLATIONS, {
  "Not needed: approved by Laawol.": "Pas nécessaire : approuvé par Laawol.",
});
Object.assign(TEXT_TRANSLATIONS, {
  "Owes money": "Doit de l’argent",
  "No plate fee": "Pas de frais de plaque",
  "No car": "Pas de voiture",
  "Has credit": "A du crédit",
  "No driver matches. Change the search or the filters.": "Aucun chauffeur ne correspond. Changez la recherche ou les filtres.",
  "No driver in this list.": "Aucun chauffeur dans cette liste.",
  "Drivers shown:": "Chauffeurs affichés :",
  "Owed by these drivers:": "Dû par ces chauffeurs :",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Which drivers": "Quels chauffeurs",
});
Object.assign(TEXT_TRANSLATIONS, {
  "billed this month": "facturés ce mois-ci",
  "Nothing billed yet this month": "Rien de facturé ce mois-ci",
  "driver owes": "chauffeur doit",
  "drivers owe": "chauffeurs doivent",
  "Late drivers": "Chauffeurs en retard",
  "past due": "dû en retard",
  "Nobody is late": "Personne n’est en retard",
  "Connect Stripe to receive card payments": "Connectez Stripe pour recevoir les paiements par carte",
  "Finish Stripe to receive card payments": "Terminez Stripe pour recevoir les paiements par carte",
  "Your business is approved. Card payments from customers are kept by Laawol until Stripe is set up, then paid out to you. Zelle and cash work now.": "Votre entreprise est approuvée. Les paiements par carte des clients sont gardés par Laawol jusqu’à la configuration de Stripe, puis vous sont versés. Zelle et les espèces fonctionnent dès maintenant.",
  "Next step": "Étape suivante",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Fleet this month": "Fleet ce mois-ci",
});
// ==== Fleet list filters (2026-11-12) ====
Object.assign(TEXT_TRANSLATIONS, {
  "Most paid first": "Le plus payé d’abord",
  "This month:": "Ce mois-ci :",
  "All companies": "Toutes les sociétés",
  "Paperwork due first": "Papiers à échéance d’abord",
  "Paperwork:": "Papiers :",
  "No bill in this list.": "Aucune facture dans cette liste.",
  "No payment in this list.": "Aucun paiement dans cette liste.",
  "No car matches. Change the search or the filters.": "Aucune voiture ne correspond. Changez la recherche ou les filtres.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Which bills": "Quelles factures",
  "Which payments": "Quels paiements",
});
Object.assign(TEXT_TRANSLATIONS, {
  "WhatsApp to drivers": "WhatsApp pour les chauffeurs",
  "Drivers get, on WhatsApp, in English and French: a receipt each time a payment is recorded, and a reminder 2 days before rent is due, on the due day, 3 days after if still unpaid, then every week. Each reminder says how to pay by Zelle and the amount to send.": "Les chauffeurs reçoivent sur WhatsApp, en anglais et en français : un reçu à chaque paiement enregistré, et un rappel 2 jours avant l’échéance du loyer, le jour même, 3 jours après s’il n’est pas payé, puis chaque semaine. Chaque rappel indique comment payer par Zelle et le montant à envoyer.",
  "On: drivers get receipts and reminders.": "Activé : les chauffeurs reçoivent reçus et rappels.",
  "Off: no message is sent to drivers.": "Désactivé : aucun message n’est envoyé aux chauffeurs.",
  "Send yourself a test first, then turn it on.": "Envoyez-vous d’abord un test, puis activez.",
  "Your phone for a test": "Votre téléphone pour un test",
  "Send a test": "Envoyer un test",
  "Turn on WhatsApp to drivers": "Activer WhatsApp pour les chauffeurs",
  "Turn off WhatsApp to drivers": "Désactiver WhatsApp pour les chauffeurs",
  "Two test messages were sent: a receipt and a reminder. Check WhatsApp on that phone.": "Deux messages de test ont été envoyés : un reçu et un rappel. Vérifiez WhatsApp sur ce téléphone.",
  "The test could not be sent. If these messages are new, Meta may still be reviewing them: try again later.": "Le test n’a pas pu être envoyé. Si ces messages sont nouveaux, Meta les examine peut-être encore : réessayez plus tard.",
  "Enter a phone number with its area code.": "Saisissez un numéro de téléphone avec son indicatif.",
});
Object.assign(TEXT_TRANSLATIONS, {
  "Who gets messages": "Qui reçoit les messages",
  "All active drivers with a phone": "Tous les chauffeurs actifs avec un téléphone",
  "Only chosen drivers (a test or a pilot)": "Seulement les chauffeurs choisis (un test ou un essai)",
  "Pick at least one driver.": "Choisissez au moins un chauffeur.",
  "Remove this driver": "Retirer ce chauffeur",
  "Add to the list": "Ajouter à la liste",
  "Choose a driver...": "Choisir un chauffeur...",
  "Save who gets messages": "Enregistrer qui reçoit les messages",
});
Object.assign(TEXT_TRANSLATIONS, {
  "Send a WhatsApp reminder": "Envoyer un rappel WhatsApp",
  "Reminder sent on WhatsApp.": "Rappel envoyé sur WhatsApp.",
  "A reminder was already sent today for this bill.": "Un rappel a déjà été envoyé aujourd’hui pour cette facture.",
  "No WhatsApp number on file for this driver.": "Aucun numéro WhatsApp enregistré pour ce chauffeur.",
  "The reminder could not be sent. Check the driver's phone number.": "Le rappel n’a pas pu être envoyé. Vérifiez le numéro du chauffeur.",
  "WhatsApp to drivers is off for this driver (Fleet settings).": "WhatsApp pour les chauffeurs est désactivé pour ce chauffeur (Paramètres de la flotte).",
  "This driver owes nothing right now.": "Ce chauffeur ne doit rien pour l’instant.",
  "This driver has no WhatsApp number. Add one in Edit details.": "Ce chauffeur n’a pas de numéro WhatsApp. Ajoutez-en un dans Modifier les détails.",
  "This driver has left.": "Ce chauffeur est parti.",
});
Object.assign(TEXT_TRANSLATIONS, {
  "Plates with a driver": "Plaques avec un chauffeur",
  "Every plate": "Toutes les plaques",
  "+ fee owed": "+ frais dus",
  "A late fee or charge is still owed this month": "Des frais de retard ou d’autres frais sont encore dus ce mois-ci",
  "Driver has left": "Le chauffeur est parti",
  "Change plate fee": "Modifier les frais de plaque",
  "Save plate fee": "Enregistrer les frais de plaque",
  "New plate fee a month ($)": "Nouveaux frais de plaque par mois ($)",
  "New plate fee a week ($)": "Nouveaux frais de plaque par semaine ($)",
  "Due weekday, optional (1 = Monday … 7 = Sunday)": "Jour de la semaine d’échéance, facultatif (1 = lundi … 7 = dimanche)",
  "Due day of the month, optional (1–28)": "Jour d’échéance du mois, facultatif (1–28)",
  "Applies from": "S’applique à partir du",
  "Bills already made are not changed.": "Les factures déjà créées ne sont pas modifiées.",
  "The plate comes back on this date and bills stop.": "La plaque revient à cette date et la facturation s’arrête.",
  "Bills stop on this date.": "La facturation s’arrête à cette date.",
  "The driver is marked as left. Their plate came back and their bills stopped.": "Le chauffeur est marqué comme parti. Sa plaque est revenue et sa facturation s’est arrêtée.",
  "Nothing was changed.": "Rien n’a été modifié.",
  "This plate was already returned.": "Cette plaque a déjà été rendue.",
});
Object.assign(TEXT_TRANSLATIONS, {
  "The bank took back a deposit that had paid a driver": "La banque a repris un dépôt qui avait payé un chauffeur",
  "The payment is still recorded. Look at the bank account: if the money is not there, undo the payment. If it is there, keep it.":
    "Le paiement est toujours enregistré. Regardez le compte bancaire : si l’argent n’y est pas, annulez le paiement. S’il y est, gardez-le.",
  "The money is there: keep it": "L’argent est là : le garder",
  "Payment kept.": "Paiement gardé.",
  "The bank's line does not say Zelle, so it will not pay anyone by itself. Pick the driver if it is a driver's payment.": "La ligne de la banque ne dit pas Zelle : ce dépôt ne paiera personne tout seul. Choisissez le chauffeur si c’est bien son paiement.",
  "Bank's line:": "Ligne de la banque :",
  "This person pays for more than one driver. Pick the driver.": "Cette personne paie pour plus d’un chauffeur. Choisissez le chauffeur.",
  "Reported by drivers, waiting for the bank": "Signalés par les chauffeurs, en attente de la banque",
  "A driver sent a payment screenshot on WhatsApp. Nobody is marked paid from a picture: the deposit in the bank is the proof.": "Un chauffeur a envoyé une capture de paiement sur WhatsApp. Personne n’est marqué payé à partir d’une image : le dépôt en banque fait foi.",
  "No payment reported by a driver is waiting.": "Aucun paiement signalé par un chauffeur n’est en attente.",
  "The reported payments could not be loaded. Refresh in a moment.": "Les paiements signalés n’ont pas pu être chargés. Actualisez dans un instant.",
  "View photo": "Voir la photo",
  "Photo not available": "Photo non disponible",
  "No photo": "Pas de photo",
  "Payment screenshot": "Capture du paiement",
  "This deposit is theirs": "Ce dépôt est le leur",
  "Give this deposit": "Donner ce dépôt",
  "Deposit that is theirs": "Dépôt qui est le leur",
  "Pick the deposit…": "Choisir le dépôt…",
  "No deposit is waiting": "Aucun dépôt n’est en attente",
  "Pick the deposit that is theirs.": "Choisissez le dépôt qui est le leur.",
  "This deposit is for a different amount. The bank's amount is what is recorded.": "Ce dépôt est d’un autre montant. C’est le montant de la banque qui est enregistré.",
  "Report closed.": "Signalement fermé.",
  "Waiting for the sender to say which driver this payment is for.": "En attente que l’expéditeur dise pour quel chauffeur est ce paiement.",
  "Waiting for the driver to type the amount.": "En attente que le chauffeur écrive le montant.",
  "Waiting for the driver to say the name on the account they paid from.": "En attente que le chauffeur donne le nom du compte depuis lequel il a payé.",
  "The deposit has not shown in the bank after 2 days. The driver was told.": "Le dépôt n’est pas apparu en banque après 2 jours. Le chauffeur a été prévenu.",
  "Waiting for the deposit to show in the bank.": "En attente que le dépôt apparaisse en banque.",
  "The payment went to someone other than this business. Look at the photo.": "Le paiement est allé à quelqu’un d’autre que cette entreprise. Regardez la photo.",
  "The deposit it matches was already used for another payment.": "Le dépôt qui correspond a déjà servi pour un autre paiement.",
  "The screenshot is more than 10 days old.": "La capture date de plus de 10 jours.",
  "This phone is not one of your drivers. Find out who the payment is for.": "Ce numéro n’est pas celui d’un de vos chauffeurs. Trouvez pour qui est le paiement.",
  "Two claims point to the same deposit. Pick who it belongs to.": "Deux signalements visent le même dépôt. Choisissez à qui il appartient.",
  "A person needs to look at this claim.": "Une personne doit regarder ce signalement.",
  "That deposit was already used for another payment.": "Ce dépôt a déjà servi pour un autre paiement.",
  "Names this driver pays from": "Noms depuis lesquels ce chauffeur paie",
  "A Zelle from one of these names pays this driver by itself.": "Un Zelle depuis l’un de ces noms paie ce chauffeur automatiquement.",
  "No name yet. It is remembered the first time a deposit is matched to this driver.": "Aucun nom pour l’instant. Il est retenu la première fois qu’un dépôt est associé à ce chauffeur.",
  "Remove this name": "Retirer ce nom",
  "Add a name": "Ajouter un nom",
  "Add name": "Ajouter le nom",
  "Name on the Zelle account": "Nom sur le compte Zelle",
  "That name is already on the list.": "Ce nom est déjà dans la liste.",
  "Type a name first.": "Écrivez d’abord un nom.",
  "This sender paid for a driver who left. Pick who this payment is for.": "Cet expéditeur payait pour un chauffeur parti. Choisissez pour qui est ce paiement.",
  "This is a transfer from a bank account, not a Zelle from a person. Use it for a driver only if they really paid this way.": "C’est un virement depuis un compte bancaire, pas un Zelle d’une personne. Ne l’utilisez pour un chauffeur que s’il a vraiment payé ainsi.",
  "This may be a Zelle already used, sent again by the bank. Pay it only if the driver really sent it twice.": "Ce Zelle a peut-être déjà été utilisé et renvoyé par la banque. Ne le payez que si le chauffeur l’a vraiment envoyé deux fois.",
});
Object.assign(TEXT_TRANSLATIONS, {
  "The driver did not give a readable amount. Look at the photo.": "Le chauffeur n’a pas donné de montant lisible. Regardez la photo.",
  "No deposit has shown in the bank after 2 days.": "Aucun dépôt n’est apparu en banque après 2 jours.",
  "The payment made from this report was undone. Pick the right deposit or close it.": "Le paiement fait à partir de ce signalement a été annulé. Choisissez le bon dépôt ou fermez-le.",
  "This photo was deleted after 12 months.": "Cette photo a été supprimée après 12 mois.",
  "This report is already closed.": "Ce signalement est déjà fermé.",
  "This report has no driver yet. Wait for the sender to say who it is for, or close it.": "Ce signalement n’a pas encore de chauffeur. Attendez que l’expéditeur dise pour qui il est, ou fermez-le.",
  "That deposit is no longer waiting. Refresh and try again.": "Ce dépôt n’est plus en attente. Actualisez et réessayez.",
  "Add the Zelle email or phone in Fleet settings first.": "Ajoutez d’abord l’e-mail ou le téléphone Zelle dans les réglages de la flotte.",
  "That name cannot be used. Type the person's full name as the bank shows it.": "Ce nom ne peut pas être utilisé. Écrivez le nom complet de la personne tel que la banque l’affiche.",
  "cannot be used. Type the person's full name as the bank shows it.": "ne peut pas être utilisé. Écrivez le nom complet de la personne tel que la banque l’affiche.",
  "Type the full name as the bank shows it, at least two words.": "Écrivez le nom complet tel que la banque l’affiche, au moins deux mots.",
  "This deposit's payment was undone. It will not pay anyone by itself: pick the driver.": "Le paiement de ce dépôt a été annulé. Il ne paiera personne automatiquement : choisissez le chauffeur.",
  "This driver still has a plate. Get it back first, or ask a Fleet admin to use Driver has left.": "Ce chauffeur a encore une plaque. Récupérez-la d’abord, ou demandez à un administrateur de la flotte d’utiliser « Le chauffeur est parti ».",
  "This plate was with another driver until that day. Pick a later start day.": "Cette plaque était chez un autre chauffeur jusqu’à ce jour. Choisissez un jour de début plus tardif.",
});
// Boxes that stayed (docs/PIECES_STAYED.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Boxes stayed": "Colis restés",
  "Tick the boxes that are still at the shop, by the number on their label.": "Cochez les colis encore au magasin, selon le numéro sur leur étiquette.",
  "They go back to Waiting under the same customer, and the payments stay on this package. The labels already on them still work: scan them on the next container.": "Ils reviennent en attente au nom du même client, et les paiements restent sur ce colis. Les étiquettes déjà collées restent valables : scannez-les dans le prochain conteneur.",
  "This container has shipped: the sender and receiver get a WhatsApp naming the boxes that left and the ones that follow.": "Ce conteneur est parti : l’expéditeur et le destinataire reçoivent un WhatsApp indiquant les colis partis et ceux qui suivent.",
  "Every box stayed. Take the whole package off the container instead.": "Tous les colis sont restés. Retirez plutôt le colis entier du conteneur.",
  "Tick the box numbers that stayed at the shop.": "Cochez les numéros des colis restés au magasin.",
  "Could not save. Try again.": "Enregistrement impossible. Réessayez.",
  "Not every box of these packages was scanned. Did some stay at the shop?": "Tous les colis de ces envois n’ont pas été scannés. Certains sont-ils restés au magasin ?",
  "This container has arrived. Boxes can only be marked as stayed while it is loading or shipped.": "Ce conteneur est arrivé. Des colis ne peuvent être marqués restés que pendant le chargement ou après le départ.",
  "A car cannot be split.": "Un véhicule ne peut pas être divisé.",
  "Every box stayed. While the container is loading, take the package off instead; once it has shipped, the owner can put the container back to loading first.": "Tous les colis sont restés. Pendant le chargement, retirez plutôt le colis ; une fois parti, le propriétaire peut d’abord remettre le conteneur en chargement.",
  "Something went wrong. Refresh the page and try again.": "Un problème est survenu. Actualisez la page et réessayez.",
  // The History line (pieces_stayed.js stayedAuditSummary), phrase by phrase.
  "Stayed at the shop: boxes": "Restés au magasin : colis n°",
  "Now waiting as": "Maintenant en attente sous",
  "stay on": "restent dans",
});
// Admin: every customer request (docs/ADMIN_REQUESTS.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Who asked, and what happened": "Qui a demandé, et la suite",
  "Approvals and records": "Validations et fiches",
  "Every request customers sent, newest first, with their name and number. Call them to ask what happened.": "Toutes les demandes des clients, les plus récentes d’abord, avec leur nom et leur numéro. Appelez-les pour savoir ce qui s’est passé.",
  "Shown:": "Affichées :",
  "All requests": "Toutes les demandes",
  "Name, number, code or company": "Nom, numéro, code ou entreprise",
  "Show our tests": "Afficher nos tests",
  "No request matches.": "Aucune demande ne correspond.",
  "Show older requests": "Voir les demandes plus anciennes",
  "No number": "Pas de numéro",
  "Person receiving it": "Personne qui reçoit",
  "Price sent, no answer yet": "Prix envoyé, pas encore de réponse",
  "Customer accepted": "Le client a accepté",
  "Companies said no": "Les entreprises ont refusé",
  "Price sent": "Prix envoyé",
  "Company said no": "L’entreprise a refusé",
  "Customer cancelled": "Le client a annulé",
  "Ran out of time": "Délai dépassé",
});
// Waiting for a country (docs/COUNTRY_WAITLIST.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Other countries": "Autres pays",
  "We’re working on it": "On y travaille",
  "Done!": "C’est noté !",
  "Sorry, shipping isn’t available yet.": "Désolé, l’envoi n’est pas encore disponible.",
  "Sorry, sending by plane isn’t available there yet.": "Désolé, l’envoi par avion vers ce pays n’est pas encore disponible.",
  "Sorry, sending by boat isn’t available there yet.": "Désolé, l’envoi par bateau vers ce pays n’est pas encore disponible.",
  "We focus on what people ask for most.": "Nous donnons la priorité à ce qui est le plus demandé.",
  "You can send it another way today:": "Vous pouvez l’envoyer autrement dès aujourd’hui :",
  "Any way": "Peu importe",
  "By boat": "En bateau",
  "Your request counts.": "Votre demande compte.",
  "We focus on the countries people ask for most.": "Nous donnons la priorité aux pays les plus demandés.",
  "Notify me when it opens": "Prévenez-moi à l’ouverture",
  "By tapping, you agree to get a WhatsApp message when shipping opens.": "En appuyant, vous acceptez de recevoir un message WhatsApp à l’ouverture.",
  "Choose another destination": "Choisir une autre destination",
  "We're vetting trusted shipping companies for": "Nous vérifions des entreprises d’expédition de confiance pour",
  ". Leave your WhatsApp number and we'll tell you as soon as one is available.": ". Laissez votre numéro WhatsApp et nous vous préviendrons dès qu’une est disponible.",
  "Thanks. We'll message you on WhatsApp as soon as a company ships to": "Merci. Nous vous écrirons sur WhatsApp dès qu’une entreprise expédie vers",
  "Good news, companies already ship there.": "Bonne nouvelle, des entreprises expédient déjà là-bas.",
  "Shipping from": "Expédition depuis",
  "Choose one": "Choisissez",
  "Barrel": "Baril",
  "Boxes or packages": "Cartons ou colis",
  "Message me on WhatsApp when it's available": "Écrivez-moi sur WhatsApp quand c’est disponible",
  "Tell me when it's available": "Prévenez-moi quand c’est disponible",
  "Choose what you are sending.": "Choisissez ce que vous envoyez.",
  "Tick the box so we can message you on WhatsApp.": "Cochez la case pour que nous puissions vous écrire sur WhatsApp.",
  "One of the answers is too long.": "Une des réponses est trop longue.",
  "Too many tries. Wait a little and try again.": "Trop d’essais. Attendez un peu et réessayez.",
  "We could not save that. Check your connection and try again.": "Enregistrement impossible. Vérifiez votre connexion et réessayez.",
  // The console view.
  "Waiting for a country": "En attente d’un pays",
  "Asked to be told when we ship there": "Ont demandé à être prévenus quand nous expédions là-bas",
  "People who asked to be told when a company ships to their country. They get a WhatsApp message once a company does.": "Personnes qui ont demandé à être prévenues quand une entreprise expédie vers leur pays. Elles reçoivent un message WhatsApp dès qu’une entreprise le fait.",
  "People waiting:": "Personnes en attente :",
  "Nobody is waiting yet.": "Personne n’attend pour le moment.",
  "Could not load the list. Try again in a moment.": "Impossible de charger la liste. Réessayez dans un instant.",
  "Only the newest people are shown because there are too many.": "Seules les personnes les plus récentes sont affichées, car il y en a trop.",
  "Countries": "Pays concernés",
  "People waiting": "Personnes en attente",
  "Latest request": "Dernière demande",
  "Sending": "Contenu de l’envoi",
  "Told": "Prévenu",
});
// WhatsApp customers waiting for a reply (docs/WHATSAPP_WAITING.md).
Object.assign(TEXT_TRANSLATIONS, {
  "customer waiting for your reply": "client attend votre réponse",
  "customers waiting for your reply": "clients attendent votre réponse",
  "No one is waiting for your reply": "Personne n’attend votre réponse",
  "Customers waiting for your reply": "Clients en attente de votre réponse",
  "WhatsApp waiting for Laawol": "WhatsApp en attente de Laawol",
  "Nobody is waiting for Laawol": "Personne n’attend Laawol",
  "Oldest wait": "Attente la plus longue",
  "Unassigned": "Non attribué",
  "New people, no business yet": "Nouvelles personnes, sans entreprise",
  "Customers of a business, still in Laawol's inbox. Hand them over:": "Clients d'une entreprise, encore chez Laawol. À transférer :",
  "Open Needs reply": "Ouvrir « Réponse attendue »",
  "Open Support": "Ouvrir le support",
});
// Voice and typed messages on a request (docs/REQUEST_VOICE.md).
const REQUEST_MESSAGE_TRANSLATIONS: Record<string, string> = {
  "Type a message": "Tapez un message",
  "Record a voice message": "Enregistrer un message vocal",
  "Stop and send": "Arrêter et envoyer",
  "Click to send · up to 5:00": "Cliquez pour envoyer · jusqu’à 5:00",
  "Allow the microphone to send a voice message.": "Autorisez le micro pour envoyer un message vocal.",
  "This conversation is closed.": "Cette conversation est fermée.",
  "That message is too long. Keep it under 1,000 letters.": "Ce message est trop long. Gardez-le sous 1 000 caractères.",
  "Type a message first.": "Tapez d’abord un message.",
  "That voice message is too long. The most is 5 minutes.": "Ce message vocal est trop long. Le maximum est de 5 minutes.",
  "That voice message is too short. Talk for at least 1 second.": "Ce message vocal est trop court. Parlez au moins 1 seconde.",
  "You cannot send messages here.": "Vous ne pouvez pas envoyer de messages ici.",
  "Too many messages. Wait a little and try again.": "Trop de messages. Attendez un peu et réessayez.",
  "We could not send that. Check your connection and try again.": "Envoi impossible. Vérifiez votre connexion et réessayez.",
  "No messages yet.": "Aucun message pour le moment.",
  "Voice message (expired)": "Message vocal (expiré)",
  "Voice message": "Message vocal",
  "Play voice message": "Écouter le message vocal",
  "Could not play this message.": "Lecture impossible.",
  "This conversation is closed. A problem?": "Cette conversation est fermée. Un problème ?",
  "Contact Laawol Support": "Contacter le support Laawol",
  "Messages with the customer": "Messages avec le client",
  "New message from the customer": "Nouveau message du client",
  "Conversations": "Conversations",
  "No conversations yet.": "Aucune conversation pour le moment.",
};
Object.assign(TEXT_TRANSLATIONS, REQUEST_MESSAGE_TRANSLATIONS);
Object.assign(ATTRIBUTE_TRANSLATIONS, REQUEST_MESSAGE_TRANSLATIONS);
// The price per kg (docs/PRICE_PER_KG.md).
Object.assign(TEXT_TRANSLATIONS, {
  "Price per kg": "Prix par kg",
  "One price": "Un seul prix",
  "Priced by weight": "Prix selon le poids",
  "Priced below": "Prix plus bas sur la page",
  "Weight the customer gave": "Poids donné par le client",
  "Weight not known": "Poids non connu",
  "Your price per kg": "Votre prix par kg",
  "per kg": "par kg",
  "Lower price for more kilos": "Prix réduit pour plus de kilos",
  "The customer reads": "Le client lit",
  "Remember my price for next time": "Garder mon prix pour la prochaine fois",
  "Total if it is 10 kg": "Total pour 10 kg",
  "Agreed price:": "Prix convenu :",
  "Weigh the package": "Pesez le colis",
  "What the scale says": "Ce que dit la balance",
  "Photo of the scale": "Photo de la balance",
  "Photo of the scale (optional)": "Photo de la balance (facultatif)",
  "The company weighs your bag, then you know the total.": "L’entreprise pèse votre sac, puis vous connaissez le total.",
  "The company weighs your bag. The final price comes after.": "L’entreprise pèse votre sac. Le prix final vient après.",
  "Same price for any weight": "Même prix pour tous les poids",
  "Total for your weight": "Total pour votre poids",
  "These totals include": "Ces totaux comprennent",
  "for the devices": "pour les appareils",
  "for the phone or device": "pour le téléphone ou l’appareil",
  "that does not change with the weight": "qui ne change pas avec le poids",
  "Other items and pickup": "Autres articles et collecte",
  "Your bag was weighed": "Votre sac a été pesé",
  "Weight": "Poids",
  "For the weight": "Pour le poids",
  "You pay": "Vous payez",
  "See my package": "Voir mon colis",
  "Type what the scale says.": "Écrivez ce que dit la balance.",
  "A price per kg works only for things sent by plane that go on the scale.": "Le prix par kg marche seulement pour ce qui part en avion et passe sur la balance.",
  "Enter your price per kg: numbers only, up to $1,000.": "Écrivez votre prix par kg : des chiffres seulement, jusqu’à 1 000 $.",
  "Enter from how many kilos, and the lower price per kg.": "Écrivez à partir de combien de kilos, et le prix réduit par kg.",
  "The price for more kilos must be lower than your price per kg.": "Le prix pour plus de kilos doit être plus bas que votre prix par kg.",
  "Enter the price for the phone or device.": "Écrivez le prix pour le téléphone ou l’appareil.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "How do you price it?": "Comment donnez-vous le prix ?",
  "Photo of the scale": "Photo de la balance",
  "Photo of the scale (optional)": "Photo de la balance (facultatif)",
});
// "Fix this request" (docs/FIX_REQUEST.md): the panel on the admin Requests page.
Object.assign(TEXT_TRANSLATIONS, {
  "Fix this request": "Corriger cette demande",
  "Laawol says:": "Laawol dit :",
  "What the customer sent": "Ce que le client a envoyé",
  "What it really is": "Ce que c’est vraiment",
  "Show who gets it": "Voir qui la reçoit",
  "Who gets it": "Qui la reçoit",
  "Has it already": "L’a déjà",
  "These companies do not take the corrected request. Their copy is closed and kept in the history:":
    "Ces entreprises ne prennent pas la demande corrigée. Leur copie est fermée et gardée dans l’historique :",
  "Note to the companies (optional)": "Note pour les entreprises (facultatif)",
  "Why it was corrected": "Pourquoi elle a été corrigée",
  "Shoes, clothes, food…": "Chaussures, vêtements, nourriture…",
  "Fix it and send to the companies": "Corriger et envoyer aux entreprises",
  "Every company that has it is asked again. Sure?": "Chaque entreprise qui l’a reçoit la demande à nouveau. Sûr ?",
  "Yes, fix it": "Oui, corriger",
  "Request fixed": "Demande corrigée",
  "The companies were asked again.": "Les entreprises ont reçu la demande à nouveau.",
  "Corrected:": "Corrigées :",
  "New request numbers:": "Nouveaux numéros de demande :",
  "Closed, kept in the history:": "Fermées, gardées dans l’historique :",
  "Some companies did not get it. Use \"Send to another company\" for them.":
    "Certaines entreprises ne l’ont pas reçue. Utilisez « Envoyer à une autre entreprise » pour elles.",
  "Priced from a company list. Kept as it was.": "Prix de la liste d’une entreprise. Gardé tel quel.",
  "Remove this item": "Retirer cet article",
  "This request has ended, so it cannot be fixed.": "Cette demande est terminée, elle ne peut plus être corrigée.",
  "The package was already received or paid, so this request cannot be fixed.":
    "Le colis est déjà reçu ou payé, cette demande ne peut plus être corrigée.",
  "The customer already chose a company, so this request cannot be fixed.":
    "Le client a déjà choisi une entreprise, cette demande ne peut plus être corrigée.",
  "No company takes this corrected request.": "Aucune entreprise ne prend cette demande corrigée.",
  "Check the car: make, model and year.": "Vérifiez la voiture : marque, modèle et année.",
  "Say what the item is.": "Dites ce qu’est l’article.",
  "Check what is inside: the model, the price paid, and new or second hand.":
    "Vérifiez ce qu’il y a dedans : le modèle, le prix payé, et neuf ou d’occasion.",
  "It was not fixed. Try again in a moment.": "Ce n’est pas corrigé. Réessayez dans un instant.",
  "Add at least one item.": "Ajoutez au moins un article.",
  "That is too many items.": "Ça fait trop d’articles.",
  "That is too many cars.": "Ça fait trop de voitures.",
  "Check the items.": "Vérifiez les articles.",
  "Some writing is too long. \"Which one?\" takes 40 letters at most.": "Un texte est trop long. « Lequel ? » prend 40 lettres au plus.",
});

// Customer workspace leftovers seen in French on 12/28: the welcome title is a
// text node of its own ("Welcome," after trimming), the sidebar descriptions,
// and US place names that the word fallback mangled ("New" -> "Nouveau",
// "of" -> "sur": "Nouveau York", "District sur Columbia").
Object.assign(TEXT_TRANSLATIONS, {
  "Welcome,": "Bienvenue,",
  "Barrels, freight, and car transport": "Barils, fret et transport de voitures",
  "Reserve a parking space": "Réserver une place de stationnement",
  "Car viewings": "Visites de voitures",
  "Appointments to see a car": "Rendez-vous pour voir une voiture",
  "Messages about your orders": "Messages sur vos commandes",
  "New York": "New York",
  "New Jersey": "New Jersey",
  "New Hampshire": "New Hampshire",
  "New Mexico": "Nouveau-Mexique",
  "District of Columbia": "District de Columbia",
});

// Company phones for signed-in customers (docs/BUSINESS_NUMBERS.md). The buttons carry the company's name, so
// components/business-phone-line.tsx writes them per language (lib/business-phone.ts) under data-no-translate;
// listed here so the dictionary agrees. "Call" -> "Appeler" and "WhatsApp" are already in the main table.
Object.assign(TEXT_TRANSLATIONS, {
  "Sign in to see their phone number": "Connectez-vous pour voir leur numéro",
  "Message on WhatsApp": "Écrire sur WhatsApp",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  Call: "Appeler",
  "Message on WhatsApp": "Écrire sur WhatsApp",
});

// Calls through Laawol (docs/LAAWOL_CALLS.md). The customer's buttons and the calling screen carry the company's
// name and number, so components/laawol-call-*.tsx write them per language (lib/laawol-calls.ts) under
// data-no-translate; they are listed here so the dictionary agrees (laawol-calls.test.ts). The business's Calls
// page (components/business/calls-panel.tsx) is plain English, translated here. Already in the main table:
// "Close" -> "Fermer", "Connecting…" -> "Connexion…", "Voice message", "Load more", "Stop", "Send", "Sending…".
Object.assign(TEXT_TRANSLATIONS, {
  "Call free": "Appel gratuit",
  "Call free in the app": "Appel gratuit dans l'app",
  "You pay nothing.": "Vous ne payez rien.",
  "Other ways": "Autres moyens",
  "Calls from outside the US cost money.": "Hors des États-Unis, l'appel est payant.",
  "Through Laawol, from anywhere": "Par Laawol, depuis n'importe où",
  "Their number": "Leur numéro",
  Dial: "Composer",
  "Outside the US this is an international call and costs you money. Call free costs nothing.":
    "Hors des États-Unis, c'est un appel international payant. L'appel gratuit ne coûte rien.",
  "Say: \"I found you on Laawol.\"": "Dites : « Je vous ai trouvé sur Laawol. »",
  "Hi, I found you on Laawol.": "Bonjour, je vous ai trouvé sur Laawol.",
  "Need an answer now?": "Besoin d'une réponse maintenant ?",
  "Send the package first. The company sees your photos and gives a better price.":
    "Envoyez d'abord le colis. La société voit vos photos et donne un meilleur prix.",
  "Ringing…": "Ça sonne…",
  "Free call through Laawol": "Appel gratuit par Laawol",
  Mute: "Muet",
  "End call": "Raccrocher",
  "Uses your internet, like a WhatsApp call. Weak internet? You can send a WhatsApp instead.":
    "Utilise votre internet, comme un appel WhatsApp. Internet faible ? Envoyez plutôt un WhatsApp.",
  "Allow the microphone to call": "Autorisez le micro pour appeler",
  "The call could not connect": "L'appel n'a pas pu se connecter",
  "1 minute left": "Il reste 1 minute",
  "Call ended": "Appel terminé",
  "No answer": "Pas de réponse",
  "They will call you back": "Ils vont vous rappeler",
  "We sent them your name and number:": "Nous leur avons envoyé votre nom et votre numéro :",
  "We sent them your name and number.": "Nous leur avons envoyé votre nom et votre numéro.",
  "Leave a voice message": "Laisser un message vocal",
  "Send a WhatsApp": "Envoyer un WhatsApp",
  "Call again": "Rappeler",
  "You used today's free minutes. Send a WhatsApp or call tomorrow.":
    "Vous avez utilisé vos minutes gratuites du jour. Envoyez un WhatsApp ou appelez demain.",
  "Sign in to call": "Connectez-vous pour appeler",
  "Record again": "Enregistrer à nouveau",
  "Voice message sent": "Message vocal envoyé",
  "The voice message could not be sent. Try again.": "Le message vocal n'a pas pu être envoyé. Réessayez.",
  // The business's Calls page.
  Calls: "Appels",
  "Customers who called you": "Clients qui vous ont appelé",
  Missed: "Manqué",
  "Found you on Laawol": "Vous a trouvé sur Laawol",
  "Call back": "Rappeler",
  "No calls yet. Customers can call you free through Laawol.":
    "Pas encore d'appels. Les clients peuvent vous appeler gratuitement par Laawol.",
  "Loading calls...": "Chargement des appels...",
  "Could not load calls.": "Impossible de charger les appels.",
  // Staff call a customer whose number is hidden (docs/CALL_CUSTOMER.md): the button and the calling screen
  // write these per language too. "This request is closed." keeps its older "close" wording elsewhere.
  "Call customer": "Appeler le client",
  "Through Laawol. The number stays hidden.": "Par Laawol. Le numéro reste caché.",
  "Call through Laawol": "Appel par Laawol",
  "Send a message": "Envoyer un message",
  "Calls are not available right now. Send a message instead.":
    "Les appels ne sont pas disponibles pour le moment. Envoyez plutôt un message.",
  "Their number is outside the US. Send a message instead.": "Son numéro est hors des États-Unis. Envoyez plutôt un message.",
  "We don't have a number for this customer. Send a message instead.":
    "Nous n'avons pas de numéro pour ce client. Envoyez plutôt un message.",
  "You used today's call minutes. Send a message or call tomorrow.":
    "Vous avez utilisé les minutes d'appel du jour. Envoyez un message ou appelez demain.",
});
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Refresh calls": "Actualiser les appels",
});

// "Laawol gets my best price" and the Calls log (docs/LAAWOL_HANDLES.md). The other words of these screens are
// built per language in lib/laawol-handles*.ts and lib/admin-calls.ts and rendered data-no-translate (short
// words such as "Both" or "Sent" must not run through this dictionary).
Object.assign(TEXT_TRANSLATIONS, {
  "This is not available right now. Compare the prices yourself.": "Ce n'est pas disponible pour le moment. Comparez les prix vous-même.",
  "Choose how you want your price.": "Choisissez comment vous voulez votre prix.",
  "Your price is not ready yet.": "Votre prix n'est pas encore prêt.",
  "Laawol already asked for the best price.": "Laawol a déjà demandé le meilleur prix.",
  "There is no best-price question on this request.": "Il n'y a pas de demande de meilleur prix sur cette demande.",
  "You already sent your best price.": "Vous avez déjà envoyé votre meilleur prix.",
  "Enter a lower price, or tap This is my best price.": "Entrez un prix plus bas, ou touchez C'est mon meilleur prix.",
  "Your price is final for this request.": "Votre prix est définitif pour cette demande.",
  "This request was not found.": "Cette demande est introuvable.",
  "The price was already sent to the customer.": "Le prix a déjà été envoyé au client.",
  "Check the settings.": "Vérifiez les réglages.",
  "That is below your lowest price.": "C'est sous votre prix le plus bas.",
  "Laawol handles it": "Laawol s'en occupe",
  "Prices Laawol collects": "Les prix que Laawol réunit",
  "Every call through Laawol": "Tous les appels par Laawol",
});

const englishDictionary = { ...TEXT_TRANSLATIONS, ...ATTRIBUTE_TRANSLATIONS };
const frenchDictionary = buildReverseDictionary([
  TEXT_TRANSLATIONS,
  ATTRIBUTE_TRANSLATIONS,
]);
const englishTextKeys = Object.keys(englishDictionary).sort(
  (a, b) => b.length - a.length,
);
const frenchTextKeys = Object.keys(frenchDictionary).sort(
  (a, b) => b.length - a.length,
);

// Precompile a single alternation regex per direction instead of running a
// ~600-key `replaceAll` reduce on every text node. Keys are sorted
// longest-first, and regex alternation takes the first matching branch at each
// position, so longer phrases win — preserving longest-match behaviour in one
// pass. Without this, translating the full admin DOM pegs the main thread.
function buildTranslationRegex(keys: string[]) {
  if (keys.length === 0) return null;
  const escaped = keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(escaped.join("|"), "g");
}
const englishRegex = buildTranslationRegex(englishTextKeys);
const frenchRegex = buildTranslationRegex(frenchTextKeys);

function isIdentifierChar(value: string | undefined) {
  return value ? /[A-Za-z0-9_]/.test(value) : false;
}

function isInsideIdentifier(value: string, offset: number, match: string) {
  return (
    isIdentifierChar(value[offset - 1]) ||
    isIdentifierChar(value[offset + match.length])
  );
}

export function translateValue(value: string, lang: string) {
  const sourceDict = lang === "en" ? frenchDictionary : englishDictionary;
  const exact = sourceDict[value];
  if (exact) return exact;

  // Already in the target language? A known translated value (e.g. "Finances")
  // must be returned untouched — otherwise the substring regex re-translates a
  // fragment of it ("Finance" -> "Finances" -> "Financess" -> …) and never
  // converges. This keeps translation idempotent by construction.
  const targetDict = lang === "en" ? englishDictionary : frenchDictionary;
  if (value in targetDict) return value;

  const regex = lang === "en" ? frenchRegex : englishRegex;
  if (!regex) return value;
  regex.lastIndex = 0;
  return value.replace(regex, (match, offset: number) => {
    if (isInsideIdentifier(value, offset, match)) return match;
    return sourceDict[match] ?? match;
  });
}

/** A tab title ("My activity · Laawol"). The title is translated again on
 * every pass, so each " · " part goes through on its own: an already-French
 * part ("Mon activité") is then an exact dictionary value and stays put,
 * instead of its first word being read as English ("Mon" -> "Lun"). */
export function translateTitle(title: string, lang: string) {
  return title
    .split(" · ")
    .map((part) => translateValue(part, lang))
    .join(" · ");
}

/** A server-written History sentence (see audit-summaries.ts). Its typed
 * parts are never run through the dictionary: an unknown shape is left as
 * written unless the whole sentence is a dictionary entry. */
export function translateAuditValue(value: string, lang: string) {
  if (lang !== "fr") return value;
  return (
    translateAuditSummary(value, (english) => TEXT_TRANSLATIONS[english]) ??
    TEXT_TRANSLATIONS[value] ??
    value
  );
}

// ---------------------------------------------------------------------------
// DOM engine
//
// User data is not copy. A customer called "Pickup", a note that says
// "Cancelled", a business named "Atlantic Shipping & Storage" must reach the
// screen exactly as typed. Any element marked `data-no-translate` (or, below
// <html>, `translate="no"`) is skipped together with everything inside it -
// text, attributes, and later mutations. Scripts, styles and form text areas
// are never touched. Elements marked `data-audit-summary` hold a sentence the
// server wrote in English around typed values; those use the audit table
// instead of the dictionary.
//
// The walk is written against the small slice of the DOM it needs (nodeType,
// childNodes, parentElement, attributes, textContent) so the test suite can
// drive it with plain objects.
// ---------------------------------------------------------------------------

export const NO_TRANSLATE_ATTRIBUTE = "data-no-translate";
export const AUDIT_SUMMARY_ATTRIBUTE = "data-audit-summary";

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA"]);
const TRANSLATED_ATTRIBUTES = ["placeholder", "title", "aria-label", "alt", "label"];

export type DomNode = {
  nodeType: number;
  textContent: string | null;
  parentElement: DomElement | null;
  childNodes?: ArrayLike<DomNode>;
};
export type DomElement = DomNode & {
  tagName: string;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  setAttribute(name: string, value: string): void;
};

export function isOptOutElement(element: DomElement) {
  if (SKIPPED_TAGS.has(element.tagName.toUpperCase())) return true;
  if (element.hasAttribute(NO_TRANSLATE_ATTRIBUTE)) return true;
  // <html translate="no"> keeps browser auto-translation off for the whole
  // console; it is not an opt-out from our own translation.
  return (
    element.getAttribute("translate") === "no" &&
    element.tagName.toUpperCase() !== "HTML"
  );
}

/** True when `node` or any ancestor opts out. O(depth), so it is called once
 * per mutation root, never per node of a walk. */
export function isInsideOptOut(node: DomNode) {
  let element: DomElement | null =
    node.nodeType === ELEMENT_NODE ? (node as DomElement) : node.parentElement;
  while (element) {
    if (isOptOutElement(element)) return true;
    element = element.parentElement;
  }
  return false;
}

function translateTextNode(node: DomNode, lang: string) {
  const value = node.textContent;
  if (!value) return;
  const trimmed = value.trim();
  if (!trimmed) return;
  const translated = node.parentElement?.hasAttribute(AUDIT_SUMMARY_ATTRIBUTE)
    ? translateAuditValue(trimmed, lang)
    : translateValue(trimmed, lang);
  if (translated === trimmed) return;
  // A function replacer: a translation containing "$&" or "$'" must not be
  // read as a replacement pattern.
  node.textContent = value.replace(trimmed, () => translated);
}

function translateAttributes(element: DomElement, lang: string) {
  // `label` is how an <optgroup> names a group of options — text the user
  // reads that lives nowhere in the DOM as a text node.
  for (const name of TRANSLATED_ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (!value) continue;
    const translated = translateValue(value, lang);
    if (translated !== value) element.setAttribute(name, translated);
  }
}

/** Translate `root` and everything under it, skipping opted-out subtrees.
 * One pass over the subtree: text and attributes together. */
export function translateSubtree(root: DomNode, lang: string) {
  if (isInsideOptOut(root)) return;
  const stack: DomNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop() as DomNode;
    if (node.nodeType === TEXT_NODE) {
      translateTextNode(node, lang);
      continue;
    }
    if (node.nodeType !== ELEMENT_NODE) continue;
    const element = node as DomElement;
    if (node !== root && isOptOutElement(element)) continue;
    translateAttributes(element, lang);
    const children = element.childNodes;
    if (!children) continue;
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push(children[index]);
    }
  }
}

export type MutationLike = {
  type: string;
  target: DomNode;
  addedNodes: ArrayLike<DomNode>;
};

/** Apply one MutationObserver batch. The caller reads the language once per
 * batch, never per node. */
export function translateMutations(mutations: ArrayLike<MutationLike>, lang: string) {
  for (let index = 0; index < mutations.length; index += 1) {
    const mutation = mutations[index];
    for (let child = 0; child < mutation.addedNodes.length; child += 1) {
      const node = mutation.addedNodes[child];
      if (node.nodeType === TEXT_NODE) {
        if (!isInsideOptOut(node)) translateTextNode(node, lang);
      } else if (node.nodeType === ELEMENT_NODE) {
        translateSubtree(node, lang);
      }
    }
    if (mutation.type === "characterData" && !isInsideOptOut(mutation.target)) {
      translateTextNode(mutation.target, lang);
    }
    // React rewrote a placeholder / title / aria-label on an element that
    // stays mounted (a label that follows a choice, e.g. "$ per kg"): the
    // new value is English again.
    if (
      mutation.type === "attributes" &&
      mutation.target.nodeType === ELEMENT_NODE &&
      !isInsideOptOut(mutation.target)
    ) {
      translateAttributes(mutation.target as DomElement, lang);
    }
  }
}

/**
 * Translate the page now and keep translating what React renders next.
 * Returns the function that stops it.
 */
export function startDomTranslation(): () => void {
  let observer: MutationObserver | null = null;
  // Guard against the observer reacting to its own DOM writes. Writing
  // `textContent`/attributes triggers more mutations; without this the
  // observer feeds itself in an endless loop and freezes the console.
  let translating = false;
  const runGuarded = (work: (lang: string) => void) => {
    if (translating) return;
    translating = true;
    try {
      const lang = currentWebLanguage();
      work(lang);
      // The customer site's own title and description are exact strings set by code (lib/page-head.ts).
      if (!applyCustomerHead(document as unknown as Parameters<typeof applyCustomerHead>[0], lang === "fr" ? "fr" : "en")) {
        setTabTitle(document as unknown as Parameters<typeof setTabTitle>[0], translateTitle(document.title, lang));
      }
    } finally {
      // Discard the mutation records our own writes just generated so they
      // are not reprocessed when the next callback fires.
      observer?.takeRecords();
      translating = false;
    }
  };

  runGuarded((lang) => translateSubtree(document.body as unknown as DomNode, lang));

  observer = new MutationObserver((mutations) => {
    runGuarded((lang) =>
      translateMutations(mutations as unknown as ArrayLike<MutationLike>, lang),
    );
  });
  observer.observe(document.body, {
    childList: true,
    characterData: true,
    subtree: true,
    // Only the attributes we translate; our own writes to them are dropped
    // by runGuarded (takeRecords), so this cannot feed itself.
    attributes: true,
    attributeFilter: TRANSLATED_ATTRIBUTES,
  });
  // The tab title too: consoles set it in an effect and again on the next
  // frame (lib/document-title.ts), often after the last body mutation, which
  // left French tabs titled in English.
  // <head> rather than <title>: hydration may replace the element itself.
  observer.observe(document.head, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  return () => observer?.disconnect();
}

// My activity: the search field's placeholder and aria-label.
Object.assign(ATTRIBUTE_TRANSLATIONS, {
  "Search by tracking code or business": "Rechercher par code de suivi ou entreprise",
  "Search packages": "Rechercher des colis",
});
