// =========================================================================
// ARCHIVO 2 DE 3: app-core.js
// Lógica de fechas de corte, MSI/MCI, abonos, Auth y sincronización Supabase
// =========================================================================

const STORAGE_KEY = 'finanzasmx_tdc_state_v1';
const SB_CONFIG_KEY = 'finanzasmx_supabase_creds_v1';

const DEFAULT_SUPABASE_URL = (window.FINANZAS_CONFIG && window.FINANZAS_CONFIG.SUPABASE_URL) || '';
const DEFAULT_SUPABASE_KEY = (window.FINANZAS_CONFIG && window.FINANZAS_CONFIG.SUPABASE_KEY) || '';

let sbClient = null;
let isCloudConnected = false;
let dbAmountColumn = 'importe';

const DEFAULT_CARDS = [
  {
    id: 'santander',
    name: 'Santander',
    bank: 'Banco Santander',
    cutDay: 12,
    graceDays: 20,
    gradient: 'from-red-600 via-red-700 to-rose-900',
    badgeBg: 'bg-red-100 text-red-800 border-red-200'
  },
  {
    id: 'oro_banamex',
    name: 'Oro Banamex',
    bank: 'Citibanamex',
    cutDay: 6,
    graceDays: 20,
    gradient: 'from-amber-500 via-amber-600 to-yellow-800',
    badgeBg: 'bg-amber-100 text-amber-900 border-amber-200'
  },
  {
    id: 'joy_banamex',
    name: 'Joy Banamex',
    bank: 'Citibanamex',
    cutDay: 13,
    graceDays: 20,
    gradient: 'from-violet-600 via-purple-700 to-indigo-900',
    badgeBg: 'bg-purple-100 text-purple-900 border-purple-200'
  },
  {
    id: 'bbva_oro',
    name: 'BBVA Oro',
    bank: 'BBVA México',
    cutDay: 22,
    graceDays: 20,
    gradient: 'from-blue-700 via-blue-800 to-slate-900',
    badgeBg: 'bg-blue-100 text-blue-900 border-blue-200'
  }
];

const SAMPLE_DATA = {
  isDemo: false,
  cards: JSON.parse(JSON.stringify(DEFAULT_CARDS)),
  dueDateOverrides: {},
  cyclePayments: {},
  domiciliados: [],
  expenses: []
};

let appState = {
  isDemo: false,
  cards: JSON.parse(JSON.stringify(DEFAULT_CARDS)),
  dueDateOverrides: {},
  cyclePayments: {},
  domiciliados: [],
  expenses: []
};

let referenceDateStr = '';
let activeTab = 'movimientos';
let currentModalDueContext = null;

