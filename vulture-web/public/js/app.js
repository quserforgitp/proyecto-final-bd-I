/* ============================================================================
   VULTURE — SPA Vanilla JS (fetch API)
   ============================================================================ */

const state = {
  session: null,
  currentView: 'dashboard',
  dclResults: {},
};

const VIEW_META = {
  dashboard: {
    title: 'Dashboard Financiero y Mostrador',
    subtitle: 'Consumo en tiempo real de vw_resumen_rentas, vw_subesquema_operacion_mostrador y vw_subesquema_inventario_operativo',
  },
  catalogo: {
    title: 'Catálogo Público de Vestuario',
    subtitle: 'Subesquema vw_subesquema_catalogo_cliente (disponibilidad real por SKU)',
  },
  rentas: {
    title: 'Gestión de Rentas y Devoluciones',
    subtitle: 'Transacciones sobre rentas + detalle_renta con resumen en vw_resumen_rentas',
  },
  pagos: {
    title: 'Pagos y Auditoría Financiera',
    subtitle: 'Registro de abonos y consulta de vw_subesquema_auditoria_pagos',
  },
  clientes: {
    title: 'Directorio de Clientes',
    subtitle: 'Tabla maestra clientes (UNIQUE en teléfono y correo, borrado lógico)',
  },
  piezas: {
    title: 'Inventario de Piezas Físicas',
    subtitle: 'Tabla piezas_fisicas (control por número de serie y UPDATE granular en estado_fisico)',
  },
  skus: {
    title: 'Catálogo de SKUs (Modelos y Tarifas)',
    subtitle: 'Tabla maestra skus (CHECK precio_renta_actual > 0, borrado lógico)',
  },
  categorias: {
    title: 'Categorías de Vestuario',
    subtitle: 'Tabla maestra categorias (UNIQUE nombre_categoria, borrado lógico)',
  },
  dcl: {
    title: 'Pruebas DCL en Vivo (GRANT / REVOKE)',
    subtitle: 'Dispara sentencias SQL reales con el usuario MySQL activo para verificar bloqueos 1142/1143',
  },
};

/* ---------- Utilidades ---------- */

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(val) {
  const num = Number(val ?? 0);
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(num);
}

