(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const mainCtx = canvas.getContext('2d');
  let ctx = mainCtx;
  // Off-screen layer used to fade one city into the next.
  const fadeCanvas = document.createElement('canvas');
  const fadeCtx = fadeCanvas.getContext('2d');
  // A wide 16:9 world. City artwork is drawn on its original 480 x 640 grid,
  // shifted up so its ground line (ART_FLOOR) meets the game's FLOOR, and widened to fill W.
  const W = 960, H = 540, FLOOR = 470, ART_FLOOR = 564;
  const BIRD_X = 220, RADIUS = 13, PIPE_WIDTH = 76, GAP = 170;
  const GRAVITY = 1440, FLAP = -430, STEP = 1 / 120;
  const STORAGE_KEY = 'little-arcade-flappy-best-v1';
  const PROGRESS_KEY = 'little-arcade-flappy-progress-v2';
  const CITY_EVERY = 10;
  const FADE_TIME = 2.6;
  const SLOTS = ['character','head','clothes','gear'];
  const DESTINATIONS = [
    { name:'Da Lat', slug:'da-lat', sky:'#c4decc', horizon:'#d7e6c8', ground:'#e9dfb2', grass:'#8daa67' },
    { name:'Da Nang', slug:'da-nang', sky:'#bbdfee', horizon:'#d8eef0', ground:'#e8d5a5', grass:'#70a5a2' },
    { name:'Hoi An', slug:'hoi-an', sky:'#f0d4bd', horizon:'#f6e3c6', ground:'#d6c1a0', grass:'#bd9e70' },
    { name:'Ho Chi Minh City', slug:'ho-chi-minh-city', sky:'#d5daee', horizon:'#e7deea', ground:'#d3cec1', grass:'#82a591' },
    { name:'Ha Noi', slug:'ha-noi', sky:'#e5dfc9', horizon:'#efe8d1', ground:'#d8c6a8', grass:'#8d9e70' }
  ];
  const ITEMS = [
    { id:'baby-dino', name:'Baby dino', slot:'character', price:30, description:'Small arms. Big dreams.' },
    { id:'pixel-ghost', name:'Pixel ghost', slot:'character', price:30, description:'Boo! Floats through the gaps.' },
    { id:'tiny-ninja', name:'Shadow ninja', slot:'character', price:35, description:'Silent flaps, red headband.' },
    { id:'caped-hero', name:'Caped hero', slot:'character', price:35, description:'Mask on. Cape out. Up, up!' },
    { id:'pocket-detective', name:'Pocket detective', slot:'character', price:40, description:'The case of the missing pipe.' },
    { id:'little-wizard', name:'Little wizard', slot:'character', price:40, description:'Pointy hat, sparkly wand.' },
    { id:'smug-shiba', name:'Smug shiba', slot:'character', price:45, description:'Such flight. Very shades.' },
    { id:'star-knight', name:'Star knight', slot:'character', price:50, description:'A glowing sword for the sky.' },
    { id:'iron-hero', name:'Iron hero', slot:'character', price:50, description:'Inspired by the legend of Thánh Gióng.' },
    { id:'pine-beanie', name:'Pine beanie', slot:'head', price:10, description:'Cozy mountain mornings.' },
    { id:'conical-hat', name:'Conical hat', slot:'head', price:15, description:'A classic for your journey.' },
    { id:'lotus-crown', name:'Lotus crown', slot:'head', price:20, description:'A little lakeside royalty.' },
    { id:'traveler-scarf', name:'Traveler scarf', slot:'clothes', price:10, description:'Catch the breeze in coral.' },
    { id:'floral-shirt', name:'Floral shirt', slot:'clothes', price:15, description:'Made for the coast.' },
    { id:'silk-vest', name:'Silk vest', slot:'clothes', price:20, description:'Lantern-night elegance.' },
    { id:'aviator-goggles', name:'Aviator goggles', slot:'gear', price:12, description:'For a bird with big plans.' },
    { id:'tiny-satchel', name:'Tiny satchel', slot:'gear', price:15, description:'Pack a tiny adventure.' },
    { id:'jetpack', name:'Jetpack', slot:'gear', price:20, description:'Big style. Same little flap.' }
  ];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let state = 'ready', score = 0, best = 0, pipes = [], particles = [];
  let bird = { y: 260, velocity: 0, angle: 0 };
  let worldTime = 0, travel = 0, lastTime = null, accumulator = 0, deathTime = 0;
  let soundEnabled = false, audioContext = null, newRecord = false;
  let storageAvailable = true, cityIndex = 0, destinationUntil = 0, bestAtStart = 0;
  let previousCity = 0, fadeStart = -99;
  const progress = { wallet:0, totalEarned:0, best:0, owned:[], equipped:{} };
  const validCount = value => Number.isSafeInteger(value) && value >= 0;
  try {
    const legacyBest = Number(localStorage.getItem(STORAGE_KEY));
    if (validCount(legacyBest)) best = legacyBest;
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (validCount(saved.wallet)) progress.wallet = saved.wallet;
      if (validCount(saved.totalEarned)) progress.totalEarned = saved.totalEarned;
      if (validCount(saved.best)) best = Math.max(best, saved.best);
      if (Array.isArray(saved.owned)) progress.owned = [...new Set(saved.owned.filter(id => ITEMS.some(item => item.id === id)))];
      for (const slot of SLOTS) {
        const id = saved.equipped?.[slot];
        if (progress.owned.includes(id) && ITEMS.some(item => item.id === id && item.slot === slot)) progress.equipped[slot] = id;
      }
    }
  } catch { /* Invalid or unavailable storage never prevents a flight. */ }
  progress.best = best;

  function saveProgress() {
    progress.best = best;
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
      storageAvailable = true;
    } catch { storageAvailable = false; }
    try { localStorage.setItem(STORAGE_KEY, String(best)); } catch { /* Legacy compatibility is optional. */ }
    document.dispatchEvent(new CustomEvent('flappy:progress'));
    $('saving-note').textContent = storageAvailable
      ? 'Your points, best score, purchases and look are saved to your player account. Log in on any device to get them back.'
      : 'Browser saving is unavailable here. Log in to keep your points in your account.';
  }

  function tone(start, end, duration, delay = 0) {
    if (!soundEnabled) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const time = audioContext.currentTime + delay;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(start, time);
      oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.055, time + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(time);
      oscillator.stop(time + duration + 0.01);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    } catch { /* Audio is optional. */ }
  }

  function setStatus(text) { $('game-status').textContent = text; }
  function announce(text) { $('announcement').textContent = text; }
  function updateScore() {
    $('current-score').textContent = score;
    $('hud-score').textContent = score;
    $('best-score').textContent = best;
    $('wallet-balance').textContent = progress.wallet;
    $('shop-wallet').textContent = progress.wallet;
  }
  function updateLocation(celebrate = false) {
    const newCity = Math.floor(score / CITY_EVERY) % DESTINATIONS.length;
    if (newCity !== cityIndex) {
      // Start a slow crossfade from whatever is on screen right now.
      previousCity = fadeProgress() < 1 ? previousCity : cityIndex;
      fadeStart = worldTime;
      cityIndex = newCity;
    }
    const destination = DESTINATIONS[cityIndex];
    $('location-name').textContent = `${destination.name.toUpperCase()} / ${String(cityIndex + 1).padStart(2,'0')}`;
    $('arena').dataset.city = destination.slug;
    canvas.setAttribute('aria-label', `Your bird flying between pipes in ${destination.name}`);
    const next = DESTINATIONS[(cityIndex + 1) % DESTINATIONS.length];
    $('next-destination').textContent = `NEXT: ${next.name.toUpperCase()} AT ${(Math.floor(score / CITY_EVERY) + 1) * CITY_EVERY}`;
    document.querySelectorAll('[data-stop]').forEach(stop => {
      if (Number(stop.dataset.stop) === cityIndex) stop.setAttribute('aria-current','step');
      else stop.removeAttribute('aria-current');
    });
    if (celebrate) {
      destinationUntil = worldTime + 2.4;
      $('destination-title').textContent = destination.name;
      $('destination-toast').classList.add('is-visible');
      announce(`Welcome to ${destination.name}! ${score} flight points. ${progress.wallet} points in your wallet.`);
    } else {
      destinationUntil = 0;
      $('destination-toast').classList.remove('is-visible');
    }
  }
  function showOverlay(eyebrow, title, description, button, hint, results = false) {
    $('card-eyebrow').textContent = eyebrow;
    $('card-title').textContent = title;
    $('card-description').textContent = description;
    $('play-label').textContent = button;
    $('card-hint').textContent = hint;
    $('round-score').hidden = !results;
    $('round-earnings').hidden = !results;
    $('overlay').hidden = false;
  }
  function start() {
    state = 'running';
    score = 0;
    pipes = [{ x: BIRD_X + 420, center: 240, passed: false }];
    particles = [];
    bird = { y: 222, velocity: 0, angle: 0 };
    newRecord = false;
    bestAtStart = best;
    accumulator = 0;
    $('overlay').hidden = true;
    $('hud-score').hidden = false;
    $('pause-button').hidden = false;
    updateScore();
    updateLocation();
    setStatus('IN FLIGHT');
    announce('Flight started.');
    flap();
  }
  function flap() {
    bird.velocity = FLAP;
    tone(550, 900, 0.075);
    if (!reducedMotion) {
      for (let i = 0; i < 4; i++) particles.push({ x:BIRD_X - 14, y:bird.y + 5, vx:-45 - Math.random()*70, vy:Math.random()*60 - 20, life:0.35 });
    }
  }
  const dialogOpen = () => Boolean(document.querySelector('dialog[open]'));
  function action() {
    if (dialogOpen()) return;
    const starting = state === 'ready' || (state === 'over' && deathTime >= 0.6);
    // New players pick a name for the ranking before their first flight.
    if (starting && window.flappyNeedsName?.()) { window.flappyAskName?.(); return; }
    if (starting) start();
    else if (state === 'running') flap();
    else if (state === 'paused') resume();
  }
  function pause() {
    if (state !== 'running') return;
    state = 'paused';
    $('pause-button').hidden = true;
    setStatus('TAKING A BREATHER');
    showOverlay('No rush', 'A little breather.', 'Your next great flap can wait.', 'Keep flying', 'SPACE, P or ESC to resume');
    announce('Game paused.');
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'running';
    accumulator = 0;
    lastTime = null;
    $('overlay').hidden = true;
    $('pause-button').hidden = false;
    setStatus('IN FLIGHT');
    announce('Flight resumed.');
  }
  function die() {
    if (state !== 'running') return;
    state = 'over';
    deathTime = 0;
    tone(170, 45, 0.2);
    $('pause-button').hidden = true;
    setStatus('FLIGHT COMPLETE');
    newRecord = score > bestAtStart;
    saveProgress();
    updateScore();
    $('final-score').textContent = score;
    $('final-best').textContent = best;
    $('earned-points').textContent = `+${score}`;
    announce(`Flight complete. Score: ${score}. ${score} points saved this round. Wallet: ${progress.wallet}. Press Space to try again.`);
  }
  function circleHitsRectangle(cx, cy, x, y, width, height) {
    const dx = cx - Math.max(x, Math.min(cx, x + width));
    const dy = cy - Math.max(y, Math.min(cy, y + height));
    return dx * dx + dy * dy < RADIUS * RADIUS;
  }
  function update(dt) {
    if (state === 'paused' || dialogOpen()) return;
    worldTime += dt;
    if (state === 'ready') {
      if (!reducedMotion) travel += 28 * dt;
      bird.y = 215 + (reducedMotion ? 0 : Math.sin(worldTime * 3) * 8);
      return;
    }
    if (state === 'over') {
      deathTime += dt;
      bird.velocity += GRAVITY * dt;
      bird.y = Math.min(FLOOR - RADIUS, bird.y + bird.velocity * dt);
      bird.angle = Math.min(Math.PI / 2, bird.angle + 3 * dt);
      if (deathTime >= 0.6 && $('overlay').hidden) {
        showOverlay(newRecord ? 'A new personal best!' : 'Every flight is a fresh start', newRecord ? 'Look at you fly!' : 'One more flight?', score ? 'You found your rhythm. How far can you go?' : 'A little practice makes a lot of progress.', 'Fly again', 'or press SPACE to try again', true);
      }
      return;
    }
    const speed = Math.min(212, 158 + score * 1.6);
    travel += speed * dt;
    bird.velocity = Math.min(700, bird.velocity + GRAVITY * dt);
    bird.y += bird.velocity * dt;
    const targetAngle = bird.velocity < 0 ? -0.32 : Math.min(1.35, bird.velocity / 500);
    bird.angle += (targetAngle - bird.angle) * Math.min(1, 12 * dt);
    for (const pipe of pipes) pipe.x -= speed * dt;
    const lastPipe = pipes[pipes.length - 1];
    if (lastPipe.x < W - 164) {
      const change = (Math.random() - 0.5) * 170;
      pipes.push({ x:lastPipe.x + 246, center:Math.max(130, Math.min(FLOOR - 130, lastPipe.center + change)), passed:false });
    }
    pipes = pipes.filter(pipe => pipe.x + PIPE_WIDTH > -16);
    if (bird.y - RADIUS < 0 || bird.y + RADIUS > FLOOR) { die(); return; }
    for (const pipe of pipes) {
      const top = pipe.center - GAP / 2, bottom = pipe.center + GAP / 2;
      if (circleHitsRectangle(BIRD_X, bird.y, pipe.x - 5, 0, PIPE_WIDTH + 10, top) ||
          circleHitsRectangle(BIRD_X, bird.y, pipe.x - 5, bottom, PIPE_WIDTH + 10, FLOOR - bottom)) { die(); return; }
      if (!pipe.passed && pipe.x + PIPE_WIDTH + 5 < BIRD_X - RADIUS) {
        pipe.passed = true;
        score++;
        // Award each passed pipe once and save immediately, including interrupted rounds.
        progress.wallet = Math.min(Number.MAX_SAFE_INTEGER, progress.wallet + 1);
        progress.totalEarned = Math.min(Number.MAX_SAFE_INTEGER, progress.totalEarned + 1);
        best = Math.max(best, score);
        saveProgress();
        updateScore();
        if (score % CITY_EVERY === 0) updateLocation(true);
        tone(780, 980, 0.08);
        tone(1040, 1300, 0.1, 0.075);
      }
    }
    particles = particles.filter(particle => particle.life > 0);
    for (const particle of particles) { particle.x += particle.vx * dt; particle.y += particle.vy * dt; particle.life -= dt; }
  }

  // All artwork is drawn locally; no images, fonts, or network requests are needed.
  function cloud(x, y, scale) {
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
    ctx.fillStyle = '#f4f9e8';
    ctx.beginPath();
    ctx.moveTo(0, 25); ctx.lineTo(0, 14); ctx.lineTo(12, 14); ctx.lineTo(12, 5);
    ctx.lineTo(27, 5); ctx.lineTo(27, 0); ctx.lineTo(49, 0); ctx.lineTo(49, 7);
    ctx.lineTo(64, 7); ctx.lineTo(64, 16); ctx.lineTo(77, 16); ctx.lineTo(77, 25);
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function paint(color, x, y, width, height) {
    ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), width, height);
  }
  function polygon(color, points) {
    ctx.fillStyle = color; ctx.beginPath();
    points.forEach(([x,y], index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath(); ctx.fill();
  }
  function hill(color, baseline, amplitude, offset) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0,ART_FLOOR);
    for (let x=0; x<=W+8; x+=8) {
      const height = baseline + Math.sin((x + travel * 0.08 + offset) * 0.014) * amplitude;
      ctx.lineTo(x,Math.round(height/8)*8);
    }
    ctx.lineTo(W,ART_FLOOR); ctx.closePath(); ctx.fill();
  }
  function pine(x, base, scale=1) {
    paint('#77916d',x-3*scale,base-29*scale,6*scale,29*scale);
    polygon('#7e9c7a',[[x,base-98*scale],[x-25*scale,base-47*scale],[x+25*scale,base-47*scale]]);
    polygon('#688b6b',[[x,base-75*scale],[x-32*scale,base-20*scale],[x+32*scale,base-20*scale]]);
  }
  function building(x, top, width, height, color, windowColor='#d9e6d2') {
    paint(color,x,top,width,height);
    for (let row=top+12;row<top+height-6;row+=17) {
      for (let col=x+8;col<x+width-5;col+=13) paint(windowColor,col,row,5,7);
    }
  }
  // Draw a landmark moved sideways, so it sits in the wide view instead of the far left.
  function at(dx, draw) { ctx.save(); ctx.translate(dx, 0); draw(); ctx.restore(); }
  const across = spacing => Math.ceil(W / spacing) + 1;
  function daLat() {
    hill('#aec5b0',360,39,20);
    hill('#9ab59d',418,32,160);
    paint('#b8d2c3',0,478,W,86);
    paint('#a8c5b7',0,519,W,45);
    for (let i=-1;i<across(87);i++) pine(i*87-(travel*.15%87),514+(i%2)*22,.72+(i%3)*.1);
    // A yellow, three-gabled station among pine hills and the lake.
    at(330, () => {
      paint('#d6c78c',256,471,172,59);
      for (let i=0;i<3;i++) {
        const x=253+i*59;
        polygon('#92775e',[[x,474],[x+30,438],[x+60,474]]);
        polygon('#bd9b6a',[[x+10,472],[x+30,449],[x+50,472]]);
        paint('#70857a',x+23,482,15,31);
        paint('#e3d6a1',x+27,482,3,31);
      }
    });
    paint('#8ea78b',0,547,W,17);
    pine(40,564,1.12); pine(470,564,.9); pine(W-30,564,1.05);
    paint('#e4eddb',0,397,W,12);
    paint('#dbe8d5',0,416,W,7);
  }
  function daNang() {
    polygon('#a8caca',[[0,429],[0,386],[33,374],[61,340],[91,354],[124,419],[159,429]]);
    paint('#9fc9d3',0,438,W,126);
    for (let i=0;i<across(58);i++) building(i*58,405-(i%3)*20,34,54+(i%3)*20,'#aac8ca','#d9e8d9');
    paint('#8ebdc9',0,483,W,81);
    for (let x=23;x<W;x+=92) paint('#b8d9d9',x-(travel*.1%30),532,53,3);
    // The gold dragon curves above the Han River bridge deck.
    for (let x=43;x<W;x+=93) paint('#adab86',x,499,9,57);
    paint('#c79e65',0,496,W,10); paint('#ebc878',0,494,W,4);
    ctx.strokeStyle='#ba955c'; ctx.lineWidth=17; ctx.beginPath();
    // The dragon's body is stretched across the wide view; its head keeps its shape.
    const sx = 2, dragon = [[-15,492],[58,497,62,439,126,454],[184,468,197,420,254,453],[307,486,328,441,375,450]];
    ctx.moveTo(dragon[0][0]*sx, dragon[0][1]);
    for (const [a,b,c,d,e,f] of dragon.slice(1)) ctx.bezierCurveTo(a*sx,b,c*sx,d,e*sx,f);
    ctx.stroke();
    ctx.strokeStyle='#efd183'; ctx.lineWidth=10; ctx.stroke();
    at(375*sx-375, () => {
      polygon('#e7bd6d',[[367,438],[391,433],[410,443],[402,460],[373,461]]);
      polygon('#bc9257',[[384,436],[381,421],[393,434],[401,424],[402,440]]);
      paint('#7b8c75',397,443,4,4); paint('#e6bf75',405,450,16,5);
    });
  }
  function hoiAn() {
    paint('#e9d5b0',0,350,W,214);
    for (let i=-1;i<across(77);i++) {
      const x=i*77-(travel*.11%77), top=392+(i%3)*13;
      paint(i%2?'#dfbd75':'#e9cc83',x,top,71,116);
      polygon('#9e7960',[[x-5,top+4],[x+12,top-17],[x+59,top-17],[x+77,top+4]]);
      paint('#a18465',x+13,top+29,17,28); paint('#8b8261',x+44,top+39,14,49);
      paint('#f0dc9f',x+20,top+29,3,28);
      paint('#a8ad7d',x+7,top+86,27,8);
    }
    paint('#b3bd9f',0,509,W,55);
    paint('#c7c7a8',0,533,W,5);
    // A covered old-town bridge and lantern strings.
    at(360, () => {
      paint('#987a61',210,484,202,12);
      for (let x=220;x<414;x+=43) paint('#a1886d',x,492,8,37);
      paint('#d9bd86',217,458,188,28);
      for (let x=225;x<405;x+=25) paint('#8f7960',x,460,5,26);
      polygon('#916b58',[[198,459],[223,442],[390,442],[421,459],[410,465],[207,465]]);
      paint('#bd8b65',221,445,169,5);
    });
    for (let row=0;row<2;row++) {
      const ly=150+row*58;
      ctx.strokeStyle='#a59278'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(-5,ly-19);
      ctx.quadraticCurveTo(W/2,ly+22,W+5,ly-17); ctx.stroke();
      for (let i=0;i<Math.ceil(W/74);i++) {
        const x=27+i*74+(row?30:0), u=(x+6)/W, y=ly-19+2*u*(1-u)*41+u*u*2+14;
        paint('#aa9076',x+5,y-15,1,18);
        paint(['#d39379','#d7aa74','#bc8d91'][i%3],x,y,12,17);
        paint('#edcc99',x+4,y+1,4,15); paint('#b89174',x+4,y+17,3,5);
      }
    }
    polygon('#9b8770',[[45,536],[100,536],[89,546],[56,546]]);
  }
  function hoChiMinh() {
    paint('#d2d7dd',0,372,W,192);
    for (let i=0;i<across(53);i++) building(i*53,415-(i%4)*23,39,137+(i%4)*23,i%2?'#aab8bc':'#b7c3c6','#d9dfd8');
    // Landmark 81's stepped spire and Bitexco's projecting helipad.
    at(330, () => {
      for (let i=0;i<7;i++) {
        const x=329+i*5, y=489-i*28, width=74-i*9;
        paint(i%2?'#8fa6b1':'#99afba',x,y,width,70);
        paint('#c7d8d8',x+6,y+4,3,64);
      }
      paint('#a4bac0',362,264,5,34); paint('#b3c9cb',364,249,2,22);
      polygon('#8fa6af',[[179,532],[187,375],[203,347],[220,377],[225,532]]);
      paint('#c2d4d4',193,380,4,145); paint('#8b9fa8',209,389,39,6); paint('#c6d7d6',217,384,24,5);
    });
    paint('#a4b9b7',0,535,W,29);
    for (let x=12;x<W;x+=61) {
      paint('#829e8b',x,535,28,14); paint('#8fa995',x-5,527,36,13); paint('#799580',x+12,547,4,17);
    }
  }
  function haNoi() {
    paint('#c4cbb0',0,384,W,180);
    for (let i=0;i<across(67);i++) {
      const x=i*67, y=402+(i%2)*16;
      paint(i%2?'#c5b78f':'#d9c79c',x,y,59,48);
      polygon('#a38e70',[[x-3,y+2],[x+29,y-14],[x+63,y+2]]);
      paint('#9da68a',x+12,y+15,12,25); paint('#9da68a',x+36,y+15,10,18);
    }
    paint('#9fbcae',0,453,W,111);
    for (let i=0;i<across(69);i++) paint('#c6d4b7',i*69-(travel*.07%20),508+(i%3)*17,43,3);
    // Turtle Tower in Hoan Kiem Lake, with a red bridge to the left.
    at(340, () => {
      paint('#a5ae84',277,531,100,7);
      for (const [x,y,w,h] of [[291,499,72,33],[299,475,57,27],[308,454,39,23]]) {
        paint('#d4c79e',x,y,w,h); paint('#a99d79',x-4,y,w+8,4);
        paint('#8d9a80',x+10,y+10,9,14); paint('#8d9a80',x+w-20,y+10,9,14);
      }
      polygon('#a99a76',[[302,455],[327,441],[353,455]]);
      paint('#d6c59b',323,433,7,12);
      ctx.strokeStyle='#ad7c65'; ctx.lineWidth=6; ctx.beginPath(); ctx.moveTo(56,515); ctx.quadraticCurveTo(135,471,213,512); ctx.stroke();
      ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(56,502); ctx.quadraticCurveTo(135,462,213,499); ctx.stroke();
      for (let i=0;i<8;i++) paint('#ad7c65',63+i*20,489+Math.abs(i-3.5)*4,3,18);
    });
    for (const x of [-5,330,W-39]) {
      paint('#7b9676',x+15,422,9,142);
      paint('#a7b58d',x-22,410,73,45); paint('#99ac83',x-10,390,55,39); paint('#b4bc91',x-20,444,72,26);
    }
  }
  function fadeProgress() {
    const t = Math.min(1, Math.max(0, (worldTime - fadeStart) / (reducedMotion ? 0.8 : FADE_TIME)));
    return t * t * (3 - 2 * t);
  }
  function scenery() {
    const t = fadeProgress();
    if (t >= 1 || previousCity === cityIndex) { sceneFor(cityIndex); return; }
    sceneFor(previousCity);
    if (fadeCanvas.width !== canvas.width || fadeCanvas.height !== canvas.height) {
      fadeCanvas.width = canvas.width; fadeCanvas.height = canvas.height;
    }
    fadeCtx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    fadeCtx.imageSmoothingEnabled = false;
    ctx = fadeCtx;
    try { sceneFor(cityIndex); } finally { ctx = mainCtx; }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = t;
    ctx.drawImage(fadeCanvas, 0, 0); ctx.restore();
  }
  function sceneFor(index) {
    const destination = DESTINATIONS[index];
    paint(destination.sky,0,0,W,H);
    paint('#f1e8b6',W-160,44,40,40); paint('#f6efc9',W-153,51,26,26);
    const wrap = W + 285;
    for (let i = 0; i < 8; i++) {
      const x = ((i * 153 + 40 - travel * 0.13) % wrap + wrap) % wrap - 90;
      cloud(x, 48 + (i % 3) * 52, 0.8 + (i % 2) * 0.5);
    }
    ctx.save(); ctx.translate(0, FLOOR - ART_FLOOR);
    paint(destination.horizon,0,330,W,ART_FLOOR-330);
    [daLat,daNang,hoiAn,hoChiMinh,haNoi][index]();
    ctx.restore();
  }
  function drawPipe(pipe) {
    const x = Math.round(pipe.x), top = Math.round(pipe.center - GAP / 2), bottom = Math.round(pipe.center + GAP / 2);
    for (const [y, height, capY] of [[-6, top + 6, top - 27], [bottom, FLOOR - bottom, bottom]]) {
      ctx.fillStyle = '#4b6c49'; ctx.fillRect(x, y, PIPE_WIDTH, height);
      ctx.fillStyle = '#89a867'; ctx.fillRect(x + 4, y, PIPE_WIDTH - 8, height);
      ctx.fillStyle = '#a8c17c'; ctx.fillRect(x + 8, y, 10, height);
      ctx.fillStyle = '#77975b'; ctx.fillRect(x + PIPE_WIDTH - 18, y, 14, height);
      ctx.fillStyle = '#4b6c49'; ctx.fillRect(x - 5, capY, PIPE_WIDTH + 10, 27);
      ctx.fillStyle = '#9ab872'; ctx.fillRect(x - 1, capY + 4, PIPE_WIDTH + 2, 18);
      ctx.fillStyle = '#b5cb88'; ctx.fillRect(x + 3, capY + 4, PIPE_WIDTH - 6, 4);
      ctx.fillStyle = '#799959'; ctx.fillRect(x - 1, capY + 18, PIPE_WIDTH + 2, 4);
    }
  }
  // Full-character costumes. Each one is original pixel art drawn around the
  // same centre as the bird, so the hitbox and flying feel never change.
  const CHARACTERS = {
    'baby-dino'(c, r, flap) {
      const O = '#2f4a2a', G = '#7bb662';
      r(O,-30,-2,12,9); r(G,-28,0,10,5);
      r(O,-20,-9,34,24); r(O,1,-21,26,19);
      r(G,-18,-7,30,20); r(G,3,-19,22,15); r('#93c977',5,-17,10,4);
      r('#e8e3a0',-8,4,16,8);
      for (const x of [-14,-6,2]) r('#e7a95b',x,-13,5,4);
      r('#e7a95b',9,-24,5,4);
      r('#fffbe5',14,-16,7,7); r('#24301f',18,-14,3,4);
      r(O,15,-6,11,2); r(O,23,-10,2,2);
      r(G,10,flap?-2:3,7,3);
      r(O,-12,15,6,5); r(O,4,15,6,5);
    },
    'pixel-ghost'(c, r, flap) {
      const O = '#5a5f7a', F = '#f4f4fb';
      r(O,-12,-21,24,4); r(O,-18,-17,36,31);
      for (let i = 0; i < 4; i++) r(O,-18+i*9,14,9,(i%2===0)===flap?7:4);
      r(F,-10,-19,20,4); r(F,-16,-15,32,29);
      for (let i = 0; i < 4; i++) r(F,-16+i*9,14,7,(i%2===0)===flap?5:2);
      r('#2c3047',-6,-6,5,7); r('#2c3047',7,-6,5,7);
      r('#fff',-5,-5,2,2); r('#fff',8,-5,2,2);
      r('#f4a7b9',-11,3,5,3); r('#f4a7b9',11,3,5,3); r(O,1,4,4,3);
    },
    'tiny-ninja'(c, r, flap) {
      r('#c8413b',-27,flap?-15:-10,11,3); r('#c8413b',-33,flap?-18:-6,8,3);
      r('#1d2333',-18,-17,36,33); r('#38425e',-16,-15,32,29);
      r('#c8413b',-16,-13,32,4); r('#c9cfd6',3,-14,10,5); r('#8a929c',5,-13,6,2);
      r('#f2d3ad',-5,-8,21,8); r('#222',3,-6,3,4); r('#222',11,-6,3,4);
      r('#c8413b',-16,7,32,3);
      r('#c9cfd6',15,flap?2:8,7,2); r('#c9cfd6',17,flap?0:6,2,6);
    },
    'caped-hero'(c, r, flap) {
      r('#a8322d',-28,-8,14,flap?17:25); r('#c8413b',-26,-6,10,flap?13:21);
      r('#22324a',-16,-19,32,36);
      r('#3f6fb4',-14,-6,28,21); r('#f2d3ad',-12,-15,24,10);
      r('#3a2a1e',-14,-19,28,5); r('#22324a',-12,-12,24,4);
      r('#fff',0,-12,4,3); r('#fff',8,-12,4,3);
      r('#f1c84b',-4,-1,9,8); r('#c8413b',-2,1,5,4);
      r('#f1c84b',-14,11,28,2);
      r('#22324a',13,flap?-8:-1,8,7); r('#f2d3ad',14,flap?-7:0,6,5);
    },
    'pocket-detective'(c, r, flap) {
      r('#3a2c20',-16,-8,32,26); r('#a07a50',-14,-6,28,22);
      r('#7d5c3a',-16,-6,32,7); r('#6b4c30',-1,1,2,15);
      r('#3a2c20',-12,-18,26,15); r('#f2d3ad',-10,-16,22,12);
      r('#222',6,-12,3,3); r('#c98f6d',10,-8,4,2);
      r('#5d4a33',-15,-25,30,9); r('#8b7454',-14,-24,28,8);
      for (const x of [-11,-3,5]) r('#6c5a42',x,-22,4,2);
      r('#8b7454',11,-18,9,3); r('#8b7454',-15,-17,4,7);
      c.strokeStyle = '#c8a24b'; c.lineWidth = 3; c.beginPath(); c.arc(21,flap?-3:1,6,0,Math.PI*2); c.stroke();
      r('#cdebf0',18,flap?-6:-2,6,6); r('#5a4030',15,flap?3:7,3,9);
    },
    'little-wizard'(c, r, flap) {
      r('#2c2446',-16,-6,32,24); r('#6b4fa3',-14,-4,28,20);
      r('#f1d66b',-9,5,3,3); r('#f1d66b',-2,11,3,3);
      r('#f2d3ad',-8,-11,19,9); r('#222',4,-9,3,3);
      r('#eeeeee',-4,-4,17,10); r('#eeeeee',1,6,9,5);
      c.fillStyle = '#2c2446'; c.beginPath(); c.moveTo(-20,-7); c.lineTo(18,-7); c.lineTo(-3,-41); c.closePath(); c.fill();
      c.fillStyle = '#5a3f8f'; c.beginPath(); c.moveTo(-16,-9); c.lineTo(14,-9); c.lineTo(-3,-36); c.closePath(); c.fill();
      r('#f1d66b',-15,-12,27,3); r('#f1d66b',-5,-24,4,4);
      r('#7a5230',17,-5,3,19); r('#f1d66b',16,-10,5,5);
      if (flap) { r('#fffbe5',23,-15,2,2); r('#fffbe5',20,-17,2,2); r('#fffbe5',25,-10,2,2); }
    },
    'smug-shiba'(c, r, flap) {
      r('#4a2e1c',-27,flap?-12:-7,10,10); r('#e39a4f',-25,flap?-10:-5,6,6);
      r('#4a2e1c',-17,-23,11,11); r('#4a2e1c',6,-23,11,11);
      r('#4a2e1c',-18,-15,36,31); r('#e39a4f',-16,-13,32,27);
      r('#e39a4f',-15,-21,7,9); r('#e39a4f',8,-21,7,9);
      r('#f4c6a0',-13,-18,3,5); r('#f4c6a0',10,-18,3,5);
      r('#fbf1df',-4,1,22,12); r('#fbf1df',-13,5,9,8);
      r('#2a1a12',14,1,5,4); r('#2a1a12',5,9,8,2); r('#2a1a12',12,7,2,2);
      r('#111',-13,-7,13,7); r('#111',3,-7,13,7); r('#111',0,-6,3,2); r('#111',-16,-7,3,2);
      r('#fff',-11,-6,3,2); r('#fff',5,-6,3,2);
    },
    'star-knight'(c, r, flap) {
      c.fillStyle = 'rgba(127,211,255,.4)'; c.fillRect(13,flap?-31:-27,6,33);
      r('#bdf0ff',15,flap?-29:-25,2,29);
      r('#2b3340',-16,-19,32,35); r('#e8ecf1',-14,-17,28,31);
      r('#ffffff',-12,-15,8,4);
      r('#2b3340',-4,-10,18,6); r('#7fd3ff',-2,-9,14,3);
      r('#b9c3cf',-10,2,20,8); r('#e05a4f',-6,4,3,3); r('#4fb3e0',1,4,3,3);
      r('#8a939e',13,3,6,9);
    },
    'iron-hero'(c, r, flap) {
      r('#f2a33a',-25,2,10,7); r('#f7d35b',flap?-31:-28,4,flap?8:5,3);
      r('#8db35a',15,-24,3,40); r('#5e7f3a',15,-15,3,2); r('#5e7f3a',15,-3,3,2); r('#5e7f3a',15,9,3,2);
      r('#1f2326',-16,-19,32,35); r('#6b747c',-14,-6,28,20); r('#9aa4ad',-12,-4,6,16);
      r('#4e565d',-8,4,16,2); r('#4e565d',-8,9,16,2);
      r('#f2c9a0',-10,-16,22,10); r('#222',5,-13,3,3); r('#c98f6d',9,-9,4,2);
      r('#4e565d',-13,-21,26,6); r('#c8413b',-5,-27,8,7); r('#e86a5e',-3,-26,3,4);
      r('#1f2326',11,flap?-5:1,7,6);
    }
  };
  function renderBird(target, x, y, angle, outfit, flapFrame=false, scale=1) {
    const ctx = target;
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle); ctx.scale(scale,scale);
    if (outfit.character && Object.hasOwn(CHARACTERS, outfit.character)) {
      const r = (color, px, py, w, h) => { ctx.fillStyle = color; ctx.fillRect(px, py, w, h); };
      CHARACTERS[outfit.character](ctx, r, flapFrame);
      ctx.restore();
      return;
    }
    if (outfit.gear === 'tiny-satchel') {
      ctx.fillStyle='#6c6147'; ctx.fillRect(-29,-3,13,23);
      ctx.fillStyle='#b78955'; ctx.fillRect(-27,-1,9,18);
      ctx.fillStyle='#e8c37b'; ctx.fillRect(-24,6,3,4);
    } else if (outfit.gear === 'jetpack') {
      ctx.fillStyle='#4f6970'; ctx.fillRect(-30,-7,13,26);
      ctx.fillStyle='#a5c8ce'; ctx.fillRect(-27,-5,7,21);
      ctx.fillStyle='#e7a05e'; ctx.fillRect(-27,19,7,flapFrame?13:7);
      ctx.fillStyle='#f3da85'; ctx.fillRect(-25,19,3,flapFrame?9:4);
    }
    ctx.fillStyle = '#4c5738';
    ctx.fillRect(-14, -15, 24, 3); ctx.fillRect(-20, -12, 36, 6);
    ctx.fillRect(-23, -6, 42, 18); ctx.fillRect(-17, 12, 30, 6);
    ctx.fillStyle = '#e5bd5a'; ctx.fillRect(-17, -9, 30, 21); ctx.fillRect(-11, -12, 21, 3);
    ctx.fillStyle = '#f2d47c'; ctx.fillRect(-17, -6, 27, 12); ctx.fillRect(-11, -9, 18, 3);
    ctx.fillStyle = '#fff7d9'; ctx.fillRect(-8, 9, 18, 6);
    ctx.fillStyle = '#4c5738'; ctx.fillRect(3, -12, 15, 18);
    ctx.fillStyle = '#fffbe5'; ctx.fillRect(6, -12, 9, 15);
    ctx.fillStyle = '#344433'; ctx.fillRect(12, -6, 3, 6);
    ctx.fillStyle = '#4c5738'; ctx.fillRect(9, 3, 18, 9);
    ctx.fillStyle = '#dc9050'; ctx.fillRect(12, 6, 15, 3);
    if (outfit.clothes === 'traveler-scarf') {
      ctx.fillStyle='#b56258'; ctx.fillRect(-14,5,28,6); ctx.fillRect(-22,11,13,5); ctx.fillRect(-28,15,13,4);
      ctx.fillStyle='#e7967b'; ctx.fillRect(-12,5,24,2);
    } else if (outfit.clothes === 'floral-shirt') {
      ctx.fillStyle='#66aaa0'; ctx.fillRect(-17,3,27,12); ctx.fillRect(-13,15,20,3);
      ctx.fillStyle='#f3dfaf'; ctx.fillRect(-13,5,4,4); ctx.fillRect(-2,10,4,4); ctx.fillRect(5,4,3,3);
    } else if (outfit.clothes === 'silk-vest') {
      ctx.fillStyle='#ad5866'; ctx.fillRect(-15,1,26,14);
      ctx.fillStyle='#eccb77'; ctx.fillRect(-2,1,3,14); ctx.fillRect(1,5,7,2); ctx.fillRect(1,10,7,2);
    }
    ctx.fillStyle = '#4c5738'; ctx.fillRect(-26, flapFrame ? -3 : 3, 18, 12);
    ctx.fillStyle = '#f8df92'; ctx.fillRect(-23, flapFrame ? -3 : 3, 12, 9);
    ctx.fillStyle = '#d5ae50'; ctx.fillRect(-20, flapFrame ? 3 : 9, 9, 3);
    if (outfit.head === 'pine-beanie') {
      ctx.fillStyle='#685c86'; ctx.fillRect(-16,-24,30,10); ctx.fillRect(-11,-28,20,5);
      ctx.fillStyle='#b3a4c7'; ctx.fillRect(-18,-17,35,5); ctx.fillRect(-4,-34,8,7);
    } else if (outfit.head === 'conical-hat') {
      ctx.fillStyle='#756345'; ctx.beginPath(); ctx.moveTo(-30,-12); ctx.lineTo(-1,-35); ctx.lineTo(27,-12); ctx.closePath(); ctx.fill();
      ctx.fillStyle='#e6cf8c'; ctx.beginPath(); ctx.moveTo(-26,-15); ctx.lineTo(-1,-32); ctx.lineTo(23,-15); ctx.closePath(); ctx.fill();
      ctx.fillStyle='#f6e6b2'; ctx.fillRect(-19,-17,38,3);
    } else if (outfit.head === 'lotus-crown') {
      ctx.fillStyle='#ad6987';
      for (const [px,py] of [[-18,-26],[-7,-33],[4,-26]]) { ctx.fillRect(px,py,10,15); ctx.fillRect(px+3,py-3,4,5); }
      ctx.fillStyle='#e4a8b5'; ctx.fillRect(-15,-25,5,11); ctx.fillRect(-4,-32,5,17); ctx.fillRect(7,-25,5,11);
      ctx.fillStyle='#d7b762'; ctx.fillRect(-18,-16,34,5);
    }
    if (outfit.gear === 'aviator-goggles') {
      ctx.fillStyle='#7c6247'; ctx.fillRect(-18,-9,38,5); ctx.fillRect(1,-12,21,14);
      ctx.fillStyle='#a4dbdf'; ctx.fillRect(4,-9,6,8); ctx.fillRect(13,-9,6,8);
      ctx.fillStyle='#f1ecc9'; ctx.fillRect(5,-8,2,3); ctx.fillRect(14,-8,2,3);
    }
    ctx.restore();
  }
  function drawBird() {
    renderBird(ctx,BIRD_X,Math.round(bird.y),bird.angle,progress.equipped,state !== 'over' && state !== 'paused' && Math.sin(worldTime * 22) > 0);
  }
  function drawPreview(id, outfit, scale=1.8) {
    const preview = typeof id === 'string' ? $(id) : id;
    const context = preview.getContext('2d');
    context.clearRect(0,0,preview.width,preview.height);
    context.imageSmoothingEnabled = false;
    renderBird(context,preview.width/2,preview.height/2+12,0,outfit,false,scale);
  }
  function refreshPreviews() {
    drawPreview('bird-preview',progress.equipped,1.65);
    drawPreview('shop-preview',progress.equipped,2.1);
  }
  function renderShop() {
    updateScore(); refreshPreviews();
    $('shop-grid').innerHTML = ITEMS.map(item => {
      const owned = progress.owned.includes(item.id), equipped = progress.equipped[item.slot] === item.id;
      const affordable = progress.wallet >= item.price;
      const text = equipped ? 'Take off' : owned ? 'Wear it' : affordable ? `Buy · ${item.price} pts` : `${item.price} pts · need ${item.price-progress.wallet} more`;
      const label = equipped ? `Remove ${item.name}` : owned ? `Wear ${item.name}` : `Buy ${item.name} for ${item.price} points`;
      const slotName = { character:'Character', head:'Hat', clothes:'Outfit', gear:'Gear' }[item.slot];
      return `<article class="shop-item${equipped?' is-equipped':''}" data-item="${item.id}"><canvas width="160" height="128" aria-label="${item.name} preview"></canvas><span class="item-slot">${slotName}${owned?' · owned':''}</span><h3>${item.name}</h3><p class="item-description">${item.description}</p><button class="item-button${owned?' is-owned':''}" type="button" data-buy="${item.id}" aria-label="${label}"${!owned&&!affordable?' disabled':''}>${text}</button></article>`;
    }).join('');
    $('shop-grid').querySelectorAll('[data-item]').forEach(card => {
      const item = ITEMS.find(entry => entry.id === card.dataset.item);
      // A hat or outfit preview shows the bird itself, even while a character is worn.
      const look = item.slot === 'character' ? { character:item.id } : { ...progress.equipped, character:undefined, [item.slot]:item.id };
      drawPreview(card.querySelector('canvas'),look,1.7);
    });
  }
  function openShop() {
    if ($('shop-dialog').open) return;
    if (state === 'running') pause();
    renderShop();
    $('shop-message').textContent = state === 'paused' ? 'Your flight is paused. Browse at your own pace.' : 'Pass pipes to earn points. Your purchases stay yours.';
    $('shop-dialog').showModal();
  }
  function equipItem(item) {
    progress.equipped[item.slot] = item.id;
    if (item.slot === 'character') return `You are now the ${item.name}. Looking good!`;
    // Bird clothes are hidden under a character, so wearing one switches back to the bird.
    const hadCharacter = Boolean(progress.equipped.character);
    delete progress.equipped.character;
    return `${item.name} equipped.` + (hadCharacter ? ' Back to your bird!' : ' Looking good!');
  }
  function shopItem(id) {
    if (!$('shop-dialog').open) return;
    const item = ITEMS.find(entry => entry.id === id);
    if (!item) return;
    let message;
    if (progress.owned.includes(item.id)) {
      if (progress.equipped[item.slot] === item.id) {
        delete progress.equipped[item.slot]; message = `${item.name} removed. You still own it.`;
      } else {
        message = equipItem(item);
      }
    } else {
      if (progress.wallet < item.price) return;
      progress.wallet -= item.price;
      progress.owned.push(item.id);
      equipItem(item);
      message = `${item.name} bought for ${item.price} points and equipped.`;
      tone(700,1100,.12);
    }
    saveProgress(); renderShop();
    $('shop-message').textContent = message + (storageAvailable?'':' Browser saving is unavailable; this outfit lasts for this tab.');
    $('shop-grid').querySelector(`[data-buy="${item.id}"]`).focus({preventScroll:true});
  }
  function mix(a, b, t) {
    const n = h => [1,3,5].map(i => parseInt(h.slice(i, i + 2), 16));
    const x = n(a), y = n(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  function ground() {
    const t = fadeProgress(), from = DESTINATIONS[previousCity], to = DESTINATIONS[cityIndex];
    const destination = t >= 1 ? to : { grass:mix(from.grass, to.grass, t), ground:mix(from.ground, to.ground, t) };
    ctx.fillStyle = '#517a4e'; ctx.fillRect(0, FLOOR, W, 5);
    ctx.fillStyle = '#c1d18b'; ctx.fillRect(0, FLOOR + 5, W, 13);
    ctx.fillStyle = destination.grass;
    for (let x = -(travel % 22); x < W; x += 22) { ctx.fillRect(x, FLOOR + 5, 11, 5); ctx.fillRect(x + 7, FLOOR + 10, 11, 5); }
    ctx.fillStyle = '#677f4b'; ctx.fillRect(0, FLOOR + 18, W, 3);
    ctx.fillStyle = destination.ground; ctx.fillRect(0, FLOOR + 21, W, H - FLOOR - 21);
    ctx.fillStyle = '#d6cda3';
    for (let x = -(travel * 0.7 % 39); x < W; x += 39) { ctx.fillRect(x, FLOOR + 34, 4, 3); ctx.fillRect(x + 21, FLOOR + 54, 3, 3); }
  }
  function draw() {
    if (worldTime >= destinationUntil) $('destination-toast').classList.remove('is-visible');
    scenery();
    for (const pipe of pipes) drawPipe(pipe);
    for (const particle of particles) {
      ctx.globalAlpha = Math.max(0, particle.life / 0.35) * 0.65;
      ctx.fillStyle = '#f8f1c9'; ctx.fillRect(particle.x, particle.y, 4, 4);
    }
    ctx.globalAlpha = 1;
    drawBird(); ground();
    if (state === 'over' && deathTime < 0.13 && !reducedMotion) {
      ctx.fillStyle = `rgba(255,250,225,${0.45 * (1 - deathTime / 0.13)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const bounds = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(bounds.width * ratio));
    canvas.height = Math.max(1, Math.round(bounds.height * ratio));
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.imageSmoothingEnabled = false;
    draw();
  }
  function frame(time) {
    const elapsed = lastTime === null ? 0 : Math.min(0.05, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    accumulator += elapsed;
    while (accumulator >= STEP) { update(STEP); accumulator -= STEP; }
    draw();
    requestAnimationFrame(frame);
  }
  // A small window for src/online.js: read progress and draw any player's look.
  function cleanLook(look) {
    const clean = {};
    if (look && typeof look === 'object') {
      for (const slot of SLOTS) {
        const id = look[slot];
        if (ITEMS.some(item => item.id === id && item.slot === slot)) clean[slot] = id;
      }
    }
    return clean;
  }
  const safeCount = value => validCount(value) ? value : 0;
  // Replace this browser's progress with a saved account (after logging in).
  function setProgress(saved) {
    progress.wallet = safeCount(saved.wallet);
    progress.totalEarned = Math.max(safeCount(saved.totalEarned), progress.wallet);
    best = safeCount(saved.best);
    progress.owned = Array.isArray(saved.owned) ? [...new Set(saved.owned.filter(id => ITEMS.some(item => item.id === id)))] : [];
    progress.equipped = {};
    const look = cleanLook(saved.equipped);
    for (const slot of SLOTS) if (look[slot] && progress.owned.includes(look[slot])) progress.equipped[slot] = look[slot];
    saveProgress(); updateScore(); refreshPreviews();
    if ($('shop-dialog').open) renderShop();
  }
  window.FlappyGame = Object.freeze({
    progress: () => ({ wallet:progress.wallet, totalEarned:progress.totalEarned, best, owned:[...progress.owned], equipped:cleanLook(progress.equipped) }),
    drawLook: (target, look) => drawPreview(target, cleanLook(look), 1.25),
    setProgress,
    resetProgress: () => setProgress({ wallet:0, totalEarned:0, best:0, owned:[], equipped:{} }),
    pause: () => pause(),
    announce: text => announce(text)
  });
  $('play-button').addEventListener('click', event => { event.stopPropagation(); action(); });
  $('arena').addEventListener('pointerdown', event => {
    if (event.target.closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    $('arena').focus({ preventScroll:true });
    action();
  });
  $('pause-button').addEventListener('click', event => { event.stopPropagation(); pause(); });
  $('open-shop').addEventListener('click',openShop);
  $('overlay-shop').addEventListener('click',event => { event.stopPropagation(); openShop(); });
  $('close-shop').addEventListener('click',() => $('shop-dialog').close());
  $('shop-grid').addEventListener('click',event => {
    const button = event.target.closest('[data-buy]');
    if (button && !button.disabled) shopItem(button.dataset.buy);
  });
  $('shop-dialog').addEventListener('close',() => {
    lastTime = null; accumulator = 0;
    if (state === 'paused') $('play-button').focus({preventScroll:true});
    else $('arena').focus({preventScroll:true});
  });
  $('sound-toggle').addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    $('sound-toggle').setAttribute('aria-pressed', String(soundEnabled));
    $('sound-toggle').setAttribute('aria-label', soundEnabled ? 'Disable sound' : 'Enable sound');
    $('sound-label').textContent = soundEnabled ? 'Sound on' : 'Sound off';
    $('sound-waves').setAttribute('d', soundEnabled ? 'M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14' : 'm16 9 6 6m0-6-6 6');
    if (soundEnabled) tone(650, 950, 0.1);
  });
  document.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (dialogOpen()) return;
    if (event.code === 'Space' || event.code === 'ArrowUp') {
      // Preserve the native Space/Enter behavior of focused buttons.
      if (event.code === 'Space' && event.target.closest('button')) return;
      event.preventDefault(); action();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      event.preventDefault();
      if (state === 'running') pause(); else if (state === 'paused') resume();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); lastTime = null; });
  window.addEventListener('blur', pause);
  window.addEventListener('resize', resize);
  saveProgress();
  updateScore();
  updateLocation();
  refreshPreviews();
  resize();
  requestAnimationFrame(frame);
})();
