/* Homepage behavior: the booking panel's tabs, the motion that home.css
   describes (sections easing in, the WhatsApp chat typing), and the sea clip.
   Without this file the page is complete and still: the first tab works,
   every section and message is visible, the clip shows its poster. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- "From": the United States, or Guinea to the USA (by plane). From Guinea the only destination is the USA. ---- */
  var origin = document.getElementById("homeOrigin");
  var destination = document.getElementById("homeDestination");
  if (origin && destination) {
    var fromUsOptions = destination.innerHTML;
    var wayTexts = Array.prototype.slice.call(document.querySelectorAll("#pane-package [data-way]"));
    var showRoute = function () {
      var toUs = origin.value === "GN";
      if (toUs === (destination.value === "US")) return;
      if (toUs) {
        destination.textContent = "";
        destination.appendChild(new Option(origin.options[0].text, "US"));
      } else {
        destination.innerHTML = fromUsOptions;
      }
      wayTexts.forEach(function (node) { node.hidden = (node.getAttribute("data-way") === "to-us") !== toUs; });
    };
    origin.addEventListener("change", showRoute);
    // Back from the form: the browser puts the chosen "From" back by itself.
    window.addEventListener("pageshow", showRoute);
    showRoute();
  }

  /* ---- Tabs, with an underline that slides to the chosen one ---- */
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".a-tab"));
  var tabList = document.querySelector(".a-tabs");
  var ink = null;
  if (tabList && tabs.length) {
    ink = document.createElement("span");
    ink.className = "a-tab-ink";
    tabList.appendChild(ink);
    tabList.classList.add("has-ink");
  }
  function placeInk(tab) {
    if (!ink || !tab) return;
    var inset = 12;
    ink.style.width = Math.max(0, tab.offsetWidth - inset * 2) + "px";
    ink.style.transform = "translate(" + (tab.offsetLeft + inset) + "px," + (tab.offsetTop + tab.offsetHeight - tabList.clientHeight) + "px)";
  }
  function select(tab, focus) {
    tabs.forEach(function (other) {
      var on = other === tab;
      other.setAttribute("aria-selected", on ? "true" : "false");
      other.tabIndex = on ? 0 : -1;
      var pane = document.getElementById(other.getAttribute("aria-controls"));
      if (pane) pane.hidden = !on;
    });
    placeInk(tab);
    if (focus) tab.focus();
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () { select(tab, false); });
    tab.addEventListener("keydown", function (event) {
      var next = null;
      if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
      if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
      if (event.key === "Home") next = tabs[0];
      if (event.key === "End") next = tabs[tabs.length - 1];
      if (next) {
        event.preventDefault();
        select(next, true);
      }
    });
  });
  function currentTab() {
    return tabs.filter(function (t) { return t.getAttribute("aria-selected") === "true"; })[0] || tabs[0];
  }
  if (tabs.length) {
    placeInk(currentTab());
    window.addEventListener("resize", function () { placeInk(currentTab()); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { placeInk(currentTab()); });
  }

  /* ---- The sea clip (1 MB): never fetched on a phone (under 768px), with data saver on, or on a
     2G/3G connection, nor under reduced motion: the poster shows. Elsewhere the file is only
     requested once the clip is on screen, and it plays only while on screen. The box keeps its
     size either way (the poster fills it), so nothing moves. ---- */
  var video = document.querySelector(".a-j2 video");
  if (video) {
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || {};
    var light = (window.matchMedia && window.matchMedia("(max-width: 767px)").matches) ||
      conn.saveData === true || /^(slow-2g|2g|3g)$/.test(conn.effectiveType || "");
    if (reduce || light || !("IntersectionObserver" in window)) {
      video.removeAttribute("autoplay");
      video.removeAttribute("data-src");
    } else {
      var attached = false;
      new IntersectionObserver(function (entries) {
        var p;
        if (entries[0].isIntersecting && !document.hidden) {
          if (!attached) {
            attached = true;
            video.preload = "metadata";
            video.src = video.getAttribute("data-src");
          }
          p = video.play();
          if (p && p.catch) p.catch(function () {});
        } else {
          video.pause();
        }
      }).observe(video);
    }
  }

  if (reduce || !("IntersectionObserver" in window)) return;

  /* ---- Sections ease in once ---- */
  var root = document.documentElement;
  root.classList.add("a-motion");
  var reveals = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  var seen = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      seen.unobserve(entry.target);
      if (entry.target.querySelector(".a-chat")) playChat();
    });
  }, { rootMargin: "0px 0px -10% 0px", threshold: 0.08 });
  reveals.forEach(function (el) { seen.observe(el); });
  // Content is never left invisible: after 1.5 s everything shows, and it all shows the moment the
  // tab is hidden or shown again (an observer does not fire in a background tab).
  function revealAll() {
    reveals.forEach(function (el) { el.classList.add("is-in"); });
  }
  window.setTimeout(revealAll, 1500);
  document.addEventListener("visibilitychange", revealAll);

  /* ---- WhatsApp: messages arrive one by one ---- */
  var chat = document.querySelector(".a-chat");
  var messages = chat ? Array.prototype.slice.call(chat.querySelectorAll(".a-msg")) : [];
  var typing = null;
  var played = false;
  if (chat && messages.length) {
    typing = document.createElement("span");
    typing.className = "a-typing";
    typing.innerHTML = "<i></i><i></i><i></i>";
    chat.appendChild(typing);
  }
  function playChat() {
    if (played || !messages.length) return;
    played = true;
    var step = 0;
    function next() {
      if (step >= messages.length) {
        typing.classList.remove("is-on");
        return;
      }
      chat.insertBefore(typing, messages[step]);
      typing.classList.add("is-on");
      window.setTimeout(function () {
        typing.classList.remove("is-on");
        messages[step].classList.add("is-in");
        step += 1;
        window.setTimeout(next, 500);
      }, step === 0 ? 600 : 1100);
    }
    next();
  }
  // If the chat never scrolls into view, its messages still show.
  window.setTimeout(function () {
    if (!played) messages.forEach(function (m) { m.classList.add("is-in"); });
  }, 15000);
})();