// =========================================================================
// UTILIDADES DE FECHAS Y REGLAS DE CORTE BANCARIO EN MÉXICO
// =========================================================================
function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseISO(isoStr) {
  const [y, m, d] = (isoStr || getTodayISO()).split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function formatISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(isoStr, days) {
  const dt = parseISO(isoStr);
  dt.setDate(dt.getDate() + Number(days));
  return formatISO(dt);
}

function buildClampedDateISO(year, monthIndex, day) {
  const normalized = new Date(year, monthIndex, 1, 12, 0, 0);
  const y = normalized.getFullYear();
  const m = normalized.getMonth();
  const lastDay = new Date(y, m + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDay);
  return formatISO(new Date(y, m, clampedDay, 12, 0, 0));
}

function getCycleCutDateForDate(purchaseISO, cutDay, beforeCutDawn = false) {
  const dt = parseISO(purchaseISO);
  let y = dt.getFullYear();
  let m = dt.getMonth();
  const d = dt.getDate();

  if (d > cutDay || (d === cutDay && !beforeCutDawn)) {
    m += 1;
  }
  return buildClampedDateISO(y, m, cutDay);
}

function getCardCycleInfo(card, refISO) {
  const refDt = parseISO(refISO || getTodayISO());
  let cutYear = refDt.getFullYear();
  let cutMonth = refDt.getMonth();

  if (refDt.getDate() >= card.cutDay) {
    cutMonth += 1;
  }

  const currentCutISO = buildClampedDateISO(cutYear, cutMonth, card.cutDay);
  const nextCutISO = buildClampedDateISO(cutYear, cutMonth + 1, card.cutDay);
  const prevCutISO = buildClampedDateISO(cutYear, cutMonth - 1, card.cutDay);

  const overrideKey = `${card.id}_${currentCutISO}`;
  const isOverridden = Boolean(appState.dueDateOverrides[overrideKey]);
  const dueISO = appState.dueDateOverrides[overrideKey] || addDaysISO(currentCutISO, card.graceDays);

  const prevOverrideKey = `${card.id}_${prevCutISO}`;
  const prevIsOverridden = Boolean(appState.dueDateOverrides[prevOverrideKey]);
  const prevDueISO = appState.dueDateOverrides[prevOverrideKey] || addDaysISO(prevCutISO, card.graceDays);

  const diffMs = parseISO(currentCutISO).getTime() - refDt.getTime();
  const daysToCut = Math.round(diffMs / (1000 * 60 * 60 * 24));

  const prevDueDiffMs = parseISO(prevDueISO).getTime() - refDt.getTime();
  const daysToPrevDue = Math.round(prevDueDiffMs / (1000 * 60 * 60 * 24));

  return {
    currentCutISO,
    nextCutISO,
    prevCutISO,
    dueISO,
    isOverridden,
    daysToCut,
    prevDueISO,
    prevIsOverridden,
    daysToPrevDue
  };
}

function getMonthDifference(startCutISO, targetCutISO) {
  const s = parseISO(startCutISO);
  const t = parseISO(targetCutISO);
  return (t.getFullYear() - s.getFullYear()) * 12 + (t.getMonth() - s.getMonth());
}

function getExpenseAmountForCycle(exp, targetCutISO, cardCutDay) {
  const firstCutISO = getCycleCutDateForDate(exp.fecha, cardCutDay, exp.beforeCutDawn);
  if ((exp.type === 'msi' || exp.type === 'mci') && Number(exp.msiMonths) > 1) {
    const monthsElapsed = getMonthDifference(firstCutISO, targetCutISO);
    const startInstallment = Number(exp.msiStart) || 1;
    const currentInstallment = startInstallment + monthsElapsed;
    const totalMonths = Number(exp.msiMonths);

    if (monthsElapsed >= 0 && currentInstallment <= totalMonths) {
      let monthlyAmount = 0;
      if (exp.type === 'mci' && Number(exp.customMonthly) > 0) {
        monthlyAmount = Number(exp.customMonthly);
      } else if (Number(exp.firstInstallmentAmount) > 0 && totalMonths > 1) {
        if (monthsElapsed === 0) {
          monthlyAmount = Number(exp.firstInstallmentAmount);
        } else {
          const remainingBalance = Number(exp.amount) - Number(exp.firstInstallmentAmount);
          monthlyAmount = remainingBalance / (totalMonths - 1);
        }
      } else {
        monthlyAmount = Number(exp.amount) / totalMonths;
      }
      return {
        applies: true,
        amount: monthlyAmount,
        installmentNumber: currentInstallment,
        totalMonths,
        isMci: exp.type === 'mci'
      };
    }
    return { applies: false, amount: 0 };
  }

  if (firstCutISO === targetCutISO) {
    return { applies: true, amount: Number(exp.amount) };
  }
  return { applies: false, amount: 0 };
}

function formatExcelDate(isoStr) {
  if (!isoStr) return '-';
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const [y, m, d] = isoStr.split('-');
  return `${d}-${months[Number(m) - 1]}-${y.slice(2)}`;
}

function formatCurrency(val) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2
  }).format(Number(val) || 0);
}

function escapeHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// =========================================================================
// PERSISTENCIA EN LOCALSTORAGE + SINCRONIZACIÓN CON SUPABASE Y AUTH
// =========================================================================
function normalizeSupabaseUrl(rawUrl) {
  let clean = (rawUrl || '').trim();
  clean = clean.replace(/\/rest\/v1\/?$/i, '');
  clean = clean.replace(/\/auth\/v1\/?$/i, '');
  clean = clean.replace(/\/+$/, '');
  return clean;
}

function getActiveSupabaseCreds() {
  if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_KEY && !DEFAULT_SUPABASE_KEY.includes('PEGA_AQUI')) {
    const cleanCreds = {
      url: normalizeSupabaseUrl(DEFAULT_SUPABASE_URL),
      key: DEFAULT_SUPABASE_KEY.trim()
    };
    localStorage.setItem(SB_CONFIG_KEY, JSON.stringify(cleanCreds));
    return cleanCreds;
  }

  try {
    const saved = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || 'null');
    if (saved && saved.url && saved.key) {
      return { url: normalizeSupabaseUrl(saved.url), key: saved.key.trim() };
    }
  } catch (e) {}

  return null;
}

function createSupabaseClientInstance(url, key) {
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('No se pudo cargar la librería de Supabase. Verifica tu conexión a internet.');
  }
  return window.supabase.createClient(url, key);
}

function updateCloudBadgeUI(connected, userEmail = '') {
  isCloudConnected = connected;
  const btn = document.getElementById('cloudStatusBtn');
  const dot = document.getElementById('cloudStatusDot');
  const icon = document.getElementById('cloudStatusIcon');
  const text = document.getElementById('cloudStatusText');
  const disconnectBtn = document.getElementById('sbDisconnectBtn');
  const logoutBtn = document.getElementById('logoutBtn');

  if (connected) {
    btn.className = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500 animate-pulse';
    icon.className = 'fa-solid fa-cloud text-emerald-600';
    text.textContent = 'Supabase Protegido';
    if (userEmail) btn.title = `Sesión iniciada como ${userEmail}`;
    if (disconnectBtn) disconnectBtn.classList.remove('hidden');
    if (logoutBtn) logoutBtn.classList.remove('hidden');
  } else {
    btn.className = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200';
    dot.className = 'w-2 h-2 rounded-full bg-slate-400';
    icon.className = 'fa-solid fa-cloud text-slate-500';
    text.textContent = 'Modo Local';
    if (disconnectBtn) disconnectBtn.classList.add('hidden');
    if (logoutBtn) logoutBtn.classList.add('hidden');
  }
}

async function initAuthAndCloud() {
  const creds = getActiveSupabaseCreds();
  const lockScreen = document.getElementById('authLockScreen');
  const setupDetails = document.getElementById('loginSbSetupDetails');

  if (!creds) {
    updateCloudBadgeUI(false);
    if (setupDetails) {
      setupDetails.classList.remove('hidden');
      setupDetails.open = true;
    }
    if (lockScreen) lockScreen.classList.remove('hidden');
    return false;
  }

  if (setupDetails) {
    setupDetails.classList.add('hidden');
  }

  const urlIn = document.getElementById('loginSbUrlInput');
  const keyIn = document.getElementById('loginSbKeyInput');
  if (urlIn) urlIn.value = creds.url;
  if (keyIn) keyIn.value = creds.key;

  try {
    sbClient = createSupabaseClientInstance(creds.url, creds.key);
    const { data: { session } } = await sbClient.auth.getSession();

    if (session && session.user) {
      lockScreen.classList.add('hidden');
      updateCloudBadgeUI(true, session.user.email);
      const ok = await pullFromSupabase();
      if (ok && typeof refreshAllViews === 'function') {
        refreshAllViews();
      }
      return true;
    } else {
      localStorage.removeItem(STORAGE_KEY);
      appState = {
        isDemo: false,
        cards: JSON.parse(JSON.stringify(DEFAULT_CARDS)),
        dueDateOverrides: {},
        cyclePayments: {},
        domiciliados: [],
        expenses: []
      };
      if (typeof refreshAllViews === 'function') refreshAllViews();
      lockScreen.classList.remove('hidden');
      return false;
    }
  } catch (e) {
    console.error('Error iniciando sesión Supabase:', e);
    lockScreen.classList.remove('hidden');
    return false;
  }
}

