// The route pages ("ship a barrel to Guinea") for Google. build-seo.mjs turns
// each entry into one English and one French page.
//
// PRICES are what approved businesses publish on Laawol, read from the customer
// site's own comparison (customer.laawoldigital.com/?service=barrel). They are
// a snapshot: when a business changes a price, change it here, change PRICES_AS_OF
// and run `node public_site/build-seo.mjs`. Never round, never invent one.
export const PRICES_AS_OF = { en: "December 2026", fr: "décembre 2026" };

export const ROUTES = [
  {
    id: "GN",
    files: { en: "ship-barrel-to-guinea.html", fr: "envoyer-baril-guinee.html" },
    country: { en: "Guinea", fr: "Guinée" },
    other: "SL",
    barrelUsd: [100, 100, 150],
    photos: [
      { src: "assets/home/loading.jpg?v=1", w: 1000, h: 1250, en: "A worker loads a blue barrel into a container in New York.", fr: "Un employé charge un baril bleu dans un conteneur à New York." },
      { src: "assets/home/at-sea.jpg?v=1", w: 1280, h: 720, en: "A container ship at sea.", fr: "Un porte-conteneurs en mer." },
      { src: "assets/home/delivery-conakry.jpg?v=2", w: 1536, h: 1024, en: "A delivery person hands a blue barrel to a customer at her house in Conakry.", fr: "Un livreur remet un baril bleu à une cliente devant sa maison à Conakry." },
    ],
    en: {
      title: "Ship a Barrel to Guinea from New York, from $100 | Laawol",
      description: "Compare shipping companies that send barrels, boxes and cars from New York to Conakry, Guinea. Barrels by sea from $100. See prices, pick a company, follow it on WhatsApp.",
      h1: "Ship a barrel to Guinea from New York",
      lead: "Compare shipping companies in the Bronx and Queens, see their prices, and choose the one you like. Your barrel goes by sea to Conakry.",
      panel: "Barrel to Guinea, by sea",
      panelNote: "Nothing is paid when you send the request.",
      rows: [
        ["Barrel, by sea", "{range}", "About 21 to 28 days"],
        ["Boxes, by sea", "The company sends you its price", "About 21 to 28 days"],
        ["Packages, by air", "The company sends you its price", "The company confirms the date"],
        ["Cars, in a container", "Ask for a quote", "The company confirms the date"],
      ],
      priceNote: "Barrel prices published by 3 companies on Laawol, {asOf}. Each company sets its own price and can change it. You always see today’s price before you choose.",
      handover: "Drop off your barrel in the Bronx or Queens. These companies also pick up in New York City. A pickup fee can apply, and it depends on your address.",
      faq: [
        ["How much does it cost to ship a barrel from New York to Guinea?", "On Laawol, barrels to Guinea by sea cost from $100 to $150, depending on the company ({asOf}). You see each company’s price side by side."],
        ["How long does a barrel take to reach Conakry?", "By sea, about 21 to 28 days. The company tells you its own dates before you choose."],
        ["Can I send a package to Guinea by air?", "Yes. A company on Laawol ships to Guinea by air. Send a request with what you have, and it answers with its price."],
        ["Where do I take my barrel?", "The companies shipping to Guinea receive barrels in the Bronx and in Queens. You see the address and opening hours when you choose one. They can also pick up in New York City."],
        ["How do I know where my barrel is?", "Laawol sends you a message on WhatsApp at each step. You can also type your tracking number on the tracking page without signing in."],
      ],
    },
    fr: {
      title: "Envoyer un baril en Guinée depuis New York, dès 100 $ | Laawol",
      description: "Comparez les entreprises qui envoient barils, cartons et voitures de New York à Conakry, en Guinée. Baril par mer dès 100 $. Voyez les prix, choisissez, suivez sur WhatsApp.",
      h1: "Envoyer un baril en Guinée depuis New York",
      lead: "Comparez les entreprises d’expédition du Bronx et du Queens, voyez leurs prix et choisissez celle qui vous convient. Votre baril part par mer jusqu’à Conakry.",
      panel: "Un baril en Guinée, par mer",
      panelNote: "Vous ne payez rien en envoyant la demande.",
      rows: [
        ["Baril, par mer", "{range}", "Environ 21 à 28 jours"],
        ["Cartons, par mer", "L’entreprise vous envoie son prix", "Environ 21 à 28 jours"],
        ["Colis, par avion", "L’entreprise vous envoie son prix", "L’entreprise confirme la date"],
        ["Voitures, en conteneur", "Demandez un devis", "L’entreprise confirme la date"],
      ],
      priceNote: "Prix des barils publiés par 3 entreprises sur Laawol, {asOf}. Chaque entreprise fixe son prix et peut le changer. Vous voyez toujours le prix du jour avant de choisir.",
      handover: "Déposez votre baril dans le Bronx ou le Queens. Ces entreprises viennent aussi chercher les envois à New York. Des frais peuvent s’appliquer, selon votre adresse.",
      faq: [
        ["Combien coûte l’envoi d’un baril de New York en Guinée ?", "Sur Laawol, un baril pour la Guinée par mer coûte de 100 $ à 150 $, selon l’entreprise ({asOf}). Vous voyez les prix côte à côte."],
        ["Combien de temps faut-il pour arriver à Conakry ?", "Par mer, environ 21 à 28 jours. L’entreprise vous donne ses dates avant que vous choisissiez."],
        ["Puis-je envoyer un colis en Guinée par avion ?", "Oui. Une entreprise sur Laawol envoie en Guinée par avion. Décrivez votre envoi, et elle vous répond avec son prix."],
        ["Où déposer mon baril ?", "Les entreprises qui envoient en Guinée reçoivent les barils dans le Bronx et dans le Queens. L’adresse et les horaires s’affichent quand vous en choisissez une. Elles peuvent aussi venir le chercher à New York."],
        ["Comment savoir où est mon baril ?", "Laawol vous envoie un message WhatsApp à chaque étape. Vous pouvez aussi saisir votre numéro de suivi sur la page de suivi, sans vous connecter."],
      ],
    },
  },
  {
    id: "SL",
    files: { en: "ship-barrel-to-sierra-leone.html", fr: "envoyer-baril-sierra-leone.html" },
    country: { en: "Sierra Leone", fr: "Sierra Leone" },
    other: "GN",
    barrelUsd: [180],
    photos: [
      { src: "assets/home/barrels.jpg?v=1", w: 760, h: 760, en: "Labeled barrels and boxes, ready to ship.", fr: "Des barils et des cartons étiquetés, prêts à partir." },
      { src: "assets/home/loading.jpg?v=1", w: 1000, h: 1250, en: "A worker loads a blue barrel into a container in New York.", fr: "Un employé charge un baril bleu dans un conteneur à New York." },
      { src: "assets/home/at-sea.jpg?v=1", w: 1280, h: 720, en: "A container ship at sea.", fr: "Un porte-conteneurs en mer." },
    ],
    en: {
      title: "Ship a Barrel to Sierra Leone from New York, $180 | Laawol",
      description: "Ship barrels and boxes from New York to Freetown, Sierra Leone by sea. Barrels cost $180. Drop off in the Bronx or ask for a pickup, and follow every step on WhatsApp.",
      h1: "Ship a barrel to Sierra Leone from New York",
      lead: "A barrel to Freetown by sea costs $180. Drop it off in the Bronx or ask for a pickup in New York City, and follow it on WhatsApp.",
      panel: "Barrel to Sierra Leone, by sea",
      panelNote: "Nothing is paid when you send the request.",
      rows: [
        ["Barrel, by sea", "{range}", "The company confirms the date"],
        ["Boxes, by sea", "The company sends you its price", "The company confirms the date"],
        ["Anything else", "Describe it and get a price", "The company confirms the date"],
      ],
      priceNote: "Barrel price published by the company shipping to Sierra Leone on Laawol, {asOf}. The company can change it. You always see today’s price before you send your request.",
      handover: "Drop off your barrel in the Bronx, or ask for a pickup in any of New York City’s five boroughs. A pickup fee can apply, and it depends on your address.",
      faq: [
        ["How much does it cost to ship a barrel from New York to Sierra Leone?", "On Laawol, a barrel to Sierra Leone by sea costs $180 ({asOf}). You see the price before you send your request."],
        ["How long does it take to reach Freetown?", "It depends on the next container. The company confirms the dates with you before you pay."],
        ["Can I send boxes too?", "Yes. Boxes are priced by size. Tell us what you are sending, and the company answers with its price on WhatsApp."],
        ["Where do I take my barrel?", "To the company’s address in the Bronx. You see it with the opening hours when you make your request. You can also ask for a pickup in the five boroughs."],
        ["How do I know where my barrel is?", "Laawol sends you a message on WhatsApp at each step. You can also type your tracking number on the tracking page without signing in."],
      ],
    },
    fr: {
      title: "Envoyer un baril en Sierra Leone depuis New York, 180 $ | Laawol",
      description: "Envoyez barils et cartons de New York à Freetown, en Sierra Leone, par mer. Un baril coûte 180 $. Dépôt dans le Bronx ou collecte, suivi de chaque étape sur WhatsApp.",
      h1: "Envoyer un baril en Sierra Leone depuis New York",
      lead: "Un baril pour Freetown par mer coûte 180 $. Déposez-le dans le Bronx ou demandez une collecte à New York, puis suivez-le sur WhatsApp.",
      panel: "Un baril en Sierra Leone, par mer",
      panelNote: "Vous ne payez rien en envoyant la demande.",
      rows: [
        ["Baril, par mer", "{range}", "L’entreprise confirme la date"],
        ["Cartons, par mer", "L’entreprise vous envoie son prix", "L’entreprise confirme la date"],
        ["Autre chose", "Décrivez-le et recevez un prix", "L’entreprise confirme la date"],
      ],
      priceNote: "Prix du baril publié par l’entreprise qui envoie en Sierra Leone sur Laawol, {asOf}. L’entreprise peut le changer. Vous voyez toujours le prix du jour avant d’envoyer votre demande.",
      handover: "Déposez votre baril dans le Bronx, ou demandez une collecte dans l’un des cinq arrondissements de New York. Des frais peuvent s’appliquer, selon votre adresse.",
      faq: [
        ["Combien coûte l’envoi d’un baril de New York en Sierra Leone ?", "Sur Laawol, un baril pour la Sierra Leone par mer coûte 180 $ ({asOf}). Vous voyez le prix avant d’envoyer votre demande."],
        ["Combien de temps faut-il pour arriver à Freetown ?", "Cela dépend du prochain conteneur. L’entreprise confirme les dates avec vous avant le paiement."],
        ["Puis-je aussi envoyer des cartons ?", "Oui. Le prix d’un carton dépend de sa taille. Dites-nous ce que vous envoyez, et l’entreprise vous répond avec son prix sur WhatsApp."],
        ["Où déposer mon baril ?", "À l’adresse de l’entreprise, dans le Bronx. Elle s’affiche avec les horaires quand vous faites votre demande. Vous pouvez aussi demander une collecte dans les cinq arrondissements."],
        ["Comment savoir où est mon baril ?", "Laawol vous envoie un message WhatsApp à chaque étape. Vous pouvez aussi saisir votre numéro de suivi sur la page de suivi, sans vous connecter."],
      ],
    },
  },
];

