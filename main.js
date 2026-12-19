// Couleur du site choisie par le visiteur, et mode clair / sombre.
// Les couleurs sont des variables CSS (<style id="palette">) : une valeur claire, et une valeur
// sombre pour celles qui changent. Le mode se règle par data-mode sur <html>. Une couleur choisie
// fait tourner toute la palette autour de sa teinte (espace OKLCH, luminosité perçue conservée) :
// les contrastes du design d'origine restent les mêmes.
var couleurs = (function () {
  var BASE = '#1d5fd1';
  var CLE = 'mcisse-couleur';
  var CLE_CSS = 'mcisse-teinte-css';
  var choisie = null;
  var rotation = 0;
  var intensite = 1;
  var palette = null;
  // Mode d'affichage : 'systeme' suit le réglage de l'appareil, sinon 'clair' ou 'sombre'.
  var CLE_MODE = 'mcisse-mode';
  var mode = 'systeme';
  var sombre = false;
  var systeme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function lineaire(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function gamma(c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }

  function versOklch(r, g, b) {
    r = lineaire(r); g = lineaire(g); b = lineaire(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    var L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    var A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    var B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return [L, Math.sqrt(A * A + B * B), Math.atan2(B, A)];
  }

  function versRgb(L, C, H) {
    var A = C * Math.cos(H), B = C * Math.sin(H);
    var l = L + 0.3963377774 * A + 0.2158037573 * B;
    var m = L - 0.1055613458 * A - 0.0638541728 * B;
    var s = L - 0.0894841775 * A - 1.2914855480 * B;
    l = l * l * l; m = m * m * m; s = s * s * s;
    return [
      gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      gamma(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
    ];
  }

  function horsGamut(c) { return c[0] < -0.001 || c[0] > 1.001 || c[1] < -0.001 || c[1] > 1.001 || c[2] < -0.001 || c[2] > 1.001; }

  function lire(texte) {
    var t = texte.toLowerCase();
    if (t.charAt(0) === '#') {
      t = t.slice(1);
      if (t.length < 5) t = t.replace(/./g, '$&$&');
      return [parseInt(t.slice(0, 2), 16), parseInt(t.slice(2, 4), 16), parseInt(t.slice(4, 6), 16),
        t.length === 8 ? parseInt(t.slice(6, 8), 16) / 255 : 1];
    }
    var n = t.match(/[\d.]+%?/g);
    if (!n || n.length < 3) return null;
    var a = n.length > 3 ? (n[3].slice(-1) === '%' ? parseFloat(n[3]) / 100 : parseFloat(n[3])) : 1;
    return [parseFloat(n[0]), parseFloat(n[1]), parseFloat(n[2]), a];
  }

  function hex(v) { var h = Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16); return h.length < 2 ? '0' + h : h; }
  function octet(v) { return Math.round(Math.min(1, Math.max(0, v)) * 255); }

  // Une couleur tournée vers la teinte choisie.
  function tourner(texte) {
    var c = lire(texte);
    if (!c) return texte;
    var o = versOklch(c[0], c[1], c[2]);
    var H = o[2] + rotation, C = o[1] * intensite;
    var rgb = versRgb(o[0], C, H);
    // Hors de l'espace sRGB : on baisse la saturation jusqu'à rentrer dedans.
    if (horsGamut(rgb)) {
      var bas = 0, haut = C;
      for (var i = 0; i < 14; i++) {
        var mil = (bas + haut) / 2;
        if (horsGamut(versRgb(o[0], mil, H))) haut = mil; else bas = mil;
      }
      rgb = versRgb(o[0], bas, H);
    }
    return c[3] < 1
      ? 'rgba(' + octet(rgb[0]) + ', ' + octet(rgb[1]) + ', ' + octet(rgb[2]) + ', ' + c[3] + ')'
      : '#' + hex(rgb[0]) + hex(rgb[1]) + hex(rgb[2]);
  }

  // Palette d'origine : les déclarations des deux blocs (clair, puis sombre) de <style id="palette">.
  function lirePalette() {
    palette = [[], []];
    var el = document.getElementById('palette');
    var blocs = el ? el.textContent.match(/\{[^}]*\}/g) || [] : [];
    for (var b = 0; b < 2 && b < blocs.length; b++) {
      blocs[b].replace(/(--[\w-]+)\s*:\s*([^;}]+)/g, function (m, nom, v) { palette[b].push([nom, v.trim()]); });
    }
  }

  // La palette tournée, en CSS. Le sélecteur pèse plus que celui de la palette d'origine :
  // le script en tête de page pose cette feuille avant elle, depuis la dernière visite.
  function feuille() {
    if (!palette) lirePalette();
    var css = '';
    var selecteurs = ['html:root', 'html:root[data-mode="sombre"]'];
    for (var b = 0; b < 2; b++) {
      css += selecteurs[b] + '{';
      for (var i = 0; i < palette[b].length; i++) {
        // --m- : couleurs de marque (WhatsApp, e-mail…), elles ne suivent pas la teinte.
        if (palette[b][i][0].indexOf('--m-') === 0) continue;
        css += palette[b][i][0] + ':' + tourner(palette[b][i][1]) + ';';
      }
      css += '}';
    }
    return css;
  }

  function peindre() {
    var st = document.getElementById('teinte-css');
    if (choisie) {
      var css = feuille();
      if (!st) { st = document.createElement('style'); st.id = 'teinte-css'; document.head.appendChild(st); }
      st.textContent = css;
      try { localStorage.setItem(CLE_CSS, css); } catch (e) {}
    } else {
      if (st) st.parentNode.removeChild(st);
      try { localStorage.removeItem(CLE_CSS); } catch (e) {}
    }
    if (typeof teinter === 'function') teinter(true);
  }

  // Une couleur choisie, ou null pour revenir aux couleurs d'origine.
  function choisir(couleur) {
    // Un choix direct annule la mise à jour encore en attente du sélecteur libre.
    if (image) { cancelAnimationFrame(image); image = 0; }
    couleur = couleur ? String(couleur).toLowerCase() : null;
    if (couleur === BASE) couleur = null;
    if (couleur === choisie) return;
    if (couleur) {
      var c = lire(couleur), b = lire(BASE);
      var oc = versOklch(c[0], c[1], c[2]), ob = versOklch(b[0], b[1], b[2]);
      rotation = oc[2] - ob[2];
      intensite = Math.min(1.25, oc[1] / ob[1]);
    }
    choisie = couleur;
    try { if (couleur) localStorage.setItem(CLE, couleur); else localStorage.removeItem(CLE); } catch (e) {}
    peindre();
  }

  var enAttente = null;
  var image = 0;
  // Pendant qu'on fait glisser le sélecteur : une mise à jour par image, pas plus.
  function suivre(couleur) {
    enAttente = couleur;
    if (image) return;
    image = requestAnimationFrame(function () { image = 0; choisir(enAttente); });
  }

  function appliquerMode() {
    sombre = mode === 'sombre' || (mode === 'systeme' && !!(systeme && systeme.matches));
    document.documentElement.setAttribute('data-mode', sombre ? 'sombre' : 'clair');
    if (typeof teinter === 'function') teinter(true);
  }

  // m : 'systeme', 'clair' ou 'sombre'.
  function choisirMode(m) {
    mode = m === 'clair' || m === 'sombre' ? m : 'systeme';
    try { if (mode === 'systeme') localStorage.removeItem(CLE_MODE); else localStorage.setItem(CLE_MODE, mode); } catch (e) {}
    appliquerMode();
  }

  try { mode = localStorage.getItem(CLE_MODE) || 'systeme'; } catch (e) {}
  if (systeme) {
    var suivreSysteme = function () {
      if (mode !== 'systeme') return;
      var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (document.startViewTransition && !calme && !document.hidden) document.startViewTransition(appliquerMode);
      else appliquerMode();
    };
    if (systeme.addEventListener) systeme.addEventListener('change', suivreSysteme);
    else if (systeme.addListener) systeme.addListener(suivreSysteme);
  }

  return {
    base: BASE,
    choisir: choisir,
    choisirMode: choisirMode,
    appliquerMode: appliquerMode,
    mode: function () { return mode; },
    sombre: function () { return sombre; },
    suivre: suivre,
    actuelle: function () { return choisie || BASE; },
    memorisee: function () { try { return localStorage.getItem(CLE); } catch (e) { return null; } }
  };
})();

