/**
 * 登入／註冊頁面邏輯
 */
document.addEventListener('DOMContentLoaded', () => {
    StudySpace.renderTopbar('');

    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const errorBox = document.getElementById('auth-error');

    function showError(msg) {
        errorBox.textContent = msg;
        errorBox.style.display = 'block';
    }

    function clearError() {
        errorBox.style.display = 'none';
        errorBox.textContent = '';
    }

    function switchTab(mode) {
        clearError();
        const isLogin = mode === 'login';
        tabLogin.classList.toggle('active', isLogin);
        tabRegister.classList.toggle('active', !isLogin);
        loginForm.style.display = isLogin ? 'block' : 'none';
        registerForm.style.display = isLogin ? 'none' : 'block';
    }

    tabLogin.addEventListener('click', () => switchTab('login'));
    tabRegister.addEventListener('click', () => switchTab('register'));

    document.querySelectorAll('[data-demo]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const [email, password] = btn.getAttribute('data-demo').split('|');
            switchTab('login');
            document.getElementById('login-email').value = email;
            document.getElementById('login-password').value = password;
            StudySpace.toast(`已填入 ${email}`, 'info');
        });
    });

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearError();
        const btn = document.getElementById('login-submit');
        btn.disabled = true;
        btn.textContent = '登入中...';

        try {
            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;
            const res = await StudySpace.api('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password })
            });
            StudySpace.setSession(res.token, res.user);
            StudySpace.toast(`歡迎回來，${res.user.name}！`, 'success');
            setTimeout(() => {
                window.location.href = res.user.role === 'admin' ? '/admin.html' : '/booking.html';
            }, 300);
        } catch (err) {
            showError(err.message);
        } finally {
            btn.disabled = false;
            btn.textContent = '登入系統';
        }
    });

    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearError();
        const btn = document.getElementById('register-submit');
        btn.disabled = true;
        btn.textContent = '建立帳號中...';

        try {
            const name = document.getElementById('reg-name').value.trim();
            const email = document.getElementById('reg-email').value.trim();
            const phone = document.getElementById('reg-phone').value.trim();
            const password = document.getElementById('reg-password').value;
            const res = await StudySpace.api('/api/auth/register', {
                method: 'POST',
                body: JSON.stringify({ name, email, phone, password })
            });
            StudySpace.setSession(res.token, res.user);
            StudySpace.toast('註冊成功，正在前往預約頁！', 'success');
            setTimeout(() => {
                window.location.href = '/booking.html';
            }, 350);
        } catch (err) {
            showError(err.message);
        } finally {
            btn.disabled = false;
            btn.textContent = '註冊並登入';
        }
    });
});
