(() => {
  'use strict';
  // Player accounts (name + password) and the public ranking, stored in Supabase.
  // An account can be opened from any browser: log in and its points, best score,
  // purchases and look come back. The game never waits for this file: if the
  // ranking cannot be reached, flights and the boutique keep working locally.
  const $ = id => document.getElementById(id);
  const NAME_KEY = 'flappy-vietnam-player-name-v1';
  const config = window.FLAPPY_CONFIG || {};
  const game = window.FlappyGame;
  const TOP = 50;
  let client = null, online = false, connecting = true;
  let myName = '', myPlayerId = null, mode = 'new';
  let sortBy = 'best', rows = [], syncTimer = 0, lastSent = '', loading = false, refreshTimer = 0;

  try { myName = localStorage.getItem(NAME_KEY) || ''; } catch { /* Name lasts for this tab only. */ }

  const cleanName = value => value.normalize('NFC').replace(/\s+/g, ' ').trim();
  const validName = name => name.length >= 2 && name.length <= 16 && !/[<>]/.test(name);
  function storeName() { try { myName ? localStorage.setItem(NAME_KEY, myName) : localStorage.removeItem(NAME_KEY); } catch { /* Optional. */ } }
  function setStatus(text) { $('ranking-status').textContent = text; }
  function showName() {
    $('player-name').textContent = myName || 'Not logged in';
    $('logout-button').hidden = !myPlayerId;
  }
  function message(text) { $('name-message').textContent = text; }

  // The game asks these two before a flight starts.
  window.flappyNeedsName = () => !myName;
  window.flappyAskName = () => openAccount(myPlayerId ? 'password' : 'new');

  // One dialog, three jobs: create an account, log in, or add a password.
  const MODES = {
    new: { title: 'What should we call you?', button: 'Create my player', note: 'Pick a name and a password. Use them to log in again on any device and get your points back.' },
    login: { title: 'Welcome back!', button: 'Log in', note: 'Enter the name and password you used before. Your points, best score and outfits come back.' },
    password: { title: 'Protect your points', button: 'Save my password', note: 'Add a password to your player. Then you can log in on any device and keep your points.' }
  };
  function setMode(next, note) {
    mode = next;
    const info = MODES[mode];
    $('name-title').textContent = info.title;
    $('name-save-label').textContent = info.button;
    message(note || info.note);
    $('mode-tabs').hidden = mode === 'password';
    $('name-field').hidden = mode === 'password';
    document.querySelectorAll('[data-mode]').forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.mode === mode)));
    $('password-input').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    $('guest-button').hidden = online || connecting || mode === 'password';
    $('name-close').hidden = !(mode === 'password' || myName);
    $('name-close').textContent = mode === 'password' ? 'Maybe later' : 'Cancel';
  }
  function openAccount(nextMode, note) {
    const dialog = $('name-dialog');
    if (nextMode === 'new' || nextMode === 'login') $('name-input').value = myPlayerId ? '' : myName;
    $('password-input').value = '';
    setMode(nextMode, note);
    if (!dialog.open) dialog.showModal();
    (mode === 'password' ? $('password-input') : $('name-input')).focus();
  }

  function localRow() {
    const progress = game.progress();
    return { p_wallet: progress.wallet, p_best: progress.best, p_total: progress.totalEarned, p_owned: progress.owned, p_look: progress.equipped };
  }
  function signIn(player) {
    myPlayerId = player.id;
    myName = player.name;
    storeName(); showName();
  }

  async function submitAccount(event) {
    event.preventDefault();
    const name = cleanName($('name-input').value);
    const password = $('password-input').value;
    if (mode !== 'password' && !validName(name)) { message('Your name needs 2 to 16 characters, without < or >.'); return; }
    if (password.length < 6) { message('Your password needs at least 6 characters.'); return; }
    if (!online) { message(connecting ? 'Still connecting to the ranking. Try again in a moment.' : 'The ranking cannot be reached right now. You can play as a guest instead.'); return; }
    $('name-save').disabled = true;
    message(mode === 'login' ? 'Checking…' : 'Saving…');
    try {
      if (mode === 'password') {
        const { error } = await client.rpc('set_player_password', { p_password: password });
        if (error) throw error;
      } else if (mode === 'new') {
        // A new player starts with the points already earned in this browser.
        const { data, error } = await client.rpc('register_player', { p_name: name, p_password: password, ...localRow() });
        if (error) throw error;
        signIn(data[0]);
        lastSent = JSON.stringify(localRow());
      } else {
        const { data, error } = await client.rpc('login_player', { p_name: name, p_password: password });
        if (error) throw error;
        const player = data[0];
        signIn(player);
        // The saved account replaces whatever this browser had before.
        game.setProgress({ wallet: player.wallet, totalEarned: player.total_earned, best: player.best, owned: player.owned, equipped: player.look });
        lastSent = JSON.stringify(localRow());
      }
      $('name-dialog').close();
      game.announce(mode === 'login' ? `Welcome back, ${myName}! Your points are back.` : mode === 'password' ? 'Password saved.' : `Welcome, ${myName}!`);
      loadRanking();
    } catch (error) {
      message(error.code === '23505' ? `Someone already flies as “${name}”. Pick another name, or log in if it is you.`
        : error.code === '28P01' ? 'That name and password do not match. Check both and try again.'
        : error.code === '23514' ? 'That name cannot be used. Try another one.'
        : 'Something went wrong. Check your connection and try again.');
    } finally { $('name-save').disabled = false; }
  }

  function playAsGuest() {
    const name = cleanName($('name-input').value);
    if (!validName(name)) { message('Type a name with 2 to 16 characters first.'); return; }
    myName = name; storeName(); showName();
    $('name-dialog').close();
    setStatus('You are playing as a guest. Your points are saved in this browser only.');
  }

  async function logout() {
    game.pause();
    try { if (online) await client.rpc('logout_player'); } catch { /* The local log-out still happens. */ }
    myPlayerId = null; myName = ''; lastSent = '';
    storeName(); showName();
    // Clear this browser so the next person starts fresh. The account stays safe online.
    game.resetProgress();
    renderRows();
    openAccount('login', 'You are logged out. Your points are safe in your account. Log in to play again.');
  }

  // Send the player's latest points and look, at most once every 1.5 seconds.
  function queueSync() {
    if (!online || !myPlayerId) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 1500);
  }
  async function sync() {
    const row = localRow();
    const body = JSON.stringify(row);
    if (body === lastSent || !myPlayerId) return;
    const { error } = await client.rpc('save_progress', row);
    if (!error) { lastSent = body; loadRanking(); }
  }

  async function loadRanking() {
    if (!online || loading) return;
    loading = true;
    try {
      const { data, error } = await client.from('players')
        .select('id,name,wallet,best,look')
        .order(sortBy, { ascending: false })
        .order('updated_at', { ascending: true })
        .limit(TOP);
      if (error) throw error;
      rows = data || [];
      renderRows();
      await showMyPlace();
      setStatus(rows.length ? `Top ${Math.min(TOP, rows.length)} players · updates every 30 seconds` : 'No players yet. Finish a flight to be the first!');
    } catch {
      setStatus('Could not load the ranking right now. It will try again soon.');
    } finally { loading = false; }
  }

  async function showMyPlace() {
    const line = $('my-place');
    if (!myPlayerId) { line.textContent = ''; return; }
    const mine = rows.findIndex(row => row.id === myPlayerId);
    if (mine >= 0) { line.textContent = `You are number ${mine + 1}.`; return; }
    const value = game.progress()[sortBy];
    const { count, error } = await client.from('players').select('id', { count: 'exact', head: true }).gt(sortBy, value);
    line.textContent = error ? '' : `You are number ${count + 1}, with ${value} ${sortBy === 'best' ? 'pipes' : 'points'}.`;
  }

  function renderRows() {
    const list = $('ranking-list');
    list.innerHTML = rows.map((row, index) => `<li class="rank-row${row.id === myPlayerId ? ' is-me' : ''}">
      <span class="rank-place">${index + 1}</span>
      <canvas width="84" height="70" aria-hidden="true"></canvas>
      <span class="rank-name"></span>
      <span class="rank-number${sortBy === 'best' ? ' is-sorted' : ''}"><strong></strong><small>best</small></span>
      <span class="rank-number${sortBy === 'wallet' ? ' is-sorted' : ''}"><strong></strong><small>wallet</small></span>
    </li>`).join('');
    // Names and numbers come from other players, so they are set as plain text.
    list.querySelectorAll('.rank-row').forEach((item, index) => {
      const row = rows[index];
      item.querySelector('.rank-name').textContent = row.name + (row.id === myPlayerId ? ' (you)' : '');
      const [best, wallet] = item.querySelectorAll('.rank-number strong');
      best.textContent = Number(row.best) || 0;
      wallet.textContent = Number(row.wallet) || 0;
      game.drawLook(item.querySelector('canvas'), row.look);
    });
    if (!myPlayerId) $('my-place').textContent = '';
  }

  async function connect() {
    if (!config.supabaseUrl || !config.supabaseKey || !window.supabase) {
      connecting = false;
      setStatus('The online ranking is not switched on yet. Your game still saves in this browser.');
      if ($('name-dialog').open) setMode(mode);
      return;
    }
    try {
      client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
      let { data: { session } } = await client.auth.getSession();
      if (session) {
        // A saved browser login can belong to a removed user: check it, and start fresh if so.
        const { error } = await client.auth.getUser();
        if (error) { await client.auth.signOut({ scope: 'local' }).catch(() => {}); session = null; }
      }
      if (!session) {
        // Each browser gets a hidden technical login; the player account sits on top of it.
        const { error } = await client.auth.signInAnonymously();
        if (error) throw error;
      }
      online = true;
      const { data } = await client.rpc('my_player');
      const player = data?.[0];
      if (player) {
        signIn(player);
        const local = game.progress();
        // Keep whichever is further along, so no points are lost between devices.
        if (player.total_earned > local.totalEarned || player.best > local.best) {
          game.setProgress({ wallet: player.wallet, totalEarned: player.total_earned, best: Math.max(player.best, local.best), owned: player.owned, equipped: player.look });
        }
        if ($('name-dialog').open && mode !== 'password') $('name-dialog').close();
        queueSync();
        if (!player.has_password) openAccount('password', `Hi ${player.name}! Add a password so you can log in on any device and keep your ${Math.max(player.wallet, local.wallet)} points.`);
      } else {
        // Not logged in on this browser: a returning player logs in, a new one signs up.
        myName = ''; storeName(); showName();
        if (!$('name-dialog').open) openAccount('new');
      }
      connecting = false;
      if ($('name-dialog').open) setMode(mode, $('name-message').textContent);
      await loadRanking();
      refreshTimer = setInterval(() => { if (!document.hidden) loadRanking(); }, 30000);
    } catch {
      online = false; connecting = false;
      setStatus('Could not reach the ranking right now. Your points are still saved in this browser.');
      if ($('name-dialog').open) setMode(mode, 'The ranking cannot be reached right now. You can play as a guest; your points stay in this browser.');
    }
  }

  $('name-form').addEventListener('submit', submitAccount);
  $('guest-button').addEventListener('click', playAsGuest);
  $('name-close').addEventListener('click', () => $('name-dialog').close());
  document.querySelectorAll('[data-mode]').forEach(tab => tab.addEventListener('click', () => setMode(tab.dataset.mode)));
  // An account is required: Escape cannot skip the first prompt.
  $('name-dialog').addEventListener('cancel', event => { if (!myName) event.preventDefault(); });
  $('name-dialog').addEventListener('close', () => $('arena').focus({ preventScroll: true }));
  $('change-name').addEventListener('click', () => openAccount(myPlayerId ? 'password' : 'login'));
  $('logout-button').addEventListener('click', logout);
  document.querySelectorAll('[data-sort]').forEach(button => button.addEventListener('click', () => {
    sortBy = button.dataset.sort;
    document.querySelectorAll('[data-sort]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    loadRanking();
  }));
  document.addEventListener('flappy:progress', queueSync);

  showName();
  if (!myName) openAccount('new');
  connect();
})();