// Pastille qui glisse sous le lien actif, dans la barre flottante et la barre d'onglets mobile.
var pastilles = (function () {
  var barres = [];
  var courant = '';

  function creer(boite, choisir) {
    if (!boite) return;
    var pill = document.createElement('span');
    pill.className = 'pill';
    pill.setAttribute('aria-hidden', 'true');
    boite.insertBefore(pill, boite.firstChild);
    barres.push({ pill: pill, choisir: choisir, visible: false });
  }

  var bar = document.querySelector('.bar');
  creer(bar, function (active) {
    return document.querySelector('.bar a.item[data-nav="' + active + '"]');
  });
  creer(document.querySelector('.tabbar > div.glass'), function (active) {
    return document.querySelector('.tabbar div.glass .tab[data-nav="' + active + '"]');
  });

  function placer() {
    for (var i = 0; i < barres.length; i++) {
      var b = barres[i];
      var s = b.pill.style;
      var el = courant ? b.choisir(courant) : null;
      if (!el || !el.offsetWidth) {
        s.opacity = '0';
        b.visible = false;
        continue;
      }
      // Première apparition : la pastille se pose sans glisser depuis le bord.
      if (!b.visible) s.transition = 'opacity .2s ease';
      var r = el.getBoundingClientRect();
      var o = b.pill.parentNode.getBoundingClientRect();
      s.width = r.width + 'px';
      s.height = r.height + 'px';
      s.transform = 'translate(' + (r.left - o.left) + 'px,' + (r.top - o.top) + 'px)';
      if (!b.visible) {
        void b.pill.offsetWidth;
        s.transition = '';
      }
      s.opacity = '1';
      b.visible = true;
    }
  }

  if (barres.length) document.documentElement.classList.add('pill-ready');
  window.addEventListener('resize', placer);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placer);
  // La barre change de forme en haut de page : on recale la pastille une fois la transformation finie.
  if (bar) bar.addEventListener('transitionend', function (e) {
    if (/^(max-width|padding|gap|margin)/.test(e.propertyName)) placer();
  });

  return function (active) {
    if (active === courant) return;
    courant = active;
    placer();
  };
})();

