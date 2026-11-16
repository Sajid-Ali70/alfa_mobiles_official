(function () {
    const storageKey = 'alfa_mobile_booking_draft';
    const maxAge = 7 * 24 * 60 * 60 * 1000;
    const bookingPathPattern = /(?:^|\/)(shop|plan|customer-info|agreement)(?:\/|$)/;
    const sensitiveFieldPattern = /^(card_number|card_cvv|card_expiry|card_last_four|proof_image|_token)$/i;

    function isBookingPath(path) {
        return bookingPathPattern.test(path);
    }

    function readDraft() {
        try {
            const draft = JSON.parse(localStorage.getItem(storageKey) || 'null');
            if (!draft || !draft.updatedAt || Date.now() - draft.updatedAt > maxAge) {
                localStorage.removeItem(storageKey);
                return null;
            }
            if (draft.pages) {
                Object.values(draft.pages).forEach(page => {
                    if (Array.isArray(page.controls)) {
                        page.controls = page.controls.filter(entry =>
                            !sensitiveFieldPattern.test(entry.name)
                            && !sensitiveFieldPattern.test(entry.id)
                        );
                    }
                });
            }
            if (draft.url) {
                delete draft.url;
            }
            localStorage.setItem(storageKey, JSON.stringify(draft));
            return draft;
        } catch (error) {
            console.error('Unable to read the saved booking draft.', error);
            return null;
        }
    }

    function getControlEntries() {
        const nameIndexes = new Map();
        return Array.from(document.querySelectorAll('input, select, textarea'))
            .filter(control => {
                const identifier = control.name || control.id;
                return identifier
                    && !sensitiveFieldPattern.test(control.name)
                    && !sensitiveFieldPattern.test(control.id)
                    && !['file', 'password', 'submit', 'button', 'reset'].includes(control.type);
            })
            .map(control => {
                const entry = { id: control.id || null, name: control.name || null };
                if (!control.id && control.name) {
                    const index = nameIndexes.get(control.name) || 0;
                    entry.index = index;
                    nameIndexes.set(control.name, index + 1);
                }
                entry.value = control.value;
                if (control.type === 'checkbox' || control.type === 'radio') {
                    entry.checked = control.checked;
                }
                return entry;
            });
    }

    function saveDraft() {
        if (!isBookingPath(window.location.pathname)) return;

        try {
            const draft = readDraft() || { pages: {} };
            draft.updatedAt = Date.now();
            draft.pages = draft.pages || {};
            draft.pages[window.location.pathname] = {
                controls: getControlEntries(),
                scrollY: window.scrollY
            };
            localStorage.setItem(storageKey, JSON.stringify(draft));
        } catch (error) {
            console.error('Unable to save the booking draft on this device.', error);
        }
    }

    function restoreControls(page) {
        if (!page || !Array.isArray(page.controls)) return;

        const controls = Array.from(document.querySelectorAll('input, select, textarea'));
        const nameControls = new Map();

        controls.forEach(control => {
            if (!control.name) return;
            const matchingControls = nameControls.get(control.name) || [];
            matchingControls.push(control);
            nameControls.set(control.name, matchingControls);
        });

        page.controls.forEach(entry => {
            const control = entry.id
                ? document.getElementById(entry.id)
                : (nameControls.get(entry.name) || [])[entry.index];
            if (!control) return;

            if (control.type === 'checkbox' || control.type === 'radio') {
                control.checked = entry.checked;
            } else {
                control.value = entry.value;
            }
        });
    }

    function restorePlanOptions() {
        const variantInput = document.getElementById('selectedVariantId');
        if (variantInput && Array.isArray(window.mobileVariants)) {
            const variant = window.mobileVariants.find(item => String(item.id) === variantInput.value);
            if (variant && typeof window.updateVariant === 'function') {
                const storageOption = Array.from(document.querySelectorAll('#storageOptionsSection .pill-option'))
                    .find(option =>
                        option.textContent.trim().toLowerCase().startsWith(String(variant.storage_name).toLowerCase())
                        && option.dataset.variantStatus === String(variant.status || 'standard').toLowerCase()
                    );
                if (storageOption) {
                    window.updateVariant(
                        variant.id,
                        variant.storage_name,
                        variant.price,
                        String(variant.status || 'Standard').toUpperCase(),
                        storageOption
                    );
                }
            }
        }

        const color = document.getElementById('selectedColor');
        if (color && typeof window.updateColor === 'function') {
            const colorOption = Array.from(document.querySelectorAll('.options-flex .pill-option'))
                .find(option => option.querySelector('span')?.textContent.trim() === color.value);
            if (colorOption) window.updateColor(color.value, colorOption);
        }

        const tenure = document.getElementById('selectedTenure');
        if (tenure && typeof window.updateTenure === 'function') {
            const months = parseInt(tenure.value, 10);
            const tenureOption = document.querySelector('.tenure-card-shop[data-months="' + months + '"]');
            if (tenureOption) window.updateTenure(months, tenureOption);
        }

        const downPayment = document.getElementById('downPayment');
        if (downPayment && typeof window.updatePlanAmounts === 'function') {
            window.updatePlanAmounts();
        }
    }

    function restoreAgreementOptions() {
        const paymentMethod = document.getElementById('paymentMethodSelect');
        if (paymentMethod && typeof window.togglePaymentInterface === 'function') {
            window.togglePaymentInterface(paymentMethod.value);
        }

        const wallet = document.getElementById('wallet_service');
        if (wallet && typeof window.selectWallet === 'function') {
            const walletOption = Array.from(document.querySelectorAll('.wallet-card'))
                .find(option => option.textContent.trim().toLowerCase().includes(wallet.value.toLowerCase()));
            if (walletOption) window.selectWallet(wallet.value, walletOption);
        }
    }

    function clearDraft() {
        try {
            localStorage.removeItem(storageKey);
        } catch (error) {
            console.error('Unable to clear the saved booking draft.', error);
        }
    }

    window.clearBookingDraft = clearDraft;

    if (/\/order\/success(?:\/|$)/.test(window.location.pathname)) {
        clearDraft();
        return;
    }

    if (!isBookingPath(window.location.pathname)) {
        readDraft();
        return;
    }

    const draft = readDraft();
    const page = draft && draft.pages ? draft.pages[window.location.pathname] : null;
    restoreControls(page);
    restorePlanOptions();
    restoreAgreementOptions();

    if (page && Number.isFinite(page.scrollY)) {
        window.requestAnimationFrame(() => window.scrollTo(0, page.scrollY));
    }

    saveDraft();
    document.addEventListener('input', saveDraft);
    document.addEventListener('change', saveDraft);
    document.addEventListener('click', saveDraft);
    document.addEventListener('submit', saveDraft);
    window.addEventListener('pagehide', saveDraft);
    let scrollSaveTimer;
    window.addEventListener('scroll', () => {
        window.clearTimeout(scrollSaveTimer);
        scrollSaveTimer = window.setTimeout(saveDraft, 250);
    }, { passive: true });
})();
