(() => {
  'use strict';

  const STORAGE_KEY = 'reminderku_data_v1';
  const THEME_KEY = 'reminderku_theme_v1';
  const SOON_DAYS = 7;
  const SOON_KM = 500;

  let deferredInstallPrompt = null;

  // ---------- Helpers ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function todayISO() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function addDaysISO(dateISO, days) {
    const d = new Date(`${dateISO}T00:00:00`);
    d.setDate(d.getDate() + days);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function addMonthsISO(dateISO, months) {
    const d = new Date(`${dateISO}T00:00:00`);
    d.setMonth(d.getMonth() + Number(months));
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function daysBetween(fromISO, toISO) {
    const a = new Date(`${fromISO}T00:00:00`);
    const b = new Date(`${toISO}T00:00:00`);
    return Math.round((b - a) / 86400000);
  }

  function formatDateID(dateISO) {
    if (!dateISO) return '-';
    const d = new Date(`${dateISO}T00:00:00`);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString('id-ID');
  }

  function formatRupiah(n) {
    return 'Rp ' + Number(n || 0).toLocaleString('id-ID');
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const container = $('#toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  // ---------- Default Sample Data ----------
  function createSampleData() {
    const today = todayISO();
    const v1 = uid('veh');
    const v2 = uid('veh');
    return {
      vehicles: [
        {
          id: v1,
          type: 'car',
          name: 'Honda Brio RS',
          plate: 'B 1234 KND',
          odometer: 34200,
          notes: 'Mobil harian'
        },
        {
          id: v2,
          type: 'motorcycle',
          name: 'Yamaha NMAX 155',
          plate: 'B 5678 MTR',
          odometer: 14800,
          notes: 'Motor komuter'
        }
      ],
      reminders: [
        {
          id: uid('rem'),
          vehicleId: v1,
          category: 'Ganti Oli',
          title: 'Ganti Oli Mesin + Filter',
          dueDate: addDaysISO(today, 5),
          dueKm: 35000,
          repeatMonths: 6,
          repeatKm: 5000,
          notes: 'Oli 0W-20 full synthetic'
        },
        {
          id: uid('rem'),
          vehicleId: v1,
          category: 'Pajak Tahunan (STNK)',
          title: 'Bayar Pajak STNK Tahunan',
          dueDate: addDaysISO(today, 42),
          dueKm: null,
          repeatMonths: 12,
          repeatKm: 0,
          notes: 'Siapkan KTP, STNK, dan BPKB/fotokopi'
        },
        {
          id: uid('rem'),
          vehicleId: v2,
          category: 'Servis Rutin',
          title: 'Servis CVT & Ganti Oli Gardan',
          dueDate: addDaysISO(today, -2),
          dueKm: 15000,
          repeatMonths: 3,
          repeatKm: 3000,
          notes: 'Cek roller dan v-belt'
        }
      ],
      history: [
        {
          id: uid('his'),
          vehicleId: v1,
          category: 'Ganti Oli',
          title: 'Ganti Oli Mesin',
          date: addMonthsISO(today, -6),
          odometer: 29800,
          cost: 480000,
          notes: 'Bengkel resmi'
        }
      ],
      fuels: [
        {
          id: uid('fuel'),
          vehicleId: v1,
          date: addDaysISO(today, -14),
          odometer: 33750,
          liters: 30,
          cost: 388500,
          fuelType: 'Pertamax',
          fullTank: true
        },
        {
          id: uid('fuel'),
          vehicleId: v1,
          date: addDaysISO(today, -2),
          odometer: 34200,
          liters: 28.5,
          cost: 369075,
          fuelType: 'Pertamax',
          fullTank: true
        }
      ]
    };
  }

  // ---------- State Management ----------
  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const sample = createSampleData();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sample));
        return sample;
      }
      const parsed = JSON.parse(raw);
      return {
        vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
        fuels: Array.isArray(parsed.fuels) ? parsed.fuels : []
      };
    } catch {
      return createSampleData();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function getVehicle(id) {
    return state.vehicles.find((v) => v.id === id);
  }

  // ---------- Status Evaluation ----------
  function evaluateReminder(rem) {
    const vehicle = getVehicle(rem.vehicleId);
    const today = todayISO();

    let dateStatus = null;
    let daysLeft = null;
    if (rem.dueDate) {
      daysLeft = daysBetween(today, rem.dueDate);
      if (daysLeft < 0) dateStatus = 'overdue';
      else if (daysLeft <= SOON_DAYS) dateStatus = 'soon';
      else dateStatus = 'ok';
    }

    let kmStatus = null;
    let kmLeft = null;
    if (rem.dueKm !== null && rem.dueKm !== undefined && rem.dueKm !== '' && vehicle) {
      kmLeft = Number(rem.dueKm) - Number(vehicle.odometer || 0);
      if (kmLeft <= 0) kmStatus = 'overdue';
      else if (kmLeft <= SOON_KM) kmStatus = 'soon';
      else kmStatus = 'ok';
    }

    const rank = { overdue: 3, soon: 2, ok: 1 };
    let status = 'ok';
    if (dateStatus && kmStatus) {
      status = rank[dateStatus] >= rank[kmStatus] ? dateStatus : kmStatus;
    } else {
      status = dateStatus || kmStatus || 'ok';
    }

    return { status, daysLeft, kmLeft, vehicle };
  }

  // ---------- Navigation & Theme ----------
  function switchTab(tabName) {
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    $$('.nav-item, .nav-mobile-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    const isDark = theme === 'dark';
    $('#theme-icon').textContent = isDark ? '☀️' : '🌙';
    $('#theme-label').textContent = isDark ? 'Mode Terang' : 'Mode Gelap';
    $('#btn-theme-toggle-mobile').textContent = isDark ? '☀️' : '🌙';
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }

  // ---------- Modals ----------
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }

  // ---------- Render Functions ----------
  function renderVehicleOptions() {
    const filterSelect = $('#filter-vehicle');
    const historyFilter = $('#filter-history-vehicle');
    const remVehicle = $('#reminder-vehicle');
    const fuelVehicle = $('#fuel-vehicle');

    const prevFilter = filterSelect.value || 'all';
    const prevHist = historyFilter.value || 'all';

    const opts = state.vehicles
      .map((v) => {
        const icon = v.type === 'motorcycle' ? '🏍️' : '🚗';
        const plate = v.plate ? ` (${v.plate})` : '';
        return `<option value="${escapeHTML(v.id)}">${icon} ${escapeHTML(v.name)}${escapeHTML(plate)}</option>`;
      })
      .join('');

    filterSelect.innerHTML = `<option value="all">Semua Kendaraan</option>${opts}`;
    historyFilter.innerHTML = `<option value="all">Semua Kendaraan</option>${opts}`;
    const fallbackOpt = '<option value="">-- Tambah kendaraan dulu --</option>';
    remVehicle.innerHTML = state.vehicles.length ? opts : fallbackOpt;
    if (fuelVehicle) fuelVehicle.innerHTML = state.vehicles.length ? opts : fallbackOpt;

    if ([...filterSelect.options].some((o) => o.value === prevFilter)) filterSelect.value = prevFilter;
    if ([...historyFilter.options].some((o) => o.value === prevHist)) historyFilter.value = prevHist;
  }

  function renderReminders() {
    const listEl = $('#reminders-list');
    const vehicleFilter = $('#filter-vehicle').value;
    const statusFilter = $('#filter-status').value;
    const search = ($('#search-reminder').value || '').trim().toLowerCase();

    const evaluated = state.reminders.map((r) => ({ rem: r, eval: evaluateReminder(r) }));

    // Stats across all reminders
    let overdue = 0;
    let soon = 0;
    let ok = 0;
    evaluated.forEach(({ eval: ev }) => {
      if (ev.status === 'overdue') overdue++;
      else if (ev.status === 'soon') soon++;
      else ok++;
    });

    $('#stat-overdue').textContent = overdue;
    $('#stat-soon').textContent = soon;
    $('#stat-ok').textContent = ok;
    $('#stat-total').textContent = evaluated.length;

    $$('.stat-card').forEach((card) => {
      card.classList.toggle('is-active', card.dataset.filterStatus === statusFilter);
    });

    const dueBadge = $('#nav-badge-due');
    const urgentCount = overdue + soon;
    dueBadge.textContent = urgentCount;
    dueBadge.hidden = urgentCount === 0;

    // Sort: overdue -> soon -> ok, then nearest date
    const rank = { overdue: 0, soon: 1, ok: 2 };
    const filtered = evaluated
      .filter(({ rem, eval: ev }) => {
        if (vehicleFilter !== 'all' && rem.vehicleId !== vehicleFilter) return false;
        if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
        if (search) {
          const hay = `${rem.title} ${rem.category} ${rem.notes || ''} ${ev.vehicle?.name || ''} ${ev.vehicle?.plate || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (rank[a.eval.status] !== rank[b.eval.status]) {
          return rank[a.eval.status] - rank[b.eval.status];
        }
        const da = a.rem.dueDate || '9999-12-31';
        const db = b.rem.dueDate || '9999-12-31';
        return da.localeCompare(db);
      });

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🔔</div>
          <h3>Belum ada pengingat yang cocok</h3>
          <p>${state.vehicles.length === 0 ? 'Tambahkan kendaraan terlebih dahulu, lalu buat pengingat servis atau pajak.' : 'Klik "+ Tambah Pengingat" untuk membuat jadwal baru.'}</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map(({ rem, eval: ev }) => {
        const badgeMap = {
          overdue: '<span class="badge badge-danger">Terlambat</span>',
          soon: '<span class="badge badge-warning">Segera</span>',
          ok: '<span class="badge badge-success">Aman</span>'
        };

        const vehLabel = ev.vehicle
          ? `${ev.vehicle.type === 'motorcycle' ? '🏍️' : '🚗'} ${escapeHTML(ev.vehicle.name)}${ev.vehicle.plate ? ` • ${escapeHTML(ev.vehicle.plate)}` : ''}`
          : 'Kendaraan dihapus';

        let dateText = '-';
        if (rem.dueDate) {
          const dLabel = formatDateID(rem.dueDate);
          if (ev.daysLeft < 0) dateText = `${dLabel} (lewat ${Math.abs(ev.daysLeft)} hari)`;
          else if (ev.daysLeft === 0) dateText = `${dLabel} (Hari ini!)`;
          else dateText = `${dLabel} (${ev.daysLeft} hari lagi)`;
        }

        let kmText = '-';
        if (rem.dueKm !== null && rem.dueKm !== undefined && rem.dueKm !== '') {
          const target = `${formatNumber(rem.dueKm)} km`;
          if (ev.kmLeft !== null) {
            if (ev.kmLeft <= 0) kmText = `${target} (lewat ${formatNumber(Math.abs(ev.kmLeft))} km)`;
            else kmText = `${target} (sisa ${formatNumber(ev.kmLeft)} km)`;
          } else {
            kmText = target;
          }
        }

        const repeatParts = [];
        if (Number(rem.repeatMonths) > 0) repeatParts.push(`${rem.repeatMonths} bln`);
        if (Number(rem.repeatKm) > 0) repeatParts.push(`${formatNumber(rem.repeatKm)} km`);
        const repeatLabel = repeatParts.length ? `↻ Tiap ${repeatParts.join(' / ')}` : 'Sekali saja';

        return `
          <article class="card reminder-card status-${ev.status}">
            <div class="card-top">
              <div>
                <h3 class="card-title">${escapeHTML(rem.title)}</h3>
                <div class="card-meta">${vehLabel}</div>
                <div class="card-meta">${escapeHTML(rem.category)} • ${repeatLabel}</div>
              </div>
              ${badgeMap[ev.status]}
            </div>

            <div class="due-details">
              <div class="due-row">
                <span class="muted">Tanggal</span>
                <strong>${escapeHTML(dateText)}</strong>
              </div>
              <div class="due-row">
                <span class="muted">Target KM</span>
                <strong>${escapeHTML(kmText)}</strong>
              </div>
            </div>

            ${rem.notes ? `<p class="card-notes">${escapeHTML(rem.notes)}</p>` : ''}

            <div class="card-actions">
              <button class="btn btn-sm btn-success" data-action="complete-rem" data-id="${escapeHTML(rem.id)}" type="button">✓ Selesai</button>
              ${rem.dueDate ? `<button class="btn btn-sm btn-outline" data-action="ics-rem" data-id="${escapeHTML(rem.id)}" type="button" title="Simpan ke Google/Apple Calendar">📅 Kalender</button>` : ''}
              <button class="btn btn-sm btn-outline" data-action="edit-rem" data-id="${escapeHTML(rem.id)}" type="button">Edit</button>
              <button class="btn btn-sm btn-ghost" data-action="delete-rem" data-id="${escapeHTML(rem.id)}" type="button">Hapus</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderVehicles() {
    const listEl = $('#vehicles-list');
    if (state.vehicles.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🚗</div>
          <h3>Belum ada kendaraan</h3>
          <p>Tambahkan mobil atau motor pribadi Anda untuk mulai membuat pengingat.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = state.vehicles
      .map((v) => {
        const icon = v.type === 'motorcycle' ? '🏍️' : '🚗';
        const remCount = state.reminders.filter((r) => r.vehicleId === v.id).length;
        return `
          <article class="card">
            <div class="card-top">
              <div>
                <h3 class="card-title">${icon} ${escapeHTML(v.name)}</h3>
                <div class="card-meta">${v.plate ? escapeHTML(v.plate) : 'Tanpa plat nomor'} • ${remCount} pengingat aktif</div>
              </div>
            </div>

            <div class="vehicle-odo-box">
              <div>
                <span class="stat-label">Odometer Saat Ini</span>
                <span class="vehicle-odo-val">${formatNumber(v.odometer)} km</span>
              </div>
              <button class="btn btn-sm btn-outline" data-action="update-odo" data-id="${escapeHTML(v.id)}" type="button">Update KM</button>
            </div>

            ${v.notes ? `<p class="card-notes">${escapeHTML(v.notes)}</p>` : ''}

            <div class="card-actions">
              <button class="btn btn-sm btn-primary" data-action="add-rem-for-veh" data-id="${escapeHTML(v.id)}" type="button">+ Pengingat</button>
              <button class="btn btn-sm btn-outline" data-action="edit-veh" data-id="${escapeHTML(v.id)}" type="button">Edit</button>
              <button class="btn btn-sm btn-ghost" data-action="delete-veh" data-id="${escapeHTML(v.id)}" type="button">Hapus</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderHistory() {
    const listEl = $('#history-list');
    const filterVeh = $('#filter-history-vehicle').value;
    const search = ($('#search-history').value || '').trim().toLowerCase();

    const items = state.history
      .filter((h) => {
        if (filterVeh !== 'all' && h.vehicleId !== filterVeh) return false;
        if (search) {
          const veh = getVehicle(h.vehicleId);
          const hay = `${h.title} ${h.category} ${h.notes || ''} ${veh?.name || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .slice()
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const totalCost = items.reduce((sum, h) => sum + Number(h.cost || 0), 0);
    $('#history-total-cost').textContent = formatRupiah(totalCost);
    $('#history-total-count').textContent = items.length;

    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🧾</div>
          <h3>Belum ada riwayat servis</h3>
          <p>Saat Anda menekan tombol "✓ Selesai" pada pengingat, catatannya akan tersimpan di sini.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = items
      .map((h) => {
        const veh = getVehicle(h.vehicleId);
        const vehName = veh ? `${veh.type === 'motorcycle' ? '🏍️' : '🚗'} ${veh.name}` : 'Kendaraan dihapus';
        return `
          <div class="history-item">
            <div>
              <strong>${escapeHTML(h.title)}</strong>
              <div class="card-meta">${escapeHTML(vehName)} • ${escapeHTML(h.category)}</div>
              <div class="card-meta">📅 ${formatDateID(h.date)} • 🛣️ ${formatNumber(h.odometer)} km</div>
              ${h.notes ? `<p class="card-notes history-item-notes">${escapeHTML(h.notes)}</p>` : ''}
            </div>
            <div class="history-item-side">
              <span class="history-cost">${h.cost ? formatRupiah(h.cost) : '-'}</span>
              <button class="btn btn-sm btn-ghost" data-action="delete-his" data-id="${escapeHTML(h.id)}" type="button">Hapus</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function computeFuelEfficiencyMap() {
    const map = {};
    const byVeh = {};
    state.fuels.forEach((f) => {
      if (!byVeh[f.vehicleId]) byVeh[f.vehicleId] = [];
      byVeh[f.vehicleId].push(f);
    });

    Object.values(byVeh).forEach((entries) => {
      const sorted = entries.slice().sort((a, b) => Number(a.odometer) - Number(b.odometer));
      let lastFull = null;
      let litersSinceFull = 0;
      sorted.forEach((f) => {
        if (!lastFull) {
          if (f.fullTank) {
            lastFull = f;
            litersSinceFull = 0;
          }
          return;
        }
        litersSinceFull += Number(f.liters || 0);
        if (f.fullTank) {
          const dist = Number(f.odometer) - Number(lastFull.odometer);
          if (dist > 0 && litersSinceFull > 0) {
            map[f.id] = dist / litersSinceFull;
          }
          lastFull = f;
          litersSinceFull = 0;
        }
      });
    });
    return map;
  }

  function renderFuel() {
    const listEl = $('#fuel-list');
    if (!listEl) return;
    const filterVeh = $('#filter-history-vehicle').value;
    const search = ($('#search-history').value || '').trim().toLowerCase();
    const effMap = computeFuelEfficiencyMap();

    const items = state.fuels
      .filter((f) => {
        if (filterVeh !== 'all' && f.vehicleId !== filterVeh) return false;
        if (search) {
          const veh = getVehicle(f.vehicleId);
          const hay = `${f.fuelType || ''} ${veh?.name || ''} ${veh?.plate || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .slice()
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || Number(b.odometer) - Number(a.odometer));

    const totalCost = items.reduce((s, f) => s + Number(f.cost || 0), 0);
    const totalLiters = items.reduce((s, f) => s + Number(f.liters || 0), 0);
    const effValues = items.map((f) => effMap[f.id]).filter((v) => typeof v === 'number');
    const avgKml = effValues.length ? (effValues.reduce((a, b) => a + b, 0) / effValues.length).toFixed(1) : '-';

    $('#fuel-total-cost').textContent = formatRupiah(totalCost);
    $('#fuel-avg-kml').textContent = avgKml === '-' ? '- km/L' : `${avgKml} km/L`;
    $('#fuel-total-liters').textContent = `${totalLiters.toFixed(1)} L`;

    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">⛽</div>
          <h3>Belum ada catatan BBM</h3>
          <p>Klik "+ Catat BBM" untuk mencatat pengisian bensin, biaya, dan menghitung konsumsi km/L.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = items
      .map((f) => {
        const veh = getVehicle(f.vehicleId);
        const vehName = veh ? `${veh.type === 'motorcycle' ? '🏍️' : '🚗'} ${veh.name}` : 'Kendaraan dihapus';
        const kml = effMap[f.id];
        return `
          <div class="history-item">
            <div>
              <strong>${escapeHTML(f.fuelType || 'Isi BBM')} ${f.fullTank ? '• Full Tank' : ''}</strong>
              <div class="card-meta">${escapeHTML(vehName)} • ${Number(f.liters).toFixed(2)} Liter</div>
              <div class="card-meta">📅 ${formatDateID(f.date)} • 🛣️ ${formatNumber(f.odometer)} km</div>
            </div>
            <div class="history-item-side">
              <span class="history-cost">${formatRupiah(f.cost)}</span>
              ${kml ? `<span class="badge badge-success">${kml.toFixed(1)} km/L</span>` : ''}
              <button class="btn btn-sm btn-ghost" data-action="delete-fuel" data-id="${escapeHTML(f.id)}" type="button">Hapus</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderAll() {
    renderVehicleOptions();
    renderReminders();
    renderVehicles();
    renderHistory();
    renderFuel();
    updateNotifBadge();
  }

  // ---------- Vehicle Actions ----------
  function openAddVehicle() {
    $('#modal-vehicle-title').textContent = 'Tambah Kendaraan';
    $('#vehicle-id').value = '';
    $('#vehicle-type').value = 'car';
    $('#vehicle-name').value = '';
    $('#vehicle-plate').value = '';
    $('#vehicle-odometer').value = '';
    $('#vehicle-notes').value = '';
    $('#vehicle-auto-template').checked = true;
    $('#vehicle-template-wrap').hidden = false;
    openModal('modal-vehicle');
  }

  function openEditVehicle(id) {
    const v = getVehicle(id);
    if (!v) return;
    $('#modal-vehicle-title').textContent = 'Edit Kendaraan';
    $('#vehicle-id').value = v.id;
    $('#vehicle-type').value = v.type || 'car';
    $('#vehicle-name').value = v.name || '';
    $('#vehicle-plate').value = v.plate || '';
    $('#vehicle-odometer').value = v.odometer ?? 0;
    $('#vehicle-notes').value = v.notes || '';
    $('#vehicle-template-wrap').hidden = true;
    openModal('modal-vehicle');
  }

  function createStandardReminders(vehicle) {
    const today = todayISO();
    const odo = Number(vehicle.odometer || 0);
    const templates = vehicle.type === 'motorcycle'
      ? [
          { category: 'Ganti Oli', title: 'Ganti Oli Mesin', months: 2, km: 2500, notes: 'Jadwal standar motor' },
          { category: 'Servis Rutin', title: 'Servis Rutin / CVT', months: 4, km: 4000, notes: 'Cek rem, busi, dan CVT/rantai' },
          { category: 'Pajak Tahunan (STNK)', title: 'Bayar Pajak STNK Tahunan', months: 12, km: 0, notes: 'Siapkan STNK & KTP' }
        ]
      : [
          { category: 'Ganti Oli', title: 'Ganti Oli Mesin + Filter', months: 6, km: 5000, notes: 'Jadwal standar mobil' },
          { category: 'Servis Rutin', title: 'Servis Rutin Berkala', months: 6, km: 10000, notes: 'Cek rem, aki, dan spooring/balancing' },
          { category: 'Pajak Tahunan (STNK)', title: 'Bayar Pajak STNK Tahunan', months: 12, km: 0, notes: 'Siapkan STNK & KTP' }
        ];

    templates.forEach((t) => {
      state.reminders.push({
        id: uid('rem'),
        vehicleId: vehicle.id,
        category: t.category,
        title: t.title,
        dueDate: addMonthsISO(today, t.months),
        dueKm: t.km > 0 ? odo + t.km : null,
        repeatMonths: t.months,
        repeatKm: t.km,
        notes: t.notes
      });
    });
  }

  function handleSaveVehicle(e) {
    e.preventDefault();
    const id = $('#vehicle-id').value;
    const data = {
      id: id || uid('veh'),
      type: $('#vehicle-type').value,
      name: $('#vehicle-name').value.trim(),
      plate: $('#vehicle-plate').value.trim().toUpperCase(),
      odometer: Number($('#vehicle-odometer').value || 0),
      notes: $('#vehicle-notes').value.trim()
    };

    if (id) {
      const idx = state.vehicles.findIndex((v) => v.id === id);
      if (idx !== -1) state.vehicles[idx] = data;
      showToast('Kendaraan diperbarui.');
    } else {
      state.vehicles.push(data);
      if ($('#vehicle-auto-template').checked) {
        createStandardReminders(data);
        showToast('Kendaraan & jadwal standar ditambahkan.');
      } else {
        showToast('Kendaraan ditambahkan.');
      }
    }

    saveState();
    closeModal('modal-vehicle');
    renderAll();
  }

  function deleteVehicle(id) {
    const v = getVehicle(id);
    if (!v) return;
    if (!confirm(`Hapus kendaraan "${v.name}" beserta semua pengingat terkait?`)) return;
    state.vehicles = state.vehicles.filter((x) => x.id !== id);
    state.reminders = state.reminders.filter((r) => r.vehicleId !== id);
    state.fuels = state.fuels.filter((f) => f.vehicleId !== id);
    saveState();
    renderAll();
    showToast('Kendaraan dihapus.');
  }

  function openUpdateOdometer(id) {
    const v = getVehicle(id);
    if (!v) return;
    $('#odometer-vehicle-id').value = v.id;
    $('#odometer-vehicle-label').textContent = `${v.name}${v.plate ? ` (${v.plate})` : ''}`;
    $('#odometer-value').value = v.odometer ?? 0;
    openModal('modal-odometer');
  }

  function handleSaveOdometer(e) {
    e.preventDefault();
    const id = $('#odometer-vehicle-id').value;
    const v = getVehicle(id);
    if (!v) return;
    v.odometer = Number($('#odometer-value').value || 0);
    saveState();
    closeModal('modal-odometer');
    renderAll();
    showToast(`Odometer ${v.name} diperbarui ke ${formatNumber(v.odometer)} km.`);
  }

  // ---------- Reminder Actions ----------
  function openAddReminder(preselectVehicleId = '') {
    if (state.vehicles.length === 0) {
      showToast('Tambahkan kendaraan terlebih dahulu.');
      switchTab('vehicles');
      openAddVehicle();
      return;
    }
    renderVehicleOptions();
    $('#modal-reminder-title').textContent = 'Tambah Pengingat';
    $('#reminder-id').value = '';
    $('#reminder-vehicle').value = preselectVehicleId || state.vehicles[0].id;
    $('#reminder-category').value = 'Ganti Oli';
    $('#reminder-title').value = '';
    $('#reminder-due-date').value = addMonthsISO(todayISO(), 3);
    $('#reminder-due-km').value = '';
    $('#reminder-repeat-months').value = '';
    $('#reminder-repeat-km').value = '';
    $('#reminder-notes').value = '';
    openModal('modal-reminder');
  }

  function openEditReminder(id) {
    const r = state.reminders.find((x) => x.id === id);
    if (!r) return;
    renderVehicleOptions();
    $('#modal-reminder-title').textContent = 'Edit Pengingat';
    $('#reminder-id').value = r.id;
    $('#reminder-vehicle').value = r.vehicleId;
    $('#reminder-category').value = r.category;
    $('#reminder-title').value = r.title;
    $('#reminder-due-date').value = r.dueDate || '';
    $('#reminder-due-km').value = r.dueKm ?? '';
    $('#reminder-repeat-months').value = r.repeatMonths || '';
    $('#reminder-repeat-km').value = r.repeatKm || '';
    $('#reminder-notes').value = r.notes || '';
    openModal('modal-reminder');
  }

  function handleSaveReminder(e) {
    e.preventDefault();
    const dueDate = $('#reminder-due-date').value || null;
    const dueKmRaw = $('#reminder-due-km').value;
    const dueKm = dueKmRaw !== '' ? Number(dueKmRaw) : null;

    if (!dueDate && dueKm === null) {
      alert('Harap isi minimal Tanggal Jatuh Tempo atau Target Kilometer.');
      return;
    }

    const id = $('#reminder-id').value;
    const data = {
      id: id || uid('rem'),
      vehicleId: $('#reminder-vehicle').value,
      category: $('#reminder-category').value,
      title: $('#reminder-title').value.trim(),
      dueDate,
      dueKm,
      repeatMonths: Number($('#reminder-repeat-months').value || 0),
      repeatKm: Number($('#reminder-repeat-km').value || 0),
      notes: $('#reminder-notes').value.trim()
    };

    if (id) {
      const idx = state.reminders.findIndex((r) => r.id === id);
      if (idx !== -1) state.reminders[idx] = data;
      showToast('Pengingat diperbarui.');
    } else {
      state.reminders.push(data);
      showToast('Pengingat ditambahkan.');
    }

    saveState();
    closeModal('modal-reminder');
    renderAll();
  }

  function deleteReminder(id) {
    if (!confirm('Hapus pengingat ini?')) return;
    state.reminders = state.reminders.filter((r) => r.id !== id);
    saveState();
    renderAll();
    showToast('Pengingat dihapus.');
  }

  // ---------- Complete Reminder ----------
  function openCompleteModal(id) {
    const rem = state.reminders.find((r) => r.id === id);
    if (!rem) return;
    const veh = getVehicle(rem.vehicleId);

    $('#complete-reminder-id').value = rem.id;
    $('#complete-summary').textContent = `${rem.title} — ${veh ? veh.name : ''}`;
    $('#complete-date').value = todayISO();
    $('#complete-km').value = veh ? veh.odometer : 0;
    $('#complete-cost').value = '';
    $('#complete-notes').value = '';

    const nextBox = $('#complete-next-info');
    if (rem.repeatMonths > 0 || rem.repeatKm > 0) {
      const parts = [];
      if (rem.repeatMonths > 0) parts.push(`+${rem.repeatMonths} bulan`);
      if (rem.repeatKm > 0) parts.push(`+${formatNumber(rem.repeatKm)} km`);
      nextBox.textContent = `Pengingat ini berulang: jadwal berikutnya otomatis dibuat (${parts.join(' / ')}).`;
      nextBox.hidden = false;
    } else {
      nextBox.hidden = true;
    }

    openModal('modal-complete');
  }

  function handleCompleteReminder(e) {
    e.preventDefault();
    const id = $('#complete-reminder-id').value;
    const idx = state.reminders.findIndex((r) => r.id === id);
    if (idx === -1) return;

    const rem = state.reminders[idx];
    const veh = getVehicle(rem.vehicleId);
    const doneDate = $('#complete-date').value || todayISO();
    const doneKm = Number($('#complete-km').value || 0);
    const cost = Number($('#complete-cost').value || 0);
    const notes = $('#complete-notes').value.trim();

    if (veh && doneKm > Number(veh.odometer || 0)) {
      veh.odometer = doneKm;
    }

    state.history.push({
      id: uid('his'),
      vehicleId: rem.vehicleId,
      category: rem.category,
      title: rem.title,
      date: doneDate,
      odometer: doneKm,
      cost,
      notes
    });

    if (Number(rem.repeatMonths) > 0 || Number(rem.repeatKm) > 0) {
      const nextDate = Number(rem.repeatMonths) > 0 ? addMonthsISO(doneDate, rem.repeatMonths) : rem.dueDate;
      const nextKm = Number(rem.repeatKm) > 0 ? doneKm + Number(rem.repeatKm) : rem.dueKm;
      state.reminders[idx] = {
        ...rem,
        dueDate: nextDate,
        dueKm: nextKm
      };
      showToast('Servis dicatat & jadwal berikutnya dibuat!');
    } else {
      state.reminders.splice(idx, 1);
      showToast('Servis selesai & dicatat ke riwayat.');
    }

    saveState();
    closeModal('modal-complete');
    renderAll();
  }

  // ---------- Calendar (.ics) Export ----------
  function downloadICS(id) {
    const rem = state.reminders.find((r) => r.id === id);
    if (!rem || !rem.dueDate) return;
    const veh = getVehicle(rem.vehicleId);
    const dtStart = rem.dueDate.replace(/-/g, '');
    const dtEnd = addDaysISO(rem.dueDate, 1).replace(/-/g, '');
    const summary = `${rem.title}${veh ? ` (${veh.name})` : ''}`;
    const desc = [
      `Kategori: ${rem.category}`,
      rem.dueKm ? `Target KM: ${formatNumber(rem.dueKm)} km` : '',
      rem.notes ? `Catatan: ${rem.notes}` : ''
    ]
      .filter(Boolean)
      .join('\\n');

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ReminderKu//Kendaraan Pribadi//ID',
      'BEGIN:VEVENT',
      `UID:${rem.id}@reminderku`,
      `DTSTART;VALUE=DATE:${dtStart}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      'BEGIN:VALARM',
      'TRIGGER:-P1D',
      'ACTION:DISPLAY',
      `DESCRIPTION:Pengingat: ${summary}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rem.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File kalender (.ics) diunduh.');
  }

  // ---------- Fuel & CSV Export ----------
  function openAddFuel() {
    if (state.vehicles.length === 0) {
      showToast('Tambahkan kendaraan terlebih dahulu.');
      switchTab('vehicles');
      openAddVehicle();
      return;
    }
    renderVehicleOptions();
    const veh = getVehicle($('#fuel-vehicle').value) || state.vehicles[0];
    $('#fuel-vehicle').value = veh.id;
    $('#fuel-date').value = todayISO();
    $('#fuel-odometer').value = veh.odometer ?? 0;
    $('#fuel-liters').value = '';
    $('#fuel-cost').value = '';
    $('#fuel-type').value = '';
    $('#fuel-full-tank').checked = true;
    openModal('modal-fuel');
  }

  function handleSaveFuel(e) {
    e.preventDefault();
    const vehicleId = $('#fuel-vehicle').value;
    const veh = getVehicle(vehicleId);
    const odo = Number($('#fuel-odometer').value || 0);
    if (veh && odo > Number(veh.odometer || 0)) {
      veh.odometer = odo;
    }

    state.fuels.push({
      id: uid('fuel'),
      vehicleId,
      date: $('#fuel-date').value || todayISO(),
      odometer: odo,
      liters: Number($('#fuel-liters').value || 0),
      cost: Number($('#fuel-cost').value || 0),
      fuelType: $('#fuel-type').value.trim(),
      fullTank: $('#fuel-full-tank').checked
    });

    saveState();
    closeModal('modal-fuel');
    renderAll();
    showToast('Catatan BBM disimpan.');
  }

  function exportCSV() {
    const activeSub = $('.subtab-btn.active')?.dataset.subtab || 'service';
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    let rows = [];
    let filename = '';

    if (activeSub === 'fuel') {
      const effMap = computeFuelEfficiencyMap();
      rows.push(['Tanggal', 'Kendaraan', 'Jenis BBM', 'Odometer (km)', 'Liter', 'Biaya (Rp)', 'Full Tank', 'Konsumsi (km/L)']);
      state.fuels.forEach((f) => {
        const veh = getVehicle(f.vehicleId);
        rows.push([
          f.date,
          veh ? veh.name : '-',
          f.fuelType || 'BBM',
          f.odometer,
          f.liters,
          f.cost,
          f.fullTank ? 'Ya' : 'Tidak',
          effMap[f.id] ? effMap[f.id].toFixed(1) : ''
        ]);
      });
      filename = `catatan-bbm-${todayISO()}.csv`;
    } else {
      rows.push(['Tanggal', 'Kendaraan', 'Kategori', 'Judul Servis', 'Odometer (km)', 'Biaya (Rp)', 'Catatan']);
      state.history.forEach((h) => {
        const veh = getVehicle(h.vehicleId);
        rows.push([
          h.date,
          veh ? veh.name : '-',
          h.category,
          h.title,
          h.odometer,
          h.cost || 0,
          h.notes || ''
        ]);
      });
      filename = `riwayat-servis-${todayISO()}.csv`;
    }

    const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`File ${filename} berhasil diunduh.`);
  }

  // ---------- Backup Export / Import ----------
  function exportJSON() {
    const payload = {
      app: 'ReminderKu',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-reminder-kendaraan-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON berhasil diunduh.');
  }

  function importJSON(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const data = parsed.data || parsed;
        if (!Array.isArray(data.vehicles) || !Array.isArray(data.reminders)) {
          throw new Error('Format file tidak valid');
        }
        state = {
          vehicles: data.vehicles,
          reminders: data.reminders,
          history: Array.isArray(data.history) ? data.history : [],
          fuels: Array.isArray(data.fuels) ? data.fuels : []
        };
        saveState();
        renderAll();
        showToast('Data backup berhasil di-import!');
      } catch {
        alert('File backup tidak valid. Pastikan memilih file .json hasil export ReminderKu.');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Notifications ----------
  function updateNotifBadge() {
    const el = $('#notif-status-text');
    if (!('Notification' in window)) {
      el.textContent = 'Browser tidak mendukung notifikasi';
      return;
    }
    const perm = Notification.permission;
    if (perm === 'granted') {
      el.textContent = 'Status: Aktif';
      el.className = 'badge badge-success';
    } else if (perm === 'denied') {
      el.textContent = 'Status: Diblokir browser';
      el.className = 'badge badge-danger';
    } else {
      el.textContent = 'Status: Belum aktif';
      el.className = 'badge badge-neutral';
    }
  }

  function checkAndNotifyDue() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const urgent = state.reminders.filter((r) => {
      const ev = evaluateReminder(r);
      return ev.status === 'overdue' || ev.status === 'soon';
    });
    if (urgent.length > 0) {
      const first = urgent[0];
      const veh = getVehicle(first.vehicleId);
      new Notification(`ReminderKu: ${urgent.length} jadwal perlu perhatian`, {
        body: `${first.title}${veh ? ` (${veh.name})` : ''}`,
        icon: './icon.svg'
      });
    }
  }

  async function requestNotificationPermission() {
    if (!('Notification' in window)) {
      alert('Browser ini tidak mendukung Web Notification.');
      return;
    }
    const res = await Notification.requestPermission();
    updateNotifBadge();
    if (res === 'granted') {
      showToast('Notifikasi diaktifkan!');
      checkAndNotifyDue();
    } else {
      showToast('Izin notifikasi tidak diberikan.');
    }
  }

  // ---------- Event Listeners ----------
  function bindEvents() {
    // Navigation tabs
    $$('.nav-item, .nav-mobile-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Theme
    $('#btn-theme-toggle').addEventListener('click', toggleTheme);
    $('#btn-theme-toggle-mobile').addEventListener('click', toggleTheme);

    // Stat cards quick filter
    $$('.stat-card').forEach((card) => {
      card.addEventListener('click', () => {
        $('#filter-status').value = card.dataset.filterStatus;
        renderReminders();
      });
    });

    // Filters
    $('#filter-vehicle').addEventListener('change', renderReminders);
    $('#filter-status').addEventListener('change', renderReminders);
    $('#search-reminder').addEventListener('input', renderReminders);
    $('#filter-history-vehicle').addEventListener('change', () => {
      renderHistory();
      renderFuel();
    });
    $('#search-history').addEventListener('input', () => {
      renderHistory();
      renderFuel();
    });

    // Subtabs (Servis vs BBM)
    $$('.subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sub = btn.dataset.subtab;
        $$('.subtab-btn').forEach((b) => b.classList.toggle('active', b.dataset.subtab === sub));
        $$('.subpanel').forEach((p) => p.classList.toggle('active', p.id === `subpanel-${sub}`));
      });
    });

    // Primary add buttons
    $('#btn-add-vehicle').addEventListener('click', openAddVehicle);
    $('#btn-add-reminder').addEventListener('click', () => openAddReminder());
    $('#btn-add-fuel').addEventListener('click', openAddFuel);
    $('#btn-export-csv').addEventListener('click', exportCSV);

    // Forms
    $('#form-vehicle').addEventListener('submit', handleSaveVehicle);
    $('#form-reminder').addEventListener('submit', handleSaveReminder);
    $('#form-complete').addEventListener('submit', handleCompleteReminder);
    $('#form-odometer').addEventListener('submit', handleSaveOdometer);
    $('#form-fuel').addEventListener('submit', handleSaveFuel);
    $('#fuel-vehicle').addEventListener('change', (e) => {
      const veh = getVehicle(e.target.value);
      if (veh) $('#fuel-odometer').value = veh.odometer ?? 0;
    });

    // Smart category suggestions when adding a new reminder
    $('#reminder-category').addEventListener('change', (e) => {
      if ($('#reminder-id').value) return;
      const cat = e.target.value;
      const titleInput = $('#reminder-title');
      if (!titleInput.value.trim()) {
        const defaults = {
          'Ganti Oli': 'Ganti Oli Mesin',
          'Servis Rutin': 'Servis Rutin Berkala',
          'Pajak Tahunan (STNK)': 'Bayar Pajak STNK Tahunan',
          'Pajak 5 Tahunan / Plat': 'Perpanjang STNK & Ganti Plat 5 Tahunan',
          'Ban & Rem': 'Cek Tekanan / Kondisi Ban & Rem',
          'Aki / Kelistrikan': 'Cek Kondisi Aki',
          'Asuransi': 'Perpanjang Asuransi Kendaraan'
        };
        if (defaults[cat]) titleInput.value = defaults[cat];
      }
    });

    // Close modals
    $$('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.dataset.closeModal));
    });

    // Delegated card actions
    document.body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === 'complete-rem') openCompleteModal(id);
      else if (action === 'ics-rem') downloadICS(id);
      else if (action === 'edit-rem') openEditReminder(id);
      else if (action === 'delete-rem') deleteReminder(id);
      else if (action === 'update-odo') openUpdateOdometer(id);
      else if (action === 'add-rem-for-veh') openAddReminder(id);
      else if (action === 'edit-veh') openEditVehicle(id);
      else if (action === 'delete-veh') deleteVehicle(id);
      else if (action === 'delete-fuel') {
        if (confirm('Hapus catatan BBM ini?')) {
          state.fuels = state.fuels.filter((f) => f.id !== id);
          saveState();
          renderFuel();
          showToast('Catatan BBM dihapus.');
        }
      } else if (action === 'delete-his') {
        if (confirm('Hapus catatan riwayat ini?')) {
          state.history = state.history.filter((h) => h.id !== id);
          saveState();
          renderHistory();
          showToast('Riwayat dihapus.');
        }
      }
    });

    // Settings actions
    $('#btn-enable-notif').addEventListener('click', requestNotificationPermission);
    $('#btn-export-json').addEventListener('click', exportJSON);
    $('#input-import-json').addEventListener('change', (e) => {
      importJSON(e.target.files[0]);
      e.target.value = '';
    });

    $('#btn-load-sample').addEventListener('click', () => {
      if (!confirm('Muat ulang contoh data? Data saat ini akan diganti.')) return;
      state = createSampleData();
      saveState();
      renderAll();
      showToast('Contoh data dimuat.');
    });

    $('#btn-clear-all').addEventListener('click', () => {
      if (!confirm('Yakin ingin menghapus SEMUA data kendaraan, pengingat, dan riwayat?')) return;
      state = { vehicles: [], reminders: [], history: [], fuels: [] };
      saveState();
      renderAll();
      showToast('Semua data dihapus.');
    });

    // PWA Install prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $('#btn-install-pwa').hidden = false;
    });

    $('#btn-install-pwa').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      $('#btn-install-pwa').hidden = true;
    });
  }

  // ---------- Init ----------
  function init() {
    const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(savedTheme);
    bindEvents();
    renderAll();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  init();
})();
