/* =========================================================
   Control Físico Soplado — Motor Principal (app.js)
   ---------------------------------------------------------
   Convención de signos:
   - Diferencia = Físico - Sistema
     * Negativo (< 0)  -> Faltante (en contra)
     * Cero (= 0)      -> Cuadrado
     * Positivo (> 0)  -> Sobrante (a favor)
   - Costo Diferencia  = Diferencia × Costo Unitario (en Bs)
   ========================================================= */

import { APP_CONFIG, DEMO_ITEMS } from './config.js';
import { parseTr4Text, roundNum } from './parser-tr4.js';

// ======================== ESTADO ========================
const state = {
  mode: window.innerWidth >= 1024 ? 'supervisor' : 'operator',
  auditor: 'Jaime',
  shift: 'Turno 1',
  scriptUrl: APP_CONFIG.DEFAULT_SCRIPT_URL,
  syncStatus: 'local', // 'local' | 'syncing' | 'online' | 'error'
  lastSync: null,

  items: [],
  expandedSku: null,

  // Filtros Operador
  opSearch: '',
  opCategory: 'ALL',

  // Filtros Supervisor
  supSearch: '',
  supAuditor: 'ALL',
  supCategory: 'ALL',
  supOnlyDiffs: false,

  // Vista previa importador TR4
  importPreview: null,
};

// ======================== PERSISTENCIA ========================
function loadState() {
  try {
    const savedSettings = JSON.parse(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.SETTINGS) || '{}');
    if (APP_CONFIG.AUDITORS.includes(savedSettings.auditor)) state.auditor = savedSettings.auditor;
    if (APP_CONFIG.SHIFTS.includes(savedSettings.shift)) state.shift = savedSettings.shift;
    state.scriptUrl = APP_CONFIG.DEFAULT_SCRIPT_URL;
    if (savedSettings.mode) state.mode = savedSettings.mode;

    const savedItems = JSON.parse(localStorage.getItem(APP_CONFIG.STORAGE_KEYS.ITEMS) || 'null');
    if (Array.isArray(savedItems) && savedItems.length > 0) {
      state.items = savedItems;
    } else {
      state.items = structuredClone(DEMO_ITEMS);
    }
  } catch (err) {
    console.warn('Error cargando almacenamiento local:', err);
    state.items = structuredClone(DEMO_ITEMS);
  }
  state.expandedSku = state.items.find((i) => !i.contado)?.codigo || state.items[0]?.codigo || null;
}

function saveLocal() {
  try {
    localStorage.setItem(APP_CONFIG.STORAGE_KEYS.ITEMS, JSON.stringify(state.items));
    localStorage.setItem(
      APP_CONFIG.STORAGE_KEYS.SETTINGS,
      JSON.stringify({
        auditor: state.auditor,
        shift: state.shift,
        scriptUrl: state.scriptUrl,
        mode: state.mode,
      })
    );
  } catch (err) {
    console.warn('No se pudo guardar en localStorage:', err);
  }
}

// ======================== UTILIDADES ========================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nowStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function shortDate(stamp) {
  if (!stamp) return '—';
  // Convierte "2026-12-03 08:15" -> "03/12 08:15"
  const m = String(stamp).match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
  if (m) return `${m[3]}/${m[2]} ${m[4]}`;
  return stamp;
}

function formatQty(val, unit = 'KGS') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const decimals = unit === 'UN' ? 0 : 2;
  return Number(val).toLocaleString('es-BO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatBs(val, showSign = false) {
  const num = Number(val) || 0;
  const abs = Math.abs(num).toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (num < 0) return `-Bs ${abs}`;
  if (num > 0 && showSign) return `+Bs ${abs}`;
  return `Bs ${abs}`;
}

function formatUnitCost(val) {
  return Number(val || 0).toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

function calcItemMetrics(item) {
  const hasCount = item.contado && item.fisico !== null && item.fisico !== undefined;
  const fisico = hasCount ? Number(item.fisico) : null;
  const sistema = Number(item.sistema) || 0;
  const costoUnit = Number(item.costoUnitario) || 0;

  if (!hasCount) {
    return {
      hasCount: false,
      diferencia: null,
      costoDiferencia: 0,
      status: 'PENDIENTE', // PENDIENTE | CUADRADO | SOBRANTE | DESVIO | CRITICO
    };
  }

  // FÓRMULA OFICIAL: Físico - Sistema
  const diff = roundNum(fisico - sistema, item.unidad === 'UN' ? 0 : 2);
  const costDiff = roundNum(diff * costoUnit, 2);
  const relPct = sistema > 0 ? Math.abs(diff) / sistema : Math.abs(diff) > 0 ? 1 : 0;

  let status = 'CUADRADO';
  if (Math.abs(diff) < 0.005) {
    status = 'CUADRADO';
  } else if (diff > 0) {
    status = 'SOBRANTE';
  } else {
    // Negativo -> faltante en contra
    if (Math.abs(costDiff) >= APP_CONFIG.CRITICAL_COST_BS || relPct >= APP_CONFIG.CRITICAL_PCT) {
      status = 'CRITICO';
    } else {
      status = 'DESVIO';
    }
  }

  return { hasCount: true, diferencia: diff, costoDiferencia: costDiff, status };
}

function calcRackTotal(rack) {
  const p = Math.max(0, Number(rack.paquetes) || 0);
  const f = Math.max(0, Number(rack.factor) || 0);
  const s = Math.max(0, Number(rack.suelto) || 0);
  return roundNum(p * f + s, 2);
}

function calcItemRacksTotal(item) {
  if (!Array.isArray(item.racks) || item.racks.length === 0) return 0;
  const sum = item.racks.reduce((acc, r) => acc + calcRackTotal(r), 0);
  return roundNum(sum, item.unidad === 'UN' ? 0 : 2);
}

function getGlobalStats() {
  const total = state.items.length;
  let counted = 0;
  let totalKg = 0;
  let totalUn = 0;
  let netCostDiff = 0;
  let criticalShortages = 0;
  let surplusCount = 0;

  for (const item of state.items) {
    const m = calcItemMetrics(item);
    if (m.hasCount) {
      counted++;
      if (item.unidad === 'KGS') totalKg += Number(item.fisico) || 0;
      else totalUn += Number(item.fisico) || 0;
      netCostDiff += m.costoDiferencia;
      if (m.status === 'CRITICO') criticalShortages++;
      if (m.status === 'SOBRANTE') surplusCount++;
    }
  }

  const pct = total > 0 ? Math.round((counted / total) * 100) : 0;
  return {
    total,
    counted,
    pct,
    totalKg: roundNum(totalKg, 2),
    totalUn: Math.round(totalUn),
    netCostDiff: roundNum(netCostDiff, 2),
    criticalShortages,
    surplusCount,
  };
}

// ======================== TOAST NOTIFICACIONES ========================
let toastTimer = null;
function showToast(message, tone = 'info') {
  const el = document.getElementById('global-toast');
  const msg = document.getElementById('global-toast-msg');
  const icon = document.getElementById('global-toast-icon');
  if (!el || !msg) return;

  const styles = {
    info: {
      cls: 'bg-secondary-container border-secondary/60 text-on-secondary-container',
      icon: 'auto_fix_high',
    },
    success: {
      cls: 'bg-success-container border-success/60 text-on-success-container',
      icon: 'check_circle',
    },
    error: {
      cls: 'bg-error-container border-error/60 text-on-error-container',
      icon: 'error',
    },
  };
  const cfg = styles[tone] || styles.info;
  el.className = `fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 px-4 py-3 rounded-md border shadow-2xl flex items-center justify-between gap-3 animate-panel ${cfg.cls}`;
  icon.textContent = cfg.icon;
  msg.textContent = message;
  el.classList.remove('hidden');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 4500);
}