async function handleAuthLogin(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();

  const email = (document.getElementById('loginEmailInput').value || '').trim();
  const password = document.getElementById('loginPasswordInput').value || '';
  const errBox = document.getElementById('loginErrorMsg');
  const btn = document.getElementById('loginSubmitBtn');

  errBox.classList.add('hidden');

  if (!email || !password) {
    errBox.textContent = 'Ingresa tu correo electrónico y contraseña.';
    errBox.classList.remove('hidden');
    return;
  }

  let creds = getActiveSupabaseCreds();
  if (!creds) {
    const inputUrl = normalizeSupabaseUrl(document.getElementById('loginSbUrlInput').value);
    const inputKey = document.getElementById('loginSbKeyInput').value.trim();
    if (inputUrl && inputKey) {
      creds = { url: inputUrl, key: inputKey };
      localStorage.setItem(SB_CONFIG_KEY, JSON.stringify(creds));
    }
  }

  if (!creds) {
    errBox.textContent = 'No se encontraron las credenciales de Supabase.';
    errBox.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Verificando acceso...</span>';

  try {
    sbClient = createSupabaseClientInstance(creds.url, creds.key);
    const { data, error } = await sbClient.auth.signInWithPassword({ email, password });

    if (error) {
      throw new Error(error.message === 'Invalid login credentials'
        ? 'Correo o contraseña incorrectos.'
        : error.message);
    }

    document.getElementById('authLockScreen').classList.add('hidden');
    updateCloudBadgeUI(true, data.user.email);

    const pulled = await pullFromSupabase();
    if (pulled) {
      if (typeof refreshAllViews === 'function') refreshAllViews();
      showToast(`Bienvenido, ${data.user.email}`);
    } else {
      showToast('Sesión iniciada. Si tus tablas están vacías, sincroniza tus datos.', 'warning');
    }
  } catch (err) {
    console.error('Login error:', err);
    errBox.textContent = err.message || 'No se pudo iniciar sesión.';
    errBox.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> <span>Iniciar Sesión</span>';
  }
}

async function handleAuthLogout() {
  if (sbClient) {
    await sbClient.auth.signOut();
  }
  updateCloudBadgeUI(false);
  document.getElementById('loginPasswordInput').value = '';
  document.getElementById('authLockScreen').classList.remove('hidden');
  showToast('Sesión cerrada y pantalla bloqueada.');
}

function bypassAuthToLocalMode() {
  document.getElementById('authLockScreen').classList.add('hidden');
  updateCloudBadgeUI(false);
  showToast('Entraste en Modo Local (sin conexión a nube).');
}

function extractNumericAmount(row) {
  if (!row || typeof row !== 'object') return 0;
  const candidates = ['importe', 'amount', 'monto', 'total', 'cargo', 'valor'];
  for (const key of candidates) {
    if (row[key] !== undefined && row[key] !== null && !isNaN(Number(row[key]))) {
      dbAmountColumn = key;
      return Number(row[key]);
    }
  }
  return 0;
}

async function pullFromSupabase() {
  if (!sbClient) return false;
  try {
    const [resCards, resMovs, resDoms, resOverrides, resPayments] = await Promise.all([
      sbClient.from('tdc_tarjetas').select('*'),
      sbClient.from('tdc_movimientos').select('*').order('fecha', { ascending: true }),
      sbClient.from('tdc_domiciliados').select('*'),
      sbClient.from('tdc_ajustes_pago').select('*'),
      sbClient.from('tdc_abonos_corte').select('*')
    ]);

    if (resCards.error || resMovs.error) return false;

    if (resCards.data && resCards.data.length > 0) {
      appState.cards = resCards.data.map(r => ({
        id: r.id,
        name: r.name,
        bank: r.bank,
        cutDay: Number(r.cut_day),
        graceDays: Number(r.grace_days),
        gradient: r.gradient || 'from-slate-700 to-slate-900',
        badgeBg: r.badge_bg || 'bg-slate-100 text-slate-800 border-slate-200'
      }));
    }

    appState.expenses = (resMovs.data || []).map(r => {
      const rawConcept = r.concepto || '';
      const isBanamexDiferimiento = rawConcept.toUpperCase().includes('DIFERIMIENTO DE SALDO APP MOBILE');
      const bbvaFirstInstallments = {
        'mov_bbva_wmexpress_3msi': 90.00,
        'mov_bbva_simi_3msi': 77.00,
        'mov_bbva_merpago_3msi': 267.00
      };
      return {
        id: r.id,
        cardId: r.card_id,
        fecha: r.fecha,
        concepto: rawConcept,
        amount: extractNumericAmount(r),
        type: isBanamexDiferimiento ? 'mci' : (r.modalidad || r.type || 'contado'),
        msiMonths: isBanamexDiferimiento ? 12 : (Number(r.msi_months ?? r.msi_total ?? 1) || 1),
        msiStart: Number(r.msi_current ?? r.msi_start ?? 1) || 1,
        customMonthly: isBanamexDiferimiento ? 391.09 : (Number(r.custom_monthly) || 0),
        firstInstallmentAmount: bbvaFirstInstallments[r.id] || 0,
        forMom: Boolean(r.para_mama ?? r.for_mom ?? r.es_mama),
        beforeCutDawn: Boolean(r.before_cut_dawn ?? r.antes_corte)
      };
    });

    const oroCard = appState.cards.find(c => c.id === 'oro_banamex') || appState.cards.find(c => c.id === 'oro');
    const oroCardId = oroCard ? oroCard.id : 'oro_banamex';
    const hasDiferimiento = appState.expenses.some(e =>
      (e.cardId === 'oro_banamex' || e.cardId === 'oro') && e.concepto.toUpperCase().includes('DIFERIMIENTO DE SALDO')
    );
    if (!hasDiferimiento) {
      appState.expenses.push({
        id: 'mov_banamex_dif_4000',
        cardId: oroCardId,
        fecha: '2026-11-06',
        concepto: 'DIFERIMIENTO DE SALDO APP MOBILE (25% anual)',
        amount: 4000.00,
        type: 'mci',
        msiMonths: 12,
        msiStart: 1,
        customMonthly: 391.09,
        forMom: false,
        beforeCutDawn: true
      });
      await pushLocalDataToSupabase(true);
    }

    appState.domiciliados = (resDoms.data || []).map(r => ({
      id: r.id,
      cardId: r.card_id,
      concepto: r.concepto,
      amount: extractNumericAmount(r),
      day: Number(r.day_of_month ?? r.day ?? r.dia_cargo ?? 15) || 15,
      forMom: Boolean(r.para_mama ?? r.for_mom ?? r.es_mama)
    }));

    const ovMap = {};
    (resOverrides.data || []).forEach(r => {
      ovMap[r.override_key] = r.due_date;
    });
    appState.dueDateOverrides = ovMap;

    const payMap = {};
    if (!resPayments.error && resPayments.data) {
      resPayments.data.forEach(r => {
        payMap[r.cycle_key] = {
          paidAmount: Number(r.paid_amount) || 0,
          isPaid: Boolean(r.is_paid)
        };
      });
    }
    appState.cyclePayments = payMap;
    appState.isDemo = false;

    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    return true;
  } catch (err) {
    console.error('Error leyendo de Supabase:', err);
    return false;
  }
}

async function pushLocalDataToSupabase(silent = false) {
  if (!sbClient) return;
  try {
    const cardsRows = appState.cards.map(c => ({
      id: c.id,
      name: c.name,
      bank: c.bank,
      cut_day: c.cutDay,
      grace_days: c.graceDays,
      gradient: c.gradient,
      badge_bg: c.badgeBg
    }));
    await sbClient.from('tdc_tarjetas').upsert(cardsRows);

    if (appState.expenses.length > 0) {
      const movRows = appState.expenses.map(e => {
        const row = {
          id: e.id,
          card_id: e.cardId,
          fecha: e.fecha,
          concepto: e.concepto,
          modalidad: e.type || 'contado',
          msi_months: Number(e.msiMonths) || 1,
          msi_current: Number(e.msiStart) || 1,
          para_mama: Boolean(e.forMom)
        };
        row[dbAmountColumn] = Number(e.amount);
        return row;
      });
      await sbClient.from('tdc_movimientos').upsert(movRows);
    }

    if (appState.domiciliados.length > 0) {
      const domRows = appState.domiciliados.map(d => {
        const row = {
          id: d.id,
          card_id: d.cardId,
          concepto: d.concepto,
          day_of_month: Number(d.day) || 15,
          active: true
        };
        row[dbAmountColumn] = Number(d.amount);
        return row;
      });
      await sbClient.from('tdc_domiciliados').upsert(domRows);
    }

    const ovKeys = Object.keys(appState.dueDateOverrides || {});
    if (ovKeys.length > 0) {
      const ovRows = ovKeys.map(k => ({
        override_key: k,
        due_date: appState.dueDateOverrides[k]
      }));
      await sbClient.from('tdc_ajustes_pago').upsert(ovRows);
    }

    const payKeys = Object.keys(appState.cyclePayments || {});
    if (payKeys.length > 0) {
      const payRows = payKeys.map(k => ({
        cycle_key: k,
        paid_amount: Number(appState.cyclePayments[k].paidAmount) || 0,
        is_paid: Boolean(appState.cyclePayments[k].isPaid)
      }));
      await sbClient.from('tdc_abonos_corte').upsert(payRows);
    }

    if (!silent) showToast('Datos sincronizados correctamente con Supabase.');
  } catch (err) {
    console.error('Error sincronizando con Supabase:', err);
    showToast('Error al sincronizar cambios con la nube.', 'error');
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      appState = JSON.parse(raw);
      if (!appState.cards || appState.cards.length === 0) {
        appState.cards = JSON.parse(JSON.stringify(DEFAULT_CARDS));
      }
      if (!appState.dueDateOverrides) appState.dueDateOverrides = {};
      if (!appState.cyclePayments) appState.cyclePayments = {};
      if (!appState.expenses) appState.expenses = [];
      if (!appState.domiciliados) appState.domiciliados = [];
    } else {
      appState = JSON.parse(JSON.stringify(SAMPLE_DATA));
      saveState(true);
    }
  } catch (err) {
    console.error('Error cargando estado:', err);
    appState = JSON.parse(JSON.stringify(SAMPLE_DATA));
  }
}

