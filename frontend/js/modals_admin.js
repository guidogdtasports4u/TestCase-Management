window.TC = window.TC || {};

window.TC.modalsAdmin = {
    _setInlineAlert: function(elId, msg, variant = 'danger') {
        const el = document.getElementById(elId);
        if (!el) return;
        if (!msg) {
            el.className = 'd-none';
            el.textContent = '';
            return;
        }
        el.className = `alert alert-${variant} py-2 px-3 small mb-3`;
        el.textContent = msg;
    },

    // =========================================================================
    // 1. TEST RESULTATE PRO TESTFALL (AKTIVE RUNDE + ARCHIVIERTE RUNDEN)
    // =========================================================================
    openResultsModal: async function(caseId) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        try {
            const data = await TC.api.getCaseResults(caseId);
            const activeByTester = data.active_by_tester || [];
            const activeExecs = data.active_executions || [];
            const archivedRounds = data.archived_rounds || [];
            const crit = data.summary?.critical_status || 'UNTESTED';

            const renderExecRows = (rows) => {
                if (!rows || rows.length === 0) {
                    return `<tr><td colspan="6" class="text-center py-3 text-muted fst-italic">${TC.ui.escapeHtml(t('tc_no_results_yet', 'Noch keine Testergebnisse in der aktuellen Runde.'))}</td></tr>`;
                }
                return rows.map(e => {
                    const who = e.tester
                        ? (e.tester_name ? `${e.tester} – ${e.tester_name}` : e.tester)
                        : '—';
                    const roleNote = (e.tested_by && e.planned_tester && e.tested_by !== e.planned_tester)
                        ? `<div class="text-muted" style="font-size:0.75rem;">(${TC.ui.escapeHtml(t('tc_col_planned_tester', 'Geplant'))}: ${TC.ui.escapeHtml(e.planned_tester)})</div>`
                        : '';
                    return `
                    <tr>
                        <td class="ps-3 fw-bold small text-nowrap">${TC.ui.escapeHtml(who)}${roleNote}</td>
                        <td class="small text-nowrap">${TC.ui.escapeHtml(e.cycle_name)}${e.is_closed && !e.is_archived ? ` <span class="badge bg-secondary ms-1">${TC.ui.escapeHtml(t('tc_cycle_closed', 'Geschlossen'))}</span>` : ''}</td>
                        <td class="text-nowrap">${TC.ui.badgeForResult(e.result)}</td>
                        <td class="small text-muted text-nowrap">${TC.ui.escapeHtml(e.updated_at || '-')}</td>
                        <td class="small pre-wrap text-danger">${TC.ui.escapeHtml(e.follow_up || '-')}</td>
                        <td class="small pre-wrap text-secondary pe-3">${TC.ui.escapeHtml(e.comment_dev || '-')}</td>
                    </tr>`;
                }).join('');
            };

            const archivedHtml = archivedRounds.length === 0
                ? `<div class="text-muted small fst-italic py-2">${TC.ui.escapeHtml(t('tc_no_archived_rounds', 'Noch keine archivierten Testrunden vorhanden.'))}</div>`
                : archivedRounds.map(r => `
                    <details class="border rounded bg-white mb-2">
                        <summary class="px-3 py-2 fw-bold small" style="cursor:pointer;">
                            <i class="bi bi-archive me-1 text-warning"></i>${TC.ui.escapeHtml(r.round_label)}
                            <span class="text-muted fw-normal ms-2">(${r.cycles.length} ${TC.ui.escapeHtml(t('tc_cycle_label_short', 'Zyklus'))})</span>
                        </summary>
                        <div class="border-top p-2">
                            ${r.cycles.map(c => `
                                <div class="mb-2">
                                    <div class="small fw-bold text-secondary mb-1">
                                        ${TC.ui.escapeHtml(c.cycle_name)}
                                        ${c.archived_at ? `<span class="fw-normal ms-2 text-muted">(${TC.ui.escapeHtml(c.archived_at)})</span>` : ''}
                                    </div>
                                    <div class="table-responsive border rounded">
                                        <table class="table table-sm align-middle mb-0">
                                            <thead class="table-light small">
                                                <tr><th class="ps-3">Tester</th><th>${TC.ui.escapeHtml(t('tc_cycle_label_short', 'Zyklus'))}</th><th>${TC.ui.escapeHtml(t('tc_col_result', 'Ergebnis'))}</th><th>Zeitpunkt</th><th>Follow Up</th><th class="pe-3">Dev</th></tr>
                                            </thead>
                                            <tbody>${renderExecRows(c.executions)}</tbody>
                                        </table>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </details>`).join('');

            TC.modals.disposeActiveModals();
            const container = document.getElementById('tc-modal-container');
            container.innerHTML = `
            <div class="modal fade" id="tcResultsModal" tabindex="-1">
                <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
                    <div class="modal-content border-0 shadow-lg">
                        <div class="modal-header bg-dark text-white py-2">
                            <div class="d-flex align-items-center gap-2 flex-wrap">
                                <h6 class="modal-title fw-bold mb-0">
                                    <i class="bi bi-clipboard2-data me-2 text-info"></i>${TC.ui.escapeHtml(t('tc_test_results_btn', 'Test Resultate'))}: ${TC.ui.escapeHtml(data.tc_code)} – ${TC.ui.escapeHtml(data.description)}
                                </h6>
                                ${TC.ui.badgeForResult(crit)}
                            </div>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body bg-light">
                            <h6 class="fw-bold small text-uppercase text-secondary mb-2">${TC.ui.escapeHtml(t('tc_active_round_overview', 'Aktuelle Testrunde (je Tester jüngster Stand)'))}</h6>
                            <div class="table-responsive bg-white border rounded shadow-sm mb-3">
                                <table class="table table-sm table-striped align-middle mb-0">
                                    <thead class="table-light small">
                                        <tr><th class="ps-3">Tester</th><th>${TC.ui.escapeHtml(t('tc_cycle_label_short', 'Zyklus'))}</th><th>${TC.ui.escapeHtml(t('tc_col_result', 'Ergebnis'))}</th><th>Zeitpunkt</th><th>Follow Up</th><th class="pe-3">Comment Dev</th></tr>
                                    </thead>
                                    <tbody>${renderExecRows(activeByTester)}</tbody>
                                </table>
                            </div>

                            ${activeExecs.length > activeByTester.length ? `
                            <details class="border rounded bg-white mb-3">
                                <summary class="px-3 py-2 fw-bold small text-secondary" style="cursor:pointer;">
                                    ${TC.ui.escapeHtml(t('tc_all_active_executions', 'Alle Einträge in aktiven Zyklen'))} (${activeExecs.length})
                                </summary>
                                <div class="table-responsive border-top">
                                    <table class="table table-sm align-middle mb-0">
                                        <thead class="table-light small">
                                            <tr><th class="ps-3">Tester</th><th>${TC.ui.escapeHtml(t('tc_cycle_label_short', 'Zyklus'))}</th><th>${TC.ui.escapeHtml(t('tc_col_result', 'Ergebnis'))}</th><th>Zeitpunkt</th><th>Follow Up</th><th class="pe-3">Comment Dev</th></tr>
                                        </thead>
                                        <tbody>${renderExecRows(activeExecs)}</tbody>
                                    </table>
                                </div>
                            </details>` : ''}

                            <h6 class="fw-bold small text-uppercase text-secondary mb-2">${TC.ui.escapeHtml(t('tc_archived_rounds_title', 'Archivierte Testrunden (Historie)'))}</h6>
                            ${archivedHtml}
                        </div>
                    </div>
                </div>
            </div>`;
            bootstrap.Modal.getOrCreateInstance(document.getElementById('tcResultsModal')).show();
        } catch (e) {
            TC.modals.showNotice('Fehler', e.message, 'danger');
        }
    },

    // =========================================================================
    // 2. TESTER-VERWALTUNG
    // =========================================================================
    _renderTestersBody: function(rows) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const bodyRows = (rows || []).map(row => `
            <tr class="${row.is_active ? '' : 'table-light text-muted'}">
                <td class="ps-3 fw-bold font-monospace">${TC.ui.escapeHtml(row.code)}</td>
                <td>
                    <input type="text" class="form-control form-control-sm" id="tester-name-${row.id}" value="${TC.ui.escapeHtml(row.name)}">
                </td>
                <td>
                    <span class="badge ${row.is_active ? 'bg-success' : 'bg-secondary'}">
                        ${TC.ui.escapeHtml(row.is_active ? t('tc_status_active', 'Aktiv') : t('tc_status_inactive', 'Inaktiv'))}
                    </span>
                </td>
                <td class="text-end pe-3 text-nowrap">
                    <button type="button" class="btn btn-sm btn-outline-primary me-1" onclick="TC.modalsAdmin.saveTesterName(${row.id})">${TC.ui.escapeHtml(t('tc_save_btn', 'Speichern'))}</button>
                    <button type="button" class="btn btn-sm ${row.is_active ? 'btn-outline-secondary' : 'btn-outline-success'}" onclick="TC.modalsAdmin.toggleTesterActive(${row.id}, ${row.is_active ? 'false' : 'true'})">
                        ${TC.ui.escapeHtml(row.is_active ? t('tc_status_inactive', 'Inaktiv') : t('tc_status_active', 'Aktiv'))}
                    </button>
                </td>
            </tr>`).join('');

        return `
            <div id="testers-modal-alert" class="d-none"></div>
            <div class="card border-0 shadow-sm mb-3">
                <div class="card-body py-2 px-3">
                    <div class="row g-2 align-items-end">
                        <div class="col-md-3">
                            <label class="form-label small fw-bold mb-1">${TC.ui.escapeHtml(t('tc_tester_code', 'Kürzel *'))}</label>
                            <input type="text" id="new-tester-code" class="form-control form-control-sm text-uppercase font-monospace fw-bold" maxlength="20" placeholder="z.B. MM">
                        </div>
                        <div class="col-md-6">
                            <label class="form-label small fw-bold mb-1">${TC.ui.escapeHtml(t('tc_tester_name', 'Name *'))}</label>
                            <input type="text" id="new-tester-name" class="form-control form-control-sm" maxlength="100" placeholder="Vorname / Name">
                        </div>
                        <div class="col-md-3 d-grid">
                            <button type="button" class="btn btn-sm btn-primary fw-bold" onclick="TC.modalsAdmin.createTester()">
                                <i class="bi bi-person-plus me-1"></i>${TC.ui.escapeHtml(t('tc_add_tester_btn', 'Tester anlegen'))}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
            <div class="table-responsive bg-white border rounded shadow-sm">
                <table class="table table-sm align-middle mb-0">
                    <thead class="table-light small">
                        <tr><th class="ps-3" style="width: 100px;">Kürzel</th><th>Name</th><th style="width: 95px;">Status</th><th class="text-end pe-3" style="width: 195px;">Aktion</th></tr>
                    </thead>
                    <tbody>${bodyRows}</tbody>
                </table>
            </div>`;
    },

    openTestersModal: async function() {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        try {
            const rows = await TC.api.getTesters(true);
            TC.modals.disposeActiveModals();
            const container = document.getElementById('tc-modal-container');
            container.innerHTML = `
            <div class="modal fade" id="tcTestersModal" tabindex="-1">
                <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
                    <div class="modal-content border-0 shadow-lg">
                        <div class="modal-header bg-dark text-white py-2">
                            <h6 class="modal-title fw-bold mb-0"><i class="bi bi-people me-2 text-info"></i>${TC.ui.escapeHtml(t('tc_testers_manage', 'Tester verwalten'))}</h6>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body bg-light" id="testers-modal-body">
                            ${this._renderTestersBody(rows)}
                        </div>
                    </div>
                </div>
            </div>`;
            bootstrap.Modal.getOrCreateInstance(document.getElementById('tcTestersModal')).show();
        } catch (e) {
            TC.modals.showNotice('Fehler', e.message, 'danger');
        }
    },

    _refreshTestersModal: async function(noticeMsg = null, variant = 'success') {
        await TC.app.reloadTesters();
        const body = document.getElementById('testers-modal-body');
        if (body) {
            body.innerHTML = this._renderTestersBody(TC.app.state.allTesters);
            if (noticeMsg) this._setInlineAlert('testers-modal-alert', noticeMsg, variant);
        }
        TC.app.rebuildAllTesterDropdowns();
    },

    createTester: async function() {
        const code = (document.getElementById('new-tester-code')?.value || '').trim().toUpperCase();
        const name = (document.getElementById('new-tester-name')?.value || '').trim();
        if (!code || !name) {
            return this._setInlineAlert('testers-modal-alert', 'Bitte Kürzel und Name angeben.', 'warning');
        }
        try {
            await TC.api.createTester({ code, name, is_active: true });
            await this._refreshTestersModal(`Tester ${code} (${name}) wurde angelegt.`, 'success');
        } catch (e) {
            this._setInlineAlert('testers-modal-alert', e.message, 'danger');
        }
    },

    saveTesterName: async function(testerId) {
        const name = (document.getElementById(`tester-name-${testerId}`)?.value || '').trim();
        if (!name) {
            return this._setInlineAlert('testers-modal-alert', 'Anzeigename darf nicht leer sein.', 'warning');
        }
        try {
            await TC.api.updateTester(testerId, { name });
            await this._refreshTestersModal('Tester gespeichert.', 'success');
        } catch (e) {
            this._setInlineAlert('testers-modal-alert', e.message, 'danger');
        }
    },

    toggleTesterActive: async function(testerId, nextActive) {
        try {
            await TC.api.updateTester(testerId, { is_active: nextActive });
            await this._refreshTestersModal('Status aktualisiert.', 'success');
        } catch (e) {
            this._setInlineAlert('testers-modal-alert', e.message, 'danger');
        }
    },

    // =========================================================================
    // 3. ZYKLEN & TESTRUNDEN (SCHLIESSEN, ARCHIVIEREN, NEUE RUNDE BEI NULL)
    // =========================================================================
    _renderCyclesBody: function(cycles) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const active = (cycles || []).filter(c => !c.is_archived);
        const archived = (cycles || []).filter(c => c.is_archived);

        const activeRows = active.length === 0
            ? `<tr><td colspan="5" class="text-center py-3 text-muted fst-italic">${TC.ui.escapeHtml(t('tc_no_active_cycle', '-- Kein aktiver Zyklus --'))}</td></tr>`
            : active.map(c => `
                <tr>
                    <td class="ps-3">
                        <div class="fw-bold">${TC.ui.escapeHtml(c.name)}</div>
                        ${c.notes ? `<div class="small text-muted">${TC.ui.escapeHtml(c.notes)}</div>` : ''}
                    </td>
                    <td class="small text-nowrap">${TC.ui.escapeHtml(c.created_at || '-')}</td>
                    <td class="small text-nowrap">
                        <span class="badge bg-success">${c.counts.OK}/${c.total} OK</span>
                        ${c.counts.NOK ? `<span class="badge bg-danger ms-1">${c.counts.NOK} NOK</span>` : ''}
                        ${c.counts['FIX-RETEST'] ? `<span class="badge badge-retest ms-1">${c.counts['FIX-RETEST']} Retest</span>` : ''}
                    </td>
                    <td>
                        <span class="badge ${c.is_closed ? 'bg-secondary' : 'bg-primary'}">
                            ${TC.ui.escapeHtml(c.is_closed ? t('tc_cycle_closed', 'Geschlossen') : t('tc_cycle_open', 'Offen'))}
                        </span>
                    </td>
                    <td class="text-end pe-3 text-nowrap">
                        <button type="button" class="btn btn-sm btn-outline-dark me-1" onclick="TC.modalsAdmin.openActiveCycleFromModal(${c.id})">${TC.ui.escapeHtml(t('tc_btn_view', 'Ansehen'))}</button>
                        <button type="button" class="btn btn-sm btn-outline-secondary me-1" onclick="TC.modalsAdmin.toggleCycleClosed(${c.id}, ${c.is_closed ? 'false' : 'true'})">
                            ${TC.ui.escapeHtml(c.is_closed ? t('tc_btn_reopen_cycle', 'Öffnen') : t('tc_btn_close_cycle', 'Schließen'))}
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-warning text-dark" onclick="TC.modalsAdmin.promptArchiveSingle(${c.id})">
                            ${TC.ui.escapeHtml(t('tc_btn_archive_cycle', 'Archivieren'))}
                        </button>
                        <div id="arch-single-confirm-${c.id}" class="d-none mt-2 text-end">
                            <input type="text" class="form-control form-control-sm d-inline-block me-1" style="width:170px;" id="arch-single-label-${c.id}" value="${TC.ui.escapeHtml('Archiv ' + c.name)}">
                            <button type="button" class="btn btn-sm btn-warning fw-bold" onclick="TC.modalsAdmin.confirmArchiveSingle(${c.id})">OK</button>
                            <button type="button" class="btn btn-sm btn-light border" onclick="document.getElementById('arch-single-confirm-${c.id}').classList.add('d-none')">✕</button>
                        </div>
                    </td>
                </tr>`).join('');

        const archivedRows = archived.length === 0
            ? `<tr><td colspan="5" class="text-center py-3 text-muted fst-italic">${TC.ui.escapeHtml(t('tc_no_archived_rounds', 'Noch keine archivierten Testrunden vorhanden.'))}</td></tr>`
            : archived.map(c => `
                <tr class="table-light">
                    <td class="ps-3">
                        <div class="fw-bold">${TC.ui.escapeHtml(c.name)}</div>
                        <div class="small text-muted"><i class="bi bi-archive me-1"></i>${TC.ui.escapeHtml(c.round_label || 'Archiv')}</div>
                    </td>
                    <td class="small text-nowrap">${TC.ui.escapeHtml(c.archived_at || c.created_at || '-')}</td>
                    <td class="small text-nowrap">
                        <span class="badge bg-success">${c.counts.OK}/${c.total} OK</span>
                    </td>
                    <td><span class="badge bg-warning text-dark">${TC.ui.escapeHtml(t('tc_cycle_archived', 'Archiviert'))}</span></td>
                    <td class="text-end pe-3 text-nowrap">
                        <button type="button" class="btn btn-sm btn-outline-dark me-1" onclick="TC.modalsAdmin.openArchivedCycleFromModal(${c.id})">${TC.ui.escapeHtml(t('tc_btn_view', 'Ansehen'))}</button>
                        <button type="button" class="btn btn-sm btn-outline-success" onclick="TC.modalsAdmin.restoreCycle(${c.id})">${TC.ui.escapeHtml(t('tc_btn_restore_cycle', 'Wiederherstellen'))}</button>
                    </td>
                </tr>`).join('');

        return `
            <div id="cycles-modal-alert" class="d-none"></div>

            ${active.length > 0 ? `
            <div class="card border-warning mb-3 shadow-sm">
                <div class="card-body py-2 px-3">
                    <div class="fw-bold text-dark mb-1">
                        <i class="bi bi-arrow-counterclockwise text-warning me-1"></i>${TC.ui.escapeHtml(t('tc_archive_round_title', 'Testrunde abschließen & bei Null starten'))}
                    </div>
                    <div class="small text-muted mb-2">${TC.ui.escapeHtml(t('tc_archive_round_hint', 'Alle aktiven Zyklen dieser App werden archiviert (nichts wird gelöscht). Im Master-Katalog starten alle Testfälle wieder als ungetestet.'))}</div>
                    <div class="d-flex flex-wrap align-items-end gap-2">
                        <div style="min-width: 260px;">
                            <label class="form-label small fw-bold mb-1">${TC.ui.escapeHtml(t('tc_archive_round_label', 'Rundenbezeichnung *'))}</label>
                            <input type="text" id="archive-round-label" class="form-control form-control-sm" placeholder="${TC.ui.escapeHtml(TC.app.state.appCode + ' Runde 1 (' + new Date().toISOString().slice(0, 10) + ')')}">
                        </div>
                        <button type="button" class="btn btn-sm btn-warning fw-bold" id="btn-archive-round-step1" onclick="TC.modalsAdmin.promptArchiveRound()">
                            <i class="bi bi-archive me-1"></i>${TC.ui.escapeHtml(t('tc_archive_round_btn', 'Runde archivieren'))}
                        </button>
                    </div>
                    <div id="archive-round-confirm" class="d-none mt-2 p-2 rounded bg-warning bg-opacity-10 border border-warning">
                        <span class="small fw-bold me-2">Wirklich alle ${active.length} aktiven Zyklen für ${TC.ui.escapeHtml(TC.app.state.appCode)} archivieren?</span>
                        <button type="button" class="btn btn-sm btn-danger fw-bold me-1" onclick="TC.modalsAdmin.confirmArchiveRound()">${TC.ui.escapeHtml(t('tc_confirm_archive_round', 'Ja, jetzt archivieren'))}</button>
                        <button type="button" class="btn btn-sm btn-light border" onclick="document.getElementById('archive-round-confirm').classList.add('d-none')">${TC.ui.escapeHtml(t('tc_cancel_btn', 'Abbrechen'))}</button>
                    </div>
                </div>
            </div>` : ''}

            <h6 class="fw-bold small text-uppercase text-secondary mb-2">${TC.ui.escapeHtml(t('tc_active_cycles_title', 'Aktive Zyklen'))}</h6>
            <div class="table-responsive bg-white border rounded shadow-sm mb-3">
                <table class="table table-sm align-middle mb-0">
                    <thead class="table-light small">
                        <tr><th class="ps-3">${TC.ui.escapeHtml(t('tc_cycle_label_short', 'Zyklus'))}</th><th>Datum</th><th>Stand</th><th>Status</th><th class="text-end pe-3">Aktion</th></tr>
                    </thead>
                    <tbody>${activeRows}</tbody>
                </table>
            </div>

            <h6 class="fw-bold small text-uppercase text-secondary mb-2">${TC.ui.escapeHtml(t('tc_archived_cycles_title', 'Archivierte Zyklen'))}</h6>
            <div class="table-responsive bg-white border rounded shadow-sm">
                <table class="table table-sm align-middle mb-0">
                    <thead class="table-light small">
                        <tr><th class="ps-3">${TC.ui.escapeHtml(t('tc_cycle_label_short', 'Zyklus'))}</th><th>Archiviert</th><th>Stand</th><th>Status</th><th class="text-end pe-3">Aktion</th></tr>
                    </thead>
                    <tbody>${archivedRows}</tbody>
                </table>
            </div>`;
    },

    _cachedAllCycles: [],

    openCyclesModal: async function() {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        try {
            const cycles = await TC.api.getCycles(TC.app.state.appCode, true);
            this._cachedAllCycles = cycles || [];
            TC.modals.disposeActiveModals();
            const container = document.getElementById('tc-modal-container');
            container.innerHTML = `
            <div class="modal fade" id="tcCyclesModal" tabindex="-1">
                <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
                    <div class="modal-content border-0 shadow-lg">
                        <div class="modal-header bg-dark text-white py-2">
                            <h6 class="modal-title fw-bold mb-0"><i class="bi bi-layers me-2 text-warning"></i>${TC.ui.escapeHtml(t('tc_cycles_btn', 'Zyklen / Runden'))} (${TC.ui.escapeHtml(TC.app.state.appCode)})</h6>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body bg-light" id="cycles-modal-body">
                            ${this._renderCyclesBody(this._cachedAllCycles)}
                        </div>
                    </div>
                </div>
            </div>`;
            bootstrap.Modal.getOrCreateInstance(document.getElementById('tcCyclesModal')).show();
        } catch (e) {
            TC.modals.showNotice('Fehler', e.message, 'danger');
        }
    },

    _refreshCyclesModal: async function(noticeMsg = null, variant = 'success') {
        await TC.app.initData();
        const cycles = await TC.api.getCycles(TC.app.state.appCode, true);
        this._cachedAllCycles = cycles || [];
        const body = document.getElementById('cycles-modal-body');
        if (body) {
            body.innerHTML = this._renderCyclesBody(this._cachedAllCycles);
            if (noticeMsg) this._setInlineAlert('cycles-modal-alert', noticeMsg, variant);
        }
    },

    toggleCycleClosed: async function(cycleId, isClosed) {
        try {
            await TC.api.updateCycleStatus(cycleId, { is_closed: isClosed });
            await this._refreshCyclesModal(isClosed ? 'Zyklus geschlossen (Pool bleibt sichtbar).' : 'Zyklus wieder geöffnet.', 'success');
        } catch (e) {
            this._setInlineAlert('cycles-modal-alert', e.message, 'danger');
        }
    },

    promptArchiveSingle: function(cycleId) {
        const el = document.getElementById(`arch-single-confirm-${cycleId}`);
        if (el) el.classList.remove('d-none');
    },

    confirmArchiveSingle: async function(cycleId) {
        const label = (document.getElementById(`arch-single-label-${cycleId}`)?.value || '').trim();
        if (!label) {
            return this._setInlineAlert('cycles-modal-alert', 'Bitte eine Rundenbezeichnung angeben.', 'warning');
        }
        try {
            await TC.api.updateCycleStatus(cycleId, { is_archived: true, round_label: label });
            if (TC.app.state.cycleId === cycleId) {
                TC.app.state.cycleId = null;
                TC.app.state.viewingArchivedCycle = null;
            }
            await this._refreshCyclesModal('Zyklus archiviert (Historie bleibt erhalten).', 'success');
        } catch (e) {
            this._setInlineAlert('cycles-modal-alert', e.message, 'danger');
        }
    },

    restoreCycle: async function(cycleId) {
        try {
            await TC.api.updateCycleStatus(cycleId, { is_archived: false });
            await this._refreshCyclesModal('Zyklus wurde aus dem Archiv wiederhergestellt.', 'success');
        } catch (e) {
            this._setInlineAlert('cycles-modal-alert', e.message, 'danger');
        }
    },

    promptArchiveRound: function() {
        const label = (document.getElementById('archive-round-label')?.value || '').trim();
        if (!label) {
            return this._setInlineAlert('cycles-modal-alert', 'Bitte zuerst eine Bezeichnung für die archivierte Testrunde eingeben.', 'warning');
        }
        this._setInlineAlert('cycles-modal-alert', '');
        document.getElementById('archive-round-confirm')?.classList.remove('d-none');
    },

    confirmArchiveRound: async function() {
        const label = (document.getElementById('archive-round-label')?.value || '').trim();
        if (!label) {
            return this._setInlineAlert('cycles-modal-alert', 'Bitte eine Rundenbezeichnung angeben.', 'warning');
        }
        try {
            const res = await TC.api.archiveRound(TC.app.state.appCode, label);
            TC.app.state.cycleId = null;
            TC.app.state.viewingArchivedCycle = null;
            TC.modals.disposeActiveModals();
            await TC.app.initData();
            TC.modals.showNotice('Runde archiviert', `${res.archived_cycles} Zyklus/Zyklen unter "${res.round_label}" archiviert. Alle Testfälle starten wieder bei Null.`, 'success');
        } catch (e) {
            this._setInlineAlert('cycles-modal-alert', e.message, 'danger');
        }
    },

    openActiveCycleFromModal: async function(cycleId) {
        TC.modals.disposeActiveModals();
        TC.app.state.viewingArchivedCycle = null;
        TC.app.state.cycleId = cycleId;
        TC.app.setViewMode('cycle');
        await TC.app.reloadCyclesAndExecutions();
    },

    openArchivedCycleFromModal: async function(cycleId) {
        const cyc = (this._cachedAllCycles || []).find(c => c.id === cycleId);
        if (!cyc) return;
        TC.modals.disposeActiveModals();
        await TC.app.viewArchivedCycle(cyc);
    }
};