// ======================== SINCRONIZACIÓN GOOGLE SHEETS ========================
async function syncFromCloud(silent = false) {
  if (!state.scriptUrl) {
    state.syncStatus = 'local';
    updateSyncIndicators();
    return;
  }
  state.syncStatus = 'syncing';
  updateSyncIndicators();
  try {
    const res = await fetch(`${state.scriptUrl}?action=get_state&_t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.ok && Array.isArray(data.items) && data.items.length > 0) {
      state.items = data.items;
      state.lastSync = nowStamp();
      state.syncStatus = 'online';
      saveLocal();
      renderAll();
      if (!silent) showToast(`Sincronizado con Google Sheets (${state.items.length} ítems).`, 'success');
    } else {
      state.syncStatus = 'online';
      if (!silent) showToast('Conectado a Google Sheets (catálogo vacío, usa Importar TR4).', 'info');
    }
  } catch (err) {
    console.error('Error sincronizando:', err);
    state.syncStatus = 'error';
    if (!silent) showToast('Sin conexión con Apps Script. Trabajando en modo local seguro.', 'error');
  }
  updateSyncIndicators();
}

async function postToCloud(payload) {
  if (!state.scriptUrl) return false;
  state.syncStatus = 'syncing';
  updateSyncIndicators();
  try {
    const res = await fetch(state.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.ok) {
      state.syncStatus = 'online';
      state.lastSync = nowStamp();
      updateSyncIndicators();
      return true;
    }
    throw new Error(data.error || 'Error en servidor');
  } catch (err) {
    console.error('Error POST Apps Script:', err);
    state.syncStatus = 'error';
    updateSyncIndicators();
    return false;
  }
}

function updateSyncIndicators() {
  const dots = document.querySelectorAll('.js-sync-dot');
  const labels = document.querySelectorAll('.js-sync-label');
  const map = {
    online: { dot: 'bg-success', text: 'Google Sheets En Línea' },
    syncing: { dot: 'bg-primary', text: 'Sincronizando...' },
    local: { dot: 'bg-secondary', text: 'Modo Local (Offline)' },
    error: { dot: 'bg-error', text: 'Error Sync (Guardado Local)' },
  };
  const cfg = map[state.syncStatus] || map.local;
  dots.forEach((d) => {
    d.className = `js-sync-dot w-2.5 h-2.5 rounded-full pulse-dot shrink-0 ${cfg.dot}`;
    d.title = cfg.text;
  });
  labels.forEach((l) => (l.textContent = cfg.text));
}

// ======================== RENDER HEADER & MODO ========================
function setMode(newMode) {
  state.mode = newMode;
  saveLocal();
  renderAll();
}

function renderModeShell() {
  const opView = document.getElementById('view-operator');
  const supView = document.getElementById('view-supervisor');
  const isOp = state.mode === 'operator';

  opView.classList.toggle('hidden', !isOp);
  supView.classList.toggle('hidden', isOp);

  document.querySelectorAll('.js-mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.setAttribute('aria-selected', String(active));
    btn.className = active
      ? 'js-mode-btn py-1.5 px-3 rounded-full bg-primary text-on-primary font-label text-label-sm whitespace-nowrap transition-colors duration-state-change'
      : 'js-mode-btn py-1.5 px-3 rounded-full text-on-surface-variant hover:text-on-surface font-label text-label-sm whitespace-nowrap transition-colors duration-state-change';
  });

  document.querySelectorAll('.js-auditor-badge').forEach((el) => {
    el.textContent = `${state.auditor} | ${state.shift}`;
  });

  updateSyncIndicators();
}

// ======================== RENDER MODO OPERADOR ========================
function renderOperatorView() {
  const stats = getGlobalStats();

  // Progress bar & telemetry
  document.getElementById('op-progress-pct').textContent = `${stats.pct}%`;
  document.getElementById('op-progress-count').textContent = `(${stats.counted}/${stats.total} ítems)`;
  document.getElementById('op-progress-bar').style.width = `${stats.pct}%`;
  document.getElementById('op-total-kg').textContent = `${formatQty(stats.totalKg, 'KGS')} kg`;
  document.getElementById('op-total-un').textContent = `${formatQty(stats.totalUn, 'UN')} UN`;

  // Category filter chips with live counts
  const chipsContainer = document.getElementById('op-filter-chips');
  const countsByCat = { ALL: state.items.length };
  APP_CONFIG.CATEGORIES.forEach((c) => (countsByCat[c] = 0));
  state.items.forEach((i) => {
    countsByCat[i.categoria] = (countsByCat[i.categoria] || 0) + 1;
  });

  const chipDefs = [
    { id: 'ALL', label: `Todos (${countsByCat.ALL})` },
    ...APP_CONFIG.CATEGORIES.map((c) => ({
      id: c,
      label: `${c.charAt(0) + c.slice(1).toLowerCase()} (${countsByCat[c] || 0})`,
    })),
  ];

  chipsContainer.innerHTML = chipDefs
    .map((ch) => {
      const sel = state.opCategory === ch.id;
      const cls = sel
        ? 'bg-primary text-on-primary'
        : 'bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface';
      return `<button type="button" data-op-cat="${escapeHtml(ch.id)}" aria-pressed="${sel}"
        class="inline-flex items-center px-3 py-1.5 min-h-[36px] rounded-full font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-state-change ${cls}">
        ${escapeHtml(ch.label)}
      </button>`;
    })
    .join('');

  // Filter items
  const q = state.opSearch.trim().toLowerCase();
  const filtered = state.items.filter((item) => {
    const matchCat = state.opCategory === 'ALL' || item.categoria === state.opCategory;
    const matchText =
      !q ||
      item.codigo.toLowerCase().includes(q) ||
      item.nombre.toLowerCase().includes(q);
    return matchCat && matchText;
  });

  const listEl = document.getElementById('op-cards-list');
  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="bg-surface-container border border-outline-variant rounded-md p-6 text-center flex flex-col items-center gap-2">
        <span class="material-symbols-outlined text-[32px] text-on-surface-variant">inventory_2</span>
        <p class="font-body text-body-md text-on-surface-variant">No hay ítems que coincidan con la búsqueda.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = filtered.map((item) => buildOperatorCard(item)).join('');
}

function buildOperatorCard(item) {
  const isExpanded = state.expandedSku === item.codigo;
  const isKg = item.unidad === 'KGS';
  const unitLabel = isKg ? 'kg' : 'UN';
  const packWord = isKg ? 'Bolsas enteras' : 'Bolsones / Cajas';
  const looseWord = isKg ? 'Bolsa parcial / suelto (kg)' : 'Unidades sueltas (UN)';
  const defaultFactor = item.packFactor || (isKg ? 25 : 90);

  if (!Array.isArray(item.racks) || item.racks.length === 0) {
    item.racks = [{ nombre: isKg ? 'Rack Principal' : 'Estiba Principal', paquetes: 0, factor: defaultFactor, suelto: 0 }];
  }

  const liveTotal = calcItemRacksTotal(item);

  // Badge de categoría
  const catBadgeCls =
    item.categoria === 'VIRGEN'
      ? 'bg-primary-container text-on-primary-container'
      : 'bg-surface-container-high text-on-surface-variant';

  // ---- TARJETA EXPANDIDA (CALCULADORA ACTIVA) ----
  if (isExpanded) {
    const racksHtml = item.racks
      .map((rack, idx) => {
        const eq = roundNum((Number(rack.paquetes) || 0) * (Number(rack.factor) || 0), isKg ? 2 : 0);
        const sub = calcRackTotal(rack);
        return `
        <div class="bg-surface-container-low border border-outline-variant rounded p-3 flex flex-col gap-3" data-rack-idx="${idx}">
          <div class="flex items-center justify-between gap-2">
            <input type="text" data-field="rack-name" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
              value="${escapeHtml(rack.nombre)}"
              class="bg-transparent border-0 border-b border-transparent focus:border-primary focus:ring-0 p-0 font-label text-label-lg text-on-surface w-44"
              aria-label="Nombre de ubicación">
            <div class="flex items-center gap-2">
              <span class="js-rack-sub font-mono text-mono-sm text-secondary tabular-nums">${formatQty(sub, item.unidad)} ${unitLabel}</span>
              ${
                item.racks.length > 1
                  ? `<button type="button" data-action="remove-rack" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
                      class="w-7 h-7 rounded bg-surface-container-high text-on-surface-variant hover:text-error flex items-center justify-center" title="Eliminar ubicación">
                      <span class="material-symbols-outlined text-[16px]">close</span>
                    </button>`
                  : ''
              }
            </div>
          </div>

          <!-- Paquetes / Bolsas enteras -->
          <div class="flex items-center justify-between gap-2">
            <div class="flex flex-col gap-1">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-body text-body-sm text-on-surface-variant">${packWord} (×</span>
                <input type="number" min="0" step="${isKg ? '0.5' : '1'}" data-field="rack-factor" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
                  value="${rack.factor}"
                  class="w-14 h-7 px-1.5 text-center rounded bg-surface-container-high border border-outline-variant font-mono text-mono-sm text-primary tabular-nums focus:border-primary focus:ring-1 focus:ring-primary"
                  aria-label="Peso o unidades por bulto">
                <span class="font-body text-body-sm text-on-surface-variant">${unitLabel})</span>
              </div>
              <span class="js-rack-eq font-mono text-mono-sm text-on-surface-variant tabular-nums">= ${formatQty(eq, item.unidad)} ${unitLabel}</span>
            </div>

            <div class="flex items-center gap-1">
              <button type="button" data-action="step-pack" data-delta="-1" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
                class="w-11 h-11 rounded bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary hover:text-primary flex items-center justify-center active:scale-95 transition-colors">
                <span class="material-symbols-outlined text-[20px]">remove</span>
              </button>
              <input type="number" min="0" step="1" data-field="rack-packs" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
                value="${rack.paquetes}"
                class="w-16 h-11 text-center rounded bg-surface-container-high border border-outline-variant font-mono text-mono-md text-on-surface tabular-nums focus:border-primary focus:ring-1 focus:ring-primary">
              <button type="button" data-action="step-pack" data-delta="1" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
                class="w-11 h-11 rounded bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary hover:text-primary flex items-center justify-center active:scale-95 transition-colors">
                <span class="material-symbols-outlined text-[20px]">add</span>
              </button>
            </div>
          </div>

          <!-- Suelto / Parcial -->
          <div class="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/60">
            <label class="font-body text-body-sm text-on-surface-variant">${looseWord}</label>
            <div class="relative w-28">
              <input type="number" min="0" step="${isKg ? '0.1' : '1'}" data-field="rack-loose" data-sku="${escapeHtml(item.codigo)}" data-idx="${idx}"
                value="${rack.suelto}"
                class="w-full h-11 pr-9 pl-3 text-right rounded bg-surface-container-high border border-outline-variant font-mono text-mono-md text-on-surface tabular-nums focus:border-primary focus:ring-1 focus:ring-primary">
              <span class="font-mono text-mono-sm text-on-surface-variant absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">${unitLabel}</span>
            </div>
          </div>
        </div>`;
      })
      .join('');

    const obsHtml = APP_CONFIG.QUICK_OBSERVATIONS.map((tag) => {
      const active = (item.observaciones || []).includes(tag);
      const cls = active
        ? 'bg-secondary-container border-secondary/60 text-on-secondary-container'
        : 'bg-surface-container-high border-outline-variant text-on-surface-variant';
      return `<button type="button" data-action="toggle-obs" data-sku="${escapeHtml(item.codigo)}" data-tag="${escapeHtml(tag)}" aria-pressed="${active}"
        class="inline-flex items-center px-3 py-1.5 min-h-[32px] rounded-full border font-label text-label-sm transition-colors ${cls}">
        ${escapeHtml(tag)}
      </button>`;
    }).join('');

    return `
      <article class="bg-surface-container border border-primary/70 rounded-md p-4 flex flex-col gap-3 card-active-glow animate-panel" data-card-sku="${escapeHtml(item.codigo)}">
        <header class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-mono-sm px-2 py-1 rounded-sm bg-surface-container-high border border-outline-variant text-secondary tabular-nums">${escapeHtml(item.codigo)}</span>
            <span class="font-label text-label-sm px-2 py-1 rounded-sm ${catBadgeCls}">${escapeHtml(item.categoria)}</span>
          </div>
          <button type="button" data-action="collapse-card" class="inline-flex items-center gap-1 text-primary font-label text-label-sm">
            <span class="w-2 h-2 rounded-full bg-primary"></span>
            En conteo
            <span class="material-symbols-outlined text-[18px]">expand_less</span>
          </button>
        </header>

        <h2 class="font-headline text-headline-md text-on-surface">${escapeHtml(item.nombre)}</h2>

        <div class="flex flex-col gap-3">${racksHtml}</div>

        <button type="button" data-action="add-rack" data-sku="${escapeHtml(item.codigo)}"
          class="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded bg-surface-container-high border border-dashed border-outline hover:border-primary text-on-surface hover:text-primary font-label text-label-lg transition-colors">
          <span class="material-symbols-outlined text-[18px]">add_location_alt</span>
          <span>+ Agregar otro rack / ubicación</span>
        </button>

        <!-- Total físico en vivo -->
        <div class="flex items-center justify-between px-3 py-3 rounded bg-primary-container border border-primary/50">
          <span class="font-label text-label-sm text-on-primary-container tracking-wider uppercase">TOTAL FÍSICO:</span>
          <span class="js-live-total font-mono text-mono-lg text-primary tabular-nums">${formatQty(liveTotal, item.unidad)} ${unitLabel}</span>
        </div>

        <!-- Observaciones rápidas y nota libre -->
        <div class="flex flex-col gap-2 pt-1">
          <span class="font-label text-label-sm text-on-surface-variant">Observaciones rápidas</span>
          <div class="flex flex-wrap items-center gap-2">${obsHtml}</div>
          <input type="text" data-field="free-note" data-sku="${escapeHtml(item.codigo)}"
            value="${escapeHtml(item.notaLibre || '')}"
            placeholder="Nota adicional (ej. tarima B2, tolva máquina QCM-75)..."
            class="w-full h-10 px-3 rounded bg-surface-container-high border border-outline-variant text-on-surface placeholder:text-on-surface-variant font-body text-body-sm focus:border-primary focus:ring-1 focus:ring-primary">
        </div>

        <!-- CTA Guardar Conteo -->
        <button type="button" data-action="save-count" data-sku="${escapeHtml(item.codigo)}"
          class="w-full min-h-[48px] rounded bg-primary text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:bg-primary/90 active:scale-[0.98] transition-transform">
          <span class="material-symbols-outlined text-[20px]">check_circle</span>
          <span>Confirmar y Guardar Conteo</span>
        </button>
      </article>`;
  }

  // ---- TARJETA COLAPSADA: CONTADO ----
  if (item.contado) {
    const formulaSummary = item.racks
      .map((r) => {
        const parts = [];
        if (Number(r.paquetes) > 0) parts.push(`${r.paquetes}×${r.factor}`);
        if (Number(r.suelto) > 0) parts.push(`+${r.suelto}`);
        return parts.length ? `${r.nombre}: ${parts.join(' ')}` : null;
      })
      .filter(Boolean)
      .join(' | ');

    return `
      <article class="bg-surface-container border border-outline-variant hover:border-success/60 rounded-md p-4 flex flex-col gap-2 cursor-pointer transition-colors" data-action="expand-card" data-sku="${escapeHtml(item.codigo)}">
        <header class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-mono-sm px-2 py-1 rounded-sm bg-surface-container-high border border-outline-variant text-secondary tabular-nums whitespace-nowrap">${escapeHtml(item.codigo)}</span>
            <span class="font-label text-label-sm px-2 py-1 rounded-sm ${catBadgeCls} whitespace-nowrap">${escapeHtml(item.categoria)}</span>
          </div>
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap shrink-0">
            <span class="material-symbols-outlined text-[14px]">check_circle</span>
            Contado
          </span>
        </header>

        <h2 class="font-title text-title-md text-on-surface">${escapeHtml(item.nombre)}</h2>

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/60">
          <span class="font-mono text-mono-sm text-on-surface-variant truncate">${escapeHtml(formulaSummary || 'Conteo registrado')}</span>
          <span class="font-mono text-mono-lg text-success tabular-nums shrink-0">${formatQty(item.fisico, item.unidad)} ${unitLabel}</span>
        </div>
      </article>`;
  }

  // ---- TARJETA COLAPSADA: PENDIENTE ----
  return `
    <article class="bg-surface-container border border-outline/60 rounded-md p-4 flex flex-col gap-3">
      <header class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="font-mono text-mono-sm px-2 py-1 rounded-sm bg-surface-container-high border border-outline-variant text-on-surface-variant tabular-nums">${escapeHtml(item.codigo)}</span>
          <span class="font-label text-label-sm px-2 py-1 rounded-sm ${catBadgeCls}">${escapeHtml(item.categoria)}</span>
        </div>
        <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant">
          <span class="w-2 h-2 rounded-full bg-outline"></span>
          Pendiente
        </span>
      </header>

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 class="font-title text-title-md text-on-surface">${escapeHtml(item.nombre)}</h2>
        <button type="button" data-action="expand-card" data-sku="${escapeHtml(item.codigo)}"
          class="shrink-0 min-h-[44px] px-4 py-2 rounded bg-surface-container-high border border-primary/60 text-primary hover:bg-primary hover:text-on-primary font-label text-label-lg transition-colors">
          Contar ahora
        </button>
      </div>
    </article>`;
}

// ======================== RENDER MODO SUPERVISOR ========================
function renderSupervisorView() {
  const stats = getGlobalStats();

  // KPI 1: Avance Global + anillo SVG
  document.getElementById('sup-kpi-pct').textContent = `${stats.pct}%`;
  document.getElementById('sup-kpi-ring-txt').textContent = `${stats.pct}%`;
  document.getElementById('sup-kpi-items').textContent = `${stats.counted} / ${stats.total} ítems contados`;
  const circumference = 2 * Math.PI * 32; // ~201.06
  const offset = circumference * (1 - stats.pct / 100);
  document.getElementById('sup-kpi-ring').style.strokeDashoffset = offset.toFixed(2);

  // KPI 2 & 3
  document.getElementById('sup-kpi-kg').textContent = `${formatQty(stats.totalKg, 'KGS')} kg`;
  document.getElementById('sup-kpi-un').textContent = `${formatQty(stats.totalUn, 'UN')} UN`;

  // KPI 4: Impacto Diferencias en Bs (Físico - Sistema)
  const impactCard = document.getElementById('sup-kpi-impact-card');
  const impactBadge = document.getElementById('sup-kpi-impact-badge');
  const impactVal = document.getElementById('sup-kpi-impact-val');
  const impactSub = document.getElementById('sup-kpi-impact-sub');

  impactVal.textContent = formatBs(stats.netCostDiff, true);

  if (stats.netCostDiff < 0) {
    impactCard.className = 'bg-surface-container border border-error/60 rounded-md p-4 flex flex-col justify-between gap-2 h-full kpi-glow-error';
    impactBadge.className = 'font-label text-label-sm px-2 py-0.5 rounded-sm bg-error-container text-on-error-container shrink-0';
    impactBadge.textContent = 'EN CONTRA';
    impactVal.className = 'inline-flex items-center px-3 py-1 rounded bg-error-container border border-error/50 font-mono text-headline-lg text-on-error-container tabular-nums';
    impactSub.textContent = `${stats.criticalShortages} faltante(s) crítico(s) requieren revisión`;
  } else if (stats.netCostDiff > 0) {
    impactCard.className = 'bg-surface-container border border-secondary/60 rounded-md p-4 flex flex-col justify-between gap-2 h-full kpi-glow-cyan';
    impactBadge.className = 'font-label text-label-sm px-2 py-0.5 rounded-sm bg-secondary-container text-on-secondary-container shrink-0';
    impactBadge.textContent = 'A FAVOR';
    impactVal.className = 'inline-flex items-center px-3 py-1 rounded bg-secondary-container border border-secondary/50 font-mono text-headline-lg text-on-secondary-container tabular-nums';
    impactSub.textContent = `${stats.surplusCount} ítem(s) con saldo físico a favor`;
  } else {
    impactCard.className = 'bg-surface-container border border-success/60 rounded-md p-4 flex flex-col justify-between gap-2 h-full kpi-glow-emerald';
    impactBadge.className = 'font-label text-label-sm px-2 py-0.5 rounded-sm bg-success-container text-on-success-container shrink-0';
    impactBadge.textContent = 'CUADRADO';
    impactVal.className = 'inline-flex items-center px-3 py-1 rounded bg-success-container border border-success/50 font-mono text-headline-lg text-on-success-container tabular-nums';
    impactSub.textContent = 'Sin desvíos económicos netos';
  }

  // Filtrar tabla de conciliación
  const q = state.supSearch.trim().toLowerCase();
  const rows = state.items.filter((item) => {
    const m = calcItemMetrics(item);
    const matchText = !q || item.codigo.toLowerCase().includes(q) || item.nombre.toLowerCase().includes(q);
    const matchSup = state.supAuditor === 'ALL' || item.auditor === state.supAuditor;
    const matchCat = state.supCategory === 'ALL' || item.categoria === state.supCategory;
    const matchDiff = !state.supOnlyDiffs || (m.hasCount && Math.abs(m.diferencia) >= 0.005);
    return matchText && matchSup && matchCat && matchDiff;
  });

  const tbody = document.getElementById('reconciliation-tbody');
  if (rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="px-4 py-8 text-center font-body text-body-md text-on-surface-variant">
          No hay registros que coincidan con los filtros activos.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((item) => {
      const m = calcItemMetrics(item);
      const unitLabel = item.unidad === 'KGS' ? 'kg' : 'UN';
      const notes = [...(item.observaciones || []), item.notaLibre].filter(Boolean).join(' · ');

      let diffPill = `<span class="text-on-surface-variant">—</span>`;
      let costCell = `<span class="text-on-surface-variant">—</span>`;
      let statusBadge = `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label text-label-sm">Pendiente</span>`;

      if (m.hasCount) {
        const sign = m.diferencia > 0 ? '+' : '';
        const diffTxt = `${sign}${formatQty(m.diferencia, item.unidad)} ${unitLabel}`;

        if (m.status === 'CUADRADO') {
          diffPill = `<span class="inline-flex items-center px-2 py-0.5 rounded-sm bg-success-container text-on-success-container">${diffTxt}</span>`;
          costCell = `<span class="text-success">${formatBs(0)}</span>`;
          statusBadge = `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">Cuadrado</span>`;
        } else if (m.status === 'SOBRANTE') {
          diffPill = `<span class="inline-flex items-center px-2 py-0.5 rounded-sm bg-secondary-container text-on-secondary-container">${diffTxt}</span>`;
          costCell = `<span class="text-secondary">${formatBs(m.costoDiferencia, true)}</span>`;
          statusBadge = `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">A favor</span>`;
        } else if (m.status === 'DESVIO') {
          diffPill = `<span class="inline-flex items-center px-2 py-0.5 rounded-sm bg-primary-container text-on-primary-container">${diffTxt}</span>`;
          costCell = `<span class="text-primary">${formatBs(m.costoDiferencia)}</span>`;
          statusBadge = `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">Desvío menor</span>`;
        } else {
          diffPill = `<span class="inline-flex items-center px-2 py-0.5 rounded-sm bg-error-container text-on-error-container">${diffTxt}</span>`;
          costCell = `<span class="text-error">${formatBs(m.costoDiferencia)}</span>`;
          statusBadge = `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm">Faltante crítico</span>`;
        }
      }

      const catCls =
        item.categoria === 'VIRGEN'
          ? 'bg-primary-container text-on-primary-container'
          : 'bg-surface-container-high text-on-surface-variant';

      return `
        <tr class="hover:bg-surface-container-high/60 transition-colors">
          <td class="px-3 py-3 font-mono text-mono-sm text-secondary whitespace-nowrap">${escapeHtml(item.codigo)}</td>
          <td class="px-3 py-3 font-body text-body-md text-on-surface">
            <div class="flex items-center gap-2">
              <button type="button" data-action="jump-to-count" data-sku="${escapeHtml(item.codigo)}"
                class="text-left hover:text-primary transition-colors" title="Abrir calculadora de conteo">
                ${escapeHtml(item.nombre)}
              </button>
              ${
                notes
                  ? `<span title="${escapeHtml(notes)}" class="material-symbols-outlined text-[16px] text-primary cursor-help shrink-0">sticky_note_2</span>`
                  : ''
              }
            </div>
          </td>
          <td class="px-3 py-3 whitespace-nowrap">
            <span class="font-label text-label-sm px-2 py-0.5 rounded-sm ${catCls}">${escapeHtml(item.categoria)}</span>
          </td>
          <td class="px-3 py-3 font-mono text-mono-md text-secondary text-right tabular-nums whitespace-nowrap">${formatQty(item.sistema, item.unidad)} ${unitLabel}</td>
          <td class="px-3 py-3 font-mono text-mono-md text-on-surface text-right tabular-nums whitespace-nowrap">
            ${m.hasCount ? `${formatQty(item.fisico, item.unidad)} ${unitLabel}` : '<span class="text-on-surface-variant">Sin contar</span>'}
          </td>
          <td class="px-3 py-3 font-mono text-mono-sm text-right tabular-nums whitespace-nowrap">${diffPill}</td>
          <td class="px-3 py-3 font-mono text-mono-sm text-on-surface-variant text-right tabular-nums whitespace-nowrap">Bs ${formatUnitCost(item.costoUnitario)}</td>
          <td class="px-3 py-3 font-mono text-mono-md text-right tabular-nums whitespace-nowrap">${costCell}</td>
          <td class="px-3 py-3 font-body text-body-sm text-on-surface whitespace-nowrap">${escapeHtml(item.auditor || '—')}</td>
          <td class="px-3 py-3 font-mono text-mono-sm text-on-surface-variant whitespace-nowrap tabular-nums">${shortDate(item.fechaAuditada)}</td>
          <td class="px-3 py-3 whitespace-nowrap">${statusBadge}</td>
        </tr>`;
    })
    .join('');
}

