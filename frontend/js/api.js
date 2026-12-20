window.TC = window.TC || {};

window.TC.api = {
    _detectBaseUrl: function() {
        if (window.TC_API_BASE) {
            return String(window.TC_API_BASE).replace(/\/+$/, '');
        }
        const p = window.location.pathname || '/';
        const dir = p.replace(/\/(index\.html|help\.html)?$/i, '').replace(/\/+$/, '');
        return `${dir}/api`;
    },

    get baseUrl() {
        return this._detectBaseUrl();
    },

    request: async function(path, options = {}) {
        const res = await fetch(`${this.baseUrl}${path}`, {
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
            ...options
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${res.status}`);
        }
        return await res.json();
    },

    currentLang: function() { return (window.TC.i18n && TC.i18n.lang) ? TC.i18n.lang : 'de'; },

    getTesters: function(includeInactive = false) {
        return this.request(`/testers?include_inactive=${includeInactive ? 'true' : 'false'}`);
    },
    createTester: function(payload) {
        return this.request('/testers', { method: 'POST', body: JSON.stringify(payload) });
    },
    updateTester: function(id, payload) {
        return this.request(`/testers/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    },

    getApps: function() { return this.request('/apps'); },
    getCases: function(appCode, includeSummary = true) {
        return this.request(`/cases?app_code=${encodeURIComponent(appCode)}&lang=${encodeURIComponent(this.currentLang())}&include_summary=${includeSummary ? 'true' : 'false'}`);
    },
    createCase: function(payload) { return this.request('/cases', { method: 'POST', body: JSON.stringify(payload) }); },
    updateCase: function(id, payload) { return this.request(`/cases/${id}`, { method: 'PUT', body: JSON.stringify(payload) }); },
    getCaseResults: function(id) {
        return this.request(`/cases/${id}/results?lang=${encodeURIComponent(this.currentLang())}`);
    },
    getCaseHistory: function(id) { return this.request(`/cases/${id}/history?lang=${encodeURIComponent(this.currentLang())}`); },

    getCycles: function(appCode, includeArchived = false) {
        return this.request(`/cycles?app_code=${encodeURIComponent(appCode)}&include_archived=${includeArchived ? 'true' : 'false'}`);
    },
    createCycle: function(payload) { return this.request('/cycles', { method: 'POST', body: JSON.stringify(payload) }); },
    updateCycleStatus: function(cycleId, payload) {
        return this.request(`/cycles/${cycleId}/status`, { method: 'PUT', body: JSON.stringify(payload) });
    },
    archiveRound: function(appCode, roundLabel) {
        return this.request(`/apps/${encodeURIComponent(appCode)}/archive-round`, {
            method: 'POST',
            body: JSON.stringify({ round_label: roundLabel })
        });
    },
    addCasesToCycle: function(cycleId, testCaseIds, plannedTester = null) {
        const body = { test_case_ids: testCaseIds };
        if (plannedTester) body.planned_tester = plannedTester;
        return this.request(`/cycles/${cycleId}/add-cases`, {
            method: 'POST',
            body: JSON.stringify(body)
        });
    },
    getExecutions: function(cycleId, params = {}) {
        const qs = new URLSearchParams({ ...params, lang: this.currentLang() }).toString();
        return this.request(`/cycles/${cycleId}/executions?${qs}`);
    },
    updateExecution: function(execId, payload) {
        return this.request(`/executions/${execId}`, { method: 'PUT', body: JSON.stringify(payload) });
    }
};
