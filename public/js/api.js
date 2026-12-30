/**
 * StudySpace OS 前端共用工具與 API Fetch 封裝
 */
const StudySpace = (() => {
    const TOKEN_KEY = 'studyspace_token';
    const USER_KEY = 'studyspace_user';

    const STATUS_MAP = {
        confirmed: { label: '已預約', cls: 'badge-wood' },
        checked_in: { label: '已報到', cls: 'badge-sage' },
        completed: { label: '已完成', cls: 'badge-neutral' },
        cancelled: { label: '已取消', cls: 'badge-neutral' },
        no_show: { label: '逾期未到', cls: 'badge-warn' }
    };

    const CATEGORY_MAP = {
        quiet: '安靜個人席',
        window: '靠窗插座席',
        duo: '雙人討論桌',
        pod: '小型獨立包廂'
    };

    const BILLING_MAP = {
        single: '單次計費',
        hours_pack: '時數包扣抵',
        monthly_pass: '月票方案'
    };

    const MAINT_STATUS_MAP = {
        pending: { label: '待處理', cls: 'badge-warn' },
        in_progress: { label: '處理中', cls: 'badge-wood' },
        resolved: { label: '已結案', cls: 'badge-sage' }
    };

    const SEVERITY_MAP = {
        low: { label: '低', cls: 'badge-neutral' },
        medium: { label: '中', cls: 'badge-wood' },
        high: { label: '緊急', cls: 'badge-warn' }
    };

    function getToken() {
        return localStorage.getItem(TOKEN_KEY) || '';
    }

    function getUser() {
        try {
            const raw = localStorage.getItem(USER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function setSession(token, user) {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    }

    function clearSession() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }

    async function api(url, options = {}) {
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };
        const token = getToken();
        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }

        const res = await fetch(url, {
            ...options,
            headers
        });

        let data = null;
        try {
            data = await res.json();
        } catch {
            data = {};
        }

        if (!res.ok) {
            const err = new Error(data.error || `請求失敗 (HTTP ${res.status})`);
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    async function refreshUser() {
        if (!getToken()) return null;
        try {
            const data = await api('/api/auth/me');
            setSession(getToken(), data.user);
            return data.user;
        } catch {
            clearSession();
            return null;
        }
    }

    function toast(message, type = 'info') {
        let container = document.querySelector('.toast-container');
        if (!container) {
            container = document.createElement('div');
            container.className = 'toast-container';
            document.body.appendChild(container);
        }
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.textContent = message;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transition = 'opacity 0.25s ease';
            setTimeout(() => el.remove(), 260);
        }, 3800);
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    function getTodayTaipei() {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Taipei',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
    }

    function formatCurrency(amount) {
        return `NT$ ${Number(amount || 0).toLocaleString('zh-TW')}`;
    }

    function weekdayZh(dateStr) {
        const [y, m, d] = dateStr.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return ['週日', '週一', '週二', '週三', '週四', '週五', '週六'][dt.getUTCDay()];
    }

    function renderTopbar(activePage) {
        const header = document.getElementById('app-topbar');
        if (!header) return;
        const user = getUser();

        header.className = 'topbar';
        header.innerHTML = `
            <div class="topbar-inner">
                <a class="brand" href="/booking.html">
                    <span class="brand-mark" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                        </svg>
                    </span>
                    <span class="brand-title">
                        <strong>StudySpace OS</strong>
                        <span>社區共享自習室管理系統</span>
                    </span>
                </a>
                <nav class="nav-links" aria-label="主選單">
                    <a class="nav-link ${activePage === 'booking' ? 'active' : ''}" href="/booking.html">空間預約</a>
                    <a class="nav-link ${activePage === 'my-bookings' ? 'active' : ''}" href="/my-bookings.html">我的預約與方案</a>
                    ${user && user.role === 'admin'
                        ? `<a class="nav-link ${activePage === 'admin' ? 'active' : ''}" href="/admin.html">管理後台</a>`
                        : ''}
                </nav>
                <div class="user-area">
                    ${user
                        ? `
                            <div class="user-pill">
                                <span>${escapeHtml(user.name)}</span>
                                <span class="role-tag">${user.role === 'admin' ? '管理員' : `餘 ${Number(user.remaining_hours).toFixed(1)}h`}</span>
                            </div>
                            <button class="btn btn-outline btn-sm" id="logout-btn" type="button">登出</button>
                        `
                        : `
                            <a class="btn btn-primary btn-sm" href="/login.html">登入 / 註冊</a>
                        `
                    }
                </div>
            </div>
        `;

        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                clearSession();
                toast('已登出帳號。', 'info');
                setTimeout(() => {
                    window.location.href = '/login.html';
                }, 250);
            });
        }
    }

    return {
        STATUS_MAP,
        CATEGORY_MAP,
        BILLING_MAP,
        MAINT_STATUS_MAP,
        SEVERITY_MAP,
        getToken,
        getUser,
        setSession,
        clearSession,
        api,
        refreshUser,
        toast,
        escapeHtml,
        pad2,
        getTodayTaipei,
        formatCurrency,
        weekdayZh,
        renderTopbar
    };
})();
