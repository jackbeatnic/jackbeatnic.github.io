/**
 * Gallery filters — category, colour palettes, vibe, search (data from gallery.json)
 */
const GalleryFilters = (() => {
    const activeVibes = new Set();
    const activeColorFamilies = new Set();
    const activeMarks = new Set();
    let searchQuery = '';
    let listedOnly = false;
    let lastFilterNfts = [];

    const MARK_FLAGS = {
        os: (nft) => nft.on_os === true,
        shop: (nft) => nft.in_shop === true,
        featured: (nft) => nft.in_featured === true,
    };

    /** Series/chain labels — not artistic mood filters */
    const META_VIBE_TAGS = new Set([
        'ai play',
        'ai art',
        'nature jam',
        'nature stories',
        'flower stories',
        'based ai',
        'polygon',
        'avalanche',
        'base',
        'sui',
        'xrpl',
        'xrp cafe',
        'tradeport',
        'launchpad',
        'experimental',
        'opensea',
        'photography',
        'photo',
    ]);

    function isListedNft(nft) {
        if (nft.medium === 'manifold_auction') {
            return nft.current_bid_eth != null || nft.reserve_eth != null;
        }
        if (nft.medium === 'objkt_auction') {
            return (
                nft.current_bid_xtz != null ||
                nft.reserve_xtz != null ||
                nft.dutch_start_xtz != null
            );
        }
        if (nft.listing_status === 'For Sale') return true;
        if (nft.salvor_price_avax != null || nft.opensea_price_avax != null) return true;
        if (nft.opensea_price_eth != null) return true;
        if (nft.current_price_sui != null) return true;
        return Object.keys(nft).some(
            (key) =>
                key.startsWith('current_price_') &&
                nft[key] != null &&
                nft[key] !== '',
        );
    }

    function setupCategory(nfts) {
        const select = document.getElementById('category-filter');
        if (!select) return;

        select.innerHTML = '<option value="">All categories</option>';

        const categories = [
            ...new Set(nfts.map((n) => n.ai?.category).filter(Boolean)),
        ].sort();

        categories.forEach((category) => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent =
                category.charAt(0).toUpperCase() + category.slice(1);
            select.appendChild(option);
        });
    }

    function filtersContext() {
        return {
            section: GallerySections.getCurrentSection(),
            aiKind: GallerySections.getAiKind(),
            aiSeries: GallerySections.getAiSeries(),
            aiEdition:
                typeof GallerySections.getAiEdition === 'function'
                    ? GallerySections.getAiEdition()
                    : 'all',
        };
    }

    function nftsWithColorFamilies(nfts) {
        return (nfts || []).filter((nft) => GalleryColorGroups.familiesForNft(nft).length > 0);
    }

    function paletteSupported(nfts, ctx = filtersContext()) {
        if (ctx.section !== 'ai_art') return false;
        const list = nfts || [];
        if (!list.length) return false;
        const withColors = nftsWithColorFamilies(list);
        if (!withColors.length) return false;
        return (
            withColors.length === list.length ||
            withColors.length / list.length >= 0.5
        );
    }

    function countVibeTags(nfts) {
        const counts = new Map();
        (nfts || []).forEach((nft) => {
            const seen = new Set();
            (nft.ai?.vibe_tags || []).forEach((tag) => {
                const key = String(tag).toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    counts.set(key, (counts.get(key) || 0) + 1);
                }
            });
        });
        return counts;
    }

    function isMetaVibeTag(tag) {
        return META_VIBE_TAGS.has(String(tag).toLowerCase());
    }

    function discriminativeMoodTagKeys(nfts) {
        const list = nfts || [];
        const total = list.length;
        if (!total) return new Set();
        const counts = countVibeTags(list);
        return new Set(
            [...counts.entries()]
                .filter(([tag, count]) => !isMetaVibeTag(tag) && count > 0 && count < total)
                .map(([tag]) => tag),
        );
    }

    function photographyMoodTagKeys(nfts) {
        const counts = countVibeTags(nfts);
        return new Set(
            [...counts.entries()]
                .filter(([tag, count]) => !isMetaVibeTag(tag) && count > 0)
                .map(([tag]) => tag),
        );
    }

    function isEvmOpenSeaContext(ctx = filtersContext()) {
        if (ctx.section !== 'ai_art') return false;
        // XRPL / Sui: no real mood pipeline (was fixed mood_score 6/10 etc.)
        if (ctx.aiKind === 'xrpl' || ctx.aiKind === 'sui') return false;
        // EVM tab (legacy URL may still send ai=opensea)
        const kind = String(ctx.aiKind || 'evm').toLowerCase();
        return kind === 'evm' || kind === 'opensea' || kind === '';
    }

    /** Series with Grok/AI vibe analysis (not catalog-only meta tags). */
    const MOOD_SERIES = new Set([
        'nature_stories',
        'flower_stories',
        // later: nature_jam / based_ai / jb_ai_play once real vibe_tags exist
    ]);

    /**
     * Mood (vibe_tags) — only where we have real analysis.
     * Hidden: XRPL, Sui, photography/OBJKT, and EVM series with only meta tags.
     * Shown: Nature Stories (and later Flower Stories etc.).
     */
    function moodSupported(nfts, ctx = filtersContext()) {
        const list = nfts || [];
        if (!list.length) return false;
        if (ctx.section === 'photography') return false;
        if (!isEvmOpenSeaContext(ctx)) return false;

        // Prefer series allow-list when set; still fall back to tag coverage.
        const series = ctx.aiSeries || '';
        if (series && series !== 'all' && MOOD_SERIES.has(series)) {
            return photographyMoodTagKeys(list).size > 0;
        }

        // Single EVM series: all non-meta tags. "All": only discriminative.
        const tagKeys =
            series && series !== 'all'
                ? photographyMoodTagKeys(list)
                : discriminativeMoodTagKeys(list);
        if (!tagKeys.size) return false;
        const withMood = list.filter((nft) =>
            (nft.ai?.vibe_tags || []).some((tag) => tagKeys.has(String(tag).toLowerCase())),
        );
        // Lower bar (20%) so mixed loads / partial metadata still show Mood
        return withMood.length / list.length >= 0.2;
    }

    function collectMoodTags(nfts, ctx = filtersContext()) {
        if (ctx.section === 'photography' || !isEvmOpenSeaContext(ctx)) return [];
        const series = ctx.aiSeries || '';
        const tagKeys =
            series && series !== 'all'
                ? photographyMoodTagKeys(nfts)
                : discriminativeMoodTagKeys(nfts);
        if (!tagKeys.size) return [];
        const display = new Map();
        (nfts || []).forEach((nft) => {
            (nft.ai?.vibe_tags || []).forEach((tag) => {
                const key = String(tag).toLowerCase();
                if (tagKeys.has(key) && !display.has(key)) display.set(key, tag);
            });
        });
        return [...display.values()].sort((a, b) => a.localeCompare(b));
    }

    function setupLibraryMarks(nfts) {
        const has = { os: false, shop: false, featured: false };
        (nfts || []).forEach((nft) => {
            if (MARK_FLAGS.os(nft)) has.os = true;
            if (MARK_FLAGS.shop(nft)) has.shop = true;
            if (MARK_FLAGS.featured(nft)) has.featured = true;
        });
        ['os', 'shop', 'featured'].forEach((mark) => {
            const btn = document.getElementById(`filter-${mark}`);
            if (!btn) return;
            const show = has[mark];
            btn.hidden = !show;
            if (!show && activeMarks.has(mark)) {
                activeMarks.delete(mark);
                btn.classList.remove('is-active');
                btn.setAttribute('aria-pressed', 'false');
            }
        });
    }

    function setupColors(nfts) {
        const container = document.getElementById('color-filters');
        if (!container) return;
        container.innerHTML = '';

        const families = GalleryColorGroups.familiesPresent(nfts);
        families.forEach((family) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'color-filter color-filter--group';
            btn.dataset.colorFamily = family.id;
            btn.title = family.label;
            btn.setAttribute('aria-label', family.label);
            btn.style.setProperty('--swatch', family.swatch);
            btn.addEventListener('click', () => toggleColorFamily(family.id, btn));
            container.appendChild(btn);
        });
    }

    function shouldShowFiltersHint(nfts, ctx = filtersContext()) {
        if (ctx.section !== 'ai_art' || ctx.aiKind !== 'evm') return false;
        if (ctx.aiSeries !== 'all') return false;
        const list = nfts || [];
        const withColors = nftsWithColorFamilies(list);
        const moodTags = discriminativeMoodTagKeys(list);
        return withColors.length > 0 || moodTags.size > 0;
    }

    function syncSeriesScopedFilters(nfts = lastFilterNfts) {
        const ctx = filtersContext();
        let showPalette = false;
        let showMood = false;
        try {
            showPalette = paletteSupported(nfts, ctx);
            showMood = moodSupported(nfts, ctx);
        } catch (err) {
            console.warn('GalleryFilters visibility:', err);
            // Fail open for EVM Nature Stories-style views so Mood/Palette are not stuck hidden
            showMood =
                isEvmOpenSeaContext(ctx) &&
                (nfts || []).some((n) => (n.ai?.vibe_tags || []).some((t) => !isMetaVibeTag(t)));
            showPalette =
                ctx.section === 'ai_art' &&
                (nfts || []).some((n) => (n.ai?.dominant_colors || []).length > 0);
        }
        const paletteRow =
            document.getElementById('filters-row-palette') ||
            document.getElementById('color-filters')?.closest('.filters-row');
        const moodRow =
            document.getElementById('filters-row-mood') ||
            document.getElementById('vibe-filters')?.closest('.filters-row');
        if (paletteRow) {
            paletteRow.hidden = !showPalette;
        }
        if (moodRow) {
            moodRow.hidden = !showMood;
        }

        const panel = document.getElementById('explore');
        let note = document.getElementById('filters-series-note');
        if (!note && panel) {
            note = document.createElement('p');
            note.id = 'filters-series-note';
            note.className = 'filters-panel__hint';
            const head = panel.querySelector('.filters-panel__head');
            head?.insertAdjacentElement('afterend', note);
        }
        if (note) {
            const showHint = shouldShowFiltersHint(nfts, ctx);
            note.hidden = !showHint;
            note.textContent =
                'Palette and mood filters work per EVM series (e.g. Nature Stories). Pick a series above.';
        }
    }

    function clearUnsupportedFilters(nfts, ctx = filtersContext()) {
        const showPalette = paletteSupported(nfts, ctx);
        const showMood = moodSupported(nfts, ctx);
        if (!showPalette) {
            activeColorFamilies.clear();
            document.querySelectorAll('.color-filter.is-active').forEach((el) => {
                el.classList.remove('is-active');
            });
        }
        if (!showMood) {
            activeVibes.clear();
            document.querySelectorAll('.vibe-filter.is-active').forEach((el) => {
                el.classList.remove('is-active');
            });
        }
    }

    function clearColorMoodFilters({ dispatch = true } = {}) {
        activeVibes.clear();
        activeColorFamilies.clear();
        document.querySelectorAll('.color-filter.is-active, .vibe-filter.is-active').forEach((el) => {
            el.classList.remove('is-active');
        });
        if (dispatch) dispatchChange();
    }

    function setupVibes(nfts) {
        const container = document.getElementById('vibe-filters');
        if (!container) return;
        container.innerHTML = '';

        collectMoodTags(nfts, filtersContext()).forEach((tag) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'filter-tag vibe-filter';
            btn.textContent = tag;
            btn.dataset.tag = tag;
            btn.addEventListener('click', () => toggleVibe(tag, btn));
            container.appendChild(btn);
        });
        syncMoodToggle();
    }

    function syncMoodToggle() {
        const container = document.getElementById('vibe-filters');
        const toggle = document.getElementById('mood-toggle');
        if (!container || !toggle) return;
        const many = container.children.length > 18;
        toggle.hidden = !many;
        if (!many) {
            container.classList.remove('is-collapsed');
            toggle.setAttribute('aria-expanded', 'true');
            toggle.textContent = 'Show moods';
            return;
        }
        if (!toggle.dataset.bound) {
            toggle.dataset.bound = '1';
            toggle.addEventListener('click', () => {
                const open = toggle.getAttribute('aria-expanded') === 'true';
                toggle.setAttribute('aria-expanded', String(!open));
                container.classList.toggle('is-collapsed', open);
                toggle.textContent = open ? 'Show moods' : 'Hide moods';
            });
        }
        if (toggle.getAttribute('aria-expanded') !== 'true') {
            container.classList.add('is-collapsed');
            toggle.textContent = 'Show moods';
        }
    }

    function toggleColorFamily(familyId, btn) {
        if (activeColorFamilies.has(familyId)) {
            activeColorFamilies.delete(familyId);
            btn.classList.remove('is-active');
        } else {
            activeColorFamilies.add(familyId);
            btn.classList.add('is-active');
        }
        dispatchChange();
    }

    function toggleVibe(tag, btn) {
        if (activeVibes.has(tag)) {
            activeVibes.delete(tag);
            btn.classList.remove('is-active');
        } else {
            activeVibes.add(tag);
            btn.classList.add('is-active');
        }
        dispatchChange();
    }

    function dispatchChange() {
        document.dispatchEvent(new CustomEvent('gallery:filter'));
    }

    function apply(nfts) {
        const category = document.getElementById('category-filter')?.value || '';
        const q = searchQuery.trim().toLowerCase();

        return nfts.filter((nft) => {
            if (category && nft.ai?.category !== category) return false;

            if (activeColorFamilies.size > 0) {
                if (!GalleryColorGroups.nftMatchesFamilies(nft, activeColorFamilies)) {
                    return false;
                }
            }

            if (activeVibes.size > 0) {
                const vibes = nft.ai?.vibe_tags || [];
                const match = [...activeVibes].every((t) => vibes.includes(t));
                if (!match) return false;
            }

            if (listedOnly && !isListedNft(nft)) return false;

            if (activeMarks.size > 0) {
                const ok = [...activeMarks].every((mark) => {
                    const test = MARK_FLAGS[mark];
                    return test ? test(nft) : false;
                });
                if (!ok) return false;
            }

            if (q) {
                const haystack = [
                    nft.name,
                    nft.ai_series,
                    nft.edition_label,
                    nft.chain,
                    nft.collection_id,
                    nft.collection_name,
                    nft.token_id != null ? String(nft.token_id) : '',
                    nft.edition_label ? `${nft.edition_label} edition` : '',
                    (typeof GalleryCaptions !== 'undefined' && GalleryCaptions.text(nft)) ||
                        nft.ai?.description,
                    nft.ai?.category,
                    nft.on_os ? 'os opensea' : '',
                    nft.in_shop ? 'shop studio' : '',
                    nft.in_featured ? 'featured promo' : '',
                    ...(nft.ai?.vibe_tags || []),
                    ...(nft.ai?.keywords || []),
                    ...(nft.ai?.dominant_colors || []),
                    ...GalleryColorGroups.searchTokensForNft(nft),
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) return false;
            }

            return true;
        });
    }

    function reset() {
        const select = document.getElementById('category-filter');
        if (select) select.value = '';
        searchQuery = '';
        const search = document.getElementById('search-filter');
        if (search) search.value = '';

        activeVibes.clear();
        activeColorFamilies.clear();
        GalleryLikes.setSavedOnly(false);

        document.querySelectorAll('.color-filter.is-active, .vibe-filter.is-active').forEach((el) => {
            el.classList.remove('is-active');
        });
        const savedBtn = document.getElementById('filter-saved');
        if (savedBtn) {
            savedBtn.classList.remove('is-active');
            savedBtn.setAttribute('aria-pressed', 'false');
        }
        listedOnly = false;
        const listedBtn = document.getElementById('filter-listed');
        if (listedBtn) listedBtn.classList.remove('is-active');
        activeMarks.clear();
        document.querySelectorAll('.library-mark.is-active').forEach((el) => {
            el.classList.remove('is-active');
            el.setAttribute('aria-pressed', 'false');
        });

        dispatchChange();
    }

    function bind() {
        document.getElementById('category-filter')?.addEventListener('change', dispatchChange);
        document.getElementById('search-filter')?.addEventListener('input', (e) => {
            searchQuery = e.target.value;
            dispatchChange();
        });
        document.getElementById('reset-filters')?.addEventListener('click', reset);
        document.getElementById('filter-listed')?.addEventListener('click', (e) => { /* Listed filter removed */ if (true) return;
            const btn = e.currentTarget;
            listedOnly = !listedOnly;
            btn.classList.toggle('is-active', listedOnly);
            dispatchChange();
        });
        ['os', 'shop', 'featured'].forEach((mark) => {
            document.getElementById(`filter-${mark}`)?.addEventListener('click', (e) => {
                const btn = e.currentTarget;
                if (activeMarks.has(mark)) {
                    activeMarks.delete(mark);
                    btn.classList.remove('is-active');
                    btn.setAttribute('aria-pressed', 'false');
                } else {
                    activeMarks.add(mark);
                    btn.classList.add('is-active');
                    btn.setAttribute('aria-pressed', 'true');
                }
                dispatchChange();
            });
        });
        document.getElementById('filter-saved')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const btn = e.currentTarget;
            const on = !GalleryLikes.getSavedOnly();
            GalleryLikes.setSavedOnly(on);
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            // Keep viewport on Explore — empty Saved list used to collapse the
            // grid and scroll the About/Marketplaces block into view.
            document.getElementById('explore')?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
            });
        });
    }

    function clearState() {
        const select = document.getElementById('category-filter');
        if (select) select.value = '';
        searchQuery = '';
        const search = document.getElementById('search-filter');
        if (search) search.value = '';
        activeVibes.clear();
        activeColorFamilies.clear();
        GalleryLikes.setSavedOnly(false);
        document.querySelectorAll('.color-filter.is-active, .vibe-filter.is-active').forEach((el) => {
            el.classList.remove('is-active');
        });
        const savedBtn = document.getElementById('filter-saved');
        if (savedBtn) {
            savedBtn.classList.remove('is-active');
            savedBtn.setAttribute('aria-pressed', 'false');
        }
        listedOnly = false;
        const listedBtn = document.getElementById('filter-listed');
        if (listedBtn) listedBtn.classList.remove('is-active');
        activeMarks.clear();
        document.querySelectorAll('.library-mark.is-active').forEach((el) => {
            el.classList.remove('is-active');
            el.setAttribute('aria-pressed', 'false');
        });
    }

    function init(nfts, { rebind = false } = {}) {
        lastFilterNfts = nfts;
        clearUnsupportedFilters(nfts);
        setupCategory(nfts);
        setupColors(nfts);
        setupLibraryMarks(nfts);
        setupVibes(nfts);
        syncSeriesScopedFilters(nfts);
        if (rebind) bind();
    }

    function updateSources(nfts) {
        lastFilterNfts = nfts;
        clearUnsupportedFilters(nfts);
        setupCategory(nfts);
        setupColors(nfts);
        setupLibraryMarks(nfts);
        setupVibes(nfts);
        syncSeriesScopedFilters(nfts);
    }

    function reinit(nfts) {
        clearState();
        init(nfts);
        syncSeriesScopedFilters();
    }

    let bound = false;
    function bindOnce() {
        if (bound) return;
        bound = true;
        bind();
    }

    function getListedOnly() {
        return listedOnly;
    }

    return {
        init,
        reinit,
        updateSources,
        apply,
        reset,
        bindOnce,
        getListedOnly,
        isListedNft,
    };
})();