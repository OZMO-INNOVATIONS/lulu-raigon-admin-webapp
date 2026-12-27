/* ==========================================================================
   Raigon Arts Management System - Next Restock Store Alerts Popover
   Displays only low-stock / next restock Lulu Mall store details
   ========================================================================== */

class VuexyNotifications {
  constructor() {
    this.dropdown = null;
    this.init();
  }

  init() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.setup());
    } else {
      this.setup();
    }
  }

  setup() {
    this.createDropdown();

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.notification-btn') && !e.target.closest('#notificationDropdown')) {
        this.close();
      }
    });

    window.addEventListener('resize', () => {
      if (this.dropdown && this.dropdown.style.display === 'block') {
        this.position();
      }
    });

    this.updateBadge();
    setInterval(() => this.updateBadge(), 3000);
  }

  createDropdown() {
    if (document.getElementById('notificationDropdown')) return;

    const dropdown = document.createElement('div');
    dropdown.id = 'notificationDropdown';
    dropdown.className = 'notification-dropdown-popover';
    dropdown.style.display = 'none';

    document.body.appendChild(dropdown);
    this.dropdown = dropdown;
  }

  toggle(e) {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (!this.dropdown) this.createDropdown();

    const isOpen = this.dropdown.style.display === 'block';
    if (isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  open() {
    this.render();
    this.position();
    this.dropdown.style.display = 'block';
    this.dropdown.classList.add('active');
  }

  close() {
    if (this.dropdown) {
      this.dropdown.style.display = 'none';
      this.dropdown.classList.remove('active');
    }
  }

  position() {
    const btn = document.querySelector('.notification-btn');
    if (!btn || !this.dropdown) return;
    const rect = btn.getBoundingClientRect();

    this.dropdown.style.position = 'fixed';
    this.dropdown.style.top = `${rect.bottom + 8}px`;

    const rightMargin = window.innerWidth - rect.right;
    this.dropdown.style.right = `${Math.max(16, rightMargin - 10)}px`;
    this.dropdown.style.zIndex = '999999';
  }

  getRestockStores() {
    if (!window.RaigonStorage) return [];
    const summaries = window.RaigonStorage.getStoreSummaries();

    return summaries
      .map(s => {
        const sellPct = s.totalStock > 0 ? Math.min(100, Math.round((s.totalSold / s.totalStock) * 100)) : 0;
        const suggestedQty = s.totalBalance <= 5 ? 25 : (s.totalBalance <= 12 ? 15 : 10);
        return {
          ...s,
          hasZeroCounter: Boolean(s.hasZeroProduct),
          sellPct,
          suggestedQty,
          managerName: s.managerName || 'Store Team'
        };
      })
      .filter(s => s.totalBalance <= 12 || s.hasZeroCounter)
      .sort((a, b) => a.totalBalance - b.totalBalance || b.sellPct - a.sellPct);
  }

  updateBadge() {
    const restockStores = this.getRestockStores();
    const totalCount = restockStores.length;

    const badge = document.querySelector('.notification-indicator');
    if (badge) {
      if (totalCount > 0) {
        badge.textContent = totalCount;
        badge.style.display = 'flex';
      } else {
        badge.style.display = 'none';
      }
    }
  }

  selectStoreFromNotif(storeName) {
    this.close();
    if (window.RaigonApp) {
      window.RaigonApp.navigateTo('dashboard');
    }
    if (window.RaigonDashboardView) {
      window.RaigonDashboardView.selectedStore = storeName;
      window.RaigonDashboardView.render();
    }
  }

  render() {
    if (!this.dropdown) return;

    const restockStores = this.getRestockStores();
    const totalCount = restockStores.length;

    this.dropdown.innerHTML = `
      <div class="notif-header">
        <div style="display: flex; align-items: center; justify-content: space-between;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <h4 style="margin: 0; font-size: 15px; font-weight: 700; color: var(--text-primary);">Next Restock Stores</h4>
            <span class="badge" style="background: rgba(234,84,85,0.14); color: #D63A3B; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; min-width: auto;">${totalCount} Priority</span>
          </div>
          <button type="button" class="notif-clear-btn" onclick="window.RaigonNotifications.close()" title="Close Notifications">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      </div>

      <div class="notif-body">
        ${totalCount === 0 ? `
          <div style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
            <i class="fa-solid fa-circle-check" style="font-size: 32px; margin-bottom: 10px; color: #28C76F; opacity: 0.6;"></i>
            <p style="margin: 0; font-size: 13.5px; font-weight: 600; color: var(--text-secondary);">All stores well stocked</p>
            <p style="margin: 4px 0 0 0; font-size: 11.5px; color: var(--text-muted);">No Lulu Mall stores need immediate restock.</p>
          </div>
        ` : restockStores.map((s, idx) => `
          <div class="notif-item" style="cursor: pointer;" onclick="window.RaigonNotifications.selectStoreFromNotif('${s.storeName.replace(/'/g, "\\'")}')">
            <div class="notif-icon-box" style="background: #FFFFFF; border: 1px solid rgba(212, 191, 138, 0.45); padding: 4px;">
              <img src="${s.storeLogo || 'assets/images/lulu_logo.png'}" alt="${s.storeName}" style="width: 100%; height: 100%; object-fit: contain;">
            </div>
            <div class="notif-content">
              <div class="notif-title-row">
                <span class="notif-item-title">#${idx + 1} ${s.storeName}</span>
                <span class="notif-time" style="color: ${s.totalBalance <= 5 ? '#EA5455' : '#C89D3C'}; font-weight: 800;">${s.totalBalance} Bal</span>
              </div>
              <p class="notif-desc">
                Remaining stock: <strong>${s.totalBalance} nos</strong> (${s.sellPct}% sold) • Send <strong>+${s.suggestedQty} nos</strong>
              </p>
              <div class="notif-meta">${s.city} • Manager: ${s.managerName}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }
}

window.RaigonNotifications = new VuexyNotifications();
