/* Homepage scroll story. 303 pictures in assets/story/f; the one shown follows the scroll position.
   Words are in both languages here because the page reloads when the language changes. */
(function(){
  var root=document.getElementById("story");if(!root)return;
  var N=303,BASE="assets/story/f/";
  // where each headline sits in the film (0..1)
  var STEPS=[{a:.03,b:.14,key:1},{a:.15,b:.275,key:61},{a:.345,b:.47,key:121},{a:.545,b:.665,key:182},{a:.74,b:.865,key:242},{a:.93,b:1.001,key:303}];
  var T={
    en:{steps:[
      ["One package. Many shipping companies.","Tell us what you are sending. The companies that ship to your country all see it."],
      ["Every company gives you its price.","You do not call around. The prices come to you, side by side."],
      ["Compare price, speed, sea or air.","See who is cheaper, who is faster, and who ships by boat or by plane."],
      ["You choose.","Pick the company you like. Your package goes with them."],
      ["Follow it from your phone.","See where your package is, from pickup to arrival."],
      ["Delivered. They get a WhatsApp message.","The person receiving it is told the moment it is ready."]],
      loading:"Loading…",cta:"Get prices",label:"How Laawol works"},
    fr:{steps:[
      ["Un colis. Plusieurs compagnies d’expédition.","Dites-nous ce que vous envoyez. Les compagnies qui desservent votre pays le voient toutes."],
      ["Chaque compagnie vous donne son prix.","Plus besoin d’appeler partout. Les prix viennent à vous, côte à côte."],
      ["Comparez le prix, le délai, bateau ou avion.","Voyez qui est moins cher, qui est plus rapide, et qui envoie par bateau ou par avion."],
      ["Vous choisissez.","Prenez la compagnie qui vous convient. Votre colis part avec elle."],
      ["Suivez-le depuis votre téléphone.","Voyez où se trouve votre colis, du dépôt à l’arrivée."],
      ["Livré. Ils reçoivent un message WhatsApp.","La personne qui le reçoit est prévenue dès qu’il est prêt."]],
      loading:"Chargement…",cta:"Voir les prix",label:"Comment fonctionne Laawol"}
  };
  var lang="fr";try{if(localStorage.getItem("laawol:lang")==="en")lang="en"}catch(_){}
  var t=T[lang],CTA="https://customer.laawoldigital.com/?service=barrel&lang="+lang;
  var stepsEl=root.querySelector(".story-steps"),intro=root.querySelector(".story-intro"),plain=document.getElementById("storyPlain"),loadEl=root.querySelector(".story-load"),bar=root.querySelector(".story-rail i"),stepEls=[];
  function src(i){return BASE+("00"+i).slice(-3)+".webp"}
  root.setAttribute("aria-label",t.label);loadEl.textContent=t.loading;
  t.steps.forEach(function(s,i){
    var d=document.createElement("div");d.className="story-step";
    d.innerHTML='<h2></h2><p></p>';
    d.querySelector("h2").textContent=s[0];d.querySelector("p").textContent=s[1];
    if(i===0||i===5){var a=document.createElement("a");a.className="story-cta";a.href=CTA;a.textContent=t.cta;d.appendChild(a)}
    stepsEl.appendChild(d);stepEls.push(d);
    if(plain){var f=document.createElement("figure");
      f.innerHTML='<img alt="" loading="lazy" width="1280" height="720"><figcaption><h2></h2><p></p></figcaption>';
      f.querySelector("img").src=src(STEPS[i].key);f.querySelector("h2").textContent=s[0];f.querySelector("p").textContent=s[1];plain.appendChild(f)}
  });
  if(matchMedia("(prefers-reduced-motion:reduce)").matches)return;

  var cv=root.querySelector("canvas"),ctx=cv.getContext("2d"),imgs=new Array(N+1),have=new Array(N+1);
  var target=0,cur=0,drawn=-1,raf=0,fallback=0,prev=0,started=false;
  function fitTop(){var h=document.querySelector(".site-header");root.style.setProperty("--story-top",(h?h.offsetHeight:0)+"px")}
  function nearest(i){if(have[i])return i;for(var d=1;d<N;d++){if(i-d>=1&&have[i-d])return i-d;if(i+d<=N&&have[i+d])return i+d}return 0}
  function draw(i){
    var k=nearest(i);if(!k||k===drawn)return;drawn=k;
    var im=imgs[k],iw=im.naturalWidth,ih=im.naturalHeight,dpr=Math.min(devicePixelRatio||1,2),w=Math.round(cv.clientWidth*dpr),h=Math.round(cv.clientHeight*dpr);
    if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
    var s=Math.max(w/iw,h/ih),dw=iw*s,dh=ih*s;
    ctx.imageSmoothingQuality="high";ctx.drawImage(im,(w-dw)/2,(h-dh)/2,dw,dh);
  }
  function paintText(p){
    // the first screen (the page's title, the line under it, the button) gives way to the first slide's words
    if(intro){var io=Math.max(0,Math.min(1,1-p/.03));intro.style.opacity=io;intro.style.transform="translateY("+((1-io)*18)+"px)";intro.style.visibility=io>0?"visible":"hidden"}
    for(var i=0;i<stepEls.length;i++){
      var s=STEPS[i],f=.03,o=0;
      if(p>=s.a&&p<=s.b){o=Math.min(1,(p-s.a)/f,(s.b-p)/f);if(i===5&&p>1-f)o=1;o=Math.max(0,o)}
      stepEls[i].style.opacity=o;stepEls[i].style.transform="translateY("+((1-o)*18)+"px)";
      stepEls[i].style.visibility=o>0?"visible":"hidden";
    }
    bar.style.transform="scaleY("+p+")";
  }
  // Eased by elapsed time, so it converges at any frame rate. Runs on the screen's own frames, with a timer
  // behind it in case frames are paused; it stops once it has arrived.
  function next(){if(raf||fallback)return;raf=requestAnimationFrame(tick);fallback=setTimeout(tick,60)}
  function tick(){
    cancelAnimationFrame(raf);clearTimeout(fallback);raf=fallback=0;
    var now=Date.now(),dt=Math.min(1000,now-(prev||now-16));prev=now;
    cur+=(target-cur)*(1-Math.exp(-dt/105));
    if(Math.abs(target-cur)<.05)cur=target;
    draw(Math.round(cur)+1);paintText(cur/(N-1));
    if(cur===target)prev=0;else next();
  }
  function onScroll(){
    var r=root.getBoundingClientRect(),top=parseFloat(getComputedStyle(root).getPropertyValue("--story-top"))||0;
    var p=Math.min(1,Math.max(0,(top-r.top)/(r.height-(innerHeight-top))));
    target=p*(N-1);next();
  }
  function load(i,cb){
    if(imgs[i]){cb&&cb();return}
    var im=new Image();imgs[i]=im;im.decoding="async";
    im.onload=function(){have[i]=true;cb&&cb()};im.onerror=function(){cb&&cb()};im.src=src(i);
  }
  function pass(step,done){
    var list=[];for(var i=1;i<=N;i+=step)if(!imgs[i])list.push(i);
    if(!imgs[N])list.push(N);
    var left=list.length;if(!left){done();return}
    list.forEach(function(i){load(i,function(){if(Math.abs(i-(Math.round(cur)+1))<step){drawn=-1;draw(Math.round(cur)+1)}if(--left===0)done()})});
  }
  function hideLoad(){loadEl.style.opacity=0;setTimeout(function(){loadEl.style.display="none"},400)}
  // Pictures are only fetched when the section is about to come on screen.
  function start(){
    if(started)return;started=true;
    load(1,function(){drawn=-1;onScroll()});
    pass(16,function(){hideLoad();drawn=-1;onScroll();pass(4,function(){pass(1,function(){})})});
    setTimeout(hideLoad,8000); // never stuck on loading
  }
  fitTop();paintText(0);
  if("IntersectionObserver" in window){new IntersectionObserver(function(e,o){if(e[0].isIntersecting){start();o.disconnect()}},{rootMargin:"150% 0px"}).observe(root)}else start();
  addEventListener("scroll",onScroll,{passive:true});
  addEventListener("resize",function(){fitTop();drawn=-1;onScroll()});
})();
