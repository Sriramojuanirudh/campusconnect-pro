import { mockReports } from './data/mockData.js';
import { calculateSimilarity } from './lib/matcher.js';
import { isLiveMode, supabase, toAppReport, toDatabaseReport, uploadItemImage } from './lib/supabaseClient.js';

const DEMO_KEY = 'campusconnect-demo-reports-v1';
const state = {
  reports: loadDemoReports(),
  currentUser: null,
  admin: false,
  channel: null,
};

const $ = (selector) => document.querySelector(selector);
const els = {
  authPanel: $('#authPanel'), appPanel: $('#appPanel'), userLabel: $('#userLabel'),
  authSubmit: $('#authSubmit'), authForm: $('#authForm'), authMessage: $('#authMessage'),
  reportForm: $('#reportForm'), reportMessage: $('#reportMessage'), reportList: $('#reportList'),
  matchList: $('#matchList'), activityList: $('#activityList'), adminList: $('#adminList'),
  totalReports: $('#totalReports'), lostReports: $('#lostReports'), foundReports: $('#foundReports'),
  searchInput: $('#searchInput'), filterType: $('#filterType'),
  tabs: [...document.querySelectorAll('.tab')], segments: [...document.querySelectorAll('.segment')],
};

function loadDemoReports() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
    return Array.isArray(saved) ? saved : [...mockReports];
  } catch {
    return [...mockReports];
  }
}

function saveDemoReports() {
  if (!isLiveMode) localStorage.setItem(DEMO_KEY, JSON.stringify(state.reports));
}

function notify(element, message, variant = 'info') {
  element.textContent = message;
  element.className = `notice ${variant}`;
}

function setConnection(message, connected = false) {
  let badge = $('#connectionStatus');
  if (!badge) {
    badge = document.createElement('span');
    badge.id = 'connectionStatus';
    badge.className = 'user-pill';
    $('.topbar').append(badge);
  }
  badge.textContent = message;
  badge.setAttribute('aria-live', 'polite');
  badge.dataset.connected = String(connected);
}

