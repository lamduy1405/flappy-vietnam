(() => {
  'use strict';
  // Player names and the public ranking, stored in Supabase.
  // The game itself never waits for this file: if the ranking cannot be
  // reached, flights, points and the boutique keep working in this browser.
  const $ = id => document.getElementById(id);
  const NAME_KEY = 'flappy-vietnam-player-name-v1';
  const config = window.FLAPPY_CONFIG || {};
  const game = window.FlappyGame;
  const TOP = 50;
  let client = null, me = null, online = false, myName = '';
  let sortBy = 'best', rows = [], syncTimer = 0, lastSent = '', loading = false;

  try { myName = localStorage.getItem(NAME_KEY) || ''; } catch { /* Name lasts for this tab only. */ }

  const cleanName = value => value.normalize('NFC').replace(/\s+/g, ' ').trim();
  const validName = name => name.length >= 2 && name.length <= 16 && !/[<>]/.test(name);
  function storeName() { try { localStorage.setItem(NAME_KEY, myName); } catch { /* Optional. */ } }
  function setStatus(text) { $('ranking-status').textContent = text; }
  function showName() { $('player-name').textContent = myName || 'New player'; }

  // The game asks these two before a flight starts.
  window.flappyNeedsName = () => !myName;
  window.flappyAskName = () => openNameDialog();

  function openNameDialog(message) {
    const dialog = $('name-dialog');
    $('name-input').value = myName;
    $('name-message').textContent = message || 'Your name shows in the public ranking with your best score, wallet and look.';
    $('name-close').hidden = !myName;
    if (!dialog.open) dialog.showModal();
    $('name-input').focus();
  }

  function rowFor(name) {
    const progress = game.progress();
    return { id: me, name, wallet: progress.wallet, best: progress.best, total_earned: progress.totalEarned, look: progress.equipped };
  }

  async function submitName(event) {
    event.preventDefault();
    const name = cleanName($('name-input').value);
    if (!validName(name)) { $('name-message').textContent = 'Use 2 to 16 characters, without < or >.'; return; }
    if (online) {
      $('name-save').disabled = true;
      $('name-message').textContent = 'Saving your name…';
      const row = rowFor(name);
      const { error } = await client.from('players').upsert(row);
      $('name-save').disabled = false;
      if (error) {
        $('name-message').textContent = error.code === '23505'
          ? `Someone already flies as “${name}”. Try another name.`
          : 'Could not save your name. Check your connection and try again.';
        return;
      }
      lastSent = JSON.stringify(row);
    }
    myName = name;
    storeName(); showName();
    $('name-dialog').close();
    if (online) loadRanking();
    else setStatus('Your name is saved in this browser. It joins the ranking once the ranking can be reached.');
  }

  // Send the player's latest points and look, at most once every 1.5 seconds.
  function queueSync() {
    if (!online || !myName) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 1500);
  }
  async function sync() {
    const row = rowFor(myName);
    const body = JSON.stringify(row);
    if (body === lastSent) return;
    const { error } = await client.from('players').upsert(row);
    if (!error) { lastSent = body; loadRanking(); return; }
    if (error.code === '23505') {
      myName = ''; storeName(); showName();
      openNameDialog(`Someone already flies as “${row.name}”. Pick another name to join the ranking.`);
    }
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
      render();
      await showMyPlace();
      setStatus(rows.length ? `Top ${Math.min(TOP, rows.length)} players · updates every 30 seconds` : 'No players yet. Finish a flight to be the first!');
    } catch {
      setStatus('Could not load the ranking right now. It will try again soon.');
    } finally { loading = false; }
  }

  async function showMyPlace() {
    const line = $('my-place');
    const mine = rows.findIndex(row => row.id === me);
    if (!myName) { line.textContent = ''; return; }
    if (mine >= 0) { line.textContent = `You are number ${mine + 1}.`; return; }
    const value = game.progress()[sortBy === 'best' ? 'best' : 'wallet'];
    const { count, error } = await client.from('players').select('id', { count: 'exact', head: true }).gt(sortBy, value);
    line.textContent = error ? '' : `You are number ${count + 1}, with ${value} ${sortBy === 'best' ? 'pipes' : 'points'}.`;
  }

  function render() {
    const list = $('ranking-list');
    list.innerHTML = rows.map((row, index) => `<li class="rank-row${row.id === me ? ' is-me' : ''}">
      <span class="rank-place">${index + 1}</span>
      <canvas width="84" height="70" aria-hidden="true"></canvas>
      <span class="rank-name"></span>
      <span class="rank-number${sortBy === 'best' ? ' is-sorted' : ''}"><strong></strong><small>best</small></span>
      <span class="rank-number${sortBy === 'wallet' ? ' is-sorted' : ''}"><strong></strong><small>wallet</small></span>
    </li>`).join('');
    // Names and numbers come from other players, so they are set as plain text.
    list.querySelectorAll('.rank-row').forEach((item, index) => {
      const row = rows[index];
      item.querySelector('.rank-name').textContent = row.name + (row.id === me ? ' (you)' : '');
      const [best, wallet] = item.querySelectorAll('.rank-number strong');
      best.textContent = Number(row.best) || 0;
      wallet.textContent = Number(row.wallet) || 0;
      game.drawLook(item.querySelector('canvas'), row.look);
    });
  }

  async function connect() {
    if (!config.supabaseUrl || !config.supabaseKey || !window.supabase) {
      setStatus('The online ranking is not switched on yet. Your game still saves in this browser.');
      return;
    }
    try {
      client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
      let { data: { session } } = await client.auth.getSession();
      if (session) {
        // A saved login can belong to a removed player: check it, and start fresh if so.
        const { error } = await client.auth.getUser();
        if (error) { await client.auth.signOut({ scope: 'local' }).catch(() => {}); session = null; }
      }
      if (!session) {
        // Each browser gets its own anonymous player account: no email or password needed.
        const { data, error } = await client.auth.signInAnonymously();
        if (error) throw error;
        session = data.session;
      }
      me = session.user.id;
      online = true;
      const { data: saved } = await client.from('players').select('name').eq('id', me).maybeSingle();
      if (saved?.name) {
        myName = saved.name; storeName(); showName();
        if ($('name-dialog').open && !$('name-save').disabled) $('name-dialog').close();
      }
      if (myName) queueSync();
      await loadRanking();
      setInterval(() => { if (!document.hidden) loadRanking(); }, 30000);
    } catch {
      online = false;
      setStatus('Could not reach the ranking right now. Your points are still saved in this browser.');
    }
  }

  $('name-form').addEventListener('submit', submitName);
  $('name-close').addEventListener('click', () => $('name-dialog').close());
  // A name is required: Escape cannot skip the first name prompt.
  $('name-dialog').addEventListener('cancel', event => { if (!myName) event.preventDefault(); });
  $('name-dialog').addEventListener('close', () => $('arena').focus({ preventScroll: true }));
  $('change-name').addEventListener('click', () => openNameDialog());
  document.querySelectorAll('[data-sort]').forEach(button => button.addEventListener('click', () => {
    sortBy = button.dataset.sort;
    document.querySelectorAll('[data-sort]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    loadRanking();
  }));
  document.addEventListener('flappy:progress', queueSync);

  showName();
  if (!myName) openNameDialog();
  connect();
})();
