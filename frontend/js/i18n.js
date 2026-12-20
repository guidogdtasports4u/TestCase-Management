window.TC = window.TC || {};

window.TC.i18n = {
    lang: localStorage.getItem('tc_lang') || 'de',
    dict: {},
    loaded: false,

    t: function(key, fallback = '') {
        return this.dict[key] || fallback || key;
    },

    load: async function(lang) {
        this.lang = lang || this.lang || 'de';
        localStorage.setItem('tc_lang', this.lang);
        try {
            const res = await fetch(`locales/${this.lang}.json?v=${Date.now()}`);
            if (res.ok) {
                this.dict = await res.json();
            }
        } catch (e) {
            console.warn('i18n load failed:', e);
        }
        this.loaded = true;
        this.apply();
    },

    apply: function() {
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            if (this.dict[key]) el.textContent = this.dict[key];
        });
        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            const key = el.getAttribute('data-i18n-placeholder');
            if (this.dict[key]) el.setAttribute('placeholder', this.dict[key]);
        });
        document.querySelectorAll('[data-i18n-title]').forEach(el => {
            const key = el.getAttribute('data-i18n-title');
            if (this.dict[key]) el.setAttribute('title', this.dict[key]);
        });
        const sel = document.getElementById('sel-lang');
        if (sel) sel.value = this.lang;

        if (window.TC.app && TC.app.state?.initialized && typeof TC.app.initData === 'function') {
            TC.app.initData();
        }
    }
};
