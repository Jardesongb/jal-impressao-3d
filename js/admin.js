const BUCKET_NAME = 'produtos';
const HERO_TABLE = 'hero_galeria';
const MAX_IMAGE_SIZE_MB = 5;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const sbClient = (
    window.supabase &&
    typeof CONFIG !== 'undefined' &&
    CONFIG.supabaseUrl &&
    CONFIG.supabaseAnonKey &&
    !CONFIG.supabaseUrl.includes('SEU-PROJETO')
)
    ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey)
    : null;

let adminProducts = [];
let heroGalleryCache = {};

function escapeAttr(value) {
    return String(value ?? '').replace(/"/g, '&quot;');
}

function encodeIdArg(id) {
    return encodeURIComponent(String(id));
}

function setPanels(isAuthenticated) {
    const loginPanel = document.getElementById('login-panel');
    const dashboardPanel = document.getElementById('dashboard-panel');
    const logoutBtn = document.getElementById('logout-btn');

    if (loginPanel) loginPanel.style.display = isAuthenticated ? 'none' : 'block';
    if (dashboardPanel) dashboardPanel.style.display = isAuthenticated ? 'block' : 'none';
    if (logoutBtn) logoutBtn.style.display = isAuthenticated ? 'inline-flex' : 'none';
}

function validateImageFile(file) {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        throw new Error('Formato inválido. Use apenas JPG, PNG ou WebP.');
    }
    const maxBytes = MAX_IMAGE_SIZE_MB * 1024 * 1024;
    if (file.size > maxBytes) {
        throw new Error(`A imagem excede o limite de ${MAX_IMAGE_SIZE_MB} MB.`);
    }
}

