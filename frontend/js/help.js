window.TC = window.TC || {};

window.TC.help = {
    supportedLangs: ['de', 'en', 'es', 'fr', 'it', 'pl'],
    cache: {},
    currentData: null,
    currentLang: 'de',

    escapeHtml: function(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    normalizeLang: function(raw) {
        const clean = String(raw || '').trim().toLowerCase();
        return this.supportedLangs.includes(clean) ? clean : 'de';
    },

    loadData: async function(lang) {
        const cleanLang = this.normalizeLang(lang);
        if (this.cache[cleanLang]) return this.cache[cleanLang];

        const tryLangs = cleanLang === 'de' ? ['de'] : [cleanLang, 'de'];
        for (const code of tryLangs) {
            try {
                const res = await fetch(`locales/help_${code}.json?v=${Date.now()}`, { cache: 'no-store' });
                if (res.ok) {
                    const data = await res.json();
                    this.cache[code] = data;
                    return data;
                }
            } catch (e) {
                console.warn(`Help load failed (${code}):`, e);
            }
        }
        throw new Error('Help file could not be loaded.');
    },

    formatCell: function(val, isFirstCol) {
        const text = String(val || '').trim();
        if (isFirstCol) {
            const badges = {
                OK: '<span class="badge bg-success">OK</span>',
                NOK: '<span class="badge bg-danger">NOK</span>',
                CBT: '<span class="badge bg-warning text-dark">CBT</span>',
                FR: '<span class="badge bg-info text-dark">FR</span>',
                TBD: '<span class="badge bg-primary">TBD</span>',
                'FIX-RETEST': '<span class="badge badge-retest">FIX-Retest</span>',
                OPEN: '<span class="badge bg-secondary">OPEN</span>',
                UNTESTED: '<span class="badge bg-light text-muted border">UNTESTED</span>'
            };
            if (badges[text]) return badges[text];
        }
        return this.escapeHtml(text);
    },

    renderSectionHtml: function(sec, idPrefix) {
        const paragraphs = (sec.paragraphs || [])
            .map(p => `<p class="mb-2">${this.escapeHtml(p)}</p>`)
            .join('');

        const bullets = (sec.bullets || []).length
            ? `<ul class="mb-2">${sec.bullets.map(b => `<li class="mb-1">${this.escapeHtml(b)}</li>`).join('')}</ul>`
            : '';

        const steps = (sec.steps || []).length
            ? `<ol class="mb-2">${sec.steps.map(s => `<li class="mb-1">${this.escapeHtml(s)}</li>`).join('')}</ol>`
            : '';

        let tableHtml = '';
        if (sec.table && Array.isArray(sec.table.headers) && Array.isArray(sec.table.rows)) {
            const head = sec.table.headers
                .map(h => `<th>${this.escapeHtml(h)}</th>`)
                .join('');
            const body = sec.table.rows
                .map(row => `<tr>${row.map((cell, idx) => `<td${idx === 0 ? ' class="text-nowrap"' : ''}>${this.formatCell(cell, idx === 0)}</td>`).join('')}</tr>`)
                .join('');
            tableHtml = `
                <div class="table-responsive border rounded mb-2">
                    <table class="table table-sm table-striped align-middle mb-0">
                        <thead class="table-light small"><tr>${head}</tr></thead>
                        <tbody class="small">${body}</tbody>
                    </table>
                </div>`;
        }

        let calloutHtml = '';
        if (sec.callout && sec.callout.text) {
            const variant = sec.callout.variant === 'warning' ? 'warning' : 'info';
            calloutHtml = `
                <div class="alert alert-${variant} py-2 px-3 small mb-0 mt-2">
                    ${sec.callout.title ? `<strong>${this.escapeHtml(sec.callout.title)}:</strong> ` : ''}${this.escapeHtml(sec.callout.text)}
                </div>`;
        }

        const searchText = [
            sec.title || '',
            ...(sec.paragraphs || []),
            ...(sec.bullets || []),
            ...(sec.steps || []),
            ...(sec.table?.rows || []).flat(),
            sec.callout?.title || '',
            sec.callout?.text || ''
        ].join(' ').toLowerCase();

        return `
            <section class="card border-0 shadow-sm mb-3 tc-help-section" id="${this.escapeHtml(idPrefix + sec.id)}" data-search="${this.escapeHtml(searchText)}">
                <div class="card-header bg-white fw-bold py-2 d-flex align-items-center gap-2">
                    <i class="bi ${this.escapeHtml(sec.icon || 'bi-info-circle')} text-primary"></i>
                    <span>${this.escapeHtml(sec.title || '')}</span>
                </div>
                <div class="card-body py-2 px-3 small">
                    ${paragraphs}
                    ${bullets}
                    ${steps}
                    ${tableHtml}
                    ${calloutHtml}
                </div>
            </section>`;
    },

    renderTocHtml: function(sections, idPrefix) {
        return (sections || []).map(sec => `
            <button type="button" class="btn btn-sm btn-outline-secondary text-start d-flex align-items-center gap-2 tc-help-toc-btn"
                    data-target="${this.escapeHtml(idPrefix + sec.id)}"
                    onclick="TC.help.scrollToSection(this.dataset.target)">
                <i class="bi ${this.escapeHtml(sec.icon || 'bi-dot')}"></i>
                <span>${this.escapeHtml(sec.title || '')}</span>
            </button>`).join('');
    },

    scrollToSection: function(targetId) {
        const el = document.getElementById(targetId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },

    filterSections: function(query, scopeSelector = '#tc-help-sections') {
        const q = String(query || '').trim().toLowerCase();
        const scope = document.querySelector(scopeSelector);
        if (!scope) return;

        let visible = 0;
        scope.querySelectorAll('.tc-help-section').forEach(sec => {
            const hay = sec.getAttribute('data-search') || '';
            const show = !q || hay.includes(q);
            sec.classList.toggle('d-none', !show);
            if (show) visible += 1;
        });

        const emptyEl = scope.querySelector('.tc-help-empty');
        if (emptyEl) emptyEl.classList.toggle('d-none', visible > 0);
    },

    open: async function() {
        const lang = this.normalizeLang(window.TC.i18n ? TC.i18n.lang : localStorage.getItem('tc_lang'));
        this.currentLang = lang;
        try {
            const data = await this.loadData(lang);
            this.currentData = data;

            if (window.TC.modals && typeof TC.modals.disposeActiveModals === 'function') {
                TC.modals.disposeActiveModals();
            }

            const idPrefix = 'help-modal-';
            const sectionsHtml = (data.sections || []).map(s => this.renderSectionHtml(s, idPrefix)).join('');
            const tocHtml = this.renderTocHtml(data.sections || [], idPrefix);
            const standaloneUrl = `help.html?lang=${encodeURIComponent(lang)}`;

            const container = document.getElementById('tc-modal-container');
            if (!container) return;

            container.innerHTML = `
            <div class="modal fade" id="tcHelpModal" tabindex="-1">
                <div class="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
                    <div class="modal-content border-0 shadow-lg">
                        <div class="modal-header bg-dark text-white py-2">
                            <div>
                                <h6 class="modal-title fw-bold mb-0">
                                    <i class="bi bi-book me-2 text-info"></i>${this.escapeHtml(data.title || 'Help')}
                                </h6>
                                <div class="small text-white-50">${this.escapeHtml(data.subtitle || '')}</div>
                            </div>
                            <div class="d-flex align-items-center gap-2">
                                <a href="${this.escapeHtml(standaloneUrl)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-info fw-bold">
                                    <i class="bi bi-box-arrow-up-right me-1"></i>${this.escapeHtml(data.open_standalone || 'Print View')}
                                </a>
                                <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                            </div>
                        </div>
                        <div class="modal-body bg-light">
                            <div class="row g-3">
                                <div class="col-lg-3">
                                    <div class="sticky-top" style="top: 0;">
                                        <input type="text" class="form-control form-control-sm mb-2"
                                               placeholder="${this.escapeHtml(data.search_placeholder || 'Search...')}"
                                               oninput="TC.help.filterSections(this.value, '#tc-help-modal-sections')">
                                        <div class="small fw-bold text-muted text-uppercase mb-1">${this.escapeHtml(data.toc_title || 'Contents')}</div>
                                        <div class="d-grid gap-1">${tocHtml}</div>
                                        ${data.version_note ? `<div class="small text-muted mt-3">${this.escapeHtml(data.version_note)}</div>` : ''}
                                    </div>
                                </div>
                                <div class="col-lg-9" id="tc-help-modal-sections">
                                    ${sectionsHtml}
                                    <div class="tc-help-empty d-none text-center py-4 text-muted fst-italic">
                                        ${this.escapeHtml(data.no_results || 'No matching sections.')}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>`;
            bootstrap.Modal.getOrCreateInstance(document.getElementById('tcHelpModal')).show();
        } catch (e) {
            if (window.TC.modals && typeof TC.modals.showNotice === 'function') {
                TC.modals.showNotice('Fehler', e.message, 'danger');
            }
        }
    },

    renderStandalone: async function(lang) {
        const cleanLang = this.normalizeLang(lang);
        this.currentLang = cleanLang;
        localStorage.setItem('tc_lang', cleanLang);
        document.documentElement.lang = cleanLang;

        const langSel = document.getElementById('help-lang');
        if (langSel) langSel.value = cleanLang;

        const target = document.getElementById('help-standalone-root');
        if (!target) return;

        try {
            const data = await this.loadData(cleanLang);
            this.currentData = data;
            document.title = data.title || 'Testcase Manager – Help';

            const setText = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val || '';
            };
            setText('help-page-title', data.title);
            setText('help-page-subtitle', data.subtitle);
            setText('help-btn-print-label', data.print_btn);
            setText('help-btn-back-label', data.back_btn);

            const idPrefix = 'help-page-';
            const sectionsHtml = (data.sections || []).map(s => this.renderSectionHtml(s, idPrefix)).join('');
            const tocHtml = this.renderTocHtml(data.sections || [], idPrefix);

            target.innerHTML = `
                <div class="row g-3">
                    <div class="col-lg-3 d-print-none">
                        <div class="sticky-top" style="top: 1rem;">
                            <input type="text" class="form-control form-control-sm mb-2"
                                   placeholder="${this.escapeHtml(data.search_placeholder || 'Search...')}"
                                   oninput="TC.help.filterSections(this.value, '#tc-help-page-sections')">
                            <div class="small fw-bold text-muted text-uppercase mb-1">${this.escapeHtml(data.toc_title || 'Contents')}</div>
                            <div class="d-grid gap-1">${tocHtml}</div>
                            ${data.version_note ? `<div class="small text-muted mt-3">${this.escapeHtml(data.version_note)}</div>` : ''}
                        </div>
                    </div>
                    <div class="col-lg-9 tc-print-full" id="tc-help-page-sections">
                        ${sectionsHtml}
                        <div class="tc-help-empty d-none text-center py-4 text-muted fst-italic">
                            ${this.escapeHtml(data.no_results || 'No matching sections.')}
                        </div>
                    </div>
                </div>`;
        } catch (e) {
            target.innerHTML = `<div class="alert alert-danger">${this.escapeHtml(e.message)}</div>`;
        }
    },

    initStandalone: function() {
        const params = new URLSearchParams(window.location.search);
        const initialLang = params.get('lang') || localStorage.getItem('tc_lang') || 'de';
        this.renderStandalone(initialLang);
    }
};
