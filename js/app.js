/* ==========================================================================
   Raigon Arts Management System - Master Application Core Script
   ========================================================================== */

class AppManager {
  constructor() {
    this.currentView = 'dashboard';
    this.isInitialLoading = Boolean(window.RaigonServer);
  }

  init() {
    this.initSettings();
    this.checkAuth();
    this.updateWelcomeGreeting();
    this.bindGlobalEvents();
    this.applyCustomLogo();
    if (this.isInitialLoading) {
      this.setSyncLoaderVisible(true);
      this.initServerSync();
    } else {
      this.renderCurrentView();
    }
  }

  setSyncLoaderVisible(visible) {
    const loader = document.getElementById('appSyncLoader');
    const dash = document.getElementById('dashboardView');
    const comp = document.getElementById('compareView');
    if (loader) loader.style.display = visible ? 'flex' : 'none';
    if (visible) {
      if (dash) dash.style.display = 'none';
      if (comp) comp.style.display = 'none';
    } else {
      if (dash) dash.style.display = '';
      if (comp) comp.style.display = '';
    }
  }

  async initServerSync() {
    if (!window.RaigonServer) return;
    try {
      await this.syncFromServer();
    } finally {
      this.isInitialLoading = false;
      this.setSyncLoaderVisible(false);
      this.renderCurrentView();
    }
  }

  async syncFromServer() {
    if (!window.RaigonServer || window.RaigonServer.syncing) return;
    await window.RaigonServer.loadAll();
    if (window.RaigonStorage) {
      window.RaigonStorage.syncAllStoresFromServer();
    }
    if (!this.isInitialLoading) {
      this.renderCurrentView();
    }
  }

  async refreshFromServer() {
    const btn = document.getElementById('syncRefreshBtn');
    const icon = btn ? btn.querySelector('i') : null;
    if (icon) icon.classList.add('fa-spin');
    try {
      await this.syncFromServer();
      if (window.RaigonToast) {
        if (window.RaigonServer && window.RaigonServer.lastError) {
          window.RaigonToast.show('Could not refresh data. Please try again.', 'error');
        } else {
          window.RaigonToast.show('Refreshed latest data!', 'success');
        }
      }
    } finally {
      if (icon) icon.classList.remove('fa-spin');
    }
  }

  updateWelcomeGreeting() {
    const textEl = document.getElementById('welcomeGreetingText');
    const emojiEl = document.getElementById('greetingEmoji');
    const metaEl = document.getElementById('welcomeDateText');
    if (!textEl) return;

    const now = new Date();
    const hour = now.getHours();
    let wish = 'Good Night';

    if (hour >= 5 && hour < 12) {
      wish = 'Good Morning';
    } else if (hour >= 12 && hour < 17) {
      wish = 'Good Afternoon';
    } else if (hour >= 17 && hour < 21) {
      wish = 'Good Evening';
    }

    textEl.innerHTML = `${wish}, <span class="greeting-brand-name">Raigon</span>`;

    if (emojiEl) {
      emojiEl.textContent = '👋';
      emojiEl.className = 'greeting-hand-wave';
    }
    if (metaEl) {
      const dateStr = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      metaEl.textContent = dateStr;
    }
  }