async function uploadProductImage(file, folder = 'pecas') {
    if (!sbClient) {
        throw new Error('Supabase não configurado no js/config.js.');
    }

    validateImageFile(file);

    const extByMime = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp'
    };
    const ext = extByMime[file.type] || 'jpg';
    const baseName = (file.name || 'imagem')
        .replace(/\.[^/.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .slice(0, 40) || 'imagem';

    const filePath = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${baseName}.${ext}`;

    const { error: uploadError } = await sbClient.storage
        .from(BUCKET_NAME)
        .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type
        });

    if (uploadError) {
        throw new Error(`Falha no upload da imagem: ${uploadError.message}`);
    }

    const { data } = sbClient.storage.from(BUCKET_NAME).getPublicUrl(filePath);
    if (!data || !data.publicUrl) {
        throw new Error('Não foi possível obter a URL pública da imagem.');
    }

    return data.publicUrl;
}

function updateImagePreview(src) {
    const wrap = document.getElementById('image-preview-wrap');
    const img = document.getElementById('image-preview');
    if (!wrap || !img) return;

    if (src) {
        img.src = src;
        wrap.style.display = 'block';
    } else {
        img.removeAttribute('src');
        wrap.style.display = 'none';
    }
}

function resetProductForm() {
    const form = document.getElementById('product-form');
    if (form) form.reset();

    document.getElementById('prod-id').value = '';
    document.getElementById('prod-image').value = '';
    document.getElementById('prod-price').value = 'Consultar';
    document.getElementById('form-title').innerText = 'Novo Produto';
    document.getElementById('cancel-edit').style.display = 'none';
    updateImagePreview('');
}

async function fetchProducts() {
    if (!sbClient) return;

    const listEl = document.getElementById('admin-products-list');
    const { data, error } = await sbClient
        .from('produtos')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Erro ao buscar produtos:', error);
        if (listEl) {
            listEl.innerHTML = `<p style="color: var(--danger);">Erro ao carregar produtos: ${error.message}</p>`;
        }
        return;
    }

    adminProducts = Array.isArray(data) ? data : [];
    localStorage.setItem('jal_products', JSON.stringify(adminProducts));
    renderAdminList();
}

function renderAdminList() {
    const listEl = document.getElementById('admin-products-list');
    if (!listEl) return;

    if (adminProducts.length === 0) {
        listEl.innerHTML = '<p style="color: var(--muted);">Nenhum produto cadastrado ainda.</p>';
        return;
    }

    listEl.innerHTML = adminProducts.map(p => {
        const encodedId = encodeIdArg(p.id);
        return `
            <div class="admin-item">
                <div style="display:flex; gap:12px; align-items:center; min-width:0;">
                    <img
                        src="${escapeAttr(p.image)}"
                        alt="${escapeAttr(p.title)}"
                        style="width:56px; height:56px; object-fit:cover; border-radius:8px; flex-shrink:0;"
                    >
                    <div style="min-width:0;">
                        <strong style="display:block; color:var(--primary-dark); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.title}</strong>
                        <small style="color:var(--muted);">${p.category || 'geral'} • ${p.price || 'Consultar'}</small>
                    </div>
                </div>
                <div class="admin-item-actions">
                    <button type="button" class="btn-outline" onclick="editProduct('${encodedId}')">Editar</button>
                    <button type="button" class="btn-danger" onclick="deleteProduct('${encodedId}')">Excluir</button>
                </div>
            </div>
        `;
    }).join('');
}

function editProduct(encodedId) {
    const id = decodeURIComponent(String(encodedId));
    const item = adminProducts.find(p => String(p.id) === id);
    if (!item) return;

    document.getElementById('prod-id').value = item.id;
    document.getElementById('prod-title').value = item.title || '';
    document.getElementById('prod-category').value = item.category || 'fe';
    document.getElementById('prod-price').value = item.price || 'Consultar';
    document.getElementById('prod-image').value = item.image || '';
    document.getElementById('prod-desc').value = item.description || '';
    document.getElementById('prod-image-file').value = '';
    document.getElementById('form-title').innerText = 'Editar Produto';
    document.getElementById('cancel-edit').style.display = 'inline-flex';
    updateImagePreview(item.image || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function deleteProduct(encodedId) {
    if (!sbClient) return;
    const id = decodeURIComponent(String(encodedId));
    const item = adminProducts.find(p => String(p.id) === id);
    const label = item ? item.title : 'este produto';

    if (!confirm(`Deseja realmente excluir "${label}"?`)) return;

    const { data, error } = await sbClient
        .from('produtos')
        .delete()
        .eq('id', id)
        .select('id');

    if (error) {
        alert(`Erro ao excluir produto: ${error.message}`);
        return;
    }

    if (!data || data.length === 0) {
        alert('Nenhuma linha foi excluída no banco (verifique o id ou a política RLS de DELETE em produtos).');
        return;
    }

    if (document.getElementById('prod-id').value === String(id)) {
        resetProductForm();
    }

    await fetchProducts();
}

async function fetchHeroGallery() {
    if (!sbClient) return;

    const { data, error } = await sbClient
        .from(HERO_TABLE)
        .select('slot, tag, image_url');

    if (error) {
        console.warn('Tabela hero_galeria ainda não disponível ou sem permissão:', error.message);
        return;
    }

    heroGalleryCache = Object.fromEntries((data || []).map(row => [row.slot, row]));
    const slotSelect = document.getElementById('hero-slot');
    const tagInput = document.getElementById('hero-tag');
    if (slotSelect && tagInput && heroGalleryCache[slotSelect.value]?.tag) {
        tagInput.value = heroGalleryCache[slotSelect.value].tag;
    }
}

async function handleLoginSubmit(e) {
    e.preventDefault();
    if (!sbClient) {
        alert('Configure URL e Anon Key do Supabase em js/config.js.');
        return;
    }

    const email = document.getElementById('admin-user').value.trim();
    const password = document.getElementById('admin-pass').value;
    const submitBtn = e.target.querySelector('button[type="submit"]');

    if (submitBtn) submitBtn.disabled = true;

    try {
        const { error } = await sbClient.auth.signInWithPassword({ email, password });
        if (error) {
            alert(`Falha no login: ${error.message}`);
            return;
        }
        setPanels(true);
        await Promise.all([fetchProducts(), fetchHeroGallery()]);
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
}

async function handleProductSubmit(e) {
    e.preventDefault();
    if (!sbClient) {
        alert('Supabase não conectado.');
        return;
    }

    const id = document.getElementById('prod-id').value.trim();
    const title = document.getElementById('prod-title').value.trim();
    const category = document.getElementById('prod-category').value;
    const price = document.getElementById('prod-price').value.trim() || 'Consultar';
    const description = document.getElementById('prod-desc').value.trim();
    const fileInput = document.getElementById('prod-image-file');
    const file = fileInput?.files?.[0];
    let imageUrl = document.getElementById('prod-image').value.trim();

    if (!file && !imageUrl) {
        alert('Selecione uma imagem (JPG, PNG ou WebP) para o produto.');
        return;
    }

    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalText = submitBtn ? submitBtn.innerText : 'Salvar Produto';

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = 'Enviando...';
    }

    try {
        if (file) {
            imageUrl = await uploadProductImage(file, 'pecas');
        }

        const payload = { title, category, price, description, image: imageUrl };

        if (id) {
            const existing = adminProducts.find(p => String(p.id) === id);
            const filterId = existing ? existing.id : id;

            const { data, error } = await sbClient
                .from('produtos')
                .update(payload)
                .eq('id', filterId)
                .select('id, title, category, price');

            if (error) {
                throw new Error(error.message);
            }

            if (!data || data.length === 0) {
                throw new Error(
                    'Nenhuma linha foi atualizada no banco (verifique o tipo do id ou a política RLS de UPDATE em produtos).'
                );
            }
        } else {
            const { data, error } = await sbClient
                .from('produtos')
                .insert([payload])
                .select('id');

            if (error) {
                throw new Error(error.message);
            }

            if (!data || data.length === 0) {
                throw new Error('Nenhuma linha foi inserida no banco.');
            }
        }

        resetProductForm();
        await fetchProducts();
        alert('Produto salvo com sucesso!');
    } catch (err) {
        alert(`Erro ao salvar produto: ${err.message}`);
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = originalText;
        }
    }
}

async function handleHeroGallerySubmit(e) {
    e.preventDefault();
    if (!sbClient) {
        alert('Supabase não conectado.');
        return;
    }

    const slot = document.getElementById('hero-slot').value;
    const tag = document.getElementById('hero-tag').value.trim() || 'Destaque';
    const file = document.getElementById('hero-image-file')?.files?.[0];

    if (!file) {
        alert('Selecione uma imagem para atualizar o destaque.');
        return;
    }

    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalText = submitBtn ? submitBtn.innerText : 'Atualizar Destaque';

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = 'Enviando...';
    }

    try {
        const imageUrl = await uploadProductImage(file, 'hero');
        const { data, error } = await sbClient
            .from(HERO_TABLE)
            .upsert({
                slot,
                titulo: tag,
                tag,
                image_url: imageUrl,
                updated_at: new Date().toISOString()
            }, { onConflict: 'slot' })
            .select('slot');

        if (error) {
            throw new Error(error.message);
        }

        if (!data || data.length === 0) {
            throw new Error('Nenhuma linha foi atualizada em hero_galeria.');
        }

        e.target.reset();
        document.getElementById('hero-slot').value = slot;
        await fetchHeroGallery();
        alert('Foto do painel em destaque atualizada!');
    } catch (err) {
        alert(`Erro ao atualizar destaque: ${err.message}`);
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = originalText;
        }
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!sbClient) {
        setPanels(false);
        return;
    }

    const { data: { session } } = await sbClient.auth.getSession();
    const isLoggedIn = Boolean(session);
    setPanels(isLoggedIn);

    if (isLoggedIn) {
        await Promise.all([fetchProducts(), fetchHeroGallery()]);
    }

    sbClient.auth.onAuthStateChange((_event, nextSession) => {
        const active = Boolean(nextSession);
        setPanels(active);
        if (active) {
            fetchProducts();
            fetchHeroGallery();
        }
    });

    document.getElementById('login-form')?.addEventListener('submit', handleLoginSubmit);
    document.getElementById('product-form')?.addEventListener('submit', handleProductSubmit);
    document.getElementById('hero-gallery-form')?.addEventListener('submit', handleHeroGallerySubmit);
    document.getElementById('cancel-edit')?.addEventListener('click', resetProductForm);

    document.getElementById('logout-btn')?.addEventListener('click', async () => {
        await sbClient.auth.signOut();
        resetProductForm();
        setPanels(false);
    });

    document.getElementById('prod-image-file')?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => updateImagePreview(reader.result);
        reader.readAsDataURL(file);
    });

    document.getElementById('hero-slot')?.addEventListener('change', (e) => {
        const saved = heroGalleryCache[e.target.value];
        const tagInput = document.getElementById('hero-tag');
        if (tagInput) {
            tagInput.value = saved?.tag || (e.target.value === 'main' ? 'Fé & Devocional' : 'Destaque');
        }
    });
});