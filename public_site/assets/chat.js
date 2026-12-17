/* Laawol assistant: a floating helper that answers questions about the
   platform and walks visitors to the right page. Fully self-contained -
   the knowledge base lives here, nothing is sent anywhere, and it answers
   in the visitor's current language via LaawolI18n. The answer engine is
   one function (answerFor); swapping it for a backend call later changes
   nothing else. */
(function () {
  "use strict";

  var CUSTOMER = "https://customer.laawoldigital.com";

  // ---- Knowledge base ----------------------------------------------------
  // keywords are matched accent-insensitively in both languages.
  var INTENTS = [
    {
      id: "package",
      keywords: ["colis", "package", "parcel", "baril", "barrel", "tonneau",
        "drum", "fut", "carton", "box", "valise", "suitcase", "envoyer un colis",
        "send a package", "ship a barrel", "expedier un baril",
        "envoyer un baril", "fret", "freight", "kilo", "kg", "pound", "air",
        "avion", "mer", "sea", "bateau", "cargo"],
      fr: "Avec « Envoyer un colis », vous envoyez des barils, des cartons, des valises ou des colis, par mer ou par avion. Choisissez l’entreprise, voyez ses prix (par article, par taille de carton ou à la livre, par mer ou par avion) et votre total tout de suite, puis choisissez une heure de dépôt ou demandez un ramassage. Vous payez au comptoir, ou par carte si l’entreprise la propose.",
      en: "With Send a package you send barrels, boxes, suitcases or parcels, by sea or air. Pick the business, see its prices (per item, per box size or per pound, sea or air) and your total right away, then choose a drop-off time or ask for a pickup. You pay at the counter, or by card if the business offers it.",
      actions: [
        {fr: "Envoyer un colis", en: "Send a package", href: CUSTOMER + "/?service=barrel"},
        {fr: "Voir le service", en: "See the service", href: "services.html"},
      ],
    },
    {
      id: "cars",
      keywords: ["acheter", "achat", "buy", "voiture", "car", "vehicule",
        "vehicle", "annonce", "listing", "occasion"],
      fr: "Les entreprises inscrites publient des voitures vérifiées : photos, prix et informations de titre. Vous pouvez réserver un véhicule avec une caution avant l’achat.",
      en: "Registered businesses publish verified cars: photos, prices, and title information. You can hold a vehicle with a deposit before you buy.",
      actions: [
        {fr: "Voir les voitures", en: "Browse cars", href: CUSTOMER + "/?service=cars"},
      ],
    },
    {
      id: "transport",
      keywords: ["transporter", "transport", "envoyer une voiture", "ship a car",
        "move a car", "devis", "quote", "vehicule vers"],
      fr: "Pour expédier un véhicule vers l’Afrique de l’Ouest, décrivez la voiture et la destination : les entreprises couvrant ce pays vous envoient un devis, et vous suivez le transport jusqu’à l’arrivée.",
      en: "To ship a vehicle to West Africa, describe the car and destination: businesses covering that country send you quotes, and you track the move to arrival.",
      actions: [
        {fr: "Demander un devis", en: "Request a quote", href: CUSTOMER + "/?service=transport"},
      ],
    },
    {
      id: "parking",
      keywords: ["stationnement", "parking", "garer", "park", "place"],
      fr: "Le stationnement vous permet de réserver une place pour votre véhicule auprès d’une entreprise approuvée : choisissez une ville et des dates, puis préparez la réservation.",
      en: "Parking lets you reserve a space for your vehicle with an approved business: pick a city and dates, then prepare the reservation.",
      actions: [
        {fr: "Trouver un stationnement", en: "Find parking", href: CUSTOMER + "/?service=parking"},
      ],
    },
    {
      id: "tracking",
      keywords: ["suivi", "suivre", "track", "tracking", "commande", "order",
        "statut", "status", "ou est", "where is", "numero"],
      fr: "Chaque commande reçoit un numéro de suivi et son statut se met à jour à chaque étape — pris en charge, en transit, arrivé, livré. Connectez-vous pour voir toutes vos commandes.",
      en: "Every order gets a tracking number and its status updates at each step — picked up, in transit, arrived, delivered. Sign in to see all your orders.",
      actions: [
        {fr: "Suivre ma commande", en: "Track my order", href: "tracking.html"},
        {fr: "Ouvrir mon espace", en: "Open my account", href: CUSTOMER},
      ],
    },
    {
      id: "pricing",
      keywords: ["prix", "price", "cout", "cost", "combien", "how much",
        "tarif", "rate", "cher"],
      fr: "Les prix sont fixés par chaque entreprise et affichés avant toute demande : par baril, par article, par taille de carton ou à la livre pour les colis, sur devis pour le transport de véhicules. Vous comparez librement avant de choisir.",
      en: "Prices are set by each business and shown before you request anything: per barrel, per item, per box size or per pound for packages, by quote for vehicle transport. Compare freely before you choose.",
      actions: [
        {fr: "Comparer en ligne", en: "Compare online", href: CUSTOMER},
      ],
    },
    {
      id: "payment",
      keywords: ["payer", "payment", "paiement", "securise", "secure", "carte",
        "card", "rembours", "refund", "confiance", "trust", "arnaque", "scam"],
      fr: "Pour les colis, vous payez au comptoir, ou par carte si l’entreprise la propose. Pour les autres services, vous payez en ligne, de façon sécurisée, et l’argent est versé à l’entreprise via la plateforme. En cas de problème, l’assistance Laawol suit votre dossier — chaque commande garde son historique et ses reçus.",
      en: "For packages you pay at the counter, or by card if the business offers it. For other services you pay online, securely, and the money reaches the business through the platform. If something goes wrong, Laawol support follows your case — every order keeps its history and receipts.",
      actions: [
        {fr: "Nous contacter", en: "Contact us", href: "contact.html"},
      ],
    },
    {
      id: "partner",
      keywords: ["entreprise", "business", "inscrire", "register", "list",
        "partenaire", "partner", "vendre", "sell", "proposer", "offer",
        "rejoindre", "join"],
      fr: "Vous avez une entreprise ? Postulez une fois : créez le compte propriétaire, choisissez vos services, et passez la vérification (documents + Stripe). Les clients vous voient après approbation.",
      en: "Run a business? Apply once: create the owner account, pick your services, and complete verification (documents + Stripe). Customers see you after approval.",
      actions: [
        {fr: "Inscrire mon entreprise", en: "List my business", href: "partner.html"},
      ],
    },
    {
      id: "app",
      keywords: ["application", "app", "telecharger", "download", "android",
        "iphone", "ios", "mobile", "play store", "app store"],
      fr: "L’application Laawol regroupe tous les services : expédition, suivi, voitures et paiements, avec des notifications à chaque étape.",
      en: "The Laawol app brings every service together: shipping, tracking, cars, and payments, with notifications at each step.",
      actions: [
        {fr: "Télécharger l’application", en: "Get the app", href: "app.html"},
        {fr: "Continuer en ligne", en: "Continue online", href: CUSTOMER},
      ],
    },
    {
      id: "human",
      keywords: ["contact", "humain", "human", "aide", "help", "parler",
        "talk", "email", "equipe", "team", "question", "support"],
      fr: "Notre équipe répond par la page contact — et une fois connecté, chaque commande a son fil d’assistance directement dans votre espace.",
      en: "Our team answers through the contact page — and once signed in, every order has its own support thread right in your account.",
      actions: [
        {fr: "Parler à notre équipe", en: "Talk to our team", href: "contact.html"},
      ],
    },
    {
      id: "countries",
      keywords: ["pays", "country", "countries", "guinee", "guinea", "senegal",
        "mali", "gambie", "gambia", "destination", "desservi", "serve", "zone"],
      fr: "Les destinations dépendent des entreprises : chacune choisit les pays qu’elle dessert (Guinée, Sénégal, Mali, Gambie et d’autres). La liste complète, avec les prix, est visible en ligne.",
      en: "Destinations depend on the businesses: each chooses the countries it serves (Guinea, Senegal, Mali, Gambia, and more). The full list, with prices, is visible online.",
      actions: [
        {fr: "Voir les destinations", en: "See destinations", href: "services.html#destinations"},
      ],
    },
  ];

  var UI = {
    fr: {
      title: "Assistant Laawol",
      subtitle: "Réponses immédiates, 24h/24",
      hello: "Bonjour 👋 Je peux vous expliquer nos services et vous emmener au bon endroit. Que cherchez-vous ?",
      fallback: "Je n’ai pas bien saisi. Voici ce que je sais expliquer :",
      placeholder: "Écrivez votre question…",
      send: "Envoyer",
      open: "Ouvrir l’assistant",
      close: "Fermer l’assistant",
      chips: [
        ["Envoyer un colis", "colis"],
        ["Suivre ma commande", "suivi"],
        ["Acheter une voiture", "acheter voiture"],
        ["Inscrire mon entreprise", "inscrire entreprise"],
      ],
    },
    en: {
      title: "Laawol Assistant",
      subtitle: "Instant answers, 24/7",
      hello: "Hi 👋 I can explain our services and take you to the right place. What are you looking for?",
      fallback: "I didn’t quite catch that. Here’s what I can explain:",
      placeholder: "Type your question…",
      send: "Send",
      open: "Open the assistant",
      close: "Close the assistant",
      chips: [
        ["Send a package", "package"],
        ["Track my order", "track"],
        ["Buy a car", "buy car"],
        ["List my business", "register business"],
      ],
    },
  };

  function lang() {
    return (window.LaawolI18n && window.LaawolI18n.getLang &&
      window.LaawolI18n.getLang()) === "en" ? "en" : "fr";
  }
  // The app opens in the language of this page.
  function withLang(href) {
    if (href.indexOf(CUSTOMER) !== 0 || /[?&]lang=/.test(href)) return href;
    var rest = href.slice(CUSTOMER.length) || "/";
    return CUSTOMER + rest + (rest.indexOf("?") > -1 ? "&" : "?") + "lang=" + lang();
  }
  function norm(s) {
    return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
  function answerFor(text) {
    var q = " " + norm(text) + " ";
    var best = null, bestScore = 0;
    INTENTS.forEach(function (intent) {
      var score = 0;
      intent.keywords.forEach(function (k) {
        if (q.indexOf(norm(k)) > -1) score += k.length > 5 ? 2 : 1;
      });
      if (score > bestScore) { bestScore = score; best = intent; }
    });
    return bestScore > 0 ? best : null;
  }

  // ---- UI ----------------------------------------------------------------
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Project values come from assets/site-config.js (the single source).
  var SITE = window.LAAWOL_CONFIG;
  var API = SITE.functionsBaseUrl + "/assistantChat";
  var history = []; // rolling {role, content} turns sent to the backend

  // assistantChat refuses a call without a valid App Check token (otherwise
  // anyone could use it as a free AI relay by faking the Origin header). The
  // token comes from the same Firebase web app and reCAPTCHA Enterprise key
  // partner.html already uses on this domain; the SDK is loaded only when a
  // visitor actually asks something. If it cannot load (blocked, offline),
  // the request goes without the header, the server says fallback, and the
  // built-in answers take over - the bubble never breaks.
  var FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  var FIREBASE_CONFIG = SITE.firebase;
  var APP_CHECK_SITE_KEY = SITE.appCheckSiteKey;
  var appCheckReady = null;

  function appCheckInstance() {
    if (!appCheckReady) {
      appCheckReady = Promise.all([
        import(FIREBASE_SDK + "firebase-app.js"),
        import(FIREBASE_SDK + "firebase-app-check.js"),
      ]).then(function (mods) {
        var appMod = mods[0], checkMod = mods[1];
        var apps = appMod.getApps();
        var app = apps.length ? apps[0] : appMod.initializeApp(FIREBASE_CONFIG);
        // partner.html may have initialized App Check already; the SDK hands
        // back that instance when the provider (same site key) matches.
        var appCheck = checkMod.initializeAppCheck(app, {
          provider: new checkMod.ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
          isTokenAutoRefreshEnabled: true,
        });
        return {appCheck: appCheck, getToken: checkMod.getToken};
      });
      appCheckReady.catch(function () { appCheckReady = null; });
    }
    return appCheckReady;
  }

  function requestHeaders() {
    var base = {"Content-Type": "application/json"};
    return appCheckInstance().then(function (ctx) {
      return ctx.getToken(ctx.appCheck, false);
    }).then(function (result) {
      if (result && result.token) base["X-Firebase-AppCheck"] = result.token;
      return base;
    }).catch(function () {
      return base;
    });
  }

  var root, panel, log, input, open = false;

  function pushBubble(kind, html) {
    var b = el("div", "lc-msg " + kind, html);
    log.appendChild(b);
    log.scrollTop = log.scrollHeight;
    return b;
  }
  function pushBot(intent) {
    var L = lang();
    var html = esc(intent[L]);
    if (intent.actions && intent.actions.length) {
      html += '<span class="lc-actions">' + intent.actions.map(function (a) {
        return '<a class="lc-action" href="' + withLang(a.href) + '">' + esc(a[L]) + "</a>";
      }).join("") + "</span>";
    }
    pushBubble("bot", html);
  }
  function pushChips() {
    var L = lang();
    var wrap = el("div", "lc-chips");
    UI[L].chips.forEach(function (c) {
      var chip = el("button", "lc-chip", esc(c[0]));
      chip.type = "button";
      chip.addEventListener("click", function () { ask(c[1], c[0]); });
      wrap.appendChild(chip);
    });
    log.appendChild(wrap);
    log.scrollTop = log.scrollHeight;
  }
  function localFallback(query) {
    var L = lang();
    var intent = answerFor(query);
    if (intent) {
      pushBot(intent);
    } else {
      pushBubble("bot", esc(UI[L].fallback));
      pushChips();
    }
  }

  // Renders an AI reply: text stays text, any approved-domain URL becomes an
  // action pill instead of a raw link in the middle of a sentence.
  function pushAi(reply) {
    var urls = [];
    var text = reply.replace(/https?:\/\/[^\s)\]]+/g, function (u) {
      var clean = u.replace(/[.,;!?]+$/, "");
      if (/laawoldigital\.com/.test(clean) && urls.indexOf(clean) < 0 &&
          urls.length < 3) urls.push(clean);
      return "";
    }).replace(/[ \t]{2,}/g, " ").replace(/\(\s*\)/g, "").trim();
    // Emails must reach the visitor's mail app, so linkify them after
    // escaping (escaping first keeps the reply text untrusted-safe).
    var html = esc(text).replace(
        /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
        function (m) { return '<a href="mailto:' + m + '">' + m + "</a>"; });
    if (urls.length) {
      html += '<span class="lc-actions">' + urls.map(function (u) {
        var label = u.indexOf("customer.") > -1 ?
          (lang() === "en" ? "Open Laawol online" : "Ouvrir Laawol en ligne") :
          u.split("/").pop().replace(".html", "") || "laawoldigital.com";
        return '<a class="lc-action" href="' + withLang(u) + '">' + esc(label) + "</a>";
      }).join("") + "</span>";
    }
    pushBubble("bot", html);
  }

  function ask(query, displayText) {
    pushBubble("me", esc(displayText || query));
    history.push({role: "user", content: query});
    if (history.length > 8) history = history.slice(-8);

    var typing = pushBubble("bot lc-typing", "<i></i><i></i><i></i>");
    var controller = ("AbortController" in window) ? new AbortController() : null;
    var timer = window.setTimeout(function () {
      if (controller) controller.abort();
    }, 15000);

    var body = JSON.stringify({messages: history, lang: lang()});
    requestHeaders().then(function (headers) {
      return fetch(API, {
        method: "POST",
        headers: headers,
        body: body,
        signal: controller && controller.signal,
      });
    }).then(function (r) {
      return r.json().then(function (data) {
        return {ok: r.ok, data: data};
      });
    }).then(function (out) {
      window.clearTimeout(timer);
      typing.remove();
      if (out.ok && out.data && out.data.reply) {
        history.push({role: "assistant", content: out.data.reply});
        pushAi(out.data.reply);
      } else {
        localFallback(query);
      }
    }).catch(function () {
      window.clearTimeout(timer);
      typing.remove();
      localFallback(query);
    });
  }

  function build() {
    root = el("div", "lc-root");
    root.setAttribute("data-notranslate", "true");
    var L = lang();

    var fab = el("button", "lc-fab");
    fab.type = "button";
    fab.setAttribute("aria-label", UI[L].open);
    fab.innerHTML =
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
      '<path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/>' +
      '<path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/></svg>';

    panel = el("div", "lc-panel");
    panel.innerHTML =
      '<div class="lc-head"><div><b>' + esc(UI[L].title) + "</b>" +
      "<small>" + esc(UI[L].subtitle) + "</small></div>" +
      '<button type="button" class="lc-x" aria-label="' + esc(UI[L].close) +
      '">×</button></div>' +
      '<div class="lc-log"></div>' +
      '<form class="lc-form"><input type="text" class="lc-in" placeholder="' +
      esc(UI[L].placeholder) + '" aria-label="' + esc(UI[L].placeholder) +
      '"/><button type="submit" class="lc-send">' + esc(UI[L].send) +
      "</button></form>";

    root.appendChild(panel);
    root.appendChild(fab);
    document.body.appendChild(root);

    log = panel.querySelector(".lc-log");
    input = panel.querySelector(".lc-in");

    function toggle(want) {
      open = want === undefined ? !open : want;
      panel.classList.toggle("open", open);
      document.documentElement.classList.toggle("chat-open", open);
      fab.classList.toggle("open", open);
      if (open && !log.childElementCount) {
        pushBubble("bot", esc(UI[lang()].hello));
        pushChips();
      }
      if (open) input.focus();
    }
    fab.addEventListener("click", function () { toggle(); });
    // On phones the round button is gone: the assistant opens from the menu and from the footer.
    var entry = lang() === "en" ? "Ask a question" : "Poser une question";
    var menu = document.getElementById("mobileMenu");
    if (menu) {
      var item = el("button", "menu-assistant", esc(entry));
      item.type = "button";
      item.addEventListener("click", function () {
        menu.classList.remove("open");
        document.documentElement.classList.remove("menu-open");
        var t = document.getElementById("navToggle");
        if (t) t.setAttribute("aria-expanded", "false");
        toggle(true);
      });
      menu.appendChild(item);
    }
    var cols = document.querySelectorAll(".site-footer .footer-col");
    if (cols.length) {
      var foot = el("a", "", esc(UI[lang()].title));
      foot.href = "#assistant";
      foot.addEventListener("click", function (e) { e.preventDefault(); toggle(true); });
      cols[cols.length - 1].appendChild(foot);
    }
    panel.querySelector(".lc-x").addEventListener("click", function () { toggle(false); });
    panel.querySelector(".lc-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value.trim();
      if (!v) return;
      input.value = "";
      ask(v);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build, {once: true});
  } else {
    build();
  }
})();
