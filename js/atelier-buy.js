/**
 * The Atelier — buy a listed AtelierOne work with buy(uint256).
 * Pays the creator contract on Avalanche. The NFT moves in the same transaction.
 * Studio Shop is a different product and is not used here.
 */
const AtelierBuy = (() => {
    const CONTRACT = '0x2a13288007A2858a0dCE29d5DD934cCfB3ae2874';
    const BUY_SELECTOR = 'd96a094a';
    const PIECES_SELECTOR = '8f64be30';
    const RPC = 'https://api.avax.network/ext/bc/C/rpc';
    const CHAIN = {
        chainId: '0xa86a',
        chainIdDec: 43114,
        chainName: 'Avalanche C-Chain',
        nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
        rpcUrls: [RPC],
        blockExplorerUrls: ['https://snowtrace.io'],
        explorerTx: (hash) => `https://snowtrace.io/tx/${hash}`,
    };

    let modal;
    let current = null;
    let listing = null;
    let wcProvider = null;
    let wcProjectId = '';

    function padToken(tokenId) {
        const n = BigInt(String(tokenId));
        if (n < 1n) throw new Error('Bad token id');
        return n.toString(16).padStart(64, '0');
    }

    function encodeBuy(tokenId) {
        return `0x${BUY_SELECTOR}${padToken(tokenId)}`;
    }

    function encodePieces(tokenId) {
        return `0x${PIECES_SELECTOR}${padToken(tokenId)}`;
    }

    function word(hex, index) {
        const raw = String(hex || '').replace(/^0x/, '');
        return raw.slice(index * 64, index * 64 + 64);
    }

    function weiToAvax(wei) {
        const value = BigInt(wei);
        const whole = value / 10n ** 18n;
        let frac = (value % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '');
        return frac ? `${whole}.${frac}` : String(whole);
    }

    function shortAddress(addr) {
        if (!addr || addr.length < 14) return addr || '';
        return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
    }

    function copy(btn, value) {
        if (!btn || !value) return;
        const original = btn.textContent;
        navigator.clipboard
            .writeText(value)
            .then(() => {
                btn.textContent = 'Copied';
            })
            .catch(() => {
                btn.textContent = 'Copy failed';
            })
            .finally(() => {
                window.setTimeout(() => {
                    btn.textContent = original;
                }, 1600);
            });
    }

    async function rpc(method, params) {
        const res = await fetch(RPC, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        });
        const doc = await res.json();
        if (doc.error) {
            const err = new Error(doc.error.message || 'Avalanche RPC error');
            err.data = doc.error.data;
            throw err;
        }
        return doc.result;
    }

    async function readListing(tokenId) {
        const data = encodePieces(tokenId);
        const raw = await rpc('eth_call', [{ to: CONTRACT, data }, 'latest']);
        const listed = BigInt(`0x${word(raw, 0) || '0'}`) === 1n;
        const startsAt = Number(BigInt(`0x${word(raw, 5) || '0'}`));
        const endsAt = Number(BigInt(`0x${word(raw, 6) || '0'}`));
        const priceWei = BigInt(`0x${word(raw, 8) || '0'}`);
        const now = Math.floor(Date.now() / 1000);
        const live = listed && priceWei > 0n && startsAt > 0 && endsAt > now && now >= startsAt;
        return {
            listed,
            live,
            startsAt,
            endsAt,
            priceWei,
            priceAvax: priceWei > 0n ? weiToAvax(priceWei) : '',
        };
    }

    function getInjectedProvider() {
        const eth = window.ethereum;
        if (eth?.providers?.length) {
            return (
                eth.providers.find((p) => p.isAvalanche || p.isCore) ||
                eth.providers.find((p) => p.isMetaMask) ||
                eth.providers[0]
            );
        }
        if (eth) return eth;
        if (window.avalanche) return window.avalanche;
        return null;
    }

    async function ensureChain(provider) {
        const currentId = await provider.request({ method: 'eth_chainId' });
        if (String(currentId).toLowerCase() === CHAIN.chainId) return;
        try {
            await provider.request({
                method: 'wallet_switchEthereumChain',
                params: [{ chainId: CHAIN.chainId }],
            });
        } catch (err) {
            const missing = err?.code === 4902 || /unrecognized chain/i.test(String(err?.message || ''));
            if (!missing) throw err;
            await provider.request({
                method: 'wallet_addEthereumChain',
                params: [
                    {
                        chainId: CHAIN.chainId,
                        chainName: CHAIN.chainName,
                        nativeCurrency: CHAIN.nativeCurrency,
                        rpcUrls: CHAIN.rpcUrls,
                        blockExplorerUrls: CHAIN.blockExplorerUrls,
                    },
                ],
            });
        }
    }

    async function connectInjected() {
        const provider = getInjectedProvider();
        if (!provider) {
            throw new Error('No browser wallet found. Install Core or MetaMask, or use WalletConnect.');
        }
        const accounts = await provider.request({ method: 'eth_requestAccounts' });
        const from = accounts?.[0];
        if (!from) throw new Error('Wallet did not return an address.');
        return { provider, from };
    }

    async function loadWalletConnectProjectId() {
        if (wcProjectId) return wcProjectId;
        try {
            const res = await fetch('data/walletconnect.json', { cache: 'no-cache' });
            if (!res.ok) return '';
            const doc = await res.json();
            wcProjectId = String(doc.projectId || doc.project_id || '').trim();
        } catch {
            wcProjectId = '';
        }
        return wcProjectId;
    }

    async function connectWalletConnect() {
        const projectId = await loadWalletConnectProjectId();
        if (!projectId) {
            throw new Error('WalletConnect is not configured yet. Use Core or MetaMask in this browser.');
        }
        const { EthereumProvider } = await import(
            'https://esm.sh/@walletconnect/ethereum-provider@2.21.1'
        );
        if (!wcProvider) {
            wcProvider = await EthereumProvider.init({
                projectId,
                chains: [CHAIN.chainIdDec],
                showQrModal: true,
                metadata: {
                    name: 'Jack Beatnic Gallery',
                    description: 'The Atelier',
                    url: location.origin,
                    icons: [location.origin + '/assets/og-preview.jpg'],
                },
            });
        }
        await wcProvider.connect();
        const from = wcProvider.accounts?.[0];
        if (!from) throw new Error('WalletConnect did not return an address.');
        return { provider: wcProvider, from };
    }

    function setStatus(text, kind) {
        const el = modal?.querySelector('#atelier-modal-status');
        if (!el) return;
        if (!text) {
            el.hidden = true;
            el.textContent = '';
            el.removeAttribute('data-kind');
            return;
        }
        el.hidden = false;
        el.dataset.kind = kind || '';
        el.textContent = text;
    }

    function setBusy(busy, label) {
        const btn = modal?.querySelector('#atelier-pay-wallet');
        const wc = modal?.querySelector('#atelier-pay-wc');
        if (btn) {
            btn.disabled = busy || !listing?.live;
            if (label) btn.textContent = label;
            else if (!busy) btn.textContent = 'Pay with wallet';
        }
        if (wc) wc.disabled = busy || !listing?.live;
    }

    function setThumb(img, item) {
        if (!img) return;
        const fresh = img.cloneNode(false);
        fresh.removeAttribute('src');
        fresh.hidden = true;
        img.replaceWith(fresh);
        img = fresh;
        if (!item || typeof ImageProxy === 'undefined') return;
        try {
            const list = ImageProxy.displayCandidates(
                item.image_url, 'weserv', 160, 160, 'inside', item, 'thumb',
            );
            if (!list || !list.length) return;
            img.alt = item.name || '';
            img.onload = () => { img.hidden = false; };
            ImageProxy.bindFallback(img, list);
        } catch (_) {
            /* thumbnail is decorative */
        }
    }

    function catalogPrice(item) {
        const p = item?.current_price_avax;
        if (p == null || p === '') return '';
        return String(p);
    }

    async function fill(item) {
        current = item;
        listing = null;
        const name = item.name || 'Work';
        const tid = item.onchain_token_id ?? item.token_id;
        modal.querySelector('#atelier-modal-name').textContent = name;
        modal.querySelector('#atelier-modal-meta').textContent =
            `1/1 · Nature Stories · token #${tid} · Avalanche`;
        setThumb(modal.querySelector('#atelier-modal-thumb'), item);

        const priceEl = modal.querySelector('#atelier-modal-price');
        const banner = modal.querySelector('#atelier-modal-banner');
        const lead = modal.querySelector('#atelier-modal-lead');
        const fulfill = modal.querySelector('#atelier-modal-fulfill');
        const payBtn = modal.querySelector('#atelier-pay-wallet');
        const wcBtn = modal.querySelector('#atelier-pay-wc');

        priceEl.textContent = catalogPrice(item) ? `${catalogPrice(item)} AVAX` : '';
        banner.hidden = false;
        banner.classList.remove('shop-modal__banner--ok', 'is-closed');
        banner.textContent = 'Checking…';
        lead.textContent = 'Pay with your wallet. The NFT comes to that wallet.';
        fulfill.textContent = '';
        fulfill.hidden = true;
        payBtn.hidden = false;
        payBtn.disabled = true;
        wcBtn.hidden = true;
        setStatus('', '');

        try {
            listing = await readListing(tid);
            if (listing.priceAvax) priceEl.textContent = `${listing.priceAvax} AVAX`;
            if (listing.live) {
                banner.hidden = true;
                banner.classList.remove('shop-modal__banner--ok', 'is-closed');
                banner.textContent = '';
                payBtn.disabled = false;
                const projectId = await loadWalletConnectProjectId();
                wcBtn.hidden = !projectId;
            } else if (listing.listed && listing.endsAt && listing.endsAt <= Math.floor(Date.now() / 1000)) {
                banner.classList.add('is-closed');
                banner.textContent = 'This listing has ended.';
                payBtn.disabled = true;
            } else {
                banner.classList.add('is-closed');
                banner.textContent = 'Not available right now.';
                payBtn.disabled = true;
            }
        } catch (err) {
            banner.classList.add('is-closed');
            banner.textContent = err?.message || 'Could not read the listing.';
            payBtn.disabled = true;
        }
    }

    async function sendBuy({ walletConnect = false } = {}) {
        if (!current || !listing?.live) {
            throw new Error('This listing is not open.');
        }
        const tid = current.onchain_token_id ?? current.token_id;
        const fresh = await readListing(tid);
        listing = fresh;
        if (!fresh.live) throw new Error('This listing is no longer open.');
        const { provider, from } = walletConnect
            ? await connectWalletConnect()
            : await connectInjected();
        await ensureChain(provider);
        const raw = await provider.request({
            method: 'eth_sendTransaction',
            params: [{
                from,
                to: CONTRACT,
                value: `0x${fresh.priceWei.toString(16)}`,
                data: encodeBuy(tid),
            }],
        });
        const hash = typeof raw === 'string' && raw && !raw.startsWith('0x') ? `0x${raw}` : raw;
        return { hash, from };
    }

    async function handlePay(walletConnect) {
        if (!current) return;
        setBusy(true, walletConnect ? 'WalletConnect…' : 'Confirm in wallet…');
        setStatus(
            walletConnect
                ? 'Scan, then confirm.'
                : 'Confirm in your wallet.',
            'pending',
        );
        try {
            const { hash, from } = await sendBuy({ walletConnect });
            const statusEl = modal.querySelector('#atelier-modal-status');
            const okHash = /^0x[0-9a-fA-F]{64}$/.test(String(hash || ''));
            if (statusEl && okHash) {
                statusEl.hidden = false;
                statusEl.dataset.kind = 'ok';
                statusEl.replaceChildren();
                statusEl.appendChild(
                    document.createTextNode('Sent. The NFT comes to this wallet. '),
                );
                const a = document.createElement('a');
                a.href = CHAIN.explorerTx(hash);
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                a.textContent = 'View transaction';
                statusEl.appendChild(a);
            } else {
                setStatus('Sent. The NFT comes to this wallet.', 'ok');
            }
        } catch (err) {
            const msg = String(err?.message || '');
            if (err?.code === 4001 || /rejected/i.test(msg)) {
                setStatus('Cancelled in the wallet.', 'err');
            } else if (/BadTime/i.test(msg) || err?.data === '0xe12e68a4') {
                setStatus('This listing has ended.', 'err');
            } else {
                setStatus(msg || 'Wallet payment failed.', 'err');
            }
        } finally {
            setBusy(false);
        }
    }

    function show() {
        if (!modal) return;
        modal.hidden = false;
        document.body.classList.add('shop-open');
        modal.querySelector('.shop-modal__close')?.focus();
    }

    function hide() {
        if (!modal) return;
        modal.hidden = true;
        document.body.classList.remove('shop-open');
        current = null;
        listing = null;
    }

    function open(item) {
        if (!item || !modal) return;
        fill(item);
        show();
    }

    function init() {
        modal = document.getElementById('atelier-modal');
        if (!modal) return;
        modal.querySelector('.shop-modal__close')?.addEventListener('click', hide);
        modal.querySelector('.shop-modal__backdrop')?.addEventListener('click', hide);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !modal.hidden) hide();
        });
        modal.querySelector('#atelier-pay-wallet')?.addEventListener('click', (e) => {
            e.preventDefault();
            handlePay(false);
        });
        modal.querySelector('#atelier-pay-wc')?.addEventListener('click', (e) => {
            e.preventDefault();
            handlePay(true);
        });
        modal.querySelector('#atelier-copy-price')?.addEventListener('click', () => {
            const priceEl = modal.querySelector('#atelier-modal-price');
            const raw = String(priceEl?.textContent || '').replace(/\s*AVAX\s*$/i, '').trim();
            if (raw) copy(modal.querySelector('#atelier-copy-price'), raw);
        });
        loadWalletConnectProjectId();
    }

    return { init, open, hide, readListing };
})();