// Words every route page shares.
export const WORDS = {
  en: {
    from: "From {price}", each: "per barrel", compare: "See prices and companies",
    prices: "Prices", what: "What you send", price: "Price", time: "How long",
    how: "How it works",
    steps: [
      ["Say what you are sending", "Choose barrels, boxes or anything else, and the country."],
      ["Choose your company", "See the prices side by side. Send your request and confirm with the company."],
      ["Hand it over and follow it", "Drop it off or get it picked up. Every step arrives on WhatsApp."],
    ],
    ready: "Before you hand it over",
    checks: [
      "The full name and phone number of the person receiving it.",
      "A list of what is inside.",
      "Ask the company first about liquids, batteries, food and medicine.",
    ],
    faq: "Questions", otherTitle: "Shipping somewhere else?", otherLink: "Ship to {country}",
    closing: "Ready to ship?", closingText: "See the prices now. It takes a few minutes.", cars: "Ship a car",
    // When one company ships there, nothing promises a comparison.
    single: {
      compare: "See the price and send a request",
      closingText: "See the price now. It takes a few minutes.",
      steps: [
        ["Say what you are sending", "Choose barrels, boxes or anything else, and the country."],
        ["Send your request", "See the price, send your request and confirm with the company."],
        ["Hand it over and follow it", "Drop it off or get it picked up. Every step arrives on WhatsApp."],
      ],
    },
  },
  fr: {
    from: "Dès {price}", each: "par baril", compare: "Voir les prix et les entreprises",
    prices: "Les prix", what: "Votre envoi", price: "Prix", time: "Durée",
    how: "Comment ça marche",
    steps: [
      ["Dites ce que vous envoyez", "Choisissez barils, cartons ou autre chose, et le pays."],
      ["Choisissez votre entreprise", "Voyez les prix côte à côte. Envoyez votre demande et confirmez avec l’entreprise."],
      ["Remettez-le et suivez-le", "Déposez-le ou faites-le collecter. Chaque étape arrive sur WhatsApp."],
    ],
    ready: "Avant de remettre votre envoi",
    checks: [
      "Le nom complet et le téléphone de la personne qui le reçoit.",
      "La liste de ce qu’il y a à l’intérieur.",
      "Demandez d’abord à l’entreprise pour les liquides, les batteries, la nourriture et les médicaments.",
    ],
    faq: "Questions", otherTitle: "Vous envoyez ailleurs ?", otherLink: "Envoyer en {country}",
    closing: "Prêt à envoyer ?", closingText: "Voyez les prix maintenant. Cela prend quelques minutes.", cars: "Expédier une voiture",
    single: {
      compare: "Voir le prix et envoyer une demande",
      closingText: "Voyez le prix maintenant. Cela prend quelques minutes.",
      steps: [
        ["Dites ce que vous envoyez", "Choisissez barils, cartons ou autre chose, et le pays."],
        ["Envoyez votre demande", "Voyez le prix, envoyez votre demande et confirmez avec l’entreprise."],
        ["Remettez-le et suivez-le", "Déposez-le ou faites-le collecter. Chaque étape arrive sur WhatsApp."],
      ],
    },
  },
};