/* ---- "Send a package on WhatsApp": a button on every page, above the
   assistant button. The words follow the visitor's chosen language, the same
   key i18n.js uses; the chat opens with the words that open the form. ---- */
(function () {
  "use strict";
  if (document.querySelector(".wa-send")) return;
  var lang = "fr";
  try { lang = localStorage.getItem("laawol:lang") === "en" ? "en" : "fr"; } catch (_) {}
  var words = lang === "en"
    ? { label: "Send a package on WhatsApp", short: "Send a package", text: "Send a package" }
    : { label: "Envoyer un colis sur WhatsApp", short: "Envoyer un colis", text: "Envoyer un colis" };
  var link = document.createElement("a");
  link.className = "wa-send";
  link.href = "https://wa.me/13475596214?text=" + encodeURIComponent(words.text);
  link.target = "_blank";
  link.rel = "noopener";
  link.setAttribute("aria-label", words.label);
  link.setAttribute("translate", "no");
  link.innerHTML =
    '<svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M16.04 3C9.4 3 4 8.4 4 15.03c0 2.12.55 4.19 1.6 6L4 28l7.17-1.57a12.03 12.03 0 0 0 4.87 1.02h.01C22.68 27.45 28 22.05 28 15.4 28 8.4 22.7 3 16.04 3Zm0 21.95h-.01a10 10 0 0 1-5.1-1.4l-.37-.22-3.78.83.85-3.68-.24-.38a9.95 9.95 0 0 1-1.53-5.3C5.86 9.36 10.4 5 16.05 5c2.67 0 5.18 1.04 7.06 2.93a9.92 9.92 0 0 1 2.93 7.05c0 5.5-4.5 9.97-10 9.97Zm5.48-7.47c-.3-.15-1.78-.88-2.05-.98-.28-.1-.48-.15-.68.15-.2.3-.78.98-.95 1.18-.18.2-.35.22-.65.08-.3-.15-1.27-.47-2.42-1.5a9.1 9.1 0 0 1-1.68-2.1c-.18-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.03-.53-.07-.15-.68-1.64-.93-2.25-.25-.58-.5-.5-.68-.51h-.58c-.2 0-.53.08-.8.38-.28.3-1.05 1.03-1.05 2.5s1.08 2.9 1.23 3.1c.15.2 2.1 3.2 5.08 4.5.7.3 1.26.48 1.7.62.72.23 1.37.2 1.88.12.57-.08 1.78-.73 2.03-1.43.25-.7.25-1.3.18-1.43-.08-.13-.28-.2-.58-.35Z"/></svg>' +
    '<span class="wa-send-text"></span>';
  link.querySelector(".wa-send-text").textContent = words.short;
  document.body.appendChild(link);

  /* ---- Fade the floating buttons while they would cover something. ONE IntersectionObserver whose
     "root" is the rectangle of the buttons themselves (the margins shrink the viewport down to it), over
     everything that must stay reachable. No scroll handler, no layout read per frame: the rectangle is
     measured when the page loads and when its size changes. ---- */
  if (!("IntersectionObserver" in window)) return;
  var WATCH = "form, input, select, textarea, button, .btn, .a-btn, .a-book-btn, .story-cta, .store-badge, .footer-bottom";
  var html = document.documentElement;
  var hits = [];
  var io = null;
  var timer = 0;
  function covered(entries) {
    entries.forEach(function (e) {
      var at = hits.indexOf(e.target);
      if (e.isIntersecting && at < 0) hits.push(e.target);
      if (!e.isIntersecting && at >= 0) hits.splice(at, 1);
    });
    html.classList.toggle("fab-hide", hits.length > 0);
  }
  function watch() {
    if (io) io.disconnect();
    hits = [];
    html.classList.remove("fab-hide");
    var boxes = [link].concat(Array.prototype.slice.call(document.querySelectorAll(".lc-fab")));
    var top = Infinity, left = Infinity, right = 0, bottom = 0, any = false;
    boxes.forEach(function (b) {
      var r = b.getBoundingClientRect();
      if (!r.width || !r.height) return;
      any = true;
      top = Math.min(top, r.top); left = Math.min(left, r.left); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
    });
    if (!any) return;
    var pad = 8, vw = html.clientWidth, vh = window.innerHeight;
    var margin = [-(top - pad), -(vw - right - pad), -(vh - bottom - pad), -(left - pad)].map(function (n) { return Math.round(Math.min(0, n)) + "px"; }).join(" ");
    io = new IntersectionObserver(covered, { rootMargin: margin, threshold: 0 });
    Array.prototype.forEach.call(document.querySelectorAll(WATCH), function (el) {
      if (el.closest(".wa-send, .lc-root, .mobile-menu, .site-header")) return;
      io.observe(el);
    });
  }
  function later() {
    window.clearTimeout(timer);
    timer = window.setTimeout(watch, 200);
  }
  watch();
  window.addEventListener("resize", later);
  window.addEventListener("orientationchange", later);
  window.addEventListener("load", later);
})();
