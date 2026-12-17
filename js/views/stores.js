/* ==========================================================================
   Raigon Arts Management System - Compact Add New Store Modal Controller
   ========================================================================== */

const STORE_CITY_PRESETS = {
  'Lulu Trivandrum': { city: 'Trivandrum', code: 'LULU-TVM-01' },
  'Lulu Kottayam': { city: 'Kottayam', code: 'LULU-KTM-01' },
  'Lulu Kochi': { city: 'Kochi', code: 'LULU-COK-01' },
  'Lulu Kozhikode': { city: 'Kozhikode', code: 'LULU-CCJ-01' },
  'Lulu Thrissur': { city: 'Thrissur', code: 'LULU-TCR-01' },
  'Lulu Palakkad': { city: 'Palakkad', code: 'LULU-PLK-01' }
};

class StoresView {
  constructor() {
    this.selectedStoreLogo = 'assets/images/lulu_logo.png';
  }

  openStoreModal() {
    const form = document.getElementById('storeForm');
    if (form) form.reset();

    document.getElementById('formStoreName').value = '';
    document.getElementById('formStoreCity').value = '';
    const mgrInput = document.getElementById('formManagerName');
    if (mgrInput) mgrInput.value = '';
    this.resetStoreLogo();

    this.bindFormEvents();
    window.RaigonModal.open('storeModal');

    setTimeout(() => {
      const nameInput = document.getElementById('formStoreName');
      if (nameInput) nameInput.focus();
    }, 80);
  }

  handleStoreLogoUpload(files) {
    if (!files || !files.length) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = async (e) => {
      const compressed = window.RaigonStorage
        ? await window.RaigonStorage.compressImageDataUrl(e.target.result, 320, 0.85)
        : e.target.result;
      this.selectedStoreLogo = compressed;

      const preview = document.getElementById('storeLogoPreview');
      const label = document.getElementById('storeLogoLabel');
      const resetBtn = document.getElementById('resetStoreLogoBtn');
      if (preview) preview.src = compressed;
      if (label) label.textContent = file.name;
      if (resetBtn) resetBtn.style.display = 'inline-flex';
    };
    reader.readAsDataURL(file);
  }

  resetStoreLogo() {
    this.selectedStoreLogo = 'assets/images/lulu_logo.png';
    const preview = document.getElementById('storeLogoPreview');
    const label = document.getElementById('storeLogoLabel');
    const resetBtn = document.getElementById('resetStoreLogoBtn');
    if (preview) preview.src = 'assets/images/lulu_logo.png';
    if (label) label.textContent = 'Default LuLu Logo';
    if (resetBtn) resetBtn.style.display = 'none';
  }

  bindFormEvents() {
    const storeInput = document.getElementById('formStoreName');
    const cityInput = document.getElementById('formStoreCity');

    if (storeInput) {
      storeInput.oninput = () => {
        const val = storeInput.value.trim();
        const preset = STORE_CITY_PRESETS[val];
        if (preset && cityInput && !cityInput.value) {
          cityInput.value = preset.city;
        }
      };
    }
  }

  saveStoreForm(e) {
    if (e) e.preventDefault();

    const storeName = document.getElementById('formStoreName').value.trim();
    if (!storeName) {
      window.RaigonToast.show('Store Name is required.', 'error');
      return;
    }

    const city = document.getElementById('formStoreCity').value.trim() || storeName.replace(/^Lulu\s+/i, '');
    const managerName = document.getElementById('formManagerName')?.value.trim() || '';

    const reportData = {
      id: null,
      storeName,
      storeCode: '',
      storeLogo: this.selectedStoreLogo || 'assets/images/lulu_logo.png',
      managerName,
      phone: '',
      address: '',
      city,
      stockSupplied: 0,
      soldQty: 0,
      balanceStock: 0,
      reportDate: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
      totalAmount: 0,
      advancePaid: 0,
      balanceAmount: 0,
      paymentStatus: 'Paid',
      stockStatus: 'In Stock'
    };

    const saved = window.RaigonStorage.saveStoreReport(reportData);
    if (window.RaigonSupabase) {
      window.RaigonSupabase
        .addBranch(storeName, [], [], managerName, this.selectedStoreLogo)
        .catch(err => console.warn('Supabase addBranch:', err));
    }
    window.RaigonToast.show(`${saved.storeName} card added (${saved.id})!`, 'success');
    window.RaigonModal.close('storeModal');

    if (window.RaigonDashboardView) window.RaigonDashboardView.render();
  }

  confirmDelete(id, storeName) {
    window.RaigonModal.confirm({
      title: 'Delete Store Entry',
      message: `Are you sure you want to delete "${storeName}" (${id})?`,
      confirmText: 'Delete',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        window.RaigonStorage.deleteStoreReport(id);
        const remaining = window.RaigonStorage.getStoreReports().some(r => r.storeName === storeName);
        if (!remaining && window.RaigonSupabase) {
          await window.RaigonSupabase.deleteBranchByStore(storeName).catch(err => console.warn('Supabase deleteBranch:', err));
        }
        window.RaigonToast.show(`${storeName} (${id}) deleted.`, 'warning');
        if (window.RaigonDashboardView) {
          if (!remaining && window.RaigonDashboardView.selectedStore === storeName) {
            window.RaigonDashboardView.selectedStore = '';
          }
          window.RaigonDashboardView.render();
        }
      }
    });
  }

  confirmDeleteStore(storeName) {
    window.RaigonModal.confirm({
      title: 'Delete Store',
      message: `Are you sure you want to delete "${storeName}" and all its reports?`,
      confirmText: 'Delete Store',
      confirmClass: 'btn-danger',
      onConfirm: async () => {
        window.RaigonStorage.deleteStoreByName(storeName);
        if (window.RaigonSupabase) {
          await window.RaigonSupabase.deleteBranchByStore(storeName).catch(err => console.warn('Supabase deleteBranchByStore:', err));
        }
        window.RaigonToast.show(`Store "${storeName}" deleted.`, 'warning');
        if (window.RaigonDashboardView) {
          if (window.RaigonDashboardView.selectedStore === storeName) {
            window.RaigonDashboardView.selectedStore = '';
          }
          window.RaigonDashboardView.render();
        }
      }
    });
  }
}

window.RaigonStoresView = new StoresView();