function renderAll() {
  renderModeShell();
  renderOperatorView();
  renderSupervisorView();
}

// ======================== EXPORTACIÓN A EXCEL / TABLA MAESTRA ========================
function toExcelDecimal(num, decimals = 2) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '';
  return Number(num).toFixed(decimals).replace('.', ',');
}

function buildExportRows() {
  const headers = [
    'CODIGO_PRODUCTO',
    'NOMBRE_PRODUCTO',
    'UNIDAD',
    'CANTIDAD',
    'VALOR',
    'COSTO_UNITARIO',
    'FISICO',
    'DIFERENCIA',
    'COSTO_DIFERENCIA',
    'AUDITOR',
    'FECHA_AUDITADA',
    'OBSERVACIONES',
  ];

  const rows = state.items.map((item) => {
    const m = calcItemMetrics(item);
    const notes = [...(item.observaciones || []), item.notaLibre].filter(Boolean).join(' | ');
    const qtyDec = item.unidad === 'UN' ? 0 : 2;
    return [
      item.codigo,
      item.nombre,
      item.unidad,
      toExcelDecimal(item.sistema, qtyDec),
      toExcelDecimal(item.valor, 2),
      toExcelDecimal(item.costoUnitario, 6),
      m.hasCount ? toExcelDecimal(item.fisico, qtyDec) : '',
      m.hasCount ? toExcelDecimal(m.diferencia, qtyDec) : '',
      m.hasCount ? toExcelDecimal(m.costoDiferencia, 2) : '',
      item.auditor || '',
      item.fechaAuditada || '',
      notes,
    ];
  });

  return { headers, rows };
}

