const DEFAULT_WHATSAPP_NUMBER = '18572470872';
const HERO_TABLE = 'hero_galeria';
const STORAGE_CUSTOM_KEY = 'jal_cart_custom';
const STORAGE_ADDRESS_KEY = 'jal_cart_address';
const DEFAULT_LOGO_FALLBACK = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">' +
    '<rect width="64" height="64" rx="14" fill="#5E348C"/>' +
    '<text x="50%" y="56%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-weight="800" font-size="24">3D</text>' +
    '</svg>'
);

const sbClient = (
    window.supabase &&
    typeof CONFIG !== 'undefined' &&
    CONFIG.supabaseUrl &&
    CONFIG.supabaseAnonKey &&
    !CONFIG.supabaseUrl.includes('SEU-PROJETO')
)
    ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey)
    : null;

function getFallbackProducts() {
    const cached = localStorage.getItem('jal_products');
    if (cached) {
        try {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (_) {}
    }
    return typeof DEFAULT_PRODUCTS !== 'undefined' ? [...DEFAULT_PRODUCTS] : [];
}

function loadInitialCart() {
    try {
        const raw = JSON.parse(localStorage.getItem('jal_cart')) || [];
        if (!Array.isArray(raw)) return [];
        return raw
            .filter(item => item && item.id !== undefined)
            .map(item => ({
                ...item,
                qty: Math.max(1, parseInt(item.qty, 10) || 1)
            }));
    } catch (_) {
        return [];
    }
}

let products = getFallbackProducts();
let cart = loadInitialCart();
let currentCategory = 'todos';
let revealObserver = null;

function escapeAttr(value) {
    return String(value ?? '').replace(/"/g, '&quot;');
}

function encodeIdArg(id) {
    return encodeURIComponent(String(id));
}

function parseNumericPrice(price) {
    const raw = String(price ?? '').trim();
    if (!raw) return null;

    const cleaned = raw
        .replace(/R\$/gi, '')
        .replace(/\s+/g, '')
        .replace(/\.(?=\d{3}(?:,|$))/g, '')
        .replace(',', '.');

    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const value = Number(cleaned);
    return Number.isNaN(value) ? null : value;
}

function formatCurrencyBRL(value) {
    return `R$ ${Number(value).toFixed(2).replace('.', ',')}`;
}

function formatPrice(price) {
    const numeric = parseNumericPrice(price);
    if (numeric !== null) return formatCurrencyBRL(numeric);
    const raw = String(price ?? '').trim();
    return raw || 'Consultar';
}

function getCartTotals() {
    let totalUnits = 0;
    let numericTotal = 0;
    let hasConsultItems = false;

    cart.forEach(item => {
        const qty = Math.max(1, parseInt(item.qty, 10) || 1);
        totalUnits += qty;
        const unitPrice = parseNumericPrice(item.price);
        if (unitPrice !== null) {
            numericTotal += unitPrice * qty;
        } else {
            hasConsultItems = true;
        }
    });

    return { totalUnits, numericTotal, hasConsultItems };
}

function saveCart() {
    localStorage.setItem('jal_cart', JSON.stringify(cart));
}

function bindCartFieldsPersistence() {
    const customEl = document.getElementById('cart-customization');
    const addressEl = document.getElementById('cart-shipping-address');

    if (customEl) {
        customEl.value = localStorage.getItem(STORAGE_CUSTOM_KEY) || '';
        customEl.addEventListener('input', () => {
            localStorage.setItem(STORAGE_CUSTOM_KEY, customEl.value);
        });
    }

    if (addressEl) {
        addressEl.value = localStorage.getItem(STORAGE_ADDRESS_KEY) || '';
        addressEl.addEventListener('input', () => {
            localStorage.setItem(STORAGE_ADDRESS_KEY, addressEl.value);
        });
    }
}

function getWhatsAppPhone() {
    const configured = (typeof CONFIG !== 'undefined' && CONFIG.whatsappNumber)
        ? String(CONFIG.whatsappNumber).replace(/\D/g, '')
        : '';
    return configured || DEFAULT_WHATSAPP_NUMBER;
}

function syncWhatsAppLinks() {
    const phone = getWhatsAppPhone();
    const defaultMsg = encodeURIComponent('Olá! Gostaria de falar com a JAL Impressão 3D sobre peças personalizadas.');
    const waUrl = `https://wa.me/${phone}?text=${defaultMsg}`;

    document.querySelectorAll('a.whatsapp-float, .hero-buttons a.btn-secondary, a[href*="wa.me"]').forEach(link => {
        link.href = waUrl;
    });
}

function bindLogoFallback() {
    const logoImg = document.querySelector('.logo-box img');
    if (!logoImg) return;

    logoImg.addEventListener('error', () => {
        if (logoImg.dataset.fallbackApplied) return;
        logoImg.dataset.fallbackApplied = '1';
        logoImg.src = DEFAULT_LOGO_FALLBACK;
    }, { once: true });
}

function observeReveals() {
    const targets = document.querySelectorAll(
        '.hero-card, .category-grid, .section-header, .product-card, .step-card'
    );

    if (!('IntersectionObserver' in window)) {
        targets.forEach(el => {
            el.classList.remove('reveal');
            el.classList.add('is-visible');
        });
        return;
    }

    if (!revealObserver) {
        revealObserver = new IntersectionObserver(
            (entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-visible');
                        revealObserver.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
        );
    }

    targets.forEach(el => {
        if (el.classList.contains('is-visible')) return;
        el.classList.add('reveal');
        revealObserver.observe(el);
    });
}

async function loadHeroGalleryFromSupabase() {
    if (!sbClient) return;

    const { data, error } = await sbClient
        .from(HERO_TABLE)
        .select('slot, tag, image_url');

    if (error || !Array.isArray(data) || data.length === 0) return;

    const bySlot = Object.fromEntries(data.map(row => [row.slot, row]));
    const mainImg = document.querySelector('.gallery-main img');
    const overlayTag = document.querySelector('.gallery-main .overlay-tag');
    const thumbImgs = document.querySelectorAll('.gallery-thumbs .thumb-box img');

    if (bySlot.main?.image_url && mainImg) {
        mainImg.src = bySlot.main.image_url;
        if (bySlot.main.tag) mainImg.alt = bySlot.main.tag;
        if (overlayTag && bySlot.main.tag) overlayTag.textContent = bySlot.main.tag;
    }

    if (bySlot.thumb_1?.image_url && thumbImgs[0]) {
        thumbImgs[0].src = bySlot.thumb_1.image_url;
        if (bySlot.thumb_1.tag) thumbImgs[0].alt = bySlot.thumb_1.tag;
    }

    if (bySlot.thumb_2?.image_url && thumbImgs[1]) {
        thumbImgs[1].src = bySlot.thumb_2.image_url;
        if (bySlot.thumb_2.tag) thumbImgs[1].alt = bySlot.thumb_2.tag;
    }
}

async function fetchProductsFromSupabase() {
    if (!sbClient) return;

    const { data, error } = await sbClient
        .from('produtos')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        console.warn('Falha ao carregar produtos do Supabase, usando cache local:', error.message);
        return;
    }

    if (Array.isArray(data)) {
        products = data;
        localStorage.setItem('jal_products', JSON.stringify(data));
        const searchValue = document.getElementById('search-input')?.value || '';
        renderProducts(currentCategory, searchValue);
    }
}

function renderProducts(filterCategory = currentCategory, searchTerm = '') {
    const container = document.getElementById('products-container');
    if (!container) return;

    container.innerHTML = '';

    const filtered = products.filter(p => {
        const matchesCategory = filterCategory === 'todos' || p.category === filterCategory;
        const term = searchTerm.trim().toLowerCase();
        const title = String(p.title || '').toLowerCase();
        const description = String(p.description || '').toLowerCase();
        const matchesSearch = !term || title.includes(term) || description.includes(term);
        return matchesCategory && matchesSearch;
    });

    if (filtered.length === 0) {
        container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1; color: var(--text-muted);">Nenhum produto encontrado para esta busca.</p>';
        return;
    }

    filtered.forEach(p => {
        const encodedId = encodeIdArg(p.id);
        const detailUrl = `./produto.html?id=${encodedId}`;
        const card = document.createElement('div');
        card.className = 'product-card';
        card.innerHTML = `
            <a href="${detailUrl}" class="prod-img" style="display:block;">
                <img src="${escapeAttr(p.image)}" alt="${escapeAttr(p.title)}" loading="lazy">
            </a>
            <div class="prod-info">
                <a href="${detailUrl}" style="text-decoration:none; color:inherit;">
                    <h4>${p.title}</h4>
                </a>
                <p>${p.description || ''}</p>
                <div class="prod-price">${formatPrice(p.price)}</div>
                <button type="button" class="btn-add-cart" onclick="addToCart('${encodedId}')">Adicionar à Sacola</button>
            </div>
        `;
        container.appendChild(card);
    });

    observeReveals();
}

function addToCart(encodedId) {
    const id = decodeURIComponent(String(encodedId));
    const item = products.find(p => String(p.id) === id);
    if (item) {
        const existing = cart.find(c => String(c.id) === id);
        if (existing) {
            existing.qty = (parseInt(existing.qty, 10) || 1) + 1;
        } else {
            cart.push({ ...item, qty: 1 });
        }
        saveCart();
        updateCart();
    }
    toggleCart(true);
}

function changeCartQty(encodedId, delta) {
    const id = decodeURIComponent(String(encodedId));
    const existing = cart.find(c => String(c.id) === id);
    if (!existing) return;

    const nextQty = (parseInt(existing.qty, 10) || 1) + Number(delta);
    if (nextQty <= 0) {
        cart = cart.filter(c => String(c.id) !== id);
    } else {
        existing.qty = nextQty;
    }

    saveCart();
    updateCart();
}

function removeFromCart(encodedId) {
    const id = decodeURIComponent(String(encodedId));
    cart = cart.filter(c => String(c.id) !== id);
    saveCart();
    updateCart();
}

function renderCartSummary() {
    const summaryEl = document.getElementById('cart-summary');
    if (!summaryEl) return;

    if (cart.length === 0) {
        summaryEl.innerHTML = '';
        return;
    }

    const { totalUnits, numericTotal, hasConsultItems } = getCartTotals();
    const totalText = numericTotal > 0 || !hasConsultItems
        ? formatCurrencyBRL(numericTotal)
        : 'Sob consulta';

    const noteText = hasConsultItems
        ? 'Alguns itens estão sob consulta e não entram na soma automática.'
        : 'Estimativa calculada antes do envio no WhatsApp.';

    summaryEl.innerHTML = `
        <div class="cart-summary-row">
            <span>Total estimado (${totalUnits} ${totalUnits === 1 ? 'peça' : 'peças'})</span>
            <strong>${totalText}</strong>
        </div>
        <p class="cart-summary-note">${noteText}</p>
    `;
}

function updateCart() {
    const countEl = document.getElementById('cart-count');
    const container = document.getElementById('cart-items-container');
    const { totalUnits } = getCartTotals();

    if (countEl) countEl.innerText = totalUnits;
    renderCartSummary();
    if (!container) return;

    if (cart.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); text-align:center; margin-top:20px;">A sua sacola está vazia.</p>';
        return;
    }

    container.innerHTML = cart.map(item => {
        const encodedId = encodeIdArg(item.id);
        const qty = Math.max(1, parseInt(item.qty, 10) || 1);
        const unitPrice = parseNumericPrice(item.price);
        const subtotalHtml = unitPrice !== null
            ? `<div class="cart-subtotal-line">Subtotal: <strong>${formatCurrencyBRL(unitPrice * qty)}</strong></div>`
            : `<div class="cart-subtotal-line">Preço sob consulta</div>`;

        return `
            <div class="cart-item">
                <img src="${escapeAttr(item.image)}" alt="${escapeAttr(item.title)}">
                <div style="flex:1;">
                    <h5>${item.title}</h5>
                    <small style="color: var(--text-muted);">${formatPrice(item.price)} un.</small>
                    ${subtotalHtml}
                    <div class="cart-qty-controls">
                        <button type="button" class="qty-btn" aria-label="Diminuir quantidade" onclick="changeCartQty('${encodedId}', -1)">-</button>
                        <span class="cart-qty-value">${qty}</span>
                        <button type="button" class="qty-btn" aria-label="Aumentar quantidade" onclick="changeCartQty('${encodedId}', 1)">+</button>
                        <button type="button" class="btn-remove-item" aria-label="Remover item" onclick="removeFromCart('${encodedId}')">
                            <i class="fa-solid fa-trash-can"></i> Remover
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function toggleCart(forceOpen) {
    const sidebar = document.getElementById('cart-sidebar');
    if (!sidebar) return;
    if (forceOpen === true) {
        sidebar.classList.add('open');
    } else {
        sidebar.classList.toggle('open');
    }
}

function sendOrderToWhatsApp() {
    if (cart.length === 0) {
        alert('Adicione pelo menos um item à sacola para solicitar o orçamento.');
        return;
    }

    const storeName = (typeof CONFIG !== 'undefined' && CONFIG.storeName) || 'JAL Impressão 3D';
    const phone = getWhatsAppPhone();
    const { totalUnits, numericTotal, hasConsultItems } = getCartTotals();

    const customization = (document.getElementById('cart-customization')?.value || '').trim();
    const shippingAddress = (document.getElementById('cart-shipping-address')?.value || '').trim();

    const itemsText = cart.map((item, idx) => {
        const qty = Math.max(1, parseInt(item.qty, 10) || 1);
        const unitPrice = parseNumericPrice(item.price);
        const lineTotal = unitPrice !== null ? ` — Subtotal: ${formatCurrencyBRL(unitPrice * qty)}` : '';
        return `${idx + 1}. ${qty}x ${item.title} (${formatPrice(item.price)} un.)${lineTotal}`;
    }).join('\n');

    const totalLine = numericTotal > 0 || !hasConsultItems
        ? `\nTotal estimado (${totalUnits} ${totalUnits === 1 ? 'peça' : 'peças'}): ${formatCurrencyBRL(numericTotal)}${hasConsultItems ? ' + itens sob consulta' : ''}`
        : `\nTotal de peças: ${totalUnits} (valores sob consulta)`;

    const message = [
        `Olá! Gostaria de solicitar um orçamento na ${storeName}:`,
        '',
        itemsText + totalLine,
        '',
        `Personalização: ${customization || 'Não informada / padrão'}`,
        `Endereço de envio: ${shippingAddress || 'A combinar no atendimento'}`
    ].join('\n');

    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
}

function syncActiveNavOnScroll() {
    const sections = document.querySelectorAll('section[id], footer[id]');
    const navLinks = document.querySelectorAll('.nav-links a[href^="#"]');
    if (!sections.length || !navLinks.length) return;

    let currentId = 'home';
    const offset = window.scrollY + 140;

    sections.forEach(sec => {
        if (sec.offsetTop <= offset) {
            currentId = sec.id;
        }
    });

    navLinks.forEach(link => {
        const target = link.getAttribute('href').slice(1);
        link.classList.toggle('active', target === currentId);
    });
}

document.addEventListener('DOMContentLoaded', () => {
    bindLogoFallback();
    bindCartFieldsPersistence();
    syncWhatsAppLinks();
    renderProducts();
    updateCart();
    observeReveals();
    syncActiveNavOnScroll();
    loadHeroGalleryFromSupabase();
    fetchProductsFromSupabase();

    document.querySelectorAll('.cat-card').forEach(card => {
        card.addEventListener('click', () => {
            document.querySelectorAll('.cat-card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            currentCategory = card.dataset.category;
            const searchValue = document.getElementById('search-input')?.value || '';
            renderProducts(currentCategory, searchValue);
        });
    });

    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            renderProducts(currentCategory, e.target.value);
        });
    }

    window.addEventListener('scroll', () => {
        const header = document.querySelector('.main-header');
        if (header) {
            header.classList.toggle('scrolled', window.scrollY > 12);
        }
        syncActiveNavOnScroll();
    }, { passive: true });
});