// Couleur de la barre d'état (Safari, Chrome Android, site installé) : celle de la section
// qui passe sous le haut de l'écran. Safari sur iOS 26 lit le fond de page, les autres theme-color.
var teinter = (function () {
  var teintes = [
    ['top', '--x-495bb2', 'fonce'], ['intro', '--f-f4f7f9', 'clair'], ['offre', '--f-ffffff', 'clair'],
    ['projets', '--x-4558b0', 'fonce'], ['realisations', '--f-ffffff', 'clair'], ['methode', '--f-f4f7f9', 'clair'],
    ['parcours', '--f-ffffff', 'clair'], ['contact', '--x-4564b7', 'fonce']
  ];
  var meta = document.querySelector('meta[name="theme-color"]');
  var actuelle = '';
  // forcer : la couleur du site vient de changer, on repeint même sans changer de section.
  return function (forcer) {
    var choix = teintes[0];
    for (var i = 0; i < teintes.length; i++) {
      var el = document.getElementById(teintes[i][0]);
      if (el && el.getBoundingClientRect().top <= 1) choix = teintes[i];
    }
    if (choix[1] === actuelle && !forcer) return;
    actuelle = choix[1];
    document.body.style.backgroundColor = 'var(' + choix[1] + ')';
    if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue(choix[1]).trim());
    document.documentElement.setAttribute('data-tint', couleurs.sombre() ? 'fonce' : choix[2]);
  };
})();