function setView(viewName) {
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('hidden', view.id !== viewName);
    view.classList.toggle('active', view.id === viewName);
  });
  els.tabs.forEach((button) => {
    const active = button.dataset.view === viewName;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString([], {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderStats() {
  const lost = state.reports.filter((report) => report.type === 'Lost').length;
  const found = state.reports.filter((report) => report.type === 'Found').length;
  els.totalReports.textContent = state.reports.length;
  els.lostReports.textContent = lost;
  els.foundReports.textContent = found;
  $('#adminTotal').textContent = state.reports.length;
  $('#adminPending').textContent = state.reports.filter((report) => !['resolved', 'flagged'].includes(report.status)).length;
  $('#adminResolved').textContent = state.reports.filter((report) => report.status === 'resolved').length;
}

function renderReports() {
  const query = els.searchInput.value.trim().toLocaleLowerCase();
  const filter = els.filterType.value;
  const filtered = state.reports.filter((report) => {
    const matchesType = filter === 'All' || report.type === filter;
    const searchable = `${report.item} ${report.description} ${report.location}`.toLocaleLowerCase();
    return matchesType && searchable.includes(query);
  });
  els.reportList.replaceChildren();
  if (!filtered.length) {
    els.reportList.append(element('div', 'empty-state', 'No reports match your filters.'));
    return;
  }
  for (const report of filtered) {
    const card = element('article', `report-card ${report.type.toLowerCase()}`);
    const top = element('div', 'report-topline');
    top.append(element('span', `badge ${report.type.toLowerCase()}`, report.type));
    top.append(element('span', `status ${report.status}`, report.status));
    card.append(top, element('h4', '', report.item), element('p', '', report.location));
    card.append(element('div', 'meta', formatDate(report.created_at)));
    card.append(element('p', 'summary', report.description));
    if (report.image_path) {
      const image = element('img', 'report-image');
      image.src = report.image_path;
      image.alt = `Photo of ${report.item}`;
      image.loading = 'lazy';
      card.append(image);
    }
    els.reportList.append(card);
  }
}

function renderMatches() {
  const lost = state.reports.filter((report) => report.type === 'Lost' && report.status !== 'resolved');
  const found = state.reports.filter((report) => report.type === 'Found' && report.status !== 'resolved');
  const matches = [];
  for (const lostItem of lost) {
    for (const foundItem of found) {
      const score = calculateSimilarity(lostItem, foundItem);
      if (score >= 0.25) matches.push({ lostItem, foundItem, score });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  els.matchList.replaceChildren();
  if (!matches.length) {
    els.matchList.append(element('div', 'empty-state', 'No promising matches yet. New reports will be checked automatically.'));
    return;
  }
  for (const { lostItem, foundItem, score } of matches.slice(0, 12)) {
    const card = element('article', 'match-card');
    const badges = element('div');
    badges.append(element('span', 'badge lost', `Lost: ${lostItem.item}`), document.createTextNode(' '), element('span', 'badge found', `Found: ${foundItem.item}`));
    const scoreRow = element('div', 'score-row');
    scoreRow.append(element('strong', '', `${Math.round(score * 100)}%`), element('span', '', 'similarity · suggestion only'));
    card.append(badges, scoreRow, element('p', '', `${lostItem.location} ↔ ${foundItem.location}`));
    els.matchList.append(card);
  }
}

function renderActivity() {
  els.activityList.replaceChildren();
  const latest = [...state.reports].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 4);
  for (const report of latest) {
    const row = element('div', 'activity-item');
    row.append(element('span', `badge ${report.type.toLowerCase()}`, report.type));
    const detail = element('div');
    detail.append(element('strong', '', report.item), element('p', '', report.location));
    row.append(detail);
    els.activityList.append(row);
  }
}

function renderAdmin() {
  els.adminList.replaceChildren();
  if (!state.admin) {
    els.adminList.append(element('div', 'empty-state', 'Admin access is restricted to accounts granted the admin role in Supabase.'));
    return;
  }
  const queue = state.reports.filter((report) => !['resolved', 'flagged'].includes(report.status));
  if (!queue.length) {
    els.adminList.append(element('div', 'empty-state', 'No pending admin actions.'));
    return;
  }
  for (const report of queue) {
    const card = element('article', 'report-card admin-card');
    const top = element('div', 'report-topline');
    top.append(element('span', `badge ${report.type.toLowerCase()}`, report.type), element('span', `status ${report.status}`, report.status));
    const actions = element('div', 'admin-actions');
    const resolve = element('button', 'small-btn approve', 'Resolve');
    const flag = element('button', 'small-btn danger', 'Flag');
    resolve.type = flag.type = 'button';
    resolve.addEventListener('click', () => updateReportStatus(report.id, 'resolved'));
    flag.addEventListener('click', () => updateReportStatus(report.id, 'flagged'));
    actions.append(resolve, flag);
    card.append(top, element('h4', '', report.item), element('p', '', report.location), actions);
    els.adminList.append(card);
  }
}

function renderAll() {
  renderStats();
  renderReports();
  renderMatches();
  renderActivity();
  renderAdmin();
}

async function getProfile(userId) {
  const { data, error } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

async function loadReports() {
  const { data, error } = await supabase.from('items').select('*').neq('status', 'flagged').order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  state.reports = (data || []).map(toAppReport);
  renderAll();
}

function watchReports() {
  if (state.channel) supabase.removeChannel(state.channel);
  state.channel = supabase.channel('campus-items-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => {
      loadReports().catch((error) => setConnection(`Sync error: ${error.message}`, false));
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') setConnection('Live sync connected', true);
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnection('Live sync reconnecting…', false);
    });
}

async function enterWorkspace(user) {
  state.currentUser = user;
  state.admin = false;
  if (isLiveMode) {
    const profile = await getProfile(user.id);
    state.admin = profile?.role === 'admin';
    await loadReports();
    watchReports();
    setConnection('Connecting to live updates…');
  }
  els.userLabel.textContent = `${state.admin ? 'Admin' : 'Student'} • ${user.email || 'Campus member'}`;
  els.authPanel.classList.add('hidden');
  els.appPanel.classList.remove('hidden');
  const adminTab = document.querySelector('[data-view="adminView"]');
  adminTab.classList.toggle('hidden', !state.admin);
  renderAll();
  setView('overviewView');
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const email = $('#email').value.trim();
  const password = $('#password').value;
  if (password.length < 8) {
    notify(els.authMessage, 'Password must be at least 8 characters.', 'error');
    return;
  }
  els.authSubmit.disabled = true;
  try {
    if (!isLiveMode) {
      state.currentUser = { id: 'demo-user', email };
      await enterWorkspace(state.currentUser);
      setConnection('Demo mode · saved in this browser only');
      notify(els.authMessage, 'Demo session started. Configure Supabase to enable real accounts and shared live data.', 'info');
      return;
    }
    const response = state.mode === 'signup'
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    if (response.error) throw response.error;
    if (state.mode === 'signup' && !response.data.session) {
      notify(els.authMessage, 'Account created. Check your email to confirm it, then sign in.', 'success');
      return;
    }
    await enterWorkspace(response.data.user);
    notify(els.authMessage, 'Signed in successfully.', 'success');
  } catch (error) {
    notify(els.authMessage, error.message || 'Unable to sign in.', 'error');
  } finally {
    els.authSubmit.disabled = false;
  }
}

async function handleReportSubmit(event) {
  event.preventDefault();
  if (!state.currentUser) return;
  const submit = event.submitter;
  submit.disabled = true;
  try {
    const file = $('#photoInput').files[0];
    const report = {
      type: $('#reportType').value,
      item: $('#itemName').value.trim(),
      location: $('#locationName').value.trim(),
      description: $('#description').value.trim() || 'No notes provided.',
      image_path: '',
      created_at: new Date().toISOString(),
      status: 'pending',
    };
    if (!report.item || !report.location) throw new Error('Please enter an item name and location.');
    if (isLiveMode) {
      if (file) report.image_path = await uploadItemImage(file, state.currentUser.id);
      const { error } = await supabase.from('items').insert(toDatabaseReport(report, state.currentUser.id));
      if (error) throw error;
      await loadReports();
    } else {
      report.id = crypto.randomUUID();
      report.user_id = state.currentUser.id;
      state.reports.unshift(report);
      saveDemoReports();
      renderAll();
    }
    notify(els.reportMessage, isLiveMode ? 'Report published and shared with campus.' : 'Demo report saved in this browser.', 'success');
    event.target.reset();
  } catch (error) {
    notify(els.reportMessage, error.message || 'Unable to publish report.', 'error');
  } finally {
    submit.disabled = false;
  }
}

async function updateReportStatus(id, status) {
  try {
    if (isLiveMode) {
      const { error } = await supabase.from('items').update({ status }).eq('id', id);
      if (error) throw error;
      await loadReports();
    } else {
      state.reports = state.reports.map((report) => report.id === id ? { ...report, status } : report);
      saveDemoReports();
      renderAll();
    }
  } catch (error) {
    setConnection(`Update failed: ${error.message}`, false);
  }
}

async function signOut() {
  try {
    if (state.channel) await supabase?.removeChannel(state.channel);
    state.channel = null;
    if (isLiveMode) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
    state.currentUser = null;
    state.admin = false;
    els.appPanel.classList.add('hidden');
    els.authPanel.classList.remove('hidden');
    els.userLabel.textContent = 'Not signed in';
    setConnection(isLiveMode ? 'Disconnected' : 'Demo mode · local browser storage');
  } catch (error) {
    setConnection(`Sign out failed: ${error.message}`, false);
  }
}

els.searchInput.addEventListener('input', renderReports);
els.filterType.addEventListener('change', renderReports);
els.tabs.forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
els.segments.forEach((button) => button.addEventListener('click', () => {
  els.segments.forEach((item) => {
    const active = item === button;
    item.classList.toggle('active', active);
    item.setAttribute('aria-selected', String(active));
  });
  state.mode = button.dataset.mode;
  els.authSubmit.textContent = state.mode === 'login' ? 'Log in' : 'Create account';
}));
els.authForm.addEventListener('submit', handleAuthSubmit);
els.reportForm.addEventListener('submit', handleReportSubmit);
$('#signOutButton')?.addEventListener('click', signOut);

renderAll();
setView('overviewView');
setConnection(isLiveMode ? 'Supabase configured' : 'Demo mode · local browser storage');
if (isLiveMode) {
  supabase.auth.getSession().then(async ({ data, error }) => {
    if (error) throw error;
    if (data.session?.user) await enterWorkspace(data.session.user);
  }).catch((error) => {
    setConnection(`Connection error: ${error.message}`, false);
    notify(els.authMessage, 'Could not restore your session. Sign in again.', 'error');
  });
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session) {
      state.currentUser = null;
      state.admin = false;
      els.appPanel.classList.add('hidden');
      els.authPanel.classList.remove('hidden');
    }
  });
}
