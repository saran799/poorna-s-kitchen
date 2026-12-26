/* ===========================================================
   POORNA'S KITCHEN — STAFF CONSOLE
   Vanilla JS + Supabase
   Staff loyalty and customer management console.
   =========================================================== */

/* =========================================================
SUPABASE
========================================================= */

const SUPABASE_URL = "https://trxuyqccimnnirufevzv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ux2lZisv6zkZ3RVDPv6M6A_wiCdJg7-';

const authStorageAdapter = {
  getItem: function (key) {
    try {
      return window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
    } catch (_) {
      return null;
    }
  },
  setItem: function (key, value) {
    try {
      var rememberEl = document.getElementById('login-remember');
      var remember = rememberEl ? rememberEl.checked : true;
      if (remember) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch (_) { }
  },
  removeItem: function (key) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch (_) { }
  }
};

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: authStorageAdapter
    }
  }
);

(function () {
  'use strict';

  /* -------------------------------------------------------
     1. CONSTANTS & SETTINGS
  ------------------------------------------------------- */
  var DEFAULT_CYCLE_LENGTH = 5;
  var DEFAULT_DISCOUNT_PCT = 10;
  var PAGE_SIZE = 50;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var IST_OFFSET_MS = 330 * 60 * 1000;

  function getISTParts(date) {
    var shifted = new Date((date ? date.getTime() : Date.now()) + IST_OFFSET_MS);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth(),
      day: shifted.getUTCDate()
    };
  }

  function getToday() {
    var p = getISTParts();
    return new Date(p.year, p.month, p.day);
  }

  function istDayStartISO(year, month, day) {
    return year + '-' + pad(month + 1, 2) + '-' + pad(day, 2) + 'T00:00:00+05:30';
  }

  function formatStaffRole(role) {
    if (role === 'owner') return 'Owner';
    if (role === 'manager') return 'Manager';
    return 'Counter staff';
  }

  var appSettings = {
    id: null,
    loaded: false,
    supported: false,
    cycleLength: DEFAULT_CYCLE_LENGTH,
    defaultDiscountPct: DEFAULT_DISCOUNT_PCT,
    maxDiscountPct: 100,
    loyaltyEnabled: true,
    businessName: "Poorna's Kitchen"
  };

  function getCycleLength() {
    return appSettings.cycleLength || DEFAULT_CYCLE_LENGTH;
  }
  function getDefaultDiscount() {
    return typeof appSettings.defaultDiscountPct === 'number' ? appSettings.defaultDiscountPct : DEFAULT_DISCOUNT_PCT;
  }
  function getMaxDiscount() {
    return typeof appSettings.maxDiscountPct === 'number' ? appSettings.maxDiscountPct : 100;
  }

  function mapCustomerRow(row) {
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      createdAt: row.created_at ? new Date(row.created_at) : null,
      lastVisit: row.last_visit_at ? new Date(row.last_visit_at) : null,
      lifetimeVisits: row.lifetime_visits,
      cycleVisits: row.current_cycle_visits,
      rewardsEarned: row.rewards_earned,
      status: row.is_active ? 'active' : 'archived',
      whatsappOptIn: row.whatsapp_opt_in === true,
      whatsappOptedInAt: row.whatsapp_opted_in_at || null,
      whatsappOptedOutAt: row.whatsapp_opted_out_at || null,
      whatsappOptInSource: row.whatsapp_opt_in_source || null
    };
  }

  function mapVisitRow(row) {
    var visitDate = row.visit_at ? new Date(row.visit_at) : new Date();
    return {
      id: row.id,
      customerId: row.customer_id,
      date: visitDate,
      time: visitDate.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
      visitNumber: row.visit_number,
      cycleNumber: row.cycle_number,
      cyclePosition: row.cycle_position
    };
  }

  function mapRewardRow(row) {
    return {
      id: row.id,
      customerId: row.customer_id,
      visitId: row.visit_id,
      bill: Number(row.bill_amount),
      pct: Number(row.discount_percentage),
      discount: Number(row.discount_amount),
      final: Number(row.final_amount),
      date: row.created_at ? new Date(row.created_at) : new Date(),
      status: row.status
    };
  }

  async function loadLoyaltySettings(expectedGen) {
    try {
      const { data, error } = await supabaseClient
        .from('loyalty_settings')
        .select('id, business_name, cycle_length, default_discount_pct, max_discount_pct, loyalty_enabled')
        .limit(1)
        .maybeSingle();

      if (expectedGen !== undefined && expectedGen !== authGeneration) return;

      if (error) {
        var code = String(error.code || '');
        var msg = String(error.message || '').toLowerCase();
        if (code === '42P01' || code === 'PGRST205' || msg.indexOf('does not exist') > -1 || msg.indexOf('could not find') > -1) {
          appSettings.supported = false;
          appSettings.loaded = true;
          return;
        }
        console.error('Unable to load loyalty settings:', error.code || error.message);
        appSettings.supported = false;
        appSettings.loaded = true;
        return;
      }

      appSettings.supported = true;
      appSettings.loaded = true;
      if (data) {
        appSettings.id = data.id;
        appSettings.businessName = data.business_name || "Poorna's Kitchen";
        appSettings.cycleLength = Number(data.cycle_length) || DEFAULT_CYCLE_LENGTH;
        appSettings.defaultDiscountPct = data.default_discount_pct != null ? Number(data.default_discount_pct) : DEFAULT_DISCOUNT_PCT;
        appSettings.maxDiscountPct = data.max_discount_pct != null ? Number(data.max_discount_pct) : 100;
        appSettings.loyaltyEnabled = data.loyalty_enabled !== false;
      }
    } catch (err) {
      appSettings.supported = false;
      appSettings.loaded = true;
    }
  }

  async function loadDashboardSummary(expectedGen) {
    var p = getISTParts();
    var todayIso = istDayStartISO(p.year, p.month, p.day);
    var monthIso = istDayStartISO(p.year, p.month, 1);

    try {
      const rpcRes = await supabaseClient.rpc('get_dashboard_summary', {
        p_today_start: todayIso,
        p_month_start: monthIso
      });
      if (expectedGen !== undefined && expectedGen !== authGeneration) return;
      if (!rpcRes.error && rpcRes.data) {
        var d = rpcRes.data;
        state.dashboard = {
          visitsToday: Number(d.visits_today || 0),
          visitsMonth: Number(d.visits_month || 0),
          activeCustomers: Number(d.active_customers || 0),
          rewardsCount: Number(d.rewards_count || 0),
          totalDiscount: Number(d.total_discount || 0),
          nearCustomers: Array.isArray(d.near_customers) ? d.near_customers.map(mapCustomerRow) : []
        };
        return;
      }
    } catch (_) {
      // Fallback to paginated queries if get_dashboard_summary RPC is not yet deployed
    }

    const [
      todayVisitsRes,
      monthVisitsRes,
      activeCustRes,
      nearCustRes
    ] = await Promise.all([
      supabaseClient
        .from('visits')
        .select('id', { count: 'exact', head: true })
        .gte('visit_at', todayIso),
      supabaseClient
        .from('visits')
        .select('id', { count: 'exact', head: true })
        .gte('visit_at', monthIso),
      supabaseClient
        .from('customers')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true),
      supabaseClient
        .from('customers')
        .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active')
        .eq('is_active', true)
        .gte('current_cycle_visits', Math.max(1, getCycleLength() - 1))
        .order('current_cycle_visits', { ascending: false })
        .limit(4)
    ]);

    if (expectedGen !== undefined && expectedGen !== authGeneration) return;

    var totalDiscount = 0;
    var rewardsCount = 0;
    var offset = 0;
    var chunkSize = 1000;
    while (true) {
      const chunkRes = await supabaseClient
        .from('rewards')
        .select('discount_amount')
        .eq('status', 'completed')
        .range(offset, offset + chunkSize - 1);

      if (expectedGen !== undefined && expectedGen !== authGeneration) return;
      if (chunkRes.error || !chunkRes.data || !chunkRes.data.length) break;

      rewardsCount += chunkRes.data.length;
      totalDiscount += chunkRes.data.reduce(function (s, r) { return s + Number(r.discount_amount || 0); }, 0);
      if (chunkRes.data.length < chunkSize) break;
      offset += chunkSize;
    }

    state.dashboard = {
      visitsToday: todayVisitsRes.count || 0,
      visitsMonth: monthVisitsRes.count || 0,
      activeCustomers: activeCustRes.count || 0,
      rewardsCount: rewardsCount,
      totalDiscount: totalDiscount,
      nearCustomers: (!nearCustRes.error && nearCustRes.data) ? nearCustRes.data.map(mapCustomerRow) : []
    };
  }

  async function ensureCustomersCached(customerIds) {
    var missing = [];
    customerIds.forEach(function (id) {
      if (id && !byId(id) && missing.indexOf(id) === -1) missing.push(id);
    });
    if (!missing.length) return;

    const { data, error } = await supabaseClient
      .from('customers')
      .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active')
      .in('id', missing);

    if (!error && data) {
      data.forEach(function (row) {
        if (!byId(row.id)) state.customers.push(mapCustomerRow(row));
      });
    }
  }

  async function loadAppData(expectedGen) {
    try {
      await loadLoyaltySettings(expectedGen);
      if (expectedGen !== undefined && expectedGen !== authGeneration) return false;

      const [
        customersResult,
        visitsResult,
        rewardsResult
      ] = await Promise.all([
        supabaseClient
          .from('customers')
          .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active', { count: 'exact' })
          .eq('is_active', true)
          .order('last_visit_at', { ascending: false })
          .range(0, PAGE_SIZE - 1),

        supabaseClient
          .from('visits')
          .select('id, customer_id, visit_at, visit_number, cycle_number, cycle_position', { count: 'exact' })
          .order('visit_at', { ascending: false })
          .range(0, PAGE_SIZE - 1),

        supabaseClient
          .from('rewards')
          .select('id, customer_id, visit_id, bill_amount, discount_percentage, discount_amount, final_amount, created_at, status', { count: 'exact' })
          .order('created_at', { ascending: false })
          .range(0, PAGE_SIZE - 1)
      ]);

      if (customersResult.error) throw customersResult.error;
      if (visitsResult.error) throw visitsResult.error;
      if (rewardsResult.error) throw rewardsResult.error;
      if (expectedGen !== undefined && expectedGen !== authGeneration) return false;

      state.customers = customersResult.data.map(mapCustomerRow);
      state.visits = visitsResult.data.map(mapVisitRow);
      state.rewards = rewardsResult.data.map(mapRewardRow);
      state.pagination = {
        customersTotal: customersResult.count != null ? customersResult.count : state.customers.length,
        visitsTotal: visitsResult.count != null ? visitsResult.count : state.visits.length,
        rewardsTotal: rewardsResult.count != null ? rewardsResult.count : state.rewards.length
      };

      var neededIds = state.visits.map(function (v) { return v.customerId; })
        .concat(state.rewards.map(function (r) { return r.customerId; }));
      await ensureCustomersCached(neededIds);
      await loadDashboardSummary(expectedGen);

      if (expectedGen !== undefined && expectedGen !== authGeneration) return false;

      return true;

    } catch (err) {
      console.error('Unable to load app data from Supabase:', err && err.message ? err.message : err);
      toast('Unable to load loyalty data. Please refresh and try again.', 'error');
      return false;
    }
  }

  /* -------------------------------------------------------
     2. APPLICATION STATE
  ------------------------------------------------------- */
  var state = {
    customers: [],
    visits: [],
    rewards: [],
    pagination: { customersTotal: 0, visitsTotal: 0, rewardsTotal: 0 },
    dashboard: null
  };


  /* -------------------------------------------------------
     3. SMALL HELPERS
  ------------------------------------------------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function esc(str) {
    return String(str).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function fmtDate(d) {
    if (!d) return '\u2014';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }
  function sameDay(a, b) { return a.toDateString() === b.toDateString(); }
  function isoDay(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1, 2) + '-' + pad(d.getDate(), 2); }
  function rupees(n) { return '\u20B9' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function initials(name) {
    var p = name.trim().split(/\s+/);
    return ((p[0] || '')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function byId(id) { return state.customers.filter(function (c) { return c.id === id; })[0]; }
  function activeCustomers() { return state.customers.filter(function (c) { return c.status === 'active'; }); }

  function upsertCustomerCache(c) {
    if (!c || !c.id) return c;
    var existing = byId(c.id);
    if (existing) {
      Object.assign(existing, c);
      return existing;
    }
    state.customers.push(c);
    return c;
  }

  async function findCustomerById(id) {
    const { data, error } = await supabaseClient
      .from('customers')
      .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active, whatsapp_opt_in, whatsapp_opted_in_at, whatsapp_opted_out_at, whatsapp_opt_in_source')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('Customer lookup by ID failed:', error.code || error.message);
      throw error;
    }
    return data ? upsertCustomerCache(mapCustomerRow(data)) : null;
  }

  async function findCustomerByPhone(phone) {
    const { data, error } = await supabaseClient
      .from('customers')
      .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active, whatsapp_opt_in, whatsapp_opted_in_at, whatsapp_opted_out_at, whatsapp_opt_in_source')
      .eq('phone', phone)
      .maybeSingle();
    if (error) {
      console.error('Customer lookup failed:', error.code || error.message);
      throw error;
    }
    return data ? upsertCustomerCache(mapCustomerRow(data)) : null;
  }

  async function saveWhatsAppConsent(customerId, optedIn, source) {
    var payload = optedIn
      ? {
          whatsapp_opt_in: true,
          whatsapp_opted_in_at: new Date().toISOString(),
          whatsapp_opted_out_at: null,
          whatsapp_opt_in_source: source || 'website_staff'
        }
      : {
          whatsapp_opt_in: false,
          whatsapp_opted_out_at: new Date().toISOString()
        };

    const { data: consentRow, error: consentError } = await supabaseClient
      .from('customers')
      .update(payload)
      .eq('id', customerId)
      .select('id, whatsapp_opt_in, whatsapp_opted_in_at, whatsapp_opted_out_at, whatsapp_opt_in_source')
      .maybeSingle();

    if (consentError) {
      console.error('WhatsApp consent update failed:', {
        customerId: customerId,
        code: consentError.code,
        message: consentError.message,
        details: consentError.details,
        hint: consentError.hint
      });
      toast('Could not update WhatsApp consent.', 'error');
      return null;
    }
    if (!consentRow) {
      console.error('WhatsApp consent update affected 0 rows (possible RLS or permission restriction):', {
        customerId: customerId,
        payload: payload
      });
      toast('WhatsApp consent update was blocked by permissions.', 'error');
      return null;
    }
    var cached = byId(customerId);
    if (cached) {
      cached.whatsappOptIn = consentRow.whatsapp_opt_in === true;
      cached.whatsappOptedInAt = consentRow.whatsapp_opted_in_at || null;
      cached.whatsappOptedOutAt = consentRow.whatsapp_opted_out_at || null;
      cached.whatsappOptInSource = consentRow.whatsapp_opt_in_source || null;
    }
    return consentRow;
  }
  function relativeDay(d) {
    if (!d) return '\u2014';
    var today = getToday();
    if (sameDay(d, today)) return 'Today';
    if (sameDay(d, new Date(today.getTime() - 86400000))) return 'Yesterday';
    return fmtDate(d);
  }

  /* -------------------------------------------------------
     4. VALIDATION
  ------------------------------------------------------- */
  var PHONE_RE = /^[6-9]\d{9}$/;
  function validPhone(v) { return PHONE_RE.test(String(v).trim()); }
  function validName(v) { return String(v).trim().length >= 2; }

  function setFieldError(input, errEl, message) {
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      errEl.textContent = message;
      errEl.hidden = false;
    } else {
      input.removeAttribute('aria-invalid');
      errEl.hidden = true;
      errEl.textContent = '';
    }
  }

  /* -------------------------------------------------------
     5. TOASTS
  ------------------------------------------------------- */
  function toast(message, kind) {
    kind = kind || 'success';
    var icon = kind === 'error' ? 'i-alert' : (kind === 'info' ? 'i-alert' : 'i-check');
    var el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = '<svg class="ico"><use href="#' + icon + '"></use></svg><span>' + esc(message) + '</span>';
    $('#toasts').appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s'; el.style.opacity = '0';
      setTimeout(function () { el.remove(); }, 260);
    }, 3200);
  }

  /* -------------------------------------------------------
     6. MODAL MANAGER — exactly one modal, ever
  ------------------------------------------------------- */
  var lastFocus = null;
  function openModal(html, opts) {
    opts = opts || {};
    closeModal(true);                       // guarantees no stacking
    lastFocus = document.activeElement;
    var modal = $('#modal');
    modal.className = 'modal' + (opts.wide ? ' wide' : '');
    modal.innerHTML = html;
    $('#modal-layer').hidden = false;
    document.body.style.overflow = 'hidden';
    var focusTarget = modal.querySelector('[data-autofocus]') || modal.querySelector('button, input');
    if (focusTarget) focusTarget.focus();
    if (opts.onOpen) opts.onOpen(modal);
  }
  function closeModal(silent) {
    var layer = $('#modal-layer');
    if (layer.hidden) return;
    layer.hidden = true;
    $('#modal').innerHTML = '';
    document.body.style.overflow = '';
    if (!silent && lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  function modalOpen() { return !$('#modal-layer').hidden; }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modalOpen()) { closeModal(); }
    if (e.key === 'Tab' && modalOpen()) {
      var f = $$('button, input, select, [tabindex]:not([tabindex="-1"])', $('#modal'))
        .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener('click', function (e) {
    if (e.target.hasAttribute && e.target.hasAttribute('data-modal-dismiss')) closeModal();
  });

  /* -------------------------------------------------------
     7. ROUTER — one screen visible at a time + history sync
  ------------------------------------------------------- */
  var TITLES = {
    dashboard: 'Dashboard', search: 'Find customer', profile: 'Customer',
    'add-customer': 'Add customer', customers: 'Customers', visits: 'Visit history',
    rewards: 'Rewards', reports: 'Reports', settings: 'Settings'
  };
  var current = 'dashboard';
  var currentCustomerId = null;

  function parseRouteFromHash() {
    var raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
    if (!raw || raw === 'login') return { screen: 'dashboard', arg: null };
    if (raw.indexOf('profile/') === 0) {
      var cid = decodeURIComponent(raw.slice('profile/'.length)).trim();
      return cid ? { screen: 'profile', arg: cid } : { screen: 'customers', arg: null };
    }
    if (Object.prototype.hasOwnProperty.call(TITLES, raw) && raw !== 'profile') {
      return { screen: raw, arg: null };
    }
    return { screen: 'dashboard', arg: null };
  }

  function buildHash(name, arg) {
    if (name === 'profile' && arg) {
      return '#profile/' + encodeURIComponent(arg);
    }
    return '#' + name;
  }

  function navigate(name, arg, opts) {
    opts = opts || {};

    if (!window.currentStaff) {
      showLoginScreen();
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(TITLES, name)) {
      name = 'dashboard';
      arg = null;
    }

    if (name === 'profile') {
      if (arg) {
        currentCustomerId = arg;
      } else if (!currentCustomerId) {
        name = 'customers';
      }
    }

    closeModal(true);
    current = name;
    $$('.screen').forEach(function (s) { s.hidden = true; });
    var el = $('#screen-' + name);
    if (el) el.hidden = false;
    $$('.sb-link').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-goto') === name);
    });
    $('#topbar-title').textContent = TITLES[name] || '';
    closeNav();
    window.scrollTo(0, 0);

    var targetHash = buildHash(name, name === 'profile' ? currentCustomerId : null);
    var historyState = { screen: name, arg: name === 'profile' ? currentCustomerId : null };
    if (!opts.fromPopState) {
      if (opts.replace) {
        history.replaceState(historyState, '', targetHash);
      } else if (window.location.hash !== targetHash) {
        history.pushState(historyState, '', targetHash);
      }
    }

    if (name === 'dashboard') renderDashboard();
    if (name === 'customers') renderCustomers();
    if (name === 'visits') renderVisits();
    if (name === 'rewards') renderRewards();
    if (name === 'reports') renderReports();
    if (name === 'settings') renderSettings();
    if (name === 'profile') renderProfile();
    if (name === 'search') resetSearch();
    if (name === 'add-customer') resetAddCustomer();
  }

  window.addEventListener('popstate', function (e) {
    if (!window.currentStaff) {
      showLoginScreen();
      if (window.location.hash !== '#login') {
        history.replaceState({ screen: 'login' }, '', '#login');
      }
      return;
    }

    var raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
    if (raw === 'login' || (e.state && e.state.screen === 'login')) {
      history.replaceState({ screen: 'dashboard', arg: null }, '', '#dashboard');
      navigate('dashboard', null, { fromPopState: true });
      return;
    }

    var route = (e.state && e.state.screen && Object.prototype.hasOwnProperty.call(TITLES, e.state.screen))
      ? { screen: e.state.screen, arg: e.state.arg || null }
      : parseRouteFromHash();

    navigate(route.screen, route.arg, { fromPopState: true });
  });

  function openNav() { $('#app').classList.add('nav-open'); $('#sb-scrim').hidden = false; }
  function closeNav() { $('#app').classList.remove('nav-open'); $('#sb-scrim').hidden = true; }

  /* -------------------------------------------------------
     8. SHARED RENDER PIECES
  ------------------------------------------------------- */
  function dotsHTML(count, large) {
    var cycleLen = getCycleLength();
    var out = '<div class="dots' + (large ? ' dots-lg' : '') + '">';
    for (var i = 1; i <= cycleLen; i++) {
      var on = i <= count;
      var cls = on ? (count >= cycleLen ? 'dot ready' : 'dot on') : 'dot';
      out += '<span class="' + cls + '" data-slot="' + i + '">' +
        (large && on ? '<svg class="ico"><use href="#i-check"></use></svg>' : '') + '</span>';
    }
    return out + '</div>';
  }
  function loyaltyHTML(c) {
    var cycleLen = getCycleLength();
    return '<div class="loyalty">' + dotsHTML(c.cycleVisits) +
      '<span class="loyalty-count">' + c.cycleVisits + ' / ' + cycleLen + '</span></div>';
  }
  function emptyHTML(icon, title, body, ctaLabel, ctaGoto) {
    return '<div class="empty"><svg class="ico"><use href="#' + icon + '"></use></svg>' +
      '<h3>' + esc(title) + '</h3><p>' + esc(body) + '</p>' +
      (ctaLabel ? '<button class="btn btn-primary" data-goto="' + ctaGoto + '">' + esc(ctaLabel) + '</button>' : '') +
      '</div>';
  }
  function loadingHTML(rows) {
    var out = '<div class="skeleton loading-rows">';
    for (var i = 0; i < (rows || 4); i++) out += '<div class="sk-line"></div>';
    return out + '</div>';
  }

  /* -------------------------------------------------------
     9. DASHBOARD
  ------------------------------------------------------- */
  function renderDashboard() {
    var today = getToday();
    var cycleLen = getCycleLength();
    $('#dash-date').textContent = fmtDate(today);

    var dash = state.dashboard;
    var todays = dash ? dash.visitsToday : state.visits.filter(function (v) { return sameDay(v.date, today); }).length;
    var monthly = dash ? dash.visitsMonth : state.visits.filter(function (v) {
      return v.date.getMonth() === today.getMonth() && v.date.getFullYear() === today.getFullYear();
    }).length;
    var activeCount = dash ? dash.activeCustomers : activeCustomers().length;
    var rewardCount = dash ? dash.rewardsCount : state.rewards.filter(function (r) { return r.status === 'completed'; }).length;
    var given = dash ? dash.totalDiscount : state.rewards.filter(function (r) { return r.status === 'completed'; })
      .reduce(function (s, r) { return s + r.discount; }, 0);

    $('#dash-metrics').innerHTML = [
      metric('Visits today', todays, 'Stamps given at the counter', true),
      metric('Active customers', activeCount, 'On the loyalty programme'),
      metric('Rewards given', rewardCount, rupees(given) + ' discounted in total'),
      metric('Visits this month', monthly, MONTHS[today.getMonth()] + ' ' + today.getFullYear())
    ].join('');

    var recent = state.visits.filter(function (v) {
      var c = byId(v.customerId);
      return c && c.status === 'active';
    }).slice(0, 6);
    $('#dash-recent').innerHTML = recent.length ? '<div class="rows">' + recent.map(function (v) {
      var c = byId(v.customerId);
      if (!c) return '';
      return '<button class="row linkish" data-open-customer="' + c.id + '">' +
        '<span class="avatar">' + esc(initials(c.name)) + '</span>' +
        '<span class="row-main"><strong>' + esc(c.name) + '</strong><span>Visit ' + v.visitNumber + ' \u00B7 ' + esc(c.phone) + '</span></span>' +
        '<span class="row-meta">' + relativeDay(v.date) + ', ' + v.time + '</span></button>';
    }).join('') + '</div>'
      : emptyHTML('i-history', 'No visits yet today', 'Visits appear here as soon as you record them at the counter.');

    var near = (dash && dash.nearCustomers) ? dash.nearCustomers : activeCustomers()
      .filter(function (c) { return c.cycleVisits >= cycleLen - 1; })
      .sort(function (a, b) { return b.cycleVisits - a.cycleVisits; }).slice(0, 4);
    $('#dash-near').innerHTML = near.length
      ? '<h3>Close to a reward</h3>' + near.map(function (c) {
        return '<div class="near-item"><span>' + esc(c.name) + '</span>' +
          '<span class="loyalty-count">' + c.cycleVisits + ' / ' + cycleLen + '</span></div>';
      }).join('')
      : '<h3>Close to a reward</h3><div class="near-item"><span>Nobody is close to a reward right now.</span></div>';
  }
  function metric(label, value, foot, accent) {
    return '<div class="metric' + (accent ? ' is-accent' : '') + '">' +
      '<p class="metric-label">' + esc(label) + '</p>' +
      '<p class="metric-value">' + value + '</p>' +
      '<p class="metric-foot">' + esc(foot) + '</p></div>';
  }

  /* -------------------------------------------------------
     10. SEARCH
  ------------------------------------------------------- */
  function resetSearch() {
    $('#search-phone').value = '';
    setFieldError($('#search-phone'), $('#search-err'), '');
    $('#search-result').innerHTML = '';
  }

  var searchBusy = false;
  async function runSearch() {
    if (searchBusy) return;
    var input = $('#search-phone');
    var phone = input.value.trim();
    if (!validPhone(phone)) {
      setFieldError(input, $('#search-err'), 'Enter a valid 10-digit mobile number.');
      $('#search-result').innerHTML = '';
      input.focus();
      return;
    }
    setFieldError(input, $('#search-err'), '');
    $('#search-result').innerHTML = loadingHTML(3);

    var submitBtn = $('#search-form button[type="submit"]');
    searchBusy = true;
    if (submitBtn) submitBtn.disabled = true;

    try {
      var c = await findCustomerByPhone(phone);
      if (c && c.status === 'archived') {
        $('#search-result').innerHTML =
          '<div class="result-card">' +
          '<div class="profile-id">' +
          '<span class="avatar-xl">' + esc(initials(c.name)) + '</span>' +
          '<div>' +
          '<p class="profile-name" style="font-size:24px">' + esc(c.name) + '</p>' +
          '<p class="profile-phone">' + esc(c.phone) + '</p>' +
          '</div>' +
          '</div>' +
          '<div class="notice notice-warn">' +
          '<svg class="ico"><use href="#i-alert"></use></svg>' +
          '<div>' +
          '<strong>Archived customer</strong>' +
          '<p>This customer was deleted from the active loyalty list. Their previous loyalty history is still preserved.</p>' +
          '<div class="notice-actions">' +
          '<button class="btn btn-primary btn-sm" data-restore-customer="' + c.id + '">Restore customer</button>' +
          '</div>' +
          '</div>' +
          '</div>' +
          '</div>';
      } else if (c) {
        var waStatusText = c.whatsappOptIn
          ? 'WhatsApp updates: Opted in'
          : (c.whatsappOptedOutAt ? 'WhatsApp updates: Withdrawn' : 'WhatsApp updates: Not opted in');
        $('#search-result').innerHTML =
          '<div class="result-card">' +
          '<div class="profile-id"><span class="avatar-xl">' + esc(initials(c.name)) + '</span>' +
          '<div><p class="profile-name" style="font-size:24px">' + esc(c.name) + '</p>' +
          '<p class="profile-phone">' + esc(c.phone) + '</p></div></div>' +
          loyaltyHTML(c) +
          '<p class="metric-foot">Lifetime visits ' + c.lifetimeVisits + ' \u00B7 Rewards ' + c.rewardsEarned +
          ' \u00B7 Last visit ' + relativeDay(c.lastVisit) + '</p>' +
          '<div class="field" style="margin-top:14px">' +
          '<p class="field-hint" id="search-wa-status" style="margin:0 0 8px">' + waStatusText + '</p>' +
          '<label class="consent-check" for="search-whatsapp-opt-in">' +
          '<input id="search-whatsapp-opt-in" type="checkbox" data-wa-customer-id="' + c.id + '"' + (c.whatsappOptIn ? ' checked' : '') + '>' +
          '<span>I agree to receive visit updates and loyalty reward notifications from Poorna\'s Kitchen on WhatsApp.</span>' +
          '</label>' +
          '</div>' +
          '<div class="form-actions" style="margin-top:16px">' +
          '<button class="btn btn-primary" data-open-customer="' + c.id + '">Open customer</button>' +
          '<button class="btn btn-quiet" data-add-visit="' + c.id + '">Add visit</button>' +
          '</div></div>';
      } else {
        $('#search-result').innerHTML =
          '<div class="notice notice-warn"><svg class="ico"><use href="#i-alert"></use></svg><div>' +
          '<strong>No customer with that number</strong>' +
          '<p>' + esc(phone) + ' is not on the loyalty programme yet. Create the record and give them a card.</p>' +
          '<div class="notice-actions">' +
          '<button class="btn btn-primary btn-sm" data-new-with="' + esc(phone) + '">Add new customer</button>' +
          '<button class="btn btn-quiet btn-sm" data-goto="search">Search again</button>' +
          '</div></div></div>';
      }
    } catch (err) {
      $('#search-result').innerHTML =
        '<div class="notice notice-error"><svg class="ico"><use href="#i-alert"></use></svg><div>' +
        '<strong>Search failed</strong>' +
        '<p>Unable to look up that phone number. Check your connection and try again.</p>' +
        '</div></div>';
    } finally {
      searchBusy = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  /* -------------------------------------------------------
     11. ADD CUSTOMER + NAME AUTOCOMPLETE
  ------------------------------------------------------- */
  var suggestTimer = null;
  var suggestSeq = 0;
  var suggestItems = [];
  var suggestIndex = -1;
  var addBusy = false;

  function hideNameSuggestions() {
    var box = $('#add-name-suggest');
    var input = $('#add-name');
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
    }
    if (input) {
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    suggestItems = [];
    suggestIndex = -1;
  }

  function renderNameSuggestions(items, stateMsg) {
    var box = $('#add-name-suggest');
    var input = $('#add-name');
    if (!box || !input) return;

    if (stateMsg) {
      suggestItems = [];
      suggestIndex = -1;
      box.innerHTML = '<div class="suggest-state">' + esc(stateMsg) + '</div>';
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      return;
    }

    if (!items.length) {
      suggestItems = [];
      suggestIndex = -1;
      box.innerHTML = '<div class="suggest-state">No matching customers found.</div>';
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      return;
    }

    suggestItems = items;
    suggestIndex = -1;
    box.innerHTML = items.map(function (c, idx) {
      var tag = c.status === 'archived'
        ? 'Archived'
        : (c.cycleVisits + ' / ' + getCycleLength());
      return '<button type="button" class="suggest-item" role="option" id="suggest-opt-' + idx + '" data-suggest-idx="' + idx + '" aria-selected="false">' +
        '<span><strong>' + esc(c.name) + '</strong><span class="suggest-meta">' + esc(c.phone) + '</span></span>' +
        '<span class="suggest-meta">' + esc(tag) + '</span>' +
        '</button>';
    }).join('');
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function selectNameSuggestion(c) {
    if (!c) return;
    upsertCustomerCache(c);
    hideNameSuggestions();

    if (c.status === 'archived') {
      $('#add-name').value = c.name;
      $('#add-phone').value = c.phone;
      var dup = $('#dup-notice');
      dup.hidden = false;
      dup.innerHTML =
        '<div class="notice notice-warn">' +
        '<svg class="ico"><use href="#i-alert"></use></svg>' +
        '<div>' +
        '<strong>Archived customer found</strong>' +
        '<p>' + esc(c.phone) + ' belongs to the archived customer <strong>' + esc(c.name) + '</strong>. Restore their existing loyalty record instead of creating a duplicate.</p>' +
        '<div class="notice-actions">' +
        '<button class="btn btn-primary btn-sm" data-restore-customer="' + c.id + '">Restore customer</button>' +
        '</div>' +
        '</div>' +
        '</div>';
      return;
    }

    toast('Opened existing customer ' + c.name + '.', 'info');
    navigate('profile', c.id);
  }

  async function fetchNameSuggestions(rawQuery) {
    var q = rawQuery.trim();
    if (q.length < 2) {
      hideNameSuggestions();
      return;
    }

    var mySeq = ++suggestSeq;
    renderNameSuggestions([], 'Searching…');

    try {
      var safeQ = q.replace(/[%_\\]/g, '\\$&');
      const { data, error } = await supabaseClient
        .from('customers')
        .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active')
        .ilike('name', '%' + safeQ + '%')
        .order('name', { ascending: true })
        .limit(8);

      if (mySeq !== suggestSeq) return;

      if (error) {
        renderNameSuggestions([], 'Unable to search customers right now.');
        return;
      }

      var mapped = (data || []).map(mapCustomerRow);
      renderNameSuggestions(mapped, null);
    } catch (err) {
      if (mySeq !== suggestSeq) return;
      renderNameSuggestions([], 'Network error while searching.');
    }
  }

  function resetAddCustomer(prefillPhone) {
    clearTimeout(suggestTimer);
    suggestSeq++;
    hideNameSuggestions();
    $('#add-name').value = '';
    $('#add-phone').value = prefillPhone || '';
    var waEl = $('#add-whatsapp-opt-in');
    if (waEl) waEl.checked = false;
    setFieldError($('#add-name'), $('#add-name-err'), '');
    setFieldError($('#add-phone'), $('#add-phone-err'), '');
    $('#dup-notice').hidden = true;
    $('#dup-notice').innerHTML = '';
    $('#add-success').hidden = true;
    $('#add-success').innerHTML = '';
    $('#add-form').hidden = false;
  }

  async function submitAddCustomer() {
    if (addBusy) return;

    var nameEl = $('#add-name');
    var phoneEl = $('#add-phone');
    var waOptInEl = $('#add-whatsapp-opt-in');
    var submitBtn = $('#add-submit');

    var name = nameEl.value.trim();
    var phone = phoneEl.value.trim();
    var whatsappOptIn = Boolean(waOptInEl && waOptInEl.checked);

    var ok = true;

    if (!validName(name)) {
      setFieldError(nameEl, $('#add-name-err'), 'Enter the customer’s name.');
      ok = false;
    } else {
      setFieldError(nameEl, $('#add-name-err'), '');
    }

    if (!phone) {
      setFieldError(phoneEl, $('#add-phone-err'), 'Phone number is required.');
      ok = false;
    } else if (!validPhone(phone)) {
      setFieldError(phoneEl, $('#add-phone-err'), 'Enter a valid 10-digit mobile number.');
      ok = false;
    } else {
      setFieldError(phoneEl, $('#add-phone-err'), '');
    }

    $('#dup-notice').hidden = true;
    hideNameSuggestions();

    if (!ok) {
      (nameEl.getAttribute('aria-invalid') ? nameEl : phoneEl).focus();
      return;
    }

    if (!appSettings.loyaltyEnabled) {
      toast('The loyalty programme is currently paused in Settings.', 'error');
      return;
    }

    addBusy = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating…';
    }

    try {
      const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
      if (sessionError || !sessionData.session) {
        toast('Your session has expired. Please sign in again.', 'error');
        showLoginScreen();
        return;
      }

      const { data: existing, error: lookupError } = await supabaseClient
        .from('customers')
        .select('id, name, phone, is_active')
        .eq('phone', phone)
        .maybeSingle();

      if (lookupError) {
        toast('Unable to check this phone number. Please try again.', 'error');
        return;
      }

      if (existing) {
        var dup = $('#dup-notice');
        dup.hidden = false;
        if (existing.is_active) {
          dup.innerHTML =
            '<div class="notice notice-error">' +
            '<svg class="ico"><use href="#i-alert"></use></svg>' +
            '<div>' +
            '<strong>Customer already exists</strong>' +
            '<p>' + esc(phone) + ' belongs to ' + esc(existing.name) + '. Open their record instead of creating a second one.</p>' +
            '<div class="notice-actions">' +
            '<button class="btn btn-primary btn-sm" data-open-customer="' + existing.id + '">View customer</button>' +
            '</div>' +
            '</div>' +
            '</div>';
        } else {
          dup.innerHTML =
            '<div class="notice notice-warn">' +
            '<svg class="ico"><use href="#i-alert"></use></svg>' +
            '<div>' +
            '<strong>Archived customer found</strong>' +
            '<p>' + esc(phone) + ' belongs to the archived customer <strong>' + esc(existing.name) + '</strong>. Restore their existing loyalty record instead of creating a duplicate.</p>' +
            '<div class="notice-actions">' +
            '<button class="btn btn-primary btn-sm" data-restore-customer="' + existing.id + '">Restore customer</button>' +
            '</div>' +
            '</div>' +
            '</div>';
        }
        return;
      }

      const { data, error } = await supabaseClient.rpc('add_customer_with_first_visit', {
        p_name: name,
        p_phone: phone
      });

      if (error) {
        var errMsg = String(error.message || '').toLowerCase();
        if (error.code === '23505' || errMsg.indexOf('duplicate') > -1 || errMsg.indexOf('already exists') > -1) {
          toast('A customer with this phone number already exists.', 'error');
        } else {
          toast('Could not create the customer. Please try again.', 'error');
        }
        return;
      }

      if (!data || !data.customer || !data.visit) {
        toast('Customer creation returned an unexpected result.', 'error');
        return;
      }

      var customerId = data.customer.id;
      var consentPayload = whatsappOptIn
        ? {
            whatsapp_opt_in: true,
            whatsapp_opted_in_at: new Date().toISOString(),
            whatsapp_opt_in_source: 'website_registration'
          }
        : {
            whatsapp_opt_in: false
          };

      const { data: consentRow, error: consentError } = await supabaseClient
        .from('customers')
        .update(consentPayload)
        .eq('id', customerId)
        .select('id, whatsapp_opt_in, whatsapp_opted_in_at, whatsapp_opt_in_source')
        .maybeSingle();

      if (consentError) {
        console.error('WhatsApp consent update failed:', {
          customerId: customerId,
          code: consentError.code,
          message: consentError.message,
          details: consentError.details,
          hint: consentError.hint
        });
        toast('Customer created, but WhatsApp consent could not be saved.', 'error');
      } else if (!consentRow) {
        console.error('WhatsApp consent update affected 0 rows (possible RLS or permission restriction):', {
          customerId: customerId,
          payload: consentPayload
        });
        toast('Customer created, but WhatsApp consent update was blocked by permissions.', 'error');
      } else {
        Object.assign(data.customer, consentRow);
      }

      var c = upsertCustomerCache(mapCustomerRow(data.customer));
      state.visits.unshift(mapVisitRow(data.visit));
      if (state.pagination) {
        state.pagination.customersTotal++;
        state.pagination.visitsTotal++;
      }
      loadDashboardSummary(authGeneration);

      var cycleLen = getCycleLength();
      $('#add-form').hidden = true;
      var success = $('#add-success');
      success.hidden = false;
      success.innerHTML =
        '<div class="notice notice-success">' +
        '<svg class="ico"><use href="#i-check"></use></svg>' +
        '<div>' +
        '<strong>Customer created</strong>' +
        '<p>' + esc(c.name) + ' is on the programme. Visit 1 of ' + cycleLen + ' recorded.</p>' +
        '</div>' +
        '</div>' +
        '<div class="loyalty-panel">' +
        '<div>' +
        '<p class="loyalty-title">Loyalty card</p>' +
        dotsHTML(1, true) +
        '<p class="loyalty-state"><strong>1 / ' + cycleLen + '</strong> \u00B7 Stamp slot 1 on the printed card.</p>' +
        '</div>' +
        '<button class="btn btn-primary" data-open-customer="' + c.id + '">Open customer</button>' +
        '</div>' +
        '<div class="form-actions">' +
        '<button class="btn btn-quiet" data-goto="add-customer">Add another customer</button>' +
        '</div>';

      toast('Customer created and first visit added.');

    } catch (err) {
      console.error('Unexpected customer creation error:', err && err.message ? err.message : err);
      toast('Something went wrong while creating the customer.', 'error');
    } finally {
      addBusy = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create customer & add first visit';
      }
    }
  }
  function nowTime() {
    var h = new Date().getHours(), m = new Date().getMinutes();
    var ap = h >= 12 ? 'PM' : 'AM', hh = h % 12 || 12;
    return hh + ':' + pad(m, 2) + ' ' + ap;
  }

  /* -------------------------------------------------------
     12. CUSTOMER PROFILE
  ------------------------------------------------------- */
  async function loadCustomerHistory(customerId) {
    const [visitsRes, rewardsRes] = await Promise.all([
      supabaseClient
        .from('visits')
        .select('id, customer_id, visit_at, visit_number, cycle_number, cycle_position')
        .eq('customer_id', customerId)
        .order('visit_at', { ascending: false })
        .limit(20),
      supabaseClient
        .from('rewards')
        .select('id, customer_id, visit_id, bill_amount, discount_percentage, discount_amount, final_amount, created_at, status')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false })
        .limit(20)
    ]);

    if (!visitsRes.error && visitsRes.data) {
      var seenV = {};
      state.visits.forEach(function (v) { seenV[v.id] = true; });
      visitsRes.data.forEach(function (row) {
        if (!seenV[row.id]) state.visits.push(mapVisitRow(row));
      });
      state.visits.sort(function (a, b) { return b.date - a.date; });
    }
    if (!rewardsRes.error && rewardsRes.data) {
      var seenR = {};
      state.rewards.forEach(function (r) { seenR[r.id] = true; });
      rewardsRes.data.forEach(function (row) {
        if (!seenR[row.id]) state.rewards.push(mapRewardRow(row));
      });
      state.rewards.sort(function (a, b) { return b.date - a.date; });
    }
  }

  async function renderProfile() {
    var cid = currentCustomerId;
    var body = $('#profile-body');
    var c = byId(cid);

    if (!c && cid) {
      body.innerHTML = loadingHTML(4);
      try {
        c = await findCustomerById(cid);
        if (c) await loadCustomerHistory(c.id);
      } catch (err) {
        body.innerHTML = emptyHTML('i-alert', 'Unable to load customer',
          'Check your connection and try again.', 'Back to customers', 'customers');
        return;
      }
      if (current !== 'profile' || currentCustomerId !== cid) return;
    }

    if (!c || c.status !== 'active') {
      body.innerHTML = emptyHTML('i-users', 'Customer not available',
        'This record has been removed from the active list.', 'Back to customers', 'customers');
      return;
    }

    var cycleLen = getCycleLength();
    var ready = c.cycleVisits >= cycleLen;
    var history = state.visits.filter(function (v) { return v.customerId === c.id; }).slice(0, 8);
    var rewards = state.rewards.filter(function (r) { return r.customerId === c.id; });

    body.innerHTML =
      '<div class="profile-head"><div class="profile-id">' +
      '<span class="avatar-xl">' + esc(initials(c.name)) + '</span>' +
      '<div><h1 class="profile-name">' + esc(c.name) + '</h1>' +
      '<p class="profile-phone"><svg class="ico"><use href="#i-phone"></use></svg>' + esc(c.phone) + '</p></div></div>' +
      (ready
        ? '<button class="btn btn-primary btn-lg" data-complete-reward="' + c.id + '">Complete reward</button>'
        : '<button class="btn btn-primary btn-lg" data-add-visit="' + c.id + '"><svg class="ico"><use href="#i-plus"></use></svg>Add visit</button>') +
      '</div>' +

      '<div class="facts">' +
      fact('Customer since', fmtDate(c.createdAt)) +
      fact('Lifetime visits', c.lifetimeVisits) +
      fact('Rewards earned', c.rewardsEarned) +
      fact('Last visit', relativeDay(c.lastVisit)) +
      '</div>' +

      '<div class="loyalty-panel' + (ready ? ' ready' : '') + '" id="loyalty-panel">' +
      '<div><p class="loyalty-title">Current loyalty card</p>' + dotsHTML(c.cycleVisits, true) +
      '<p class="loyalty-state"><strong>' + c.cycleVisits + ' / ' + cycleLen + '</strong> \u00B7 ' +
      (ready ? 'Card complete \u2014 the discount has not been applied yet.'
        : (cycleLen - c.cycleVisits) + ' more ' + (cycleLen - c.cycleVisits === 1 ? 'visit' : 'visits') + ' to a reward.') +
      '</p></div>' +
      (ready ? '<span class="badge badge-warn">Reward pending</span>' : '') +
      '</div>' +

      '<div class="panel" style="margin-bottom:24px">' +
      '<div class="panel-head"><h2>Visit history</h2><span class="row-meta">' + c.lifetimeVisits + ' total</span></div>' +
      (history.length ? '<div class="rows">' + history.map(function (v) {
        var stampPos = v.cyclePosition || (((v.visitNumber - 1) % cycleLen) + 1);
        return '<div class="row"><span class="badge badge-muted">Visit ' + v.visitNumber + '</span>' +
          '<span class="row-main"><strong>' + relativeDay(v.date) + '</strong><span>Card ' + v.cycleNumber + ', stamp ' +
          stampPos + '</span></span>' +
          '<span class="row-meta">' + v.time + '</span></div>';
      }).join('') + '</div>'
        : emptyHTML('i-history', 'No visits recorded', 'This customer has no visit history yet.')) +
      '</div>' +

      '<div class="panel" style="margin-bottom:24px">' +
      '<div class="panel-head"><h2>Rewards</h2></div>' +
      (rewards.length ? '<div class="rows">' + rewards.map(function (r) {
        return '<div class="row"><span class="row-main"><strong>' + rupees(r.final) + ' paid</strong>' +
          '<span>Bill ' + rupees(r.bill) + ' \u00B7 ' + r.pct + '% off \u00B7 ' + rupees(r.discount) + ' discount</span></span>' +
          '<span class="row-meta">' + fmtDate(r.date) + '</span></div>';
      }).join('') + '</div>'
        : emptyHTML('i-reward', 'No rewards yet', 'The discount is applied when the reward stamp is filled.')) +
      '</div>' +

      '<div class="form-actions" style="margin-top:0">' +
      '<button class="btn btn-quiet" data-goto="visits">All visit history</button>' +
      '<button class="btn btn-quiet" data-delete="' + c.id + '"><svg class="ico"><use href="#i-trash"></use></svg>Delete customer</button>' +
      '</div>';
  }
  function fact(label, value) {
    return '<div class="fact"><p class="fact-label">' + esc(label) + '</p><p class="fact-value">' + esc(value) + '</p></div>';
  }

  /* -------------------------------------------------------
     13. ADD VISIT  (+ fifth-visit trigger)
  ------------------------------------------------------- */
  var busy = false;

  async function addVisit(customerId, sourceBtn) {
    if (busy) return;

    var c = byId(customerId);

    if (!c || c.status !== 'active') {
      toast('Customer could not be found.', 'error');
      return;
    }

    if (!appSettings.loyaltyEnabled) {
      toast('The loyalty programme is currently paused in Settings.', 'error');
      return;
    }

    var cycleLen = getCycleLength();
    if (c.cycleVisits >= cycleLen) {
      toast('Card is already full. Complete the reward first.', 'error');
      navigate('profile', c.id);
      return;
    }

    busy = true;

    if (sourceBtn) {
      sourceBtn.disabled = true;
    }

    try {
      /* ---------------------------------------------
         Add visit through Supabase
         --------------------------------------------- */
      const { data, error } = await supabaseClient.rpc(
        'add_customer_visit',
        {
          p_customer_id: customerId
        }
      );

      if (error) {
        console.error('Add visit RPC failed:', error);

        if (
          error.message &&
          error.message.includes('completed card awaiting reward')
        ) {
          toast(
            'This customer has a completed card. Complete the reward first.',
            'error'
          );
        } else {
          toast(
            'Could not add this visit. Please try again.',
            'error'
          );
        }

        return;
      }

      if (!data || !data.customer || !data.visit) {
        console.error('Unexpected add visit response:', data);

        toast(
          'Visit was not returned correctly. Please refresh.',
          'error'
        );

        return;
      }

      /* ---------------------------------------------
         Update local UI cache using DB response
         --------------------------------------------- */
      c.name = data.customer.name;
      c.phone = data.customer.phone;

      c.createdAt = data.customer.created_at
        ? new Date(data.customer.created_at)
        : c.createdAt;

      c.lastVisit = data.customer.last_visit_at
        ? new Date(data.customer.last_visit_at)
        : new Date();

      c.lifetimeVisits = data.customer.lifetime_visits;
      c.cycleVisits = data.customer.current_cycle_visits;
      c.rewardsEarned = data.customer.rewards_earned;
      c.status = data.customer.is_active ? 'active' : 'archived';

      var visit = {
        id: data.visit.id,
        customerId: data.visit.customer_id,
        date: new Date(data.visit.visit_at),
        time: new Date(data.visit.visit_at).toLocaleTimeString(
          'en-IN',
          {
            hour: 'numeric',
            minute: '2-digit'
          }
        ),
        visitNumber: data.visit.visit_number,
        cycleNumber: data.visit.cycle_number,
        cyclePosition: data.visit.cycle_position
      };

      state.visits.unshift(visit);
      if (state.pagination) state.pagination.visitsTotal++;
      loadDashboardSummary(authGeneration);

      if (
        current !== 'profile' ||
        currentCustomerId !== c.id
      ) {
        navigate('profile', c.id);
      } else {
        renderProfile();
      }

      var slot = $(
        '#loyalty-panel .dots-lg .dot[data-slot="' +
        c.cycleVisits +
        '"]'
      );

      if (slot) {
        slot.classList.add('pop');
      }

      var cycleLenNow = getCycleLength();
      if (c.cycleVisits >= cycleLenNow) {

        setTimeout(function () {
          openRewardModal(c.id, visit.id);
        }, 220);

      } else {

        toast(
          'Visit added — ' +
          c.cycleVisits +
          ' of ' +
          cycleLenNow +
          ' stamps.'
        );

      }

    } catch (err) {

      console.error(
        'Unexpected add visit error:',
        err
      );

      toast(
        'Something went wrong while adding the visit.',
        'error'
      );

    } finally {

      busy = false;

      if (sourceBtn) {
        sourceBtn.disabled = false;
      }
    }
  }

  /* -------------------------------------------------------
     14. FIFTH-VISIT REWARD  (one focused modal)
  ------------------------------------------------------- */
  function openRewardModal(customerId, visitId) {
    var c = byId(customerId);
    if (!c) return;
    var cycleLen = getCycleLength();
    var defPct = getDefaultDiscount();
    var maxPct = getMaxDiscount();

    openModal(
      '<div class="reward-crest">' +
      '<div class="reward-dots">' +
      '<span class="dot ready"><svg class="ico"><use href="#i-check"></use></svg></span>'.repeat(cycleLen) +
      '</div>' +
      '<p class="reward-kicker">Card complete</p>' +
      '<h2 class="modal-title" id="modal-title">' + esc(c.name) + '</h2>' +
      '<p class="reward-sub">Reward stamp reached. Enter the bill and the discount agreed at the counter.</p>' +
      '</div>' +

      '<div class="modal-body">' +
      '<div class="bill-grid">' +
      '<div class="field" style="margin:0"><label for="rw-bill">Bill amount</label>' +
      '<div class="input-affix affix-left"><span class="affix-static">\u20B9</span>' +
      '<input id="rw-bill" type="number" inputmode="decimal" min="1" step="1" placeholder="0" data-autofocus aria-describedby="rw-bill-err"></div>' +
      '<p class="field-err" id="rw-bill-err" hidden></p></div>' +

      '<div class="field" style="margin:0"><label for="rw-pct">Discount</label>' +
      '<div class="input-affix"><input id="rw-pct" type="number" inputmode="numeric" min="0" max="' + maxPct + '" step="1" value="' + defPct + '" aria-describedby="rw-pct-err">' +
      '<span class="affix-static" style="left:auto;right:16px">%</span></div>' +
      '<p class="field-err" id="rw-pct-err" hidden></p></div>' +
      '</div>' +

      '<div class="calc invalid" id="rw-calc">' +
      '<div class="calc-row"><span>Bill amount</span><b id="rw-out-bill">\u2014</b></div>' +
      '<div class="calc-row"><span>Discount <span id="rw-out-pct"></span></span><b id="rw-out-disc">\u2014</b></div>' +
      '<div class="calc-row calc-total"><span>Final payable</span><b id="rw-out-final">\u2014</b></div>' +
      '</div>' +
      '</div>' +

      '<div class="modal-foot">' +
      '<button class="btn btn-quiet btn-lg" data-reward-cancel>Cancel</button>' +
      '<button class="btn btn-primary btn-lg" id="rw-confirm" data-reward-confirm="' + c.id + '" data-visit="' + (visitId || '') + '" disabled>Confirm &amp; complete reward</button>' +
      '</div>',
      {
        wide: true,
        onOpen: function (modal) {
          var bill = $('#rw-bill', modal), pct = $('#rw-pct', modal);
          bill.addEventListener('input', recalc);
          pct.addEventListener('input', recalc);
          recalc();
        }
      }
    );
  }

  function recalc() {
    var billEl = $('#rw-bill'), pctEl = $('#rw-pct');
    if (!billEl) return null;
    var billRaw = billEl.value.trim(), pctRaw = pctEl.value.trim();
    var bill = Number(billRaw), pct = Number(pctRaw);
    var billErr = '', pctErr = '';

    if (billRaw === '') billErr = 'Enter the bill amount.';
    else if (!isFinite(bill) || isNaN(bill)) billErr = 'Bill amount must be a number.';
    else if (bill <= 0) billErr = 'Bill amount must be more than \u20B90.';

    var maxPct = getMaxDiscount();
    if (pctRaw === '') pctErr = 'Enter a discount percentage.';
    else if (!isFinite(pct) || isNaN(pct)) pctErr = 'Discount must be a number.';
    else if (pct < 0) pctErr = 'Discount cannot be negative.';
    else if (pct > maxPct) pctErr = 'Discount cannot be more than ' + maxPct + '%.';

    setFieldError(billEl, $('#rw-bill-err'), billErr);
    setFieldError(pctEl, $('#rw-pct-err'), pctErr);

    var valid = !billErr && !pctErr;
    var calc = $('#rw-calc');
    var confirm = $('#rw-confirm');
    calc.classList.toggle('invalid', !valid);
    confirm.disabled = !valid;

    if (!valid) {
      $('#rw-out-bill').textContent = billErr ? '\u2014' : rupees(bill);
      $('#rw-out-pct').textContent = '';
      $('#rw-out-disc').textContent = '\u2014';
      $('#rw-out-final').textContent = '\u2014';
      return null;
    }

    var discount = Math.round(bill * pct) / 100;   // billAmount × pct / 100
    var final = Math.max(0, bill - discount);      // never negative
    $('#rw-out-bill').textContent = rupees(bill);
    $('#rw-out-pct').textContent = '(' + pct + '%)';
    $('#rw-out-disc').textContent = '\u2212 ' + rupees(discount);
    $('#rw-out-final').textContent = rupees(final);
    return { bill: bill, pct: pct, discount: discount, final: final };
  }

  async function confirmReward(customerId, visitId) {
    var res = recalc();

    if (!res) return;

    var c = byId(customerId);

    if (!c) {
      toast('Customer could not be found.', 'error');
      return;
    }

    if (!visitId) {
      toast('The fifth visit record could not be found.', 'error');
      return;
    }

    var confirmBtn = $('#rw-confirm');

    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span>Completing…</span>';
    }

    try {

      /* ---------------------------------------------
         Save reward + reset card in Supabase
         --------------------------------------------- */
      const { data, error } = await supabaseClient.rpc(
        'complete_customer_reward',
        {
          p_customer_id: customerId,
          p_visit_id: visitId,
          p_bill_amount: res.bill,
          p_discount_percentage: res.pct
        }
      );

      if (error) {
        console.error(
          'Complete reward RPC failed:',
          error
        );

        toast(
          error.message &&
            error.message.includes('already been completed')
            ? 'This reward has already been completed.'
            : 'Could not complete the reward. Please try again.',
          'error'
        );

        if (confirmBtn) {
          confirmBtn.disabled = false;
          confirmBtn.innerHTML =
            'Confirm &amp; complete reward';
        }

        return;
      }

      if (!data || !data.customer || !data.reward) {
        console.error(
          'Unexpected reward response:',
          data
        );

        toast(
          'Reward was not returned correctly. Please refresh.',
          'error'
        );

        return;
      }

      /* ---------------------------------------------
         Update local customer cache
         --------------------------------------------- */
      c.name = data.customer.name;
      c.phone = data.customer.phone;

      c.createdAt = data.customer.created_at
        ? new Date(data.customer.created_at)
        : c.createdAt;

      c.lastVisit = data.customer.last_visit_at
        ? new Date(data.customer.last_visit_at)
        : c.lastVisit;

      c.lifetimeVisits =
        data.customer.lifetime_visits;

      c.cycleVisits =
        data.customer.current_cycle_visits;

      c.rewardsEarned =
        data.customer.rewards_earned;

      c.status =
        data.customer.is_active
          ? 'active'
          : 'archived';

      /* ---------------------------------------------
         Add saved reward to local cache
         --------------------------------------------- */
      state.rewards.unshift(mapRewardRow(data.reward));
      if (state.pagination) state.pagination.rewardsTotal++;
      loadDashboardSummary(authGeneration);

      /* ---------------------------------------------
         Success modal
         --------------------------------------------- */
      openModal(
        '<div class="reward-crest">' +

        '<div class="modal-danger-icon" ' +
        'style="background:var(--success-soft);color:var(--success);margin:0 auto 16px">' +
        '<svg class="ico"><use href="#i-check"></use></svg>' +
        '</div>' +

        '<h2 class="modal-title" id="modal-title">' +
        'Reward completed' +
        '</h2>' +

        '<p class="reward-sub">' +
        esc(c.name) +
        ' paid ' +
        rupees(res.final) +
        ' after a ' +
        res.pct +
        '% discount. Start a fresh card on their next visit.' +
        '</p>' +

        '</div>' +

        '<div class="modal-body">' +

        '<div class="calc">' +

        '<div class="calc-row">' +
        '<span>Bill amount</span>' +
        '<b>' + rupees(res.bill) + '</b>' +
        '</div>' +

        '<div class="calc-row">' +
        '<span>Discount (' + res.pct + '%)</span>' +
        '<b>− ' + rupees(res.discount) + '</b>' +
        '</div>' +

        '<div class="calc-row">' +
        '<span>Lifetime visits</span>' +
        '<b>' + c.lifetimeVisits + ' (unchanged)</b>' +
        '</div>' +

        '<div class="calc-row">' +
        '<span>New loyalty card</span>' +
        '<b>0 / ' + getCycleLength() + '</b>' +
        '</div>' +

        '</div>' +

        '</div>' +

        '<div class="modal-foot">' +

        '<button class="btn btn-quiet btn-lg" ' +
        'data-goto-close="rewards">' +
        'View all rewards' +
        '</button>' +

        '<button class="btn btn-primary btn-lg" ' +
        'data-goto-close="profile" ' +
        'data-customer="' + c.id + '" ' +
        'data-autofocus>' +
        'Back to customer' +
        '</button>' +

        '</div>'
      );

      toast(
        'Reward completed — card reset to 0 of ' + getCycleLength() + '.'
      );

    } catch (err) {

      console.error(
        'Unexpected reward completion error:',
        err
      );

      toast(
        'Something went wrong while completing the reward.',
        'error'
      );

      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML =
          'Confirm &amp; complete reward';
      }
    }
  }
  /* -------------------------------------------------------
     15. CUSTOMERS LIST (with pagination + server search)
  ------------------------------------------------------- */
  var custSearchTimer = null;
  var custSearchSeq = 0;

  function pagerHTML(kind, loadedCount, totalCount) {
    if (totalCount <= loadedCount) return '';
    return '<div class="pager">' +
      '<span class="pager-info">Showing ' + loadedCount + ' of ' + totalCount + '</span>' +
      '<button type="button" class="btn btn-quiet btn-sm" data-load-more="' + kind + '">Load more</button>' +
      '</div>';
  }

  async function loadMoreCustomers(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    try {
      var from = activeCustomers().length;
      const { data, error, count } = await supabaseClient
        .from('customers')
        .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active', { count: 'exact' })
        .eq('is_active', true)
        .order('last_visit_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      (data || []).forEach(function (row) { upsertCustomerCache(mapCustomerRow(row)); });
      if (count != null && state.pagination) state.pagination.customersTotal = count;
      renderCustomers();
    } catch (err) {
      toast('Unable to load more customers.', 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Load more'; }
    }
  }

  async function searchCustomersServer(q) {
    var seq = ++custSearchSeq;
    try {
      var safeQ = q.replace(/[%_\\]/g, '\\$&');
      const { data, error } = await supabaseClient
        .from('customers')
        .select('id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active')
        .eq('is_active', true)
        .or('name.ilike.%' + safeQ + '%,phone.ilike.%' + safeQ + '%')
        .limit(50);

      if (seq !== custSearchSeq || error) return;
      (data || []).forEach(function (row) { upsertCustomerCache(mapCustomerRow(row)); });
      if (current === 'customers') renderCustomers();
    } catch (_) { }
  }

  function renderCustomers() {
    var q = $('#cust-filter').value.trim().toLowerCase();
    var sort = $('#cust-sort').value;
    var active = activeCustomers();
    var list = active.filter(function (c) {
      return !q || c.name.toLowerCase().indexOf(q) > -1 || c.phone.indexOf(q) > -1;
    });

    list.sort(function (a, b) {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'visits') return b.lifetimeVisits - a.lifetimeVisits;
      if (sort === 'close') return b.cycleVisits - a.cycleVisits;
      return (b.lastVisit ? b.lastVisit.getTime() : 0) - (a.lastVisit ? a.lastVisit.getTime() : 0);
    });

    var body = $('#customers-body');
    if (!active.length && (!state.pagination || state.pagination.customersTotal === 0)) {
      body.innerHTML = emptyHTML('i-users', 'No customers yet',
        'Add the first customer when someone gives you their number at the counter.',
        'Add customer', 'add-customer');
      return;
    }
    if (!list.length) {
      body.innerHTML = emptyHTML('i-search', 'No matches',
        'Nothing matches that name or number. Check the spelling, or add a new customer.',
        'Add customer', 'add-customer');
      return;
    }

    var total = state.pagination ? state.pagination.customersTotal : active.length;
    var pager = !q ? pagerHTML('customers', active.length, total) : '';

    body.innerHTML =
      '<div class="table-wrap"><table><thead><tr>' +
      '<th>Customer</th><th>Phone</th><th class="col-optional">Lifetime visits</th><th>Current loyalty</th><th class="col-optional">Rewards</th><th>Last visit</th><th><span class="sr-only">Action</span></th>' +
      '</tr></thead><tbody>' +
      list.map(function (c) {
        return '<tr>' +
          '<td><button class="cell-name linkish" data-open-customer="' + c.id + '">' +
          '<span class="avatar">' + esc(initials(c.name)) + '</span><strong>' + esc(c.name) + '</strong></button></td>' +
          '<td class="num">' + esc(c.phone) + '</td>' +
          '<td class="num col-optional">' + c.lifetimeVisits + '</td>' +
          '<td>' + loyaltyHTML(c) + '</td>' +
          '<td class="num col-optional">' + c.rewardsEarned + '</td>' +
          '<td class="num">' + relativeDay(c.lastVisit) + '</td>' +
          '<td class="actions"><button class="icon-btn danger" data-delete="' + c.id + '" aria-label="Delete ' + esc(c.name) + '">' +
          '<svg class="ico"><use href="#i-trash"></use></svg></button></td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>' +

      '<div class="only-mobile-cards">' + list.map(function (c) {
        return '<div class="mcard">' +
          '<div class="mcard-top"><div><p class="mcard-name">' + esc(c.name) + '</p>' +
          '<p class="mcard-phone">' + esc(c.phone) + '</p></div>' +
          '<button class="icon-btn danger" data-delete="' + c.id + '" aria-label="Delete ' + esc(c.name) + '">' +
          '<svg class="ico"><use href="#i-trash"></use></svg></button></div>' +
          '<div class="mcard-meta"><span>' + plural(c.lifetimeVisits, 'lifetime visit') + '</span><span>' + plural(c.rewardsEarned, 'reward') + '</span>' +
          '<span>Last visit ' + relativeDay(c.lastVisit) + '</span></div>' +
          '<div class="mcard-foot">' + loyaltyHTML(c) +
          '<button class="btn btn-quiet btn-sm" data-open-customer="' + c.id + '">Open</button></div>' +
          '</div>';
      }).join('') + '</div>' +
      pager;
  }

  /* -------------------------------------------------------
     16. VISIT HISTORY (with pagination)
  ------------------------------------------------------- */
  async function loadMoreVisits(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    try {
      var from = state.visits.length;
      const { data, error, count } = await supabaseClient
        .from('visits')
        .select('id, customer_id, visit_at, visit_number, cycle_number, cycle_position', { count: 'exact' })
        .order('visit_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      var seen = {};
      state.visits.forEach(function (v) { seen[v.id] = true; });
      var addedIds = [];
      (data || []).forEach(function (row) {
        if (!seen[row.id]) {
          state.visits.push(mapVisitRow(row));
          addedIds.push(row.customer_id);
        }
      });
      await ensureCustomersCached(addedIds);
      if (count != null && state.pagination) state.pagination.visitsTotal = count;
      renderVisits();
    } catch (err) {
      toast('Unable to load more visits.', 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Load more'; }
    }
  }

  function renderVisits() {
    var q = $('#visit-filter').value.trim().toLowerCase();
    var day = $('#visit-date').value;
    var rows = state.visits.filter(function (v) {
      var c = byId(v.customerId);
      if (!c || c.status !== 'active') return false;
      if (q && c.name.toLowerCase().indexOf(q) === -1 && c.phone.indexOf(q) === -1) return false;
      if (day && isoDay(v.date) !== day) return false;
      return true;
    });

    var body = $('#visits-body');
    if (!rows.length) {
      body.innerHTML = emptyHTML('i-history', 'No visits found',
        (q || day) ? 'Nothing matches these filters. Clear them to see all visits.'
          : 'Visits appear here as soon as you record them at the counter.');
      return;
    }

    var total = state.pagination ? state.pagination.visitsTotal : state.visits.length;
    var pager = (!q && !day) ? pagerHTML('visits', state.visits.length, total) : '';

    body.innerHTML =
      '<div class="table-wrap"><table><thead><tr>' +
      '<th>Customer</th><th>Phone</th><th>Visit number</th><th>Date</th><th>Time</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (v) {
        var c = byId(v.customerId);
        return '<tr>' +
          '<td><button class="cell-name linkish" data-open-customer="' + c.id + '">' +
          '<span class="avatar">' + esc(initials(c.name)) + '</span><strong>' + esc(c.name) + '</strong></button></td>' +
          '<td class="num">' + esc(c.phone) + '</td>' +
          '<td class="num">' + v.visitNumber + '</td>' +
          '<td class="num">' + fmtDate(v.date) + '</td>' +
          '<td class="num">' + v.time + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="only-mobile-cards">' + rows.map(function (v) {
        var c = byId(v.customerId);
        return '<button class="mcard" data-open-customer="' + c.id + '">' +
          '<div class="mcard-top"><div><p class="mcard-name">' + esc(c.name) + '</p>' +
          '<p class="mcard-phone">' + esc(c.phone) + '</p></div>' +
          '<span class="badge badge-muted">Visit ' + v.visitNumber + '</span></div>' +
          '<div class="mcard-meta"><span>' + fmtDate(v.date) + '</span><span>' + v.time + '</span></div></button>';
      }).join('') + '</div>' +
      pager;
  }

  /* -------------------------------------------------------
     17. REWARDS (with pagination)
  ------------------------------------------------------- */
  async function loadMoreRewards(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
    try {
      var from = state.rewards.length;
      const { data, error, count } = await supabaseClient
        .from('rewards')
        .select('id, customer_id, visit_id, bill_amount, discount_percentage, discount_amount, final_amount, created_at, status', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      var seen = {};
      state.rewards.forEach(function (r) { seen[r.id] = true; });
      var addedIds = [];
      (data || []).forEach(function (row) {
        if (!seen[row.id]) {
          state.rewards.push(mapRewardRow(row));
          addedIds.push(row.customer_id);
        }
      });
      await ensureCustomersCached(addedIds);
      if (count != null && state.pagination) state.pagination.rewardsTotal = count;
      renderRewards();
    } catch (err) {
      toast('Unable to load more rewards.', 'error');
      if (btn) { btn.disabled = false; btn.textContent = 'Load more'; }
    }
  }

  function renderRewards() {
    var rows = state.rewards.filter(function (r) {
      var c = byId(r.customerId);
      return c && c.status === 'active';
    });
    var body = $('#rewards-body');
    if (!rows.length) {
      body.innerHTML = emptyHTML('i-reward', 'No rewards yet',
        'A reward is recorded the first time a customer fills all stamps.');
      return;
    }
    var dash = state.dashboard;
    var summaryCount = dash ? dash.rewardsCount : rows.length;
    var summaryTotal = dash ? dash.totalDiscount : rows.reduce(function (s, r) { return s + r.discount; }, 0);
    var avgBill = Math.round(rows.reduce(function (s, r) { return s + r.bill; }, 0) / rows.length);
    var total = state.pagination ? state.pagination.rewardsTotal : state.rewards.length;

    body.innerHTML =
      '<div class="metrics" style="grid-template-columns:repeat(3,1fr)">' +
      metric('Rewards given', summaryCount, 'Completed loyalty cards', true) +
      metric('Total discount', rupees(summaryTotal), 'Across all rewards') +
      metric('Average bill', rupees(avgBill), 'On loaded reward visits') +
      '</div>' +
      '<div class="table-wrap"><table><thead><tr>' +
      '<th>Customer</th><th>Bill amount</th><th>Discount %</th><th class="col-optional">Discount amount</th><th>Final amount</th><th>Date</th><th>Status</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (r) {
        var c = byId(r.customerId);
        return '<tr>' +
          '<td><button class="cell-name linkish" data-open-customer="' + c.id + '">' +
          '<span class="avatar">' + esc(initials(c.name)) + '</span><strong>' + esc(c.name) + '</strong></button></td>' +
          '<td class="num">' + rupees(r.bill) + '</td>' +
          '<td class="num">' + r.pct + '%</td>' +
          '<td class="num col-optional">' + rupees(r.discount) + '</td>' +
          '<td class="num"><strong>' + rupees(r.final) + '</strong></td>' +
          '<td class="num">' + fmtDate(r.date) + '</td>' +
          '<td><span class="badge badge-success"><svg class="ico" style="width:13px;height:13px"><use href="#i-check"></use></svg>Completed</span></td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="only-mobile-cards">' + rows.map(function (r) {
        var c = byId(r.customerId);
        return '<div class="mcard"><div class="mcard-top"><div><p class="mcard-name">' + esc(c.name) + '</p>' +
          '<p class="mcard-phone">' + fmtDate(r.date) + '</p></div>' +
          '<span class="badge badge-success">Completed</span></div>' +
          '<div class="mcard-meta"><span>Bill ' + rupees(r.bill) + '</span><span>' + r.pct + '% off</span>' +
          '<span>Discount ' + rupees(r.discount) + '</span></div>' +
          '<div class="mcard-foot"><span class="metric-label">Final paid</span><strong>' + rupees(r.final) + '</strong></div></div>';
      }).join('') + '</div>' +
      pagerHTML('rewards', state.rewards.length, total);
  }

  /* -------------------------------------------------------
     17B. REPORTS & CSV EXPORT
  ------------------------------------------------------- */
  var lastReportData = null;

  function defaultReportMonth() {
    var t = getToday();
    return t.getFullYear() + '-' + pad(t.getMonth() + 1, 2);
  }

  async function renderReports() {
    var monthInput = $('#reports-month');
    var body = $('#reports-body');
    if (!monthInput || !body) return;

    if (!monthInput.value) monthInput.value = defaultReportMonth();
    var parts = monthInput.value.split('-');
    var yr = Number(parts[0]);
    var mo = Number(parts[1]) - 1;
    if (!isFinite(yr) || !isFinite(mo) || mo < 0 || mo > 11) return;

    var nextYr = mo === 11 ? yr + 1 : yr;
    var nextMo = mo === 11 ? 0 : mo + 1;
    var startIso = istDayStartISO(yr, mo, 1);
    var endIso = istDayStartISO(nextYr, nextMo, 1);
    body.innerHTML = loadingHTML(4);

    try {
      const [
        visitsCountRes,
        rewardsMonthRes,
        activeCountRes,
        repeatCountRes
      ] = await Promise.all([
        supabaseClient
          .from('visits')
          .select('id', { count: 'exact', head: true })
          .gte('visit_at', startIso)
          .lt('visit_at', endIso),
        supabaseClient
          .from('rewards')
          .select('id, customer_id, bill_amount, discount_percentage, discount_amount, final_amount, created_at, status')
          .gte('created_at', startIso)
          .lt('created_at', endIso)
          .order('created_at', { ascending: false }),
        supabaseClient
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true),
        supabaseClient
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true)
          .gte('lifetime_visits', 2)
      ]);

      if (visitsCountRes.error) throw visitsCountRes.error;
      if (rewardsMonthRes.error) throw rewardsMonthRes.error;

      var monthRewards = (rewardsMonthRes.data || []).map(mapRewardRow);
      await ensureCustomersCached(monthRewards.map(function (r) { return r.customerId; }));

      var completed = monthRewards.filter(function (r) { return r.status === 'completed'; });
      var totalDiscount = completed.reduce(function (s, r) { return s + r.discount; }, 0);
      var totalBilled = completed.reduce(function (s, r) { return s + r.bill; }, 0);
      var activeTotal = activeCountRes.count || 0;
      var repeatTotal = repeatCountRes.count || 0;
      var repeatRate = activeTotal > 0 ? Math.round((repeatTotal / activeTotal) * 100) : 0;

      lastReportData = {
        month: monthInput.value,
        visitsCount: visitsCountRes.count || 0,
        rewards: completed,
        totalDiscount: totalDiscount,
        totalBilled: totalBilled,
        repeatRate: repeatRate
      };

      if (current !== 'reports') return;

      body.innerHTML =
        '<div class="metrics">' +
        metric('Monthly visits', lastReportData.visitsCount, MONTHS[mo] + ' ' + yr, true) +
        metric('Rewards issued', completed.length, rupees(totalBilled) + ' reward bills') +
        metric('Discounts given', rupees(totalDiscount), 'Total saved by customers') +
        metric('Repeat rate', repeatRate + '%', repeatTotal + ' of ' + activeTotal + ' active customers') +
        '</div>' +
        (completed.length
          ? '<div class="table-wrap"><table><thead><tr>' +
          '<th>Customer</th><th>Phone</th><th>Bill amount</th><th>Discount %</th><th class="col-optional">Discount</th><th>Final paid</th><th>Date</th>' +
          '</tr></thead><tbody>' +
          completed.map(function (r) {
            var c = byId(r.customerId);
            return '<tr>' +
              '<td><strong>' + esc(c ? c.name : 'Customer') + '</strong></td>' +
              '<td class="num">' + esc(c ? c.phone : '\u2014') + '</td>' +
              '<td class="num">' + rupees(r.bill) + '</td>' +
              '<td class="num">' + r.pct + '%</td>' +
              '<td class="num col-optional">' + rupees(r.discount) + '</td>' +
              '<td class="num"><strong>' + rupees(r.final) + '</strong></td>' +
              '<td class="num">' + fmtDate(r.date) + '</td>' +
              '</tr>';
          }).join('') +
          '</tbody></table></div>' +
          '<div class="only-mobile-cards">' + completed.map(function (r) {
            var c = byId(r.customerId);
            return '<div class="mcard"><div class="mcard-top"><div><p class="mcard-name">' + esc(c ? c.name : 'Customer') + '</p>' +
              '<p class="mcard-phone">' + fmtDate(r.date) + '</p></div><span class="badge badge-success">Completed</span></div>' +
              '<div class="mcard-meta"><span>Bill ' + rupees(r.bill) + '</span><span>' + r.pct + '% off</span><span>Discount ' + rupees(r.discount) + '</span></div>' +
              '<div class="mcard-foot"><span class="metric-label">Final paid</span><strong>' + rupees(r.final) + '</strong></div></div>';
          }).join('') + '</div>'
          : emptyHTML('i-reports', 'No rewards in ' + MONTHS[mo] + ' ' + yr,
            'Visits for this month are counted above. Completed rewards will appear here.'));
    } catch (err) {
      lastReportData = null;
      body.innerHTML =
        '<div class="notice notice-error"><svg class="ico"><use href="#i-alert"></use></svg><div>' +
        '<strong>Unable to load report</strong>' +
        '<p>Check your connection and click Refresh to try again.</p>' +
        '</div></div>';
    }
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportReportsCsv() {
    if (!lastReportData) {
      toast('Load a report first before exporting.', 'info');
      return;
    }
    var lines = [
      ['Month', 'Monthly Visits', 'Rewards Issued', 'Total Discount', 'Repeat Rate %'].map(csvCell).join(','),
      [lastReportData.month, lastReportData.visitsCount, lastReportData.rewards.length, lastReportData.totalDiscount, lastReportData.repeatRate].map(csvCell).join(','),
      '',
      ['Date', 'Customer', 'Phone', 'Bill Amount', 'Discount %', 'Discount Amount', 'Final Paid', 'Status'].map(csvCell).join(',')
    ];
    lastReportData.rewards.forEach(function (r) {
      var c = byId(r.customerId);
      lines.push([
        isoDay(r.date),
        c ? c.name : '',
        c ? c.phone : '',
        r.bill,
        r.pct,
        r.discount,
        r.final,
        r.status
      ].map(csvCell).join(','));
    });

    var blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'poornas-kitchen-report-' + lastReportData.month + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Report exported to CSV.');
  }

  /* -------------------------------------------------------
     17C. SETTINGS
  ------------------------------------------------------- */
  function renderSettings() {
    var staff = window.currentStaff;
    if ($('#set-staff-meta') && staff) {
      $('#set-staff-meta').textContent = formatStaffRole(staff.role);
    }
    if ($('#set-cycle-meta')) {
      $('#set-cycle-meta').textContent = plural(getCycleLength(), 'visit');
    }
    if ($('#set-discount-meta')) {
      $('#set-discount-meta').textContent = getDefaultDiscount() + '% (max ' + getMaxDiscount() + '%)';
    }
    if ($('#set-business-meta')) {
      $('#set-business-meta').textContent = appSettings.loyaltyEnabled ? 'Active' : 'Paused';
    }

    var notice = $('#settings-notice');
    if (notice) {
      if (!appSettings.supported) {
        notice.hidden = false;
        notice.innerHTML =
          '<div class="notice notice-warn"><svg class="ico"><use href="#i-alert"></use></svg><div>' +
          '<strong>Database settings table not yet installed</strong>' +
          '<p>Using default 5-visit / 10% loyalty rules. Apply the loyalty_settings SQL migration in Supabase to persist changes.</p>' +
          '</div></div>';
      } else if (staff && staff.role !== 'owner') {
        notice.hidden = false;
        notice.innerHTML =
          '<div class="notice notice-warn"><svg class="ico"><use href="#i-alert"></use></svg><div>' +
          '<strong>View-only business settings</strong>' +
          '<p>Only an owner account can modify loyalty programme settings.</p>' +
          '</div></div>';
      } else {
        notice.hidden = true;
        notice.innerHTML = '';
      }
    }
  }

  async function saveLoyaltySettings(patch, submitBtn) {
    if (!appSettings.supported) {
      toast('Apply the loyalty_settings database migration before saving settings.', 'error');
      return false;
    }
    if (!window.currentStaff || window.currentStaff.role !== 'owner') {
      toast('Only owners can change business settings.', 'error');
      return false;
    }

    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving…'; }
    try {
      var payload = Object.assign({
        business_name: appSettings.businessName,
        cycle_length: appSettings.cycleLength,
        default_discount_pct: appSettings.defaultDiscountPct,
        max_discount_pct: appSettings.maxDiscountPct,
        loyalty_enabled: appSettings.loyaltyEnabled,
        updated_at: new Date().toISOString(),
        updated_by: window.currentStaff.userId
      }, patch);

      var query = appSettings.id
        ? supabaseClient.from('loyalty_settings').update(payload).eq('id', appSettings.id).select().single()
        : supabaseClient.from('loyalty_settings').insert(payload).select().single();

      const { data, error } = await query;
      if (error) {
        toast('Could not save settings. Check permissions and try again.', 'error');
        return false;
      }

      if (data) {
        appSettings.id = data.id;
        appSettings.businessName = data.business_name;
        appSettings.cycleLength = Number(data.cycle_length);
        appSettings.defaultDiscountPct = Number(data.default_discount_pct);
        appSettings.maxDiscountPct = Number(data.max_discount_pct);
        appSettings.loyaltyEnabled = data.loyalty_enabled !== false;
      }
      renderSettings();
      closeModal(true);
      toast('Settings saved.');
      return true;
    } catch (err) {
      toast('Unable to save settings. Check your connection.', 'error');
      return false;
    } finally {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Save changes'; }
    }
  }

  function openSettingModal(kind) {
    var staff = window.currentStaff;
    var isOwner = staff && staff.role === 'owner';

    if (kind === 'staff') {
      openModal(
        '<div class="modal-head">' +
        '<h2 class="modal-title" id="modal-title">Staff profile</h2>' +
        '<p class="modal-sub">Your signed-in console account details.</p>' +
        '</div>' +
        '<div class="modal-body">' +
        '<div class="calc">' +
        '<div class="calc-row"><span>Name</span><b>' + esc(staff ? staff.fullName : '') + '</b></div>' +
        '<div class="calc-row"><span>Email</span><b>' + esc(staff ? staff.email : '') + '</b></div>' +
        '<div class="calc-row"><span>Role</span><b>' + esc(formatStaffRole(staff ? staff.role : 'staff')) + '</b></div>' +
        '</div>' +
        '</div>' +
        '<div class="modal-foot">' +
        '<button type="button" class="btn btn-quiet btn-lg" data-modal-cancel>Close</button>' +
        '<button type="button" class="btn btn-primary btn-lg" id="set-change-pass">Change password</button>' +
        '</div>',
        {
          onOpen: function (modal) {
            $('#set-change-pass', modal).addEventListener('click', function () {
              openPasswordRecoveryModal();
            });
          }
        }
      );
      return;
    }

    if (kind === 'archive') {
      openModal(
        '<div class="modal-head">' +
        '<h2 class="modal-title" id="modal-title">Deleted customers</h2>' +
        '<p class="modal-sub">Customer records are archived rather than permanently erased so visit and reward history stays intact.</p>' +
        '</div>' +
        '<div class="modal-foot">' +
        '<button type="button" class="btn btn-primary btn-lg" data-modal-cancel data-autofocus>Got it</button>' +
        '</div>'
      );
      return;
    }

    if (!isOwner || !appSettings.supported) {
      toast(!appSettings.supported
        ? 'Database migration required to edit business settings.'
        : 'Only owners can edit business settings.', 'info');
      return;
    }

    if (kind === 'cycle') {
      openModal(
        '<div class="modal-head"><h2 class="modal-title" id="modal-title">Loyalty card stamps</h2>' +
        '<p class="modal-sub">Number of visits required before a customer earns a reward.</p></div>' +
        '<form id="set-form" novalidate><div class="modal-body"><div class="field" style="margin:0">' +
        '<label for="set-cycle-input">Visits per reward card (1–20)</label>' +
        '<input id="set-cycle-input" type="number" min="1" max="20" step="1" value="' + getCycleLength() + '" data-autofocus aria-describedby="set-err">' +
        '<p class="field-err" id="set-err" hidden></p></div></div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-quiet btn-lg" data-modal-cancel>Cancel</button>' +
        '<button type="submit" class="btn btn-primary btn-lg" id="set-save">Save changes</button></div></form>',
        {
          onOpen: function (modal) {
            $('#set-form', modal).addEventListener('submit', function (ev) {
              ev.preventDefault();
              var el = $('#set-cycle-input', modal);
              var val = Number(el.value.trim());
              if (!Number.isInteger(val) || val < 1 || val > 20) {
                setFieldError(el, $('#set-err', modal), 'Enter a whole number between 1 and 20.');
                return;
              }
              setFieldError(el, $('#set-err', modal), '');
              saveLoyaltySettings({ cycle_length: val }, $('#set-save', modal));
            });
          }
        }
      );
      return;
    }

    if (kind === 'discount') {
      openModal(
        '<div class="modal-head"><h2 class="modal-title" id="modal-title">Reward discount</h2>' +
        '<p class="modal-sub">Set the default and maximum allowed discount percentage.</p></div>' +
        '<form id="set-form" novalidate><div class="modal-body"><div class="bill-grid">' +
        '<div class="field" style="margin:0"><label for="set-def-pct">Default %</label>' +
        '<input id="set-def-pct" type="number" min="0" max="100" step="1" value="' + getDefaultDiscount() + '" data-autofocus aria-describedby="set-def-err">' +
        '<p class="field-err" id="set-def-err" hidden></p></div>' +
        '<div class="field" style="margin:0"><label for="set-max-pct">Maximum %</label>' +
        '<input id="set-max-pct" type="number" min="0" max="100" step="1" value="' + getMaxDiscount() + '" aria-describedby="set-max-err">' +
        '<p class="field-err" id="set-max-err" hidden></p></div>' +
        '</div></div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-quiet btn-lg" data-modal-cancel>Cancel</button>' +
        '<button type="submit" class="btn btn-primary btn-lg" id="set-save">Save changes</button></div></form>',
        {
          onOpen: function (modal) {
            $('#set-form', modal).addEventListener('submit', function (ev) {
              ev.preventDefault();
              var defEl = $('#set-def-pct', modal);
              var maxEl = $('#set-max-pct', modal);
              var defV = Number(defEl.value.trim());
              var maxV = Number(maxEl.value.trim());
              var ok = true;
              if (!isFinite(maxV) || maxV < 0 || maxV > 100) {
                setFieldError(maxEl, $('#set-max-err', modal), 'Enter 0–100%.');
                ok = false;
              } else {
                setFieldError(maxEl, $('#set-max-err', modal), '');
              }
              if (!isFinite(defV) || defV < 0 || defV > maxV) {
                setFieldError(defEl, $('#set-def-err', modal), 'Must be between 0% and maximum %.');
                ok = false;
              } else {
                setFieldError(defEl, $('#set-def-err', modal), '');
              }
              if (!ok) return;
              saveLoyaltySettings({ default_discount_pct: defV, max_discount_pct: maxV }, $('#set-save', modal));
            });
          }
        }
      );
      return;
    }

    if (kind === 'business') {
      openModal(
        '<div class="modal-head"><h2 class="modal-title" id="modal-title">Business &amp; programme</h2>' +
        '<p class="modal-sub">Update display name and loyalty programme status.</p></div>' +
        '<form id="set-form" novalidate><div class="modal-body">' +
        '<div class="field"><label for="set-biz-name">Business name</label>' +
        '<input id="set-biz-name" type="text" value="' + esc(appSettings.businessName) + '" data-autofocus aria-describedby="set-biz-err">' +
        '<p class="field-err" id="set-biz-err" hidden></p></div>' +
        '<label class="login-remember"><input type="checkbox" id="set-biz-enabled"' + (appSettings.loyaltyEnabled ? ' checked' : '') + '>' +
        '<span>Loyalty programme enabled</span></label>' +
        '</div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-quiet btn-lg" data-modal-cancel>Cancel</button>' +
        '<button type="submit" class="btn btn-primary btn-lg" id="set-save">Save changes</button></div></form>',
        {
          onOpen: function (modal) {
            $('#set-form', modal).addEventListener('submit', function (ev) {
              ev.preventDefault();
              var nameEl = $('#set-biz-name', modal);
              var name = nameEl.value.trim();
              if (name.length < 2) {
                setFieldError(nameEl, $('#set-biz-err', modal), 'Enter a business name.');
                return;
              }
              setFieldError(nameEl, $('#set-biz-err', modal), '');
              saveLoyaltySettings({
                business_name: name,
                loyalty_enabled: $('#set-biz-enabled', modal).checked
              }, $('#set-save', modal));
            });
          }
        }
      );
    }
  }

  /* -------------------------------------------------------
     18. DELETE (one modal, nothing behind it)
  ------------------------------------------------------- */
  function openDeleteModal(customerId) {
    var c = byId(customerId);
    if (!c) return;
    openModal(
      '<div class="modal-head">' +
      '<div class="modal-danger-icon"><svg class="ico"><use href="#i-trash"></use></svg></div>' +
      '<h2 class="modal-title" id="modal-title">Delete customer?</h2>' +
      '<p class="modal-sub">Are you sure you want to delete ' + esc(c.name) + '? They will no longer appear in the active customer list, ' +
      'and their ' + c.lifetimeVisits + ' recorded ' + (c.lifetimeVisits === 1 ? 'visit' : 'visits') + ' will be hidden from history.</p>' +
      '</div>' +
      '<div class="modal-foot">' +
      '<button class="btn btn-quiet btn-lg" data-modal-cancel data-autofocus>Cancel</button>' +
      '<button class="btn btn-danger btn-lg" data-delete-confirm="' + c.id + '">Delete customer</button>' +
      '</div>'
    );
  }
  async function deleteCustomer(customerId) {
    var c = byId(customerId);

    if (!c || c.status !== 'active') {
      closeModal();
      toast('Customer is no longer active.', 'error');
      return;
    }

    var btn = $('[data-delete-confirm]');
    if (btn) { btn.disabled = true; btn.textContent = 'Removing…'; }

    try {
      const { data, error } = await supabaseClient.rpc('archive_customer', {
        p_customer_id: customerId
      });

      if (error) {
        toast('Could not remove this customer. Check permissions and try again.', 'error');
        return;
      }

      if (!data) {
        toast('Customer archive was not confirmed.', 'error');
        return;
      }

      c.status = 'archived';
      if (state.pagination && state.pagination.customersTotal > 0) {
        state.pagination.customersTotal--;
      }
      loadDashboardSummary(authGeneration);

      closeModal();
      toast(c.name + ' removed from the active list.');

      if (current === 'profile' && currentCustomerId === c.id) {
        navigate('customers');
      } else if (current === 'customers') {
        renderCustomers();
      } else if (current === 'dashboard') {
        renderDashboard();
      }

    } catch (err) {
      toast('Something went wrong while removing the customer.', 'error');
    } finally {
      if (btn && document.contains(btn)) {
        btn.disabled = false;
        btn.textContent = 'Delete customer';
      }
    }
  }

  async function restoreCustomer(customerId) {
    var btn = $('[data-restore-customer="' + customerId + '"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Restoring…'; }

    try {
      const { data, error } = await supabaseClient.rpc('restore_customer', {
        p_customer_id: customerId
      });

      if (error) {
        toast('Could not restore this customer. Check permissions and try again.', 'error');
        return;
      }

      if (!data) {
        toast('Customer restoration was not confirmed.', 'error');
        return;
      }

      upsertCustomerCache(mapCustomerRow(data));
      if (state.pagination) state.pagination.customersTotal++;
      loadDashboardSummary(authGeneration);

      $('#dup-notice').hidden = true;
      $('#dup-notice').innerHTML = '';

      toast(
        data.name + ' has been restored.'
      );

      navigate('profile', data.id);

    } catch (err) {
      toast('Something went wrong while restoring the customer.', 'error');
    } finally {
      if (btn && document.contains(btn)) {
        btn.disabled = false;
        btn.textContent = 'Restore customer';
      }
    }
  }

  /* -------------------------------------------------------
     19. EVENT WIRING
  ------------------------------------------------------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest
      ? e.target.closest(
        '[data-goto],[data-open-customer],[data-add-visit],[data-delete],[data-delete-confirm],[data-modal-cancel],[data-reward-cancel],[data-reward-confirm],[data-complete-reward],[data-new-with],[data-fill],[data-goto-close],[data-restore-customer],[data-load-more],[data-setting]'
      )
      : null;
    if (!t) return;

    if (t.hasAttribute('data-load-more')) {
      var kind = t.getAttribute('data-load-more');
      if (kind === 'customers') loadMoreCustomers(t);
      if (kind === 'visits') loadMoreVisits(t);
      if (kind === 'rewards') loadMoreRewards(t);
      return;
    }
    if (t.hasAttribute('data-setting')) {
      openSettingModal(t.getAttribute('data-setting'));
      return;
    }

    if (t.hasAttribute('data-goto')) { navigate(t.getAttribute('data-goto')); return; }

    if (t.hasAttribute('data-goto-close')) {
      var dest = t.getAttribute('data-goto-close');
      closeModal(true);
      navigate(dest, t.getAttribute('data-customer') || undefined);
      return;
    }
    if (t.hasAttribute('data-open-customer')) { navigate('profile', t.getAttribute('data-open-customer')); return; }
    if (t.hasAttribute('data-restore-customer')) {
      restoreCustomer(
        t.getAttribute('data-restore-customer')
      );
      return;
    }
    if (t.hasAttribute('data-add-visit')) { addVisit(t.getAttribute('data-add-visit'), t); return; }
    if (t.hasAttribute('data-complete-reward')) {
      var cid = t.getAttribute('data-complete-reward');
      var cycleLen = getCycleLength();
      var qualVisit = state.visits.filter(function (v) {
        return v.customerId === cid && (!v.cyclePosition || v.cyclePosition >= cycleLen);
      })[0] || state.visits.filter(function (v) { return v.customerId === cid; })[0];

      if (qualVisit) {
        openRewardModal(cid, qualVisit.id);
      } else {
        loadCustomerHistory(cid).then(function () {
          var fetched = state.visits.filter(function (v) { return v.customerId === cid; })[0];
          openRewardModal(cid, fetched ? fetched.id : null);
        });
      }
      return;
    }
    if (t.hasAttribute('data-delete')) { openDeleteModal(t.getAttribute('data-delete')); return; }
    if (t.hasAttribute('data-delete-confirm')) { deleteCustomer(t.getAttribute('data-delete-confirm')); return; }
    if (t.hasAttribute('data-modal-cancel')) { closeModal(); return; }
    if (t.hasAttribute('data-reward-cancel')) {
      closeModal();
      toast('Reward cancelled. Nothing was recorded.', 'info');
      navigate('profile', currentCustomerId);
      return;
    }
    if (t.hasAttribute('data-reward-confirm')) {
      confirmReward(t.getAttribute('data-reward-confirm'), t.getAttribute('data-visit'));
      return;
    }
    if (t.hasAttribute('data-new-with')) {
      navigate('add-customer');
      resetAddCustomer(t.getAttribute('data-new-with'));
      $('#add-name').focus();
      return;
    }
    if (t.hasAttribute('data-fill')) {
      $('#search-phone').value = t.getAttribute('data-fill');
      runSearch();
      return;
    }

  });

  // Login — Supabase authentication
  var authGeneration = 0;
  var authRestorePromise = null;

  function classifyLoginError(error) {
    if (!error) return 'Unable to sign in right now. Please try again.';
    var msg = String(error.message || '').toLowerCase();
    var name = String(error.name || '');

    if (
      name === 'AuthRetryableFetchError' ||
      msg.indexOf('failed to fetch') > -1 ||
      msg.indexOf('network') > -1 ||
      msg.indexOf('fetch') > -1
    ) {
      return 'Unable to reach the server. Check your internet connection and try again.';
    }
    if (error.status === 429 || msg.indexOf('rate limit') > -1 || msg.indexOf('too many') > -1) {
      return 'Too many sign-in attempts. Please wait a moment and try again.';
    }
    if (msg.indexOf('email not confirmed') > -1 || msg.indexOf('not confirmed') > -1) {
      return 'Your email address is not confirmed yet. Check your inbox or contact the owner.';
    }
    if (
      error.status === 400 ||
      msg.indexOf('invalid login credentials') > -1 ||
      msg.indexOf('invalid_credentials') > -1
    ) {
      return 'Invalid email or password.';
    }
    if (
      error.status === 401 ||
      msg.indexOf('invalid api key') > -1 ||
      msg.indexOf('apikey') > -1
    ) {
      return error.message ? 'Authentication error: ' + error.message : 'Invalid Supabase API key or unauthorized request.';
    }
    if (error.message) {
      return error.message;
    }
    return 'Unable to sign in right now. Please try again.';
  }

  $('#login-form').addEventListener('submit', async function (e) {
    e.preventDefault();

    var btn = $('#login-submit');
    var userInput = $('#login-user');
    var passInput = $('#login-pass');

    var email = userInput.value.trim();
    var password = passInput.value;

    if (!email) {
      toast('Please enter your email address.', 'error');
      userInput.focus();
      return;
    }

    if (!password) {
      toast('Please enter your password.', 'error');
      passInput.focus();
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span>Signing in…</span>';
    var myGen = ++authGeneration;

    try {
      const { error } = await supabaseClient.auth.signInWithPassword({
        email: email,
        password: password
      });

      if (myGen !== authGeneration) return;

      if (error) {
        console.error('Login failed:', error.status || error.name || 'auth_error');
        toast(classifyLoginError(error), 'error');
        passInput.focus();
        return;
      }

      var staffLoaded = await loadAuthenticatedStaff(myGen);
      if (!staffLoaded || myGen !== authGeneration) {
        return;
      }

      passInput.value = '';
      toast('Signed in. Have a good shift.');

    } catch (err) {
      console.error('Unexpected login error:', err && err.name ? err.name : 'unknown');
      toast('Unable to reach the server. Please try again.', 'error');

    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span>Sign In</span><span class="login-arrow">→</span>';
    }
  });

  $('#toggle-pass').addEventListener('click', function () {
    var input = $('#login-pass');
    var showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    this.setAttribute('aria-pressed', String(!showing));
    this.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    this.innerHTML = '<svg class="ico"><use href="#i-eye"></use></svg>';
  });

  // Forgot password modal
  function openForgotPasswordModal() {
    var prefill = ($('#login-user').value || '').trim();
    openModal(
      '<div class="modal-head">' +
      '<h2 class="modal-title" id="modal-title">Reset password</h2>' +
      '<p class="modal-sub">Enter your staff email address to receive a password reset link.</p>' +
      '</div>' +
      '<form id="forgot-form" novalidate>' +
      '<div class="modal-body">' +
      '<div class="field" style="margin:0">' +
      '<label for="forgot-email">Email address</label>' +
      '<input id="forgot-email" type="email" autocomplete="email" placeholder="staff@example.com" value="' + esc(prefill) + '" data-autofocus aria-describedby="forgot-email-err">' +
      '<p class="field-err" id="forgot-email-err" hidden></p>' +
      '</div>' +
      '</div>' +
      '<div class="modal-foot">' +
      '<button type="button" class="btn btn-quiet btn-lg" data-modal-cancel>Cancel</button>' +
      '<button type="submit" class="btn btn-primary btn-lg" id="forgot-submit">Send reset link</button>' +
      '</div>' +
      '</form>',
      {
        onOpen: function (modal) {
          var form = $('#forgot-form', modal);
          var emailEl = $('#forgot-email', modal);
          var errEl = $('#forgot-email-err', modal);
          var submitBtn = $('#forgot-submit', modal);

          form.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            var email = emailEl.value.trim();
            if (!email || email.indexOf('@') === -1) {
              setFieldError(emailEl, errEl, 'Enter a valid email address.');
              emailEl.focus();
              return;
            }
            setFieldError(emailEl, errEl, '');
            submitBtn.disabled = true;
            submitBtn.textContent = 'Sending…';

            try {
              var redirectUrl = window.location.origin && window.location.origin !== 'null'
                ? window.location.origin + window.location.pathname
                : undefined;
              const { error } = await supabaseClient.auth.resetPasswordForEmail(
                email,
                redirectUrl ? { redirectTo: redirectUrl } : undefined
              );

              if (error) {
                if (error.status === 429) {
                  toast('Too many reset requests. Please wait a moment.', 'error');
                } else {
                  toast(classifyLoginError(error), 'error');
                }
                submitBtn.disabled = false;
                submitBtn.textContent = 'Send reset link';
                return;
              }

              closeModal(true);
              toast('If an account exists for that email, a reset link has been sent.', 'info');
            } catch (err) {
              console.error('Password reset error:', err && err.name ? err.name : 'unknown');
              toast('Unable to send reset link. Check your connection.', 'error');
              submitBtn.disabled = false;
              submitBtn.textContent = 'Send reset link';
            }
          });
        }
      }
    );
  }

  function openPasswordRecoveryModal() {
    openModal(
      '<div class="modal-head">' +
      '<h2 class="modal-title" id="modal-title">Set new password</h2>' +
      '<p class="modal-sub">Enter a new password for your staff account.</p>' +
      '</div>' +
      '<form id="recovery-form" novalidate>' +
      '<div class="modal-body">' +
      '<div class="field" style="margin:0">' +
      '<label for="recovery-pass">New password</label>' +
      '<input id="recovery-pass" type="password" autocomplete="new-password" placeholder="At least 6 characters" data-autofocus aria-describedby="recovery-pass-err">' +
      '<p class="field-err" id="recovery-pass-err" hidden></p>' +
      '</div>' +
      '</div>' +
      '<div class="modal-foot">' +
      '<button type="button" class="btn btn-quiet btn-lg" data-modal-cancel>Cancel</button>' +
      '<button type="submit" class="btn btn-primary btn-lg" id="recovery-submit">Update password</button>' +
      '</div>' +
      '</form>',
      {
        onOpen: function (modal) {
          var form = $('#recovery-form', modal);
          var passEl = $('#recovery-pass', modal);
          var errEl = $('#recovery-pass-err', modal);
          var submitBtn = $('#recovery-submit', modal);

          form.addEventListener('submit', async function (ev) {
            ev.preventDefault();
            var newPass = passEl.value;
            if (!newPass || newPass.length < 6) {
              setFieldError(passEl, errEl, 'Password must be at least 6 characters.');
              passEl.focus();
              return;
            }
            setFieldError(passEl, errEl, '');
            submitBtn.disabled = true;
            submitBtn.textContent = 'Updating…';

            try {
              const { error } = await supabaseClient.auth.updateUser({ password: newPass });
              if (error) {
                setFieldError(passEl, errEl, error.message || 'Could not update password.');
                submitBtn.disabled = false;
                submitBtn.textContent = 'Update password';
                return;
              }
              closeModal(true);
              toast('Password updated. You are signed in.');
              await loadAuthenticatedStaff(++authGeneration);
            } catch (err) {
              toast('Unable to update password. Please try again.', 'error');
              submitBtn.disabled = false;
              submitBtn.textContent = 'Update password';
            }
          });
        }
      }
    );
  }

  var forgotBtn = $('#forgot-pass-btn');
  if (forgotBtn) {
    forgotBtn.addEventListener('click', openForgotPasswordModal);
  }

  // Logout — Supabase
  var logoutBtn = $('#logout-btn');

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      var btn = logoutBtn;
      btn.disabled = true;
      authGeneration++;

      try {
        const { error } = await supabaseClient.auth.signOut({
          scope: 'local'
        });

        if (error) {
          console.error('Logout error:', error.status || error.name || 'logout_error');
          toast('Could not sign out. Please try again.', 'error');
          return;
        }

        clearAppState();
        closeModal(true);
        showLoginScreen();
        if (window.location.hash !== '#login') {
          history.replaceState({ screen: 'login' }, '', '#login');
        }
        toast('You have been signed out.');

      } catch (err) {
        console.error('Unexpected logout error:', err && err.name ? err.name : 'unknown');
        toast('Something went wrong while signing out.', 'error');

      } finally {
        btn.disabled = false;
      }
    });
  }

  // Navigation drawer
  $('#sb-open').addEventListener('click', openNav);
  $('#sb-close').addEventListener('click', closeNav);
  $('#sb-scrim').addEventListener('click', closeNav);

  // Search
  $('#search-form').addEventListener('submit', function (e) { e.preventDefault(); runSearch(); });
  $('#search-phone').addEventListener('input', function () {
    this.value = this.value.replace(/\D/g, '').slice(0, 10);
  });

  // Add customer
  var addForm = $('#add-form');

  if (addForm) {
    addForm.onsubmit = function (e) {
      e.preventDefault();
      e.stopPropagation();

      submitAddCustomer();

      return false;
    };
  }

  $('#add-phone').addEventListener('input', function () {
    this.value = this.value.replace(/\D/g, '').slice(0, 10);
    $('#dup-notice').hidden = true;
  });

  // Customer name autocomplete
  var addNameEl = $('#add-name');
  var addSuggestEl = $('#add-name-suggest');
  if (addNameEl && addSuggestEl) {
    addNameEl.addEventListener('input', function () {
      clearTimeout(suggestTimer);
      var val = addNameEl.value;
      if (val.trim().length < 2) {
        suggestSeq++;
        hideNameSuggestions();
        return;
      }
      suggestTimer = setTimeout(function () {
        fetchNameSuggestions(val);
      }, 280);
    });

    addNameEl.addEventListener('keydown', function (e) {
      if (addSuggestEl.hidden || !suggestItems.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        suggestIndex = (suggestIndex + 1) % suggestItems.length;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        suggestIndex = suggestIndex <= 0 ? suggestItems.length - 1 : suggestIndex - 1;
      } else if (e.key === 'Enter' && suggestIndex >= 0) {
        e.preventDefault();
        selectNameSuggestion(suggestItems[suggestIndex]);
        return;
      } else if (e.key === 'Escape') {
        hideNameSuggestions();
        return;
      } else {
        return;
      }

      var opts = $$('.suggest-item', addSuggestEl);
      opts.forEach(function (el, idx) {
        el.setAttribute('aria-selected', idx === suggestIndex ? 'true' : 'false');
      });
      if (suggestIndex >= 0) {
        addNameEl.setAttribute('aria-activedescendant', 'suggest-opt-' + suggestIndex);
      }
    });

    addNameEl.addEventListener('blur', function () {
      setTimeout(hideNameSuggestions, 160);
    });

    addSuggestEl.addEventListener('mousedown', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-suggest-idx]') : null;
      if (!btn) return;
      e.preventDefault();
      var idx = Number(btn.getAttribute('data-suggest-idx'));
      selectNameSuggestion(suggestItems[idx]);
    });
  }

  // Profile
  $('#profile-back').addEventListener('click', function () { navigate('customers'); });

  // Filters
  $('#cust-filter').addEventListener('input', function () {
    renderCustomers();
    clearTimeout(custSearchTimer);
    var q = this.value.trim();
    if (q.length >= 2) {
      custSearchTimer = setTimeout(function () { searchCustomersServer(q); }, 280);
    }
  });
  $('#cust-sort').addEventListener('change', renderCustomers);
  $('#visit-filter').addEventListener('input', renderVisits);
  $('#visit-date').addEventListener('change', renderVisits);
  $('#visit-clear').addEventListener('click', function () {
    $('#visit-filter').value = ''; $('#visit-date').value = ''; renderVisits();
  });

  // Reports
  if ($('#reports-month')) $('#reports-month').addEventListener('change', renderReports);
  if ($('#reports-refresh')) $('#reports-refresh').addEventListener('click', renderReports);
  if ($('#reports-export')) $('#reports-export').addEventListener('click', exportReportsCsv);

  document.addEventListener('change', async function (e) {
    var target = e.target;
    if (!target || target.id !== 'search-whatsapp-opt-in') return;
    var customerId = target.getAttribute('data-wa-customer-id');
    if (!customerId) return;
    var desired = Boolean(target.checked);
    target.disabled = true;
    var updated = await saveWhatsAppConsent(customerId, desired, 'find_customer');
    target.disabled = false;
    var statusEl = $('#search-wa-status');
    if (!updated) {
      target.checked = !desired;
      return;
    }
    if (statusEl) {
      statusEl.textContent = desired ? 'WhatsApp updates: Opted in' : 'WhatsApp updates: Withdrawn';
    }
    toast(desired ? 'WhatsApp consent saved.' : 'WhatsApp consent withdrawn.', 'success');
  });

  /* -------------------------------------------------------
    20. BOOT
 ------------------------------------------------------- */
  function clearAppState() {
    state.customers = [];
    state.visits = [];
    state.rewards = [];
    state.pagination = { customersTotal: 0, visitsTotal: 0, rewardsTotal: 0 };
    state.dashboard = null;
    lastReportData = null;
    window.currentStaff = null;
    currentCustomerId = null;
    current = 'dashboard';
    busy = false;
    addBusy = false;
    searchBusy = false;
    suggestSeq++;
    custSearchSeq++;
    hideNameSuggestions();

    var clearIds = [
      '#dash-metrics', '#dash-recent', '#dash-near',
      '#customers-body', '#visits-body', '#rewards-body',
      '#profile-body', '#search-result', '#reports-body'
    ];
    clearIds.forEach(function (sel) {
      var el = $(sel);
      if (el) el.innerHTML = '';
    });

    if ($('#staff-name')) $('#staff-name').textContent = 'Staff';
    if ($('#staff-email')) $('#staff-email').textContent = 'Staff account';
    if ($('#staff-avatar')) $('#staff-avatar').textContent = 'PK';
    if ($('#login-pass')) $('#login-pass').value = '';
  }

  function showLoginScreen() {
    closeModal(true);
    $('#app').hidden = true;
    $('#screen-login').hidden = false;

    closeNav();
    window.scrollTo(0, 0);
  }

  function showAppScreen() {
    $('#screen-login').hidden = true;
    $('#app').hidden = false;
  }

  async function loadAuthenticatedStaff(expectedGen) {
    var gen = expectedGen !== undefined ? expectedGen : authGeneration;

    /*
      First check the locally persisted session.
    */
    const {
      data: sessionData,
      error: sessionError
    } = await supabaseClient.auth.getSession();

    if (gen !== authGeneration) return false;

    if (sessionError) {
      console.error('Session check failed:', sessionError.status || sessionError.name || 'session_error');
      clearAppState();
      showLoginScreen();
      return false;
    }

    if (!sessionData.session) {
      clearAppState();
      showLoginScreen();
      return false;
    }

    /*
      Now ask Supabase Auth for the verified user.
    */
    const {
      data: { user },
      error: userError
    } = await supabaseClient.auth.getUser();

    if (gen !== authGeneration) return false;

    if (userError || !user) {
      console.error('Unable to verify authenticated user:', userError ? (userError.status || userError.name) : 'no_user');
      await supabaseClient.auth.signOut({ scope: 'local' });
      if (gen !== authGeneration) return false;
      clearAppState();
      toast('Your session has expired. Please sign in again.', 'error');
      showLoginScreen();
      return false;
    }

    /*
      Load application-specific staff profile.
    */
    const {
      data: profile,
      error: profileError
    } = await supabaseClient
      .from('staff_profiles')
      .select('user_id, full_name, role, is_active')
      .eq('user_id', user.id)
      .maybeSingle();

    if (gen !== authGeneration) return false;

    if (profileError) {
      console.error('Unable to load staff profile:', profileError.code || profileError.message);
      clearAppState();
      toast('Unable to load your staff profile. Please try again.', 'error');
      showLoginScreen();
      return false;
    }

    if (!profile) {
      console.error('No staff profile found for authenticated user.');
      toast('Your staff account is not configured.', 'error');
      await supabaseClient.auth.signOut({ scope: 'local' });
      if (gen !== authGeneration) return false;
      clearAppState();
      showLoginScreen();
      return false;
    }

    if (!profile.is_active) {
      console.error('Staff account is inactive.');
      toast('Your staff account is inactive.', 'error');
      await supabaseClient.auth.signOut({ scope: 'local' });
      if (gen !== authGeneration) return false;
      clearAppState();
      showLoginScreen();
      return false;
    }

    /*
      Store trusted application profile.
    */
    window.currentStaff = {
      userId: profile.user_id,
      email: user.email,
      fullName: profile.full_name,
      role: profile.role,
      isActive: profile.is_active
    };

    /*
      Update staff identity in sidebar.
    */
    $('#staff-name').textContent = window.currentStaff.fullName;
    $('#staff-email').textContent = window.currentStaff.email;
    $('#staff-avatar').textContent = initials(window.currentStaff.fullName);

    var dataLoaded = await loadAppData(gen);

    if (gen !== authGeneration) return false;

    if (!dataLoaded) {
      clearAppState();
      showLoginScreen();
      return false;
    }

    var initialRoute = parseRouteFromHash();
    showAppScreen();

    if (initialRoute.screen !== 'dashboard') {
      history.replaceState({ screen: 'dashboard', arg: null }, '', '#dashboard');
      navigate(initialRoute.screen, initialRoute.arg);
    } else {
      navigate('dashboard', null, { replace: true });
    }

    return true;
  }

  async function restoreAuthSession() {
    if (authRestorePromise) return authRestorePromise;

    var gen = authGeneration;
    authRestorePromise = (async function () {
      try {
        return await loadAuthenticatedStaff(gen);
      } catch (err) {
        console.error('Unexpected authentication error:', err && err.name ? err.name : 'unknown');
        if (gen === authGeneration) {
          clearAppState();
          showLoginScreen();
        }
        return false;
      } finally {
        authRestorePromise = null;
      }
    })();

    return authRestorePromise;
  }

  $('#dash-date').textContent = fmtDate(getToday());

  restoreAuthSession();

  supabaseClient.auth.onAuthStateChange(function (event, session) {
    if (event === 'INITIAL_SESSION') {
      return;
    }

    if (event === 'PASSWORD_RECOVERY') {
      showLoginScreen();
      openPasswordRecoveryModal();
      return;
    }

    if (event === 'SIGNED_OUT') {
      authGeneration++;
      clearAppState();
      showLoginScreen();
      return;
    }

    if (event === 'TOKEN_REFRESHED' && !session) {
      authGeneration++;
      clearAppState();
      toast('Your session has expired. Please sign in again.', 'error');
      showLoginScreen();
      return;
    }
  });

})();

