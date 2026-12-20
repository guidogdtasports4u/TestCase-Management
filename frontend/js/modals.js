window.TC = window.TC || {};

window.TC.modals = {
    disposeActiveModals: function() {
        document.querySelectorAll('#tc-modal-container .modal').forEach(el => {
            if (document.activeElement && el.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            const inst = bootstrap.Modal.getInstance(el);
            if (inst) {
                try { inst.hide(); } catch (e) {}
                try { inst.dispose(); } catch (e) {}
            }
        });
        document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
        document.body.classList.remove('modal-open');
        document.body.style.cssText = '';
    },

    buildTesterOptionsHtml: function(selectedCode, emptyLabel = '—') {
        const cleanSel = (selectedCode || '').trim().toUpperCase();
        const active = TC.app?.state?.testers || [];
        const all = TC.app?.state?.allTesters || [];
        const seen = new Set();

        let html = `<option value="">${TC.ui.escapeHtml(emptyLabel)}</option>`;
        for (const t of active) {
            const code = (t.code || '').trim().toUpperCase();
            seen.add(code);
            html += `<option value="${TC.ui.escapeHtml(code)}" ${code === cleanSel ? 'selected' : ''}>${TC.ui.escapeHtml(code)} – ${TC.ui.escapeHtml(t.name)}</option>`;
        }
        if (cleanSel && !seen.has(cleanSel)) {
            const found = all.find(t => (t.code || '').trim().toUpperCase() === cleanSel);
            const label = found ? `${cleanSel} – ${found.name} (inaktiv)` : cleanSel;
            html += `<option value="${TC.ui.escapeHtml(cleanSel)}" selected>${TC.ui.escapeHtml(label)}</option>`;
        }
        return html;
    },

    showNotice: function(title, text, variant = 'info') {
        this.disposeActiveModals();
        const container = document.getElementById('tc-modal-container');
        container.innerHTML = `
        <div class="modal fade" id="tcNoticeModal" tabindex="-1">
            <div class="modal-dialog modal-dialog-centered modal-sm">
                <div class="modal-content border-0 shadow">
                    <div class="modal-header bg-${variant} ${variant === 'warning' ? 'text-dark' : 'text-white'} py-2">
                        <h6 class="modal-title fw-bold mb-0">${TC.ui.escapeHtml(title)}</h6>
                        <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body">${TC.ui.escapeHtml(text)}</div>
                    <div class="modal-footer py-1">
                        <button type="button" class="btn btn-sm btn-secondary" data-bs-dismiss="modal">OK</button>
                    </div>
                </div>
            </div>
        </div>`;
        bootstrap.Modal.getOrCreateInstance(document.getElementById('tcNoticeModal')).show();
    },

    openNewAppModal: function() {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        this.disposeActiveModals();
        const container = document.getElementById('tc-modal-container');
        container.innerHTML = `
        <div class="modal fade" id="tcNewAppModal" tabindex="-1">
            <div class="modal-dialog modal-dialog-centered modal-sm">
                <div class="modal-content border-0 shadow-lg">
                    <div class="modal-header bg-dark text-white py-2">
                        <h6 class="modal-title fw-bold mb-0"><i class="bi bi-app-indicator me-2 text-info"></i>${TC.ui.escapeHtml(t('tc_new_app_modal_title', 'Neue App anlegen'))}</h6>
                        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body bg-light">
                        <label class="form-label small fw-bold">${TC.ui.escapeHtml(t('tc_app_code_label', 'App-Kürzel *'))}</label>
                        <input type="text" id="new-app-code" class="form-control fw-bold text-uppercase font-monospace" maxlength="30" placeholder="z.B. FORTKNOX">
                        <div class="form-text small">${TC.ui.escapeHtml(t('tc_app_code_hint', 'Erlaubt: A-Z, 0-9, _ und -'))}</div>
                    </div>
                    <div class="modal-footer bg-light py-2">
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-dismiss="modal">${TC.ui.escapeHtml(t('tc_cancel_btn', 'Abbrechen'))}</button>
                        <button type="button" class="btn btn-sm btn-primary fw-bold px-3" onclick="TC.modals.saveNewApp()">${TC.ui.escapeHtml(t('tc_create_btn', 'Anlegen'))}</button>
                    </div>
                </div>
            </div>
        </div>`;
        const modalEl = document.getElementById('tcNewAppModal');
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modalEl.addEventListener('shown.bs.modal', () => document.getElementById('new-app-code')?.focus(), { once: true });
        modal.show();
    },

    saveNewApp: async function() {
        const raw = document.getElementById('new-app-code')?.value || '';
        const cleanCode = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (!cleanCode) {
            this.showNotice('Hinweis', 'Bitte ein gültiges App-Kürzel eingeben (z.B. FORTKNOX).', 'warning');
            return;
        }
        bootstrap.Modal.getInstance(document.getElementById('tcNewAppModal'))?.hide();
        await TC.app.registerAndSelectApp(cleanCode);
        this.openCaseModal();
    },

    openExecuteModal: function(executionId) {
        if (TC.app.state.viewingArchivedCycle) {
            this.showNotice('Hinweis', 'Archivierte Zyklen sind schreibgeschützt.', 'warning');
            return;
        }
        const item = TC.app.state.executions.find(x => x.execution_id === executionId);
        if (!item) return;

        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const defaultTester = item.tested_by || localStorage.getItem('tc_tester') || '';
        const relLabel = t('tc_related_cases', 'Verknüpfte Testfälle');
        const relPlaceholder = t('tc_related_placeholder', 'z.B. #0097, #0103');
        const plannedLabel = t('tc_col_planned_tester', 'Tester geplant');
        const performedLabel = t('tc_col_tester', 'Durchgeführt von');

        this.disposeActiveModals();
        const container = document.getElementById('tc-modal-container');
        container.innerHTML = `
        <div class="modal fade" id="tcExecModal" tabindex="-1">
            <div class="modal-dialog modal-lg modal-dialog-centered">
                <div class="modal-content border-0 shadow-lg">
                    <div class="modal-header bg-dark text-white py-2">
                        <h6 class="modal-title fw-bold mb-0">${TC.ui.escapeHtml(item.tc_code)} – ${TC.ui.escapeHtml(item.description)}</h6>
                        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body bg-light">
                        <div class="card border-0 shadow-sm mb-3">
                            <div class="card-body py-2 small">
                                <div><strong>Aktionen:</strong> <span class="pre-wrap">${TC.ui.escapeHtml(item.actions)}</span></div>
                                <div class="mt-1"><strong>Erwartet:</strong> <span class="pre-wrap">${TC.ui.escapeHtml(item.expected_outcome)}</span></div>
                            </div>
                        </div>
                        <div class="row g-2 mb-3">
                            <div class="col-md-4">
                                <label class="form-label small fw-bold">Ergebnis *</label>
                                <select id="exec-result" class="form-select fw-bold">
                                    <option value="OPEN" ${item.result === 'OPEN' ? 'selected' : ''}>OPEN (Offen)</option>
                                    <option value="OK" ${item.result === 'OK' ? 'selected' : ''}>OK (Bestanden)</option>
                                    <option value="NOK" ${item.result === 'NOK' ? 'selected' : ''}>NOK (Fehlerhaft)</option>
                                    <option value="CBT" ${item.result === 'CBT' ? 'selected' : ''}>CBT (Cannot Be Tested)</option>
                                    <option value="FR" ${item.result === 'FR' ? 'selected' : ''}>FR (Feature Request)</option>
                                    <option value="TBD" ${item.result === 'TBD' ? 'selected' : ''}>TBD (To Be Discussed)</option>
                                    <option value="FIX-RETEST" ${item.result === 'FIX-RETEST' ? 'selected' : ''}>FIX-Retest (Behoben – Nachtest)</option>
                                </select>
                            </div>
                            <div class="col-md-4">
                                <label class="form-label small fw-bold text-warning-emphasis">${TC.ui.escapeHtml(plannedLabel)}</label>
                                <select id="exec-planned-tester" class="form-select fw-bold">
                                    ${this.buildTesterOptionsHtml(item.planned_tester || '', '—')}
                                </select>
                            </div>
                            <div class="col-md-4">
                                <label class="form-label small fw-bold text-success">${TC.ui.escapeHtml(performedLabel)}</label>
                                <select id="exec-tester" class="form-select fw-bold">
                                    ${this.buildTesterOptionsHtml(defaultTester, '—')}
                                </select>
                            </div>
                        </div>
                        <div class="mb-3">
                            <label class="form-label small fw-bold text-info">${TC.ui.escapeHtml(relLabel)}</label>
                            <input type="text" id="exec-related" class="form-control font-monospace" value="${TC.ui.escapeHtml(item.related_cases || '')}" placeholder="${TC.ui.escapeHtml(relPlaceholder)}">
                        </div>
                        <div class="mb-3">
                            <label class="form-label small fw-bold text-danger">Follow Up (Tester-Befund / Fehlerbeschreibung)</label>
                            <textarea id="exec-followup" class="form-control" rows="3">${TC.ui.escapeHtml(item.follow_up)}</textarea>
                        </div>
                        <div>
                            <label class="form-label small fw-bold text-primary">Comment Development (Antwort / Fix-Status)</label>
                            <textarea id="exec-dev" class="form-control" rows="3">${TC.ui.escapeHtml(item.comment_dev)}</textarea>
                        </div>
                    </div>
                    <div class="modal-footer bg-light py-2">
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-dismiss="modal">${TC.ui.escapeHtml(t('tc_cancel_btn', 'Abbrechen'))}</button>
                        <button type="button" class="btn btn-sm btn-primary fw-bold px-4" onclick="TC.modals.saveExecution(${executionId})">${TC.ui.escapeHtml(t('tc_save_btn', 'Speichern'))}</button>
                    </div>
                </div>
            </div>
        </div>`;
        bootstrap.Modal.getOrCreateInstance(document.getElementById('tcExecModal')).show();
    },

    saveExecution: async function(executionId) {
        const result = document.getElementById('exec-result').value;
        const plannedTester = document.getElementById('exec-planned-tester').value.trim().toUpperCase();
        const testedBy = document.getElementById('exec-tester').value.trim().toUpperCase();
        const relatedCases = document.getElementById('exec-related').value.trim();
        const followUp = document.getElementById('exec-followup').value;
        const commentDev = document.getElementById('exec-dev').value;

        if (testedBy) {
            localStorage.setItem('tc_tester', testedBy);
            const topTester = document.getElementById('sel-header-tester');
            if (topTester) topTester.value = testedBy;
        }

        try {
            await TC.api.updateExecution(executionId, {
                result,
                planned_tester: plannedTester,
                tested_by: testedBy,
                related_cases: relatedCases,
                follow_up: followUp,
                comment_dev: commentDev
            });
            bootstrap.Modal.getInstance(document.getElementById('tcExecModal'))?.hide();
            await TC.app.initData();
        } catch (e) {
            this.showNotice('Fehler', e.message, 'danger');
        }
    },

    openNewCycleModal: function(preselectedIds = null, preselectedTester = null) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const cases = TC.app.state.allCases || [];
        const preselectedSet = Array.isArray(preselectedIds) ? new Set(preselectedIds) : null;
        const sourceExecs = (TC.app.state.activeCycleAllExecutions && TC.app.state.activeCycleAllExecutions.length)
            ? TC.app.state.activeCycleAllExecutions
            : (TC.app.state.executions || []);
        const previousOpenIds = new Set(
            sourceExecs
                .filter(e => ['NOK', 'CBT', 'FR', 'TBD', 'FIX-RETEST', 'OPEN'].includes(e.result))
                .map(e => e.test_case_id)
        );

        const modCounts = {};
        for (const c of cases) {
            const m = c.module || 'General';
            modCounts[m] = (modCounts[m] || 0) + 1;
        }
        const modules = Object.keys(modCounts).sort((a, b) => a.localeCompare(b));
        const allModLabel = t('tc_all_modules', 'Alle Module');
        const selVisLabel = t('tc_select_visible', 'Sichtbare auswählen');
        const deselVisLabel = t('tc_deselect_visible', 'Sichtbare abwählen');

        const modOptionsHtml =
            `<option value="ALL">${TC.ui.escapeHtml(allModLabel)} (${cases.length})</option>` +
            modules.map(m => `<option value="${TC.ui.escapeHtml(m)}">${TC.ui.escapeHtml(m)} (${modCounts[m]})</option>`).join('');

        const rowsHtml = cases.map(c => {
            const isChecked = preselectedSet ? preselectedSet.has(c.id) : (c.is_active !== false);
            return `
            <tr class="cyc-tc-row ${c.is_active ? '' : 'opacity-75'}" data-module="${TC.ui.escapeHtml(c.module || 'General')}">
                <td class="ps-3"><input type="checkbox" class="form-check-input cyc-tc-cb" value="${c.id}" ${isChecked ? 'checked' : ''}></td>
                <td class="tc-code">${TC.ui.escapeHtml(c.tc_code)}</td>
                <td><span class="badge bg-light text-dark border">${TC.ui.escapeHtml(c.module)}</span></td>
                <td>${TC.ui.escapeHtml(c.description)}${c.is_active ? '' : ' <span class="badge bg-secondary ms-1">Inaktiv</span>'}</td>
            </tr>`;
        }).join('');

        this.disposeActiveModals();
        const container = document.getElementById('tc-modal-container');
        container.innerHTML = `
        <div class="modal fade" id="tcNewCycleModal" tabindex="-1">
            <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
                <div class="modal-content border-0 shadow-lg">
                    <div class="modal-header bg-dark text-white py-2">
                        <h6 class="modal-title fw-bold mb-0"><i class="bi bi-plus-circle me-2 text-info"></i>${TC.ui.escapeHtml(t('tc_new_cycle', 'Neuen Testzyklus anlegen'))}</h6>
                        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body bg-light">
                        <div class="row g-2 mb-3">
                            <div class="col-md-4">
                                <label class="form-label small fw-bold">Zyklus-Name * (z.B. Test-03-T2)</label>
                                <input type="text" id="cyc-name" class="form-control fw-bold" placeholder="Test-03-T2">
                            </div>
                            <div class="col-md-4">
                                <label class="form-label small fw-bold">${TC.ui.escapeHtml(t('tc_assign_to_tester', 'Geplant für'))}</label>
                                <select id="cyc-planned-tester" class="form-select fw-bold">
                                    ${this.buildTesterOptionsHtml(preselectedTester || '', t('tc_no_tester_default', '(ohne Vorgabe)'))}
                                </select>
                            </div>
                            <div class="col-md-4">
                                <label class="form-label small fw-bold">Notiz (optional)</label>
                                <input type="text" id="cyc-notes" class="form-control" placeholder="z.B. Zweittest T2">
                            </div>
                        </div>
                        <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                            <select id="cyc-module-filter" class="form-select form-select-sm" style="width: 210px;">
                                ${modOptionsHtml}
                            </select>
                            <button type="button" class="btn btn-outline-primary btn-sm" id="btn-cyc-sel-vis">${TC.ui.escapeHtml(selVisLabel)}</button>
                            <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-cyc-desel-vis">${TC.ui.escapeHtml(deselVisLabel)}</button>
                            <button type="button" class="btn btn-outline-warning text-dark btn-sm" id="btn-select-retest">${TC.ui.escapeHtml(t('tc_select_retest_btn', 'Nur NOK / CBT / FR / TBD / FIX-Retest / Offen aus aktuellem Zyklus'))}</button>
                        </div>
                        <div class="table-responsive bg-white border rounded" style="max-height: 340px;">
                            <table class="table table-sm table-hover align-middle mb-0">
                                <thead class="table-light small">
                                    <tr><th class="ps-3" style="width: 36px;"></th><th>ID</th><th>Modul</th><th>Beschreibung</th></tr>
                                </thead>
                                <tbody>${rowsHtml}</tbody>
                            </table>
                        </div>
                    </div>
                    <div class="modal-footer bg-light py-2">
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-dismiss="modal">${TC.ui.escapeHtml(t('tc_cancel_btn', 'Abbrechen'))}</button>
                        <button type="button" class="btn btn-sm btn-primary fw-bold px-4" onclick="TC.modals.saveNewCycle()">Zyklus erstellen</button>
                    </div>
                </div>
            </div>
        </div>`;

        document.getElementById('cyc-module-filter').onchange = (e) => {
            const mod = e.target.value;
            document.querySelectorAll('.cyc-tc-row').forEach(row => {
                row.style.display = (mod === 'ALL' || row.getAttribute('data-module') === mod) ? '' : 'none';
            });
        };

        document.getElementById('btn-cyc-sel-vis').onclick = () => {
            document.querySelectorAll('.cyc-tc-row').forEach(row => {
                if (row.style.display !== 'none') {
                    const cb = row.querySelector('.cyc-tc-cb');
                    if (cb) cb.checked = true;
                }
            });
        };

        document.getElementById('btn-cyc-desel-vis').onclick = () => {
            document.querySelectorAll('.cyc-tc-row').forEach(row => {
                if (row.style.display !== 'none') {
                    const cb = row.querySelector('.cyc-tc-cb');
                    if (cb) cb.checked = false;
                }
            });
        };

        document.getElementById('btn-select-retest').onclick = () => {
            document.querySelectorAll('.cyc-tc-cb').forEach(cb => {
                cb.checked = previousOpenIds.has(parseInt(cb.value, 10));
            });
        };

        bootstrap.Modal.getOrCreateInstance(document.getElementById('tcNewCycleModal')).show();
    },

    saveNewCycle: async function() {
        const name = document.getElementById('cyc-name').value.trim();
        const notes = document.getElementById('cyc-notes').value.trim();
        const plannedTester = (document.getElementById('cyc-planned-tester')?.value || '').trim().toUpperCase() || null;
        const selectedIds = Array.from(document.querySelectorAll('.cyc-tc-cb:checked')).map(cb => parseInt(cb.value, 10));

        if (!name) {
            this.showNotice('Hinweis', 'Bitte einen eindeutigen Namen für den Testzyklus angeben.', 'warning');
            return;
        }
        if (selectedIds.length === 0) {
            this.showNotice('Hinweis', 'Bitte mindestens einen Testfall auswählen.', 'warning');
            return;
        }

        try {
            const res = await TC.api.createCycle({
                app_code: TC.app.state.appCode,
                name,
                notes,
                planned_tester: plannedTester,
                test_case_ids: selectedIds
            });
            bootstrap.Modal.getInstance(document.getElementById('tcNewCycleModal'))?.hide();
            TC.app.state.selectedMasterIds.clear();
            TC.app.state.viewingArchivedCycle = null;
            TC.app.state.cycleId = res.id;
            TC.app.setViewMode('cycle');
            await TC.app.initData();
        } catch (e) {
            this.showNotice('Fehler', e.message, 'danger');
        }
    },

    openCaseModal: function(caseId = null) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const existing = caseId ? TC.app.state.allCases.find(c => c.id === caseId) : null;
        const relLabel = t('tc_related_cases', 'Verknüpfte Testfälle');
        const relPlaceholder = t('tc_related_placeholder', 'z.B. #0097, #0103');
        const isActive = existing ? (existing.is_active !== false) : true;

        this.disposeActiveModals();
        const container = document.getElementById('tc-modal-container');
        container.innerHTML = `
        <div class="modal fade" id="tcCaseModal" tabindex="-1">
            <div class="modal-dialog modal-lg modal-dialog-centered">
                <div class="modal-content border-0 shadow-lg">
                    <div class="modal-header bg-dark text-white py-2">
                        <h6 class="modal-title fw-bold mb-0">${existing ? `Testfall bearbeiten (${TC.ui.escapeHtml(existing.tc_code)})` : 'Neuen Master-Testfall anlegen'}</h6>
                        <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                    </div>
                    <div class="modal-body bg-light">
                        <div class="row g-2 mb-3 align-items-end">
                            <div class="col-md-2">
                                <label class="form-label small fw-bold">App *</label>
                                <input type="text" id="case-app-code" list="case-app-list" class="form-control fw-bold text-uppercase font-monospace" value="${TC.ui.escapeHtml(existing?.app_code || TC.app.state.appCode || '')}" placeholder="z.B. MYAPP" ${existing ? 'readonly' : ''}>
                                <datalist id="case-app-list">
                                    ${(TC.app.state.apps || []).map(a => `<option value="${TC.ui.escapeHtml(a)}">`).join('')}
                                </datalist>
                            </div>
                            <div class="col-md-2">
                                <label class="form-label small fw-bold">Testcase-ID</label>
                                <input type="text" id="case-code" class="form-control font-monospace" value="${TC.ui.escapeHtml(existing?.tc_code || '')}" ${existing ? 'readonly' : ''} placeholder="Auto (#0001)">
                            </div>
                            <div class="col-md-5">
                                <label class="form-label small fw-bold">Modul *</label>
                                <input type="text" id="case-module" class="form-control" value="${TC.ui.escapeHtml(existing?.module || '')}" placeholder="z.B. Dashboard, FIN, Core">
                            </div>
                            <div class="col-md-3">
                                <div class="form-check form-switch mb-2">
                                    <input class="form-check-input" type="checkbox" id="case-active" ${isActive ? 'checked' : ''}>
                                    <label class="form-check-label small fw-bold" for="case-active">Aktiv in Basis</label>
                                </div>
                            </div>
                        </div>
                        <div class="mb-3">
                            <label class="form-label small fw-bold">Beschreibung (Description) *</label>
                            <input type="text" id="case-desc" class="form-control" value="${TC.ui.escapeHtml(existing?.description || '')}">
                        </div>
                        <div class="row g-2 mb-3">
                            <div class="col-md-7">
                                <label class="form-label small fw-bold">Eingabewerte (Input Values)</label>
                                <input type="text" id="case-inputs" class="form-control" value="${TC.ui.escapeHtml(existing?.input_values || '')}">
                            </div>
                            <div class="col-md-5">
                                <label class="form-label small fw-bold text-info">${TC.ui.escapeHtml(relLabel)}</label>
                                <input type="text" id="case-related" class="form-control font-monospace" value="${TC.ui.escapeHtml(existing?.related_cases || '')}" placeholder="${TC.ui.escapeHtml(relPlaceholder)}">
                            </div>
                        </div>
                        <div class="mb-3">
                            <label class="form-label small fw-bold">Testschritte (Actions) *</label>
                            <textarea id="case-actions" class="form-control" rows="3">${TC.ui.escapeHtml(existing?.actions || '')}</textarea>
                        </div>
                        <div>
                            <label class="form-label small fw-bold">Erwartetes Ergebnis (Outcome) *</label>
                            <textarea id="case-outcome" class="form-control" rows="3">${TC.ui.escapeHtml(existing?.expected_outcome || '')}</textarea>
                        </div>
                    </div>
                    <div class="modal-footer bg-light py-2">
                        <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-dismiss="modal">${TC.ui.escapeHtml(t('tc_cancel_btn', 'Abbrechen'))}</button>
                        <button type="button" class="btn btn-sm btn-primary fw-bold px-4" onclick="TC.modals.saveCase(${caseId || 'null'})">${TC.ui.escapeHtml(t('tc_save_btn', 'Speichern'))}</button>
                    </div>
                </div>
            </div>
        </div>`;
        bootstrap.Modal.getOrCreateInstance(document.getElementById('tcCaseModal')).show();
    },

    saveCase: async function(caseId) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const chosenApp = (document.getElementById('case-app-code')?.value || TC.app.state.appCode || '')
            .trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (!chosenApp) {
            this.showNotice(
                t('tc_notice_title', 'Hinweis'),
                t('tc_app_code_required', 'Bitte ein gültiges App-Kürzel angeben (z.B. MYAPP).'),
                'warning'
            );
            return;
        }
        const payload = {
            app_code: chosenApp,
            tc_code: document.getElementById('case-code').value.trim() || null,
            module: document.getElementById('case-module').value.trim() || 'General',
            description: document.getElementById('case-desc').value.trim(),
            input_values: document.getElementById('case-inputs').value.trim() || null,
            related_cases: document.getElementById('case-related').value.trim() || null,
            actions: document.getElementById('case-actions').value.trim(),
            expected_outcome: document.getElementById('case-outcome').value.trim(),
            is_active: document.getElementById('case-active').checked
        };
        if (!payload.description || !payload.actions || !payload.expected_outcome) {
            this.showNotice('Hinweis', 'Bitte Beschreibung, Testschritte und erwartetes Ergebnis ausfüllen.', 'warning');
            return;
        }
        try {
            if (caseId) {
                await TC.api.updateCase(caseId, payload);
            } else {
                await TC.api.createCase(payload);
            }
            bootstrap.Modal.getInstance(document.getElementById('tcCaseModal'))?.hide();
            if (chosenApp !== TC.app.state.appCode) {
                await TC.app.registerAndSelectApp(chosenApp);
            } else {
                await TC.app.initData();
            }
        } catch (e) {
            this.showNotice('Fehler', e.message, 'danger');
        }
    },

    openHistoryModal: async function(caseId) {
        try {
            const data = await TC.api.getCaseHistory(caseId);
            const rows = (data.history || []).map(h => `
                <tr>
                    <td class="ps-3 text-nowrap small text-muted">${TC.ui.escapeHtml(h.changed_at)}</td>
                    <td class="fw-bold small">${TC.ui.escapeHtml(h.cycle_name)}</td>
                    <td>${h.old_result ? TC.ui.badgeForResult(h.old_result) + ' → ' : ''}${TC.ui.badgeForResult(h.new_result)}</td>
                    <td class="fw-bold small">${TC.ui.escapeHtml(h.changed_by)}</td>
                    <td class="small pre-wrap">${TC.ui.escapeHtml(h.follow_up || '-')}</td>
                    <td class="small pre-wrap pe-3">${TC.ui.escapeHtml(h.comment_dev || '-')}</td>
                </tr>`).join('');

            this.disposeActiveModals();
            const container = document.getElementById('tc-modal-container');
            container.innerHTML = `
            <div class="modal fade" id="tcHistoryModal" tabindex="-1">
                <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
                    <div class="modal-content border-0 shadow-lg">
                        <div class="modal-header bg-dark text-white py-2">
                            <h6 class="modal-title fw-bold mb-0"><i class="bi bi-clock-history me-2 text-info"></i>Historie: ${TC.ui.escapeHtml(data.tc_code)} – ${TC.ui.escapeHtml(data.description)}</h6>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body p-0">
                            <table class="table table-sm table-striped align-middle mb-0">
                                <thead class="table-light small">
                                    <tr><th class="ps-3">Zeitpunkt</th><th>Zyklus</th><th>Status</th><th>Tester</th><th>Follow Up</th><th class="pe-3">Comment Dev</th></tr>
                                </thead>
                                <tbody>${rows || '<tr><td colspan="6" class="text-center py-4 text-muted">Noch keine Historie vorhanden.</td></tr>'}</tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>`;
            bootstrap.Modal.getOrCreateInstance(document.getElementById('tcHistoryModal')).show();
        } catch (e) {
            this.showNotice('Fehler', e.message, 'danger');
        }
    }
};