  applyCustomLogo() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const defaultLogo = isDark
      ? 'assets/images/raigon_brand_dark.png?v=1'
      : 'assets/images/raigon_brand_clean.png?v=1';
    const stored = window.RaigonStorage ? window.RaigonStorage.getCustomLogo() : defaultLogo;
    const isDefaultLogo = !stored || stored.includes('raigon_brand_clean.png') || stored.includes('raigon_brand_dark.png');
    const logoUrl = isDefaultLogo ? defaultLogo : stored;
    document.querySelectorAll('.brand-icon img').forEach(img => {
      img.src = logoUrl;
    });
  }

  initSettings() {
    const savedTheme = localStorage.getItem('raigon_theme') || 'light';
    this.toggleTheme(savedTheme, false);
    this.updateThemeIcon();
    this.applyCustomLogo();
  }

  toggleTheme(theme, showToast = true) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    localStorage.setItem('raigon_theme', theme);
    if (showToast && window.RaigonToast) {
      window.RaigonToast.show(`Theme switched to ${theme === 'dark' ? 'Dark Mode' : 'Light Mode'}`, 'info');
    }
    this.updateThemeIcon();
    this.applyCustomLogo();
  }

  toggleThemeMode() {
    const currentTheme = localStorage.getItem('raigon_theme') || 'light';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    this.toggleTheme(newTheme, true);
  }

  updateThemeIcon() {
    const currentTheme = localStorage.getItem('raigon_theme') || 'light';
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      const icon = themeBtn.querySelector('i');
      if (icon) {
        if (currentTheme === 'dark') {
          icon.className = 'fa-solid fa-sun';
          themeBtn.title = 'Switch to Light Mode';
        } else {
          icon.className = 'fa-solid fa-moon';
          themeBtn.title = 'Switch to Dark Mode';
        }
      }
    }
  }

  checkAuth() {
    const auth = window.RaigonStorage.getAuth();
    const loginView = document.getElementById('loginView');
    const appContainer = document.getElementById('appContainer');
    const isLoggedIn = Boolean(auth && auth.isLoggedIn);

    document.documentElement.classList.toggle('raigon-authed', isLoggedIn);
    if (isLoggedIn) {
      if (loginView) loginView.style.display = 'none';
      if (appContainer) appContainer.style.display = 'flex';
    } else {
      if (loginView) loginView.style.display = 'flex';
      if (appContainer) appContainer.style.display = 'none';
    }
  }

  login(e) {
    if (e) e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const pass = document.getElementById('loginPassword').value.trim();

    if (!email || !pass) {
      window.RaigonToast.show('Please enter phone number/username and password.', 'error');
      return;
    }

    if (pass !== 'raigon2026') {
      window.RaigonToast.show('Incorrect password. Please try again.', 'error');
      return;
    }

    window.RaigonStorage.setAuth(true, email || 'Admin');
    window.RaigonToast.show('Welcome to Raigon Arts Management System!', 'success');
    this.checkAuth();
    this.navigateTo('dashboard');
  }

  logout() {
    const doLogout = () => {
      window.RaigonStorage.setAuth(false);
      window.RaigonToast.show('Logged out successfully.', 'info');
      this.checkAuth();
    };
    if (window.RaigonModal && typeof window.RaigonModal.confirm === 'function') {
      window.RaigonModal.confirm({
        title: 'Logout',
        message: 'Are you sure you want to log out of Raigon Arts?',
        confirmText: 'Logout',
        confirmClass: 'btn-danger',
        onConfirm: doLogout
      });
    } else {
      doLogout();
    }
  }

  navigateTo(viewId) {
    this.currentView = (viewId === 'dashboard' || viewId === 'compare' || viewId === 'materials') ? viewId : 'dashboard';

    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.toggle('active', item.getAttribute('data-view') === this.currentView);
    });

    document.querySelectorAll('.view-section').forEach(sec => {
      sec.classList.remove('active');
    });

    const targetSection = document.getElementById(`${this.currentView}View`);
    if (targetSection) {
      targetSection.classList.add('active');
    }

    this.renderCurrentView();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
  }

  renderCurrentView() {
    if (this.currentView === 'dashboard' && window.RaigonDashboardView) {
      window.RaigonDashboardView.render();
    } else if (this.currentView === 'compare' && window.RaigonCompare) {
      window.RaigonCompare.renderView();
    } else if (this.currentView === 'materials' && window.RaigonMaterialsView) {
      window.RaigonMaterialsView.render();
    }

    if (window.RaigonSelect2) {
      setTimeout(() => window.RaigonSelect2.enhanceAll(), 10);
    }
  }

  bindGlobalEvents() {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const view = item.getAttribute('data-view');
        if (view) this.navigateTo(view);
      });
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.RaigonApp = new AppManager();
  window.RaigonApp.init();
});

window.toggleLoginPasswordVisibility = function () {
  const pwdInput = document.getElementById('loginPassword');
  const eyeIcon = document.getElementById('togglePasswordIcon');
  if (!pwdInput || !eyeIcon) return;
  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    eyeIcon.classList.remove('fa-eye');
    eyeIcon.classList.add('fa-eye-slash');
  } else {
    pwdInput.type = 'password';
    eyeIcon.classList.remove('fa-eye-slash');
    eyeIcon.classList.add('fa-eye');
  }
};
