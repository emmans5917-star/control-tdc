// =========================================================================
// ARCHIVO 3 DE 3: app-ui.js
// Renderizado de tarjetas, tabla de movimientos, apartado Mamá, MSI y modales
// =========================================================================

function showToast(msg, type = 'success') {
  const toast = document.getElementById('toastNotification');
  const icon = document.getElementById('toastIcon');
  const text = document.getElementById('toastMessage');
  if (!toast) return;

  text.textContent = msg;
  icon.className = type === 'error'
    ? 'fa-solid fa-circle-exclamation text-rose-400 text-base'
    : type === 'warning'
    ? 'fa-solid fa-triangle-exclamation text-amber-400 text-base'
    : 'fa-solid fa-circle-check text-emerald-400 text-base';

  toast.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3800);
}

function toggleDataMenu() {
  const menu = document.getElementById('dataMenuDropdown');
  if (menu) menu.classList.toggle('hidden');
}

function populateCardSelectors() {
  const expSelect = document.getElementById('expCardId');
  const filterSelect = document.getElementById('filterCard');
  const domSelect = document.getElementById('domCardId');
  const countBadge = document.getElementById('cardCountBadge');

  const prevFilter = filterSelect ? filterSelect.value : 'all';

  if (countBadge) {
    countBadge.textContent = `${appState.cards.length} tarjetas`;
  }

  if (expSelect) {
    expSelect.innerHTML = appState.cards.map(c =>
      `<option value="${c.id}">${escapeHTML(c.name)} (Corte día ${c.cutDay})</option>`
    ).join('');
  }

  if (filterSelect) {
    filterSelect.innerHTML = `<option value="all">Todas las tarjetas (${appState.cards.length})</option>` +
      appState.cards.map(c => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');
    if ([...filterSelect.options].some(o => o.value === prevFilter)) {
      filterSelect.value = prevFilter;
    }
  }

  if (domSelect) {
    domSelect.innerHTML = appState.cards.map(c =>
      `<option value="${c.id}">${escapeHTML(c.name)}</option>`
    ).join('');
  }
}

function handleReferenceDateChange() {
  const val = document.getElementById('referenceDateInput').value;
  if (val) {
    referenceDateStr = val;
    refreshAllViews();
  }
}

function setReferenceDateToday() {
  referenceDateStr = getTodayISO();
  document.getElementById('referenceDateInput').value = referenceDateStr;
  refreshAllViews();
}

function toggleMsiFields() {
  const type = document.getElementById('expType').value;
  const box = document.getElementById('msiFieldsContainer');
  const mciWrapper = document.getElementById('mciMonthlyFieldWrapper');
  if (type === 'msi' || type === 'mci') {
    box.classList.remove('hidden');
    if (mciWrapper) {
      if (type === 'mci') mciWrapper.classList.remove('hidden');
      else mciWrapper.classList.add('hidden');
    }
  } else {
    box.classList.add('hidden');
  }
  updateLiveCyclePreview();
}

function updateLiveCyclePreview() {
  const cardId = document.getElementById('expCardId').value;
  const fecha = document.getElementById('expDate').value;
  const amount = parseFloat(document.getElementById('expAmount').value) || 0;
  const type = document.getElementById('expType').value;
  const msiMonths = parseInt(document.getElementById('expMsiMonths').value, 10) || 1;
  const mciMonthly = parseFloat(document.getElementById('expMciMonthly')?.value) || 0;
  const beforeCutDawn = document.getElementById('expBeforeCutDawn').checked;

  const card = appState.cards.find(c => c.id === cardId);
  const preview = document.getElementById('liveCyclePreview');
  if (!card || !fecha || !preview) return;

  const cutISO = getCycleCutDateForDate(fecha, card.cutDay, beforeCutDawn);
  const overrideKey = `${card.id}_${cutISO}`;
  const dueISO = appState.dueDateOverrides[overrideKey] || addDaysISO(cutISO, card.graceDays);

  let extra = '';
  if (type === 'msi' && amount > 0) {
    extra = ` · ${formatCurrency(amount / msiMonths)}/mes (${msiMonths} MSI)`;
  } else if (type === 'mci' && amount > 0) {
    const mAmt = mciMonthly > 0 ? mciMonthly : (amount / msiMonths);
    extra = ` · ${formatCurrency(mAmt)}/mes (${msiMonths} MCI)`;
  }

  preview.innerHTML = `
    <i class="fa-regular fa-calendar-check"></i>
    <span>Entra al corte <strong>${formatExcelDate(cutISO)}</strong> · Paga el <strong>${formatExcelDate(dueISO)}</strong>${extra}</span>
  `;
}

function handleAddExpense(e) {
  e.preventDefault();
  const cardId = document.getElementById('expCardId').value;
  const fecha = document.getElementById('expDate').value;
  const concepto = document.getElementById('expConcept').value.trim();
  const amount = parseFloat(document.getElementById('expAmount').value);
  const type = document.getElementById('expType').value;
  const isDeferred = type === 'msi' || type === 'mci';
  const msiMonths = isDeferred ? parseInt(document.getElementById('expMsiMonths').value, 10) : 1;
  const msiStart = isDeferred ? parseInt(document.getElementById('expMsiStart').value, 10) : 1;
  const customMonthly = type === 'mci' ? (parseFloat(document.getElementById('expMciMonthly')?.value) || 0) : 0;
  const forMom = document.getElementById('expForMom').checked;
  const beforeCutDawn = document.getElementById('expBeforeCutDawn').checked;

  if (!concepto || isNaN(amount) || amount <= 0) return;

  const newExp = {
    id: 'mov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    cardId,
    fecha,
    concepto,
    amount,
    type,
    msiMonths,
    msiStart,
    customMonthly,
    forMom,
    beforeCutDawn
  };

  appState.expenses.push(newExp);
  appState.isDemo = false;
  saveState();

  document.getElementById('expConcept').value = '';
  document.getElementById('expAmount').value = '';
  if (document.getElementById('expMciMonthly')) document.getElementById('expMciMonthly').value = '';
  document.getElementById('expForMom').checked = false;
  document.getElementById('expBeforeCutDawn').checked = false;

  refreshAllViews();
  showToast('Movimiento registrado correctamente.');
}

async function deleteExpense(id) {
  appState.expenses = appState.expenses.filter(e => e.id !== id);
  saveState(true);
  if (isCloudConnected && sbClient) {
    await sbClient.from('tdc_movimientos').delete().eq('id', id);
  }
  refreshAllViews();
  showToast('Movimiento eliminado.');
}

function switchTab(tabName) {
  activeTab = tabName;
  ['movimientos', 'mama', 'domiciliados'].forEach(t => {
    const btn = document.getElementById(`tabBtn-${t}`);
    const content = document.getElementById(`tabContent-${t}`);
    if (t === tabName) {
      btn.className = 'tab-btn px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 border-slate-900 text-slate-900 bg-white flex items-center gap-2 cursor-pointer whitespace-nowrap';
      content.classList.remove('hidden');
    } else {
      btn.className = 'tab-btn px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 border-transparent text-slate-500 hover:text-slate-800 flex items-center gap-2 cursor-pointer whitespace-nowrap';
      content.classList.add('hidden');
    }
  });
  refreshAllViews();
}

function renderCardsDashboard() {
  const grid = document.getElementById('cardsGrid');
  const selectedFilterCard = document.getElementById('filterCard').value;

  grid.innerHTML = appState.cards.map(card => {
    const info = getCardCycleInfo(card, referenceDateStr);
    let cycleTotal = 0;
    let momCycleTotal = 0;
    let movCount = 0;

    let prevCycleTotal = 0;
    let prevMovCount = 0;

    appState.expenses.forEach(exp => {
      if (exp.cardId !== card.id) return;
      const res = getExpenseAmountForCycle(exp, info.currentCutISO, card.cutDay);
      if (res.applies) {
        cycleTotal += res.amount;
        if (exp.forMom) momCycleTotal += res.amount;
        movCount++;
      }
      const prevRes = getExpenseAmountForCycle(exp, info.prevCutISO, card.cutDay);
      if (prevRes.applies) {
        prevCycleTotal += prevRes.amount;
        prevMovCount++;
      }
    });

    const prevCycleKey = `${card.id}_${info.prevCutISO}`;
    const prevPayInfo = (appState.cyclePayments && appState.cyclePayments[prevCycleKey]) || { paidAmount: 0, isPaid: false };
    const prevRemaining = Math.max(0, prevCycleTotal - prevPayInfo.paidAmount);
    const isPrevFullyPaid = prevCycleTotal > 0 && prevRemaining <= 0.01;
    const showClosedStatementBox = prevCycleTotal > 0 && (info.daysToPrevDue >= -5 || !isPrevFullyPaid);

    const isSelected = selectedFilterCard === card.id;
    const ringClass = isSelected ? 'ring-4 ring-slate-900/30 scale-[1.01]' : '';

    return `
      <div onclick="selectCardFilter('${card.id}')" class="card-hover cursor-pointer rounded-2xl bg-gradient-to-br ${card.gradient} text-white p-4 shadow-md flex flex-col justify-between relative overflow-hidden ${ringClass}">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="text-[11px] uppercase tracking-wider text-white/75 font-semibold block">${escapeHTML(card.bank)}</span>
            <h3 class="text-base font-extrabold tracking-tight">${escapeHTML(card.name)}</h3>
          </div>
          <span class="px-2.5 py-1 rounded-xl bg-white/15 backdrop-blur-xs text-[11px] font-bold">
            Corte día ${card.cutDay}
          </span>
        </div>

        ${showClosedStatementBox ? `
          <div onclick="event.stopPropagation(); viewClosedCycleMovements('${card.id}')" class="mt-3 p-2.5 rounded-xl ${isPrevFullyPaid ? 'bg-emerald-950/45 border border-emerald-300/40' : 'bg-black/30 border border-amber-300/60'} text-xs space-y-1.5">
            <div class="flex items-center justify-between gap-1">
              <span class="text-[10px] font-extrabold uppercase tracking-wider ${isPrevFullyPaid ? 'text-emerald-200' : 'text-amber-200'}">
                ${isPrevFullyPaid ? '<i class="fa-solid fa-circle-check mr-1"></i>Corte Pagado' : '<i class="fa-solid fa-clock mr-1"></i>Corte Cerrado x Pagar'}
              </span>
              <span class="text-[10px] text-white/80 font-semibold">${formatExcelDate(info.prevCutISO)}</span>
            </div>
            <div class="flex items-baseline justify-between">
              <div>
                <div class="text-lg font-extrabold leading-tight">${formatCurrency(isPrevFullyPaid ? prevCycleTotal : prevRemaining)}</div>
                ${prevPayInfo.paidAmount > 0 && !isPrevFullyPaid ? `<span class="text-[10px] text-emerald-200 block">Abonado: ${formatCurrency(prevPayInfo.paidAmount)} de ${formatCurrency(prevCycleTotal)}</span>` : `<span class="text-[10px] text-white/75 block">${prevMovCount} mov(s) · Vence ${formatExcelDate(info.prevDueISO)}</span>`}
              </div>
              <div class="flex items-center gap-1">
                <button type="button" onclick="event.stopPropagation(); openDueDateModal('${card.id}', '${info.prevCutISO}', '${info.prevDueISO}')" class="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-semibold text-white cursor-pointer" title="Ajustar fecha límite del corte cerrado">
                  <i class="fa-regular fa-calendar"></i>
                </button>
                <button type="button" onclick="event.stopPropagation(); openCyclePaymentModal('${card.id}', '${info.prevCutISO}', ${prevCycleTotal})" class="px-2 py-1 rounded-lg ${isPrevFullyPaid ? 'bg-emerald-500/30 text-emerald-100' : 'bg-amber-400 text-slate-950 hover:bg-amber-300'} text-[10px] font-extrabold cursor-pointer">
                  ${isPrevFullyPaid ? 'Abonos' : 'Abonar'}
                </button>
              </div>
            </div>
          </div>
        ` : ''}

        <div class="my-3.5">
          <span class="text-[11px] text-white/80 block">Nuevo ciclo (corte ${formatExcelDate(info.currentCutISO)}):</span>
          <div class="text-2xl font-extrabold tracking-tight mt-0.5">${formatCurrency(cycleTotal)}</div>
          <div class="flex items-center justify-between text-[11px] text-white/80 mt-1">
            <span>${movCount} movimiento(s)</span>
            ${momCycleTotal > 0 ? `<span class="bg-amber-400/25 text-amber-100 px-2 py-0.5 rounded-lg font-semibold">Mamá: ${formatCurrency(momCycleTotal)}</span>` : ''}
          </div>
        </div>

        <div class="pt-2.5 border-t border-white/15 flex items-center justify-between text-[11px]">
          <div>
            <span class="text-white/70 block">Faltan ${info.daysToCut} día(s) p/corte</span>
            <span class="font-bold text-white">Límite pago: ${formatExcelDate(info.dueISO)} ${info.isOverridden ? '*' : ''}</span>
          </div>
          <button type="button" onclick="event.stopPropagation(); openDueDateModal('${card.id}', '${info.currentCutISO}', '${info.dueISO}')" class="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition cursor-pointer" title="Ajustar fecha límite de pago">
            <i class="fa-solid fa-pen text-[10px]"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function viewClosedCycleMovements(cardId) {
  document.getElementById('filterCard').value = cardId;
  document.getElementById('filterCycle').value = 'previous';
  document.getElementById('filterOwner').value = 'all';
  document.getElementById('filterSearch').value = '';
  switchTab('movimientos');
}

function openCyclePaymentModal(cardId, cutISO, totalAmount) {
  const card = appState.cards.find(c => c.id === cardId);
  const key = `${cardId}_${cutISO}`;
  const existing = (appState.cyclePayments && appState.cyclePayments[key]) || { paidAmount: 0, isPaid: false };

  document.getElementById('payCycleKeyInput').value = key;
  document.getElementById('payCycleTotalInput').value = totalAmount;
  document.getElementById('cyclePaymentSubtitle').textContent = `${card ? card.name : ''} — Corte del ${formatExcelDate(cutISO)}`;
  document.getElementById('payCycleTotalDisplay').textContent = formatCurrency(totalAmount);
  document.getElementById('payCycleAmountInput').value = existing.paidAmount > 0 ? existing.paidAmount.toFixed(2) : '';
  document.getElementById('cyclePaymentModal').classList.remove('hidden');
}

function closeCyclePaymentModal() {
  document.getElementById('cyclePaymentModal').classList.add('hidden');
}

function fillFullCyclePayment() {
  const total = parseFloat(document.getElementById('payCycleTotalInput').value) || 0;
  document.getElementById('payCycleAmountInput').value = total.toFixed(2);
}

function clearCyclePaymentAmount() {
  document.getElementById('payCycleAmountInput').value = '0.00';
}

function saveCyclePayment() {
  const key = document.getElementById('payCycleKeyInput').value;
  const total = parseFloat(document.getElementById('payCycleTotalInput').value) || 0;
  const paid = Math.max(0, parseFloat(document.getElementById('payCycleAmountInput').value) || 0);

  if (!appState.cyclePayments) appState.cyclePayments = {};
  appState.cyclePayments[key] = {
    paidAmount: paid,
    isPaid: paid >= total - 0.01 && total > 0
  };

  saveState();
  refreshAllViews();
  closeCyclePaymentModal();
  showToast(paid >= total - 0.01 ? '¡Corte marcado como liquidado al 100%!' : `Abono de ${formatCurrency(paid)} registrado.`);
}

function selectCardFilter(cardId) {
  const filterEl = document.getElementById('filterCard');
  filterEl.value = filterEl.value === cardId ? 'all' : cardId;
  document.getElementById('filterCycle').value = 'current';
  renderCardsDashboard();
  renderMovementsTable();
}

function renderMovementsTable() {
  const tbody = document.getElementById('movementsTableBody');
  const cardFilter = document.getElementById('filterCard').value;
  const cycleFilter = document.getElementById('filterCycle').value;
  const ownerFilter = document.getElementById('filterOwner').value;
  const typeFilter = document.getElementById('filterType').value;
  const searchFilter = document.getElementById('filterSearch').value.trim().toLowerCase();

  const rows = [];

  appState.expenses.forEach(exp => {
    const card = appState.cards.find(c => c.id === exp.cardId);
    if (!card) return;

    if (cardFilter !== 'all' && exp.cardId !== cardFilter) return;
    if (ownerFilter === 'mine' && exp.forMom) return;
    if (ownerFilter === 'mom' && !exp.forMom) return;
    if (typeFilter !== 'all' && exp.type !== typeFilter) return;
    if (searchFilter && !exp.concepto.toLowerCase().includes(searchFilter)) return;

    const info = getCardCycleInfo(card, referenceDateStr);

    if (cycleFilter === 'all') {
      const cutISO = getCycleCutDateForDate(exp.fecha, card.cutDay, exp.beforeCutDawn);
      const dueISO = appState.dueDateOverrides[`${card.id}_${cutISO}`] || addDaysISO(cutISO, card.graceDays);
      const isDef = exp.type === 'msi' || exp.type === 'mci';
      const displayAmount = isDef
        ? ((exp.type === 'mci' && Number(exp.customMonthly) > 0) ? Number(exp.customMonthly) : (Number(exp.amount) / Number(exp.msiMonths)))
        : Number(exp.amount);
      const tag = exp.type === 'mci' ? `${exp.msiStart}/${exp.msiMonths} MCI` : exp.type === 'msi' ? `${exp.msiStart}/${exp.msiMonths} MSI` : null;
      rows.push({ exp, card, cutISO, dueISO, displayAmount, msiInfo: tag, isMci: exp.type === 'mci' });
    } else {
      const targetCutISO = cycleFilter === 'current'
        ? info.currentCutISO
        : cycleFilter === 'previous'
        ? info.prevCutISO
        : info.nextCutISO;

      const res = getExpenseAmountForCycle(exp, targetCutISO, card.cutDay);
      if (res.applies) {
        const dueISO = appState.dueDateOverrides[`${card.id}_${targetCutISO}`] || addDaysISO(targetCutISO, card.graceDays);
        const tag = res.installmentNumber ? `${res.installmentNumber}/${res.totalMonths} ${res.isMci ? 'MCI' : 'MSI'}` : null;
        rows.push({
          exp,
          card,
          cutISO: targetCutISO,
          dueISO,
          displayAmount: res.amount,
          msiInfo: tag,
          isMci: Boolean(res.isMci)
        });
      }
    }
  });

  rows.sort((a, b) => b.exp.fecha.localeCompare(a.exp.fecha));

  let sum = 0;
  rows.forEach(r => sum += r.displayAmount);

  document.getElementById('badgeCountMovimientos').textContent = rows.length;
  document.getElementById('tableFooterTotal').textContent = formatCurrency(sum);
  if (activeTab === 'movimientos') {
    document.getElementById('filteredTotalDisplay').textContent = formatCurrency(sum);
  }

  if (rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="py-10 text-center text-slate-400">
          No hay movimientos que coincidan con los filtros seleccionados.
        </td>
      </tr>
    `;
    return;
  tbody.innerHTML = rows.map(({ exp, card, cutISO, dueISO, displayAmount, msiInfo, isMci }) => {
    const typeBadge = msiInfo
      ? `<span class="px-2 py-0.5 rounded-lg ${isMci ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-indigo-50 text-indigo-700 border-indigo-200'} border font-bold text-[11px]">${msiInfo}</span>`
      : exp.type === 'domiciliado'
      ? `<span class="px-2 py-0.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 font-semibold text-[11px]">Domiciliado</span>`
      : `<span class="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-medium text-[11px]">Contado</span>`;

    const momBadge = exp.forMom
      ? `<span class="ml-1.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10px]">Mamá</span>`
      : '';

    const isDeferred = exp.type === 'msi' || exp.type === 'mci';

    return `
      <tr class="hover:bg-slate-50/90 transition">
        <td class="py-3 px-3.5 font-medium text-slate-600 whitespace-nowrap">${formatExcelDate(exp.fecha)}</td>
        <td class="py-3 px-3.5 whitespace-nowrap">
          <span class="px-2.5 py-1 rounded-lg border text-[11px] font-bold ${card.badgeBg}">${escapeHTML(card.name)}</span>
        </td>
        <td class="py-3 px-3.5 font-semibold text-slate-900">
          ${escapeHTML(exp.concepto)}${momBadge}
          ${isDeferred ? `<span class="block text-[10px] text-slate-400 font-normal">Capital original: ${formatCurrency(exp.amount)}</span>` : ''}
        </td>
        <td class="py-3 px-3.5 whitespace-nowrap">${typeBadge}</td>
        <td class="py-3 px-3.5 font-medium text-slate-600 whitespace-nowrap">${formatExcelDate(cutISO)}</td>
        <td class="py-3 px-3.5 font-semibold text-slate-800 whitespace-nowrap">${formatExcelDate(dueISO)}</td>
        <td class="py-3 px-3.5 text-right font-extrabold text-slate-900 tabular-nums whitespace-nowrap">${formatCurrency(displayAmount)}</td>
        <td class="py-3 px-3.5 text-center whitespace-nowrap">
          <button onclick="deleteExpense('${exp.id}')" class="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition cursor-pointer" title="Eliminar movimiento">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderMomSection() {
  const cycleMode = document.getElementById('momCycleFilter').value;
  const cardsGrid = document.getElementById('momCardsSummaryGrid');
  const tbody = document.getElementById('momTableBody');

  const momRows = [];
  const totalsByCard = {};
  appState.cards.forEach(c => totalsByCard[c.id] = { card: c, amount: 0, dueISO: '' });

  appState.expenses.forEach(exp => {
    if (!exp.forMom) return;
    const card = appState.cards.find(c => c.id === exp.cardId);
    if (!card) return;

    const info = getCardCycleInfo(card, referenceDateStr);

    if (cycleMode === 'all') {
      const cutISO = getCycleCutDateForDate(exp.fecha, card.cutDay, exp.beforeCutDawn);
      const dueISO = appState.dueDateOverrides[`${card.id}_${cutISO}`] || addDaysISO(cutISO, card.graceDays);
      const amt = exp.type === 'msi' ? (Number(exp.amount) / Number(exp.msiMonths)) : Number(exp.amount);
      momRows.push({ exp, card, cutISO, dueISO, amount: amt, msiLabel: exp.type === 'msi' ? `${exp.msiStart}/${exp.msiMonths} MSI` : 'Contado' });
      totalsByCard[card.id].amount += amt;
      totalsByCard[card.id].dueISO = dueISO;
    } else {
      const targetCutISO = cycleMode === 'current'
        ? info.currentCutISO
        : cycleMode === 'previous'
        ? info.prevCutISO
        : info.nextCutISO;

      const res = getExpenseAmountForCycle(exp, targetCutISO, card.cutDay);
      if (res.applies) {
        const dueISO = appState.dueDateOverrides[`${card.id}_${targetCutISO}`] || addDaysISO(targetCutISO, card.graceDays);
        momRows.push({
          exp,
          card,
          cutISO: targetCutISO,
          dueISO,
          amount: res.amount,
          msiLabel: res.installmentNumber ? `Mensualidad ${res.installmentNumber}/${res.totalMonths}` : '1 pago'
        });
        totalsByCard[card.id].amount += res.amount;
        totalsByCard[card.id].dueISO = dueISO;
      }
    }
  });

  let grandTotal = 0;
  Object.values(totalsByCard).forEach(x => grandTotal += x.amount);

  document.getElementById('badgeCountMama').textContent = momRows.length;
  if (activeTab === 'mama') {
    document.getElementById('filteredTotalDisplay').textContent = formatCurrency(grandTotal);
  }

  cardsGrid.innerHTML = Object.values(totalsByCard).map(({ card, amount, dueISO }) => `
    <div class="p-4 rounded-2xl border ${amount > 0 ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/40'}">
      <div class="flex items-center justify-between">
        <span class="text-xs font-extrabold text-slate-800">${escapeHTML(card.name)}</span>
        <span class="text-[11px] font-semibold text-slate-500">Corte ${card.cutDay}</span>
      </div>
      <div class="text-xl font-extrabold text-slate-900 mt-2 tabular-nums">${formatCurrency(amount)}</div>
      <div class="text-[11px] text-slate-500 mt-1">
        ${dueISO ? `Límite pago: <strong>${formatExcelDate(dueISO)}</strong>` : 'Sin saldo de Mamá en este corte'}
      </div>
    </div>
  `).join('');

  if (momRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-8 text-center text-slate-400">No hay compras registradas para Mamá en este periodo.</td></tr>`;
    return;
  }

  tbody.innerHTML = momRows.map(r => `
    <tr class="hover:bg-amber-50/40">
      <td class="py-3 px-3.5 text-slate-600">${formatExcelDate(r.exp.fecha)}</td>
      <td class="py-3 px-3.5"><span class="px-2 py-0.5 rounded-lg border text-[11px] font-bold ${r.card.badgeBg}">${escapeHTML(r.card.name)}</span></td>
      <td class="py-3 px-3.5 font-semibold text-slate-900">${escapeHTML(r.exp.concepto)}</td>
      <td class="py-3 px-3.5 text-indigo-700 font-semibold">${r.msiLabel}</td>
      <td class="py-3 px-3.5 text-slate-600">${formatExcelDate(r.cutISO)}</td>
      <td class="py-3 px-3.5 font-bold text-slate-800">${formatExcelDate(r.dueISO)}</td>
      <td class="py-3 px-3.5 text-right font-extrabold text-slate-900 tabular-nums">${formatCurrency(r.amount)}</td>
    </tr>
  `).join('');
}

function copyMomSummaryToClipboard() {
  const cycleMode = document.getElementById('momCycleFilter').value;
  const lines = ['*Resumen de Tarjetas — Mamá*'];
  let total = 0;

  appState.cards.forEach(card => {
    const info = getCardCycleInfo(card, referenceDateStr);
    const targetCutISO = cycleMode === 'previous' ? info.prevCutISO : cycleMode === 'next' ? info.nextCutISO : info.currentCutISO;
    const dueISO = appState.dueDateOverrides[`${card.id}_${targetCutISO}`] || addDaysISO(targetCutISO, card.graceDays);

    let cardSum = 0;
    const items = [];
    appState.expenses.forEach(exp => {
      if (!exp.forMom || exp.cardId !== card.id) return;
      const res = getExpenseAmountForCycle(exp, targetCutISO, card.cutDay);
      if (res.applies) {
        cardSum += res.amount;
        const msiTag = res.installmentNumber ? ` (${res.installmentNumber}/${res.totalMonths})` : '';
        items.push(`  • ${exp.concepto}${msiTag}: ${formatCurrency(res.amount)}`);
      }
    });

    if (cardSum > 0) {
      total += cardSum;
      lines.push(`\n*${card.name}* (Pagar antes del ${formatExcelDate(dueISO)}): *${formatCurrency(cardSum)}*`);
      lines.push(...items);
    }
  });

  lines.push(`\n*TOTAL A PAGAR: ${formatCurrency(total)}*`);

  const temp = document.createElement('textarea');
  temp.value = lines.join('\n');
  document.body.appendChild(temp);
  temp.select();
  document.execCommand('copy');
  document.body.removeChild(temp);
  showToast('Resumen de Mamá copiado para pegar en WhatsApp.');
}

function renderDomiciliadosAndMsi() {
  const domGrid = document.getElementById('domiciliadosGrid');
  const msiGrid = document.getElementById('msiActiveGrid');

  const msiList = appState.expenses.filter(e => (e.type === 'msi' || e.type === 'mci') && Number(e.msiMonths) > 1);
  document.getElementById('badgeCountDomiciliados').textContent = appState.domiciliados.length + msiList.length;

  if (activeTab === 'domiciliados') {
    const domSum = appState.domiciliados.reduce((acc, d) => acc + Number(d.amount), 0);
    document.getElementById('filteredTotalDisplay').textContent = formatCurrency(domSum);
  }

  if (appState.domiciliados.length === 0) {
    domGrid.innerHTML = `<div class="col-span-full p-6 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-400">Aún no tienes pagos domiciliados recurrentes guardados.</div>`;
  } else {
    domGrid.innerHTML = appState.domiciliados.map(dom => {
      const card = appState.cards.find(c => c.id === dom.cardId);
      return `
        <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between gap-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <span class="px-2 py-0.5 rounded-lg border text-[10px] font-bold ${card ? card.badgeBg : ''}">${card ? escapeHTML(card.name) : ''}</span>
              <h4 class="text-sm font-bold text-slate-900 mt-1.5">${escapeHTML(dom.concepto)} ${dom.forMom ? '<span class="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">Mamá</span>' : ''}</h4>
              <span class="text-[11px] text-slate-500">Se carga el día ${dom.day} de cada mes</span>
            </div>
            <span class="text-base font-extrabold text-slate-900 tabular-nums">${formatCurrency(dom.amount)}</span>
          </div>
          <div class="flex items-center justify-between pt-2 border-t border-slate-200/70">
            <button onclick="applyDomiciliadoToCurrentCycle('${dom.id}')" class="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer">
              + Aplicar a este mes
            </button>
            <button onclick="deleteDomiciliado('${dom.id}')" class="text-slate-400 hover:text-rose-600 text-xs p-1 cursor-pointer" title="Eliminar domiciliado">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  if (msiList.length === 0) {
    msiGrid.innerHTML = `<div class="col-span-full p-6 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-400">No hay compras a Meses Sin Intereses registradas.</div>`;
  } else {
    msiGrid.innerHTML = msiList.map(exp => {
      const card = appState.cards.find(c => c.id === exp.cardId);
      const info = card ? getCardCycleInfo(card, referenceDateStr) : null;

      // Si el corte cerrado anterior aún no está pagado y este MSI ya aplicaba ahí, mostrar el pago vigente por cubrir
      let targetCutForBadge = info ? info.currentCutISO : null;
      if (card && info) {
        const prevKey = `${card.id}_${info.prevCutISO}`;
        const prevPaid = appState.cyclePayments && appState.cyclePayments[prevKey] && appState.cyclePayments[prevKey].isPaid;
        const prevCheck = getExpenseAmountForCycle(exp, info.prevCutISO, card.cutDay);
        if (!prevPaid && prevCheck.applies) {
          targetCutForBadge = info.prevCutISO;
        }
      }

      const res = card ? getExpenseAmountForCycle(exp, targetCutForBadge, card.cutDay) : { applies: false };
      const isMci = exp.type === 'mci';
      const monthly = res.applies
        ? res.amount
        : ((isMci && Number(exp.customMonthly) > 0) ? Number(exp.customMonthly) : Number(exp.amount) / Number(exp.msiMonths));
      const currentInst = res.installmentNumber || Number(exp.msiStart) || 1;
      const pct = Math.min(100, Math.round((currentInst / Number(exp.msiMonths)) * 100));

      return `
        <div class="p-4 rounded-2xl border ${isMci ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200 bg-white'} space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div>
              <span class="px-2 py-0.5 rounded-lg border text-[10px] font-bold ${card ? card.badgeBg : ''}">${card ? escapeHTML(card.name) : ''}</span>
              ${isMci ? '<span class="ml-1 px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-bold">Con Intereses</span>' : ''}
              <h4 class="text-sm font-bold text-slate-900 mt-1">${escapeHTML(exp.concepto)} ${exp.forMom ? '<span class="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">Mamá</span>' : ''}</h4>
              <span class="text-[11px] text-slate-500">Operación del ${formatExcelDate(exp.fecha)} · Capital original: ${formatCurrency(exp.amount)}</span>
            </div>
            <div class="text-right">
              <span class="text-sm font-extrabold ${isMci ? 'text-rose-700' : 'text-indigo-700'} tabular-nums">${formatCurrency(monthly)}/mes</span>
              <span class="block text-[11px] font-bold text-slate-600">Pago ${currentInst} de ${exp.msiMonths}</span>
            </div>
          </div>
          <div class="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
            <div class="${isMci ? 'bg-rose-600' : 'bg-indigo-600'} h-full rounded-full" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }
}

function openAddDomiciliadoModal() {
  document.getElementById('domiciliadoModal').classList.remove('hidden');
}

function closeAddDomiciliadoModal() {
  document.getElementById('domiciliadoModal').classList.add('hidden');
}

function handleSaveDomiciliado(e) {
  e.preventDefault();
  const dom = {
    id: 'dom_' + Date.now(),
    cardId: document.getElementById('domCardId').value,
    concepto: document.getElementById('domConcept').value.trim(),
    amount: parseFloat(document.getElementById('domAmount').value),
    day: parseInt(document.getElementById('domDay').value, 10) || 15,
    forMom: document.getElementById('domForMom').checked
  };
  appState.domiciliados.push(dom);
  saveState();
  closeAddDomiciliadoModal();
  refreshAllViews();
  showToast('Pago domiciliado guardado.');
}

function applyDomiciliadoToCurrentCycle(domId) {
  const dom = appState.domiciliados.find(d => d.id === domId);
  if (!dom) return;
  const ref = parseISO(referenceDateStr || getTodayISO());
  const fechaISO = buildClampedDateISO(ref.getFullYear(), ref.getMonth(), dom.day);

  appState.expenses.push({
    id: 'mov_' + Date.now(),
    cardId: dom.cardId,
    fecha: fechaISO,
    concepto: dom.concepto,
    amount: Number(dom.amount),
    type: 'domiciliado',
    msiMonths: 1,
    msiStart: 1,
    forMom: Boolean(dom.forMom),
    beforeCutDawn: false
  });
  saveState();
  refreshAllViews();
  showToast(`Cargo "${dom.concepto}" agregado al ciclo.`);
}

async function deleteDomiciliado(domId) {
  appState.domiciliados = appState.domiciliados.filter(d => d.id !== domId);
  saveState(true);
  if (isCloudConnected && sbClient) {
    await sbClient.from('tdc_domiciliados').delete().eq('id', domId);
  }
  refreshAllViews();
  showToast('Domiciliado eliminado.');
}

function openDueDateModal(cardId, cutISO, currentDueISO) {
  const card = appState.cards.find(c => c.id === cardId);
  if (!card) return;
  currentModalDueContext = { cardId, cutISO };
  document.getElementById('modalDueCardName').textContent = card.name;
  document.getElementById('modalDueCutDate').textContent = formatExcelDate(cutISO);
  document.getElementById('modalDueNewDate').value = currentDueISO;
  document.getElementById('dueDateModal').classList.remove('hidden');
}

function closeDueDateModal() {
  document.getElementById('dueDateModal').classList.add('hidden');
  currentModalDueContext = null;
}

function saveDueDateOverride() {
  if (!currentModalDueContext) return;
  const newDate = document.getElementById('modalDueNewDate').value;
  if (!newDate) return;
  const key = `${currentModalDueContext.cardId}_${currentModalDueContext.cutISO}`;
  appState.dueDateOverrides[key] = newDate;
  saveState();
  closeDueDateModal();
  refreshAllViews();
  showToast('Fecha límite de pago actualizada.');
}

async function resetDueDateOverride() {
  if (!currentModalDueContext) return;
  const key = `${currentModalDueContext.cardId}_${currentModalDueContext.cutISO}`;
  delete appState.dueDateOverrides[key];
  saveState(true);
  if (isCloudConnected && sbClient) {
    await sbClient.from('tdc_ajustes_pago').delete().eq('override_key', key);
  }
  closeDueDateModal();
  refreshAllViews();
  showToast('Fecha límite restaurada al cálculo automático.');
}

function openConfigModal() {
  const container = document.getElementById('configCardsList');
  container.innerHTML = appState.cards.map((c, idx) => `
    <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
      <div class="font-bold text-slate-900">Tarjeta #${idx + 1}</div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label class="block text-[11px] font-semibold text-slate-600 mb-1">Nombre</label>
          <input type="text" id="cfgName_${c.id}" value="${escapeHTML(c.name)}" class="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-600 mb-1">Día de Corte</label>
          <input type="number" id="cfgCut_${c.id}" min="1" max="31" value="${c.cutDay}" class="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-600 mb-1">Días p/pagar</label>
          <input type="number" id="cfgGrace_${c.id}" min="10" max="30" value="${c.graceDays}" class="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold" />
        </div>
      </div>
    </div>
  `).join('');
  document.getElementById('configModal').classList.remove('hidden');
}

function closeConfigModal() {
  document.getElementById('configModal').classList.add('hidden');
}

function saveCardsConfig() {
  appState.cards.forEach(c => {
    const nameVal = document.getElementById(`cfgName_${c.id}`).value.trim();
    const cutVal = parseInt(document.getElementById(`cfgCut_${c.id}`).value, 10);
    const graceVal = parseInt(document.getElementById(`cfgGrace_${c.id}`).value, 10);
    if (nameVal) c.name = nameVal;
    if (cutVal >= 1 && cutVal <= 31) c.cutDay = cutVal;
    if (graceVal >= 10 && graceVal <= 30) c.graceDays = graceVal;
  });
  saveState();
  populateCardSelectors();
  closeConfigModal();
  refreshAllViews();
  showToast('Configuración de cortes guardada.');
}

function exportToCSV() {
  const headers = ['Fecha', 'Tarjeta', 'Concepto', 'Modalidad', 'MSI', 'Para_Mama', 'Importe_Total'];
  const lines = [headers.join(',')];
  appState.expenses.forEach(e => {
    const card = appState.cards.find(c => c.id === e.cardId);
    lines.push([
      e.fecha,
      `"${(card ? card.name : e.cardId).replace(/"/g, '""')}"`,
      `"${e.concepto.replace(/"/g, '""')}"`,
      e.type,
      e.type === 'msi' ? `${e.msiStart}/${e.msiMonths}` : '1/1',
      e.forMom ? 'SI' : 'NO',
      e.amount
    ].join(','));
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `FinanzasMX_Tarjetas_${getTodayISO()}.csv`;
  a.click();
  toggleDataMenu();
}

function exportBackupJSON() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Respaldo_FinanzasMX_${getTodayISO()}.json`;
  a.click();
  toggleDataMenu();
}

function importBackupJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed && Array.isArray(parsed.cards) && Array.isArray(parsed.expenses)) {
        appState = parsed;
        if (!appState.cyclePayments) appState.cyclePayments = {};
        saveState();
        populateCardSelectors();
        refreshAllViews();
        showToast('Respaldo restaurado correctamente.');
      }
    } catch (err) {
      showToast('Archivo JSON inválido.', 'error');
    }
  };
  reader.readAsText(file);
  toggleDataMenu();
}

function requestClearAllData() {
  toggleDataMenu();
  document.getElementById('confirmClearModal').classList.remove('hidden');
}

function closeConfirmClearModal() {
  document.getElementById('confirmClearModal').classList.add('hidden');
}

async function executeClearAllData() {
  appState.expenses = [];
  appState.domiciliados = [];
  appState.dueDateOverrides = {};
  appState.cyclePayments = {};
  appState.isDemo = false;
  saveState(true);
  if (isCloudConnected && sbClient) {
    await sbClient.from('tdc_movimientos').delete().neq('id', '');
    await sbClient.from('tdc_domiciliados').delete().neq('id', '');
    await sbClient.from('tdc_ajustes_pago').delete().neq('override_key', '');
    await sbClient.from('tdc_abonos_corte').delete().neq('cycle_key', '');
  }
  closeConfirmClearModal();
  refreshAllViews();
  showToast('Todos los movimientos fueron eliminados.');
}

function refreshAllViews() {
  renderCardsDashboard();
  renderMovementsTable();
  renderMomSection();
  renderDomiciliadosAndMsi();
  updateLiveCyclePreview();
}

document.addEventListener('click', function(e) {
  const wrapper = document.getElementById('dataMenuWrapper');
  const dropdown = document.getElementById('dataMenuDropdown');
  if (wrapper && dropdown && !wrapper.contains(e.target)) {
    dropdown.classList.add('hidden');
  }
});

async function bootstrapFinanzasApp() {
  const loginForm = document.getElementById('authLoginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleAuthLogin);
  }

  const bypassBtn = document.getElementById('bypassLocalBtn');
  if (bypassBtn) {
    bypassBtn.addEventListener('click', bypassAuthToLocalMode);
  }

  loadState();
  referenceDateStr = getTodayISO();
  document.getElementById('referenceDateInput').value = referenceDateStr;
  document.getElementById('expDate').value = getTodayISO();

  const searchEl = document.getElementById('filterSearch');
  if (searchEl) searchEl.value = '';

  populateCardSelectors();
  refreshAllViews();

  setTimeout(() => {
    const s = document.getElementById('filterSearch');
    if (s && s.value.includes('@')) {
      s.value = '';
      renderMovementsTable();
    }
  }, 300);

  await initAuthAndCloud();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapFinanzasApp);
} else {
  bootstrapFinanzasApp();
}