// Met en avant, dans les barres de navigation, la section affichée à l'écran.
(function () {
  var plan = [
    ['offre', 'offre'],
    ['projets', 'projets'],
    ['realisations', 'projets'],
    ['methode', 'methode'],
    ['parcours', 'parcours'],
    ['contact', 'contact']
  ];

  function suivre() {
    var ligne = window.innerHeight * 0.4;
    var active = '';
    for (var i = 0; i < plan.length; i++) {
      var el = document.getElementById(plan[i][0]);
      if (!el) continue;
      var r = el.getBoundingClientRect();
      if (r.top <= ligne && r.bottom > ligne) active = plan[i][1];
    }
    var fin = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (fin) active = 'contact';
    // En haut de page : l'onglet Accueil est actif.
    var heros = document.getElementById('top');
    if (!active && heros && heros.getBoundingClientRect().bottom > ligne) active = 'top';
    // Le menu du haut se transforme en barre flottante une fois le logo et le bouton Contact sortis de l'écran.
    var menu = document.querySelector('.topbar');
    document.documentElement.setAttribute('data-bar', menu && menu.getBoundingClientRect().bottom < 30 ? 'on' : 'off');
    document.documentElement.setAttribute('data-section', active);
    teinter();
    var liens = document.querySelectorAll('[data-nav]');
    for (var j = 0; j < liens.length; j++) {
      if (liens[j].getAttribute('data-nav') === active) liens[j].setAttribute('aria-current', 'location');
      else liens[j].removeAttribute('aria-current');
    }
    pastilles(active);
  }

  window.addEventListener('scroll', suivre, { passive: true });
  window.addEventListener('resize', suivre);
  suivre();
})();

// Fait apparaître les étapes de la méthode et le titre du contact à leur arrivée à l'écran.
// Sans IntersectionObserver ou avec « réduire les animations », tout reste visible d'emblée.
(function () {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var cibles = [];
  var blocs = document.querySelectorAll('[data-reveal]');
  for (var i = 0; i < blocs.length; i++) {
    if (blocs[i].tagName === 'H2') cibles.push(blocs[i]);
    else cibles.push.apply(cibles, blocs[i].children);
  }

  // Ce qui est déjà à l'écran au chargement s'affiche sans animation.
  var restant = [];
  for (var j = 0; j < cibles.length; j++) {
    var r = cibles[j].getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) cibles[j].classList.add('in');
    else restant.push(cibles[j]);
  }

  var obs = new IntersectionObserver(function (entrees) {
    var rang = 0;
    for (var k = 0; k < entrees.length; k++) {
      if (!entrees[k].isIntersecting) continue;
      var el = entrees[k].target;
      if (el.tagName === 'LI') el.style.setProperty('--d', Math.min(rang++ * 70, 280) + 'ms');
      el.classList.add('in');
      obs.unobserve(el);
    }
  }, { rootMargin: '0px 0px -12% 0px' });

  for (var n = 0; n < restant.length; n++) obs.observe(restant[n]);
  document.documentElement.classList.add('motion');
})();

// Méthode en masonry : la grille a des rangées de 1px, chaque étape en occupe autant que sa hauteur.
// Chaque carte se pose ainsi dans la première place libre, sans trou sous les plus courtes.
(function () {
  var grille = document.querySelector('.maconnerie');
  if (!grille) return;
  var ESPACE = 12;
  function poser(carte) {
    // offsetHeight ignore le décalage d'apparition et le léger zoom au survol.
    carte.style.gridRowEnd = 'span ' + (carte.offsetHeight + ESPACE);
  }
  function caler() {
    var cartes = grille.children;
    var i;
    for (i = 0; i < cartes.length; i++) cartes[i].style.minHeight = '';
    // Escalier calculé depuis le contenu : base = la carte la plus haute, chaque marche ≈ 23 % de la base.
    // Les rangées alternent (montée puis descente), les colonnes restent ainsi équilibrées.
    var cols = getComputedStyle(grille).gridTemplateColumns.split(' ').length;
    if (cols > 1) {
      var base = 0;
      for (i = 0; i < cartes.length; i++) base = Math.max(base, cartes[i].offsetHeight);
      var marche = Math.round(base * 0.23);
      for (i = 0; i < cartes.length; i++) {
        var col = i % cols, rang = Math.floor(i / cols);
        var pas = rang % 2 ? cols - 1 - col : col;
        cartes[i].style.minHeight = (base + pas * marche) + 'px';
      }
    }
    for (i = 0; i < cartes.length; i++) poser(cartes[i]);
    // Bas des colonnes à la même ligne : la dernière carte de chaque colonne s'allonge jusqu'à la plus basse.
    var dernieres = {}, bas = 0;
    for (i = 0; i < cartes.length; i++) {
      dernieres[cartes[i].offsetLeft] = cartes[i];
      bas = Math.max(bas, cartes[i].offsetTop + cartes[i].offsetHeight);
    }
    var cles = Object.keys(dernieres);
    if (cles.length < 2) return;
    for (i = 0; i < cles.length; i++) {
      var c = dernieres[cles[i]], manque = bas - c.offsetTop - c.offsetHeight;
      if (manque < 1) continue;
      c.style.minHeight = (c.offsetHeight + manque) + 'px';
      poser(c);
    }
  }
  caler();
  window.addEventListener('resize', caler);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(caler);
})();