function exportCsvForExcel() {
  const { headers, rows } = buildExportRows();
  const escapeCsv = (cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`;
  // Separador ";" + decimales con coma "," + BOM UTF-8 para abrir perfecto en Excel en español
  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(';')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = nowStamp().slice(0, 10);
  a.href = url;
  a.download = `Control_Fisico_Soplado_${dateTag}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showToast(`Excel/CSV descargado (${rows.length} ítems listos para tu Tabla Maestra).`, 'success');
}

async function copyTsvForExcel() {
  const { headers, rows } = buildExportRows();
  const tsv = [headers, ...rows].map((r) => r.join('\t')).join('\n');
  try {
    await navigator.clipboard.writeText(tsv);
    showToast(`Tabla copiada (${rows.length} filas). Pégala directo en Excel con Ctrl+V.`, 'success');
  } catch {
    showToast('No se pudo acceder al portapapeles. Usa el botón Exportar Excel (.csv).', 'error');
  }
}

// ======================== MODAL IMPORTADOR TR4 ========================
function openImportModal() {
  document.getElementById('import-modal').classList.remove('hidden');
  document.getElementById('tr4-raw-input').focus();
}

function closeImportModal() {
  document.getElementById('import-modal').classList.add('hidden');
}

function previewTr4Import() {
  const raw = document.getElementById('tr4-raw-input').value;
  const parsed = parseTr4Text(raw);
  state.importPreview = parsed;

  const summaryEl = document.getElementById('import-preview-summary');
  const tbody = document.getElementById('import-preview-tbody');
  const confirmBtn = document.getElementById('confirm-import-btn');

  if (parsed.rows.length === 0) {
    summaryEl.textContent = 'Pega las filas crudas de TR4 o carga un archivo CSV/TXT para ver la limpieza automática.';
    tbody.innerHTML = '';
    confirmBtn.disabled = true;
    return;
  }

  summaryEl.innerHTML = `Detectados <strong class="text-on-surface">${parsed.rows.length}</strong> ítems · <strong class="text-primary">${parsed.fixedCount}</strong> corregidos de formato TR4 · <strong class="text-success">${parsed.verifiedCount}</strong> validados contra VALOR.`;
  confirmBtn.disabled = false;

  tbody.innerHTML = parsed.rows
    .slice(0, 30)
    .map(
      (r) => `
      <tr class="border-b border-outline-variant/60">
        <td class="px-2 py-1.5 font-mono text-mono-sm text-secondary whitespace-nowrap">${escapeHtml(r.codigo)}</td>
        <td class="px-2 py-1.5 font-body text-body-sm text-on-surface truncate max-w-[200px]">${escapeHtml(r.nombre)}</td>
        <td class="px-2 py-1.5 font-mono text-mono-sm text-on-surface-variant text-right">${escapeHtml(r.rawCantidad)}</td>
        <td class="px-2 py-1.5 font-mono text-mono-sm text-primary text-right font-semibold">${formatQty(r.sistema, r.unidad)} ${r.unidad}</td>
        <td class="px-2 py-1.5 font-mono text-mono-sm text-on-surface text-right">Bs ${formatUnitCost(r.costoUnitario)}</td>
        <td class="px-2 py-1.5 text-center">${
          r.verified
            ? '<span class="text-success font-mono text-mono-sm">OK ✓</span>'
            : '<span class="text-primary font-mono text-mono-sm">REV</span>'
        }</td>
      </tr>`
    )
    .join('');
}

async function applyTr4Import() {
  const parsed = state.importPreview;
  if (!parsed || !parsed.rows.length) return;

  const resetCounts = document.getElementById('import-reset-counts').checked;
  const mapByCode = new Map(state.items.map((it) => [it.codigo, it]));

  let updated = 0;
  let inserted = 0;

  for (const row of parsed.rows) {
    const existing = mapByCode.get(row.codigo);
    if (existing) {
      // Mantiene el ítem y actualiza solo los saldos teóricos de TR4
      existing.nombre = row.nombre;
      existing.unidad = row.unidad;
      existing.sistema = row.sistema;
      existing.valor = row.valor;
      existing.costoUnitario = row.costoUnitario;
      if (resetCounts) {
        existing.fisico = null;
        existing.contado = false;
        existing.auditor = '';
        existing.fechaAuditada = '';
        existing.racks = [{ nombre: row.unidad === 'KGS' ? 'Rack Principal' : 'Estiba Principal', paquetes: 0, factor: existing.packFactor || (row.unidad === 'KGS' ? 25 : 90), suelto: 0 }];
      }
      updated++;
    } else {
      const defFactor = row.unidad === 'KGS' ? 25 : 90;
      const newItem = {
        codigo: row.codigo,
        nombre: row.nombre,
        unidad: row.unidad,
        categoria: row.categoria,
        sistema: row.sistema,
        valor: row.valor,
        costoUnitario: row.costoUnitario,
        packFactor: defFactor,
        racks: [{ nombre: row.unidad === 'KGS' ? 'Rack Principal' : 'Estiba Principal', paquetes: 0, factor: defFactor, suelto: 0 }],
        fisico: null,
        contado: false,
        observaciones: [],
        notaLibre: '',
        auditor: '',
        fechaAuditada: '',
      };
      state.items.push(newItem);
      mapByCode.set(row.codigo, newItem);
      inserted++;
    }
  }

  const untouched = state.items.length - updated - inserted;
  saveLocal();
  closeImportModal();
  renderAll();

  showToast(
    `TR4 aplicado: ${updated} actualizados, ${inserted} nuevos, ${untouched} sin movimiento conservados.`,
    'success'
  );

  if (state.scriptUrl) {
    await postToCloud({
      action: 'import_tr4',
      resetCounts,
      items: parsed.rows,
      auditor: state.auditor,
    });
  }
}

// ======================== MODAL CONFIGURACIÓN ========================
function openSettingsModal() {
  document.getElementById('cfg-auditor').value = state.auditor;
  document.getElementById('cfg-shift').value = state.shift;
  document.getElementById('cfg-script-url').value = state.scriptUrl
    ? 'Enlazado a Google Sheets (Bloqueado)'
    : 'Pendiente en js/config.js';
  document.getElementById('settings-modal').classList.remove('hidden');
}

function closeSettingsModal() {
  document.getElementById('settings-modal').classList.add('hidden');
}

async function saveSettings(e) {
  e.preventDefault();
  state.auditor = document.getElementById('cfg-auditor').value;
  state.shift = document.getElementById('cfg-shift').value;
  state.scriptUrl = APP_CONFIG.DEFAULT_SCRIPT_URL;
  saveLocal();
  closeSettingsModal();
  renderAll();
  showToast(`Perfil actualizado: ${state.auditor} (${state.shift}).`, 'success');
}

// ======================== EVENT LISTENERS ========================
function bindEvents() {
  // Mode switcher (both mobile & desktop headers)
  document.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('.js-mode-btn');
    if (modeBtn) {
      setMode(modeBtn.dataset.mode);
      return;
    }

    if (e.target.closest('.js-open-settings')) {
      openSettingsModal();
      return;
    }

    if (e.target.closest('.js-sync-now')) {
      syncFromCloud(false);
      return;
    }

    // Operator category chips
    const catBtn = e.target.closest('[data-op-cat]');
    if (catBtn) {
      state.opCategory = catBtn.dataset.opCat;
      renderOperatorView();
      return;
    }

    // Card actions
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    const sku = actionEl.dataset.sku;
    const item = state.items.find((i) => i.codigo === sku);

    if (action === 'expand-card' && item) {
      state.expandedSku = item.codigo;
      renderOperatorView();
      return;
    }

    if (action === 'collapse-card') {
      state.expandedSku = null;
      renderOperatorView();
      return;
    }

    if (action === 'jump-to-count' && item) {
      state.expandedSku = item.codigo;
      state.opSearch = '';
      state.opCategory = 'ALL';
      setMode('operator');
      return;
    }

    if (action === 'step-pack' && item) {
      const idx = Number(actionEl.dataset.idx);
      const delta = Number(actionEl.dataset.delta);
      const rack = item.racks[idx];
      if (!rack) return;
      rack.paquetes = Math.max(0, (parseInt(rack.paquetes, 10) || 0) + delta);
      saveLocal();
      updateExpandedCardTotals(item);
      return;
    }

    if (action === 'add-rack' && item) {
      const nextNum = item.racks.length + 1;
      const defFactor = item.packFactor || (item.unidad === 'KGS' ? 25 : 90);
      item.racks.push({
        nombre: `Ubicación / Rack #${nextNum}`,
        paquetes: 0,
        factor: defFactor,
        suelto: 0,
      });
      saveLocal();
      renderOperatorView();
      return;
    }

    if (action === 'remove-rack' && item) {
      const idx = Number(actionEl.dataset.idx);
      if (item.racks.length > 1) {
        item.racks.splice(idx, 1);
        saveLocal();
        renderOperatorView();
      }
      return;
    }

    if (action === 'toggle-obs' && item) {
      const tag = actionEl.dataset.tag;
      item.observaciones = item.observaciones || [];
      const pos = item.observaciones.indexOf(tag);
      if (pos >= 0) item.observaciones.splice(pos, 1);
      else item.observaciones.push(tag);
      saveLocal();
      renderOperatorView();
      return;
    }

    if (action === 'save-count' && item) {
      const total = calcItemRacksTotal(item);
      item.fisico = total;
      item.contado = true;
      item.auditor = state.auditor;
      item.fechaAuditada = nowStamp();
      // Colapsa y avanza al siguiente pendiente si existe
      const nextPending = state.items.find((i) => !i.contado && i.codigo !== item.codigo);
      state.expandedSku = nextPending ? nextPending.codigo : null;
      saveLocal();
      renderAll();

      const unitLabel = item.unidad === 'KGS' ? 'kg' : 'UN';
      showToast(`Guardado ${item.codigo}: ${formatQty(total, item.unidad)} ${unitLabel}`, 'success');

      if (state.scriptUrl) {
        postToCloud({
          action: 'save_count',
          item,
          auditor: state.auditor,
          shift: state.shift,
        });
      }
    }
  });

  // Live numeric inputs inside active card (sin perder foco al escribir)
  document.getElementById('op-cards-list').addEventListener('input', (e) => {
    const field = e.target.dataset.field;
    const sku = e.target.dataset.sku;
    if (!field || !sku) return;
    const item = state.items.find((i) => i.codigo === sku);
    if (!item) return;

    if (field === 'free-note') {
      item.notaLibre = e.target.value;
      saveLocal();
      return;
    }

    const idx = Number(e.target.dataset.idx);
    const rack = item.racks[idx];
    if (!rack) return;

    if (field === 'rack-name') {
      rack.nombre = e.target.value;
      saveLocal();
      return;
    }

    const val = Math.max(0, parseFloat(e.target.value) || 0);
    if (field === 'rack-packs') rack.paquetes = val;
    if (field === 'rack-factor') {
      rack.factor = val;
      item.packFactor = val;
    }
    if (field === 'rack-loose') rack.suelto = val;

    saveLocal();
    updateExpandedCardTotals(item, true);
  });

  // Search operator
  document.getElementById('op-search-input').addEventListener('input', (e) => {
    state.opSearch = e.target.value;
    renderOperatorView();
  });

  // Supervisor filters
  document.getElementById('sup-search-input').addEventListener('input', (e) => {
    state.supSearch = e.target.value;
    renderSupervisorView();
  });
  document.getElementById('supervisor-filter').addEventListener('change', (e) => {
    state.supAuditor = e.target.value;
    renderSupervisorView();
  });
  document.getElementById('sup-category-filter').addEventListener('change', (e) => {
    state.supCategory = e.target.value;
    renderSupervisorView();
  });
  document.getElementById('diff-toggle-btn').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    state.supOnlyDiffs = !state.supOnlyDiffs;
    btn.setAttribute('aria-pressed', String(state.supOnlyDiffs));
    btn.className = state.supOnlyDiffs
      ? 'inline-flex items-center gap-2 px-3 py-2 min-h-[42px] rounded-full bg-primary text-on-primary font-label text-label-lg whitespace-nowrap transition-colors'
      : 'inline-flex items-center gap-2 px-3 py-2 min-h-[42px] rounded-full bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface font-label text-label-lg whitespace-nowrap transition-colors';
    renderSupervisorView();
  });

  // Toolbar actions
  document.getElementById('import-tr4-btn').addEventListener('click', openImportModal);
  document.getElementById('export-excel-btn').addEventListener('click', exportCsvForExcel);
  document.getElementById('copy-excel-btn').addEventListener('click', copyTsvForExcel);

  // Import modal events
  document.getElementById('close-import-modal').addEventListener('click', closeImportModal);
  document.getElementById('cancel-import-btn').addEventListener('click', closeImportModal);
  document.getElementById('tr4-raw-input').addEventListener('input', previewTr4Import);
  document.getElementById('tr4-file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      document.getElementById('tr4-raw-input').value = ev.target.result || '';
      previewTr4Import();
    };
    reader.readAsText(file, 'UTF-8');
  });
  document.getElementById('confirm-import-btn').addEventListener('click', applyTr4Import);

  // Settings modal events
  document.getElementById('close-settings-modal').addEventListener('click', closeSettingsModal);
  document.getElementById('settings-form').addEventListener('submit', saveSettings);
  document.getElementById('reset-demo-btn').addEventListener('click', () => {
    if (confirm('¿Restaurar los 10 ítems de ejemplo de TR4? (Esto reemplaza tus datos locales actuales)')) {
      state.items = structuredClone(DEMO_ITEMS);
      saveLocal();
      closeSettingsModal();
      renderAll();
      showToast('Catálogo demo de TR4 restaurado.', 'info');
    }
  });

  document.getElementById('close-toast-btn').addEventListener('click', () => {
    document.getElementById('global-toast').classList.add('hidden');
  });
}