function saveState(skipCloud = false) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  const badge = document.getElementById('demoBadge');
  if (badge) {
    if (appState.isDemo) badge.classList.remove('hidden');
    else badge.classList.add('hidden');
  }
  if (!skipCloud && isCloudConnected && sbClient) {
    pushLocalDataToSupabase(true);
  }
}

function setSbModalStatus(msg, type = 'info') {
  const el = document.getElementById('sbModalStatus');
  if (!el) return;
  el.classList.remove('hidden', 'bg-rose-50', 'text-rose-700', 'border-rose-200', 'bg-emerald-50', 'text-emerald-800', 'border-emerald-200', 'bg-slate-100', 'text-slate-700', 'border-slate-200');
  if (type === 'error') {
    el.classList.add('bg-rose-50', 'text-rose-700', 'border-rose-200');
  } else if (type === 'success') {
    el.classList.add('bg-emerald-50', 'text-emerald-800', 'border-emerald-200');
  } else {
    el.classList.add('bg-slate-100', 'text-slate-700', 'border-slate-200');
  }
  el.textContent = msg;
}

function openSupabaseModal() {
  const saved = getActiveSupabaseCreds() || {};
  document.getElementById('sbUrlInput').value = saved.url || '';
  document.getElementById('sbKeyInput').value = saved.key || '';
  document.getElementById('sbModalStatus').classList.add('hidden');
  document.getElementById('supabaseModal').classList.remove('hidden');
}