function estatusBadge(status) {
  const map = {
    ACTIVA: 'badge-info',
    RESERVADA: 'badge-warning',
    FINALIZADA: 'badge-success',
    CANCELADA: 'badge-danger',
    DISPONIBLE: 'badge-success',
    MANTENIMIENTO: 'badge-warning',
    PERDIDA: 'badge-danger',
    RETIRADA: 'badge-neutral',
    PENDIENTE: 'badge-warning',
    BUENA: 'badge-success',
    REQUIERE_LAVADO: 'badge-info',
    DANADA: 'badge-danger',
  };
  const cls = map[status] || 'badge-neutral';
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

function activeBadge(activo) {
  return Number(activo) === 1
    ? '<span class="badge badge-success">ACTIVO</span>'
    : '<span class="badge badge-neutral">INACTIVO</span>';
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${esc(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4500);
}

async function apiFetch(url, options = {}) {
  const opts = {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  };
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({ ok: false, error: 'Respuesta JSON inválida del servidor.' }));
  if (!res.ok || !data.ok) {
    const err = new Error(data.error || `Error HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ---------- Modal ---------- */

function openModal(title, htmlContent) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = htmlContent;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

/* ---------- Sesión y navegación ---------- */

async function loadSession() {
  const data = await apiFetch('api/session.php');
  state.session = data;

  const roleSelect = document.getElementById('role-select');
  roleSelect.value = data.role;

  const badge = document.getElementById('role-badge');
  badge.textContent = data.role.toUpperCase();
  badge.className = `role-badge role-${data.role}`;

  const dot = document.getElementById('db-status-dot');
  const userEl = document.getElementById('db-current-user');
  const dbEl = document.getElementById('db-name-label');
  const banner = document.getElementById('db-error-banner');

  if (data.db && data.db.connected) {
    dot.className = 'status-dot ok';
    userEl.textContent = data.db.current_user || data.mysql_user;
    dbEl.textContent = `${data.db.database || 'vulture_final'} · Conectado`;
    banner.classList.add('hidden');
  } else {
    dot.className = 'status-dot err';
    userEl.textContent = data.mysql_user;
    dbEl.textContent = 'Sin conexión a MySQL';
    banner.textContent = `No se pudo conectar a MySQL como ${data.mysql_user}: ${data.db?.error || 'Verifica que MySQL esté activo y hayas ejecutado vulture_final.sql y vulture_subesquemas_dcl.sql.'}`;
    banner.classList.remove('hidden');
  }

  // Ocultar vistas no permitidas según el perfil activo
  const allowedViews = new Set(data.capabilities.views);
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const view = btn.dataset.view;
    btn.classList.toggle('hidden', !allowedViews.has(view));
  });

  // Ocultar secciones vacías del sidebar
  document.querySelectorAll('.nav-section').forEach((section) => {
    const hasVisible = Array.from(section.querySelectorAll('.nav-item')).some(
      (b) => !b.classList.contains('hidden')
    );
    section.classList.toggle('hidden', !hasVisible);
  });

  if (!allowedViews.has(state.currentView)) {
    state.currentView = data.capabilities.default_view;
  }
}

async function switchRole(newRole) {
  try {
    state.dclResults = {};
    await apiFetch('api/session.php', {
      method: 'POST',
      body: JSON.stringify({ role: newRole }),
    });
    await loadSession();
    showToast(`Perfil MySQL cambiado a ${state.session.label} (${state.session.mysql_user})`, 'success');
    await renderCurrentView();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function navigate(view) {
  const allowed = state.session?.capabilities?.views || [];
  if (!allowed.includes(view)) {
    showToast('Esta sección no está permitida para el perfil activo.', 'error');
    return;
  }
  state.currentView = view;
  await renderCurrentView();
}

async function renderCurrentView() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.currentView);
  });

  const meta = VIEW_META[state.currentView] || { title: 'VULTURE', subtitle: '' };
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.subtitle;

  const container = document.getElementById('view-container');
  container.innerHTML = '<div class="loading-state">Consultando MySQL…</div>';

  try {
    switch (state.currentView) {
      case 'dashboard':  await renderDashboard(container); break;
      case 'catalogo':   await renderCatalogo(container); break;
      case 'rentas':     await renderRentas(container); break;
      case 'pagos':      await renderPagos(container); break;
      case 'clientes':   await renderClientes(container); break;
      case 'piezas':     await renderPiezas(container); break;
      case 'skus':       await renderSkus(container); break;
      case 'categorias': await renderCategorias(container); break;
      case 'dcl':        await renderDclPanel(container); break;
      default:           container.innerHTML = '<div class="loading-state">Vista no encontrada.</div>';
    }
  } catch (err) {
    container.innerHTML = `
      <div class="card">
        <div class="card-body">
          <strong style="color:var(--danger)">Error al cargar vista:</strong>
          <p class="mono" style="margin-top:8px">${esc(err.message)}</p>
        </div>
      </div>`;
    showToast(err.message, 'error');
  }
}

/* ---------- 1. DASHBOARD ---------- */

async function renderDashboard(container) {
  const data = await apiFetch('api/dashboard.php');
  const k = data.kpis;

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Rentas Activas / Reservadas</div>
        <div class="kpi-value">${k.rentas_activas} <span style="font-size:15px;color:var(--text-soft)">/ ${k.rentas_reservadas} res.</span></div>
        <div class="kpi-meta">Total registradas: ${k.total_rentas}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Importe Facturado</div>
        <div class="kpi-value money">${money(k.ingresos_facturados)}</div>
        <div class="kpi-meta">Calculado en vw_resumen_rentas</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Cobrado</div>
        <div class="kpi-value success">${money(k.total_cobrado)}</div>
        <div class="kpi-meta">Suma acumulada en pagos</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Saldo Pendiente</div>
        <div class="kpi-value warning">${money(k.saldo_pendiente_total)}</div>
        <div class="kpi-meta">Por cobrar en rentas vigentes</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Inventario Disponible</div>
        <div class="kpi-value">${k.piezas_disponibles}</div>
        <div class="kpi-meta">En mantenimiento: ${k.piezas_mantenimiento}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Resumen Financiero de Rentas</h3>
          <div class="card-sub">Fuente directa: <span class="mono">vw_resumen_rentas</span></div>
        </div>
        <button class="btn btn-secondary btn-sm" id="dash-go-rentas">Administrar Rentas →</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Cliente</th>
              <th>Periodo</th>
              <th>Estatus</th>
              <th class="num">Piezas</th>
              <th class="num">Importe</th>
              <th class="num">Descuento</th>
              <th class="num">Final</th>
              <th class="num">Pagado</th>
              <th class="num">Saldo</th>
            </tr>
          </thead>
          <tbody>
            ${data.resumen_rentas.length === 0
              ? '<tr><td colspan="10" class="empty-cell">No hay rentas registradas.</td></tr>'
              : data.resumen_rentas.map((r) => `
                <tr>
                  <td class="mono">#${r.id_renta}</td>
                  <td><strong>${esc(r.nombre_cliente)}</strong></td>
                  <td class="mono">${esc(r.fecha_inicio)} → ${esc(r.fecha_fin_estimada)}</td>
                  <td>${estatusBadge(r.estatus_renta)}</td>
                  <td class="num">${r.total_piezas}</td>
                  <td class="num">${money(r.importe_total)}</td>
                  <td class="num">${money(r.descuento)}</td>
                  <td class="num"><strong>${money(r.importe_final)}</strong></td>
                  <td class="num" style="color:var(--success)">${money(r.total_pagado)}</td>
                  <td class="num" style="color:${Number(r.saldo_pendiente) > 0 ? 'var(--warning)' : 'var(--text-soft)'}"><strong>${money(r.saldo_pendiente)}</strong></td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Operación de Mostrador (Entregas y Devoluciones Pendientes)</h3>
          <div class="card-sub">Fuente directa: <span class="mono">vw_subesquema_operacion_mostrador</span></div>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Renta</th>
              <th>Estatus</th>
              <th>Cliente</th>
              <th>Teléfono</th>
              <th>No. Serie</th>
              <th>Prenda (SKU)</th>
              <th>Talla</th>
              <th>Devolución</th>
            </tr>
          </thead>
          <tbody>
            ${data.operacion_mostrador.length === 0
              ? '<tr><td colspan="8" class="empty-cell">Sin prendas en rentas activas o reservadas.</td></tr>'
              : data.operacion_mostrador.map((m) => `
                <tr>
                  <td class="mono">#${m.id_renta}</td>
                  <td>${estatusBadge(m.estatus_renta)}</td>
                  <td>${esc(m.nombre_cliente)}</td>
                  <td class="mono">${esc(m.telefono)}</td>
                  <td class="mono"><strong>${esc(m.numero_serie)}</strong></td>
                  <td>${esc(m.nombre_sku)}</td>
                  <td>${esc(m.talla)}</td>
                  <td>${estatusBadge(m.condicion_devolucion)}</td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('dash-go-rentas')?.addEventListener('click', () => navigate('rentas'));
}

/* ---------- 2. CATÁLOGO PÚBLICO ---------- */

async function renderCatalogo(container) {
  const data = await apiFetch('api/catalogo_cliente.php');
  const allItems = data.items || [];
  const categorias = [...new Set(allItems.map((i) => i.nombre_categoria))].sort();

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Catálogo Disponible para Renta</h3>
          <div class="card-sub">Fuente: <span class="mono">${esc(data.source)}</span> · Visible para los 3 perfiles MySQL</div>
        </div>
        <div class="toolbar">
          <input class="input" id="cat-search" placeholder="Buscar prenda, SKU o región…">
          <select class="select" id="cat-filter-categoria">
            <option value="">Todas las categorías</option>
            ${categorias.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
          </select>
          <select class="select" id="cat-filter-genero">
            <option value="">Todos los géneros</option>
            <option value="FEMENINO">FEMENINO</option>
            <option value="MASCULINO">MASCULINO</option>
            <option value="UNISEX">UNISEX</option>
          </select>
        </div>
      </div>
      <div class="card-body">
        <div class="catalog-grid" id="catalog-grid"></div>
      </div>
    </div>
  `;

  function drawCards() {
    const q = document.getElementById('cat-search').value.trim().toLowerCase();
    const cat = document.getElementById('cat-filter-categoria').value;
    const gen = document.getElementById('cat-filter-genero').value;

    const filtered = allItems.filter((item) => {
      if (cat && item.nombre_categoria !== cat) return false;
      if (gen && item.genero !== gen) return false;
      if (q) {
        const hay = `${item.nombre_sku} ${item.codigo_sku} ${item.region_cultural}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const grid = document.getElementById('catalog-grid');
    if (filtered.length === 0) {
      grid.innerHTML = '<div class="empty-cell">No se encontraron prendas con los filtros actuales.</div>';
      return;
    }

    grid.innerHTML = filtered.map((s) => `
      <div class="sku-card">
        <div class="sku-card-top">
          <div>
            <span class="badge badge-neutral">${esc(s.nombre_categoria)}</span>
            <h4 class="sku-title" style="margin-top:6px">${esc(s.nombre_sku)}</h4>
            <div class="mono" style="color:var(--text-soft)">${esc(s.codigo_sku)}</div>
          </div>
          <span class="badge ${Number(s.unidades_disponibles) > 0 ? 'badge-success' : 'badge-danger'}">
            ${s.unidades_disponibles} disp.
          </span>
        </div>
        <div class="sku-meta">
          <span>Región: <strong>${esc(s.region_cultural)}</strong></span> ·
          <span>Género: <strong>${esc(s.genero)}</strong></span> ·
          <span>Talla: <strong>${esc(s.talla)}</strong></span>
        </div>
        <div class="sku-price-row">
          <span style="font-size:12px;color:var(--text-soft)">Tarifa de renta</span>
          <span class="sku-price">${money(s.precio_renta_actual)}</span>
        </div>
      </div>
    `).join('');
  }

  document.getElementById('cat-search').addEventListener('input', drawCards);
  document.getElementById('cat-filter-categoria').addEventListener('change', drawCards);
  document.getElementById('cat-filter-genero').addEventListener('change', drawCards);
  drawCards();
}

/* ---------- 3. RENTAS Y DEVOLUCIONES ---------- */

async function renderRentas(container) {
  const data = await apiFetch('api/rentas.php');
  const caps = state.session.capabilities;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Rentas Registradas</h3>
          <div class="card-sub">Cabecera + totales calculados en <span class="mono">vw_resumen_rentas</span></div>
        </div>
        <div class="toolbar">
          ${caps.can_create_rentas ? '<button class="btn btn-primary" id="btn-nueva-renta">+ Nueva Renta</button>' : ''}
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Cliente</th>
              <th>Fechas</th>
              <th>Estatus</th>
              <th class="num">Piezas</th>
              <th class="num">Total Final</th>
              <th class="num">Pagado</th>
              <th class="num">Saldo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.length === 0
              ? '<tr><td colspan="9" class="empty-cell">No hay rentas registradas.</td></tr>'
              : data.items.map((r) => `
                <tr>
                  <td class="mono"><strong>#${r.id_renta}</strong></td>
                  <td>${esc(r.nombre_cliente)}</td>
                  <td class="mono">${esc(r.fecha_inicio)} → ${esc(r.fecha_fin_estimada)}</td>
                  <td>
                    ${caps.can_update_renta_estatus ? `
                      <select class="select renta-estatus-select" data-id="${r.id_renta}">
                        ${['RESERVADA', 'ACTIVA', 'FINALIZADA', 'CANCELADA'].map((st) =>
                          `<option value="${st}" ${r.estatus_renta === st ? 'selected' : ''}>${st}</option>`
                        ).join('')}
                      </select>
                    ` : estatusBadge(r.estatus_renta)}
                  </td>
                  <td class="num">${r.total_piezas}</td>
                  <td class="num"><strong>${money(r.importe_final)}</strong></td>
                  <td class="num" style="color:var(--success)">${money(r.total_pagado)}</td>
                  <td class="num" style="color:${Number(r.saldo_pendiente) > 0 ? 'var(--warning)' : 'var(--text-soft)'}"><strong>${money(r.saldo_pendiente)}</strong></td>
                  <td class="actions-cell">
                    <button class="btn btn-secondary btn-sm btn-ver-renta" data-id="${r.id_renta}">Detalle / Devolución</button>
                  </td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-nueva-renta')?.addEventListener('click', openNuevaRentaModal);

  container.querySelectorAll('.renta-estatus-select').forEach((sel) => {
    sel.addEventListener('change', async (e) => {
      const id = Number(e.target.dataset.id);
      const estatus = e.target.value;
      try {
        const res = await apiFetch('api/rentas.php', {
          method: 'PATCH',
          body: JSON.stringify({ action: 'estatus', id_renta: id, estatus_renta: estatus }),
        });
        showToast(res.message, 'success');
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
        await renderCurrentView();
      }
    });
  });

  container.querySelectorAll('.btn-ver-renta').forEach((btn) => {
    btn.addEventListener('click', () => openDetalleRentaModal(Number(btn.dataset.id)));
  });
}

async function openNuevaRentaModal() {
  const caps = state.session.capabilities;
  try {
    const [cliRes, piezasRes] = await Promise.all([
      apiFetch('api/clientes.php?activo=1'),
      apiFetch('api/piezas.php?disponibles=1'),
    ]);

    const today = new Date().toISOString().slice(0, 10);
    const inThreeDays = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

    openModal('Nueva Renta (Transacción rentas + detalle_renta)', `
      <form id="form-nueva-renta">
        <div class="form-grid">
          <div class="form-group full">
            <label>Cliente *</label>
            <select class="select" name="id_cliente" required>
              <option value="">Seleccione un cliente…</option>
              ${cliRes.items.map((c) => `<option value="${c.id_cliente}">${esc(c.nombre_cliente)} (${esc(c.telefono)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Fecha inicio *</label>
            <input class="input" type="date" name="fecha_inicio" value="${today}" required>
          </div>
          <div class="form-group">
            <label>Fecha fin estimada *</label>
            <input class="input" type="date" name="fecha_fin_estimada" value="${inThreeDays}" required>
          </div>
          <div class="form-group">
            <label>Estatus inicial *</label>
            <select class="select" name="estatus_renta">
              <option value="RESERVADA">RESERVADA</option>
              <option value="ACTIVA">ACTIVA</option>
            </select>
          </div>
          ${caps.can_edit_descuento ? `
            <div class="form-group">
              <label>Descuento (MXN)</label>
              <input class="input" type="number" step="0.01" min="0" name="descuento" id="renta-descuento" value="0.00">
            </div>
          ` : `
            <div class="form-group">
              <label>Descuento</label>
              <input class="input" type="text" value="0.00 (Solo Administrador)" disabled>
            </div>
          `}
          <div class="form-group full">
            <label>Piezas físicas disponibles * (se congela precio_unitario_historico)</label>
            <div class="piezas-picker" id="renta-piezas-picker">
              ${piezasRes.items.length === 0
                ? '<div class="empty-cell">No hay piezas disponibles en este momento.</div>'
                : piezasRes.items.map((p) => `
                  <label class="pieza-option">
                    <span class="pieza-option-left">
                      <input type="checkbox" name="piezas" value="${p.id_pieza}" data-precio="${p.precio_renta_actual}">
                      <span>
                        <strong class="mono">${esc(p.numero_serie)}</strong> — ${esc(p.nombre_sku)} (Talla ${esc(p.talla)})
                      </span>
                    </span>
                    <strong style="color:var(--primary)">${money(p.precio_renta_actual)}</strong>
                  </label>
                `).join('')}
            </div>
          </div>
          <div class="form-group full">
            <div class="summary-box">
              <span>Piezas seleccionadas: <strong id="renta-count">0</strong></span>
              <span>Total estimado: <strong id="renta-total" style="color:var(--primary)">$0.00</strong></span>
            </div>
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="cancel-modal">Cancelar</button>
          <button type="submit" class="btn btn-primary">Guardar Renta</button>
        </div>
      </form>
    `);

    const updateTotals = () => {
      const checked = Array.from(document.querySelectorAll('#renta-piezas-picker input[type="checkbox"]:checked'));
      const subtotal = checked.reduce((acc, el) => acc + Number(el.dataset.precio || 0), 0);
      const desc = Number(document.getElementById('renta-descuento')?.value || 0);
      document.getElementById('renta-count').textContent = String(checked.length);
      document.getElementById('renta-total').textContent = money(Math.max(subtotal - desc, 0));
    };

    document.getElementById('renta-piezas-picker').addEventListener('change', updateTotals);
    document.getElementById('renta-descuento')?.addEventListener('input', updateTotals);
    document.getElementById('cancel-modal').addEventListener('click', closeModal);

    document.getElementById('form-nueva-renta').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const piezas = Array.from(document.querySelectorAll('#renta-piezas-picker input[type="checkbox"]:checked'))
        .map((el) => Number(el.value));
      try {
        const res = await apiFetch('api/rentas.php', {
          method: 'POST',
          body: JSON.stringify({
            id_cliente: Number(fd.get('id_cliente')),
            fecha_inicio: fd.get('fecha_inicio'),
            fecha_fin_estimada: fd.get('fecha_fin_estimada'),
            estatus_renta: fd.get('estatus_renta'),
            descuento: Number(fd.get('descuento') || 0),
            piezas,
          }),
        });
        showToast(res.message, 'success');
        closeModal();
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openDetalleRentaModal(idRenta) {
  const caps = state.session.capabilities;
  try {
    const data = await apiFetch(`api/rentas.php?id_renta=${idRenta}`);
    const r = data.renta;

    openModal(`Detalle de Renta #${r.id_renta} — ${r.nombre_cliente}`, `
      <div class="summary-box" style="margin-bottom:14px;flex-wrap:wrap;gap:10px">
        <div><strong>Periodo:</strong> <span class="mono">${esc(r.fecha_inicio)} → ${esc(r.fecha_fin_estimada)}</span></div>
        <div><strong>Estatus:</strong> ${estatusBadge(r.estatus_renta)}</div>
        <div><strong>Final:</strong> ${money(r.importe_final)}</div>
        <div><strong>Pagado:</strong> <span style="color:var(--success)">${money(r.total_pagado)}</span></div>
        <div><strong>Saldo:</strong> <strong style="color:var(--warning)">${money(r.saldo_pendiente)}</strong></div>
      </div>

      <h4 style="margin:0 0 8px">Piezas Asignadas y Condición de Devolución</h4>
      <div class="table-wrap" style="border:1px solid var(--border);border-radius:var(--radius-sm);margin-bottom:16px">
        <table>
          <thead>
            <tr>
              <th>No. Serie</th>
              <th>Prenda (SKU)</th>
              <th class="num">Precio Hist.</th>
              <th>Condición Devolución</th>
            </tr>
          </thead>
          <tbody>
            ${data.detalle.map((d) => `
              <tr>
                <td class="mono"><strong>${esc(d.numero_serie)}</strong></td>
                <td>${esc(d.nombre_sku)} (Talla ${esc(d.talla)})</td>
                <td class="num">${money(d.precio_unitario_historico)}</td>
                <td>
                  ${caps.can_update_devolucion ? `
                    <select class="select dev-select" data-renta="${r.id_renta}" data-pieza="${d.id_pieza}">
                      ${['PENDIENTE', 'BUENA', 'REQUIERE_LAVADO', 'DANADA', 'PERDIDA'].map((c) =>
                        `<option value="${c}" ${d.condicion_devolucion === c ? 'selected' : ''}>${c}</option>`
                      ).join('')}
                    </select>
                  ` : estatusBadge(d.condicion_devolucion)}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <h4 style="margin:0">Pagos de esta Renta</h4>
        ${caps.can_create_pagos ? `<button class="btn btn-primary btn-sm" id="btn-pago-desde-renta">+ Registrar Abono</button>` : ''}
      </div>
      <div class="table-wrap" style="border:1px solid var(--border);border-radius:var(--radius-sm)">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Fecha</th>
              <th>Método</th>
              <th>Referencia</th>
              <th class="num">Monto</th>
            </tr>
          </thead>
          <tbody>
            ${data.pagos.length === 0
              ? '<tr><td colspan="5" class="empty-cell">Sin pagos registrados aún.</td></tr>'
              : data.pagos.map((p) => `
                <tr>
                  <td class="mono">#${p.id_pago}</td>
                  <td class="mono">${esc(p.fecha_pago)}</td>
                  <td><span class="badge badge-neutral">${esc(p.metodo_pago)}</span></td>
                  <td class="mono">${esc(p.referencia_unica || '—')}</td>
                  <td class="num"><strong>${money(p.monto)}</strong></td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    `);

    document.querySelectorAll('.dev-select').forEach((sel) => {
      sel.addEventListener('change', async (e) => {
        try {
          const res = await apiFetch('api/rentas.php', {
            method: 'PATCH',
            body: JSON.stringify({
              action: 'devolucion',
              id_renta: Number(e.target.dataset.renta),
              id_pieza: Number(e.target.dataset.pieza),
              condicion_devolucion: e.target.value,
            }),
          });
          showToast(res.message, 'success');
          await renderCurrentView();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    document.getElementById('btn-pago-desde-renta')?.addEventListener('click', () => {
      closeModal();
      openNuevoPagoModal(r.id_renta);
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- 4. PAGOS Y AUDITORÍA ---------- */

async function renderPagos(container) {
  const data = await apiFetch('api/pagos.php');
  const caps = state.session.capabilities;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Historial de Pagos</h3>
          <div class="card-sub">Fuente: <span class="mono">${esc(data.source)}</span></div>
        </div>
        ${caps.can_create_pagos ? '<button class="btn btn-primary" id="btn-nuevo-pago">+ Registrar Pago</button>' : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th># Pago</th>
              <th>Fecha</th>
              <th>Renta</th>
              <th>Cliente</th>
              <th>Estatus Renta</th>
              <th>Método</th>
              <th>Referencia Única</th>
              <th class="num">Monto</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.length === 0
              ? '<tr><td colspan="8" class="empty-cell">No hay pagos registrados.</td></tr>'
              : data.items.map((p) => `
                <tr>
                  <td class="mono">#${p.id_pago}</td>
                  <td class="mono">${esc(p.fecha_pago)}</td>
                  <td class="mono"><strong>#${p.id_renta}</strong></td>
                  <td>${esc(p.nombre_cliente)}</td>
                  <td>${estatusBadge(p.estatus_renta)}</td>
                  <td><span class="badge badge-info">${esc(p.metodo_pago)}</span></td>
                  <td class="mono">${esc(p.referencia_unica || '—')}</td>
                  <td class="num"><strong style="color:var(--success)">${money(p.monto)}</strong></td>
                </tr>
              `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-nuevo-pago')?.addEventListener('click', () => openNuevoPagoModal());
}

async function openNuevoPagoModal(preselectedRenta = null) {
  try {
    const rentasRes = await apiFetch('api/rentas.php');
    openModal('Registrar Pago / Abono', `
      <form id="form-nuevo-pago">
        <div class="form-grid">
          <div class="form-group full">
            <label>Renta *</label>
            <select class="select" name="id_renta" required>
              <option value="">Seleccione una renta…</option>
              ${rentasRes.items.map((r) => `
                <option value="${r.id_renta}" ${Number(preselectedRenta) === Number(r.id_renta) ? 'selected' : ''}>
                  #${r.id_renta} — ${esc(r.nombre_cliente)} (${r.estatus_renta}) · Saldo: ${money(r.saldo_pendiente)}
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Monto (MXN) *</label>
            <input class="input" type="number" step="0.01" min="0.01" name="monto" required placeholder="Ej. 250.00">
          </div>
          <div class="form-group">
            <label>Método de pago *</label>
            <select class="select" name="metodo_pago" required>
              <option value="EFECTIVO">EFECTIVO</option>
              <option value="TRANSFERENCIA">TRANSFERENCIA</option>
              <option value="TARJETA">TARJETA</option>
            </select>
          </div>
          <div class="form-group full">
            <label>Referencia única (opcional — UNIQUE si se captura)</label>
            <input class="input" name="referencia_unica" placeholder="Ej. SPEI-2026-009 (dejar vacío para efectivo sin folio)">
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="cancel-modal">Cancelar</button>
          <button type="submit" class="btn btn-primary">Guardar Pago</button>
        </div>
      </form>
    `);

    document.getElementById('cancel-modal').addEventListener('click', closeModal);
    document.getElementById('form-nuevo-pago').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await apiFetch('api/pagos.php', {
          method: 'POST',
          body: JSON.stringify({
            id_renta: Number(fd.get('id_renta')),
            monto: Number(fd.get('monto')),
            metodo_pago: fd.get('metodo_pago'),
            referencia_unica: fd.get('referencia_unica'),
          }),
        });
        showToast(res.message, 'success');
        closeModal();
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- 5. CLIENTES ---------- */

async function renderClientes(container) {
  const data = await apiFetch('api/clientes.php');
  const caps = state.session.capabilities;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Clientes Registrados</h3>
          <div class="card-sub">Tabla <span class="mono">clientes</span> · ${caps.can_edit_clientes ? 'CRUD completo (borrado lógico)' : 'Consulta y alta de mostrador'}</div>
        </div>
        ${caps.can_create_clientes ? '<button class="btn btn-primary" id="btn-nuevo-cliente">+ Nuevo Cliente</button>' : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Nombre</th>
              <th>Teléfono</th>
              <th>Correo</th>
              <th>Dirección</th>
              <th>Estado</th>
              ${caps.can_edit_clientes ? '<th>Acciones</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${data.items.map((c) => `
              <tr>
                <td class="mono">#${c.id_cliente}</td>
                <td><strong>${esc(c.nombre_cliente)}</strong></td>
                <td class="mono">${esc(c.telefono)}</td>
                <td class="mono">${esc(c.correo)}</td>
                <td>${esc(c.calle_numero)}, ${esc(c.colonia)}, ${esc(c.ciudad)}</td>
                <td>${activeBadge(c.activo)}</td>
                ${caps.can_edit_clientes ? `
                  <td class="actions-cell">
                    <button class="btn btn-secondary btn-sm btn-edit-cli" data-id="${c.id_cliente}">Editar</button>
                    <button class="btn btn-danger btn-sm btn-toggle-cli" data-id="${c.id_cliente}" data-activo="${c.activo}">
                      ${Number(c.activo) === 1 ? 'Desactivar' : 'Reactivar'}
                    </button>
                  </td>
                ` : ''}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-nuevo-cliente')?.addEventListener('click', () => openClienteModal());

  container.querySelectorAll('.btn-edit-cli').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cli = data.items.find((x) => Number(x.id_cliente) === Number(btn.dataset.id));
      if (cli) openClienteModal(cli);
    });
  });

  container.querySelectorAll('.btn-toggle-cli').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = Number(btn.dataset.activo) === 1 ? 0 : 1;
      try {
        const res = await apiFetch('api/clientes.php', {
          method: 'PATCH',
          body: JSON.stringify({ id_cliente: Number(btn.dataset.id), activo: next }),
        });
        showToast(res.message, 'success');
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openClienteModal(cli = null) {
  const isEdit = Boolean(cli);
  openModal(isEdit ? `Editar Cliente #${cli.id_cliente}` : 'Nuevo Cliente', `
    <form id="form-cliente">
      <div class="form-grid">
        <div class="form-group full">
          <label>Nombre completo *</label>
          <input class="input" name="nombre_cliente" value="${esc(cli?.nombre_cliente || '')}" required>
        </div>
        <div class="form-group">
          <label>Teléfono (UNIQUE) *</label>
          <input class="input" name="telefono" maxlength="15" value="${esc(cli?.telefono || '')}" required>
        </div>
        <div class="form-group">
          <label>Correo electrónico (UNIQUE) *</label>
          <input class="input" type="email" name="correo" value="${esc(cli?.correo || '')}" required>
        </div>
        <div class="form-group full">
          <label>Calle y número *</label>
          <input class="input" name="calle_numero" value="${esc(cli?.calle_numero || '')}" required>
        </div>
        <div class="form-group">
          <label>Colonia *</label>
          <input class="input" name="colonia" value="${esc(cli?.colonia || '')}" required>
        </div>
        <div class="form-group">
          <label>Ciudad *</label>
          <input class="input" name="ciudad" value="${esc(cli?.ciudad || '')}" required>
        </div>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="cancel-modal">Cancelar</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Guardar Cambios' : 'Registrar Cliente'}</button>
      </div>
    </form>
  `);

  document.getElementById('cancel-modal').addEventListener('click', closeModal);
  document.getElementById('form-cliente').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    if (isEdit) payload.id_cliente = cli.id_cliente;
    try {
      const res = await apiFetch('api/clientes.php', {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      showToast(res.message, 'success');
      closeModal();
      await renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* ---------- 6. PIEZAS FÍSICAS ---------- */

async function renderPiezas(container) {
  const data = await apiFetch('api/piezas.php');
  const caps = state.session.capabilities;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Inventario de Piezas Físicas</h3>
          <div class="card-sub">Tabla <span class="mono">piezas_fisicas</span> · ${caps.can_edit_pieza_full ? 'CRUD completo' : 'UPDATE granular permitido en columna estado_fisico'}</div>
        </div>
        ${caps.can_create_piezas ? '<button class="btn btn-primary" id="btn-nueva-pieza">+ Nueva Pieza</button>' : ''}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>No. Serie</th>
              <th>SKU / Modelo</th>
              <th>Categoría</th>
              <th>Talla</th>
              <th class="num">Tarifa</th>
              <th>Estado Físico</th>
              <th>Activo</th>
              ${caps.can_edit_pieza_full ? '<th>Acciones</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${data.items.map((p) => `
              <tr>
                <td class="mono">#${p.id_pieza}</td>
                <td class="mono"><strong>${esc(p.numero_serie)}</strong></td>
                <td>${esc(p.nombre_sku)} <span class="mono" style="color:var(--text-soft)">(${esc(p.codigo_sku)})</span></td>
                <td>${esc(p.nombre_categoria)}</td>
                <td>${esc(p.talla)}</td>
                <td class="num">${money(p.precio_renta_actual)}</td>
                <td>
                  ${caps.can_update_pieza_estado ? `
                    <select class="select pieza-estado-select" data-id="${p.id_pieza}">
                      ${['DISPONIBLE', 'MANTENIMIENTO', 'PERDIDA', 'RETIRADA'].map((st) =>
                        `<option value="${st}" ${p.estado_fisico === st ? 'selected' : ''}>${st}</option>`
                      ).join('')}
                    </select>
                  ` : estatusBadge(p.estado_fisico)}
                </td>
                <td>${activeBadge(p.activo)}</td>
                ${caps.can_edit_pieza_full ? `
                  <td class="actions-cell">
                    <button class="btn btn-secondary btn-sm btn-edit-pieza" data-id="${p.id_pieza}">Editar</button>
                    <button class="btn btn-danger btn-sm btn-toggle-pieza" data-id="${p.id_pieza}" data-activo="${p.activo}">
                      ${Number(p.activo) === 1 ? 'Desactivar' : 'Reactivar'}
                    </button>
                  </td>
                ` : ''}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-nueva-pieza')?.addEventListener('click', () => openPiezaModal());

  container.querySelectorAll('.pieza-estado-select').forEach((sel) => {
    sel.addEventListener('change', async (e) => {
      try {
        const res = await apiFetch('api/piezas.php', {
          method: 'PATCH',
          body: JSON.stringify({ id_pieza: Number(e.target.dataset.id), estado_fisico: e.target.value }),
        });
        showToast(res.message, 'success');
      } catch (err) {
        showToast(err.message, 'error');
        await renderCurrentView();
      }
    });
  });

  container.querySelectorAll('.btn-edit-pieza').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pieza = data.items.find((x) => Number(x.id_pieza) === Number(btn.dataset.id));
      if (pieza) openPiezaModal(pieza);
    });
  });

  container.querySelectorAll('.btn-toggle-pieza').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = Number(btn.dataset.activo) === 1 ? 0 : 1;
      try {
        const res = await apiFetch('api/piezas.php', {
          method: 'PATCH',
          body: JSON.stringify({ id_pieza: Number(btn.dataset.id), activo: next }),
        });
        showToast(res.message, 'success');
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function openPiezaModal(pieza = null) {
  const isEdit = Boolean(pieza);
  try {
    const skusRes = await apiFetch('api/skus.php');
    openModal(isEdit ? `Editar Pieza #${pieza.id_pieza}` : 'Nueva Pieza Física', `
      <form id="form-pieza">
        <div class="form-grid">
          <div class="form-group full">
            <label>SKU / Modelo *</label>
            <select class="select" name="id_sku" required>
              <option value="">Seleccione un SKU…</option>
              ${skusRes.items.map((s) => `
                <option value="${s.id_sku}" ${Number(pieza?.id_sku) === Number(s.id_sku) ? 'selected' : ''}>
                  ${esc(s.codigo_sku)} — ${esc(s.nombre_sku)} (Talla ${esc(s.talla)})
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Número de serie (UNIQUE) *</label>
            <input class="input" name="numero_serie" value="${esc(pieza?.numero_serie || '')}" placeholder="Ej. SN-SOM-003" required>
          </div>
          <div class="form-group">
            <label>Estado físico *</label>
            <select class="select" name="estado_fisico">
              ${['DISPONIBLE', 'MANTENIMIENTO', 'PERDIDA', 'RETIRADA'].map((st) =>
                `<option value="${st}" ${(pieza?.estado_fisico || 'DISPONIBLE') === st ? 'selected' : ''}>${st}</option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="cancel-modal">Cancelar</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Guardar Cambios' : 'Registrar Pieza'}</button>
        </div>
      </form>
    `);

    document.getElementById('cancel-modal').addEventListener('click', closeModal);
    document.getElementById('form-pieza').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        id_sku: Number(fd.get('id_sku')),
        numero_serie: fd.get('numero_serie'),
        estado_fisico: fd.get('estado_fisico'),
      };
      if (isEdit) payload.id_pieza = pieza.id_pieza;
      try {
        const res = await apiFetch('api/piezas.php', {
          method: isEdit ? 'PUT' : 'POST',
          body: JSON.stringify(payload),
        });
        showToast(res.message, 'success');
        closeModal();
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- 7. SKUs (Solo Admin) ---------- */

async function renderSkus(container) {
  const data = await apiFetch('api/skus.php');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Catálogo de SKUs</h3>
          <div class="card-sub">Tabla <span class="mono">skus</span> · Tarifas protegidas (solo Administrador)</div>
        </div>
        <button class="btn btn-primary" id="btn-nuevo-sku">+ Nuevo SKU</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Código SKU</th>
              <th>Nombre</th>
              <th>Categoría</th>
              <th>Región</th>
              <th>Género</th>
              <th>Talla</th>
              <th class="num">Precio Renta</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.map((s) => `
              <tr>
                <td class="mono">#${s.id_sku}</td>
                <td class="mono"><strong>${esc(s.codigo_sku)}</strong></td>
                <td>${esc(s.nombre_sku)}</td>
                <td>${esc(s.nombre_categoria)}</td>
                <td>${esc(s.region_cultural)}</td>
                <td><span class="badge badge-neutral">${esc(s.genero)}</span></td>
                <td>${esc(s.talla)}</td>
                <td class="num"><strong>${money(s.precio_renta_actual)}</strong></td>
                <td>${activeBadge(s.activo)}</td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm btn-edit-sku" data-id="${s.id_sku}">Editar</button>
                  <button class="btn btn-danger btn-sm btn-toggle-sku" data-id="${s.id_sku}" data-activo="${s.activo}">
                    ${Number(s.activo) === 1 ? 'Desactivar' : 'Reactivar'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-nuevo-sku').addEventListener('click', () => openSkuModal());

  container.querySelectorAll('.btn-edit-sku').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sku = data.items.find((x) => Number(x.id_sku) === Number(btn.dataset.id));
      if (sku) openSkuModal(sku);
    });
  });

  container.querySelectorAll('.btn-toggle-sku').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = Number(btn.dataset.activo) === 1 ? 0 : 1;
      try {
        const res = await apiFetch('api/skus.php', {
          method: 'PATCH',
          body: JSON.stringify({ id_sku: Number(btn.dataset.id), activo: next }),
        });
        showToast(res.message, 'success');
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function openSkuModal(sku = null) {
  const isEdit = Boolean(sku);
  try {
    const catsRes = await apiFetch('api/categorias.php');
    openModal(isEdit ? `Editar SKU #${sku.id_sku}` : 'Nuevo SKU', `
      <form id="form-sku">
        <div class="form-grid">
          <div class="form-group">
            <label>Categoría *</label>
            <select class="select" name="id_categoria" required>
              <option value="">Seleccione…</option>
              ${catsRes.items.map((c) => `
                <option value="${c.id_categoria}" ${Number(sku?.id_categoria) === Number(c.id_categoria) ? 'selected' : ''}>
                  ${esc(c.nombre_categoria)}
                </option>
              `).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Código SKU (UNIQUE) *</label>
            <input class="input" name="codigo_sku" value="${esc(sku?.codigo_sku || '')}" placeholder="Ej. FAL-VERACRUZ-S" required>
          </div>
          <div class="form-group full">
            <label>Nombre del modelo *</label>
            <input class="input" name="nombre_sku" value="${esc(sku?.nombre_sku || '')}" required>
          </div>
          <div class="form-group">
            <label>Región cultural *</label>
            <input class="input" name="region_cultural" value="${esc(sku?.region_cultural || '')}" placeholder="Ej. Jalisco, Michoacán" required>
          </div>
          <div class="form-group">
            <label>Género *</label>
            <select class="select" name="genero">
              ${['FEMENINO', 'MASCULINO', 'UNISEX'].map((g) =>
                `<option value="${g}" ${(sku?.genero || 'UNISEX') === g ? 'selected' : ''}>${g}</option>`
              ).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Talla *</label>
            <input class="input" name="talla" value="${esc(sku?.talla || '')}" placeholder="Ej. M, 58, 26" required>
          </div>
          <div class="form-group">
            <label>Precio de renta actual (CHECK > 0) *</label>
            <input class="input" type="number" step="0.01" min="0.01" name="precio_renta_actual" value="${esc(sku?.precio_renta_actual || '')}" required>
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" id="cancel-modal">Cancelar</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Guardar Cambios' : 'Crear SKU'}</button>
        </div>
      </form>
    `);

    document.getElementById('cancel-modal').addEventListener('click', closeModal);
    document.getElementById('form-sku').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        id_categoria: Number(fd.get('id_categoria')),
        codigo_sku: fd.get('codigo_sku'),
        nombre_sku: fd.get('nombre_sku'),
        region_cultural: fd.get('region_cultural'),
        genero: fd.get('genero'),
        talla: fd.get('talla'),
        precio_renta_actual: Number(fd.get('precio_renta_actual')),
      };
      if (isEdit) payload.id_sku = sku.id_sku;
      try {
        const res = await apiFetch('api/skus.php', {
          method: isEdit ? 'PUT' : 'POST',
          body: JSON.stringify(payload),
        });
        showToast(res.message, 'success');
        closeModal();
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- 8. CATEGORÍAS (Solo Admin) ---------- */

async function renderCategorias(container) {
  const data = await apiFetch('api/categorias.php');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Categorías de Vestuario</h3>
          <div class="card-sub">Tabla maestra <span class="mono">categorias</span></div>
        </div>
        <button class="btn btn-primary" id="btn-nueva-cat">+ Nueva Categoría</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Nombre de Categoría</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.map((c) => `
              <tr>
                <td class="mono">#${c.id_categoria}</td>
                <td><strong>${esc(c.nombre_categoria)}</strong></td>
                <td>${activeBadge(c.activo)}</td>
                <td class="actions-cell">
                  <button class="btn btn-secondary btn-sm btn-edit-cat" data-id="${c.id_categoria}">Editar</button>
                  <button class="btn btn-danger btn-sm btn-toggle-cat" data-id="${c.id_categoria}" data-activo="${c.activo}">
                    ${Number(c.activo) === 1 ? 'Desactivar' : 'Reactivar'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-nueva-cat').addEventListener('click', () => openCategoriaModal());

  container.querySelectorAll('.btn-edit-cat').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = data.items.find((x) => Number(x.id_categoria) === Number(btn.dataset.id));
      if (cat) openCategoriaModal(cat);
    });
  });

  container.querySelectorAll('.btn-toggle-cat').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = Number(btn.dataset.activo) === 1 ? 0 : 1;
      try {
        const res = await apiFetch('api/categorias.php', {
          method: 'PATCH',
          body: JSON.stringify({ id_categoria: Number(btn.dataset.id), activo: next }),
        });
        showToast(res.message, 'success');
        await renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openCategoriaModal(cat = null) {
  const isEdit = Boolean(cat);
  openModal(isEdit ? `Editar Categoría #${cat.id_categoria}` : 'Nueva Categoría', `
    <form id="form-categoria">
      <div class="form-group">
        <label>Nombre de categoría (UNIQUE) *</label>
        <input class="input" name="nombre_categoria" value="${esc(cat?.nombre_categoria || '')}" required>
      </div>
      <div class="form-actions">
        <button type="button" class="btn btn-secondary" id="cancel-modal">Cancelar</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Guardar Cambios' : 'Crear Categoría'}</button>
      </div>
    </form>
  `);

  document.getElementById('cancel-modal').addEventListener('click', closeModal);
  document.getElementById('form-categoria').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = { nombre_categoria: fd.get('nombre_categoria') };
    if (isEdit) payload.id_categoria = cat.id_categoria;
    try {
      const res = await apiFetch('api/categorias.php', {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      showToast(res.message, 'success');
      closeModal();
      await renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* ---------- 9. PANEL DE PRUEBAS DCL EN VIVO ---------- */

async function renderDclPanel(container) {
  const data = await apiFetch('api/dcl_test.php');
  const probes = data.probes || [];
  const sess = state.session;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Laboratorio de Seguridad DCL en Vivo</h3>
          <div class="card-sub">
            Ejecutando como <strong class="mono">${esc(sess.db?.current_user || sess.mysql_user)}</strong>
            (${esc(sess.label)}). Cada botón lanza la sentencia SQL real contra MySQL 8.0.
            Las pruebas de escritura permitidas se revierten con <span class="mono">ROLLBACK</span> para no alterar tus datos.
          </div>
        </div>
        <button class="btn btn-primary" id="btn-run-all-dcl">▶ Ejecutar todas las pruebas</button>
      </div>
      <div class="card-body">
        <div class="dcl-grid" id="dcl-grid">
          ${probes.map((p) => {
            const res = state.dclResults[p.id];
            return `
              <div class="dcl-card" data-probe-card="${p.id}">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                  <strong>${esc(p.title)}</strong>
                  <button class="btn btn-secondary btn-sm btn-run-probe" data-probe="${p.id}">Probar</button>
                </div>
                <pre class="dcl-sql">${esc(p.sql)}</pre>
                <div style="font-size:12px;color:var(--text-soft)">${esc(p.expected)}</div>
                <div class="dcl-result-slot" id="dcl-res-${p.id}">
                  ${res ? renderDclResultHtml(res) : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;

  async function runProbe(probeId) {
    const slot = document.getElementById(`dcl-res-${probeId}`);
    if (slot) slot.innerHTML = '<div class="dcl-result">Ejecutando en MySQL…</div>';
    try {
      const res = await apiFetch('api/dcl_test.php', {
        method: 'POST',
        body: JSON.stringify({ probe: probeId }),
      });
      state.dclResults[probeId] = res;
      if (slot) slot.innerHTML = renderDclResultHtml(res);
    } catch (err) {
      if (slot) slot.innerHTML = `<div class="dcl-result denied">${esc(err.message)}</div>`;
    }
  }

  container.querySelectorAll('.btn-run-probe').forEach((btn) => {
    btn.addEventListener('click', () => runProbe(btn.dataset.probe));
  });

  document.getElementById('btn-run-all-dcl').addEventListener('click', async () => {
    for (const p of probes) {
      await runProbe(p.id);
    }
    showToast(`Se ejecutaron ${probes.length} pruebas DCL con ${sess.mysql_user}.`, 'info');
  });
}

function renderDclResultHtml(res) {
  if (res.allowed) {
    return `
      <div class="dcl-result allowed">
        <strong>✓ PERMITIDO</strong> · ${esc(res.mysql_user)}<br>
        ${esc(res.message)}
      </div>
    `;
  }
  return `
    <div class="dcl-result denied">
      <strong>✕ BLOQUEADO POR MYSQL (Código ${esc(res.mysql_code)} / SQLSTATE ${esc(res.sql_state)})</strong><br>
      Usuario: ${esc(res.mysql_user)}<br>
      ${esc(res.mysql_message)}
    </div>
  `;
}

/* ---------- Inicialización ---------- */

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  document.getElementById('role-select').addEventListener('change', (e) => {
    switchRole(e.target.value);
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });

  try {
    await loadSession();
    await renderCurrentView();
  } catch (err) {
    showToast(err.message, 'error');
  }
});