// Mémorise le choix de langue quand le visiteur clique sur FR ou EN.
(function () {
  var liens = document.querySelectorAll('a[hreflang]');
  for (var i = 0; i < liens.length; i++) {
    liens[i].addEventListener('click', function () {
      try { localStorage.setItem('mcisse-lang', this.getAttribute('hreflang')); } catch (e) {}
    });
  }
})();

// Bouton palette du menu : ouvre le nuancier, la couleur s'applique à mesure qu'on la choisit.
(function () {
  var boutons = document.querySelectorAll('[data-teinte]');
  var en = document.documentElement.lang === 'en';
  var mots = en
    ? { titre: 'Pick a colour', libre: 'Any colour', origine: 'Reset', affichage: 'Appearance', modes: [['systeme', 'System'], ['clair', 'Light'], ['sombre', 'Dark']] }
    : { titre: 'Choisissez une couleur', libre: 'Couleur libre', origine: 'Réinitialiser', affichage: 'Affichage', modes: [['systeme', 'Système'], ['clair', 'Clair'], ['sombre', 'Sombre']] };
  var nuances = [
    ['#0e8c82', en ? 'Teal' : 'Sarcelle'], ['#2f8f46', en ? 'Green' : 'Vert'],
    ['#d9822b', en ? 'Amber' : 'Ambre'], ['#e0533d', en ? 'Coral' : 'Corail'],
    ['#c42e6b', en ? 'Raspberry' : 'Framboise'], ['#7044c9', 'Violet'], ['#56606b', 'Graphite']
  ];

  couleurs.appliquerMode();
  var memo = couleurs.memorisee();
  if (memo) couleurs.choisir(memo);
  if (!boutons.length) return;

  var panneau = document.createElement('div');
  panneau.className = 'teinte glass';
  panneau.id = 'teinte';
  panneau.setAttribute('role', 'dialog');
  panneau.setAttribute('aria-label', mots.titre);
  panneau.hidden = true;
  // En haut : le mode d'affichage (système, clair, sombre), puis le nuancier.
  var html = '<p class="teinte-titre">' + mots.affichage + '</p><div class="teinte-mode" role="group" aria-label="' + mots.affichage + '">';
  for (var m = 0; m < mots.modes.length; m++) {
    html += '<button type="button" data-mode="' + mots.modes[m][0] + '">' + mots.modes[m][1] + '</button>';
  }
  html += '</div><p class="teinte-titre">' + mots.titre + '</p><div class="teinte-nuancier">';
  for (var i = 0; i < nuances.length; i++) {
    html += '<button type="button" class="teinte-pastille" data-couleur="' + nuances[i][0] + '" aria-label="' + nuances[i][1] + '" style="--c: ' + nuances[i][0] + '"></button>';
  }
  html += '<label class="teinte-pastille teinte-libre" title="' + mots.libre + '"><input type="color" aria-label="' + mots.libre + '"></label></div>'
    + '<button type="button" class="teinte-origine"><span aria-hidden="true" style="--c: ' + couleurs.base + '"></span>' + mots.origine + '</button>';
  panneau.innerHTML = html;
  document.body.appendChild(panneau);

  var libre = panneau.querySelector('input[type="color"]');
  var pastilles = panneau.querySelectorAll('[data-couleur]');
  var origine = panneau.querySelector('.teinte-origine');
  var modes = panneau.querySelectorAll('[data-mode]');
  var ouvreur = null;

  function marquer() {
    for (var j = 0; j < modes.length; j++) modes[j].setAttribute('aria-pressed', modes[j].getAttribute('data-mode') === couleurs.mode() ? 'true' : 'false');
    var c = couleurs.actuelle();
    var connue = c === couleurs.base;
    for (var i = 0; i < pastilles.length; i++) {
      var oui = pastilles[i].getAttribute('data-couleur') === c;
      if (oui) connue = true;
      pastilles[i].setAttribute('aria-pressed', oui ? 'true' : 'false');
    }
    libre.parentNode.classList.toggle('choisie', !connue);
    if (!connue) libre.parentNode.style.setProperty('--c', c);
    libre.value = c;
    origine.disabled = c === couleurs.base;
  }

  function placer() {
    if (!ouvreur) return;
    var r = ouvreur.getBoundingClientRect();
    var l = panneau.offsetWidth;
    // Bouton à gauche de l'écran : le nuancier s'ouvre vers la droite, et inversement.
    var aGauche = r.left + r.width / 2 < window.innerWidth / 2;
    var gauche = Math.min(window.innerWidth - l - 12, Math.max(12, aGauche ? r.left : r.right - l));
    panneau.style.left = gauche + 'px';
    panneau.style.transformOrigin = aGauche ? 'top left' : 'top right';
    panneau.style.top = (r.bottom + 10) + 'px';
  }

  function ouvrir(bouton) {
    ouvreur = bouton;
    marquer();
    panneau.hidden = false;
    placer();
    for (var i = 0; i < boutons.length; i++) boutons[i].setAttribute('aria-expanded', boutons[i] === bouton ? 'true' : 'false');
    var cible = panneau.querySelector('[data-couleur][aria-pressed="true"]') || pastilles[0];
    cible.focus({ preventScroll: true });
  }

  function fermer(rendreFocus) {
    if (panneau.hidden) return;
    panneau.hidden = true;
    for (var i = 0; i < boutons.length; i++) boutons[i].setAttribute('aria-expanded', 'false');
    if (rendreFocus && ouvreur) ouvreur.focus({ preventScroll: true });
    ouvreur = null;
  }

  for (var b = 0; b < boutons.length; b++) {
    boutons[b].addEventListener('click', function (e) {
      e.stopPropagation();
      if (!panneau.hidden && ouvreur === this) fermer(false);
      else ouvrir(this);
    });
  }

  panneau.addEventListener('click', function (e) {
    var mo = e.target.closest('[data-mode]');
    if (mo) {
      var choix = mo.getAttribute('data-mode');
      var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Passage clair / sombre en fondu enchaîné, là où le navigateur le permet.
      if (document.startViewTransition && !calme && choix !== couleurs.mode()) {
        document.startViewTransition(function () { couleurs.choisirMode(choix); marquer(); });
      } else { couleurs.choisirMode(choix); marquer(); }
    }
    var p = e.target.closest('[data-couleur]');
    if (p) { couleurs.choisir(p.getAttribute('data-couleur')); marquer(); }
    if (e.target.closest('.teinte-origine')) { couleurs.choisir(null); marquer(); pastilles[0].focus(); }
  });
  libre.addEventListener('input', function () {
    couleurs.suivre(libre.value);
    libre.parentNode.classList.add('choisie');
    libre.parentNode.style.setProperty('--c', libre.value);
    for (var i = 0; i < pastilles.length; i++) pastilles[i].setAttribute('aria-pressed', 'false');
    origine.disabled = false;
  });
  libre.addEventListener('change', function () { couleurs.choisir(libre.value); marquer(); });

  document.addEventListener('click', function (e) {
    if (!panneau.hidden && !panneau.contains(e.target)) fermer(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') fermer(true);
  });
  window.addEventListener('resize', placer);
  window.addEventListener('scroll', function () {
    // Le bouton du haut sort de l'écran : le nuancier se referme avec lui.
    if (!ouvreur) return;
    var r = ouvreur.getBoundingClientRect();
    if (r.bottom < 0 || !ouvreur.offsetWidth || getComputedStyle(ouvreur).visibility === 'hidden') fermer(false);
    else placer();
  }, { passive: true });

  // Première visite : le bouton pulse deux fois et une bulle le présente, une seule fois.
  var CLE_APPEL = 'mcisse-teinte-vue';
  var appel = null;
  var minuteries = [];

  function deja() {
    try { return !!localStorage.getItem(CLE_APPEL); } catch (e) { return true; }
  }

  function taireAppel() {
    try { localStorage.setItem(CLE_APPEL, '1'); } catch (e) {}
    while (minuteries.length) clearTimeout(minuteries.pop());
    for (var i = 0; i < boutons.length; i++) boutons[i].classList.remove('appel');
    if (!appel) return;
    var bulle = appel;
    appel = null;
    bulle.classList.remove('visible');
    setTimeout(function () { bulle.remove(); }, 300);
    window.removeEventListener('scroll', taireAppel);
  }

  function visible(el) {
    var r = el.getBoundingClientRect();
    return el.offsetWidth && r.top >= 0 && r.bottom <= window.innerHeight && getComputedStyle(el).visibility !== 'hidden';
  }

  function appeler() {
    var cible = null;
    for (var i = 0; i < boutons.length; i++) if (visible(boutons[i])) { cible = boutons[i]; break; }
    if (!cible || !panneau.hidden) return;
    try { localStorage.setItem(CLE_APPEL, '1'); } catch (e) {}
    cible.classList.add('appel');
    appel = document.createElement('div');
    appel.className = 'teinte-bulle';
    appel.setAttribute('aria-hidden', 'true');
    appel.textContent = en ? 'Try another colour' : 'Essayez une autre couleur';
    document.body.appendChild(appel);
    var r = cible.getBoundingClientRect();
    var l = appel.offsetWidth;
    var centre = r.left + r.width / 2;
    var gauche = Math.min(window.innerWidth - l - 12, Math.max(12, centre - l / 2));
    appel.style.left = gauche + 'px';
    appel.style.top = (r.bottom + 12) + 'px';
    appel.style.setProperty('--x', (centre - gauche) + 'px');
    void appel.offsetWidth;
    appel.classList.add('visible');
    window.addEventListener('scroll', taireAppel, { passive: true });
    minuteries.push(setTimeout(taireAppel, 6000));
  }

  for (var a = 0; a < boutons.length; a++) boutons[a].addEventListener('click', taireAppel);
  if (!memo && !deja()) minuteries.push(setTimeout(appeler, 2500));
})();

// Bouton « Me contacter » : au repos, une pilule avec la pile d'icônes des moyens de contact.
// Au survol (souris), au tap ou au clavier, il s'élargit en panneau et les icônes rejoignent la liste.
(function () {
  var blocs = document.querySelectorAll('[data-joindre]');
  if (!blocs.length) return;
  var PILE = 28, PAS = 18, ICONE = 36;

  function preparer(bloc) {
    var tete = bloc.querySelector('.joindre-tete');
    var libelle = bloc.querySelector('.joindre-libelle');
    var liste = bloc.querySelector('.joindre-liste');
    var icones = liste.querySelectorAll('.joindre-ic');
    var source = null;
    var minuterie = null;
    var descente = null;
    // Le bloc parent qui fixe le plan (z-index) : on le passe devant ses voisins quand le panneau est ouvert.
    var support = null, zOrigine = '';
    for (var el = bloc.parentElement; el && el.tagName !== 'SECTION'; el = el.parentElement) {
      if (getComputedStyle(el).zIndex !== 'auto') { support = el; zOrigine = el.style.zIndex; break; }
    }

    function mesurer() {
      var n = icones.length;
      var bh = 58;
      var bw = Math.ceil(28 + libelle.offsetWidth + 16 + PILE + (n - 1) * PAS + 15);
      var pw = Math.max(bw, 300);
      bloc.style.setProperty('--bh', bh + 'px');
      bloc.style.setProperty('--bw', bw + 'px');
      bloc.style.setProperty('--pw', pw + 'px');
      bloc.style.setProperty('--ph', (bh + liste.offsetHeight) + 'px');
      for (var i = 0; i < n; i++) {
        var ic = icones[i];
        var x = liste.offsetLeft + ic.offsetLeft + ICONE / 2;
        var y = liste.offsetTop + ic.offsetTop + ICONE / 2;
        var cx = bw - 15 - PILE / 2 - (n - 1 - i) * PAS;
        ic.style.setProperty('--dx', (cx - x) + 'px');
        ic.style.setProperty('--dy', (bh / 2 - y) + 'px');
        ic.style.setProperty('--s', PILE / ICONE);
      }
    }

    // Limite basse visible : le premier parent qui coupe ce qui dépasse, sinon l'écran.
    function limites() {
      var bas = window.innerHeight, haut = 0;
      for (var el = bloc.parentElement; el && el !== document.body; el = el.parentElement) {
        var cs = getComputedStyle(el);
        if (cs.overflowY !== 'visible') {
          var rr = el.getBoundingClientRect();
          bas = Math.min(bas, rr.bottom);
          haut = Math.max(haut, rr.top);
          break;
        }
      }
      return { bas: bas, haut: haut };
    }

    function ouvrir(origine) {
      clearTimeout(minuterie);
      if (bloc.classList.contains('ouvert')) return;
      source = origine;
      var r = bloc.getBoundingClientRect();
      var ph = parseFloat(bloc.style.getPropertyValue('--ph'));
      var lim = limites();
      var versHaut = r.top + ph + 8 > lim.bas && r.bottom - ph - 8 >= lim.haut;
      if (versHaut !== bloc.classList.contains('vers-haut')) {
        // Changement de sens, panneau fermé : on bascule sans animation, puis on recalcule la pile.
        bloc.classList.add('fige');
        bloc.classList.toggle('vers-haut', versHaut);
        mesurer();
        void bloc.offsetWidth;
        bloc.classList.remove('fige');
        void bloc.offsetWidth;
      }
      var pw = parseFloat(bloc.style.getPropertyValue('--pw'));
      var decal = Math.min(0, window.innerWidth - 12 - (r.left + pw));
      bloc.style.setProperty('--decal', Math.max(decal, 12 - r.left) + 'px');
      clearTimeout(descente);
      if (support) support.style.zIndex = '30';
      bloc.classList.add('ouvert', 'eleve');
      tete.setAttribute('aria-expanded', 'true');
      liste.inert = false;
    }

    function fermer() {
      clearTimeout(minuterie);
      if (!bloc.classList.contains('ouvert')) return;
      bloc.classList.remove('ouvert');
      // Reste au premier plan le temps que le panneau se referme.
      descente = setTimeout(function () {
        bloc.classList.remove('eleve');
        if (support) support.style.zIndex = zOrigine;
      }, 600);
      bloc.style.setProperty('--decal', '0px');
      tete.setAttribute('aria-expanded', 'false');
      liste.inert = true;
      source = null;
    }

    tete.setAttribute('role', 'button');
    tete.setAttribute('aria-expanded', 'false');
    tete.setAttribute('aria-controls', liste.id);
    liste.inert = true;
    mesurer();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(mesurer);
    window.addEventListener('resize', function () { if (!bloc.classList.contains('ouvert')) mesurer(); });

    bloc.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') ouvrir('survol'); });
    bloc.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'mouse' && source === 'survol') minuterie = setTimeout(fermer, 140);
    });

    tete.addEventListener('click', function (e) {
      // Ouvert au survol : un clic sur le libellé mène au formulaire. Sinon, le clic ouvre ou referme.
      if (bloc.classList.contains('ouvert') && source === 'survol') { fermer(); return; }
      e.preventDefault();
      if (bloc.classList.contains('ouvert')) fermer(); else ouvrir(e.detail === 0 ? 'clavier' : 'tap');
    });

    liste.addEventListener('click', function (e) { if (e.target.closest('a')) fermer(); });
    bloc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && bloc.classList.contains('ouvert')) { fermer(); tete.focus(); }
    });
    bloc.addEventListener('focusout', function (e) {
      if (!bloc.contains(e.relatedTarget) && source !== 'survol') fermer();
    });
    document.addEventListener('pointerdown', function (e) { if (!bloc.contains(e.target)) fermer(); });
    window.addEventListener('scroll', function () { if (source === 'tap') fermer(); }, { passive: true });
  }

  for (var i = 0; i < blocs.length; i++) preparer(blocs[i]);
})();

// Application installable : service worker pour l'installation et la consultation hors ligne.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
}
