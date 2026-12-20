window.TC = window.TC || {};

window.TC.app = {
    state: {
        initialized: false,
        appCode: '',
        apps: [],
        viewMode: 'cycle', // 'cycle' | 'master'
        cycleId: null,
        viewingArchivedCycle: null,
        statusFilter: 'ALL',
        masterStatusFilter: 'ALL', // 'ALL' | 'ACTIVE' | 'INACTIVE'
        moduleFilter: 'ALL',
        testerFilter: 'ALL',
        allCases: [],
        cycles: [],
        testers: [],
        allTesters: [],
        knownTesters: [],
        executions: [],
        activeCycleAllExecutions: [],
        activeCycleCaseIds: new Set(),
        selectedMasterIds: new Set()
    },

    init: async function() {
        if (window.TC.i18n && !TC.i18n.loaded) {
            await TC.i18n.load();
        }
        await this.reloadTesters();

        const apps = await TC.api.getApps();
        this.state.apps = Array.isArray(apps) ? apps : [];
        if (this.state.apps.length > 0) {
            this.renderAppSelect(this.state.apps[0]);
            await this.initData();
        } else {
            this.renderAppSelect('');
            this._renderNoAppState();
        }
        this.state.initialized = true;
    },

    reloadTesters: async function() {
        const all = await TC.api.getTesters(true);
        this.state.allTesters = Array.isArray(all) ? all : [];
        this.state.testers = this.state.allTesters.filter(t => t.is_active);
        this.renderHeaderTesterSelect();
    },

    getTesterName: function(code) {
        const clean = (code || '').trim().toUpperCase();
        if (!clean) return '';
        const found = (this.state.allTesters || []).find(t => (t.code || '').trim().toUpperCase() === clean);
        return found ? found.name : '';
    },

    renderHeaderTesterSelect: function() {
        const sel = document.getElementById('sel-header-tester');
        if (!sel) return;
        const saved = (localStorage.getItem('tc_tester') || '').trim().toUpperCase();
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        sel.innerHTML = TC.modals.buildTesterOptionsHtml(saved, t('tc_none', '—'));
        if (saved && Array.from(sel.options).some(o => o.value === saved)) {
            sel.value = saved;
        }
    },

    _knownTesterCodes: function() {
        const codes = new Set();
        for (const t of this.state.allTesters || []) {
            const c = (t.code || '').trim().toUpperCase();
            if (c) codes.add(c);
        }
        return Array.from(codes).sort((a, b) => b.length - a.length);
    },

    _cycleNameHasTester: function(cycleName, code) {
        const cleanCode = (code || '').trim().toUpperCase();
        const nameUp = (cycleName || '').trim().toUpperCase();
        if (!cleanCode || !nameUp) return false;
        const escaped = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[^A-Z0-9])${escaped}([^A-Z0-9]|$)`).test(nameUp);
    },

    resolveTesterForCycle: function(cycleObj, execs = null) {
        if (!cycleObj) return '';
        const list = Array.isArray(execs) ? execs : [];

        // 1. Häufigster Tester in den Ausführungen (tested_by vor planned_tester)
        const counts = {};
        for (const ex of list) {
            const owner = (ex.tested_by || ex.planned_tester || '').trim().toUpperCase();
            if (owner) counts[owner] = (counts[owner] || 0) + 1;
        }
        const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        if (ranked.length === 1) return ranked[0][0];
        if (ranked.length > 1) {
            const topCount = ranked[0][1];
            const tied = ranked.filter(r => r[1] === topCount).map(r => r[0]);
            if (tied.length === 1) return tied[0];
            const nameHit = tied.find(code => this._cycleNameHasTester(cycleObj.name, code));
            return nameHit || tied[0];
        }

        // 2. Fallback: einziges Kürzel aus cycle.testers
        const cycTesters = (cycleObj.testers || []).map(c => (c || '').trim().toUpperCase()).filter(Boolean);
        if (cycTesters.length === 1) return cycTesters[0];

        // 3. Fallback: bekanntes Tester-Kürzel im Zyklusnamen (z. B. PS-Test-01)
        for (const code of this._knownTesterCodes()) {
            if (this._cycleNameHasTester(cycleObj.name, code)) return code;
        }
        return '';
    },

    findLatestOpenCycleForTester: function(testerCode) {
        const code = (testerCode || '').trim().toUpperCase();
        if (!code) return null;
        const openCycles = (this.state.cycles || []).filter(c => !c.is_archived && !c.is_closed);

        // Priorität 1: Zyklusname enthält das Kürzel oder ausschließlich dieser Tester
        const primary = openCycles.find(c => {
            const cycTesters = (c.testers || []).map(t => (t || '').trim().toUpperCase()).filter(Boolean);
            return this._cycleNameHasTester(c.name, code) || (cycTesters.length === 1 && cycTesters[0] === code);
        });
        if (primary) return primary;

        // Priorität 2: jüngster offener Zyklus mit Beteiligung dieses Testers
        return openCycles.find(c => {
            const cycTesters = (c.testers || []).map(t => (t || '').trim().toUpperCase()).filter(Boolean);
            return cycTesters.includes(code);
        }) || null;
    },

    _applyHeaderTester: function(code) {
        const clean = (code || '').trim().toUpperCase();
        const sel = document.getElementById('sel-header-tester');
        if (!sel) return;
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        sel.innerHTML = TC.modals.buildTesterOptionsHtml(clean, t('tc_none', '—'));
        sel.value = clean;
        localStorage.setItem('tc_tester', clean);
    },

    _resetTableTesterFilterIfMissing: function() {
        const testerSel = document.getElementById('sel-tester');
        const currentFilter = (this.state.testerFilter || 'ALL').toUpperCase();
        if (currentFilter === 'ALL' || currentFilter === 'UNASSIGNED') return;
        const present = new Set();
        for (const ex of this.state.activeCycleAllExecutions || []) {
            if (ex.planned_tester) present.add(ex.planned_tester.trim().toUpperCase());
            if (ex.tested_by) present.add(ex.tested_by.trim().toUpperCase());
        }
        if (!present.has(currentFilter)) {
            this.state.testerFilter = 'ALL';
            if (testerSel) testerSel.value = 'ALL';
        }
    },

    _getNoCycleAssignedMsg: function(testerCode = null) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const raw = testerCode !== null
            ? testerCode
            : (document.getElementById('sel-header-tester')?.value || '');
        const code = raw.trim().toUpperCase();
        const base = t('tc_no_cycle_assigned', 'Kein Testzyklus zugewiesen');
        if (!code) return base;
        const name = this.getTesterName(code);
        return `${base} (${name ? `${code} – ${name}` : code})`;
    },

    renderCycleSelectOptions: function(noCycleTesterCode = null) {
        const cycSel = document.getElementById('sel-cycle');
        if (!cycSel) return;
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);

        if (this.state.viewingArchivedCycle) {
            const arch = this.state.viewingArchivedCycle;
            const activeOpts = (this.state.cycles || []).map(c =>
                `<option value="${c.id}">${TC.ui.escapeHtml(c.name)} (${c.counts.OK}/${c.total} OK)</option>`
            ).join('');
            cycSel.innerHTML = `<option value="ARCH:${arch.id}" selected>[Archiv] ${TC.ui.escapeHtml(arch.name)}</option>` + activeOpts;
            return;
        }

        if (!this.state.cycles || this.state.cycles.length === 0) {
            cycSel.innerHTML = `<option value="">${TC.ui.escapeHtml(t('tc_no_active_cycle', '-- Kein aktiver Zyklus --'))}</option>`;
            return;
        }

        const placeholderHtml = noCycleTesterCode !== null
            ? `<option value="" selected>-- ${TC.ui.escapeHtml(t('tc_no_cycle_assigned', 'Kein Testzyklus zugewiesen'))}${noCycleTesterCode ? ` (${TC.ui.escapeHtml(noCycleTesterCode)})` : ''} --</option>`
            : '';

        const cycleOpts = this.state.cycles.map(c => {
            const suffix = c.is_closed ? ` [${t('tc_cycle_closed', 'Geschlossen')}]` : '';
            const selected = (noCycleTesterCode === null && c.id === this.state.cycleId) ? 'selected' : '';
            return `<option value="${c.id}" ${selected}>${TC.ui.escapeHtml(c.name)}${TC.ui.escapeHtml(suffix)} (${c.counts.OK}/${c.total} OK)</option>`;
        }).join('');

        cycSel.innerHTML = placeholderHtml + cycleOpts;
    },

    _clearActiveCycleSelection: function(testerCode = '') {
        this.state.viewingArchivedCycle = null;
        this.state.cycleId = null;
        this.state.executions = [];
        this.state.activeCycleAllExecutions = [];
        this.state.activeCycleCaseIds = new Set();
        this.state.testerFilter = 'ALL';

        const testerSel = document.getElementById('sel-tester');
        if (testerSel) testerSel.value = 'ALL';

        this._updateArchivedBanner();
        this.renderCycleSelectOptions(testerCode);
        this.updateKpiBadges(null);
        this.rebuildTesterSelect([]);

        if (this.state.viewMode === 'master') {
            this.renderMasterView();
        } else {
            TC.ui.renderExecutionsTable([], false, this._getNoCycleAssignedMsg(testerCode));
        }
    },

    saveHeaderTester: async function() {
        const sel = document.getElementById('sel-header-tester');
        const val = (sel?.value || '').trim().toUpperCase();
        localStorage.setItem('tc_tester', val);
        if (!val) return;

        const targetCycle = this.findLatestOpenCycleForTester(val);
        if (!targetCycle) {
            this._clearActiveCycleSelection(val);
            return;
        }
        if (this.state.cycleId === targetCycle.id && !this.state.viewingArchivedCycle) return;

        const wasArchived = Boolean(this.state.viewingArchivedCycle);
        this.state.viewingArchivedCycle = null;
        this.state.cycleId = targetCycle.id;

        if (wasArchived) {
            await this.reloadCyclesAndExecutions();
        } else {
            this.renderCycleSelectOptions();
            this._updateArchivedBanner();
            this.updateKpiBadges();
            await this.refreshActiveCycleCaseIds();
            this._resetTableTesterFilterIfMissing();
            await this.loadExecutions();
        }
        if (this.state.viewMode === 'master') {
            this.renderMasterView();
        }
    },

    renderAppSelect: function(selectedCode) {
        const appSel = document.getElementById('sel-app');
        if (!appSel) return;
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const uniqueApps = Array.from(new Set([...(this.state.apps || []), selectedCode].filter(Boolean)));
        this.state.apps = uniqueApps;
        if (uniqueApps.length === 0) {
            appSel.innerHTML = `<option value="">-- ${TC.ui.escapeHtml(t('tc_no_app', 'Keine App'))} --</option>`;
            this.state.appCode = '';
            return;
        }
        const chosen = selectedCode && uniqueApps.includes(selectedCode) ? selectedCode : uniqueApps[0];
        appSel.innerHTML = uniqueApps.map(a => `<option value="${TC.ui.escapeHtml(a)}">${TC.ui.escapeHtml(a)}</option>`).join('');
        appSel.value = chosen;
        this.state.appCode = chosen;
    },

    _renderNoAppState: function() {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        this.state.allCases = [];
        this.state.cycles = [];
        this.state.cycleId = null;
        this.state.viewingArchivedCycle = null;
        this.state.executions = [];
        this.state.activeCycleAllExecutions = [];
        this.state.activeCycleCaseIds = new Set();
        this.updateMasterBadges();
        this.rebuildModuleSelect();
        this.rebuildAllTesterDropdowns();
        this.renderCycleSelectOptions();
        this.updateKpiBadges(null);
        this._updateArchivedBanner();

        const hint = t('tc_no_app_hint', 'Noch keine App angelegt. Klicke oben auf "+" neben App oder auf "Testfall +", um zu starten.');
        if (this.state.viewMode === 'master') {
            TC.ui.renderTableHeader('master');
            const tbody = document.getElementById('tc-tbody');
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5 text-muted"><i class="bi bi-app-indicator d-block fs-4 mb-2 text-secondary"></i><span class="fw-semibold">${TC.ui.escapeHtml(hint)}</span></td></tr>`;
            }
        } else {
            TC.ui.renderExecutionsTable([], false, hint);
        }
    },

    registerAndSelectApp: async function(newCode) {
        const cleanCode = (newCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (!cleanCode) return false;
        this.renderAppSelect(cleanCode);
        this.state.cycleId = null;
        this.state.viewingArchivedCycle = null;
        this.state.moduleFilter = 'ALL';
        this.state.selectedMasterIds.clear();
        await this.initData();
        return true;
    },

    initData: async function() {
        await this.reloadTesters();
        if (!this.state.appCode) {
            this._renderNoAppState();
            return;
        }
        this.state.allCases = await TC.api.getCases(this.state.appCode, true);
        const validIds = new Set(this.state.allCases.map(c => c.id));
        this.state.selectedMasterIds.forEach(id => {
            if (!validIds.has(id)) this.state.selectedMasterIds.delete(id);
        });

        this.updateMasterBadges();
        this.rebuildModuleSelect();
        this.rebuildAllTesterDropdowns();
        await this.reloadCyclesAndExecutions();
        if (this.state.viewMode === 'master') {
            this.renderMasterView();
        }
    },

    setViewMode: function(mode) {
        this.state.viewMode = mode === 'master' ? 'master' : 'cycle';

        document.querySelectorAll('#view-mode-switch button').forEach(btn => {
            const active = btn.getAttribute('data-view') === this.state.viewMode;
            btn.classList.toggle('btn-primary', active);
            btn.classList.toggle('active', active);
            btn.classList.toggle('btn-outline-primary', !active);
        });

        const cycleBar = document.getElementById('status-filter-bar');
        const masterBar = document.getElementById('master-filter-bar');
        const poolBar = document.getElementById('master-pool-filter-bar');
        const bulkBar = document.getElementById('master-bulk-bar');

        if (this.state.viewMode === 'master') {
            cycleBar?.classList.add('d-none');
            masterBar?.classList.remove('d-none');
            masterBar?.classList.add('d-flex');
            poolBar?.classList.remove('d-none');
            poolBar?.classList.add('d-flex');
            bulkBar?.classList.remove('d-none');
            bulkBar?.classList.add('d-flex');
            this.renderMasterView();
        } else {
            masterBar?.classList.add('d-none');
            masterBar?.classList.remove('d-flex');
            poolBar?.classList.add('d-none');
            poolBar?.classList.remove('d-flex');
            bulkBar?.classList.add('d-none');
            bulkBar?.classList.remove('d-flex');
            cycleBar?.classList.remove('d-none');
            this.loadExecutions();
        }
    },

    updateMasterBadges: function() {
        const all = this.state.allCases || [];
        const activeCount = all.filter(c => c.is_active).length;
        const inactiveCount = all.length - activeCount;

        const elTotal = document.getElementById('cnt-master-total');
        const elMAll = document.getElementById('cnt-m-all');
        const elMAct = document.getElementById('cnt-m-active');
        const elMInact = document.getElementById('cnt-m-inactive');
        const elSel = document.getElementById('cnt-master-selected');

        if (elTotal) elTotal.innerText = all.length;
        if (elMAll) elMAll.innerText = all.length;
        if (elMAct) elMAct.innerText = activeCount;
        if (elMInact) elMInact.innerText = inactiveCount;
        if (elSel) elSel.innerText = this.state.selectedMasterIds.size;
    },

    rebuildModuleSelect: function() {
        const modSel = document.getElementById('sel-module');
        if (!modSel) return;

        const previous = this.state.moduleFilter || modSel.value || 'ALL';
        const counts = {};
        for (const c of this.state.allCases) {
            const m = c.module || 'General';
            counts[m] = (counts[m] || 0) + 1;
        }
        const modules = Object.keys(counts).sort((a, b) => a.localeCompare(b));
        const allLabel = window.TC.i18n ? TC.i18n.t('tc_all_modules', 'Alle Module') : 'Alle Module';

        modSel.innerHTML =
            `<option value="ALL">${TC.ui.escapeHtml(allLabel)} (${this.state.allCases.length})</option>` +
            modules.map(m => `<option value="${TC.ui.escapeHtml(m)}">${TC.ui.escapeHtml(m)} (${counts[m]})</option>`).join('');

        if (previous !== 'ALL' && modules.includes(previous)) {
            modSel.value = previous;
            this.state.moduleFilter = previous;
        } else {
            modSel.value = 'ALL';
            this.state.moduleFilter = 'ALL';
        }
    },

    rebuildAllTesterDropdowns: function() {
        this.renderHeaderTesterSelect();
        this.rebuildTesterSelect(this.state.executions || []);

        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const allLabel = t('tc_all_testers', 'Alle Tester');
        const noneLabel = t('tc_none', '—');
        const noDefLabel = t('tc_no_tester_default', '(ohne Vorgabe)');

        const buildFilterOpts = (selected, firstVal, firstLbl) => {
            const codes = new Set();
            for (const row of this.state.testers || []) {
                codes.add((row.code || '').trim().toUpperCase());
            }
            for (const c of this.state.allCases || []) {
                for (const inv of c.involved_testers || []) codes.add(inv);
            }
            const sorted = Array.from(codes).filter(Boolean).sort((a, b) => a.localeCompare(b));
            let html = `<option value="${TC.ui.escapeHtml(firstVal)}">${TC.ui.escapeHtml(firstLbl)}</option>`;
            for (const code of sorted) {
                const nm = this.getTesterName(code);
                const lbl = nm ? `${code} – ${nm}` : code;
                html += `<option value="${TC.ui.escapeHtml(code)}" ${code === selected ? 'selected' : ''}>${TC.ui.escapeHtml(lbl)}</option>`;
            }
            return html;
        };

        const testedBySel = document.getElementById('sel-m-tested-by');
        if (testedBySel) {
            const prev = testedBySel.value || 'ALL';
            testedBySel.innerHTML = buildFilterOpts(prev, 'ALL', allLabel);
            if (Array.from(testedBySel.options).some(o => o.value === prev)) testedBySel.value = prev;
        }

        const notAtSel = document.getElementById('sel-m-not-at');
        if (notAtSel) {
            const prev = notAtSel.value || 'NONE';
            notAtSel.innerHTML = buildFilterOpts(prev, 'NONE', noneLabel);
            if (Array.from(notAtSel.options).some(o => o.value === prev)) notAtSel.value = prev;
        }

        const bulkSel = document.getElementById('sel-bulk-planned-tester');
        if (bulkSel) {
            const prev = bulkSel.value || '';
            bulkSel.innerHTML = TC.modals.buildTesterOptionsHtml(prev, noDefLabel);
            if (Array.from(bulkSel.options).some(o => o.value === prev)) bulkSel.value = prev;
        }
    },

    rebuildTesterSelect: function(executionsList = null) {
        const testerSel = document.getElementById('sel-tester');
        if (!testerSel) return;

        const previous = this.state.testerFilter || testerSel.value || 'ALL';
        const set = new Set();
        for (const row of this.state.testers || []) {
            set.add((row.code || '').trim().toUpperCase());
        }
        for (const code of this.state.knownTesters || []) {
            set.add(code);
        }
        if (Array.isArray(executionsList)) {
            for (const ex of executionsList) {
                if (ex.planned_tester) set.add(ex.planned_tester.trim().toUpperCase());
                if (ex.tested_by) set.add(ex.tested_by.trim().toUpperCase());
            }
        }

        const sortedTesters = Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
        this.state.knownTesters = sortedTesters;

        const allLabel = window.TC.i18n ? TC.i18n.t('tc_all_testers', 'Alle Tester') : 'Alle Tester';
        const unassignedLabel = window.TC.i18n ? TC.i18n.t('tc_tester_unassigned', 'Ohne Zuweisung') : 'Ohne Zuweisung';

        testerSel.innerHTML =
            `<option value="ALL">${TC.ui.escapeHtml(allLabel)}</option>` +
            `<option value="UNASSIGNED">${TC.ui.escapeHtml(unassignedLabel)}</option>` +
            sortedTesters.map(tCode => {
                const nm = this.getTesterName(tCode);
                const lbl = nm ? `${tCode} – ${nm}` : tCode;
                return `<option value="${TC.ui.escapeHtml(tCode)}">${TC.ui.escapeHtml(lbl)}</option>`;
            }).join('');

        if (previous === 'UNASSIGNED' || sortedTesters.includes(previous)) {
            testerSel.value = previous;
            this.state.testerFilter = previous;
        } else {
            testerSel.value = 'ALL';
            this.state.testerFilter = 'ALL';
        }
    },

    _updateArchivedBanner: function() {
        const banner = document.getElementById('archived-cycle-banner');
        const txt = document.getElementById('archived-cycle-banner-text');
        if (!banner || !txt) return;
        const arch = this.state.viewingArchivedCycle;
        if (arch) {
            txt.textContent = `${arch.round_label || 'Archiv'} / ${arch.name}`;
            banner.classList.remove('d-none');
            banner.classList.add('d-flex');
        } else {
            banner.classList.add('d-none');
            banner.classList.remove('d-flex');
            txt.textContent = '';
        }
    },

    reloadCyclesAndExecutions: async function() {
        this.state.cycles = await TC.api.getCycles(this.state.appCode, false);
        this._updateArchivedBanner();

        if (this.state.viewingArchivedCycle) {
            const arch = this.state.viewingArchivedCycle;
            this.state.cycleId = arch.id;
            this.renderCycleSelectOptions();
            this.updateKpiBadges(arch);
            await this.loadExecutions();
            return;
        }

        if (this.state.cycles.length === 0) {
            this.renderCycleSelectOptions();
            this.state.cycleId = null;
            this.state.executions = [];
            this.state.activeCycleAllExecutions = [];
            this.state.activeCycleCaseIds = new Set();
            this.updateKpiBadges(null);
            if (this.state.viewMode === 'cycle') {
                TC.ui.renderExecutionsTable([], false, this._getNoCycleAssignedMsg());
            }
            return;
        }

        const hadNoCycle = !this.state.cycleId || !this.state.cycles.some(c => c.id === this.state.cycleId);
        if (hadNoCycle) {
            const savedTester = (localStorage.getItem('tc_tester') || '').trim().toUpperCase();
            if (savedTester) {
                const preferredCycle = this.findLatestOpenCycleForTester(savedTester);
                if (!preferredCycle) {
                    this._clearActiveCycleSelection(savedTester);
                    return;
                }
                this.state.cycleId = preferredCycle.id;
            } else {
                this.state.cycleId = this.state.cycles[0].id;
            }
        }

        this.renderCycleSelectOptions();
        this.updateKpiBadges();
        await this.refreshActiveCycleCaseIds();
        if (hadNoCycle && !(localStorage.getItem('tc_tester') || '').trim()) {
            const activeObj = this.state.cycles.find(c => c.id === this.state.cycleId);
            const autoTester = this.resolveTesterForCycle(activeObj, this.state.activeCycleAllExecutions);
            if (autoTester) this._applyHeaderTester(autoTester);
        }
        this._resetTableTesterFilterIfMissing();
        await this.loadExecutions();
    },

    refreshActiveCycleCaseIds: async function() {
        if (!this.state.cycleId || this.state.viewingArchivedCycle) {
            this.state.activeCycleAllExecutions = [];
            this.state.activeCycleCaseIds = new Set();
            return;
        }
        const allExecs = await TC.api.getExecutions(this.state.cycleId, {});
        this.state.activeCycleAllExecutions = Array.isArray(allExecs) ? allExecs : [];
        this.state.activeCycleCaseIds = new Set(this.state.activeCycleAllExecutions.map(e => e.test_case_id));
    },

    updateKpiBadges: function(overrideCycle = undefined) {
        const activeCyc = overrideCycle !== undefined
            ? overrideCycle
            : this.state.cycles.find(c => c.id === this.state.cycleId);
        const c = activeCyc?.counts || { OPEN: 0, OK: 0, NOK: 0, CBT: 0, FR: 0, TBD: 0, 'FIX-RETEST': 0 };
        document.getElementById('cnt-all').innerText = activeCyc?.total || 0;
        document.getElementById('cnt-open').innerText = c.OPEN || 0;
        document.getElementById('cnt-ok').innerText = c.OK || 0;
        document.getElementById('cnt-nok').innerText = c.NOK || 0;
        document.getElementById('cnt-cbt').innerText = c.CBT || 0;
        const elFr = document.getElementById('cnt-fr');
        const elTbd = document.getElementById('cnt-tbd');
        const elFixRetest = document.getElementById('cnt-fix-retest');
        if (elFr) elFr.innerText = c.FR || 0;
        if (elTbd) elTbd.innerText = c.TBD || 0;
        if (elFixRetest) elFixRetest.innerText = c['FIX-RETEST'] || 0;
    },

    onFilterChange: function() {
        if (this.state.viewMode === 'master') {
            this.renderMasterView();
        } else {
            this.loadExecutions();
        }
    },

    resetMasterPoolFilters: function() {
        const critSel = document.getElementById('sel-m-critical');
        const testedBySel = document.getElementById('sel-m-tested-by');
        const testedStatusSel = document.getElementById('sel-m-tested-status');
        const notAtSel = document.getElementById('sel-m-not-at');
        const modSel = document.getElementById('sel-module');
        const searchInp = document.getElementById('inp-search');

        if (critSel) critSel.value = 'ALL';
        if (testedBySel) testedBySel.value = 'ALL';
        if (testedStatusSel) testedStatusSel.value = 'ANY';
        if (notAtSel) notAtSel.value = 'NONE';
        if (modSel) modSel.value = 'ALL';
        if (searchInp) searchInp.value = '';
        this.state.moduleFilter = 'ALL';
        this.renderMasterView();
    },

    getFilteredMasterCases: function() {
        const modSel = document.getElementById('sel-module');
        const moduleVal = modSel ? modSel.value : 'ALL';
        this.state.moduleFilter = moduleVal;

        const critVal = document.getElementById('sel-m-critical')?.value || 'ALL';
        const testedByVal = (document.getElementById('sel-m-tested-by')?.value || 'ALL').toUpperCase();
        const testedStatusVal = (document.getElementById('sel-m-tested-status')?.value || 'ANY').toUpperCase();
        const notAtVal = (document.getElementById('sel-m-not-at')?.value || 'NONE').toUpperCase();
        const searchVal = (document.getElementById('inp-search')?.value || '').trim().toLowerCase();

        return (this.state.allCases || []).filter(c => {
            if (this.state.masterStatusFilter === 'ACTIVE' && !c.is_active) return false;
            if (this.state.masterStatusFilter === 'INACTIVE' && c.is_active) return false;
            if (moduleVal && moduleVal !== 'ALL' && c.module !== moduleVal) return false;

            const critStatus = c.critical_status || 'UNTESTED';
            if (critVal !== 'ALL' && critStatus !== critVal) return false;

            const tbMap = c.tested_by_map || {};
            if (testedByVal !== 'ALL') {
                if (!(testedByVal in tbMap)) return false;
                if (testedStatusVal !== 'ANY' && tbMap[testedByVal] !== testedStatusVal) return false;
            } else if (testedStatusVal !== 'ANY') {
                if (!Object.values(tbMap).includes(testedStatusVal)) return false;
            }

            if (notAtVal !== 'NONE') {
                const involved = c.involved_testers || [];
                if (involved.includes(notAtVal)) return false;
            }

            if (searchVal) {
                const testerTokens = (c.tester_statuses || []).map(t => `${t.tester} ${t.tester_name} ${t.result}`).join(' ');
                const haystack = `${c.tc_code} ${c.module} ${c.description} ${c.input_values || ''} ${c.actions} ${c.expected_outcome} ${c.related_cases || ''} ${testerTokens}`.toLowerCase();
                if (!haystack.includes(searchVal)) return false;
            }
            return true;
        });
    },

    renderMasterView: function() {
        const filtered = this.getFilteredMasterCases();
        TC.ui.renderMasterTable(filtered, this.state.selectedMasterIds, this.state.activeCycleCaseIds || new Set());
        this.updateMasterBadges();

        const selectAllCb = document.getElementById('cb-master-select-all');
        if (selectAllCb) {
            selectAllCb.checked = filtered.length > 0 && filtered.every(c => this.state.selectedMasterIds.has(c.id));
        }
    },

    toggleMasterSelection: function(caseId, checked) {
        if (checked) {
            this.state.selectedMasterIds.add(caseId);
        } else {
            this.state.selectedMasterIds.delete(caseId);
        }
        this.updateMasterBadges();
    },

    toggleAllMasterSelection: function(checked) {
        const filtered = this.getFilteredMasterCases();
        for (const c of filtered) {
            if (checked) {
                this.state.selectedMasterIds.add(c.id);
            } else {
                this.state.selectedMasterIds.delete(c.id);
            }
        }
        this.renderMasterView();
    },

    assignSelectedToActiveCycle: async function() {
        const ids = Array.from(this.state.selectedMasterIds);
        if (ids.length === 0) {
            TC.modals.showNotice('Hinweis', 'Bitte mindestens einen Testfall im Master-Katalog auswählen.', 'warning');
            return;
        }
        if (this.state.viewingArchivedCycle || !this.state.cycleId) {
            TC.modals.showNotice('Hinweis', 'Kein aktiver offener Zyklus ausgewählt. Bitte einen aktiven Zyklus wählen oder "Neuer Zyklus aus Auswahl" nutzen.', 'warning');
            return;
        }
        const plannedTester = (document.getElementById('sel-bulk-planned-tester')?.value || '').trim().toUpperCase() || null;
        try {
            const res = await TC.api.addCasesToCycle(this.state.cycleId, ids, plannedTester);
            this.state.selectedMasterIds.clear();
            await this.initData();
            this.renderMasterView();
            const whoNote = plannedTester ? ` (geplant für ${plannedTester})` : '';
            TC.modals.showNotice('Erfolg', `${res.added} Testfall/Testfälle dem Zyklus hinzugefügt${whoNote}. Bereits enthaltene wurden übersprungen.`, 'success');
        } catch (e) {
            TC.modals.showNotice('Fehler', e.message, 'danger');
        }
    },

    createCycleFromSelected: function() {
        const ids = Array.from(this.state.selectedMasterIds);
        if (ids.length === 0) {
            TC.modals.showNotice('Hinweis', 'Bitte mindestens einen Testfall im Master-Katalog auswählen.', 'warning');
            return;
        }
        const plannedTester = (document.getElementById('sel-bulk-planned-tester')?.value || '').trim().toUpperCase() || null;
        TC.modals.openNewCycleModal(ids, plannedTester);
    },

    viewArchivedCycle: async function(cycleObj) {
        this.state.viewingArchivedCycle = cycleObj;
        this.state.cycleId = cycleObj.id;
        this.setViewMode('cycle');
        await this.reloadCyclesAndExecutions();
    },

    exitArchivedView: async function() {
        this.state.viewingArchivedCycle = null;
        this.state.cycleId = null;
        await this.reloadCyclesAndExecutions();
    },

    loadExecutions: async function() {
        if (!this.state.cycleId) {
            TC.ui.renderExecutionsTable([], !!this.state.viewingArchivedCycle, this._getNoCycleAssignedMsg());
            return;
        }
        const modSel = document.getElementById('sel-module');
        const moduleVal = modSel ? modSel.value : 'ALL';
        this.state.moduleFilter = moduleVal;

        const testerSel = document.getElementById('sel-tester');
        const testerVal = testerSel ? testerSel.value : 'ALL';
        this.state.testerFilter = testerVal;

        const searchVal = document.getElementById('inp-search')?.value || '';

        this.state.executions = await TC.api.getExecutions(this.state.cycleId, {
            result: this.state.statusFilter,
            module: moduleVal,
            tester: testerVal,
            search: searchVal
        });
        this.rebuildTesterSelect(this.state.executions);
        if (this.state.viewMode === 'cycle') {
            TC.ui.renderExecutionsTable(this.state.executions, !!this.state.viewingArchivedCycle);
        }
    },

    toggleModuleFilter: function(moduleName) {
        const modSel = document.getElementById('sel-module');
        if (!modSel) return;
        modSel.value = (modSel.value === moduleName) ? 'ALL' : moduleName;
        this.onFilterChange();
    },

    toggleTesterFilter: function(testerCode) {
        if (!testerCode) return;
        const testerSel = document.getElementById('sel-tester');
        if (!testerSel) return;
        const clean = testerCode.trim().toUpperCase();
        testerSel.value = (testerSel.value === clean) ? 'ALL' : clean;
        this.onFilterChange();
    },

    setStatusFilter: function(status) {
        this.state.statusFilter = status;
        document.querySelectorAll('#status-filter-bar .filter-pill').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-status') === status);
        });
        this.loadExecutions();
    },

    setMasterStatusFilter: function(status) {
        this.state.masterStatusFilter = status;
        document.querySelectorAll('#master-filter-bar .filter-pill').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-mstatus') === status);
        });
        this.renderMasterView();
    },

    onAppChange: async function() {
        this.state.appCode = document.getElementById('sel-app').value;
        this.state.cycleId = null;
        this.state.viewingArchivedCycle = null;
        this.state.moduleFilter = 'ALL';
        this.state.testerFilter = 'ALL';
        this.state.knownTesters = [];
        this.state.selectedMasterIds.clear();
        await this.initData();
    },

    onCycleChange: async function() {
        const val = document.getElementById('sel-cycle').value;
        if (String(val).startsWith('ARCH:')) return;
        this.state.viewingArchivedCycle = null;

        const parsedId = parseInt(val, 10) || null;
        if (!parsedId) {
            const curTester = (document.getElementById('sel-header-tester')?.value || '').trim().toUpperCase();
            this._clearActiveCycleSelection(curTester);
            return;
        }

        this.state.cycleId = parsedId;
        this.renderCycleSelectOptions();
        this._updateArchivedBanner();
        this.updateKpiBadges();
        await this.refreshActiveCycleCaseIds();

        const activeObj = this.state.cycles.find(c => c.id === this.state.cycleId);
        const autoTester = this.resolveTesterForCycle(activeObj, this.state.activeCycleAllExecutions);
        if (autoTester) this._applyHeaderTester(autoTester);

        this._resetTableTesterFilterIfMissing();
        await this.loadExecutions();
        if (this.state.viewMode === 'master') {
            this.renderMasterView();
        }
    },

    exportCycleCsv: function() {
        if (!this.state.cycleId) return;
        const lang = (window.TC.i18n && TC.i18n.lang) ? TC.i18n.lang : 'de';
        window.open(`${TC.api.baseUrl}/cycles/${this.state.cycleId}/export-csv?lang=${encodeURIComponent(lang)}`, '_blank');
    }
};

document.addEventListener('DOMContentLoaded', () => TC.app.init());