function updateExpandedCardTotals(item, skipInputSync = false) {
  const card = document.querySelector(`[data-card-sku="${CSS.escape(item.codigo)}"]`);
  if (!card) return;
  const isKg = item.unidad === 'KGS';
  const unitLabel = isKg ? 'kg' : 'UN';

  item.racks.forEach((rack, idx) => {
    const block = card.querySelector(`[data-rack-idx="${idx}"]`);
    if (!block) return;
    const eq = roundNum((Number(rack.paquetes) || 0) * (Number(rack.factor) || 0), isKg ? 2 : 0);
    const sub = calcRackTotal(rack);
    block.querySelector('.js-rack-eq').textContent = `= ${formatQty(eq, item.unidad)} ${unitLabel}`;
    block.querySelector('.js-rack-sub').textContent = `${formatQty(sub, item.unidad)} ${unitLabel}`;
    if (!skipInputSync) {
      const packInput = block.querySelector('[data-field="rack-packs"]');
      if (packInput) packInput.value = rack.paquetes;
    }
  });

  const liveTotal = calcItemRacksTotal(item);
  const totalEl = card.querySelector('.js-live-total');
  if (totalEl) totalEl.textContent = `${formatQty(liveTotal, item.unidad)} ${unitLabel}`;
}

// ======================== INICIALIZACIÓN ========================
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  bindEvents();
  renderAll();
  if (state.scriptUrl) {
    syncFromCloud(true);
  }
});
