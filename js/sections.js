/**
 * Gallery sections: AI Art, Photography, The Atelier + Tip.
 */
const GallerySections = (() => {
    let site = {};
    let currentSection = 'ai_art';
    let currentAiKind = 'evm';
    let currentAiSeries = 'nature_stories';
    let currentAiEdition = 'all';
    let currentPhotoKind = 'photo';
    let currentPhotoChain = 'tezos';
    let collectionToSeries = {};
    let currentMarketKind = 'fixed_price';
    let currentMarketChain = 'avalanche';
    let currentMarketArtType = 'si_art';
    let loadedEditionKeys = new Set();
    let editionsIndexed = false;
    let loadedAtelierKeys = new Set();
    let atelierIndexed = false;

    function config() {
        return site.sections || {};
    }

    function atelierCfg() {
        return config().atelier || config().studio_market || {};
    }

    function aiSeriesCatalog() {
        return site.ai_series_catalog || config().ai_art?.series_catalog || {};
    }

    function defaultAiSeries() {
        return (
            config().ai_art?.default_series ||
            aiSeriesCatalog().default ||
            'nature_stories'
        );
    }

    const LEGACY_AI_KINDS = { opensea: 'evm' };

    function defaultAiKind() {
        return config().ai_art?.default_subsection || 'evm';
    }

    function normalizeAiKind(kind) {
        if (!kind) return defaultAiKind();
        return LEGACY_AI_KINDS[kind] || kind;
    }

    function isEvmAiKind(kind = currentAiKind) {
        return normalizeAiKind(kind) === 'evm';
    }

    function disabledAiSeries() {
        const disabled = new Set(config().ai_art?.disabled_series || []);
        const series = aiSeriesCatalog().series || {};
        Object.entries(series).forEach(([id, cfg]) => {
            if (cfg?.enabled === false) disabled.add(id);
        });
        return disabled;
    }

    function isSeriesEnabled(seriesId) {
        if (!seriesId || seriesId === 'all') return true;
        return !disabledAiSeries().has(seriesId);
    }

    function seriesNote(seriesId) {
        const notes = config().ai_art?.series_notes || {};
        const catalogNote = aiSeriesCatalog().series?.[seriesId]?.note;
        return notes[seriesId] || catalogNote || 'Coming soon';
    }

    function normalizeAiSeries(seriesId) {
        if (!seriesId || !isSeriesEnabled(seriesId)) return defaultAiSeries();
        return seriesId;
    }

    function isAiPlayGalleryEnabled() {
        return isSeriesEnabled('jb_ai_play');
    }

    function rebuildCollectionToSeries() {
        collectionToSeries = {};
        const series = aiSeriesCatalog().series || {};
        Object.entries(series).forEach(([seriesId, cfg]) => {
            (cfg.collection_ids || []).forEach((colId) => {
                collectionToSeries[colId] = seriesId;
            });
        });
    }

    function resolveAiSeries(nft) {
        if (nft?.ai_series) return nft.ai_series;
        const colId = nft?.collection_id;
        if (colId && collectionToSeries[colId]) return collectionToSeries[colId];
        return null;
    }

    /**
     * Series is the collection (NS / FS). Edition is the chain card
     * (Avalanche / Polygon / Base). Do not put the chain in the title;
     * do not reuse Atelier's `chain=` URL key — use `edition=`.
     */
    const FALLBACK_EDITION_ORDER = ['avalanche', 'polygon', 'base'];

    function editionCatalog() {
        const catalog = aiSeriesCatalog();
        return catalog.editions || {};
    }

    function editionOrder() {
        const catalog = aiSeriesCatalog();
        const order = catalog.edition_order || FALLBACK_EDITION_ORDER;
        return order.length ? order : FALLBACK_EDITION_ORDER;
    }

    function defaultAiEdition() {
        return (
            config().ai_art?.default_edition ||
            aiSeriesCatalog().default_edition ||
            'all'
        );
    }

    function editionFromCollectionId(colId) {
        const id = String(colId || '').toLowerCase();
        if (!id) return null;
        for (const key of editionOrder()) {
            if (
                id === key ||
                id.startsWith(`${key}_`) ||
                id.includes(`_${key}_`) ||
                id.endsWith(`_${key}`)
            ) {
                return key;
            }
        }
        return null;
    }

    function resolveAiEdition(nft) {
        const label = String(nft?.edition_label || '').trim().toLowerCase();
        if (label && editionOrder().includes(label)) return label;
        const chain = String(nft?.chain || nft?.chain_key || '').trim().toLowerCase();
        if (chain && editionOrder().includes(chain)) return chain;
        return editionFromCollectionId(nft?.collection_id);
    }

    function editionsForSeries(seriesId) {
        if (!seriesId || seriesId === 'all') return [];
        const cfg = aiSeriesCatalog().series?.[seriesId];
        if (!cfg) return [];
        if (Array.isArray(cfg.editions) && cfg.editions.length) {
            return cfg.editions.filter(Boolean);
        }
        const found = [];
        (cfg.collection_ids || []).forEach((colId) => {
            const ed = editionFromCollectionId(colId);
            if (ed && !found.includes(ed)) found.push(ed);
        });
        return found;
    }

    function seriesHasEditions(seriesId) {
        return editionsForSeries(seriesId).length > 1;
    }

    function editionLabel(editionId) {
        if (!editionId || editionId === 'all') {
            return config().ai_art?.all_editions_label || 'All editions';
        }
        return (
            editionCatalog()[editionId]?.label ||
            editionId.charAt(0).toUpperCase() + editionId.slice(1)
        );
    }

    function normalizeAiEdition(editionId) {
        if (!editionId || editionId === 'all') return 'all';
        if (editionOrder().includes(editionId)) return editionId;
        return defaultAiEdition();
    }

    function noteLoadedNfts(nfts) {
        loadedEditionKeys = new Set();
        (nfts || []).forEach((nft) => {
            const medium = nft?.medium || 'ai_art';
            if (medium !== 'ai_art' && medium !== 'featured_promo') return;
            const series = resolveAiSeries(nft);
            const edition = resolveAiEdition(nft);
            if (series && edition) loadedEditionKeys.add(`${series}::${edition}`);
        });
        editionsIndexed = true;
        syncAiEditionSelect();
        syncNavUi();
    }

    function editionHasWorks(seriesId, editionId) {
        if (!editionId || editionId === 'all') return true;
        if (!editionsIndexed) return true;
        if (seriesId === 'all') {
            const suffix = `::${editionId}`;
            for (const key of loadedEditionKeys) {
                if (key.endsWith(suffix)) return true;
            }
            return false;
        }
        return loadedEditionKeys.has(`${seriesId}::${editionId}`);
    }

    function seriesOrder() {
        const order = aiSeriesCatalog().order || [];
        return [...order, 'all'];
    }

    function seriesSortIndex(seriesId) {
        const order = seriesOrder();
        const idx = order.indexOf(seriesId);
        return idx >= 0 ? idx : order.length;
    }

    function sortBySeriesOrder(nfts) {
        return [...nfts].sort((a, b) => {
            const sa = seriesSortIndex(resolveAiSeries(a) || 'zzz');
            const sb = seriesSortIndex(resolveAiSeries(b) || 'zzz');
            if (sa !== sb) return sa - sb;
            const ra = Number(a.display_rank) || Number(a.token_id) || 0;
            const rb = Number(b.display_rank) || Number(b.token_id) || 0;
            return ra - rb;
        });
    }

    function syncSectionNavLabels() {
        Object.entries(config()).forEach(([id, meta]) => {
            document.querySelectorAll(`[data-section="${id}"]`).forEach((el) => {
                const full = el.querySelector('.section-nav__label--full');
                const short = el.querySelector('.section-nav__label--short');
                if (full && meta.label) full.textContent = meta.label;
                if (short) short.textContent = meta.label_short || meta.label || '';
                if (!full && !short && meta.label) el.textContent = meta.label;
            });
        });
    }

    function syncAiSubnavLabels() {
        const subnav = document.getElementById('ai-subnav');
        const subsections = config().ai_art?.subsections;
        if (!subnav || !subsections?.length) return;

        subsections.forEach(({ id, label }) => {
            const tab = subnav.querySelector(`[data-ai-kind="${id}"]`);
            if (tab && label) tab.textContent = label;
        });
    }

    function syncAiSeriesSubnavLabels() {
        const subnav = document.getElementById('ai-series-subnav');
        const catalog = aiSeriesCatalog();
        if (!subnav) return;

        (catalog.order || []).forEach((id) => {
            const tab = subnav.querySelector(`[data-ai-series="${id}"]`);
            const label = catalog.series?.[id]?.label;
            if (tab && label) tab.textContent = label;
        });

        const allTab = subnav.querySelector('[data-ai-series="all"]');
        const allLabel = config().ai_art?.all_series_label || 'All';
        if (allTab) allTab.textContent = allLabel;

        syncAiSeriesSelect();
        syncAiEditionSelect();
    }

    function syncAiSeriesSelect() {
        const select = document.getElementById('ai-series-select');
        if (!select) return;

        const catalog = aiSeriesCatalog();
        const order = catalog.order || [];
        const disabled = disabledAiSeries();
        const allLabel = config().ai_art?.all_series_label || 'All';
        const prev = select.value;

        select.innerHTML = '';
        order.forEach((id) => {
            if (disabled.has(id)) return;
            const label = catalog.series?.[id]?.label || id;
            const option = document.createElement('option');
            option.value = id;
            option.textContent = label;
            select.appendChild(option);
        });
        if (!disabled.has('all')) {
            const allOpt = document.createElement('option');
            allOpt.value = 'all';
            allOpt.textContent = allLabel;
            select.appendChild(allOpt);
        }

        const active =
            currentAiSeries && !disabled.has(currentAiSeries)
                ? currentAiSeries
                : defaultAiSeries();
        if ([...select.options].some((opt) => opt.value === active)) {
            select.value = active;
        } else if (prev && [...select.options].some((opt) => opt.value === prev)) {
            select.value = prev;
        }
    }

    function syncAiEditionSelect() {
        const select = document.getElementById('ai-edition-select');
        if (!select) return;

        const prev = select.value;
        const allLabel = config().ai_art?.all_editions_label || 'All editions';
        select.innerHTML = '';

        editionOrder().forEach((id) => {
            const option = document.createElement('option');
            option.value = id;
            option.textContent = editionLabel(id);
            option.disabled = !editionHasWorks(currentAiSeries, id);
            select.appendChild(option);
        });
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = allLabel;
        select.appendChild(allOpt);

        const active = currentAiEdition || defaultAiEdition();
        if ([...select.options].some((opt) => opt.value === active && !opt.disabled)) {
            select.value = active;
        } else if (prev && [...select.options].some((opt) => opt.value === prev && !opt.disabled)) {
            select.value = prev;
        } else {
            select.value = 'all';
        }
    }

    function syncPhotoSubnavLabels() {
        const subnav = document.getElementById('photo-subnav');
        const subsections = config().photography?.subsections;
        if (!subnav || !subsections?.length) return;

        subsections.forEach(({ id, label }) => {
            const tab = subnav.querySelector(`[data-photo-kind="${id}"]`);
            if (tab && label) tab.textContent = label;
        });
    }

    function syncMarketSubnavLabels() {
        const wrap = document.getElementById('market-subnav');
        const cfg = atelierCfg();
        if (!wrap) return;

        (cfg.kind_subsections || []).forEach(({ id, label }) => {
            const tab = wrap.querySelector(`[data-market-kind="${id}"]`);
            if (tab && label) tab.textContent = label;
        });

        (cfg.chain_subsections || []).forEach(({ id, label }) => {
            const tab = wrap.querySelector(`[data-market-chain="${id}"]`);
            if (tab && label) tab.textContent = label;
        });

        (cfg.art_type_subsections || []).forEach(({ id, label }) => {
            const tab = wrap.querySelector(`[data-market-art="${id}"]`);
            if (tab && label) tab.textContent = label;
        });
    }

    function defaultMarketArtType() {
        // Landing view is Fixed Price on Avalanche. Those works are Gen Art.
        // The catalog default stays unread so a no-parameter Atelier link is not empty.
        return 'gen_art';
    }

    function resolveAtelierArtType(nft) {
        const explicit = String(nft?.atelier_art_type || '').trim().toLowerCase();
        if (explicit) return explicit;
        const category = String(nft?.ai?.category || '').trim().toLowerCase();
        if (category.includes('photo') || category === 'photography') return 'photo_others';
        if (
            category.includes('generative') ||
            category === 'gen art' ||
            nft?.medium === 'atelier_one' && /generative|gen art/i.test(String(nft?.traits?.Type || ''))
        ) {
            return 'gen_art';
        }
        if (nft?.medium === 'photography' || nft?.photo_kind) return 'photo_others';
        return 'si_art';
    }

    function isAtelierSaleNft(nft) {
        const medium = nft?.medium || '';
        return (
            medium === 'manifold_auction' ||
            medium === 'manifold_edition' ||
            medium === 'atelier_one'
        );
    }

    function atelierSaleKind(nft) {
        if (nft?.atelier_sale_kind) return nft.atelier_sale_kind;
        if (nft?.medium === 'manifold_auction') return 'auctions';
        if (nft?.medium === 'manifold_edition') return 'editions';
        if (nft?.medium === 'atelier_one') return 'fixed_price';
        return '';
    }

    function noteLoadedAtelierWorks(nfts) {
        loadedAtelierKeys = new Set();
        (nfts || []).forEach((nft) => {
            if (!isAtelierSaleNft(nft)) return;
            const kind = atelierSaleKind(nft);
            const chain = nft.chain_key || nft.chain || 'base';
            const art = resolveAtelierArtType(nft);
            if (kind && chain && art) {
                loadedAtelierKeys.add(`${kind}::${chain}::${art}`);
            }
        });
        atelierIndexed = true;
        normalizeMarketArtType();
        syncNavUi();
    }

    function normalizeMarketArtType() {
        if (!atelierIndexed) return;
        if (
            artTypeHasWorks(
                currentMarketKind,
                currentMarketChain,
                currentMarketArtType,
            )
        ) {
            return;
        }
        const tabs = atelierCfg()?.art_type_subsections || [];
        for (const row of tabs) {
            if (
                artTypeHasWorks(currentMarketKind, currentMarketChain, row.id)
            ) {
                currentMarketArtType = row.id;
                return;
            }
        }
    }

    function artTypeHasWorks(kind, chain, artType) {
        if (!artType || artType === 'all') return true;
        if (!atelierIndexed) return true;
        return loadedAtelierKeys.has(`${kind}::${chain}::${artType}`);
    }

    function marketChainDisabled(kind, chain) {
        const dc = atelierCfg()?.disabled_chains;
        if (Array.isArray(dc)) return new Set(dc).has(chain);
        if (dc && typeof dc === 'object') {
            if (dc[chain] === true) return true;
            return dc[`${chain}:${kind}`] === true;
        }
        return chain === 'ethereum';
    }

    function marketChainNote(kind, chain) {
        const notes = atelierCfg()?.chain_notes || {};
        return (
            notes[`${chain}:${kind}`] ||
            notes[chain] ||
            'Not offered in this view.'
        );
    }

    function marketArtTypeNote(artType) {
        const notes = atelierCfg()?.art_type_notes || {};
        return notes[artType] || 'Not in this selection.';
    }

    function ensureFeaturedSectionConfig() {
        if (!site.sections) site.sections = {};
        if (!site.sections.featured) {
            site.sections.featured = {
                label: 'Featured',
                label_short: 'Featured',
                explore_title: 'Featured · promo (all chains)',
                empty_message: 'No active promos right now — check back soon.',
            };
        }
    }

    function ensureShopSectionConfig() {
        if (!site.sections) site.sections = {};
        if (!site.sections.shop) {
            site.sections.shop = {
                label: 'Shop',
                label_short: 'Shop',
                explore_title: 'Studio · Shop',
                empty_message:
                    'No live studio-shop works right now.',
                promo_eyebrow: 'Studio · Shop',
                promo_lead:
                    'Pay with your wallet. The work comes to that wallet.',
            };
        }
    }

    function init(siteConfig) {
        site = siteConfig || {};
        ensureFeaturedSectionConfig();
        ensureShopSectionConfig();
        currentSection = site.default_section || 'ai_art';
        const aiCfg = config().ai_art;
        const photoCfg = config().photography;
        const mCfg = atelierCfg();
        currentAiKind = defaultAiKind();
        currentAiSeries = defaultAiSeries();
        currentAiEdition = defaultAiEdition();
        currentPhotoKind = photoCfg?.default_subsection || 'photo';
        currentPhotoChain = photoCfg?.default_chain || 'tezos';
        currentMarketKind = 'fixed_price';
        currentMarketChain = 'avalanche';
        currentMarketArtType = defaultMarketArtType();
        rebuildCollectionToSeries();
        syncSectionNavLabels();
        syncAiSubnavLabels();
        syncAiSeriesSubnavLabels();
        syncPhotoSubnavLabels();
        syncMarketSubnavLabels();
        bindNav();
        readUrl();
        syncNavUi();
    }

    function bindNav() {
        document.querySelectorAll('[data-section]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const id = el.dataset.section;
                if (!id) return;
                ensureFeaturedSectionConfig();
                ensureShopSectionConfig();
                if (!config()[id]) return;
                setSection(id);
            });
        });

        document.querySelectorAll('[data-ai-kind]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const kind = el.dataset.aiKind;
                if (!kind) return;
                setAiKind(kind);
            });
        });

        document.querySelectorAll('[data-ai-series]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const series = el.dataset.aiSeries;
                if (!series) return;
                setAiSeries(series);
            });
        });

        const seriesSelect = document.getElementById('ai-series-select');
        if (seriesSelect) {
            seriesSelect.addEventListener('change', (e) => {
                const series = e.target.value;
                if (!series) return;
                setAiSeries(series);
            });
        }

        document.querySelectorAll('[data-ai-edition]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const edition = el.dataset.aiEdition;
                if (!edition || el.disabled) return;
                setAiEdition(edition);
            });
        });

        const editionSelect = document.getElementById('ai-edition-select');
        if (editionSelect) {
            editionSelect.addEventListener('change', (e) => {
                const edition = e.target.value;
                if (!edition) return;
                setAiEdition(edition);
            });
        }

        document.querySelectorAll('[data-photo-kind]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const kind = el.dataset.photoKind;
                if (!kind) return;
                setPhotoKind(kind);
            });
        });

        document.querySelectorAll('[data-photo-chain]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const chain = el.dataset.photoChain;
                if (!chain) return;
                setPhotoChain(chain);
            });
        });

        document.querySelectorAll('[data-market-kind]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const kind = el.dataset.marketKind;
                if (!kind || el.disabled) return;
                setMarketKind(kind);
            });
        });

        document.querySelectorAll('[data-market-chain]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const chain = el.dataset.marketChain;
                if (!chain || el.disabled) return;
                setMarketChain(chain);
            });
        });

        document.querySelectorAll('[data-market-art]').forEach((el) => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                const art = el.dataset.marketArt;
                if (!art || el.disabled) return;
                setMarketArtType(art);
            });
        });

        window.addEventListener('popstate', readUrl);
    }

    function readUrl() {
        const params = new URLSearchParams(window.location.search);
        const section = params.get('section');
        const ai = params.get('ai');
        const photo = params.get('photo');
        const pchain = params.get('pchain');
        const market = params.get('market');
        const chain = params.get('chain') || params.get('auction');
        const art = params.get('art');
        const series = params.get('series');
        const edition = params.get('edition');

        if (section === 'xrpl') {
            currentSection = 'ai_art';
            currentAiKind = 'xrpl';
        } else if (section === 'auctions' || section === 'studio_market') {
            currentSection = 'atelier';
        } else if (section && config()[section]) {
            currentSection = section;
        } else {
            currentSection = site.default_section || 'ai_art';
        }

        if (currentSection === 'ai_art') {
            currentAiKind = normalizeAiKind(ai || defaultAiKind());
            if (isEvmAiKind()) {
                currentAiSeries = normalizeAiSeries(series || defaultAiSeries());
                currentAiEdition = seriesHasEditions(currentAiSeries)
                    ? normalizeAiEdition(edition || defaultAiEdition())
                    : 'all';
            } else {
                currentAiSeries = defaultAiSeries();
                currentAiEdition = 'all';
            }
        } else {
            currentAiKind = defaultAiKind();
            currentAiSeries = defaultAiSeries();
            currentAiEdition = 'all';
        }

        if (currentSection === 'photography' && photo) {
            currentPhotoKind = photo;
        } else if (currentSection === 'photography') {
            currentPhotoKind = config().photography?.default_subsection || 'photo';
        }
        if (currentSection === 'photography') {
            currentPhotoChain =
                pchain || config().photography?.default_chain || 'tezos';
        } else {
            currentPhotoChain = config().photography?.default_chain || 'tezos';
        }

        if (currentSection === 'atelier') {
            currentMarketKind = market || ((section === 'auctions' || section === 'studio_market') ? 'auctions' : 'fixed_price');
            currentMarketChain = chain || 'avalanche';
            currentMarketArtType = art || defaultMarketArtType();
            if (!art) normalizeMarketArtType();
        } else {
            currentMarketKind = 'fixed_price';
            currentMarketChain = 'avalanche';
            currentMarketArtType = defaultMarketArtType();
        }

        syncNavUi();
        emitSectionChange('full');
    }

    function writeUrl() {
        const params = new URLSearchParams(window.location.search);
        const work = params.get('work') || params.get('token');

        params.delete('section');
        params.delete('ai');
        params.delete('photo');
        params.delete('pchain');
        params.delete('market');
        params.delete('chain');
        params.delete('auction');
        params.delete('art');
        params.delete('series');
        params.delete('edition');
        if (currentSection !== (site.default_section || 'ai_art')) {
            params.set('section', currentSection);
        }
        if (currentSection === 'ai_art') {
            const def = defaultAiKind();
            if (currentAiKind !== def) {
                params.set('ai', currentAiKind);
            }
            if (isEvmAiKind() && currentAiSeries !== defaultAiSeries()) {
                params.set('series', currentAiSeries);
            }
            if (
                isEvmAiKind() &&
                seriesHasEditions(currentAiSeries) &&
                currentAiEdition &&
                currentAiEdition !== defaultAiEdition()
            ) {
                params.set('edition', currentAiEdition);
            }
        }
        if (currentSection === 'photography') {
            const def = config().photography?.default_subsection || 'photo';
            const defChain = config().photography?.default_chain || 'tezos';
            if (currentPhotoKind !== def) {
                params.set('photo', currentPhotoKind);
            }
            if (currentPhotoChain !== defChain) {
                params.set('pchain', currentPhotoChain);
            }
        }
        if (currentSection === 'atelier') {
            const defKind = 'fixed_price';
            const defChain = 'avalanche';
            const defArt = defaultMarketArtType();
            if (currentMarketKind !== defKind) {
                params.set('market', currentMarketKind);
            }
            if (currentMarketChain !== defChain) {
                params.set('chain', currentMarketChain);
            }
            if (currentMarketArtType && currentMarketArtType !== defArt) {
                params.set('art', currentMarketArtType);
            }
        }
        if (work) params.set('work', work);

        const qs = params.toString();
        const next = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', next);
    }

    function setSection(id) {
        if (!config()[id]) return;
        currentSection = id;
        if (id === 'ai_art') {
            currentAiKind = defaultAiKind();
            currentAiSeries = defaultAiSeries();
            currentAiEdition = defaultAiEdition();
        }
        if (id === 'photography') {
            currentPhotoKind = config().photography?.default_subsection || 'photo';
            currentPhotoChain = config().photography?.default_chain || 'tezos';
        }
        if (id === 'atelier') {
            currentMarketKind = 'fixed_price';
            currentMarketChain = 'avalanche';
            currentMarketArtType = defaultMarketArtType();
            normalizeMarketArtType();
        }
        syncNavUi();
        writeUrl();
        emitSectionChange('full');
        // Featured: land on the first artwork, not on the token promo / filters above the grid.
        if (id === 'featured' && window.GalleryAnchor?.scrollTo?.('gallery-grid')) return;
        document.getElementById('gallery-root')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function emitSectionChange(scope = 'full') {
        document.dispatchEvent(
            new CustomEvent('gallery:section', { detail: { scope } }),
        );
    }

    function setAiKind(kind) {
        kind = normalizeAiKind(kind);
        const disabled = new Set(config().ai_art?.disabled_subsections || []);
        if (disabled.has(kind)) return;
        const prevKind = currentAiKind;
        if (currentSection === 'ai_art' && prevKind === kind) return;

        currentSection = 'ai_art';
        currentAiKind = kind;
        if (isEvmAiKind(kind) && !isEvmAiKind(prevKind)) {
            currentAiSeries = defaultAiSeries();
            currentAiEdition = defaultAiEdition();
        }
        syncNavUi();
        writeUrl();
        emitSectionChange(isEvmAiKind(kind) ? 'kind' : 'full');
    }

    function setAiSeries(series) {
        if (!isSeriesEnabled(series)) return;
        if (
            currentSection === 'ai_art' &&
            isEvmAiKind() &&
            currentAiSeries === series
        ) {
            return;
        }
        currentSection = 'ai_art';
        currentAiKind = 'evm';
        currentAiSeries = series;
        currentAiEdition = seriesHasEditions(series) ? defaultAiEdition() : 'all';
        syncNavUi();
        writeUrl();
        emitSectionChange('series');
    }

    function setAiEdition(edition) {
        edition = normalizeAiEdition(edition);
        if (!seriesHasEditions(currentAiSeries) && edition !== 'all') return;
        if (edition !== 'all' && !editionHasWorks(currentAiSeries, edition)) return;
        if (
            currentSection === 'ai_art' &&
            isEvmAiKind() &&
            currentAiEdition === edition
        ) {
            return;
        }
        currentSection = 'ai_art';
        currentAiKind = 'evm';
        currentAiEdition = edition;
        syncNavUi();
        writeUrl();
        emitSectionChange('series');
    }

    function setPhotoKind(kind) {
        currentPhotoKind = kind;
        syncNavUi();
        writeUrl();
        emitSectionChange('full');
    }

    function setPhotoChain(chain) {
        currentPhotoChain = chain || 'tezos';
        syncNavUi();
        writeUrl();
        emitSectionChange('full');
    }

    function normalizeMarketChain() {
        if (!marketChainDisabled(currentMarketKind, currentMarketChain)) return;
        const chains = atelierCfg()?.chain_subsections || [];
        for (const row of chains) {
            if (!marketChainDisabled(currentMarketKind, row.id)) {
                currentMarketChain = row.id;
                return;
            }
        }
    }

    function setMarketKind(kind) {
        currentSection = 'atelier';
        currentMarketKind = kind;
        normalizeMarketChain();
        normalizeMarketArtType();
        syncNavUi();
        writeUrl();
        emitSectionChange('full');
    }

    function setMarketChain(chain) {
        currentSection = 'atelier';
        currentMarketChain = chain;
        normalizeMarketArtType();
        syncNavUi();
        writeUrl();
        emitSectionChange('full');
    }

    function setMarketArtType(art) {
        currentSection = 'atelier';
        currentMarketArtType = art || defaultMarketArtType();
        syncNavUi();
        writeUrl();
        emitSectionChange('full');
    }

    function syncNavUi() {
        document.querySelectorAll('[data-section]').forEach((el) => {
            const active = el.dataset.section === currentSection;
            el.classList.toggle('is-active', active);
            if (el.tagName === 'A') {
                el.setAttribute('aria-current', active ? 'page' : 'false');
            } else {
                el.setAttribute('aria-pressed', String(active));
            }
        });

        // Featured chip in sticky header (not a tab)
        const featuredChip = document.getElementById('featured-chip');
        if (featuredChip) {
            const on = currentSection === 'featured';
            featuredChip.classList.toggle('is-active', on);
            featuredChip.setAttribute('aria-pressed', String(on));
        }

        const shopChip = document.getElementById('shop-chip');
        if (shopChip) {
            const on = currentSection === 'shop';
            shopChip.classList.toggle('is-active', on);
            shopChip.setAttribute('aria-pressed', String(on));
        }

        const aiSubnav = document.getElementById('ai-subnav');
        if (aiSubnav) aiSubnav.hidden = currentSection !== 'ai_art';

        const aiSeriesSubnav = document.getElementById('ai-series-subnav');
        if (aiSeriesSubnav) {
            aiSeriesSubnav.hidden =
                currentSection !== 'ai_art' || !isEvmAiKind();
        }

        const aiEditionSubnav = document.getElementById('ai-edition-subnav');
        if (aiEditionSubnav) {
            aiEditionSubnav.hidden =
                currentSection !== 'ai_art' ||
                !isEvmAiKind() ||
                !seriesHasEditions(currentAiSeries);
        }

        const photoSubnav = document.getElementById('photo-subnav');
        if (photoSubnav) photoSubnav.hidden = currentSection !== 'photography';

        const marketSubnav = document.getElementById('market-subnav');
        if (marketSubnav) marketSubnav.hidden = currentSection !== 'atelier';

        // Featured: no chain/series subnav

        const disabledAiKinds = new Set(config().ai_art?.disabled_subsections || []);
        const aiKindNotes = config().ai_art?.subsection_notes || {};
        document.querySelectorAll('[data-ai-kind]').forEach((el) => {
            const kind = el.dataset.aiKind;
            const disabled = disabledAiKinds.has(kind);
            const active =
                currentSection === 'ai_art' &&
                kind === currentAiKind &&
                !disabled;
            el.classList.toggle('is-active', active);
            el.classList.toggle('is-disabled', disabled);
            el.disabled = disabled;
            el.setAttribute('aria-pressed', String(active));
            if (disabled) {
                el.title = aiKindNotes[kind] || 'Coming soon';
            } else {
                el.removeAttribute('title');
            }
        });

        document.querySelectorAll('[data-photo-kind]').forEach((el) => {
            const active =
                currentSection === 'photography' && el.dataset.photoKind === currentPhotoKind;
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-pressed', String(active));
        });
        document.querySelectorAll('[data-photo-chain]').forEach((el) => {
            const active =
                currentSection === 'photography' &&
                el.dataset.photoChain === currentPhotoChain;
            el.classList.toggle('is-active', active);
            el.setAttribute('aria-pressed', String(active));
        });

        const disabledSeries = disabledAiSeries();
        document.querySelectorAll('[data-ai-series]').forEach((el) => {
            const series = el.dataset.aiSeries;
            const disabled = disabledSeries.has(series);
            el.hidden = disabled;
            const active =
                currentSection === 'ai_art' &&
                isEvmAiKind() &&
                series === currentAiSeries &&
                !disabled;
            el.classList.toggle('is-active', active);
            el.classList.toggle('is-disabled', disabled);
            el.disabled = disabled;
            el.setAttribute('aria-pressed', String(active));
            if (disabled) {
                el.title = seriesNote(series);
            } else {
                el.removeAttribute('title');
            }
        });

        const seriesSelect = document.getElementById('ai-series-select');
        if (seriesSelect && !aiSeriesSubnav?.hidden) {
            if ([...seriesSelect.options].some((opt) => opt.value === currentAiSeries)) {
                seriesSelect.value = currentAiSeries;
            }
        }

        const comingSoon = config().ai_art?.edition_notes || {};
        document.querySelectorAll('[data-ai-edition]').forEach((el) => {
            const edition = el.dataset.aiEdition;
            const empty = !editionHasWorks(currentAiSeries, edition);
            const disabled = edition !== 'all' && empty;
            const active =
                currentSection === 'ai_art' &&
                isEvmAiKind() &&
                seriesHasEditions(currentAiSeries) &&
                edition === currentAiEdition &&
                !disabled;
            el.classList.toggle('is-active', active);
            el.classList.toggle('is-disabled', disabled);
            el.disabled = disabled;
            el.setAttribute('aria-pressed', String(active));
            if (disabled) {
                el.title =
                    comingSoon[edition] ||
                    `${editionLabel(edition)} edition — coming soon`;
            } else {
                el.removeAttribute('title');
            }
        });

        const editionSelect = document.getElementById('ai-edition-select');
        if (editionSelect && !aiEditionSubnav?.hidden) {
            if (
                [...editionSelect.options].some(
                    (opt) => opt.value === currentAiEdition && !opt.disabled,
                )
            ) {
                editionSelect.value = currentAiEdition;
            }
        }

        const disabledKinds = new Set(atelierCfg()?.disabled_kinds || ['editions']);
        document.querySelectorAll('[data-market-kind]').forEach((el) => {
            const kind = el.dataset.marketKind;
            const disabled = disabledKinds.has(kind);
            const active =
                currentSection === 'atelier' &&
                kind === currentMarketKind &&
                !disabled;
            el.classList.toggle('is-active', active);
            el.classList.toggle('is-disabled', disabled);
            el.disabled = disabled;
            el.setAttribute('aria-pressed', String(active));
            if (disabled) {
                el.title = atelierCfg()?.kind_notes?.[kind] || 'Not offered yet.';
            } else {
                el.removeAttribute('title');
            }
        });

        document.querySelectorAll('[data-market-chain]').forEach((el) => {
            const chain = el.dataset.marketChain;
            const disabled = marketChainDisabled(currentMarketKind, chain);
            const active =
                currentSection === 'atelier' &&
                chain === currentMarketChain &&
                !disabled;
            el.classList.toggle('is-active', active);
            el.classList.toggle('is-disabled', disabled);
            el.disabled = disabled;
            el.setAttribute('aria-pressed', String(active));
            if (disabled) {
                el.title = marketChainNote(currentMarketKind, chain);
            } else {
                el.removeAttribute('title');
            }
        });

        document.querySelectorAll('[data-market-art]').forEach((el) => {
            const art = el.dataset.marketArt;
            const empty = !artTypeHasWorks(
                currentMarketKind,
                currentMarketChain,
                art,
            );
            const disabled = empty;
            const active =
                currentSection === 'atelier' &&
                art === currentMarketArtType &&
                !disabled;
            el.classList.toggle('is-active', active);
            el.classList.toggle('is-disabled', disabled);
            el.disabled = disabled;
            el.setAttribute('aria-pressed', String(active));
            if (disabled) {
                el.title = marketArtTypeNote(art);
            } else {
                el.removeAttribute('title');
            }
        });
    }

    function filterNfts(allNfts) {
        const hiddenSeries = disabledAiSeries();
        const filtered = allNfts.filter((nft) => {
            const medium = nft.medium || 'ai_art';
            // Featured tab — multi-chain promo feed
            if (currentSection === 'featured') {
                return medium === 'featured_promo' || nft.featured_by_likes === true;
            }
            if (currentSection === 'shop') {
                return medium === 'shop';
            }

            if (currentSection === 'ai_art') {
                // Featured extras (not already in gallery.json) show in the collection.
                if (medium === 'shop') return false;
                if (medium === 'featured_promo') {
                    if (!nft.in_featured || nft.in_gallery) return false;
                    if (currentAiKind === 'xrpl') return (nft.chain || '') === 'xrpl';
                    if (currentAiKind === 'sui') return (nft.chain || '') === 'sui';
                    if (!isEvmAiKind()) return false;
                    const nftSeries = resolveAiSeries(nft);
                    if (!nftSeries || hiddenSeries.has(nftSeries)) return false;
                    if (currentAiSeries !== 'all' && nftSeries !== currentAiSeries) {
                        return false;
                    }
                    if (
                        seriesHasEditions(currentAiSeries) &&
                        currentAiEdition &&
                        currentAiEdition !== 'all'
                    ) {
                        return resolveAiEdition(nft) === currentAiEdition;
                    }
                    return true;
                }
                if (currentAiKind === 'xrpl') return medium === 'xrpl_ai';
                if (currentAiKind === 'sui') return medium === 'sui_ai';
                if (medium !== 'ai_art') return false;
                const nftSeries = resolveAiSeries(nft);
                if (nftSeries && hiddenSeries.has(nftSeries)) return false;
                if (isEvmAiKind() && currentAiSeries !== 'all') {
                    if (nftSeries !== currentAiSeries) return false;
                }
                if (
                    isEvmAiKind() &&
                    seriesHasEditions(currentAiSeries) &&
                    currentAiEdition &&
                    currentAiEdition !== 'all'
                ) {
                    return resolveAiEdition(nft) === currentAiEdition;
                }
                return true;
            }
            // keep promo / shop cards out of Photo / Atelier
            if (medium === 'featured_promo' || medium === 'shop') return false;
            if (currentSection === 'photography') {
                const isXrpl = nft.chain === 'xrpl';
                if (currentPhotoChain === 'xrpl') {
                    if (!isXrpl) return false;
                    if (medium !== 'photography') return false;
                    const kind = nft.photo_kind || 'photo';
                    return kind === currentPhotoKind;
                }
                if (isXrpl) return false;
                if (currentPhotoChain === 'avalanche') {
                    if (nft.chain !== 'avalanche') return false;
                    if (medium !== 'photography') return false;
                    const kind = nft.photo_kind || 'photo';
                    return kind === currentPhotoKind;
                }
                if (nft.chain === 'avalanche') return false;
                if (medium === 'objkt_auction') {
                    const kind = nft.photo_kind || 'photo';
                    return kind === currentPhotoKind;
                }
                if (medium !== 'photography') return false;
                const kind = nft.photo_kind || 'photo';
                return kind === currentPhotoKind;
            }
            if (currentSection === 'atelier') {
                const chainKey = nft.chain_key || nft.chain || 'base';
                if (chainKey !== currentMarketChain) return false;
                const saleKind = atelierSaleKind(nft);
                if (saleKind !== currentMarketKind) return false;
                const artType = resolveAtelierArtType(nft);
                if (currentMarketArtType && artType !== currentMarketArtType) {
                    return false;
                }
                if (currentMarketKind === 'auctions') {
                    return medium === 'manifold_auction';
                }
                if (currentMarketKind === 'editions') {
                    return medium === 'manifold_edition';
                }
                if (currentMarketKind === 'fixed_price') {
                    return medium === 'atelier_one';
                }
                return false;
            }
            return medium === currentSection;
        });

        if (
            currentSection === 'ai_art' &&
            isEvmAiKind() &&
            currentAiSeries === 'all'
        ) {
            return sortBySeriesOrder(filtered);
        }
        return filtered;
    }

    function getCurrentSection() {
        return currentSection;
    }

    function getAiKind() {
        return currentAiKind;
    }

    function getAiSeries() {
        return currentAiSeries;
    }

    function getAiEdition() {
        return currentAiEdition;
    }

    function getPhotoKind() {
        return currentPhotoKind;
    }

    function getPhotoChain() {
        return currentPhotoChain;
    }

    function getMarketKind() {
        return currentMarketKind;
    }

    function getMarketChain() {
        return currentMarketChain;
    }

    function getMarketArtType() {
        return currentMarketArtType;
    }

    /** @deprecated use getMarketChain */
    function getAuctionChain() {
        return currentMarketChain;
    }

    function isAtelierSection() {
        return currentSection === 'atelier';
    }

    /** @deprecated use isAtelierSection */
    function isStudioMarketSection() {
        return isAtelierSection();
    }

    function isAuctionsSection() {
        return isAtelierSection();
    }

    function isPhotoOther() {
        return currentSection === 'photography' && currentPhotoKind === 'other';
    }

    function getSectionMeta() {
        const base = config()[currentSection] || {};
        if (currentSection === 'ai_art') {
            const titles = base.explore_titles || {};
            let explore = titles[currentAiKind] || base.explore_title;
            if (isEvmAiKind()) {
                const seriesTitles = base.series_explore_titles || {};
                explore =
                    seriesTitles[currentAiSeries] ||
                    aiSeriesCatalog().series?.[currentAiSeries]?.label ||
                    explore;
                if (currentAiSeries !== 'all' && explore) {
                    explore = `Explore ${explore}`;
                }
                if (
                    seriesHasEditions(currentAiSeries) &&
                    currentAiEdition &&
                    currentAiEdition !== 'all'
                ) {
                    const ed = editionLabel(currentAiEdition);
                    if (ed && explore) explore = `${explore} · ${ed}`;
                }
            }
            return { ...base, explore_title: explore };
        }
        if (currentSection === 'atelier') {
            const titles = base.explore_titles || {};
            let explore = titles[currentMarketKind] || base.explore_title;
            const artTabs = base.art_type_subsections || [];
            const artLabel = artTabs.find((row) => row.id === currentMarketArtType)?.label;
            if (artLabel && explore) explore = `${explore} · ${artLabel}`;
            return { ...base, explore_title: explore };
        }
        if (currentSection === 'photography' && currentPhotoChain === 'xrpl') {
            const titles = base.explore_titles || {};
            return {
                ...base,
                explore_title:
                    titles.xrpl || 'Explore Photography & Artworks · XRPL',
            };
        }
        return base;
    }

    function emptyMessageForMarket() {
        const msgs = atelierCfg()?.empty_messages || {};
        const kindBlock = msgs[currentMarketKind];
        if (typeof kindBlock === 'string') return kindBlock;
        if (kindBlock && typeof kindBlock === 'object') {
            return (
                kindBlock[currentMarketChain] ||
                kindBlock.base ||
                'Nothing listed in this room.'
            );
        }
        return 'Nothing listed in this room.';
    }

    function emptyMessage() {
        if (currentSection === 'featured') {
            return (
                config().featured?.empty_message ||
                'No active promos right now — check back soon.'
            );
        }
        if (currentSection === 'shop') {
            return (
                config().shop?.empty_message ||
                'The studio shop is a skeleton — no live works in the price list yet.'
            );
        }
        if (currentSection === 'ai_art') {
            if (isEvmAiKind()) {
                if (
                    seriesHasEditions(currentAiSeries) &&
                    currentAiEdition &&
                    currentAiEdition !== 'all'
                ) {
                    const seriesLabel =
                        aiSeriesCatalog().series?.[currentAiSeries]?.label ||
                        currentAiSeries;
                    return `${seriesLabel} · ${editionLabel(currentAiEdition)} edition — coming soon.`;
                }
                const seriesMsgs = config().ai_art?.empty_messages_series || {};
                if (seriesMsgs[currentAiSeries]) return seriesMsgs[currentAiSeries];
            }
            const msgs = config().ai_art?.empty_messages || {};
            return msgs[currentAiKind] || 'No works in this section yet.';
        }
        if (currentSection === 'photography') {
            const msgs = config().photography?.empty_messages || {};
            if (currentPhotoChain === 'xrpl') {
                return (
                    msgs.xrpl ||
                    'XRPL photography and handmade works will appear here as they are released.'
                );
            }
            return msgs[currentPhotoKind] || 'No works in this section yet.';
        }
        if (currentSection === 'atelier') {
            return emptyMessageForMarket();
        }
        return 'No works in this section yet.';
    }

    function activateForNft(nft, { silent = false } = {}) {
        const medium = nft.medium || 'ai_art';
        const kind = nft.photo_kind || 'photo';

        if (medium === 'shop') {
            if (currentSection === 'shop') return;
            currentSection = 'shop';
        } else if (medium === 'featured_promo') {
            if (currentSection === 'featured') return;
            currentSection = 'featured';
        } else if (medium === 'xrpl_ai') {
            if (currentSection === 'ai_art' && currentAiKind === 'xrpl') return;
            currentSection = 'ai_art';
            currentAiKind = 'xrpl';
        } else if (medium === 'sui_ai') {
            if (currentSection === 'ai_art' && currentAiKind === 'sui') return;
            currentSection = 'ai_art';
            currentAiKind = 'sui';
        } else if (medium === 'ai_art') {
            const series = normalizeAiSeries(resolveAiSeries(nft) || defaultAiSeries());
            const edition = seriesHasEditions(series)
                ? normalizeAiEdition(resolveAiEdition(nft) || defaultAiEdition())
                : 'all';
            if (
                currentSection === 'ai_art' &&
                isEvmAiKind() &&
                currentAiSeries === series &&
                currentAiEdition === edition
            ) {
                return;
            }
            currentSection = 'ai_art';
            currentAiKind = 'evm';
            currentAiSeries = series;
            currentAiEdition = edition;
        } else if (medium === 'photography' || medium === 'objkt_auction') {
            const chain =
                nft.chain === 'xrpl' ? 'xrpl' : nft.chain === 'avalanche' ? 'avalanche' : 'tezos';
            if (
                currentSection === 'photography' &&
                kind === currentPhotoKind &&
                chain === currentPhotoChain
            ) {
                return;
            }
            currentSection = 'photography';
            currentPhotoKind = kind;
            currentPhotoChain = chain;
        } else if (medium === 'manifold_auction') {
            const chainKey = nft.chain_key || nft.chain || 'base';
            if (
                currentSection === 'atelier' &&
                currentMarketKind === 'auctions' &&
                chainKey === currentMarketChain
            ) {
                return;
            }
            currentSection = 'atelier';
            currentMarketKind = 'auctions';
            currentMarketChain = chainKey;
            currentMarketArtType = resolveAtelierArtType(nft);
        } else if (medium === 'manifold_edition') {
            const chainKey = nft.chain_key || nft.chain || 'base';
            currentSection = 'atelier';
            currentMarketKind = 'editions';
            currentMarketChain = chainKey;
            currentMarketArtType = resolveAtelierArtType(nft);
        } else if (medium === 'atelier_one') {
            const chainKey = nft.chain_key || nft.chain || 'avalanche';
            if (
                currentSection === 'atelier' &&
                currentMarketKind === 'fixed_price' &&
                chainKey === currentMarketChain &&
                currentMarketArtType === resolveAtelierArtType(nft)
            ) {
                return;
            }
            currentSection = 'atelier';
            currentMarketKind = 'fixed_price';
            currentMarketChain = chainKey;
            currentMarketArtType = resolveAtelierArtType(nft);
        } else {
            if (medium === currentSection) return;
            currentSection = medium;
        }

        syncNavUi();
        if (!silent) {
            writeUrl();
            emitSectionChange('full');
        }
    }

    return {
        init,
        filterNfts,
        getCurrentSection,
        getAiKind,
        getAiSeries,
        getAiEdition,
        isSeriesEnabled,
        isAiPlayGalleryEnabled,
        resolveAiSeries,
        resolveAiEdition,
        seriesHasEditions,
        noteLoadedNfts,
        sortBySeriesOrder,
        getPhotoKind,
        getPhotoChain,
        setAiSeries,
        setAiEdition,
        getMarketKind,
        getMarketChain,
        getMarketArtType,
        getAuctionChain,
        resolveAtelierArtType,
        noteLoadedAtelierWorks,
        isAtelierSection,
        isStudioMarketSection,
        isAuctionsSection,
        isPhotoOther,
        getSectionMeta,
        emptyMessage,
        activateForNft,
        setSection,
    };
})();