function closeSupabaseModal() {
  document.getElementById('supabaseModal').classList.add('hidden');
}

function copySupabaseSQL() {
  const textarea = document.getElementById('supabaseSqlCode');
  textarea.select();
  document.execCommand('copy');
  showToast('Script SQL copiado. Pégalo en SQL Editor de Supabase.');
}

async function connectAndSyncSupabase() {
  const rawUrl = document.getElementById('sbUrlInput').value;
  const url = normalizeSupabaseUrl(rawUrl);
  const key = document.getElementById('sbKeyInput').value.trim();
  const connectBtn = document.getElementById('sbConnectBtn');

  if (!url || !key) {
    setSbModalStatus('Por favor ingresa tanto la Project URL como la Publishable / Anon Key.', 'error');
    return;
  }

  document.getElementById('sbUrlInput').value = url;

  try {
    if (connectBtn) {
      connectBtn.disabled = true;
      connectBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Conectando...</span>';
    }
    setSbModalStatus('Verificando conexión y tablas en Supabase...', 'info');

    const client = createSupabaseClientInstance(url, key);
    const { data: { session } } = await client.auth.getSession();

    if (!session) {
      localStorage.setItem(SB_CONFIG_KEY, JSON.stringify({ url, key }));
      closeSupabaseModal();
      document.getElementById('authLockScreen').classList.remove('hidden');
      showToast('Credenciales guardadas. Ahora inicia sesión con tu correo y contraseña.');
      return;
    }

    const { data, error } = await client.from('tdc_tarjetas').select('id').limit(1);

    if (error) {
      throw new Error(error.message || 'No se pudieron leer las tablas. Ejecuta primero el Script SQL.');
    }

    sbClient = client;
    localStorage.setItem(SB_CONFIG_KEY, JSON.stringify({ url, key }));
    updateCloudBadgeUI(true, session.user.email);

    if (!data || data.length === 0) {
      await pushLocalDataToSupabase(true);
      setSbModalStatus('¡Conectado! Se subieron tus tarjetas y movimientos iniciales a Supabase.', 'success');
      showToast('¡Conectado! Tus datos iniciales se subieron a Supabase.');
    } else {
      await pullFromSupabase();
      refreshAllViews();
      setSbModalStatus('¡Conectado! Datos sincronizados desde Supabase PostgreSQL.', 'success');
      showToast('¡Conectado! Datos sincronizados desde Supabase.');
    }

    setTimeout(() => closeSupabaseModal(), 900);
  } catch (err) {
    console.error('Error conectando Supabase:', err);
    setSbModalStatus('Error de conexión: ' + err.message, 'error');
    showToast('Error al conectar con Supabase.', 'error');
  } finally {
    if (connectBtn) {
      connectBtn.disabled = false;
      connectBtn.innerHTML = '<i class="fa-solid fa-plug"></i> <span>Conectar y Sincronizar</span>';
    }
  }
}

function disconnectSupabase() {
  localStorage.removeItem(SB_CONFIG_KEY);
  sbClient = null;
  updateCloudBadgeUI(false);
  closeSupabaseModal();
  showToast('Desconectado de Supabase. Trabajando en modo local.');
}
