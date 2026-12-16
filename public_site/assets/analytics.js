// Visitor analytics (owner, 2026-12-14: PostHog, free plan, US region).
// Owner, the same night: "turn it on for everyone" (recordings). Cookieless
// mode cannot record, so PostHog keeps its visitor id in the browser
// (storage plus one first-party cookie, see below). Runs only on the real site,
// never on a local preview, so tests never count as visitors. Loaded on
// every page by build-seo.mjs.
(function () {
  if (location.hostname !== "laawoldigital.com") return;
  // The privacy page promises to respect Global Privacy Control: do nothing.
  if (navigator.globalPrivacyControl === true) return;
  // PostHog's official loader (posthog.com/docs/libraries/js), unchanged.
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled getFeatureFlag onFeatureFlags identify alias people.set people.set_once group".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
  window.posthog.init("phc_kjjJXnWkVGk8bTQ9oLikoDxN59iNBi3rpAzJ2NnCSgqB", {
    api_host: "https://us.i.posthog.com",
    // Owner 2026-12-15: cookies are fine. One visitor id shared by
    // laawoldigital.com and customer.laawoldigital.com, so a visit that
    // moves from one to the other is one visit.
    persistence: "localStorage+cookie",
    cross_subdomain_cookie: true,
    person_profiles: "identified_only",
    capture_pageview: true,
    autocapture: true,
    // JavaScript errors and page speed (Core Web Vitals).
    capture_exceptions: true,
    capture_performance: {web_vitals: true},
    // Typed text is never recorded.
    session_recording: {maskAllInputs: true},
  });
  // Which language the visitor reads the page in.
  window.posthog.register({page_language: document.documentElement.lang || ""});
})();
