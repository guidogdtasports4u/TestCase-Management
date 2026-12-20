window.TC = window.TC || {};

window.TC.ui = {
    escapeHtml: function(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    badgeForResult: function(res) {
        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);
        const map = {
            OK: '<span class="badge bg-success">OK</span>',
            NOK: '<span class="badge bg-danger">NOK</span>',
            CBT: '<span class="badge bg-warning text-dark">CBT</span>',
            FR: '<span class="badge bg-info text-dark" title="Feature Request">FR</span>',
            TBD: '<span class="badge bg-primary" title="To Be Discussed">TBD</span>',
            'FIX-RETEST': '<span class="badge badge-retest" title="Fixed – Ready for Retest">FIX-Retest</span>',
            OPEN: '<span class="badge bg-secondary">OPEN</span>',
            UNTESTED: `<span class="badge bg-light text-muted border">${this.escapeHtml(t('tc_untested', 'Ungetestet'))}</span>`
        };
        return map[res] || `<span class="badge bg-light text-dark border">${this.escapeHtml(res)}</span>`;
    },

    renderTesterChips: function(entries) {
        if (!entries || entries.length === 0) return '';
        return `<div class="d-flex flex-wrap gap-1 mt-1">${entries.map(e => {
            const labelCode = e.tester || '?';
            const statusText = e.result === 'FIX-RETEST' ? 'RETEST' : e.result;
            const titleParts = [];
            if (e.tester) {
                titleParts.push(e.tester_name ? `${e.tester} – ${e.tester_name}` : e.tester);
            }
            titleParts.push(`${e.cycle_name || ''}: ${e.result}`);
            if (e.updated_at) titleParts.push(e.updated_at);
            return `<span class="tester-chip tester-chip-${this.escapeHtml(e.result)}" title="${this.escapeHtml(titleParts.join(' | '))}">${this.escapeHtml(labelCode)}: ${this.escapeHtml(statusText)}</span>`;
        }).join('')}</div>`;
    },

    renderTableHeader: function(viewMode) {
        const thead = document.getElementById('tc-thead');
        if (!thead) return;

        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);

        if (viewMode === 'master') {
            thead.innerHTML = `
                <tr>
                    <th class="ps-3" style="width: 38px;">
                        <input type="checkbox" class="form-check-input" id="cb-master-select-all" onchange="TC.app.toggleAllMasterSelection(this.checked)">
                    </th>
                    <th style="width: 78px;">ID</th>
                    <th style="width: 135px;">${this.escapeHtml(t('tc_col_module', 'Modul'))}</th>
                    <th style="width: 28%;">${this.escapeHtml(t('tc_col_desc', 'Beschreibung & Schritte'))}</th>
                    <th style="width: 22%;">${this.escapeHtml(t('tc_col_outcome', 'Erwartetes Ergebnis'))}</th>
                    <th style="width: 170px;">${this.escapeHtml(t('tc_col_test_status', 'Teststand'))}</th>
                    <th style="width: 98px;">${this.escapeHtml(t('tc_col_status', 'Status'))}</th>
                    <th class="text-end pe-3" style="width: 135px;">${this.escapeHtml(t('tc_col_actions', 'Aktion'))}</th>
                </tr>`;
        } else {
            thead.innerHTML = `
                <tr>
                    <th class="ps-3" style="width: 78px;">ID</th>
                    <th style="width: 130px;">${this.escapeHtml(t('tc_col_module', 'Modul'))}</th>
                    <th style="width: 21%;">${this.escapeHtml(t('tc_col_desc', 'Beschreibung & Schritte'))}</th>
                    <th style="width: 18%;">${this.escapeHtml(t('tc_col_outcome', 'Erwartetes Ergebnis'))}</th>
                    <th style="width: 95px;">${this.escapeHtml(t('tc_col_result', 'Ergebnis'))}</th>
                    <th style="width: 82px;">${this.escapeHtml(t('tc_col_planned_tester', 'Geplant'))}</th>
                    <th style="width: 82px;">${this.escapeHtml(t('tc_col_tester', 'Getestet von'))}</th>
                    <th style="width: 21%;">${this.escapeHtml(t('tc_col_notes', 'Follow Up / Dev-Kommentar'))}</th>
                    <th class="text-end pe-3" style="width: 155px;">${this.escapeHtml(t('tc_col_actions', 'Aktion'))}</th>
                </tr>`;
        }
    },

    renderExecutionsTable: function(items, isReadOnly = false, customEmptyMsg = null) {
        this.renderTableHeader('cycle');
        const tbody = document.getElementById('tc-tbody');
        if (!tbody) return;

        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);

        if (!items || items.length === 0) {
            if (customEmptyMsg) {
                tbody.innerHTML = `<tr><td colspan="9" class="text-center py-5 text-muted"><i class="bi bi-calendar-x d-block fs-4 mb-2 text-secondary"></i><span class="fw-semibold">${this.escapeHtml(customEmptyMsg)}</span></td></tr>`;
            } else {
                const emptyMsg = t('tc_empty_list', 'Keine Testfälle für den gewählten Filter gefunden.');
                tbody.innerHTML = `<tr><td colspan="9" class="text-center py-5 text-muted fst-italic">${this.escapeHtml(emptyMsg)}</td></tr>`;
            }
            return;
        }

        const testerFilterTitle = t('tc_filter_by_tester_hint', 'Klick zum Filtern nach Tester');
        const modTitle = t('tc_filter_by_module_hint', 'Klick zum Filtern nach Modul');
        const resultsTitle = t('tc_test_results_btn', 'Test Resultate');
        const activeTesterFilter = (TC.app?.state?.testerFilter || 'ALL').toUpperCase();

        tbody.innerHTML = items.map(item => {
            const inputBadge = item.input_values
                ? `<div class="small text-primary mt-1"><i class="bi bi-keyboard me-1"></i>${this.escapeHtml(item.input_values)}</div>`
                : '';
            const relatedBadge = item.related_cases
                ? `<div class="small text-info mt-1"><i class="bi bi-link-45deg me-1"></i><strong>Ref:</strong> <span class="font-monospace">${this.escapeHtml(item.related_cases)}</span></div>`
                : '';
            const followUpHtml = item.follow_up
                ? `<div class="small text-danger pre-wrap mb-1"><strong>Follow Up:</strong> ${this.escapeHtml(item.follow_up)}</div>`
                : '';
            const devHtml = item.comment_dev
                ? `<div class="small text-secondary pre-wrap"><strong>Dev:</strong> ${this.escapeHtml(item.comment_dev)}</div>`
                : '';
            const isModActive = TC.app?.state?.moduleFilter === item.module;
            const modBadgeClass = isModActive ? 'bg-primary text-white' : 'bg-light text-dark border';

            const renderTesterCell = (code, isPlanned) => {
                const clean = (code || '').trim().toUpperCase();
                if (!clean) return '<span class="text-muted small">-</span>';
                const fullName = TC.app?.getTesterName ? TC.app.getTesterName(clean) : '';
                const titleStr = fullName ? `${clean} – ${fullName} (${testerFilterTitle})` : testerFilterTitle;
                const isSelected = activeTesterFilter === clean;
                const badgeCls = isSelected
                    ? 'bg-primary text-white'
                    : (isPlanned ? 'bg-warning bg-opacity-10 text-dark border border-warning' : 'bg-success bg-opacity-10 text-success border border-success');
                return `<span class="badge ${badgeCls}" style="cursor: pointer;" data-tester="${this.escapeHtml(clean)}" title="${this.escapeHtml(titleStr)}" onclick="TC.app.toggleTesterFilter(this.dataset.tester)">${this.escapeHtml(clean)}</span>`;
            };

            const editBtn = isReadOnly
                ? ''
                : `<button class="btn btn-sm btn-outline-primary me-1" title="Test bewerten / kommentieren" onclick="TC.modals.openExecuteModal(${item.execution_id})">
                        <i class="bi bi-pencil-square"></i>
                   </button>`;

            return `
            <tr>
                <td class="ps-3 tc-code text-primary">${this.escapeHtml(item.tc_code)}</td>
                <td><span class="badge ${modBadgeClass}" style="cursor: pointer;" data-module="${this.escapeHtml(item.module)}" title="${this.escapeHtml(modTitle)}" onclick="TC.app.toggleModuleFilter(this.dataset.module)">${this.escapeHtml(item.module)}</span></td>
                <td>
                    <div class="fw-bold text-dark">${this.escapeHtml(item.description)}</div>
                    <div class="small text-muted pre-wrap mt-1">${this.escapeHtml(item.actions)}</div>
                    ${inputBadge}
                    ${relatedBadge}
                </td>
                <td class="small pre-wrap">${this.escapeHtml(item.expected_outcome)}</td>
                <td>${this.badgeForResult(item.result)}</td>
                <td>${renderTesterCell(item.planned_tester, true)}</td>
                <td>${renderTesterCell(item.tested_by, false)}</td>
                <td>${followUpHtml}${devHtml || (!followUpHtml ? '<span class="text-muted small">-</span>' : '')}</td>
                <td class="text-end pe-3 text-nowrap">
                    ${editBtn}
                    <button class="btn btn-sm btn-outline-info text-dark me-1" title="${this.escapeHtml(resultsTitle)}" onclick="TC.modalsAdmin.openResultsModal(${item.test_case_id})">
                        <i class="bi bi-clipboard2-data"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary me-1" title="Historie" onclick="TC.modals.openHistoryModal(${item.test_case_id})">
                        <i class="bi bi-clock-history"></i>
                    </button>
                    <button class="btn btn-sm btn-light border" title="Stammdaten bearbeiten" onclick="TC.modals.openCaseModal(${item.test_case_id})">
                        <i class="bi bi-gear"></i>
                    </button>
                </td>
            </tr>`;
        }).join('');
    },

    renderMasterTable: function(cases, selectedSet, activeCycleCaseIds) {
        this.renderTableHeader('master');
        const tbody = document.getElementById('tc-tbody');
        if (!tbody) return;

        const t = (k, fb) => (window.TC.i18n ? TC.i18n.t(k, fb) : fb);

        if (!cases || cases.length === 0) {
            const emptyMsg = t('tc_empty_list', 'Keine Testfälle für den gewählten Filter gefunden.');
            tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5 text-muted fst-italic">${this.escapeHtml(emptyMsg)}</td></tr>`;
            return;
        }

        const modTitle = t('tc_filter_by_module_hint', 'Klick zum Filtern nach Modul');
        const activeLabel = t('tc_status_active', 'Aktiv');
        const inactiveLabel = t('tc_status_inactive', 'Inaktiv');
        const inCycleLabel = t('tc_in_current_cycle', 'Im Zyklus');
        const resultsTitle = t('tc_test_results_btn', 'Test Resultate');
        const clickResultsHint = t('tc_click_results_hint', 'Klick für Test Resultate aller Tester');

        tbody.innerHTML = cases.map(c => {
            const isChecked = selectedSet.has(c.id);
            const inCycle = activeCycleCaseIds.has(c.id);
            const inputBadge = c.input_values
                ? `<div class="small text-primary mt-1"><i class="bi bi-keyboard me-1"></i>${this.escapeHtml(c.input_values)}</div>`
                : '';
            const relatedBadge = c.related_cases
                ? `<div class="small text-info mt-1"><i class="bi bi-link-45deg me-1"></i><strong>Ref:</strong> <span class="font-monospace">${this.escapeHtml(c.related_cases)}</span></div>`
                : '';
            const statusBadge = c.is_active
                ? `<span class="badge bg-success bg-opacity-10 text-success border border-success">${this.escapeHtml(activeLabel)}</span>`
                : `<span class="badge bg-secondary bg-opacity-10 text-secondary border border-secondary">${this.escapeHtml(inactiveLabel)}</span>`;
            const cycleBadge = inCycle
                ? `<div class="mt-1"><span class="badge bg-info bg-opacity-10 text-dark border border-info">${this.escapeHtml(inCycleLabel)}</span></div>`
                : '';
            const isModActive = TC.app?.state?.moduleFilter === c.module;
            const modBadgeClass = isModActive ? 'bg-primary text-white' : 'bg-light text-dark border';

            const critStatus = c.critical_status || 'UNTESTED';
            const chipsHtml = this.renderTesterChips(c.tester_statuses || []);

            return `
            <tr class="${c.is_active ? '' : 'opacity-75 bg-light'}">
                <td class="ps-3">
                    <input type="checkbox" class="form-check-input master-case-cb" value="${c.id}" ${isChecked ? 'checked' : ''} onchange="TC.app.toggleMasterSelection(${c.id}, this.checked)">
                </td>
                <td class="tc-code text-primary">${this.escapeHtml(c.tc_code)}</td>
                <td><span class="badge ${modBadgeClass}" style="cursor: pointer;" data-module="${this.escapeHtml(c.module)}" title="${this.escapeHtml(modTitle)}" onclick="TC.app.toggleModuleFilter(this.dataset.module)">${this.escapeHtml(c.module)}</span></td>
                <td>
                    <div class="fw-bold text-dark">${this.escapeHtml(c.description)}</div>
                    <div class="small text-muted pre-wrap mt-1">${this.escapeHtml(c.actions)}</div>
                    ${inputBadge}
                    ${relatedBadge}
                </td>
                <td class="small pre-wrap">${this.escapeHtml(c.expected_outcome)}</td>
                <td class="master-status-cell" title="${this.escapeHtml(clickResultsHint)}" onclick="TC.modalsAdmin.openResultsModal(${c.id})">
                    ${this.badgeForResult(critStatus)}
                    ${chipsHtml}
                </td>
                <td>${statusBadge}${cycleBadge}</td>
                <td class="text-end pe-3 text-nowrap">
                    <button class="btn btn-sm btn-outline-info text-dark me-1" title="${this.escapeHtml(resultsTitle)}" onclick="TC.modalsAdmin.openResultsModal(${c.id})">
                        <i class="bi bi-clipboard2-data"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary me-1" title="Historie" onclick="TC.modals.openHistoryModal(${c.id})">
                        <i class="bi bi-clock-history"></i>
                    </button>
                    <button class="btn btn-sm btn-primary" title="Stammdaten bearbeiten" onclick="TC.modals.openCaseModal(${c.id})">
                        <i class="bi bi-gear"></i>
                    </button>
                </td>
            </tr>`;
        }).join('');
    }
};
