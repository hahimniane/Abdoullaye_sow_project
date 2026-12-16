// Visitor analytics on the CUSTOMER site only (owner 2026-12-15: see whether
// visitors finish a request or create an account). Same PostHog project as
// the public site (public_site/assets/analytics.js). This site shows people's
// names, numbers and addresses, so recordings hide ALL text and everything
// typed: we see the steps and the taps, never the details. Uses one first-party cookie shared with the public site.
// Never runs on the business or admin consoles, nor on a local copy.
(function () {
  if (location.hostname !== "customer.laawoldigital.com") return;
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
    // One page, many steps: count each address change as a page view.
    capture_pageview: "history_change",
    autocapture: true,
    mask_all_text: true,
    session_recording: {maskAllInputs: true, maskTextSelector: "*"},
    // Owner 2026-12-15: see JavaScript errors and page speed. Errors carry a
    // message and a stack, never form values; vitals are timings only.
    capture_exceptions: true,
    capture_performance: {web_vitals: true},
  });
  window.posthog.register({page_language: document.documentElement.lang || "", site: "customer"});
})();
