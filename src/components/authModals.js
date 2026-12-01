/* ==========================================================================
   AUTHENTICATION MODALS (SIMPLIFIED FACULTY LOGIN & ADMIN PORTAL)
   Preserves exact Christmas frosted-glass visual design without self-registration
   ========================================================================== */

import { authService } from '../services/authService.js';
import { showToast } from '../main.js';

export const EYE_ICONS = {
  show: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>`,
  hide: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.44-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/></svg>`
};

export function setupPasswordToggle(btnId, inputId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  if (!btn || !input) return;
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    btn.innerHTML = isPassword ? EYE_ICONS.hide : EYE_ICONS.show;
    btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    btn.setAttribute('title', isPassword ? 'Hide password' : 'Show password');
  };
}

export function openAuthModal(mode = 'login', prefilledIdentifier = '') {
  let modalBackdrop = document.getElementById('auth-modal-backdrop');
  if (!modalBackdrop) {
    modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'auth-modal-backdrop';
    modalBackdrop.className = 'modal-backdrop';
    document.body.appendChild(modalBackdrop);
  }

  modalBackdrop.classList.add('active');
  document.body.style.overflow = 'hidden';

  const closeModal = () => {
    modalBackdrop.classList.remove('active');
    document.body.style.overflow = '';
  };

  const renderContent = (currentMode) => {
    if (currentMode === 'admin') {
      modalBackdrop.innerHTML = `
        <div class="modal-window">
          <button class="modal-close-btn" id="modal-close-x">&times;</button>
          <div class="college-modal-brand-banner">
            <img src="/images/st-pauls-college-logo.png" alt="ST PAULS COLLEGE" class="college-modal-logo-img" />
          </div>
          <div class="modal-header">
            <div style="font-size: 2rem; margin-bottom: 0.5rem;">🛡️</div>
            <h2>ST PAULS COLLEGE Administration Portal</h2>
            <p class="modal-subtitle">The Evergreen Express • Management Console</p>
          </div>
          <form id="form-admin-login">
            <div class="form-group">
              <label class="form-label" for="admin-user">Administrator Username</label>
              <input type="text" id="admin-user" class="form-input" placeholder="e.g. admin" required autocomplete="username" />
            </div>
            <div class="form-group">
              <label class="form-label" for="admin-password">Administrator Password</label>
              <div class="password-field-wrapper">
                <input type="password" id="admin-password" class="form-input" placeholder="••••••••" required autocomplete="current-password" />
                <button type="button" class="password-toggle-btn" id="toggle-admin-password" aria-label="Show password" title="Show password">
                  ${EYE_ICONS.show}
                </button>
              </div>
            </div>
            <div class="form-footer-action">
              <button type="submit" class="btn btn-primary" id="btn-submit-admin" style="width: 100%; background: linear-gradient(135deg, #b91c1c 0%, #7f1d1d 100%);">
                Authenticate Admin
              </button>
              <p class="form-switch-prompt">
                Faculty member? <button type="button" class="form-switch-link" id="link-goto-faculty">Faculty Portal</button>
              </p>
            </div>
          </form>
        </div>
      `;

      document.getElementById('modal-close-x').onclick = closeModal;
      document.getElementById('link-goto-faculty').onclick = () => renderContent('login');
      setupPasswordToggle('toggle-admin-password', 'admin-password');

      const adminForm = document.getElementById('form-admin-login');
      adminForm.onsubmit = async (e) => {
        e.preventDefault();
        const username = document.getElementById('admin-user').value;
        const password = document.getElementById('admin-password').value;
        const submitBtn = document.getElementById('btn-submit-admin');

        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="button-spinner"></span> Authenticating Admin...';

        try {
          await authService.adminLogin(username, password);
          showToast('Administrator session established.', 'success');
          closeModal();
        } catch (err) {
          showToast(err.message, 'error');
          submitBtn.disabled = false;
          submitBtn.innerHTML = 'Authenticate Admin';
        }
      };
      return;
    }

    // Default: Simplified Faculty Login
    modalBackdrop.innerHTML = `
      <div class="modal-window">
        <button class="modal-close-btn" id="modal-close-x">&times;</button>
        <div class="college-modal-brand-banner">
          <img src="/images/st-pauls-college-logo.png" alt="ST PAULS COLLEGE" class="college-modal-logo-img" />
        </div>
        <div class="modal-header">
          <div style="font-size: 2rem; margin-bottom: 0.5rem;">🎄</div>
          <h2>The Evergreen Express</h2>
          <p class="modal-subtitle">Faculty Login • Secret Christmas Journey</p>
        </div>
        <form id="form-faculty-login">
          <div class="form-group">
            <label class="form-label" for="login-identifier">Name or Email Address</label>
            <input 
              type="text" 
              id="login-identifier" 
              class="form-input" 
              placeholder="e.g. Anandhu or anandhu@college.edu" 
              value="${prefilledIdentifier || ''}" 
              required 
              autocomplete="username" 
              style="font-size: 1rem; letter-spacing: 0.3px;"
            />
            <span style="font-size: 11px; color: var(--color-gold-champagne); margin-top: 4px; display: block;">
              Enter your registered Faculty Name or Gmail / Email Address
            </span>
          </div>
          <div class="form-group">
            <label class="form-label" for="login-password">Password</label>
            <div class="password-field-wrapper">
              <input 
                type="password" 
                id="login-password" 
                class="form-input" 
                placeholder="Enter your official SPC ID" 
                required 
                autocomplete="current-password" 
              />
              <button type="button" class="password-toggle-btn" id="toggle-login-password" aria-label="Show password" title="Show password">
                ${EYE_ICONS.show}
              </button>
            </div>
            <span style="font-size: 11px; color: var(--color-snow-dark); margin-top: 4px; display: block;">
              Password is your official SPC ID (e.g. SPC001)
            </span>
          </div>
          <div id="login-inline-error" style="display: none; background: rgba(220, 38, 38, 0.16); border: 1px solid rgba(239, 68, 68, 0.45); border-radius: 8px; padding: 0.65rem 0.85rem; margin-bottom: 0.5rem; font-size: 12.5px; color: #fecaca;"></div>
          <div class="form-footer-action">
            <button type="submit" class="btn btn-primary" id="btn-submit-login" style="width: 100%;">
              Login
            </button>
            <p class="form-switch-prompt" style="margin-top: 0.25rem;">
              Only approved college faculty added by the administrator can log in.
            </p>
          </div>
        </form>
      </div>
    `;

    document.getElementById('modal-close-x').onclick = closeModal;
    setupPasswordToggle('toggle-login-password', 'login-password');

    const loginForm = document.getElementById('form-faculty-login');
    const errorBox = document.getElementById('login-inline-error');
    loginForm.onsubmit = async (e) => {
      e.preventDefault();
      const identifier = document.getElementById('login-identifier').value.trim();
      const password = document.getElementById('login-password').value.trim();
      const submitBtn = document.getElementById('btn-submit-login');

      if (errorBox) {
        errorBox.style.display = 'none';
        errorBox.textContent = '';
      }

      if (!identifier || !password) {
        const msg = 'Please enter both your Name or Email Address and your official SPC ID.';
        if (errorBox) {
          errorBox.textContent = msg;
          errorBox.style.display = 'block';
        }
        showToast(msg, 'error');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="button-spinner"></span> Logging in...';

      try {
        const user = await authService.login(identifier, password);
        showToast(`Welcome aboard, ${user.name}!`, 'success');
        closeModal();
      } catch (err) {
        if (errorBox) {
          errorBox.textContent = err.message;
          errorBox.style.display = 'block';
        }
        showToast(err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.innerHTML = 'Login';
      }
    };
  };

  renderContent(mode === 'admin' ? 'admin' : 'login');
}
