// The route pages ("ship a barrel to Guinea") for Google. build-seo.mjs turns
// each entry into one English and one French page.
//
// PRICES are what approved businesses publish on Laawol, read from the customer
// site's own comparison (customer.laawoldigital.com/?service=barrel). They are
// a snapshot: when a business changes a price, change it here, change PRICES_AS_OF
// and run `node public_site/build-seo.mjs`. Never round, never invent one.
//
// One entry = one English + one French page. `kind` says what the page is about:
//   "barrel"  a barrel to one country (barrelUsd is the data)
//   "country" everything shipped to one country (barrelFrom copies the barrel prices
//             of the barrel route with that id, so a number lives in one place)
//   "car"     a car to Guinea (no price is ever shown)
//   "city"    shipping from the Bronx / New York (shows the prices of showsPrices)
// In any text, {range} is this page's own barrel price(s), {range:GN} the barrel
// price(s) of the route with that id, {asOf} the date of the snapshot.
// `showsPrices` lists the route ids whose barrel prices the page may show.
export const PRICES_AS_OF = { en: "December 2026", fr: "décembre 2026" };

export const ROUTES = [
  {
    id: "GN",
    kind: "barrel",
    files: { en: "ship-barrel-to-guinea.html", fr: "envoyer-baril-guinee.html" },
    country: { en: "Guinea", fr: "Guinée" },
    label: { en: "Ship a barrel to Guinea", fr: "Envoyer un baril en Guinée" },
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
      lead: "Comparez les entreprises d’expédition du Bronx et du Queens, voyez leurs prix et choisissez celle qui vous convient. Votre baril part par mer jusqu’à Conakry. Vous le remettez à New York, vous envoyez une seule demande, puis vous suivez chaque étape sur WhatsApp.",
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
        ["Dois-je payer en envoyant la demande ?", "Non. Vous ne payez rien en envoyant la demande. L’entreprise vous répond sur WhatsApp avec son prix, et vous confirmez avec elle."],
        ["Puis-je envoyer autre chose qu’un baril en Guinée ?", "Oui. Vous pouvez envoyer des cartons par mer, des colis par avion et une voiture en conteneur. Pour chacun, l’entreprise vous envoie son prix après votre demande."],
      ],
    },
  },
  {
    id: "SL",
    kind: "barrel",
    files: { en: "ship-barrel-to-sierra-leone.html", fr: "envoyer-baril-sierra-leone.html" },
    country: { en: "Sierra Leone", fr: "Sierra Leone" },
    label: { en: "Ship a barrel to Sierra Leone", fr: "Envoyer un baril en Sierra Leone" },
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
      lead: "Un baril pour Freetown par mer coûte 180 $. Déposez-le dans le Bronx ou demandez une collecte à New York, puis suivez chaque étape sur WhatsApp. Vous ne payez rien en envoyant la demande.",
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
        ["Dois-je payer en envoyant la demande ?", "Non. Vous ne payez rien en envoyant la demande. L’entreprise vous répond sur WhatsApp avec son prix, et vous confirmez avec elle."],
      ],
    },
  },
  {
    id: "GN-all",
    kind: "country",
    files: { en: "shipping-to-guinea-from-usa.html", fr: "expedition-guinee-depuis-usa.html" },
    country: { en: "Guinea", fr: "Guinée" },
    label: { en: "Shipping to Guinea", fr: "Expédition vers la Guinée" },
    barrelFrom: "GN",
    showsPrices: ["GN"],
    to: "GN",
    photos: [
      { src: "assets/home/delivery-conakry.jpg?v=2", w: 1536, h: 1024, en: "A delivery person hands a blue barrel to a customer at her house in Conakry.", fr: "Un livreur remet un baril bleu à une cliente devant sa maison à Conakry." },
      { src: "assets/home/barrels.jpg?v=1", w: 760, h: 760, en: "Labeled barrels and boxes, ready to ship.", fr: "Des barils et des cartons étiquetés, prêts à partir." },
      { src: "assets/home/car-transport.jpg?v=1", w: 760, h: 760, en: "An SUV drives into a container at the port.", fr: "Un SUV monte dans un conteneur au port." },
    ],
    en: {
      title: "Shipping to Guinea from the USA (Conakry) | Laawol",
      description: "Send barrels, boxes, air packages and cars to Conakry, Guinea. Hand over in New York, compare companies, follow it on WhatsApp. Barrels from $100.",
      h1: "Shipping to Guinea from the USA",
      lead: "Send a barrel, boxes, a package by air or a car to Conakry. Compare approved shipping companies, send one request, and follow every step on WhatsApp. You hand your shipment over in New York.",
      panel: "Shipping to Conakry, Guinea",
      panelNote: "Nothing is paid when you send the request.",
      serviceType: "Shipping to Guinea",
      rows: [
        ["Barrel, by sea", "{range}", "About 21 to 28 days"],
        ["Boxes, by sea", "The company sends you its price", "About 21 to 28 days"],
        ["Packages, by air", "The company sends you its price", "The company confirms the date"],
        ["Cars, in a container", "Ask for a quote", "The company confirms the date"],
      ],
      priceNote: "Barrel prices published by 3 companies on Laawol, {asOf}. Each company sets its own price and can change it. You always see today’s price before you choose.",
      handover: "Shipping to Guinea starts in New York City. Drop off your shipment in the Bronx or Queens. These companies also pick up in New York City. A pickup fee can apply, and it depends on your address.",
      faq: [
        ["How do I send a package to Guinea from the USA?", "Tell Laawol what you are sending and that it goes to Guinea. You compare the companies and send one request. The company you choose answers on WhatsApp with its price. Nothing is paid when you send the request. Then you hand your shipment over in New York."],
        ["How much does shipping to Conakry cost?", "Barrels by sea cost from $100 to $150, depending on the company ({asOf}). For boxes, packages by air and cars, the company sends you its price after your request."],
        ["How long does shipping to Guinea take?", "A barrel by sea takes about 21 to 28 days. For boxes, packages by air and cars, the company confirms the date."],
        ["Can I ship a car to Guinea?", "Yes. Cars go in a container. Put the car in your request with its year, make, model and VIN, and the company answers with its price and date."],
        ["Where do I hand over my shipment?", "In New York City. The companies shipping to Guinea receive shipments in the Bronx and in Queens, and they can also pick up in New York City. You see the address and opening hours when you choose one."],
        ["How do I follow my shipment?", "Laawol sends you a message on WhatsApp at each step. You can also type your tracking number on the tracking page without signing in."],
      ],
    },
    fr: {
      title: "Expédition vers la Guinée depuis les USA (Conakry) | Laawol",
      description: "Envoyez barils, cartons, colis par avion et voitures à Conakry. Remise à New York, entreprises à comparer, suivi sur WhatsApp. Baril dès 100 $.",
      h1: "Expédition vers la Guinée depuis les États-Unis",
      lead: "Envoyez un baril, des cartons, un colis par avion ou une voiture à Conakry. Comparez les entreprises d’expédition inscrites, envoyez une seule demande et suivez chaque étape sur WhatsApp. Vous remettez votre envoi à New York.",
      panel: "Expédition vers Conakry, en Guinée",
      panelNote: "Vous ne payez rien en envoyant la demande.",
      serviceType: "Expédition vers la Guinée",
      rows: [
        ["Baril, par mer", "{range}", "Environ 21 à 28 jours"],
        ["Cartons, par mer", "L’entreprise vous envoie son prix", "Environ 21 à 28 jours"],
        ["Colis, par avion", "L’entreprise vous envoie son prix", "L’entreprise confirme la date"],
        ["Voitures, en conteneur", "Demandez un devis", "L’entreprise confirme la date"],
      ],
      priceNote: "Prix des barils publiés par 3 entreprises sur Laawol, {asOf}. Chaque entreprise fixe son prix et peut le changer. Vous voyez toujours le prix du jour avant de choisir.",
      handover: "L’expédition vers la Guinée commence à New York. Déposez votre envoi dans le Bronx ou le Queens. Ces entreprises viennent aussi chercher les envois à New York. Des frais peuvent s’appliquer, selon votre adresse.",
      faq: [
        ["Comment envoyer un colis en Guinée depuis les États-Unis ?", "Dites à Laawol ce que vous envoyez et que cela part en Guinée. Vous comparez les entreprises et vous envoyez une seule demande. L’entreprise choisie vous répond sur WhatsApp avec son prix. Vous ne payez rien en envoyant la demande. Ensuite, vous remettez votre envoi à New York."],
        ["Combien coûte l’expédition vers Conakry ?", "Un baril par mer coûte de 100 $ à 150 $, selon l’entreprise ({asOf}). Pour les cartons, les colis par avion et les voitures, l’entreprise vous envoie son prix après votre demande."],
        ["Combien de temps dure l’expédition vers la Guinée ?", "Un baril par mer met environ 21 à 28 jours. Pour les cartons, les colis par avion et les voitures, l’entreprise confirme la date."],
        ["Puis-je envoyer une voiture en Guinée ?", "Oui. Les voitures partent en conteneur. Ajoutez la voiture à votre demande avec son année, sa marque, son modèle et son numéro VIN, et l’entreprise vous répond avec son prix et sa date."],
        ["Où remettre mon envoi ?", "À New York. Les entreprises qui envoient en Guinée reçoivent les envois dans le Bronx et dans le Queens, et elles peuvent aussi venir les chercher à New York. L’adresse et les horaires s’affichent quand vous en choisissez une."],
        ["Comment suivre mon envoi ?", "Laawol vous envoie un message WhatsApp à chaque étape. Vous pouvez aussi saisir votre numéro de suivi sur la page de suivi, sans vous connecter."],
      ],
    },
  },
  {
    id: "SL-all",
    kind: "country",
    files: { en: "shipping-to-sierra-leone-from-usa.html", fr: "expedition-sierra-leone-depuis-usa.html" },
    country: { en: "Sierra Leone", fr: "Sierra Leone" },
    label: { en: "Shipping to Sierra Leone", fr: "Expédition vers la Sierra Leone" },
    barrelFrom: "SL",
    showsPrices: ["SL"],
    to: "SL",
    photos: [
      { src: "assets/home/at-sea.jpg?v=1", w: 1280, h: 720, en: "A container ship at sea.", fr: "Un porte-conteneurs en mer." },
      { src: "assets/home/barrels.jpg?v=1", w: 760, h: 760, en: "Labeled barrels and boxes, ready to ship.", fr: "Des barils et des cartons étiquetés, prêts à partir." },
      { src: "assets/home/loading.jpg?v=1", w: 1000, h: 1250, en: "A worker loads a blue barrel into a container in New York.", fr: "Un employé charge un baril bleu dans un conteneur à New York." },
    ],
    en: {
      title: "Shipping to Sierra Leone from the USA (Freetown) | Laawol",
      description: "Send barrels and boxes to Freetown, Sierra Leone by sea. A barrel costs $180. Drop off in the Bronx or ask for a pickup. Follow it on WhatsApp.",
      h1: "Shipping to Sierra Leone from the USA",
      lead: "Send a barrel or boxes to Freetown by sea. A barrel costs {range}. You hand your shipment over in New York, and you follow every step on WhatsApp.",
      panel: "Shipping to Freetown, Sierra Leone",
      panelNote: "Nothing is paid when you send the request.",
      serviceType: "Shipping to Sierra Leone",
      rows: [
        ["Barrel, by sea", "{range}", "The company confirms the date"],
        ["Boxes, by sea", "Priced by size, the company sends you its price", "The company confirms the date"],
        ["Anything else", "Describe it and get a price", "The company confirms the date"],
      ],
      priceNote: "Barrel price published by the company shipping to Sierra Leone on Laawol, {asOf}. The company can change it. You always see today’s price before you send your request.",
      handover: "Shipping to Sierra Leone starts in New York City. Drop off your shipment in the Bronx, or ask for a pickup in any of the five boroughs. A pickup fee can apply, and it depends on your address.",
      faq: [
        ["How do I send a package to Sierra Leone from the USA?", "Tell Laawol what you are sending and that it goes to Sierra Leone. See the price, send your request, and confirm with the company on WhatsApp. Nothing is paid when you send the request. Then you hand your shipment over in New York."],
        ["How much does shipping to Freetown cost?", "A barrel by sea costs {range} ({asOf}). Boxes are priced by size, and the company sends you its price after your request."],
        ["How long does shipping to Sierra Leone take?", "It depends on the next container. The company confirms the dates with you."],
        ["Where do I hand over my shipment?", "In New York City. Drop it off at the company’s address in the Bronx, or ask for a pickup in the five boroughs. You see the address and opening hours when you make your request."],
        ["How do I follow my shipment?", "Laawol sends you a message on WhatsApp at each step. You can also type your tracking number on the tracking page without signing in."],
      ],
    },
    fr: {
      title: "Expédition vers la Sierra Leone depuis les USA | Laawol",
      description: "Envoyez barils et cartons à Freetown, en Sierra Leone, par mer. Un baril coûte 180 $. Dépôt dans le Bronx ou collecte, suivi sur WhatsApp.",
      h1: "Expédition vers la Sierra Leone depuis les États-Unis",
      lead: "Envoyez un baril ou des cartons à Freetown par mer. Un baril coûte {range}. Vous remettez votre envoi à New York et vous suivez chaque étape sur WhatsApp.",
      panel: "Expédition vers Freetown, en Sierra Leone",
      panelNote: "Vous ne payez rien en envoyant la demande.",
      serviceType: "Expédition vers la Sierra Leone",
      rows: [
        ["Baril, par mer", "{range}", "L’entreprise confirme la date"],
        ["Cartons, par mer", "Prix selon la taille, l’entreprise vous envoie son prix", "L’entreprise confirme la date"],
        ["Autre chose", "Décrivez-le et recevez un prix", "L’entreprise confirme la date"],
      ],
      priceNote: "Prix du baril publié par l’entreprise qui envoie en Sierra Leone sur Laawol, {asOf}. L’entreprise peut le changer. Vous voyez toujours le prix du jour avant d’envoyer votre demande.",
      handover: "L’expédition vers la Sierra Leone commence à New York. Déposez votre envoi dans le Bronx, ou demandez une collecte dans l’un des cinq arrondissements. Des frais peuvent s’appliquer, selon votre adresse.",
      faq: [
        ["Comment envoyer un colis en Sierra Leone depuis les États-Unis ?", "Dites à Laawol ce que vous envoyez et que cela part en Sierra Leone. Voyez le prix, envoyez votre demande et confirmez avec l’entreprise sur WhatsApp. Vous ne payez rien en envoyant la demande. Ensuite, vous remettez votre envoi à New York."],
        ["Combien coûte l’expédition vers Freetown ?", "Un baril par mer coûte {range} ({asOf}). Le prix d’un carton dépend de sa taille, et l’entreprise vous envoie son prix après votre demande."],
        ["Combien de temps dure l’expédition vers la Sierra Leone ?", "Cela dépend du prochain conteneur. L’entreprise confirme les dates avec vous."],
        ["Où remettre mon envoi ?", "À New York. Déposez-le à l’adresse de l’entreprise dans le Bronx, ou demandez une collecte dans les cinq arrondissements. L’adresse et les horaires s’affichent quand vous faites votre demande."],
        ["Comment suivre mon envoi ?", "Laawol vous envoie un message WhatsApp à chaque étape. Vous pouvez aussi saisir votre numéro de suivi sur la page de suivi, sans vous connecter."],
      ],
    },
  },
  {
    id: "GN-car",
    kind: "car",
    files: { en: "ship-car-to-guinea.html", fr: "envoyer-voiture-guinee.html" },
    country: { en: "Guinea", fr: "Guinée" },
    label: { en: "Ship a car to Guinea", fr: "Envoyer une voiture en Guinée" },
    showsPrices: ["GN"],
    to: "GN",
    book: "https://customer.laawoldigital.com/?service=car-transport",
    photos: [
      { src: "assets/home/car-transport.jpg?v=1", w: 760, h: 760, en: "An SUV drives into a container at the port.", fr: "Un SUV monte dans un conteneur au port." },
      { src: "assets/home/at-sea.jpg?v=1", w: 1280, h: 720, en: "A container ship at sea.", fr: "Un porte-conteneurs en mer." },
      { src: "assets/home/delivery-conakry.jpg?v=2", w: 1536, h: 1024, en: "A delivery person hands a blue barrel to a customer at her house in Conakry.", fr: "Un livreur remet un baril bleu à une cliente devant sa maison à Conakry." },
    ],
    en: {
      title: "Ship a Car to Guinea from the USA (Conakry) | Laawol",
      description: "Ship a car to Conakry, Guinea in a container. Add it to your request, get the company’s price on WhatsApp, and hand it over in New York.",
      h1: "Ship a car to Guinea from the USA",
      lead: "Send a car to Conakry in a container. Add the car to your request, and the shipping company answers with its price on WhatsApp. You hand the car over in New York.",
      panel: "Car to Guinea, in a container",
      panelPrice: ["Ask for a quote", ""],
      panelNote: "Nothing is paid when you send the request.",
      serviceType: "Car shipping to Guinea",
      compare: "Ask for a car quote",
      rows: [
        ["Car, in a container", "Ask for a quote", "The company confirms the date"],
        ["Barrel, by sea, in the same request", "{range:GN}", "About 21 to 28 days"],
        ["Boxes, by sea, in the same request", "The company sends you its price", "About 21 to 28 days"],
      ],
      priceNote: "The company sets the price of a car and sends it to you after your request. Barrel prices published by 3 companies on Laawol, {asOf}.",
      handover: "Shipping to Guinea starts in New York City. The company tells you how to hand the car over, and you can follow each step on WhatsApp.",
      words: {
        steps: [
          ["Add your car", "Give the year, make, model and VIN. You can add packages in the same request."],
          ["Get the company’s price", "The company answers with its price on WhatsApp. Nothing is paid when you send the request."],
          ["Hand it over and follow it", "The company confirms the date. Every step arrives on WhatsApp."],
        ],
        checks: [
          "The year, make, model and VIN of the car.",
          "The full name and phone number of the person receiving it in Guinea.",
          "Any packages you want to send in the same request.",
        ],
        closingText: "Ask for your quote now. It takes a few minutes.",
      },
      faq: [
        ["How much does it cost to ship a car to Guinea?", "The company sets the price and sends it to you on WhatsApp after your request. Nothing is paid when you send the request."],
        ["How long does it take to ship a car to Conakry?", "Cars go in a container. The company confirms the date with you."],
        ["What do I need to ship a car?", "The year, make, model and VIN of the car, and the name and phone number of the person receiving it in Guinea."],
        ["Can I send packages with my car?", "Yes. A car can be in the same request as your packages, and the company answers with its price."],
        ["Where do I hand over the car?", "In New York. The company tells you how to hand it over."],
        ["How do I follow my car?", "Laawol sends you a message on WhatsApp at each step. You can also type your tracking number on the tracking page without signing in."],
      ],
    },
    fr: {
      title: "Envoyer une voiture en Guinée depuis les USA | Laawol",
      description: "Envoyez une voiture à Conakry en conteneur. Ajoutez-la à votre demande, recevez le prix de l’entreprise sur WhatsApp, remise à New York.",
      h1: "Envoyer une voiture en Guinée depuis les États-Unis",
      lead: "Envoyez une voiture à Conakry en conteneur. Ajoutez la voiture à votre demande, et l’entreprise d’expédition vous répond avec son prix sur WhatsApp. Vous remettez la voiture à New York.",
      panel: "Une voiture en Guinée, en conteneur",
      panelPrice: ["Demandez un devis", ""],
      panelNote: "Vous ne payez rien en envoyant la demande.",
      serviceType: "Expédition de voitures vers la Guinée",
      compare: "Demander un devis pour ma voiture",
      rows: [
        ["Voiture, en conteneur", "Demandez un devis", "L’entreprise confirme la date"],
        ["Baril, par mer, dans la même demande", "{range:GN}", "Environ 21 à 28 jours"],
        ["Cartons, par mer, dans la même demande", "L’entreprise vous envoie son prix", "Environ 21 à 28 jours"],
      ],
      priceNote: "L’entreprise fixe le prix d’une voiture et vous l’envoie après votre demande. Prix des barils publiés par 3 entreprises sur Laawol, {asOf}.",
      handover: "L’expédition vers la Guinée commence à New York. L’entreprise vous dit comment lui remettre la voiture, et vous suivez chaque étape sur WhatsApp.",
      words: {
        steps: [
          ["Ajoutez votre voiture", "Indiquez l’année, la marque, le modèle et le numéro VIN. Vous pouvez ajouter des colis dans la même demande."],
          ["Recevez le prix de l’entreprise", "L’entreprise vous répond avec son prix sur WhatsApp. Vous ne payez rien en envoyant la demande."],
          ["Remettez-la et suivez-la", "L’entreprise confirme la date. Chaque étape arrive sur WhatsApp."],
        ],
        checks: [
          "L’année, la marque, le modèle et le numéro VIN de la voiture.",
          "Le nom complet et le téléphone de la personne qui la reçoit en Guinée.",
          "Les colis que vous voulez envoyer dans la même demande.",
        ],
        closingText: "Demandez votre devis maintenant. Cela prend quelques minutes.",
      },
      faq: [
        ["Combien coûte l’envoi d’une voiture en Guinée ?", "L’entreprise fixe le prix et vous l’envoie sur WhatsApp après votre demande. Vous ne payez rien en envoyant la demande."],
        ["Combien de temps faut-il pour envoyer une voiture à Conakry ?", "Les voitures partent en conteneur. L’entreprise confirme la date avec vous."],
        ["Que faut-il pour envoyer une voiture ?", "L’année, la marque, le modèle et le numéro VIN de la voiture, ainsi que le nom et le téléphone de la personne qui la reçoit en Guinée."],
        ["Puis-je envoyer des colis avec ma voiture ?", "Oui. Une voiture peut figurer dans la même demande que vos colis, et l’entreprise vous répond avec son prix."],
        ["Où remettre la voiture ?", "À New York. L’entreprise vous dit comment la lui remettre."],
        ["Comment suivre ma voiture ?", "Laawol vous envoie un message WhatsApp à chaque étape. Vous pouvez aussi saisir votre numéro de suivi sur la page de suivi, sans vous connecter."],
      ],
    },
  },
  {
    id: "NYC",
    kind: "city",
    files: { en: "shipping-to-africa-from-bronx.html", fr: "expedition-afrique-depuis-bronx.html" },
    label: { en: "Shipping from the Bronx", fr: "Expédier depuis le Bronx" },
    areas: ["GN", "SL"],
    showsPrices: ["GN", "SL"],
    book: "https://customer.laawoldigital.com/?service=barrel",
    photos: [
      { src: "assets/home/loading.jpg?v=1", w: 1000, h: 1250, en: "A worker loads a blue barrel into a container in New York.", fr: "Un employé charge un baril bleu dans un conteneur à New York." },
      { src: "assets/home/barrels.jpg?v=1", w: 760, h: 760, en: "Labeled barrels and boxes, ready to ship.", fr: "Des barils et des cartons étiquetés, prêts à partir." },
      { src: "assets/home/at-sea.jpg?v=1", w: 1280, h: 720, en: "A container ship at sea.", fr: "Un porte-conteneurs en mer." },
    ],
    en: {
      title: "Shipping to Africa from the Bronx, New York | Laawol",
      description: "Ship barrels and packages to West Africa from the Bronx. Companies ship to Guinea and Sierra Leone today. For other countries, leave your WhatsApp number.",
      h1: "Shipping to Africa from the Bronx",
      lead: "Ship barrels, boxes and packages to West Africa from the Bronx and New York City. Today the companies on Laawol ship to Guinea and Sierra Leone. Choose another country and leave your WhatsApp number, and you are told when a company ships there.",
      panel: "Shipping from New York today",
      panelPrice: ["Guinea and Sierra Leone", ""],
      panelNote: "Nothing is paid when you send the request.",
      serviceType: "Shipping to West Africa from New York",
      compare: "Send a package request",
      rows: [
        ["Guinea, barrel by sea", "{range:GN}", "About 21 to 28 days"],
        ["Guinea, boxes, air packages and cars", "The company sends you its price", "The company confirms the date"],
        ["Sierra Leone, barrel by sea", "{range:SL}", "The company confirms the date"],
        ["Sierra Leone, boxes by sea", "Priced by size, the company sends you its price", "The company confirms the date"],
        ["Another country", "Leave your WhatsApp number", "You are told when a company ships there"],
      ],
      priceNote: "Barrel prices published by companies on Laawol, {asOf}. Each company sets its own price and can change it. You always see today’s price before you send your request.",
      handover: "For Guinea, drop off in the Bronx or Queens. For Sierra Leone, drop off in the Bronx or ask for a pickup in any of the five boroughs. The companies shipping to Guinea also pick up in New York City. A pickup fee can apply, and it depends on your address.",
      words: {
        steps: [
          ["Say what you are sending", "Choose barrels, boxes or anything else, and the country."],
          ["Send your request", "See the prices, send your request and confirm with the company on WhatsApp."],
          ["Hand it over and follow it", "Drop it off or get it picked up in New York. Every step arrives on WhatsApp."],
        ],
        closingText: "Send your request now. It takes a few minutes.",
      },
      faq: [
        ["Can I ship to Africa from the Bronx?", "Yes, to Guinea and to Sierra Leone. You can drop off your shipment in the Bronx, and the companies can also pick it up in New York City."],
        ["Which countries can I ship to from New York?", "Today the companies on Laawol ship to Guinea and Sierra Leone. You can choose any other country and leave your WhatsApp number to be told when a company ships there."],
        ["How much does barrel shipping from the Bronx cost?", "A barrel to Guinea by sea costs {range:GN}, and a barrel to Sierra Leone costs {range:SL} ({asOf}). Each company sets its own price."],
        ["How do I hand over my shipment?", "Drop it off in the Bronx or Queens, or ask for a pickup in New York City. A pickup fee can apply, and it depends on your address."],
        ["Do I pay when I send the request?", "No. Nothing is paid when you send the request. The company answers on WhatsApp with its price."],
        ["How do I follow my shipment?", "Laawol sends you a message on WhatsApp at each step. You can also type your tracking number on the tracking page without signing in."],
      ],
    },
    fr: {
      title: "Expédier vers l’Afrique depuis le Bronx, New York | Laawol",
      description: "Expédiez barils et colis vers l’Afrique de l’Ouest depuis le Bronx. Envois en Guinée et en Sierra Leone aujourd’hui. Autre pays : laissez votre WhatsApp.",
      h1: "Expédier vers l’Afrique depuis le Bronx",
      lead: "Expédiez barils, cartons et colis vers l’Afrique de l’Ouest depuis le Bronx et New York. Aujourd’hui, les entreprises sur Laawol envoient en Guinée et en Sierra Leone. Choisissez un autre pays et laissez votre numéro WhatsApp : on vous prévient quand une entreprise y envoie.",
      panel: "Au départ de New York aujourd’hui",
      panelPrice: ["Guinée et Sierra Leone", ""],
      panelNote: "Vous ne payez rien en envoyant la demande.",
      serviceType: "Expédition vers l’Afrique de l’Ouest depuis New York",
      compare: "Envoyer une demande de colis",
      rows: [
        ["Guinée, baril par mer", "{range:GN}", "Environ 21 à 28 jours"],
        ["Guinée, cartons, colis par avion et voitures", "L’entreprise vous envoie son prix", "L’entreprise confirme la date"],
        ["Sierra Leone, baril par mer", "{range:SL}", "L’entreprise confirme la date"],
        ["Sierra Leone, cartons par mer", "Prix selon la taille, l’entreprise vous envoie son prix", "L’entreprise confirme la date"],
        ["Un autre pays", "Laissez votre numéro WhatsApp", "On vous prévient quand une entreprise y envoie"],
      ],
      priceNote: "Prix des barils publiés par les entreprises sur Laawol, {asOf}. Chaque entreprise fixe son prix et peut le changer. Vous voyez toujours le prix du jour avant d’envoyer votre demande.",
      handover: "Pour la Guinée, déposez votre envoi dans le Bronx ou le Queens. Pour la Sierra Leone, déposez-le dans le Bronx ou demandez une collecte dans l’un des cinq arrondissements. Les entreprises qui envoient en Guinée viennent aussi chercher les envois à New York. Des frais peuvent s’appliquer, selon votre adresse.",
      words: {
        steps: [
          ["Dites ce que vous envoyez", "Choisissez barils, cartons ou autre chose, et le pays."],
          ["Envoyez votre demande", "Voyez les prix, envoyez votre demande et confirmez avec l’entreprise sur WhatsApp."],
          ["Remettez-le et suivez-le", "Déposez-le ou faites-le collecter à New York. Chaque étape arrive sur WhatsApp."],
        ],
        closingText: "Envoyez votre demande maintenant. Cela prend quelques minutes.",
      },
      faq: [
        ["Puis-je expédier vers l’Afrique depuis le Bronx ?", "Oui, vers la Guinée et vers la Sierra Leone. Vous pouvez déposer votre envoi dans le Bronx, et les entreprises peuvent aussi venir le chercher à New York."],
        ["Vers quels pays puis-je expédier depuis New York ?", "Aujourd’hui, les entreprises sur Laawol envoient en Guinée et en Sierra Leone. Vous pouvez choisir un autre pays et laisser votre numéro WhatsApp pour être prévenu quand une entreprise y envoie."],
        ["Combien coûte l’envoi d’un baril depuis le Bronx ?", "Un baril pour la Guinée par mer coûte {range:GN}, et un baril pour la Sierra Leone coûte {range:SL} ({asOf}). Chaque entreprise fixe son prix."],
        ["Comment remettre mon envoi ?", "Déposez-le dans le Bronx ou le Queens, ou demandez une collecte à New York. Des frais peuvent s’appliquer, selon votre adresse."],
        ["Dois-je payer en envoyant la demande ?", "Non. Vous ne payez rien en envoyant la demande. L’entreprise vous répond sur WhatsApp avec son prix."],
        ["Comment suivre mon envoi ?", "Laawol vous envoie un message WhatsApp à chaque étape. Vous pouvez aussi saisir votre numéro de suivi sur la page de suivi, sans vous connecter."],
      ],
    },
  },
];

// A general page shows the barrel prices of the route it names: one place for the numbers.
for (const r of ROUTES) {
  if (r.barrelFrom) r.barrelUsd = ROUTES.find((x) => x.id === r.barrelFrom).barrelUsd;
  r.barrelUsd ||= [];
  r.showsPrices ||= [r.id];
}

/** "$100 to $150", "$180" or "100 $ à 150 $" for the barrel prices of one route. */
export function priceRange(route, lang) {
  const money = (n) => (lang === "en" ? `$${n}` : `${n} $`);
  const low = Math.min(...route.barrelUsd); const high = Math.max(...route.barrelUsd);
  return low === high ? money(low) : lang === "en" ? `${money(low)} to ${money(high)}` : `${money(low)} à ${money(high)}`;
}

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
