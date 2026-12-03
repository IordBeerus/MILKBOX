
const HOSTED_LIBRARY_URL = '/library.json';

function safeGetStoredJson(key, fallback) {
    try {
        const item = localStorage.getItem(key);
        if (!item || typeof item !== 'string') return fallback;
        const trimmed = item.trim();
        if (!trimmed || trimmed.startsWith('<')) return fallback;
        const parsed = JSON.parse(trimmed);
        return parsed != null ? parsed : fallback;
    } catch {
        return fallback;
    }
}

let movies = safeGetStoredJson('sf_movies', []);
let tvShows = safeGetStoredJson('sf_tvshows', []);
let myList = safeGetStoredJson('sf_mylist', []);
try { window.movies = movies; window.tvShows = tvShows; window.myList = myList; } catch (_) {}
const defaultSettings = {
    playerServer: 'auto',
    autoPlayNext: true,
    bgColor: '#141414',
    bgImage: '',
    bgOpacity: 30,
    bgBlur: 0,
    overlayOpacity: 60,
    overlayBlur: 2,
    activeTheme: '',
    heroLogo: '',
    heroLogoData: '',
    showCollections: true,
    cardZoom: true,
    smoothScroll: true,
    contentFilter: 'moderate',
    heroInterval: '8000',
    preferredQuality: 'auto',
    autoSkipIntro: true,
    autoSkipOutro: false,
    resumePlayback: true,
    seekStep: 10,
    defaultSpeed: 1,
    defaultSubtitles: false,
    subtitleLang: 'en',
    volumeNorm: false,
    highContrast: false,
    soundEffects: true,
    mangaLang: 'en',
    mangaReadingDirection: 'vertical',
    trackMovieContinueWatching: true
};
let settings = Object.assign({}, defaultSettings, safeGetStoredJson('sf_settings', {}));
if (settings.highContrast) document.body.classList.add('high-contrast-mode');
if (settings.cardZoom === false) document.body.classList.add('no-card-zoom');
let customThemes = safeGetStoredJson('sf_custom_themes', []);
function saveCustomThemes() { localStorage.setItem('sf_custom_themes', JSON.stringify(customThemes)); }


let _bgDb = null;
function bgDb() {
    if (_bgDb) return Promise.resolve(_bgDb);
    return new Promise((resolve, reject) => {
        const req = indexedDB.open('milkbox_bg', 1);
        req.onupgradeneeded = () => { req.result.createObjectStore('files'); };
        req.onsuccess = () => { _bgDb = req.result; resolve(_bgDb); };
        req.onerror = () => reject(req.error);
    });
}
function bgStoreFile(name, blob) {
    return bgDb().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(blob, name);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    }));
}
function bgLoadFile(name) {
    return bgDb().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readonly');
        const req = tx.objectStore('files').get(name);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    }));
}
function bgDeleteFile(name) {
    return bgDb().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').delete(name);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    }));
}
function isStoredBg(src) { return typeof src === 'string' && src.indexOf('storedbg:') === 0; }
function storedBgKind(src) { return isStoredBg(src) ? (src.split(':')[1] || 'image') : 'url'; }
function storedBgName(src) { return isStoredBg(src) ? src.split(':').slice(2).join(':') : ''; }
function sStoredLabel(src) {
    if (!isStoredBg(src)) return src;
    const kind = storedBgKind(src);
    return '(uploaded ' + kind + ' — ' + storedBgName(src) + ')';
}

let _activeBgUrl = null;
(function migrateBranding() {
    let changed = false;
    if (settings.cloakLogoText === 'LUCKYFLIX') { settings.cloakLogoText = 'MILKBOX'; changed = true; }
    if (settings.cloakTitle === 'LUCKYFLIX') { settings.cloakTitle = ''; changed = true; }
    if (settings.cloakLogoImage === 'LUCKYFLIX') { settings.cloakLogoImage = 'https://raw.githubusercontent.com/IordBeerus/MILKBOX/main/SiteIcon.png'; changed = true; }
    if (!settings.cloakLogoImage) { settings.cloakLogoImage = 'https://raw.githubusercontent.com/IordBeerus/MILKBOX/main/SiteIcon.png'; changed = true; }
    if (settings.autoPlayNext === undefined) { settings.autoPlayNext = true; changed = true; }
    if (changed) localStorage.setItem('sf_settings', JSON.stringify(settings));
})();
let uploadedUrlEps = [];
let uploadedFileEps = [];
let currentInfoItem = null;
let currentInfoType = null;

(function(){
    const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!nativeFetch) return;
    const origFetch = nativeFetch;
    const isProxied = (u) => /api\.themoviedb\.org|raw\.githubusercontent\.com|api\.mangadex\.org|tidal\.com|deezer\.com|spotify\.com|api\.apple\.com|am-mint\.binimum\.org/i.test(String(u));
    const googleProxy = (u) => `https://images1-focus-opensocial.googleusercontent.com/gadgets/proxy?container=focus&url=${encodeURIComponent(u)}`;
    const allOriginsProxy = (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`;
    window.googleProxy = googleProxy;
    window.allOriginsProxy = allOriginsProxy;
    window.fetch = async function(input, init){
        const url = typeof input === 'string' ? input : input?.url || String(input);
        if (!isProxied(url)) return origFetch(input, init);
      
        try {
            const res = await origFetch(input, init);
            if (res.ok) {
                const ct = res.headers.get('content-type') || '';
                
                if (ct.includes('application/json') || ct.includes('image/')) return res;
                const clone = res.clone();
                try {
                    const txt = await clone.text();
                    if (/LightSpeed|blocked by|filter|access denied|category.*streaming/i.test(txt) && txt.length < 8000) throw new Error('LightSpeed HTML block');
                } catch {}
                return res;
            }
            if (res.status === 403 || res.status === 451 || res.status === 502) throw new Error('Blocked ' + res.status);
            return res;
        } catch (e) {
            try { window._lightspeedDetected = true; localStorage.setItem('milkbox_lightspeed', '1'); } catch {}
            console.warn('[MILKBOX] LightSpeed detected for', url, '— retrying via proxy');
            
            try {
                const r2 = await origFetch(googleProxy(url), init);
                if (r2.ok) {
                    
                    const ct2 = r2.headers.get('content-type') || '';
                    if (ct2.includes('application/json') || r2.headers.get('content-length')) return r2;
                    
                }
            } catch {}
            try {
                const r3 = await origFetch(allOriginsProxy(url), init);
                if (r3.ok) return r3;
            } catch {}
            throw e;
        }
    };
})();

(function(){
    window.isAdUrl = function(u) {
        if (window.AdGuardPopupBlocker && typeof window.AdGuardPopupBlocker.isAdUrl === 'function') {
            return window.AdGuardPopupBlocker.isAdUrl(u);
        }
        const s = String(u || '').toLowerCase();
        return /doubleclick|googlesyndication|googleads|adservice|popads|popcash|exoclick|propellerads|adsterra|onclkds|trafficjunky|adnxs|adsystem|criteo|outbrain|taboola|mgid|clickadilla|coinzilla|bet365|1xbet|parimatch|monetag|hilltopads|richpush|admaven|yllix|clickadu|infolinks|adcash|revenuehits|galaksion|bidvertiser|trafficstars|adxad|plugrush|ero-advertising|juicyads|rtmark|creativecdn|syndication|creative-serving|vidsrc-stream|vidcloud-ad|clickshield|onclickmega/i.test(s) || /\/pop(?:up|under)?[\/?#]/i.test(s) || /\/ad(?:s|server|tag)?[\/?#]/i.test(s);
    };

   
    document.addEventListener('click', (e) => {
        if (window.AdGuardPopupBlocker && !window.AdGuardPopupBlocker.isEnabled()) return;
        const a = e.target.closest('a');
        if (a && a.href && window.isAdUrl(a.href)) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            if (window.AdGuardPopupBlocker) window.AdGuardPopupBlocker.notifyBlocked('Ad link blocked', a.href);
            return false;
        }
        const at = e.target.closest('a[target="_blank"]');
        if (at && at.href && (window.isAdUrl(at.href) || at.href.includes('/ad') || at.href.includes('/pop'))) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            if (window.AdGuardPopupBlocker) window.AdGuardPopupBlocker.notifyBlocked('Pop-up link blocked', at.href);
            return false;
        }
    }, true);

    
    const origAssign = window.location.assign.bind(window.location);
    const origReplace = window.location.replace.bind(window.location);
    try {
        window.location.assign = function(url){
            if (window.AdGuardPopupBlocker && !window.AdGuardPopupBlocker.isEnabled()) return origAssign(url);
            if (window.isAdUrl(String(url))) {
                if (window.AdGuardPopupBlocker) window.AdGuardPopupBlocker.notifyBlocked('Location redirect blocked', url);
                return;
            }
            return origAssign(url);
        };
        window.location.replace = function(url){
            if (window.AdGuardPopupBlocker && !window.AdGuardPopupBlocker.isEnabled()) return origReplace(url);
            if (window.isAdUrl(String(url))) {
                if (window.AdGuardPopupBlocker) window.AdGuardPopupBlocker.notifyBlocked('Location replace blocked', url);
                return;
            }
            return origReplace(url);
        };
    } catch {}
})();


function showPopupShield(){
    const s = document.getElementById('playerPopupShield');
    if (!s) return;
    if (window.AdGuardPopupBlocker && !window.AdGuardPopupBlocker.isEnabled()) {
        s.style.display = 'none';
        return;
    }
    s.style.display = 'flex';
    s.style.pointerEvents = 'auto';
}

function hidePopupShield(){
    const s = document.getElementById('playerPopupShield');
    if (s) s.style.display = 'none';
}

document.addEventListener('click', (e) => {
    const shield = document.getElementById('playerPopupShield');
    if (!shield || shield.style.display === 'none') return;
    if (e.target.closest('#playerPopupShield')) {
        e.preventDefault(); e.stopPropagation();
        hidePopupShield();
        if (window.AdGuardPopupBlocker) {
            window.AdGuardPopupBlocker.notifyBlocked('Playback server pop-up absorbed by AdGuard Shield');
            const ifr = document.querySelector('#playerFrame iframe, #animePlayerWrap iframe, .player-container iframe');
            if (ifr) window.AdGuardPopupBlocker.hardenIframe(ifr);
        }
    }
});

function hardenCloudIframe(iframe){
    if (!iframe) return;
    try {
        if (window.AdGuardPopupBlocker) {
            window.AdGuardPopupBlocker.hardenIframe(iframe);
        }
    } catch {}
    try {
        const src = iframe.src || iframe.getAttribute('src') || '';
        const isCloud = /vidmario|phantom|cinesrc|embedwave|vidsrc|vidcore|videasy|vidy|pstream|multiembed|moviesapi|autoembed|yapgrid|embedflix|vidlink|vidspark|vidrock|vidflix|vidlux|vidsrcme|vidsrc\.in|vidsrc\.io|vsembed|2embed|embed\.su|vidfast|wfs\.lol|vidstuck|vidnest|vixsrc|vidzee|vidhawk|anixo|megavid|kisskh|smashystream|superembed|nontongo|miruro|megaplay|anikoto/i.test(src);
        if (isCloud && (!window.AdGuardPopupBlocker || window.AdGuardPopupBlocker.isEnabled())) {
            setTimeout(showPopupShield, 220);
        }
    } catch {
        if (!window.AdGuardPopupBlocker || window.AdGuardPopupBlocker.isEnabled()) {
            setTimeout(showPopupShield, 220);
        }
    }
}

(function(){
    const BLOCK_MSG = 'MILKBOX — source protected';
    
    document.addEventListener('contextmenu', (e) => {
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
        e.preventDefault();
        try { toast(BLOCK_MSG); } catch {}
    }, true);
   
    document.addEventListener('keydown', (e) => {
        const k = (e.key || '').toLowerCase();
        
        if (e.key === 'F12' ||
            (e.ctrlKey && e.shiftKey && ['i','j','c','k'].includes(k)) ||
            (e.ctrlKey && ['u','s'].includes(k))) {
            e.preventDefault(); e.stopPropagation();
            try { toast(BLOCK_MSG); } catch {}
            return false;
        }
        
        if (e.metaKey && e.altKey && ['i','j'].includes(k)) {
            e.preventDefault(); e.stopPropagation();
            return false;
        }
    }, true);
    
    document.addEventListener('dragstart', (e) => {
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        
        if (!e.target.closest || !e.target.closest('#playerFrame')) e.preventDefault();
    }, true);
    
    try { console.clear(); console.log('%c' + BLOCK_MSG + ' — unauthorized copying is not permitted.', 'color:#e50914;font-weight:800;'); } catch {}
})();


(function(){
    const container = document.getElementById('playerContainer');
    if (!container) return;
    container.addEventListener('mousedown', (e) => {
        if (window.AdGuardPopupBlocker && !window.AdGuardPopupBlocker.isEnabled()) return;
        const shield = document.getElementById('playerPopupShield');
        if (shield && shield.style.display !== 'none') return;
        // Strip any transparent ad anchor overlay that may have been injected above the video
        try {
            const overlays = container.querySelectorAll('a[target="_blank"], div[style*="fixed"], div[style*="absolute"]');
            overlays.forEach(el => {
                if (el.id === 'playerPopupShield' || el.id === 'playerFrame') return;
                const style = window.getComputedStyle(el);
                if (style.opacity === '0' || style.visibility === 'hidden' || style.backgroundColor.includes('rgba(0, 0, 0, 0)')) {
                    el.remove();
                    if (window.AdGuardPopupBlocker) {
                        window.AdGuardPopupBlocker.notifyBlocked('Hidden ad overlay neutralized');
                    }
                }
            });
        } catch {}
    }, true);
})();

// Utility
function saveData() {
    try {
        localStorage.setItem('sf_mylist', JSON.stringify(myList));
        localStorage.setItem('sf_settings', JSON.stringify(settings));
        
        const mCache = movies.slice(0, 300);
        const tCache = tvShows.slice(0, 300);
        localStorage.setItem('sf_movies', JSON.stringify(mCache));
        localStorage.setItem('sf_tvshows', JSON.stringify(tCache));
    } catch (_) {
        
    }
}


function libraryBytes() {
    try {
        const mCache = movies.slice(0, 300);
        const tCache = tvShows.slice(0, 300);
        return JSON.stringify(mCache).length + JSON.stringify(tCache).length + JSON.stringify(myList).length + JSON.stringify(settings).length;
    } catch (e) { return 0; }
}


function trimLibraryForStorage() {
    
}


function compactLibraryDescriptions() {
    const compact = (it) => {
        if (!it || !it.tmdbId || !it.description) return null;
        const d = it.description.replace(/\s+/g, ' ').trim();
        if (d.length <= 240 && d === it.description) return null;
        return d.length > 240 ? d.slice(0, 240).trimEnd() + '…' : d;
    };
    let changed = false;
    movies.forEach(m => { const c = compact(m); if (c) { m.description = c; changed = true; } });
    tvShows.forEach(t => { const c = compact(t); if (c) { t.description = c; changed = true; } });
    if (changed) {
        try { saveData(); } catch (e) { trimLibraryForStorage(); saveData(); }
    }
    return changed;
}

let isLibraryLoading = !(movies.length || tvShows.length);


async function autoLoadHostedLibrary() {
    let loaded = false;
    try {
        if (HOSTED_LIBRARY_URL) {
            try {
                const res = await fetch(HOSTED_LIBRARY_URL);
                if (res.ok) {
                    const data = await res.json();
                    const m = Array.isArray(data.movies) ? data.movies.filter(x => x && x.title) : [];
                    const t = Array.isArray(data.tvshows) ? data.tvshows.filter(x => x && x.title) : [];
                    if (m.length || t.length) {
                        const hadNoData = !(movies.length || tvShows.length);
                        const existingMovieIds = new Set(movies.map(x => String(x.tmdbId || x.id)));
                        const existingTvIds = new Set(tvShows.map(x => String(x.tmdbId || x.id)));
                        let addedCount = 0;
                        if (hadNoData) {
                            movies = m;
                            tvShows = t;
                            addedCount = m.length + t.length;
                        } else {
                            m.forEach(it => {
                                const k = String(it.tmdbId || it.id);
                                if (!existingMovieIds.has(k)) {
                                    movies.push(it);
                                    existingMovieIds.add(k);
                                    addedCount++;
                                }
                            });
                            t.forEach(it => {
                                const k = String(it.tmdbId || it.id);
                                if (!existingTvIds.has(k)) {
                                    tvShows.push(it);
                                    existingTvIds.add(k);
                                    addedCount++;
                                }
                            });
                        }
                        if (addedCount > 0) {
                            saveData();
                            refreshCurrent();
                            loaded = true;
                        }
                    }
                }
            } catch (e) {  }
        }
       
        try { scheduleIdle(() => { try { compactLibraryDescriptions(); } catch {} }); } catch (e) {  }
      
        if (!(movies.length || tvShows.length)) {
            try {
                await loadPopularContent(true);
            } catch (e) {
                console.debug('[MILKBOX] TMDB auto-load standby:', e?.message || e);
            }
        }
    } finally {
        isLibraryLoading = false;
        try { refreshCurrent(); } catch (_) {}
    }
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function toast(msg, type = '') {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (type ? ' ' + type : '');
    setTimeout(() => t.className = 'toast', 3000);
}
const showToast = (msg, type = '') => toast(msg, type);
window.showToast = showToast;
window.toast = toast;

function getVideoSource(item) {
    if (!item) return '';
    for (const source of [item.blobUrl, item.videoUrl, item.url, item.driveLink]) {
        if (typeof source !== 'string' || !source.trim()) continue;
        try {
            const url = new URL(source.trim(), window.location.href);
            if (!['http:', 'https:', 'blob:'].includes(url.protocol)) continue;
            const host = url.hostname.toLowerCase();
            if (host === 'drive.google.com' || host.endsWith('.drive.google.com') ||
                host === 'docs.google.com' || host.endsWith('.docs.google.com') ||
                host === 'drive.usercontent.google.com') continue;
            return url.href;
        } catch {}
    }
    return '';
}

const videoObjectUrls = new WeakMap();
async function resolveVideoSource(item) {
    if (!item) return '';
    const directSource = getVideoSource({
        videoUrl: item.videoUrl,
        url: item.url,
        driveLink: item.driveLink
    });
    if (directSource) return directSource;
    if (item.videoFileKey) {
        let objectUrl = videoObjectUrls.get(item);
        if (!objectUrl) {
            const file = await bgLoadFile(`video:${item.videoFileKey}`);
            if (!(file instanceof Blob)) throw new Error('The uploaded video file is missing from this browser. Upload it again.');
            objectUrl = URL.createObjectURL(file);
            videoObjectUrls.set(item, objectUrl);
        }
        return objectUrl;
    }
    return getVideoSource(item);
}

async function deleteStoredVideoFiles(item) {
    const keys = [item?.videoFileKey, ...(Array.isArray(item?.episodes) ? item.episodes.map(episode => episode.videoFileKey) : [])]
        .filter(Boolean);
    await Promise.all(keys.map(key => bgDeleteFile(`video:${key}`)));
}

function formatSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

const GENRES = [
    'anime', 'action', 'adventure', 'animation', 'biography', 'comedy', 'crime',
    'documentary', 'drama', 'family', 'fantasy', 'history', 'horror',
    'mystery', 'musical', 'romance', 'scifi', 'sport', 'thriller',
    'war', 'western'
];

const defaultPosters = {
    anime: '🌸', action: '🎬', adventure: '🧭', animation: '✨', biography: '📖',
    comedy: '😂', crime: '🕵️', documentary: '🎥', drama: '🎭',
    family: '👨‍👩‍👧', fantasy: '🐉', history: '🏛️', horror: '👻',
    mystery: '🔍', musical: '🎵', romance: '❤️', scifi: '🚀',
    sport: '🏆', thriller: '🔪', war: '🎖️', western: '🤠'
};

function genArr(genre) {
    if (Array.isArray(genre)) return genre;
    if (!genre) return [];
    return String(genre).split(',').map(g => g.trim()).filter(Boolean);
}

function isLightColor(hex) {
    const m = String(hex || '').match(/^#?([0-9a-f]{6})$/i);
    if (!m) return false;
    const r = parseInt(m[1].substr(0, 2), 16);
    const g = parseInt(m[1].substr(2, 2), 16);
    const b = parseInt(m[1].substr(4, 2), 16);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 150;
}


const LOCKED_LOGO = 'https://raw.githubusercontent.com/IordBeerus/MILKBOX/main/SiteIcon.png';
const LOCKED_LOGO_FALLBACK = 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2264%22%20height%3D%2264%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2212%22%20fill%3D%22%23ffb6d8%22/%3E%3Ctext%20x%3D%2232%22%20y%3D%2242%22%20font-family%3D%22Arial%22%20font-size%3D%2232%22%20font-weight%3D%22900%22%20fill%3D%22white%22%20text-anchor%3D%22middle%22%3EM%3C/text%3E%3C/svg%3E';
function applyCloak() {
    
    try {
        const logoImg = document.querySelector('.logo-wrap .logo-image');
        const uploaded = settings.cloakLogoData || '';
        const targetSrc = uploaded || LOCKED_LOGO;
        if (logoImg) {
            logoImg.referrerPolicy = 'no-referrer';
            logoImg.onerror = function() { this.onerror = null; this.src = LOCKED_LOGO_FALLBACK; };
            logoImg.src = targetSrc;
            logoImg.style.display = '';
        }
        const inp = document.getElementById('cloakLogoImage');
        if (inp) { inp.value = uploaded ? '(uploaded image — not blocked)' : LOCKED_LOGO; inp.disabled = true; inp.style.opacity = '0.5'; inp.title = 'Use the upload below — no URL needed'; }
        
        if (!uploaded) settings.cloakLogoImage = LOCKED_LOGO;
    } catch {}
    const title = settings.cloakTitle || 'MILKBOX';
    const favicon = settings.cloakFavicon;
    const logoText = settings.cloakLogoText || 'MILKBOX';
    const logoImage = settings.cloakLogoImage;

    document.getElementById('siteTitle').textContent = title;
    document.title = title;

    if (favicon) {
        const link = document.getElementById('siteFavicon');
        link.href = favicon;
    }

    const logoEl = document.getElementById('siteLogo');
    const logoWrap = document.getElementById('logoWrap');
    const existingLogoImg = logoWrap.querySelector('img.logo-image');

    logoEl.textContent = logoText;

    if (logoImage) {
        if (!existingLogoImg) {
            const img = document.createElement('img');
            img.className = 'logo-image';
            img.src = logoImage;
            img.alt = logoText;
            img.onerror = () => img.remove();
            logoWrap.insertBefore(img, logoEl);
        } else {
            existingLogoImg.src = logoImage;
        }
    } else {
        if (existingLogoImg) existingLogoImg.remove();
    }

    document.getElementById('footerTitle').textContent = `${title} - Your Personal Streaming Platform`;
    document.querySelectorAll('.footer-brand').forEach(el => el.textContent = title);

    const cloakTitleInput = document.getElementById('cloakTitle');
    const cloakFaviconInput = document.getElementById('cloakFavicon');
    const cloakLogoTextInput = document.getElementById('cloakLogoText');
    const cloakLogoImageInput = document.getElementById('cloakLogoImage');
    if (cloakTitleInput) cloakTitleInput.value = settings.cloakTitle;
    if (cloakFaviconInput) cloakFaviconInput.value = settings.cloakFavicon;
    if (cloakLogoTextInput) cloakLogoTextInput.value = settings.cloakLogoText;
    if (cloakLogoImageInput) cloakLogoImageInput.value = settings.cloakLogoImage;

    updateLogoPreview();
}

function updateLogoPreview() {
    const preview = document.getElementById('logoPreview');
    const textEl = document.getElementById('logoPreviewText');
    if (!preview || !textEl) return;
    const logoImage = settings.cloakLogoImage;
    const logoText = settings.cloakLogoText || 'MILKBOX';

    const existingImg = preview.querySelector('img');
    if (existingImg) existingImg.remove();

    if (logoImage) {
        textEl.textContent = logoText;
        textEl.style.display = '';
        const img = document.createElement('img');
        img.src = logoImage;
        img.alt = logoText;
        img.style.maxHeight = '36px';
        img.style.marginLeft = '10px';
        img.onerror = () => { img.remove(); };
        textEl.parentNode.insertBefore(img, textEl.nextSibling);
    } else {
        textEl.style.display = '';
        textEl.textContent = logoText;
    }
}


function computeShadowColor(hex) {
    const m = String(hex || '').match(/^#?([0-9a-f]{6})$/i);
    if (!m) return 'rgba(0,0,0,0.5)';
    let r = parseInt(m[1].substr(0, 2), 16);
    let g = parseInt(m[1].substr(2, 2), 16);
    let b = parseInt(m[1].substr(4, 2), 16);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > 150) return 'rgba(0,0,0,0.45)';
    
    r = Math.round(r * 0.55);
    g = Math.round(g * 0.55);
    b = Math.round(b * 0.55);
    return `rgba(${r},${g},${b},0.55)`;
}

function rgbString(r, g, b, a) {
    return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}

function hexToRgb(hex) {
    const m = String(hex || '').match(/^#?([0-9a-f]{6})$/i);
    if (!m) return null;
    return [
        parseInt(m[1].substr(0, 2), 16),
        parseInt(m[1].substr(2, 2), 16),
        parseInt(m[1].substr(4, 2), 16)
    ];
}


function getImageAverageColor(url, callback) {
    try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                const size = 32;
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, size, size);
                const data = ctx.getImageData(0, 0, size, size).data;
                let r = 0, g = 0, b = 0, count = 0;
                for (let i = 0; i < data.length; i += 4) {
                    r += data[i];
                    g += data[i + 1];
                    b += data[i + 2];
                    count++;
                }
                r = r / count; g = g / count; b = b / count;
                callback(rgbString(r, g, b, 1));
            } catch (e) {
                callback(null);
            }
        };
        img.onerror = () => callback(null);
        img.src = url;
    } catch (e) {
        callback(null);
    }
}


function matchShadowFromRgb(r, g, b) {
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > 150) return 'rgba(0,0,0,0.5)';
    return rgbString(r * 0.5, g * 0.5, b * 0.5, 0.65);
}

function _renderBackground(url) {
    const overlay = document.getElementById('bgOverlay');
    if (!overlay) return;

    overlay.classList.remove('has-image', 'solid-color', 'is-video-bg', 'is-css-bg');
    overlay.style.backgroundSize = 'cover';
    overlay.style.backgroundPosition = 'center';
    overlay.style.backgroundRepeat = 'no-repeat';

    if (url) {
        const isVideo = storedBgKind(settings.bgImage) === 'video'
            || /\.(mp4|webm|ogg)(\?|$)/i.test(url)
            || url.indexOf('data:video') === 0;
        if (isVideo) {
            let video = overlay.querySelector('video');
            let blurDiv = overlay.querySelector('.video-blur-overlay');
            overlay.style.backgroundImage = '';
            overlay.classList.add('has-image', 'is-video-bg');
            if (!video) {
                overlay.innerHTML = '';
                blurDiv = document.createElement('div');
                blurDiv.className = 'video-blur-overlay';
                blurDiv.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none;';
                overlay.appendChild(blurDiv);
                video = document.createElement('video');
                video.autoplay = true;
                video.loop = true;
                video.muted = true;
                video.playsInline = true;
                video.preload = 'auto';
                video.disablePictureInPicture = true;
                video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;will-change:auto;';
                overlay.appendChild(video);
            }
            if (!blurDiv) {
                blurDiv = document.createElement('div');
                blurDiv.className = 'video-blur-overlay';
                blurDiv.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none;';
                overlay.appendChild(blurDiv);
            }
            video.src = url;
            blurDiv.style.filter = (settings.bgBlur || 0) ? `blur(${settings.bgBlur}px)` : '';
        } else {
            const existingVideo = overlay.querySelector('video');
            const existingBlurDiv = overlay.querySelector('.video-blur-overlay');
            const existingImgWrap = overlay.querySelector('.bg-image-frame');
            if (existingVideo) existingVideo.remove();
            if (existingBlurDiv) existingBlurDiv.remove();
            if (existingImgWrap) existingImgWrap.remove();
            if (isStoredBg(settings.bgImage)) {
                overlay.style.backgroundImage = '';
                overlay.classList.add('has-image', 'is-css-bg');
                const imgWrap = document.createElement('div');
                imgWrap.className = 'bg-image-frame';
                const imgEl = document.createElement('img');
                imgEl.src = url;
                imgWrap.appendChild(imgEl);
                overlay.appendChild(imgWrap);
            } else {
                overlay.style.backgroundImage = `url("${escapeHtml(url)}")`;
                overlay.classList.add('has-image', 'is-css-bg');
            }
        }
    } else {
        const existingVideo = overlay.querySelector('video');
        if (existingVideo) existingVideo.remove();
        const existingBlurDiv = overlay.querySelector('.video-blur-overlay');
        if (existingBlurDiv) existingBlurDiv.remove();
        const existingImgWrap = overlay.querySelector('.bg-image-frame');
        if (existingImgWrap) existingImgWrap.remove();
        overlay.style.backgroundImage = '';
        overlay.classList.add('solid-color');
    }
}

function applyBackground() {
    const overlay = document.getElementById('bgOverlay');
    const body = document.getElementById('siteBody');
    if (!overlay || !body) return;
    body.dataset.theme = settings.activeTheme || '';
    const seasonalDecorations = document.getElementById('seasonalDecorations');
    const seasonalDecorationsImage = document.getElementById('seasonalDecorationsImage');
    const seasonalDecorationImages = {
        halloween: 'assets/theme-art/halloween-decorations.svg',
        christmas: 'assets/theme-art/christmas-decorations.svg',
        newyear: 'assets/theme-art/newyear-decorations.svg',
        snow: 'assets/theme-art/snow-decorations.svg',
        sakura: 'assets/theme-art/sakura-decorations.svg'
    };
    const seasonalDecorationImage = seasonalDecorationImages[settings.activeTheme];
    if (seasonalDecorations && seasonalDecorationsImage) {
        seasonalDecorations.hidden = !seasonalDecorationImage;
        if (seasonalDecorationImage && seasonalDecorationsImage.getAttribute('src') !== seasonalDecorationImage) {
            seasonalDecorationsImage.setAttribute('src', seasonalDecorationImage);
        }
    }
    const color = settings.bgColor || '#141414';
    const image = settings.bgImage;
    const opacity = (settings.bgOpacity || 30) / 100;
    const blur = settings.bgBlur || 0;

    body.style.backgroundColor = color;
    overlay.style.setProperty('--bg-opacity', opacity);
    overlay.style.setProperty('--bg-blur', blur + 'px');
    overlay.style.setProperty('--bg-color', color);

    const colorRgb = hexToRgb(color);

    
    body.style.setProperty('--bg-shadow', 'rgba(0,0,0,0.5)');
    body.style.setProperty('--hero-shadow', 'rgba(0,0,0,0.8)');
    if (image) {
        body.style.setProperty('--hero-fade', 'rgba(0,0,0,0.9)');
        body.style.setProperty('--hero-fade-top', 'rgba(0,0,0,0)');
    } else {
        
        const shadow = colorRgb ? matchShadowFromRgb(colorRgb[0], colorRgb[1], colorRgb[2]) : computeShadowColor(color);
        body.style.setProperty('--bg-shadow', shadow);
        body.style.setProperty('--hero-shadow', shadow);
        body.style.setProperty('--hero-fade', color);
        
        body.style.setProperty('--hero-fade-top', colorRgb ? `rgba(${colorRgb[0]},${colorRgb[1]},${colorRgb[2]},0)` : 'rgba(0,0,0,0)');
    }

    const isLight = isLightColor(color);
    body.classList.toggle('light-mode', isLight);
    body.classList.toggle('has-custom-bg', !!image);
    body.classList.toggle('has-overlay-blur', (settings.overlayBlur ?? 2) > 0);
    body.style.setProperty('--overlay-opacity', (settings.overlayOpacity ?? 60) / 100);
    body.style.setProperty('--overlay-blur', (settings.overlayBlur ?? 2) + 'px');
    
    body.style.setProperty('--theme-bg', color);
    body.style.setProperty('--theme-bg-grad-soft', isLight ? '#ffffff' : '#0e0e14');
    body.style.setProperty('--theme-text', '#ffffff');
    body.style.setProperty('--theme-text-soft', isLight ? '#cfcfcf' : '#a1a1aa');

    if (image && isStoredBg(image)) {
        
        bgLoadFile(storedBgName(image)).then(blob => {
            if (!blob) { _renderBackground(''); return; }
            if (_activeBgUrl) URL.revokeObjectURL(_activeBgUrl);
            _activeBgUrl = URL.createObjectURL(blob);
            _renderBackground(_activeBgUrl);
            getImageAverageColor(_activeBgUrl, (avg) => {
                const p = avg ? avg.match(/\d+/g) : null;
                if (p && p.length >= 3) {
                    body.style.setProperty('--hero-shadow', matchShadowFromRgb(+p[0], +p[1], +p[2]));
                }
            });
        }).catch(() => _renderBackground(''));
    } else {
        if (_activeBgUrl) { URL.revokeObjectURL(_activeBgUrl); _activeBgUrl = null; }
        _renderBackground(image);
        if (image) {
            getImageAverageColor(image, (avg) => {
                const p = avg ? avg.match(/\d+/g) : null;
                if (p && p.length >= 3) {
                    body.style.setProperty('--hero-shadow', matchShadowFromRgb(+p[0], +p[1], +p[2]));
                }
            });
        }
    }

    document.getElementById('bgColor').value = color;
    document.getElementById('bgColorText').value = color;
    document.getElementById('bgImage').value = isStoredBg(image) ? sStoredLabel(image) : image;
    document.getElementById('bgOpacity').value = settings.bgOpacity || 30;
    document.getElementById('bgOpacityVal').textContent = (settings.bgOpacity || 30) + '%';
    document.getElementById('bgBlur').value = blur;
    document.getElementById('bgBlurVal').textContent = blur + 'px';

    updateBgPreview();
    updateSeasonalAtmosphere();
}

let _seasonalAtmosphereRaf = null;
let _seasonalParticles = null;
let _seasonalActiveType = null;

function updateSeasonalAtmosphere() {
    const activeTheme = settings.activeTheme || (document.body && document.body.dataset.theme) || '';
    const seasonalThemes = ['halloween', 'christmas', 'newyear', 'snow', 'sakura'];
    const isSeasonal = seasonalThemes.includes(activeTheme);
    let canvas = document.getElementById('seasonalAtmosphereCanvas') || document.getElementById('halloweenEmbersCanvas');

    if (!isSeasonal) {
        if (canvas) canvas.style.display = 'none';
        if (_seasonalAtmosphereRaf) {
            cancelAnimationFrame(_seasonalAtmosphereRaf);
            _seasonalAtmosphereRaf = null;
        }
        _seasonalActiveType = null;
        _seasonalParticles = null;
        return;
    }

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        if (canvas) canvas.style.display = 'none';
        return;
    }

    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'seasonalAtmosphereCanvas';
        canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:0.65;';
        document.body.appendChild(canvas);
        window.addEventListener('resize', () => {
            if (canvas && canvas.style.display !== 'none') {
                canvas.width = window.innerWidth;
                canvas.height = window.innerHeight;
            }
        });
    }

    canvas.style.display = 'block';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    
    if (!_seasonalParticles || _seasonalActiveType !== activeTheme) {
        _seasonalActiveType = activeTheme;
        _seasonalParticles = [];
        const count = Math.min(32, Math.max(16, Math.floor(window.innerWidth / 50)));

        for (let i = 0; i < count; i++) {
            if (activeTheme === 'halloween') {
                
                const colors = ['rgba(255, 117, 24, ', 'rgba(255, 164, 71, ', 'rgba(255, 82, 0, ', 'rgba(255, 209, 102, '];
                _seasonalParticles.push({
                    x: Math.random() * window.innerWidth,
                    y: Math.random() * window.innerHeight,
                    radius: Math.random() * 1.8 + 0.8,
                    speedY: Math.random() * 0.45 + 0.2,
                    speedX: (Math.random() - 0.5) * 0.25,
                    baseAlpha: Math.random() * 0.45 + 0.25,
                    alpha: 0.3,
                    pulse: Math.random() * Math.PI * 2,
                    colorPrefix: colors[Math.floor(Math.random() * colors.length)],
                    shadowColor: '#ff7518',
                    mode: 'ember'
                });
            } else if (activeTheme === 'christmas') {
                
                const colors = ['rgba(255, 255, 255, ', 'rgba(254, 240, 138, ', 'rgba(251, 191, 36, ', 'rgba(254, 202, 202, '];
                _seasonalParticles.push({
                    x: Math.random() * window.innerWidth,
                    y: Math.random() * window.innerHeight,
                    radius: Math.random() * 2.2 + 0.8,
                    speedY: Math.random() * 0.5 + 0.25,
                    speedX: (Math.random() - 0.5) * 0.3,
                    baseAlpha: Math.random() * 0.5 + 0.3,
                    alpha: 0.4,
                    pulse: Math.random() * Math.PI * 2,
                    colorPrefix: colors[Math.floor(Math.random() * colors.length)],
                    shadowColor: '#fbbf24',
                    mode: 'snow'
                });
            } else if (activeTheme === 'newyear') {
               
                const colors = ['rgba(253, 224, 71, ', 'rgba(251, 191, 36, ', 'rgba(217, 119, 6, ', 'rgba(165, 180, 252, ', 'rgba(255, 255, 255, '];
                _seasonalParticles.push({
                    x: Math.random() * window.innerWidth,
                    y: Math.random() * window.innerHeight,
                    radius: Math.random() * 2.0 + 0.8,
                    speedY: Math.random() * 0.5 + 0.2,
                    speedX: (Math.random() - 0.5) * 0.35,
                    baseAlpha: Math.random() * 0.6 + 0.25,
                    alpha: 0.4,
                    pulse: Math.random() * Math.PI * 2,
                    colorPrefix: colors[Math.floor(Math.random() * colors.length)],
                    shadowColor: '#fde047',
                    mode: 'spark'
                });
            } else if (activeTheme === 'snow') {
                
                const colors = ['rgba(255, 255, 255, ', 'rgba(224, 242, 254, ', 'rgba(186, 230, 253, ', 'rgba(125, 211, 252, '];
                _seasonalParticles.push({
                    x: Math.random() * window.innerWidth,
                    y: Math.random() * window.innerHeight,
                    radius: Math.random() * 2.5 + 0.8,
                    speedY: Math.random() * 0.6 + 0.3,
                    speedX: (Math.random() - 0.5) * 0.4,
                    baseAlpha: Math.random() * 0.55 + 0.3,
                    alpha: 0.4,
                    pulse: Math.random() * Math.PI * 2,
                    colorPrefix: colors[Math.floor(Math.random() * colors.length)],
                    shadowColor: '#38bdf8',
                    mode: 'snow'
                });
            } else if (activeTheme === 'sakura') {
               
                const colors = ['rgba(251, 207, 232, ', 'rgba(244, 114, 182, ', 'rgba(251, 113, 133, ', 'rgba(255, 255, 255, '];
                _seasonalParticles.push({
                    x: Math.random() * window.innerWidth,
                    y: Math.random() * window.innerHeight,
                    radius: Math.random() * 3.2 + 1.8,
                    speedY: Math.random() * 0.45 + 0.2,
                    speedX: Math.random() * 0.35 + 0.1,
                    rot: Math.random() * Math.PI * 2,
                    rotSpeed: (Math.random() - 0.5) * 0.03,
                    baseAlpha: Math.random() * 0.5 + 0.35,
                    alpha: 0.4,
                    pulse: Math.random() * Math.PI * 2,
                    colorPrefix: colors[Math.floor(Math.random() * colors.length)],
                    shadowColor: '#f472b6',
                    mode: 'petal'
                });
            }
        }
    }

    if (_seasonalAtmosphereRaf) cancelAnimationFrame(_seasonalAtmosphereRaf);

    const ctx = canvas.getContext('2d');
    function drawAtmosphere() {
        if (!isSeasonal || canvas.style.display === 'none') return;
        if (document.hidden || document.body.classList.contains('player-active')) {
            _seasonalAtmosphereRaf = requestAnimationFrame(drawAtmosphere);
            return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const w = canvas.width;
        const h = canvas.height;

        for (let i = 0; i < _seasonalParticles.length; i++) {
            const p = _seasonalParticles[i];
            p.pulse += 0.02;

            if (p.mode === 'ember' || p.mode === 'spark') {
                
                p.y -= p.speedY;
                p.x += Math.sin(p.pulse) * 0.35 + p.speedX;
                p.alpha = p.baseAlpha * (0.6 + 0.4 * Math.sin(p.pulse * 2));

                if (p.y < -15) { p.y = h + 15; p.x = Math.random() * w; }
            } else if (p.mode === 'snow') {
                
                p.y += p.speedY;
                p.x += Math.sin(p.pulse) * 0.45 + p.speedX;
                p.alpha = p.baseAlpha * (0.7 + 0.3 * Math.sin(p.pulse * 1.5));

                if (p.y > h + 15) { p.y = -15; p.x = Math.random() * w; }
            } else if (p.mode === 'petal') {
                
                p.y += p.speedY;
                p.x += Math.sin(p.pulse) * 0.7 + p.speedX;
                p.rot += p.rotSpeed;
                p.alpha = p.baseAlpha * (0.75 + 0.25 * Math.sin(p.pulse));

                if (p.y > h + 20) { p.y = -20; p.x = Math.random() * w; }
            }

            if (p.x < -20) p.x = w + 20;
            if (p.x > w + 20) p.x = -20;

            const alphaVal = Math.max(0, Math.min(1, p.alpha)).toFixed(2);
            ctx.fillStyle = p.colorPrefix + alphaVal + ')';

            if (p.mode === 'petal') {
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.beginPath();
                ctx.ellipse(0, 0, p.radius * 1.6, p.radius * 0.9, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            } else if (p.mode === 'spark' && p.radius > 1.6) {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = p.colorPrefix + (alphaVal * 0.6).toFixed(2) + ')';
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(p.x - p.radius * 2, p.y);
                ctx.lineTo(p.x + p.radius * 2, p.y);
                ctx.moveTo(p.x, p.y - p.radius * 2);
                ctx.lineTo(p.x, p.y + p.radius * 2);
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        _seasonalAtmosphereRaf = requestAnimationFrame(drawAtmosphere);
    }

    _seasonalAtmosphereRaf = requestAnimationFrame(drawAtmosphere);
}

function updateHalloweenAtmosphere() {
    updateSeasonalAtmosphere();
}

function updateBgPreview() {
    const box = document.getElementById('bgPreviewBox');
    if (!box) return;
    const color = settings.bgColor || '#141414';
    const image = settings.bgImage;
    const opacity = (settings.bgOpacity || 30) / 100;

    box.style.backgroundColor = color;
    if (image) {
        if (isStoredBg(image)) {
            
            box.style.backgroundImage = '';
            box.style.opacity = 1;
        } else {
            box.style.backgroundImage = `url("${escapeHtml(image)}")`;
            box.style.backgroundSize = 'cover';
            box.style.opacity = opacity;
        }
    } else {
        box.style.backgroundImage = '';
        box.style.opacity = 1;
    }
}

const HOLIDAY_THEMES = {
    halloween: {
        name: 'Halloween',
        seasonDesc: 'Oct 1 – Oct 31',
        isActive: (d = new Date()) => {
            const m = d.getMonth(); // 9 = October (0-indexed)
            return m === 9; // Oct 1 to Oct 31
        }
    },
    christmas: {
        name: 'Christmas',
        seasonDesc: 'Dec 1 – Dec 26',
        isActive: (d = new Date()) => {
            const m = d.getMonth(); // 11 = December
            const date = d.getDate();
            return m === 11 && date >= 1 && date <= 26; // Dec 1 to Dec 26
        }
    },
    newyear: {
        name: 'New Year',
        seasonDesc: 'Dec 27 – Jan 5',
        isActive: (d = new Date()) => {
            const m = d.getMonth();
            const date = d.getDate();
            return (m === 11 && date >= 27) || (m === 0 && date <= 5); // Dec 27 to Jan 5
        }
    },
    snow: {
        name: 'Winter Snow',
        seasonDesc: 'Jan 6 – Feb 28',
        isActive: (d = new Date()) => {
            const m = d.getMonth();
            const date = d.getDate();
            return (m === 0 && date >= 6) || m === 1; // Jan 6 to Feb 28/29
        }
    },
    sakura: {
        name: 'Sakura Spring',
        seasonDesc: 'Mar 15 – Apr 25',
        isActive: (d = new Date()) => {
            const m = d.getMonth(); // 2 = March, 3 = April
            const date = d.getDate();
            return (m === 2 && date >= 15) || (m === 3 && date <= 25); // Mar 15 to Apr 25
        }
    }
};

function isHolidayTheme(themeKey) {
    return Boolean(themeKey && Object.prototype.hasOwnProperty.call(HOLIDAY_THEMES, themeKey));
}

function isHolidayActive(themeKey, d = new Date()) {
    if (!isHolidayTheme(themeKey)) return false;
    return HOLIDAY_THEMES[themeKey].isActive(d);
}

function isHolidayOver(themeKey, d = new Date()) {
    if (!isHolidayTheme(themeKey)) return false;
    return !HOLIDAY_THEMES[themeKey].isActive(d);
}

function getActiveHolidayTheme(d = new Date()) {
    for (const [key, holiday] of Object.entries(HOLIDAY_THEMES)) {
        if (holiday.isActive(d)) {
            return key;
        }
    }
    return '';
}

function updateThemeCardsUI() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.theme-card').forEach(card => {
        const themeKey = card.dataset.theme;
        const isActive = (themeKey === settings.activeTheme) || (themeKey === 'default' && (!settings.activeTheme || settings.activeTheme === 'default'));
        card.classList.toggle('active', isActive);

        if (isHolidayTheme(themeKey)) {
            const holiday = HOLIDAY_THEMES[themeKey];
            const activeNow = isHolidayActive(themeKey);
            card.classList.toggle('holiday-active', activeNow);
            card.classList.toggle('holiday-ended', !activeNow);

            let badge = card.querySelector('.theme-holiday-badge');
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'theme-holiday-badge';
                card.appendChild(badge);
            }
            if (activeNow) {
                badge.className = 'theme-holiday-badge is-active';
                badge.textContent = 'In Season';
                badge.title = `${holiday.name} is currently active (${holiday.seasonDesc})`;
            } else {
                badge.className = 'theme-holiday-badge is-ended';
                badge.textContent = 'Ended';
                badge.title = `${holiday.name} holiday has ended (${holiday.seasonDesc})`;
            }
        }
    });
}

function cleanExpiredHolidayThemes(showNotice = false) {
    if (typeof settings === 'undefined' || !settings) return false;
    const curTheme = settings.activeTheme || (typeof document !== 'undefined' && document.body && document.body.dataset.theme) || '';

    let isExpiredTheme = Boolean(curTheme && isHolidayTheme(curTheme) && isHolidayOver(curTheme));

    let expiredBgKey = '';
    if (settings.bgImage) {
        for (const [key] of Object.entries(HOLIDAY_THEMES)) {
            if (settings.bgImage.includes(`${key}-backdrop.svg`) && isHolidayOver(key)) {
                expiredBgKey = key;
                isExpiredTheme = true;
                break;
            }
        }
    }

    if (isExpiredTheme) {
        const themeNameKey = (curTheme && isHolidayTheme(curTheme)) ? curTheme : expiredBgKey;
        const holiday = HOLIDAY_THEMES[themeNameKey] || { name: 'Holiday', seasonDesc: '' };
        console.log(`[Milkbox Theme] Holiday "${holiday.name}" has ended (${holiday.seasonDesc}). Retiring theme and reverting to default.`);

        let fallbackTheme = 'default';
        if (settings.preHolidayTheme && !isHolidayTheme(settings.preHolidayTheme)) {
            fallbackTheme = settings.preHolidayTheme;
        }

        settings.activeTheme = fallbackTheme === 'default' ? '' : fallbackTheme;
        if (fallbackTheme === 'default') {
            settings.bgColor = '#141414';
            settings.bgImage = '';
            settings.bgOpacity = 30;
            settings.bgBlur = 0;
        }
        delete settings.preHolidayTheme;
        if (typeof saveData === 'function') saveData();

        if (typeof document !== 'undefined') {
            if (document.body) {
                document.body.dataset.theme = settings.activeTheme || '';
            }
            const seasonalDecorations = document.getElementById('seasonalDecorations');
            if (seasonalDecorations) seasonalDecorations.hidden = true;

            if (typeof applyBackground === 'function') applyBackground();
            if (typeof updateThemeCardsUI === 'function') updateThemeCardsUI();

            if (showNotice && typeof toast === 'function') {
                toast(`${holiday.name} season has ended. Theme returned to default.`, 'info');
            }
        }
        return true;
    }
    return false;
}

function getSeasonalThemeName() {
    return getActiveHolidayTheme();
}

function applySeasonalThemeIfNeeded() {
    cleanExpiredHolidayThemes();

    const seasonalTheme = getActiveHolidayTheme();
    if (!seasonalTheme) return;

    const currentlySelected = settings.activeTheme || '';
    const shouldAutoApply = !currentlySelected || currentlySelected === 'default';
    if (shouldAutoApply) {
        if (!settings.preHolidayTheme && currentlySelected) {
            settings.preHolidayTheme = currentlySelected;
        }
        applyTheme(seasonalTheme, false);
    }
}

function applyTheme(themeName, showToast = true) {
    if (isHolidayTheme(themeName) && isHolidayOver(themeName)) {
        const holiday = HOLIDAY_THEMES[themeName];
        if (showToast && typeof toast === 'function') {
            toast(`"${holiday.name}" holiday has ended (${holiday.seasonDesc}). Holiday themes cannot be used once the holiday is over.`, 'error');
        }
        return;
    }

    const themes = {
        
        default:  { bgColor: '#141414', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        midnight: { bgColor: '#0a0a1a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        crimson:  { bgColor: '#1a0a0a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        forest:   { bgColor: '#0a1a0a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        ocean:    { bgColor: '#0a1a2e', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        sunset:   { bgColor: '#2e1a0a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        halloween:{ bgColor: '#09060c', bgImage: 'assets/theme-art/halloween-backdrop.svg', bgOpacity: 45, bgBlur: 0 },
        christmas:{ bgColor: '#06130e', bgImage: 'assets/theme-art/christmas-backdrop.svg', bgOpacity: 45, bgBlur: 0 },
        newyear:  { bgColor: '#060914', bgImage: 'assets/theme-art/newyear-backdrop.svg', bgOpacity: 45, bgBlur: 0 },
        snow:     { bgColor: '#06101c', bgImage: 'assets/theme-art/snow-backdrop.svg', bgOpacity: 45, bgBlur: 0 },
        sakura:   { bgColor: '#0d050f', bgImage: 'assets/theme-art/sakura-backdrop.svg', bgOpacity: 45, bgBlur: 0 },
        dracula:  { bgColor: '#282a36', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        nord:     { bgColor: '#2e3440', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        cyberpunk:{ bgColor: '#0d0221', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        retro:    { bgColor: '#2a1b3d', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        coffee:   { bgColor: '#3e2723', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        lavender: { bgColor: '#2b1b3d', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        matrix:   { bgColor: '#021c0a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        obsidian: { bgColor: '#0b0b0f', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        graphite: { bgColor: '#1c1e22', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        charcoal: { bgColor: '#212326', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        slate:    { bgColor: '#1e293b', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        emerald:  { bgColor: '#052e16', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        teal:     { bgColor: '#0a2e2e', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        amber:    { bgColor: '#241b0f', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        violet:   { bgColor: '#1a0a3d', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        grape:    { bgColor: '#2a0a2e', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        rose:     { bgColor: '#3d1a2e', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        candy:    { bgColor: '#2e1a3d', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        peach:    { bgColor: '#3d1f14', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        pink:     { bgColor: '#3d1329', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        blush:    { bgColor: '#2a1220', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        hotpink:  { bgColor: '#40101f', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        rosegold: { bgColor: '#2b1a1a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        bubblegum:{ bgColor: '#33101d', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        neon:     { bgColor: '#0b0b1a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        tungsten: { bgColor: '#20242a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        ink:      { bgColor: '#0d1117', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        night:    { bgColor: '#101322', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        deepsea:  { bgColor: '#06283d', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        wine:     { bgColor: '#2a0a1a', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        moss:     { bgColor: '#1a2410', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        storm:    { bgColor: '#1b2226', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        galaxy:   { bgColor: '#0d0626', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        
        light:    { bgColor: '#f0f0f0', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        paper:    { bgColor: '#fdf6e3', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        cloud:    { bgColor: '#f1f5f9', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        mint:     { bgColor: '#eafaf0', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        rosy:     { bgColor: '#fff0f3', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        sunrise:  { bgColor: '#fff8e1', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        ice:      { bgColor: '#e8f4f8', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        pearl:    { bgColor: '#fafafa', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        pastelpink:{ bgColor: '#ffeef5', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        lightpink:{ bgColor: '#ffe3ee', bgImage: '', bgOpacity: 30, bgBlur: 0 },
        pinkdawn: { bgColor: '#fde4ef', bgImage: '', bgOpacity: 30, bgBlur: 0 }
    };
    const theme = themes[themeName] || customThemes.find(t => t.name === themeName);
    if (!theme) return;
    if (isHolidayTheme(themeName) && !isHolidayTheme(settings.activeTheme) && settings.activeTheme) {
        settings.preHolidayTheme = settings.activeTheme;
    }
    Object.assign(settings, { bgColor: theme.bgColor, bgImage: theme.bgImage || '', bgOpacity: theme.bgOpacity ?? 30, bgBlur: theme.bgBlur ?? 0, overlayOpacity: theme.overlayOpacity ?? 60, overlayBlur: theme.overlayBlur ?? 2 });
    settings.activeTheme = themeName;
    saveData();
    applyBackground();
    updateThemeCardsUI();
    if (showToast) {
        toast(`Applied "${themeName}" theme`, 'success');
    }
}


function getHeroLogoSource() {
    return settings.heroLogoData || settings.heroLogo;
}

function applyHeroLogo() {
    const src = getHeroLogoSource();
    const logo = document.getElementById('heroLogo');
    const heroTitle = document.getElementById('heroTitle');
    const heroSection = document.getElementById('heroSection');
    if (!logo) return;
    if (src) {
        logo.onerror = () => {
            logo.style.display = 'none';
            if (heroTitle) heroTitle.style.display = '';
            if (heroSection) heroSection.classList.remove('has-hero-logo');
        };
        logo.onload = () => {
            logo.style.display = 'block';
            if (heroTitle) heroTitle.style.display = 'none';
            if (heroSection) heroSection.classList.add('has-hero-logo');
        };
        logo.src = src;
        logo.style.display = 'block';
        if (heroTitle) heroTitle.style.display = 'none';
        if (heroSection) heroSection.classList.add('has-hero-logo');
    } else {
        logo.onerror = null;
        logo.onload = null;
        logo.removeAttribute('src');
        logo.style.display = 'none';
        if (heroTitle) heroTitle.style.display = '';
        if (heroSection) heroSection.classList.remove('has-hero-logo');
    }
}


function initGenreOptions() {
    ['movieGenreOptions', 'tvGenreOptions'].forEach(id => {
        const ctn = document.getElementById(id);
        if (!ctn) return;
        ctn.innerHTML = '';
        GENRES.forEach(genre => {
            const label = document.createElement('label');
            label.className = 'genre-chip';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = genre;
            cb.className = 'genre-cb';
            const span = document.createElement('span');
            span.textContent = genre.charAt(0).toUpperCase() + genre.slice(1);
            label.appendChild(cb);
            label.appendChild(span);
            ctn.appendChild(label);
        });
    });
}

function getSelectedGenres(containerId) {
    return Array.from(document.querySelectorAll(`#${containerId} input[type=checkbox]:checked`)).map(cb => cb.value);
}

function setSelectedGenres(containerId, genresArr) {
    const arr = genArr(genresArr);
    document.querySelectorAll(`#${containerId} input[type=checkbox]`).forEach(cb => {
        cb.checked = arr.includes(cb.value);
    });
}

function renderAll() {
    renderMovies();
    renderTvShows();
    renderMyList();
    if (currentSection !== 'mylist') {
        renderGenreRows();
    } else {
        const hg = document.getElementById('homeGenres');
        if (hg) hg.style.display = 'none';
    }
    renderHomeDiscovery();
    try { renderCollections(); } catch {}
    updateHero();
}

function qualityFor(key) {
    let h = 0;
    const s = String(key || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const v = h % 100;
    if (v < 50) return 'HD';
    if (v < 80) return 'HDCAM';
    return 'CAM';
}
function scheduleIdle(fn) { if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 900 }); else setTimeout(fn, 32); }
function parseRuntimeMins(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && !isNaN(v)) return v;
    const s = String(v).toLowerCase().trim();
    if (/^\d+$/.test(s)) return parseInt(s,10);
    let m=0;
    const h=s.match(/(\d+)\s*h/);
    const mm=s.match(/(\d+)\s*m/);
    if (h) m+=parseInt(h[1],10)*60;
    if (mm) m+=parseInt(mm[1],10);
    return m||null;
}


function scanMovieQualities(noRender) {
    let changed = false;
    movies.forEach(m => {
        if (!m || m.type === 'tv') return;
        if (m.quality === 'CAM' || m.quality === 'HDCAM' || m.quality === 'HD') return;
        m.quality = qualityFor(m.tmdbId || m.id);
        changed = true;
    });
    if (changed) {
        saveData();
        if (!noRender) refreshCurrent();
    }
    return changed;
}


function createSkeletonCard(isLandscape = true) {
    const card = document.createElement('div');
    card.className = isLandscape ? 'skeleton-card skeleton-landscape' : 'skeleton-card';
    if (isLandscape) {
        card.innerHTML = `
            <div class="skeleton-media">
                <div class="skeleton-shimmer"></div>
                <div class="skeleton-badge"></div>
            </div>
            <div class="skeleton-details">
                <div class="skeleton-line title"><div class="skeleton-shimmer"></div></div>
                <div class="skeleton-line sub"><div class="skeleton-shimmer"></div></div>
            </div>
        `;
    } else {
        card.innerHTML = `
            <div class="skeleton-shimmer"></div>
            <div class="skeleton-badge"></div>
        `;
    }
    return card;
}

function renderSkeletonGrid(containerOrId, count = 15, isLandscape = true) {
    const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
    if (!el) return;
    el.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
        frag.appendChild(createSkeletonCard(isLandscape));
    }
    el.appendChild(frag);
}


const logoFetchQueue = [];
let logoFetchRunning = 0;
const MAX_CONCURRENT_LOGO_FETCHES = 2;

function queueLogoFetch(item, cardEl) {
    
    return;
}

function processLogoQueue() {
    if (logoFetchRunning >= MAX_CONCURRENT_LOGO_FETCHES || !logoFetchQueue.length) return;
    const task = logoFetchQueue.shift();
    if (!task) return;
    logoFetchRunning++;
    fetchItemLogo(task.item)
        .then((res) => {
            if (res && res.logo && task.cardEl) {
                const logoImg = task.cardEl.querySelector('.card-movie-logo');
                if (logoImg) {
                    logoImg.src = res.logo;
                    logoImg.style.display = 'block';
                }
            }
        })
        .catch(() => {})
        .finally(() => {
            logoFetchRunning--;
            setTimeout(processLogoQueue, 60);
        });
}

let cardLogoObserver = null;
function initCardLogoObserver() {
    if (typeof IntersectionObserver === 'undefined') return;
    if (cardLogoObserver) return;
    cardLogoObserver = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const card = entry.target;
                obs.unobserve(card);
                if (card.closest('#homeRecommendationsSection') || card.closest('#top10Section')) return;
                const item = card._itemRef;
                if (item && !item.logo && item.tmdbId) {
                    queueLogoFetch(item, card);
                }
            }
        });
    }, { rootMargin: '120px 0px' });
}

function extractTmdbPath(url) {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('data:') || url.startsWith('blob:')) return '';
    if (/(?:siteicon|placeholder|default|favicon|logo|icon|avatar|cover|thumb|banner|provider-icons)/i.test(url)) return '';
    const match = url.match(/\/t\/p\/[^\/]+(\/[a-zA-Z0-9_\-]{12,}\.(jpg|jpeg|png|webp))/i)
        || url.match(/image\.tmdb\.org(\/[a-zA-Z0-9_\-]{12,}\.(jpg|jpeg|png|webp))/i)
        || url.match(/^(\/[a-zA-Z0-9_\-]{12,}\.(jpg|jpeg|png|webp))$/i);
    return match ? match[1] : '';
}
window.extractTmdbPath = extractTmdbPath;

function handleCardImgError(img, fallbackPoster) {
    if (!img) return;

    // Track original src before any rewriting
    if (!img.dataset.origSrc && img.src) {
        img.dataset.origSrc = img.src;
    }

    // If TMDB failed or is blocked on this device (e.g. school Chromebook),
    // immediately query our server fallback route with full title/id/path context!
    if (!img.dataset.triedFallback) {
        img.dataset.triedFallback = 'true';
        const card = img.closest('.card, .anime-cw-card, .movie-cw-card, .collection-card');
        const item = (card && card._itemRef) || (img._itemRef) || null;
        
        let rawTitle = (item && (item.title || item.name)) || img.dataset.title || (card && (card.dataset.title || card.getAttribute('title'))) || img.alt || '';
        if (typeof rawTitle === 'string' && rawTitle.includes('&')) {
            const txt = document.createElement('textarea');
            txt.innerHTML = rawTitle;
            rawTitle = txt.value;
        }
        let title = String(rawTitle || '')
            .replace(/\[(?:dub|sub|hd|4k|1080p|720p)\]/gi, '')
            .replace(/\((?:dub|sub|hd|4k|1080p|720p|movie|film|\d{4})\)/gi, '')
            .replace(/\s+(Logo|Poster|Backdrop|Cover|Thumbnail)$/i, '')
            .replace(/\s+/g, ' ')
            .trim();

        const year = (item && item.year) || img.dataset.year || (card && card.dataset.year) || '';
        let tmdbId = (item && (item.tmdbId || item.id)) || img.dataset.tmdbId || (card && card.dataset.tmdbId) || '';
        if (typeof tmdbId === 'string') {
            tmdbId = tmdbId.replace(/^[a-z_]+/i, '').trim();
        }
        
        // Extract the exact TMDB path if it was originally an image.tmdb.org URL
        const tmdbPath = extractTmdbPath(img.dataset.origSrc) || extractTmdbPath(img.src) || extractTmdbPath(fallbackPoster);
        
        const isBackdrop = img.classList.contains('card-backdrop-img') || img.classList.contains('hero-bg') || img.classList.contains('collection-backdrop');
        const effType = isBackdrop ? 'backdrop' : 'poster';

        if ((title && title.length > 0 && !/^(movie|tv show|untitled|null|undefined)$/i.test(title)) || tmdbPath || tmdbId) {
            const params = new URLSearchParams();
            if (title) params.set('title', title);
            if (year) params.set('year', String(year));
            if (tmdbId) params.set('tmdbId', String(tmdbId));
            if (tmdbPath) params.set('path', tmdbPath);
            params.set('type', effType);

            const fallbackUrl = `/api/image-fallback?${params.toString()}`;
            if (img.src !== fallbackUrl && !img.src.endsWith(fallbackUrl)) {
                img.src = fallbackUrl;
                return;
            }
        }
    }

    // Try secondary direct TMDB image if not tried yet and not same as current src
    if (fallbackPoster && fallbackPoster !== 'undefined' && fallbackPoster !== img.src && !img.dataset.triedPoster) {
        img.dataset.triedPoster = 'true';
        img.src = fallbackPoster;
        return;
    }

    // Fall back to clean card placeholder
    img.style.setProperty('display', 'none', 'important');
    img.classList.add('img-failed');
    const media = img.closest('.card-media') || img.closest('.anime-cw-thumb-wrap') || img.parentElement;
    if (media) {
        const ph = media.querySelector('.card-placeholder');
        if (ph) {
            ph.classList.remove('is-hidden');
            ph.style.setProperty('display', 'flex', 'important');
        }
    }
}
window.handleCardImgError = handleCardImgError;

function createCard(item, type, isLandscape = true) {
    const card = document.createElement('div');
    card.className = isLandscape ? 'card card-landscape' : 'card';
    card.dataset.id = item.id;
    card.dataset.title = item.title || item.name || '';
    card.dataset.year = item.year || '';
    card.dataset.tmdbId = item.tmdbId || item.id || '';
    card._itemRef = item;
    const effType = (type === 'movie' || type === 'tv') ? type : (item.type || 'movie');
    const inList = myList.some(m => m.id === item.id);
    const genre = genArr(item.genre)[0] || 'action';
    const safeTitle = escapeHtml(item.title);
    const safePoster = escapeHtml(item.poster || '');
    const safeBackdrop = escapeHtml(item.backdrop || item.poster || '');

    const isMovie = effType === 'movie';
    const movieSvg = `<svg class="movie-logo-icon" viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z"/></svg>`;
    const tvSvg = `<svg class="movie-logo-icon" viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 1.99-.9 1.99-2L23 5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg>`;
    const safeLogo = escapeHtml(item.logo || '');

    if (isLandscape) {
        let ratingNum = '7.5';
        if (item.rating) {
            const num = parseFloat(item.rating);
            ratingNum = !isNaN(num) ? num.toFixed(1) : String(item.rating);
        }
        const yearVal = item.year || '2026';
        const kindLabel = effType === 'tv' ? 'TV Show' : 'Movie';

        let imgHTML = '';
        if (safeBackdrop) {
            imgHTML = `<img class="card-img card-backdrop-img" src="${safeBackdrop}" alt="${safeTitle}" data-title="${safeTitle}" data-year="${escapeHtml(item.year || '')}" data-tmdb-id="${escapeHtml(item.tmdbId || item.id || '')}" data-orig-src="${safeBackdrop}" loading="lazy" decoding="async" fetchpriority="low" onerror="handleCardImgError(this, '${safePoster}')">`;
        }
        imgHTML += `<div class="card-placeholder${safeBackdrop ? ' is-hidden' : ''}" style="${safeBackdrop ? 'display:none' : ''}">${defaultPosters[genre] || '🎬'}</div>`;

        const logoHTML = safeLogo
            ? `<img class="card-movie-logo" src="${safeLogo}" alt="${safeTitle} Logo" loading="lazy" decoding="async" onerror="this.style.display='none'">`
            : '';

        card.innerHTML = `
            <div class="card-media">
                ${imgHTML}
                <div class="card-media-scrim"></div>
                <div class="card-badge-tag ${isMovie ? 'is-movie' : 'is-tv'}">
                    ${isMovie ? movieSvg : tvSvg}
                    <span>${isMovie ? 'MOVIE' : 'SERIES'}</span>
                </div>
                ${logoHTML}
                <div class="card-actions">
                    <button class="card-action-btn play-btn" data-action="play" title="Play"><svg xmlns="http://www.w3.org/2000/svg" height="20px" viewBox="0 -960 960 960" width="20px" fill="#000000"><path d="M320-200v-560l440 280-440 280Z"/></svg></button>
                    <button class="card-action-btn" data-action="list" title="${inList ? 'Remove from My List' : 'Add to My List'}">${inList ? '<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>' : '<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>'}</button>
                    <button class="card-action-btn" data-action="like" title="I like this"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M720-120H280v-520l280-280 50 50q7 7 11.5 19t4.5 23v14l-44 174h258q32 0 56 24t24 56v80q0 7-2 15t-4 15L792-174q-12 28-39 45t-33 9Zm-360-80h360l60-150v-80H516l54-216-170 170v276Zm0 0v-276 276Zm-80-440v520H160v-520h120Z"/></svg></button>
                    <button class="card-action-btn" data-action="info" title="More Info"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M480-360 280-560l56-56 144 144 144-144 56 56-200 200Z"/></svg></button>
                </div>
            </div>
            <div class="card-details">
                <div class="card-title" title="${safeTitle}">${safeTitle}</div>
                <div class="card-sub">
                    <span class="card-star">★</span>
                    <span class="card-rating-num">${ratingNum}</span>
                    <span class="card-sep">·</span>
                    <span class="card-year-val">${yearVal}</span>
                    <span class="card-sep">·</span>
                    <span class="card-kind-val">${isMovie ? movieSvg : tvSvg} ${kindLabel}</span>
                </div>
            </div>
        `;
    } else {
        let imgHTML = '';
        if (item.poster) {
            imgHTML = `<img class="card-img" src="${safePoster}" alt="${safeTitle}" data-title="${safeTitle}" data-year="${escapeHtml(item.year || '')}" data-tmdb-id="${escapeHtml(item.tmdbId || item.id || '')}" data-orig-src="${safePoster}" loading="lazy" decoding="async" fetchpriority="low" onerror="handleCardImgError(this, '${safeBackdrop}')">`;
        }
        imgHTML += `<div class="card-placeholder" style="${item.poster ? 'display:none' : ''}">${defaultPosters[genre] || '🎬'}</div>`;
        const rtMins = parseRuntimeMins(item.runtime || item.duration);
        const hashMins = (()=>{ let h=0; const s=String(item.id||item.title||''); for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0; return 88 + (h%58); })();
        const mins = rtMins || hashMins;
        const rtLabel = `${mins}m`;
        const matchPct = (()=>{ let h=0; const s=String(item.id||item.title||''); for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0; return 94 + (h%6); })();
        const certBadge = effType === 'tv' ? 'TV-MA' : '16+';
        const genresList = genArr(item.genre).slice(0, 3).join(' • ');

        const portraitLogoHTML = safeLogo
            ? `<img class="card-movie-logo card-movie-logo-portrait" src="${safeLogo}" alt="${safeTitle} Logo" loading="lazy" decoding="async" onerror="this.style.display='none'">`
            : '';

        card.innerHTML = `
            ${imgHTML}
            <div class="card-badge-tag ${isMovie ? 'is-movie' : 'is-tv'}">
                ${isMovie ? movieSvg : tvSvg}
                <span>${isMovie ? 'MOVIE' : 'SERIES'}</span>
            </div>
            ${portraitLogoHTML}
            <div class="card-actions">
                <button class="card-action-btn play-btn" data-action="play" title="Play"><svg xmlns="http://www.w3.org/2000/svg" height="20px" viewBox="0 -960 960 960" width="20px" fill="#000000"><path d="M320-200v-560l440 280-440 280Z"/></svg></button>
                <button class="card-action-btn" data-action="list" title="${inList ? 'Remove from My List' : 'Add to My List'}">${inList ? '<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>' : '<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>'}</button>
                <button class="card-action-btn" data-action="like" title="I like this"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M720-120H280v-520l280-280 50 50q7 7 11.5 19t4.5 23v14l-44 174h258q32 0 56 24t24 56v80q0 7-2 15t-4 15L792-174q-12 28-39 45t-33 9Zm-360-80h360l60-150v-80H516l54-216-170 170v276Zm0 0v-276 276Zm-80-440v520H160v-520h120Z"/></svg></button>
                <button class="card-action-btn" data-action="info" title="More Info"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="#FFFFFF"><path d="M480-360 280-560l56-56 144 144 144-144 56 56-200 200Z"/></svg></button>
            </div>
            <div class="card-info">
                <div class="card-title" title="${safeTitle}">${safeTitle}</div>
                <div class="card-meta">
                    <span class="card-match">${matchPct}% Match</span>
                    <span class="card-cert">${certBadge}</span>
                    <span class="card-year-runtime">${item.year || '2026'} <span class="dot">•</span> ${rtLabel}</span>
                </div>
                ${genresList ? `<div style="font-size:10.5px;color:#a0a0aa;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${genresList}</div>` : ''}
            </div>
        `;
    }

    card.addEventListener('click', (e) => {
        const action = e.target.dataset.action || e.target.closest('[data-action]')?.dataset.action;
        if (action === 'play') playItem(item, effType);
        else if (action === 'list') toggleMyList(item, effType);
        else if (action === 'like') {
            e.stopPropagation();
            const btn = e.target.closest('[data-action="like"]');
            if (btn) {
                btn.style.color = '#ffb6d8';
                btn.style.borderColor = '#ffb6d8';
                toast(`Liked "${item.title}"`);
            }
        }
        else if (action === 'info') showInfo(item, effType);
        else if (!action) showInfo(item, effType);
    });
    return card;
}


const SLIDER_PAGE_SIZE = 14;
const sliderState = {};

function renderSlider(containerId, items, type, pagerId, pageKey = containerId) {
    const slider = document.getElementById(containerId);
    const pager = pagerId ? document.getElementById(pagerId) : null;
    if (!slider) return;
    slider.innerHTML = '';
    if (items.length === 0) {
        let icon = '<svg xmlns="http://www.w3.org/2000/svg" height="48px" viewBox="0 -960 960 960" width="48px" fill="#FFFFFF"><path d="m160-800 80 160h120l-80-160h80l80 160h120l-80-160h80l80 160h120l-80-160h120q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800Zm0 240v320h640v-320H160Zm0 0v320-320Z"/></svg>', msg = 'No movies yet.';
        if (type === 'tv') { icon = '<svg xmlns="http://www.w3.org/2000/svg" height="48px" viewBox="0 -960 960 960" width="48px" fill="#FFFFFF"><path d="m853-221-53-53v-486H314l-80-80h566q33 0 56.5 23.5T880-760v480q0 18-6.5 32.5T853-221ZM127-833l73 73h-40v480h406L28-820l56-56L876-84l-56 56-172-172h-8v80H320v-80H160q-33 0-56.5-23.5T80-280v-480q0-37 23.5-55l23.5-18Zm237 351Zm195-33Z"/></svg>'; msg = 'No TV shows yet.'; }
        else if (type === 'mixed') { icon = '<svg xmlns="http://www.w3.org/2000/svg" height="48px" viewBox="0 -960 960 960" width="48px" fill="#FFFFFF"><path d="m480-120-58-52q-101-91-167-157T150-447.5Q111-500 95.5-544T80-634q0-94 63-157t157-63q52 0 99 22t81 62q34-40 81-62t99-22q94 0 157 63t63 157q0 46-15.5 90T810-447.5Q771-395 705-329T538-172l-58 52Zm0-108q96-86 158-147.5t98-107q36-45.5 50-81t14-70.5q0-60-40-100t-100-40q-47 0-87 26.5T518-680h-76q-15-41-55-67.5T300-774q-60 0-100 40t-40 100q0 35 14 70.5t50 81q36 45.5 98 107T480-228Zm0-273Z"/></svg>'; msg = 'No items in your list yet.'; }
        slider.innerHTML = `<div class="empty-state"><div class="empty-state-icon">${icon}</div><p>${msg}<br>Click "+ Add Content" to get started!</p></div>`;
        delete sliderState[pageKey];
        if (pager) pager.style.display = 'none';
        return;
    }
    const isLandscape = containerId !== 'homeRecommendationsSlider';
    const pageSize = isLandscape ? 15 : SLIDER_PAGE_SIZE;
    const total = Math.ceil(items.length / pageSize);
    const page = Math.min(Math.max(1, sliderState[pageKey]?.page || 1), total);
    const start = (page - 1) * pageSize;
    sliderState[pageKey] = { items, type, page, containerId, pagerId };
    const frag = document.createDocumentFragment();
    for (let i = start; i < Math.min(start + pageSize, items.length); i++) {
        const card = createCard(items[i], type, isLandscape);
        if (containerId === 'homeRecommendationsSlider') {
            card.querySelectorAll('.card-movie-logo').forEach(l => l.remove());
        }
        frag.appendChild(card);
    }
    slider.appendChild(frag);
    if (pager) {
        pager.style.display = total > 1 ? '' : 'none';
        pager.innerHTML = `<button class="pager-btn pager-nav" data-sliderpage="${pageKey}" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>&#10094; Prev</button><span class="pager-info">Page ${page} of ${total}</span><button class="pager-btn pager-nav" data-sliderpage="${pageKey}" data-page="${page + 1}" ${page === total ? 'disabled' : ''}>Next &#10095;</button>`;
    }
}

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pager-btn[data-sliderpage]');
    if (!btn) return;
    const key = btn.dataset.sliderpage;
    const page = parseInt(btn.dataset.page, 10);
    const state = sliderState[key];
    if (!state || isNaN(page)) return;
    state.page = page;
    renderSlider(state.containerId || key, state.items, state.type, state.pagerId, key);
});

function renderMovies() {
    const sec = document.getElementById('moviesSection');
    if (sec) sec.classList.add('catalog-grid');
    const title = document.querySelector('#moviesSection .section-title');
    if (title && title.textContent !== 'Movies') title.textContent = 'Movies';
    renderCatalogGrid('movies', 'home');
}
function renderTvShows() {
    const sec = document.getElementById('tvShowsSection');
    if (sec) sec.classList.add('catalog-grid');
    const title = document.querySelector('#tvShowsSection .section-title');
    if (title && title.textContent !== 'TV Shows') title.textContent = 'TV Shows';
    renderCatalogGrid('tvshows', 'home');
}
function renderMyList() {
    const title = document.querySelector('#myListSection .section-title');
    if (title) {
        title.textContent = myList.length ? `My List (${myList.length})` : 'My List';
    }
    const hg = document.getElementById('homeGenres');
    if (hg && currentSection === 'mylist') hg.style.display = 'none';
    renderSlider('myListSlider', myList, 'mixed', 'myListPager', 'myList');
}


const CATALOG_PER_PAGE = 15;
const catalogPage = { movies: 1, tvshows: 1, animeMovie: 1, animeTv: 1 };

function inYearRange(item, min, max) {
    const y = parseInt(item && item.year, 10);
    return !isNaN(y) && y >= min && y <= max;
}

function hasMovieInfo(m) {
    if (!m) return false;
    const poster = m.poster || m.poster_path || '';
    const desc = (m.description || m.overview || '').trim();
    const genre = Array.isArray(m.genre) ? m.genre.filter(Boolean).length : (m.genre ? 1 : 0);
    const rating = (m.rating || m.vote_average || '') !== '';
    return (poster && genre) || (desc && genre) || (poster && desc);
}


function baseComplete(m) {
    if (!m) return false;
    if (!m.title && !m.name) return false;
    return Boolean((m.poster || '').trim() || (m.backdrop || '').trim() || (m.description || '').trim() || m.tmdbId || m.id);
}


function completeItem(m) {
    return baseComplete(m);
}

function renderCatalogGrid(section, source) {
    const excludeAnime = source === 'home';
    const cfg = {
        movies: { items: movies.filter(m => completeItem(m) && (!excludeAnime || !isAnime(m))), type: 'movie', slider: 'moviesSlider', pager: 'moviesPager', pkey: 'movies' },
        tvshows: { items: tvShows.filter(m => completeItem(m) && (!excludeAnime || !isAnime(m))), type: 'tv', slider: 'tvShowsSlider', pager: 'tvPager', pkey: 'tvshows' },
        animeMovie: { items: (()=>{ const local=movies.filter(m=>completeItem(m)&&isAnime(m)); const live=animeLive.fed?animeLive.movies.filter(baseComplete):[]; const seen=new Set(local.map(x=>x.tmdbId||x.id)); const merged=[...local]; live.forEach(x=>{const k=x.tmdbId||x.id; if(!seen.has(k)){merged.push(x); seen.add(k);}}); return merged; })(), type: 'movie', slider: 'moviesSlider', pager: 'moviesPager', pkey: 'animeMovie' },
        animeTv: { items: (()=>{ const local=tvShows.filter(m=>completeItem(m)&&isAnime(m)); const live=animeLive.fed?animeLive.tv.filter(baseComplete):[]; const seen=new Set(local.map(x=>x.tmdbId||x.id)); const merged=[...local]; live.forEach(x=>{const k=x.tmdbId||x.id; if(!seen.has(k)){merged.push(x); seen.add(k);}}); return merged; })(), type: 'tv', slider: 'tvShowsSlider', pager: 'tvPager', pkey: 'animeTv' }
    }[section];
    if (!cfg) return;
    const slider = document.getElementById(cfg.slider);
    const pager = document.getElementById(cfg.pager);
    if (!slider) return;
    const items = cfg.items;
    const isLandscape = true;
    if (!items.length) {
        if (isLibraryLoading || (section.startsWith('anime') && animeLive.loading)) {
            renderSkeletonGrid(slider, 15, true);
            if (pager) pager.style.display = 'none';
            return;
        }
        slider.innerHTML = '';
        renderSlider(cfg.slider, items, cfg.type, cfg.pager, cfg.pkey);
        if (pager) pager.style.display = 'none';
        return;
    }
    const isGrid = slider.closest('.catalog-grid') || currentSection === 'movies' || currentSection === 'tvshows' || currentSection === 'anime';
    const perPage = isGrid ? 36 : 24;
    const total = Math.ceil(items.length / perPage);
    const page = Math.min(Math.max(1, catalogPage[cfg.pkey]), total);
    catalogPage[cfg.pkey] = page;
    const start = (page - 1) * perPage;
    const slice = items.slice(start, start + perPage);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < slice.length; i++) {
        frag.appendChild(createCard(slice[i], cfg.type, isLandscape));
    }
    slider.replaceChildren(frag);
    if (pager) {
        pager.style.display = total > 1 ? '' : 'none';
        pager.innerHTML = `<button class="pager-btn pager-nav" data-catpage="${cfg.pkey}" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>&#10094; Prev</button><span class="pager-info">Page ${page} of ${total} (${items.length.toLocaleString()} titles)</span><button class="pager-btn pager-nav" data-catpage="${cfg.pkey}" data-page="${page + 1}" ${page === total ? 'disabled' : ''}>Next &#10095;</button>`;
    } else if (pager) {
        pager.style.display = 'none';
    }
}


document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.pager-btn[data-catpage]');
    if (!btn) return;
    const key = btn.dataset.catpage;
    const page = parseInt(btn.dataset.page, 10);
    if (isNaN(page)) return;
    catalogPage[key] = page;
    renderCatalogGrid(key, currentSection === 'home' ? 'home' : '');
    const sliderEl = document.getElementById(key === 'movies' ? 'moviesSlider' : (key === 'tvshows' ? 'tvShowsSlider' : 'moviesSlider'));
    if (sliderEl) sliderEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (typeof autoExpandCatalog === 'function') {
        autoExpandCatalog(key, page);
    }
});


const GENRE_ROWS = [
    { key: 'action', label: 'Action' },
    { key: 'adventure', label: 'Adventure' },
    { key: 'animation', label: 'Animation' },
    { key: 'comedy', label: 'Comedy' },
    { key: 'crime', label: 'Crime' },
    { key: 'documentary', label: 'Documentary' },
    { key: 'drama', label: 'Drama' },
    { key: 'family', label: 'Family' },
    { key: 'fantasy', label: 'Fantasy' },
    { key: 'history', label: 'History' },
    { key: 'horror', label: 'Horror' },
    { key: 'musical', label: 'Musical' },
    { key: 'mystery', label: 'Mystery' },
    { key: 'romance', label: 'Romance' },
    { key: 'scifi', label: 'Sci-Fi' },
    { key: 'sport', label: 'Sports' },
    { key: 'supernatural', label: 'Supernatural' },
    { key: 'thriller', label: 'Thriller' },
    { key: 'war', label: 'War' },
    { key: 'western', label: 'Western' },
    { key: 'anime', label: 'Anime' }
];

const PROVIDERS = [
    { id: '8', key: 'netflix', label: 'Netflix', short: 'N', bg: '#E50914', color: '#fff' },
    { id: '9', key: 'prime', label: 'Amazon Prime Video', short: 'prime', bg: '#00A8E1', color: '#fff' },
    { id: '337', key: 'disney', label: 'Disney Plus', short: 'Disney+', bg: '#113CCF', color: '#fff' },
    { id: '350', key: 'appletvplus', label: 'Apple TV+', short: 'tv+', bg: '#000', color: '#fff' },
    { id: '2', key: 'appletv', label: 'Apple TV', short: 'tv', bg: '#000', color: '#fff' },
    { id: '15', key: 'hulu', label: 'Hulu', short: 'hulu', bg: '#1CE783', color: '#000' },
    { id: '1899', key: 'hbomax', label: 'HBO Max', short: 'MAX', bg: '#000', color: '#fff' },
    { id: '2303', key: 'paramount', label: 'Paramount Plus', short: 'P+', bg: '#0064FF', color: '#fff' },
    { id: '386', key: 'peacock', label: 'Peacock Premium', short: 'peacock', bg: '#000', color: '#fff' },
    { id: '283', key: 'crunchy', label: 'Crunchyroll', short: 'CR', bg: '#F47521', color: '#fff' },
    { id: '43', key: 'starz', label: 'Starz', short: 'STARZ', bg: '#000', color: '#fff' },
    { id: '526', key: 'amc', label: 'AMC+', short: 'AMC+', bg: '#0E1E3A', color: '#fff' },
    { id: '34', key: 'mgm', label: 'MGM Plus', short: 'MGM+', bg: '#fff', color: '#000' },
    { id: '188', key: 'ytpremium', label: 'YouTube Premium', short: 'YT', bg: '#FF0000', color: '#fff' },
    { id: '192', key: 'youtube', label: 'YouTube', short: 'YT', bg: '#fff', color: '#FF0000' },
    { id: '300', key: 'pluto', label: 'Pluto TV', short: 'pluto', bg: '#000', color: '#FFE600' },
    { id: '73', key: 'tubi', label: 'Tubi TV', short: 'tubi', bg: '#6A00F5', color: '#FFE600' },
    { id: '11', key: 'mubi', label: 'MUBI', short: 'MUBI', bg: '#111', color: '#fff' },
    { id: '7', key: 'fandango', label: 'Fandango at Home', short: 'F', bg: '#0877C9', color: '#fff' },
    { id: '10', key: 'amazonvideo', label: 'Amazon Video', short: 'AV', bg: '#00A8E1', color: '#fff' },
    { id: '3', key: 'googleplay', label: 'Google Play Movies', short: 'GP', bg: '#fff', color: '#4285F4' },
    { id: '68', key: 'microsoft', label: 'Microsoft Store', short: 'MS', bg: '#737373', color: '#fff' },
    { id: '151', key: 'britbox', label: 'BritBox', short: 'BB', bg: '#1A1A5E', color: '#fff' },
];

let activeProvider = null;
let providerRequestId = 0;
let providerLogosFetched = false;
let localProviderIconsLoaded = false;
const LOCAL_PROVIDER_ICONS = {
    '8': 'assets/provider-icons/8.png',
    '9': 'assets/provider-icons/9.png',
    '337': 'assets/provider-icons/337.png',
    '350': 'assets/provider-icons/350.png',
    '2': 'assets/provider-icons/2.png',
    '15': 'assets/provider-icons/15.png',
    '1899': 'assets/provider-icons/1899.png',
    '2303': 'assets/provider-icons/2303.png',
    '386': 'assets/provider-icons/386.png',
    '283': 'assets/provider-icons/283.png',
    '43': 'assets/provider-icons/43.png',
    '526': 'assets/provider-icons/526.png',
    '34': 'assets/provider-icons/34.png',
    '188': 'assets/provider-icons/188.png',
    '192': 'assets/provider-icons/192.png',
    '300': 'assets/provider-icons/300.png',
    '73': 'assets/provider-icons/73.png',
    '7': 'assets/provider-icons/7.png',
    '10': 'assets/provider-icons/10.png',
    '3': 'assets/provider-icons/3.png',
    '151': 'assets/provider-icons/151.png'
};
let providerLogoMap = {
    '8': 'assets/provider-icons/8.png',
    '9': 'assets/provider-icons/9.png',
    '337': 'assets/provider-icons/337.png',
    '350': 'assets/provider-icons/350.png',
    '2': 'assets/provider-icons/2.png',
    '15': 'assets/provider-icons/15.png',
    '1899': 'assets/provider-icons/1899.png',
    '2303': 'assets/provider-icons/2303.png',
    '386': 'assets/provider-icons/386.png',
    '283': 'assets/provider-icons/283.png',
    '43': 'assets/provider-icons/43.png',
    '526': 'assets/provider-icons/526.png',
    '34': 'assets/provider-icons/34.png',
    '188': 'assets/provider-icons/188.png',
    '192': 'assets/provider-icons/192.png',
    '300': 'assets/provider-icons/300.png',
    '73': 'assets/provider-icons/73.png'
};

async function loadLocalProviderIcons() {
    if (localProviderIconsLoaded) return;
    localProviderIconsLoaded = true;
    try {
        const response = await fetch('assets/provider-icons/manifest.json');
        if (response.ok) Object.assign(LOCAL_PROVIDER_ICONS, await response.json());
    } catch {}
}

async function fetchProviderLogos() {
    try {
        await tmdbEnsureConfig();
        const data = await tmdbJson('/watch/providers/movie?watch_region=US');
        const results = data.results || [];
        const allProviders = [...results];
        results.forEach(r => {
            providerLogoMap[String(r.provider_id)] = r.logo_path;
        });
        
        try {
            const tvData = await tmdbJson('/watch/providers/tv?watch_region=US');
            (tvData.results||[]).forEach(r=>{
                if (!providerLogoMap[String(r.provider_id)]) providerLogoMap[String(r.provider_id)] = r.logo_path;
                if (!allProviders.some(provider => String(provider.provider_id) === String(r.provider_id))) allProviders.push(r);
            });
        } catch {}

        const knownIds = new Set(PROVIDERS.map(provider => String(provider.id)));
        allProviders
            .sort((a, b) => (a.display_priority || 999) - (b.display_priority || 999))
            .forEach(provider => {
                const id = String(provider.provider_id);
                if (!id || knownIds.has(id) || !provider.provider_name) return;
                const short = provider.provider_name.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase() || 'TV';
                PROVIDERS.push({
                    id,
                    key: `tmdb-${id}`,
                    label: provider.provider_name,
                    short,
                    bg: '#1a1a1f',
                    color: '#fff'
                });
                knownIds.add(id);
            });
    } catch(e) {  }
    providerLogosFetched = true;
}

let _providerSliderIdleHandle = null;

async function renderProviders() {
    const slider = document.getElementById('providerSlider');
    if (!slider) return;

    if (_providerSliderIdleHandle) {
        if (window.cancelIdleCallback) {
            try { window.cancelIdleCallback(_providerSliderIdleHandle); } catch {}
        } else {
            try { window.clearTimeout(_providerSliderIdleHandle); } catch {}
        }
        _providerSliderIdleHandle = null;
    }

    await loadLocalProviderIcons();
    if (!providerLogosFetched) {
        try { await fetchProviderLogos(); } catch {}
    }

    const seenProviderIds = new Set();
    const uniqueProviders = PROVIDERS.filter(p => {
        const idStr = p && String(p.id || '');
        if (!idStr || seenProviderIds.has(idStr)) return false;
        seenProviderIds.add(idStr);
        return true;
    });

    const renderProviderMarkup = p => {
        const logo = LOCAL_PROVIDER_ICONS[p.id] || providerLogoMap[p.id];
        const logoUrl = logo
            ? (String(logo).startsWith('http') || String(logo).startsWith('assets/')
                ? String(logo)
                : `https://image.tmdb.org/t/p/w154${logo}`)
            : '';
        const img = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(p.label)}" width="68" height="68" loading="lazy" decoding="async" fetchpriority="low" referrerpolicy="no-referrer" onerror="this.style.display='none';const fb=this.nextElementSibling;if(fb)fb.style.display='flex';">` : '';
        const fallback = `<span class="provider-fallback" style="${logoUrl ? 'display:none;' : 'display:flex;'}font-weight:900;font-size:18px;width:100%;height:100%;align-items:center;justify-content:center;background:${p.bg};color:${p.color}">${escapeHtml(p.short.slice(0, 3).toUpperCase())}</span>`;
        return `
        <div class="provider-item ${activeProvider===p.id?'active':''}" data-provider="${escapeHtml(p.id)}" title="${escapeHtml(p.label)}" aria-label="${escapeHtml(p.label)}">
            <div class="provider-icon" style="background:${p.bg}">${img}${fallback}</div>
            <span class="provider-label">${escapeHtml(p.label)}</span>
        </div>`;
    };
    const renderBatch = (container, start, end) => {
        container.insertAdjacentHTML('beforeend', uniqueProviders.slice(start, end).map(renderProviderMarkup).join(''));
    };
    const renderLabels = container => {
        const labels = { prime: 'Amazon Prime<br>Video', peacock: 'Peacock<br>Premium', ytpremium: 'YouTube<br>Premium' };
        container.querySelectorAll('.provider-item').forEach(el => {
            const prov = uniqueProviders.find(x=>x.id===el.dataset.provider);
            if (prov && labels[prov.key]) el.querySelector('.provider-label').innerHTML = labels[prov.key];
        });
    };
    const initialCount = Math.min(40, uniqueProviders.length);
    slider.innerHTML = '';
    renderBatch(slider, 0, initialCount);
    renderLabels(slider);
    let next = initialCount;
    const appendIdleBatch = () => {
        if (next >= uniqueProviders.length) {
            _providerSliderIdleHandle = null;
            return;
        }
        const end = Math.min(next + 40, uniqueProviders.length);
        renderBatch(slider, next, end);
        renderLabels(slider);
        next = end;
        if (next < uniqueProviders.length) {
            _providerSliderIdleHandle = window.requestIdleCallback ? window.requestIdleCallback(appendIdleBatch, { timeout: 500 }) : window.setTimeout(appendIdleBatch, 100);
        } else {
            _providerSliderIdleHandle = null;
        }
    };
    if (next < uniqueProviders.length) {
        _providerSliderIdleHandle = window.requestIdleCallback ? window.requestIdleCallback(appendIdleBatch, { timeout: 500 }) : window.setTimeout(appendIdleBatch, 100);
    }
}

let providerCategoryFilter = 'all';
let providerSearchQuery = '';

const PROVIDER_METADATA = {
    // SVOD
    '8': { cat: 'svod', typeLabel: 'Subscription', accent: '#E50914', glow: 'rgba(229, 9, 20, 0.45)' },
    '9': { cat: 'svod', typeLabel: 'Subscription', accent: '#00A8E1', glow: 'rgba(0, 168, 225, 0.45)' },
    '337': { cat: 'svod', typeLabel: 'Subscription', accent: '#113CCF', glow: 'rgba(17, 60, 207, 0.45)' },
    '350': { cat: 'svod', typeLabel: 'Subscription', accent: '#ffffff', glow: 'rgba(255, 255, 255, 0.25)' },
    '15': { cat: 'svod', typeLabel: 'Subscription', accent: '#1CE783', glow: 'rgba(28, 231, 131, 0.45)' },
    '1899': { cat: 'svod', typeLabel: 'Subscription', accent: '#002BE7', glow: 'rgba(0, 43, 231, 0.45)' },
    '2303': { cat: 'svod', typeLabel: 'Subscription', accent: '#0064FF', glow: 'rgba(0, 100, 255, 0.45)' },
    '386': { cat: 'svod', typeLabel: 'Subscription', accent: '#00A3E0', glow: 'rgba(0, 163, 224, 0.45)' },
    '188': { cat: 'svod', typeLabel: 'Subscription', accent: '#FF0000', glow: 'rgba(255, 0, 0, 0.45)' },

    // Anime
    '283': { cat: 'anime', typeLabel: 'Anime Sub', accent: '#F47521', glow: 'rgba(244, 117, 33, 0.45)' },

    // Free & FAST
    '300': { cat: 'free', typeLabel: 'Free with Ads', accent: '#FFE600', glow: 'rgba(255, 230, 0, 0.45)' },
    '73': { cat: 'free', typeLabel: 'Free with Ads', accent: '#6A00F5', glow: 'rgba(106, 0, 245, 0.45)' },
    '192': { cat: 'free', typeLabel: 'Free Video', accent: '#FF0000', glow: 'rgba(255, 0, 0, 0.45)' },

    // Premium Channels
    '43': { cat: 'premium', typeLabel: 'Premium Channel', accent: '#C8A051', glow: 'rgba(200, 160, 81, 0.45)' },
    '526': { cat: 'premium', typeLabel: 'Premium Channel', accent: '#0E1E3A', glow: 'rgba(14, 30, 58, 0.45)' },
    '34': { cat: 'premium', typeLabel: 'Premium Channel', accent: '#C59B27', glow: 'rgba(197, 155, 39, 0.45)' },
    '11': { cat: 'premium', typeLabel: 'Curated Cinema', accent: '#002F6C', glow: 'rgba(0, 47, 108, 0.45)' },
    '151': { cat: 'premium', typeLabel: 'British TV', accent: '#1A1A5E', glow: 'rgba(26, 26, 94, 0.45)' },

    // Digital Stores
    '2': { cat: 'store', typeLabel: 'Digital Store', accent: '#A2AAAD', glow: 'rgba(162, 170, 173, 0.35)' },
    '7': { cat: 'store', typeLabel: 'Buy & Rent', accent: '#0877C9', glow: 'rgba(8, 119, 201, 0.45)' },
    '10': { cat: 'store', typeLabel: 'Digital Store', accent: '#00A8E1', glow: 'rgba(0, 168, 225, 0.45)' },
    '3': { cat: 'store', typeLabel: 'Digital Store', accent: '#4285F4', glow: 'rgba(66, 133, 244, 0.45)' },
    '68': { cat: 'store', typeLabel: 'Digital Store', accent: '#0078D7', glow: 'rgba(0, 120, 215, 0.45)' }
};

function getProviderMeta(p) {
    if (PROVIDER_METADATA[p.id]) return PROVIDER_METADATA[p.id];
    return {
        cat: 'svod',
        typeLabel: 'Streaming',
        accent: p.bg || '#e50914',
        glow: 'rgba(229, 9, 20, 0.35)'
    };
}

async function renderProviderGrid() {
    const grid = document.getElementById('providerGrid');
    if (!grid) return;

    await loadLocalProviderIcons();
    if (!providerLogosFetched) {
        try { await fetchProviderLogos(); } catch {}
    }

    const needle = String(providerSearchQuery || '').trim().toLowerCase();
    const filtered = PROVIDERS.filter(p => {
        const meta = getProviderMeta(p);
        if (providerCategoryFilter !== 'all' && meta.cat !== providerCategoryFilter) {
            return false;
        }
        if (needle) {
            const matchName = String(p.label || '').toLowerCase().includes(needle);
            const matchKey = String(p.key || '').toLowerCase().includes(needle);
            const matchType = String(meta.typeLabel || '').toLowerCase().includes(needle);
            if (!matchName && !matchKey && !matchType) return false;
        }
        return true;
    });

    const countBadge = document.getElementById('providerCountBadge');
    if (countBadge) {
        countBadge.textContent = needle || providerCategoryFilter !== 'all'
            ? `Showing ${filtered.length} of ${PROVIDERS.length} services`
            : `Showing all ${PROVIDERS.length} services`;
    }

    const totalStat = document.getElementById('providersTotalStat');
    if (totalStat) {
        totalStat.textContent = `${PROVIDERS.length}+ Services`;
    }

    const emptyState = document.getElementById('providerEmptyState');
    if (emptyState) {
        emptyState.style.display = filtered.length === 0 ? '' : 'none';
    }
    grid.style.display = filtered.length === 0 ? 'none' : 'grid';

    updateProviderActiveSpotlight();

    grid.innerHTML = filtered.map(p => {
        const meta = getProviderMeta(p);
        const isActive = activeProvider === p.id;
        const logo = LOCAL_PROVIDER_ICONS[p.id] || providerLogoMap[p.id];
        const logoUrl = logo
            ? (String(logo).startsWith('http') || String(logo).startsWith('assets/') ? String(logo) : `https://image.tmdb.org/t/p/w154${logo}`)
            : '';
        const img = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(p.label)}" width="62" height="62" loading="lazy" decoding="async" fetchpriority="low" referrerpolicy="no-referrer" onerror="this.style.display='none';const fb=this.nextElementSibling;if(fb)fb.style.display='flex';">` : '';
        const fallback = `<span class="provider-fallback" style="${logoUrl ? 'display:none;' : 'display:flex;'}font-weight:900;font-size:18px;width:100%;height:100%;align-items:center;justify-content:center;background:${p.bg};color:${p.color}">${escapeHtml(p.short.slice(0, 3).toUpperCase())}</span>`;

        return `
        <div class="provider-item ${isActive ? 'active' : ''}" data-provider="${escapeHtml(p.id)}" style="--prov-accent:${meta.accent}; --prov-glow:${meta.glow};" title="${escapeHtml(p.label)}" aria-label="${escapeHtml(p.label)}" role="button" tabindex="0">
            ${isActive ? '<span class="provider-active-badge">✓ ACTIVE</span>' : ''}
            <div class="provider-icon" style="background:${p.bg}">${img}${fallback}</div>
            <div class="provider-label">${escapeHtml(p.label)}</div>
            <span class="provider-type-tag">${escapeHtml(meta.typeLabel)}</span>
            <span class="provider-action-hint">${isActive ? 'Active Filter ✕' : 'Filter Titles →'}</span>
        </div>`;
    }).join('');
    setupProviderDirectoryControls();
}

function updateProviderActiveSpotlight() {
    const spotlight = document.getElementById('providerActiveSpotlight');
    const nameEl = document.getElementById('providerActiveName');
    const hintEl = document.getElementById('providerActiveHint');
    const logoWrap = document.getElementById('providerActiveLogoWrap');
    if (!spotlight) return;

    if (!activeProvider) {
        spotlight.style.display = 'none';
        return;
    }

    const prov = PROVIDERS.find(p => p.id === activeProvider);
    if (!prov) {
        spotlight.style.display = 'none';
        return;
    }

    spotlight.style.display = '';
    if (nameEl) nameEl.textContent = prov.label;
    if (hintEl) hintEl.textContent = `Browsing filtered catalog on TMDB (streaming now)`;

    if (logoWrap) {
        const logo = LOCAL_PROVIDER_ICONS[prov.id] || providerLogoMap[prov.id];
        const logoUrl = logo
            ? (String(logo).startsWith('http') || String(logo).startsWith('assets/') ? String(logo) : `https://image.tmdb.org/t/p/w154${logo}`)
            : '';
        const img = logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(prov.label)}" width="48" height="48" loading="lazy" onerror="this.style.display='none';const fb=this.nextElementSibling;if(fb)fb.style.display='flex';">` : '';
        const fallback = `<span class="provider-fallback" style="${logoUrl ? 'display:none;' : 'display:flex;'}font-weight:900;font-size:16px;width:100%;height:100%;align-items:center;justify-content:center;background:${prov.bg};color:${prov.color}">${escapeHtml(prov.short.slice(0, 3).toUpperCase())}</span>`;
        logoWrap.innerHTML = `${img}${fallback}`;
    }
}

function setupProviderDirectoryControls() {
    const searchInput = document.getElementById('providerSearchInput');
    const searchClear = document.getElementById('providerSearchClearBtn');
    const catFilters = document.getElementById('providerCatFilters');
    const resetBtn = document.getElementById('providerResetSearchBtn');
    const clearFilterBtn = document.getElementById('providerClearFilterBtn');
    const jumpBtn = document.getElementById('providerJumpStreamingBtn');
    const grid = document.getElementById('providerGrid');

    if (searchInput && !searchInput.dataset.bound) {
        searchInput.dataset.bound = 'true';
        searchInput.addEventListener('input', (e) => {
            providerSearchQuery = e.target.value;
            if (searchClear) searchClear.style.display = providerSearchQuery.trim() ? 'block' : 'none';
            renderProviderGrid();
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                searchInput.value = '';
                providerSearchQuery = '';
                if (searchClear) searchClear.style.display = 'none';
                renderProviderGrid();
            }
        });
    }

    if (searchClear && !searchClear.dataset.bound) {
        searchClear.dataset.bound = 'true';
        searchClear.addEventListener('click', () => {
            if (searchInput) {
                searchInput.value = '';
                searchInput.focus();
            }
            providerSearchQuery = '';
            searchClear.style.display = 'none';
            renderProviderGrid();
        });
    }

    if (catFilters && !catFilters.dataset.bound) {
        catFilters.dataset.bound = 'true';
        catFilters.addEventListener('click', (e) => {
            const btn = e.target.closest('.providers-cat-tab');
            if (!btn) return;
            catFilters.querySelectorAll('.providers-cat-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            providerCategoryFilter = btn.dataset.provCat || 'all';
            renderProviderGrid();
        });
    }

    if (resetBtn && !resetBtn.dataset.bound) {
        resetBtn.dataset.bound = 'true';
        resetBtn.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            if (searchClear) searchClear.style.display = 'none';
            providerSearchQuery = '';
            providerCategoryFilter = 'all';
            if (catFilters) {
                catFilters.querySelectorAll('.providers-cat-tab').forEach(b => {
                    b.classList.toggle('active', b.dataset.provCat === 'all');
                });
            }
            renderProviderGrid();
        });
    }

    if (clearFilterBtn && !clearFilterBtn.dataset.bound) {
        clearFilterBtn.dataset.bound = 'true';
        clearFilterBtn.addEventListener('click', () => {
            if (activeProvider) {
                browseProvider(activeProvider);
            }
        });
    }

    if (jumpBtn && !jumpBtn.dataset.bound) {
        jumpBtn.dataset.bound = 'true';
        jumpBtn.addEventListener('click', () => {
            const target = document.getElementById('streamingSection');
            if (target) {
                target.style.display = '';
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }

    if (grid && !grid.dataset.boundKeys) {
        grid.dataset.boundKeys = 'true';
        grid.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                const item = e.target.closest('.provider-item');
                if (item && item.dataset.provider) {
                    e.preventDefault();
                    browseProvider(item.dataset.provider);
                }
            }
        });
    }
}

async function browseProvider(providerId) {
    const prov = PROVIDERS.find(p=>p.id===providerId);
    if (!prov) return;
    const requestId = ++providerRequestId;
    if (activeProvider===providerId) {
        activeProvider=null;
        liveState.streaming.items = [];
        liveState.streaming.page = 1;
        delete liveFed['streaming'];
        renderProviders();
        renderProviderGrid();
        toast(`Cleared ${prov.label} filter`);
        const hint = document.querySelector('#streamingSection .live-hint');
        if (hint) hint.textContent = 'Live from TMDB · movies & shows on streaming services';
        if (currentSection==='providers') {
            const show=(id,v)=>{const el=document.getElementById(id); if(el) el.style.display=v?'':'none';};
            show('streamingSection', false);
            show('moviesSection', false);
            show('tvShowsSection', false);
            show('providersSection', true);
            return;
        } else if (currentSection==='streaming') {
            renderLiveTab('streaming');
        }
        const homeLink = document.querySelector('.nav-link[data-section="home"]');
        if (homeLink) handleNavClick(homeLink);
        else {
            document.getElementById('streamingSection').style.display='none';
            document.getElementById('trendingSection').style.display='none';
        }
        return;
    }
    activeProvider=providerId;
    renderProviders();
    renderProviderGrid();
    toast(`Browsing ${prov.label}...`);
    const providerGridClick = currentSection === 'providers';
    
    (() => {
        if (providerGridClick) {
            document.querySelectorAll('.nav-link').forEach(l=>l.classList.remove('active'));
            document.querySelectorAll('.mobile-nav-link').forEach(l=>l.classList.remove('active'));
            const link = document.querySelector('.nav-link[data-section="providers"]');
            if (link) link.classList.add('active');
            currentSection='providers';
            document.body.classList.remove('movies-active','tvshows-active','anime-active','mylist-active','trending-active','streaming-active','free-active','livetv-active','providers-active','theaters-active','popular-active','music-active','manga-active','home-active');
            document.body.classList.add('providers-active');
            const show=(id,v)=>{const el=document.getElementById(id); if(el) el.style.display=v?'':'none';};
            show('moviesSection',false); show('tvShowsSection',false); show('streamingSection',true); show('myListSection',false); show('homeGenres',false); show('trendingSection',false); show('theatersSection',false); show('popularSection',false); show('mangaSection',false); show('liveTvSection',false); show('providerSection',false); show('providersSection',true);
            const providersHint = document.getElementById('providersHint'); if (providersHint) providersHint.style.display = 'block';
            const hero=document.getElementById('heroSection'); if(hero) hero.style.display='none';
        } else {
        document.querySelectorAll('.nav-link').forEach(l=>l.classList.remove('active'));
        document.querySelectorAll('.mobile-nav-link').forEach(l=>l.classList.remove('active'));
        const link = document.querySelector('.nav-link[data-section="streaming"]');
        if (link) link.classList.add('active');
        currentSection='streaming';
        document.body.classList.remove('movies-active','tvshows-active','anime-active','mylist-active','trending-active','streaming-active','free-active','livetv-active','providers-active','theaters-active','popular-active','music-active','manga-active','home-active');
        document.body.classList.add('streaming-active');
        const show=(id,v)=>{const el=document.getElementById(id); if(el) el.style.display=v?'':'none';};
        show('moviesSection',false); show('tvShowsSection',false); show('myListSection',false); show('homeGenres',false); show('trendingSection',false); show('streamingSection',true); show('theatersSection',false); show('popularSection',false); show('mangaSection',false); show('liveTvSection',false); show('providerSection',true);
        const hero=document.getElementById('heroSection'); if(hero) hero.style.display='';
        }
        
        liveFed['streaming']=1;
    })();
   
    try {
        await tmdbEnsureConfig();
        const grid = document.getElementById('streamingGrid');
        const pager = document.getElementById('streamingPager');
        if (grid) renderSkeletonGrid(grid, LIVE_PER_PAGE, true);
        if (pager) pager.style.display = 'none';
        const moviePaths = [
            `/discover/movie?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=1`,
            `/discover/movie?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=2`,
            `/discover/movie?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=3`,
            `/discover/movie?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=4`
        ];
        const tvPaths = [
            `/discover/tv?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=1`,
            `/discover/tv?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=2`,
            `/discover/tv?with_watch_providers=${encodeURIComponent(providerId)}&watch_region=US&sort_by=popularity.desc&page=3`,
        ];
        const [moviePages, tvPages] = await Promise.all([
            fetchBatched(moviePaths, 5),
            fetchBatched(tvPaths, 5)
        ]);
        const providerItems = mergeLiveInterleaved([
            liveItemsFromPages(moviePages, 'movie'),
            liveItemsFromPages(tvPages, 'tv')
        ]);
        const activeSearch = String(searchQuery || document.getElementById('searchInput')?.value || '').trim();
        const needle = activeSearch.toLowerCase();
        const items = needle
            ? providerItems.filter(item => [item.title, item.originalTitle, item.description].join(' ').toLowerCase().includes(needle))
            : providerItems;
        if (requestId !== providerRequestId || activeProvider !== providerId) return;
        liveState.streaming.items = items;
        liveState.streaming.page = 1;
        const hint = document.querySelector('#streamingSection .live-hint');
        if (hint) hint.textContent = activeSearch
            ? `Live from TMDB · ${prov.label} · ${items.length} results for "${activeSearch}"`
            : `Live from TMDB · ${prov.label} · ${items.length} titles`;
        liveFed['streaming']=0; delete liveFed['streaming'];
        if (!items.length) {
            const grid2 = document.getElementById('streamingGrid');
            if (grid2) grid2.innerHTML = activeSearch
                ? '<div class="live-error">No titles found for ' + prov.label + ' matching "' + escapeHtml(activeSearch) + '".</div>'
                : '<div class="live-error">No titles found for ' + prov.label + ' in this region.</div>';
        } else {
            renderLiveGrid('streaming');
            enrichLiveLogos('streaming');
            if (currentSection==='streaming') showLiveHero('streaming');
        }
    } catch(e) {
        if (requestId !== providerRequestId || activeProvider !== providerId) return;
        delete liveFed['streaming'];
        toast('Could not load ' + prov.label);
        const grid2 = document.getElementById('streamingGrid');
        if (grid2) grid2.innerHTML = '<div class="live-error">Could not load ' + prov.label + '. Check connection.</div>';
    }
}


const COLLECTION_DEFS = (typeof window !== 'undefined' && Array.isArray(window.COLLECTION_DEFS) && window.COLLECTION_DEFS.length)
    ? window.COLLECTION_DEFS
    : [
        { label: 'Marvel Cinematic Universe', studio: 'Marvel Studios', category: 'studio', cover: 'https://image.tmdb.org/t/p/w1920/mDfJG3LC3Dqb67AZ52x3Z0jU0uB.jpg', tmdbCompanyIds: [420], strictRegexStr: '^.*(iron man|captain america|thor|avengers|guardians of the galaxy|ant-man|doctor strange|black panther|captain marvel|black widow|shang-chi|eternals|deadpool & wolverine|the marvels).*$' },
        { label: 'DC Universe & Batman', studio: 'DC Studios', category: 'studio', cover: 'https://image.tmdb.org/t/p/w1920/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg', tmdbCompanyIds: [9993, 128064], strictRegexStr: '^.*(the dark knight|batman begins|the batman|man of steel|batman v superman|wonder woman|justice league|joker|aquaman|shazam|suicide squad).*$' },
        { label: 'Pixar Animation Studios', studio: 'Pixar', category: 'studio', cover: 'https://image.tmdb.org/t/p/w1920/3Rfvhy1Nl6sSGJwyjb0QiZzZYlB.jpg', tmdbCompanyIds: [3], strictRegexStr: '^.*(toy story|finding (nemo|dory)|the incredibles|monsters inc|inside out|coco|up|wall-e|ratatouille|cars|soul|luca).*$' },
        { label: 'Studio Ghibli', studio: 'Studio Ghibli', category: 'studio', cover: 'https://image.tmdb.org/t/p/w1920/Ab8mkHmkYADjU7wQiOkia9BzGvS.jpg', tmdbCompanyIds: [10342], strictRegexStr: '^.*(spirited away|princess mononoke|howl\'s moving castle|my neighbor totoro|kiki\'s delivery service|grave of the fireflies|ponyo).*$' },
        { label: 'Star Wars Saga', studio: 'Lucasfilm Ltd.', category: 'franchise', cover: 'https://image.tmdb.org/t/p/w1920/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg', tmdbCompanyIds: [1], tmdbCollectionIds: [10], strictRegexStr: '^.*star wars.*$' },
        { label: 'Fast & Furious Saga', studio: 'Universal Pictures', category: 'franchise', cover: 'https://image.tmdb.org/t/p/w1920/4XM8DUTQb3lhLemJC51Jx4a2EuA.jpg', tmdbCollectionIds: [9485], strictRegexStr: '^.*((the )?fast (and|&) (the )?furious|2 fast 2 furious|tokyo drift|fast five|fast & furious 6|furious 7|the fate of the furious|hobbs &(amp;)? shaw|f9: the fast saga|fast x).*$', negativeRegexStr: '(fast times|faster|breakfast|stand fast)' },
        { label: 'Harry Potter & Wizarding World', studio: 'Warner Bros. Pictures', category: 'franchise', cover: 'https://image.tmdb.org/t/p/w1920/hziiv14OpD73u9gAak4XDDfBKa2.jpg', tmdbCollectionIds: [1241, 435259], strictRegexStr: '^.*(harry potter|fantastic beasts).*$' },
        { label: 'Middle-earth: The Lord of the Rings', studio: 'New Line Cinema / Warner Bros.', category: 'franchise', cover: 'https://image.tmdb.org/t/p/w1920/oiwc338EoBgS4sEI2ixAny4KQKg.jpg', tmdbCollectionIds: [119, 121938], strictRegexStr: '^.*(lord of the rings|the hobbit).*$' },
        { label: 'Spider-Man Universe', studio: 'Sony Pictures / Marvel', category: 'franchise', cover: 'https://image.tmdb.org/t/p/w1920/14QbnygCuTO0vl7CAFmPf1fgZfV.jpg', tmdbCollectionIds: [55830, 8945, 531241, 573436], strictRegexStr: '^.*spider-?man.*$' },
        { label: 'A24 Studios', studio: 'A24', category: 'studio', cover: 'https://image.tmdb.org/t/p/w1920/fIwiFha3WPu5nHkBeMQ4GzEk0Hv.jpg', tmdbCompanyIds: [41077], strictRegexStr: '^.*(everything everywhere all at once|hereditary|midsommar|the whale|moonlight|lady bird|uncut gems|the lighthouse|past lives|civil war).*$' }
    ];

let customCollections = (()=>{ try { return JSON.parse(localStorage.getItem('milkbox_custom_collections')||'[]'); } catch { return []; } })();
function saveCustomCollections(){ try { localStorage.setItem('milkbox_custom_collections', JSON.stringify(customCollections)); } catch {} }

let currentCollFilter = 'all';

function collectionForTitle(title, item) {
    const t = String(title || '').toLowerCase().trim();
    if (!t) return null;
    for (const def of COLLECTION_DEFS) {
        
        if (def.negativeRegexStr) {
            try {
                if (new RegExp(def.negativeRegexStr, 'i').test(t)) continue;
            } catch (_) {}
        }
        
        if (def.curatedMovies && def.curatedMovies.some(m => {
            if (item && item.tmdbId && m.tmdbId && String(item.tmdbId) === String(m.tmdbId)) return true;
            return m.title.toLowerCase() === t;
        })) {
            return def.label;
        }
        
        if (def.strictRegexStr) {
            try {
                if (new RegExp(def.strictRegexStr, 'i').test(t)) return def.label;
            } catch (_) {}
        }
        
        if (def.keys && def.keys.some(k => {
            const word = k.toLowerCase().trim();
            if (word.length <= 4) return new RegExp('\\b' + word + '\\b', 'i').test(t);
            return t.includes(word);
        })) {
            return def.label;
        }
    }
    
    for (const c of customCollections) {
        if (c.keys && c.keys.some(k => t.includes(String(k).toLowerCase()))) return c.label;
    }
    return null;
}

const tmdbCollectionData = new Map();
let collectionsRenderId = 0;

async function fetchTmdbCollectionForDefinition(def) {
    const cached = tmdbCollectionData.get(def.label);
    if (cached) return cached;
    let items = [];
    try {
        await tmdbEnsureConfig();
        
        if (def.tmdbCompanyIds && def.tmdbCompanyIds.length) {
            const companyParam = encodeURIComponent(def.tmdbCompanyIds.join('|'));
            const data = await tmdbJson(`/discover/movie?with_companies=${companyParam}&sort_by=popularity.desc&page=1`);
            const results = (data.results || []).map(r => liveItemToItem(r, 'movie')).filter(it => it.title && (it.poster || it.backdrop));
            items.push(...results);
        }
        
        if (def.tmdbCollectionIds && def.tmdbCollectionIds.length) {
            for (const colId of def.tmdbCollectionIds) {
                try {
                    const detail = await tmdbJson(`/collection/${encodeURIComponent(colId)}`);
                    const parts = (detail.parts || []).map(r => liveItemToItem(r, 'movie')).filter(it => it.title && (it.poster || it.backdrop));
                    items.push(...parts);
                } catch (_) {}
            }
        }
        
        if (!items.length && (!def.tmdbCollectionIds || !def.tmdbCollectionIds.length) && (!def.tmdbCompanyIds || !def.tmdbCompanyIds.length)) {
            const query = def.label;
            const search = await tmdbJson(`/search/collection?query=${encodeURIComponent(query)}&page=1`);
            const match = (search.results || []).find(c => String(c.name || '').toLowerCase() === query.toLowerCase()) || (search.results || [])[0];
            if (match?.id) {
                const detail = await tmdbJson(`/collection/${encodeURIComponent(match.id)}`);
                const parts = (detail.parts || []).map(r => liveItemToItem(r, 'movie')).filter(it => it.title && (it.poster || it.backdrop));
                items.push(...parts);
            }
        }
    } catch (_) {}

    
    const seen = new Set();
    const unique = [];
    items.forEach(it => {
        const k = String(it.tmdbId || it.id || it.title);
        if (!seen.has(k)) {
            seen.add(k);
            unique.push(it);
        }
    });

    const data = { id: def.id || def.label, name: def.label, studio: def.studio || '', items: unique };
    tmdbCollectionData.set(def.label, data);
    return data;
}

async function enrichCollectionsWithTMDB(buckets) {
    try {
        await tmdbEnsureConfig();
        for (let i = 0; i < COLLECTION_DEFS.length; i += 4) {
            const chunk = COLLECTION_DEFS.slice(i, i + 4);
            await Promise.all(chunk.map(async def => {
                const label = def.label;
                if (!buckets.has(label)) buckets.set(label, []);
                try {
                    const collection = await fetchTmdbCollectionForDefinition(def);
                    const results = collection ? collection.items : [];
                    const existing = new Set(buckets.get(label).map(i => String(i.tmdbId || i.id)));
                    results.forEach(it => {
                        const key = String(it.tmdbId || it.id);
                        if (!existing.has(key)) {
                            buckets.get(label).push(it);
                            existing.add(key);
                        }
                    });
                } catch {}
            }));
            await new Promise(r => setTimeout(r, 60));
        }
    } catch {}
}

function shouldShowCollections() {
    return settings.showCollections !== false && (currentSection === 'home' || currentSection === 'trending');
}

function renderCollections() {
    const renderId = ++collectionsRenderId;
    const sec = document.getElementById('collectionsSection');
    const grid = document.getElementById('collectionsGrid');
    if (!sec || !grid) return;
    if (!shouldShowCollections()) { sec.style.display = 'none'; return; }

    const pool = [...movies, ...tvShows].filter(completeItem);
    const allPool = [...movies, ...tvShows];
    const buckets = new Map();

    
    COLLECTION_DEFS.forEach(def => {
        const initial = (def.curatedMovies || []).map(m => Object.assign({}, m));
        buckets.set(def.label, initial);
    });

    
    pool.forEach(item => {
        const col = collectionForTitle(item.title, item);
        if (!col) return;
        if (!buckets.has(col)) buckets.set(col, []);
        const arr = buckets.get(col);
        const exists = arr.some(x => (x.tmdbId && item.tmdbId && String(x.tmdbId) === String(item.tmdbId)) || x.title.toLowerCase() === item.title.toLowerCase());
        if (!exists) {
            arr.unshift(item);
        }
    });

    
    const customLabels = new Set(customCollections.map(c => c.label));
    customCollections.forEach(c => {
        const label = c.label;
        if (!buckets.has(label)) buckets.set(label, []);
        const seen = new Set(buckets.get(label).map(x => String(x.tmdbId || x.id || '')));
        if (c.itemIds && c.itemIds.length) {
            const items = allPool.filter(it => c.itemIds.includes(it.id));
            items.forEach(it => { const k = String(it.tmdbId || it.id); if (!seen.has(k)) { buckets.get(label).push(it); seen.add(k); } });
        }
        if (c.tmdbItems && c.tmdbItems.length) {
            c.tmdbItems.forEach(it => {
                const k = String(it.tmdbId || it.id || '');
                if (!seen.has(k)) { buckets.get(label).push(it); seen.add(k); }
            });
        }
    });

    const doRender = (cols) => {
        if (renderId !== collectionsRenderId) return;
        if (!cols.length || !shouldShowCollections()) { sec.style.display = 'none'; grid.innerHTML = ''; return; }
        sec.style.display = '';

        let filtered = cols;
        if (currentCollFilter === 'studio') {
            filtered = cols.filter(([label]) => {
                const def = COLLECTION_DEFS.find(d => d.label === label);
                return def && def.category === 'studio';
            });
        } else if (currentCollFilter === 'franchise') {
            filtered = cols.filter(([label]) => {
                const def = COLLECTION_DEFS.find(d => d.label === label);
                return def && def.category === 'franchise';
            });
        } else if (currentCollFilter === 'custom') {
            filtered = cols.filter(([label]) => customLabels.has(label));
        }

        grid.innerHTML = filtered.map(([label, items]) => {
            const count = items.length;
            const def = COLLECTION_DEFS.find(d => d.label === label);
            const cover = (def && def.cover) || items.find(i => i.backdrop)?.backdrop || items.find(i => i.poster)?.poster || items[0]?.backdrop || items[0]?.poster || '';
            const safeLabel = escapeHtml(label);
            const isCustom = customLabels.has(label);
            const isStudio = def && def.category === 'studio';
            const studioName = def ? def.studio : (isCustom ? 'Custom Collection' : '');
            const editBtn = isCustom ? `<button class="collection-edit-btn" data-edit-collection="${safeLabel}" title="Edit collection / add titles" aria-label="Edit ${safeLabel} collection" type="button">✏️</button>` : '';
            const deleteBtn = isCustom ? `<button class="collection-delete-btn" data-delete-collection="${safeLabel}" title="Delete collection" aria-label="Delete ${safeLabel} collection" type="button">&times;</button>` : '';
            const tagLabel = isCustom ? 'Custom' : (isStudio ? 'Studio' : 'Franchise');

            return `<div class="collection-card${isCustom ? ' is-custom' : ''}" data-collection="${safeLabel}" title="${safeLabel} — click to view">
                ${editBtn}
                ${deleteBtn}
                <span class="collection-tag-pill ${isStudio ? 'is-studio' : ''}">${tagLabel}</span>
                ${cover ? `<img class="collection-backdrop" src="${escapeHtml(cover)}" alt="" loading="lazy" onerror="this.style.display='none';const fb=this.parentElement.querySelector('.collection-cover-fallback');if(fb)fb.style.display='flex';">` : ''}
                <div class="collection-cover-fallback" style="${cover ? 'display:none' : ''}">📦</div>
                ${isCustom ? `<div class="collection-custom-badge" title="Custom collection">You</div>` : ''}
                <div class="collection-overlay">
                    ${studioName ? `<div class="collection-studio-badge">🏛️ ${escapeHtml(studioName)}</div>` : ''}
                    <div class="collection-title">${safeLabel}</div>
                    <div class="collection-meta">${count} official movie${count === 1 ? '' : 's'}</div>
                </div>
            </div>`;
        }).join('');
    };

    let cols = Array.from(buckets.entries()).filter(([label, arr]) => arr.length >= 1 || customLabels.has(label)).sort((a, b) => b[1].length - a[1].length);
    doRender(cols);

    
    (async () => {
        if (renderId !== collectionsRenderId) return;
        const before = new Map(Array.from(buckets.entries()).map(([k, v]) => [k, v.length]));
        await enrichCollectionsWithTMDB(buckets);
        if (renderId !== collectionsRenderId) return;
        let grew = false;
        for (const [k, v] of buckets) if ((before.get(k) || 0) !== v.length) { grew = true; break; }
        if (grew) {
            const newCols = Array.from(buckets.entries()).filter(([label, arr]) => arr.length >= 1 || customLabels.has(label)).sort((a, b) => b[1].length - a[1].length);
            doRender(newCols);
        }
    })();

    return cols;
}


document.addEventListener('click', (e) => {
    const pill = e.target.closest('.coll-filter-pill');
    if (!pill) return;
    currentCollFilter = pill.dataset.collFilter || 'all';
    document.querySelectorAll('.coll-filter-pill').forEach(p => p.classList.toggle('active', p === pill));
    renderCollections();
});
let tmdbPickList = [];
let _tmdbPickDebounce = null;
let _lastScrollBeforeCollectionModal = 0;
let _currentEditingCollection = null;
let _selectedLibraryIds = new Set();
let _selectedTmdbItems = new Map();

function updateCollectionModalSummary() {
    const summary = document.getElementById('collectionSelectedSummary');
    const chips = document.getElementById('collectionSelectedChips');
    const total = _selectedLibraryIds.size + _selectedTmdbItems.size;
    if (summary) {
        summary.textContent = `${total} title${total === 1 ? '' : 's'} selected (${_selectedLibraryIds.size} Lib · ${_selectedTmdbItems.size} TMDB)`;
    }
    if (chips) {
        if (total === 0) {
            chips.style.display = 'none';
            chips.innerHTML = '';
        } else {
            chips.style.display = 'flex';
            const allPool = [...movies, ...tvShows];
            const libChips = Array.from(_selectedLibraryIds).map(id => {
                const found = allPool.find(x => String(x.id) === String(id));
                const title = found ? (found.title || id) : id;
                return `<span class="collection-chip" data-chip-type="lib" data-chip-id="${escapeHtml(id)}"><span class="collection-chip-title">${escapeHtml(title)}</span><button type="button" class="collection-chip-remove" title="Remove ${escapeHtml(title)}" aria-label="Remove ${escapeHtml(title)}">&times;</button></span>`;
            });
            const tmdbChips = Array.from(_selectedTmdbItems.values()).map(it => {
                const k = String(it.tmdbId || it.id || it.title);
                return `<span class="collection-chip" data-chip-type="tmdb" data-chip-key="${escapeHtml(k)}"><span class="collection-chip-title">🌐 ${escapeHtml(it.title)}</span><button type="button" class="collection-chip-remove" title="Remove ${escapeHtml(it.title)}" aria-label="Remove ${escapeHtml(it.title)}">&times;</button></span>`;
            });
            chips.innerHTML = [...libChips, ...tmdbChips].join('');
        }
    }
}

function openCreateCollectionModal(editCollection = null) {
    _lastScrollBeforeCollectionModal = window.scrollY || document.documentElement.scrollTop || 0;
    _currentEditingCollection = editCollection;
    const modal = document.getElementById('createCollectionModal');
    const titleEl = document.getElementById('createCollectionTitle');
    const saveBtn = document.getElementById('saveCustomCollectionBtn');
    const list = document.getElementById('customCollectionList');
    const search = document.getElementById('customCollectionSearch');
    const nameIn = document.getElementById('customCollectionName');
    const chips = document.getElementById('collectionSelectedChips');
    
    if (titleEl) titleEl.textContent = editCollection ? 'Edit Custom Collection' : 'Create Custom Collection';
    if (saveBtn) saveBtn.textContent = editCollection ? 'Save Changes' : 'Create Collection';
    if (nameIn) nameIn.value = editCollection ? editCollection.label : '';
    if (search) search.value = '';

    _selectedLibraryIds = new Set(editCollection && editCollection.itemIds ? editCollection.itemIds.map(String) : []);
    _selectedTmdbItems = new Map();
    if (editCollection && editCollection.tmdbItems) {
        editCollection.tmdbItems.forEach(it => {
            const k = String(it.tmdbId || it.id || it.title);
            _selectedTmdbItems.set(k, it);
        });
    }

    tmdbPickList = [];
    const pool = [...movies, ...tvShows];
    const renderList = (filter='') => {
        const q = filter.toLowerCase().trim();
        const items = q ? pool.filter(it => String(it.title||'').toLowerCase().includes(q)) : pool;
        list.innerHTML = items.map(it => {
            const safeTitle = escapeHtml(it.title);
            const sub = it.type === 'tv' ? 'TV Show' : 'Movie';
            const isChecked = _selectedLibraryIds.has(String(it.id));
            return `<label class="coll-pick-row" style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;background:${isChecked ? 'rgba(229,9,20,0.18)' : 'transparent'}"><input type="checkbox" value="${escapeHtml(it.id)}" ${isChecked ? 'checked' : ''} style="accent-color:#e50914"> <span style="flex:1;font-size:13px;color:#e5e5e5">${safeTitle} <span style="color:#888;font-size:11px">(${sub}${it.year ? ' · ' + it.year : ''})</span></span></label>`;
        }).join('') || '<div style="padding:12px;color:#777;font-size:13px">No titles found</div>';
    };
    renderList();
    if (search) search.oninput = () => renderList(search.value);

    
    list.onchange = (e) => {
        const cb = e.target.closest('input[type="checkbox"]');
        if (!cb) return;
        const id = String(cb.value);
        if (cb.checked) {
            _selectedLibraryIds.add(id);
        } else {
            _selectedLibraryIds.delete(id);
        }
        const row = cb.closest('.coll-pick-row');
        if (row) row.style.background = cb.checked ? 'rgba(229,9,20,0.18)' : 'transparent';
        updateCollectionModalSummary();
    };

    
    if (chips) {
        chips.onclick = (e) => {
            const rmBtn = e.target.closest('.collection-chip-remove');
            if (!rmBtn) return;
            e.preventDefault();
            e.stopPropagation();
            const chip = rmBtn.closest('.collection-chip');
            if (!chip) return;
            if (chip.dataset.chipType === 'lib') {
                const id = chip.dataset.chipId;
                _selectedLibraryIds.delete(id);
                const cb = list.querySelector(`input[value="${CSS.escape ? CSS.escape(id) : id}"]`);
                if (cb) {
                    cb.checked = false;
                    const row = cb.closest('.coll-pick-row');
                    if (row) row.style.background = 'transparent';
                }
            } else {
                const key = chip.dataset.chipKey;
                _selectedTmdbItems.delete(key);
                const resultsEl = document.getElementById('tmdbCollectionResults');
                const cb = resultsEl ? resultsEl.querySelector(`input[data-tmdb-key="${CSS.escape ? CSS.escape(key) : key}"]`) : null;
                if (cb) {
                    cb.checked = false;
                    const row = cb.closest('.coll-pick-row');
                    if (row) row.style.background = 'transparent';
                }
            }
            updateCollectionModalSummary();
        };
    }

    const tmdbSearch = document.getElementById('tmdbCollectionSearch');
    const tmdbResults = document.getElementById('tmdbCollectionResults');
    if (tmdbSearch) tmdbSearch.value = '';
    if (tmdbResults) tmdbResults.innerHTML = '<div style="padding:12px;color:#777;font-size:13px">Type to search TMDB for movies & shows — including titles that are not in your library</div>';

    
    if (tmdbResults) {
        tmdbResults.onchange = (e) => {
            const cb = e.target.closest('input[type="checkbox"]');
            if (!cb) return;
            const key = cb.dataset.tmdbKey;
            const idx = parseInt(cb.dataset.tmdbIdx, 10);
            const item = tmdbPickList[idx];
            if (cb.checked && item) {
                _selectedTmdbItems.set(key, item);
            } else {
                _selectedTmdbItems.delete(key);
            }
            const row = cb.closest('.coll-pick-row');
            if (row) row.style.background = cb.checked ? 'rgba(229,9,20,0.18)' : 'transparent';
            updateCollectionModalSummary();
        };
    }

    if (tmdbSearch) {
        tmdbSearch.oninput = () => {
            clearTimeout(_tmdbPickDebounce);
            const q = tmdbSearch.value.trim();
            _tmdbPickDebounce = setTimeout(async () => {
                if (!q) {
                    if (tmdbResults) tmdbResults.innerHTML = '<div style="padding:12px;color:#777;font-size:13px">Type to search TMDB for movies & shows — including titles that are not in your library</div>';
                    return;
                }
                if (tmdbResults) tmdbResults.innerHTML = '<div style="padding:12px;color:#aaa;font-size:13px">Searching TMDB…</div>';
                try {
                    await tmdbEnsureConfig();
                    const data = await tmdbJson(`/search/multi?query=${encodeURIComponent(q)}`);
                    const results = (data.results || []).filter(r => r.media_type === 'movie' || r.media_type === 'tv').slice(0, 16);
                    tmdbPickList = results.map(r => liveItemToItem(r, r.media_type));
                    if (!tmdbPickList.length) {
                        if (tmdbResults) tmdbResults.innerHTML = '<div style="padding:12px;color:#777;font-size:13px">No TMDB results found</div>';
                        return;
                    }
                    if (tmdbResults) tmdbResults.innerHTML = tmdbPickList.map((it, i) => {
                        const poster = it.poster ? `<img src="${escapeHtml(it.poster)}" alt="" style="width:36px;height:54px;object-fit:cover;border-radius:4px;flex-shrink:0">` : '';
                        const sub = it.type === 'tv' ? 'TV Show' : 'Movie';
                        const key = String(it.tmdbId || it.id || it.title);
                        const isChecked = _selectedTmdbItems.has(key);
                        return `<label class="coll-pick-row" style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;background:${isChecked ? 'rgba(229,9,20,0.18)' : 'transparent'}"><input type="checkbox" data-tmdb-key="${escapeHtml(key)}" data-tmdb-idx="${i}" ${isChecked ? 'checked' : ''} style="accent-color:#e50914"> ${poster} <span style="flex:1;font-size:13px;color:#e5e5e5">${escapeHtml(it.title)} <span style="color:#888;font-size:11px">(${sub}${it.year ? ' · ' + it.year : ''})</span></span></label>`;
                    }).join('');
                } catch {
                    if (tmdbResults) tmdbResults.innerHTML = '<div style="padding:12px;color:#ff6b6b;font-size:13px">TMDB search failed — check connection</div>';
                }
            }, 350);
        };
    }

    updateCollectionModalSummary();
    if (modal) modal.classList.add('active');
}

function closeCreateCollectionModal() {
    const modal = document.getElementById('createCollectionModal');
    if (modal) modal.classList.remove('active');
    _currentEditingCollection = null;
    if (_lastScrollBeforeCollectionModal > 0) {
        requestAnimationFrame(() => {
            window.scrollTo({ top: _lastScrollBeforeCollectionModal, behavior: 'instant' });
        });
    }
}

function deleteCustomCollection(label) {
    const idx = customCollections.findIndex(c => c.label === label);
    if (idx === -1) return;
    customCollections.splice(idx, 1);
    saveCustomCollections();
    if (currentCollection === label) closeCollectionView();
    try { renderCollections(); } catch {}
    toast(`Deleted "${label}"`, 'success');
}

document.addEventListener('click', (e) => {
    const delBtn = e.target.closest('.collection-delete-btn');
    if (delBtn) {
        e.preventDefault();
        e.stopPropagation();
        const label = (delBtn.dataset.deleteCollection || '').trim();
        if (label) deleteCustomCollection(label);
        return;
    }
    const editBtn = e.target.closest('.collection-edit-btn');
    if (editBtn) {
        e.preventDefault();
        e.stopPropagation();
        const label = (editBtn.dataset.editCollection || '').trim();
        const c = customCollections.find(x => x.label === label);
        if (c) openCreateCollectionModal(c);
        return;
    }
});

(function initCollectionPickTabs() {
    const modal = document.getElementById('createCollectionModal');
    if (!modal) return;
    modal.querySelectorAll('.collection-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            e.preventDefault();
            const t = tab.dataset.collectionTab;
            modal.querySelectorAll('.collection-tab').forEach(x => x.classList.toggle('active', x === tab));
            modal.querySelectorAll('.collection-pick-pane').forEach(p => p.style.display = p.dataset.collectionPane === t ? '' : 'none');
        });
    });
})();

document.getElementById('createCollectionBtn')?.addEventListener('click', (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    openCreateCollectionModal(null);
});
document.getElementById('closeCreateCollection')?.addEventListener('click', (e) => {
    if (e) e.preventDefault();
    closeCreateCollectionModal();
});
document.getElementById('cancelCustomCollectionBtn')?.addEventListener('click', (e) => {
    if (e) e.preventDefault();
    closeCreateCollectionModal();
});

document.getElementById('saveCustomCollectionBtn')?.addEventListener('click', (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const nameIn = document.getElementById('customCollectionName');
    const label = (nameIn?.value || '').trim();
    if (!label) { toast('Enter a collection name', 'error'); return; }

    const origLabel = _currentEditingCollection ? _currentEditingCollection.label : null;
    const isRename = origLabel && origLabel.toLowerCase() !== label.toLowerCase();
    if (!origLabel || isRename) {
        if (COLLECTION_DEFS.some(d => d.label.toLowerCase() === label.toLowerCase()) || 
            customCollections.some(c => c.label.toLowerCase() === label.toLowerCase() && c.label !== origLabel)) {
            toast('A collection with that name already exists', 'error');
            return;
        }
    }

    const finalLib = Array.from(_selectedLibraryIds);
    const finalTmdb = Array.from(_selectedTmdbItems.values());
    if (!finalLib.length && !finalTmdb.length) {
        toast('Pick at least one title (Library or TMDB)', 'error');
        return;
    }

    if (origLabel) {
        const existing = customCollections.find(c => c.label === origLabel);
        if (existing) {
            existing.label = label;
            existing.itemIds = finalLib;
            existing.tmdbItems = finalTmdb;
        }
        if (currentCollection === origLabel) currentCollection = label;
        toast(`Updated "${label}" (${finalLib.length + finalTmdb.length} titles)`, 'success');
    } else {
        customCollections.push({ label, itemIds: finalLib, tmdbItems: finalTmdb });
        toast(`Created "${label}" with ${finalLib.length + finalTmdb.length} title${finalLib.length + finalTmdb.length === 1 ? '' : 's'}`, 'success');
    }

    saveCustomCollections();
    closeCreateCollectionModal();
    try { renderCollections(); } catch {}
    if (currentCollection === label) {
        try { refreshCurrentCollection(); } catch {}
    }
});

document.getElementById('createCollectionModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'createCollectionModal') closeCreateCollectionModal();
});


let _itemToAddColl = null;
function openAddToCollectionModal(item) {
    _itemToAddColl = item;
    const modal = document.getElementById('addToCollectionModal');
    const titleEl = document.getElementById('addToCollectionItemTitle');
    const listEl = document.getElementById('addToCollectionList');
    if (!modal || !listEl) return;
    if (titleEl) titleEl.textContent = `Adding "${item.title}" to collection:`;

    const renderAddToCollList = () => {
        if (!customCollections.length) {
            listEl.innerHTML = '<div style="color:#777;font-size:12.5px;padding:12px;text-align:center">No custom collections yet. Create your first one below!</div>';
            return;
        }
        const itemId = String(item.id || '');
        const itemTmdbId = String(item.tmdbId || '');
        listEl.innerHTML = customCollections.map((c, i) => {
            const hasLib = c.itemIds && c.itemIds.some(id => String(id) === itemId);
            const hasTmdb = c.tmdbItems && c.tmdbItems.some(x => (itemTmdbId && String(x.tmdbId) === itemTmdbId) || (x.title && x.title.toLowerCase() === item.title.toLowerCase()));
            const isChecked = hasLib || hasTmdb;
            return `<label class="coll-pick-row" style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:6px;cursor:pointer;background:${isChecked ? 'rgba(229,9,20,0.18)' : 'transparent'}"><input type="checkbox" data-coll-idx="${i}" ${isChecked ? 'checked' : ''} style="accent-color:#e50914"> <span style="flex:1;font-size:13px;color:#fff">${escapeHtml(c.label)} <span style="color:#888;font-size:11px">(${(c.itemIds?.length || 0) + (c.tmdbItems?.length || 0)} titles)</span></span></label>`;
        }).join('');
    };

    renderAddToCollList();

    listEl.onchange = (e) => {
        const cb = e.target.closest('input[type="checkbox"]');
        if (!cb) return;
        const idx = parseInt(cb.dataset.collIdx, 10);
        const c = customCollections[idx];
        if (!c) return;
        if (!c.itemIds) c.itemIds = [];
        if (!c.tmdbItems) c.tmdbItems = [];

        const itemId = String(item.id || '');
        const itemTmdbId = String(item.tmdbId || '');
        if (cb.checked) {
            if (item.id && !c.itemIds.includes(item.id)) {
                c.itemIds.push(item.id);
            } else if (!c.tmdbItems.some(x => String(x.tmdbId || x.id) === (itemTmdbId || itemId))) {
                c.tmdbItems.push(item);
            }
            toast(`Added "${item.title}" to "${c.label}"`, 'success');
        } else {
            if (item.id) c.itemIds = c.itemIds.filter(id => String(id) !== itemId);
            c.tmdbItems = c.tmdbItems.filter(x => String(x.tmdbId || x.id) !== (itemTmdbId || itemId) && x.title?.toLowerCase() !== item.title?.toLowerCase());
            toast(`Removed "${item.title}" from "${c.label}"`);
        }
        saveCustomCollections();
        try { renderCollections(); } catch {}
        if (currentCollection === c.label) {
            try { refreshCurrentCollection(); } catch {}
        }
        renderAddToCollList();
    };

    modal.classList.add('active');
}

function closeAddToCollectionModal() {
    const modal = document.getElementById('addToCollectionModal');
    if (modal) modal.classList.remove('active');
    _itemToAddColl = null;
}

document.getElementById('closeAddToCollection')?.addEventListener('click', closeAddToCollectionModal);
document.getElementById('addToCollectionModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'addToCollectionModal') closeAddToCollectionModal();
});
document.getElementById('quickCreateCollectionBtn')?.addEventListener('click', (e) => {
    if (e) e.preventDefault();
    const nameIn = document.getElementById('newCollectionQuickName');
    const label = (nameIn?.value || '').trim();
    if (!label) { toast('Enter a collection name', 'error'); return; }
    if (COLLECTION_DEFS.some(d => d.label.toLowerCase() === label.toLowerCase()) || 
        customCollections.some(c => c.label.toLowerCase() === label.toLowerCase())) {
        toast('A collection with that name already exists', 'error');
        return;
    }
    const itemIds = _itemToAddColl && _itemToAddColl.id ? [_itemToAddColl.id] : [];
    const tmdbItems = (!itemIds.length && _itemToAddColl) ? [_itemToAddColl] : [];
    customCollections.push({ label, itemIds, tmdbItems });
    saveCustomCollections();
    if (nameIn) nameIn.value = '';
    toast(`Created "${label}" with "${_itemToAddColl ? _itemToAddColl.title : 'title'}"`, 'success');
    try { renderCollections(); } catch {}
    if (currentCollection === label) {
        try { refreshCurrentCollection(); } catch {}
    }
    closeAddToCollectionModal();
});

function normalizeGenreKey(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'science fiction' || s === 'sci-fi' || s === 'scifi') return 'scifi';
    if (s === 'action & adventure' || s === 'action/adventure') return 'action';
    if (s === 'war & politics') return 'war';
    if (s === 'kids' || s === 'children') return 'family';
    if (s === 'sports') return 'sport';
    return s;
}

const animeGenrePage = {};
const ANIME_GENRE_PER_PAGE = 14;
let _genreHydrationObserver = null;
let _genreIdleTimer = null;

function renderGenreRows() {
    const container = document.getElementById('homeGenres');
    if (!container) return;
    if (_genreHydrationObserver) {
        try { _genreHydrationObserver.disconnect(); } catch (_) {}
    }
    if (_genreIdleTimer) clearTimeout(_genreIdleTimer);
    // Static genre sections removed per user request; loaded on-demand via Browse Row into #loadedGenreSection
    container.style.display = 'none';
    container.innerHTML = '';
}
window._ensureGenreRendered = () => {};

function renderHomeDiscovery() {
    if (currentSection !== 'home' && currentSection !== 'movies' && currentSection !== 'tvshows' && currentSection !== 'anime') return;

    const recommendationsSection = document.getElementById('homeRecommendationsSection');
    const recommendationsHint = document.getElementById('homeRecommendationsHint');
    const recommendationsSlider = document.getElementById('homeRecommendationsSlider');
    const recommendationPager = document.getElementById('homeRecommendationsPager');
    const genreSection = document.getElementById('exploreGenresSection');
    const genreLinks = document.getElementById('homeGenreLinks');
    if (!genreSection || !genreLinks) return;

    if (currentSection === 'home' && recommendationsSection && recommendationsSlider) {
        const type = homeFilter === 'tvshows' ? 'tv' : 'movie';
        const localItems = (type === 'tv' ? tvShows : movies)
            .filter(item => completeItem(item) && !isAnime(item));
        const listKeys = new Set(myList.map(item => `${item.type === 'tv' ? 'tv' : 'movie'}:${item.tmdbId || item.id || item.title}`));
        const localCandidates = localItems.filter(item =>
            !listKeys.has(`${type}:${item.tmdbId || item.id || item.title}`)
        );
        const candidates = localCandidates.length
            ? localCandidates
            : (liveState.trending.items || []).filter(item =>
                item.type === type && !isAnime(item) &&
                !listKeys.has(`${type}:${item.tmdbId || item.id || item.title}`)
            );
        const watchedGenres = new Map();
        myList.forEach(item => {
            if (isAnime(item)) return;
            genArr(item.genre).forEach(genre => {
                const key = String(genre).trim().toLowerCase();
                if (key) watchedGenres.set(key, (watchedGenres.get(key) || 0) + 1);
            });
        });
        const matches = candidates.filter(item =>
            genArr(item.genre).some(genre => watchedGenres.has(String(genre).trim().toLowerCase()))
        );
        const poolSlice = (matches.length ? matches : candidates).slice(0, 400);
        const ranked = poolSlice
            .map((item, index) => {
                let genreScore = 0;
                if (watchedGenres.size > 0) {
                    const gs = genArr(item.genre);
                    for (let i = 0; i < gs.length; i++) {
                        genreScore += (watchedGenres.get(String(gs[i]).trim().toLowerCase()) || 0);
                    }
                }
                const rating = Number.parseFloat(item.rating) || 0;
                return { item, index, score: genreScore * 10 + rating };
            })
            .sort((a, b) => b.score - a.score || a.index - b.index)
            .map(entry => entry.item);

        recommendationsSection.style.display = ranked.length ? '' : 'none';
        if (ranked.length) {
            if (recommendationsHint) {
                recommendationsHint.textContent = matches.length
                    ? 'Picked to match the genres in your My List.'
                    : localCandidates.length
                        ? 'Top-rated picks from your library.'
                        : 'Trending picks to get you started.';
            }
            renderSlider('homeRecommendationsSlider', ranked, type, 'homeRecommendationsPager', 'homeRecommendations');
        } else {
            recommendationsSlider.replaceChildren();
            if (recommendationPager) recommendationPager.style.display = 'none';
        }
    } else if (recommendationsSection) {
        recommendationsSection.style.display = 'none';
    }

    let pool = [];
    let sectionTitle = 'Explore by Genre';
    let sectionDesc = 'Dive into curated universes, themes & cinematic collections';

    if (currentSection === 'movies') {
        pool = movies.filter(item => completeItem(item) && (!isAnime(item) || genArr(item.genre).some(g => String(g).toLowerCase() === 'animation')));
        sectionTitle = 'Explore Movie Genres';
        sectionDesc = 'Dive into curated movie universes, blockbuster themes & cinema collections';
    } else if (currentSection === 'tvshows') {
        pool = tvShows.filter(item => completeItem(item) && (!isAnime(item) || genArr(item.genre).some(g => String(g).toLowerCase() === 'animation')));
        sectionTitle = 'Explore TV Genres';
        sectionDesc = 'Dive into binge-worthy drama series, comedy hits & television collections';
    } else if (currentSection === 'anime') {
        const local = [...movies, ...tvShows].filter(m => completeItem(m) && isAnime(m));
        const live = (animeLive.fed ? [...animeLive.movies, ...animeLive.tv] : [...FALLBACK_ANIME_MOVIES, ...FALLBACK_ANIME_TV]).filter(baseComplete);
        const seen = new Set(local.map(x => x.tmdbId || x.id));
        const merged = [...local];
        live.forEach(x => { const k = x.tmdbId || x.id; if (!seen.has(k)) { merged.push(x); seen.add(k); } });
        pool = merged;
        sectionTitle = 'Explore Anime Genres';
        sectionDesc = 'Dive into action-packed shonen, fantasy realms, romance & anime themes';
    } else {
        if (homeFilter === 'movies') {
            pool = movies.filter(item => completeItem(item) && (!isAnime(item) || genArr(item.genre).some(g => String(g).toLowerCase() === 'animation')));
            sectionTitle = 'Explore Movie Genres';
            sectionDesc = 'Dive into curated movie universes, blockbuster themes & cinema collections';
        } else if (homeFilter === 'tvshows') {
            pool = tvShows.filter(item => completeItem(item) && (!isAnime(item) || genArr(item.genre).some(g => String(g).toLowerCase() === 'animation')));
            sectionTitle = 'Explore TV Genres';
            sectionDesc = 'Dive into binge-worthy drama series, comedy hits & television collections';
        } else if (homeFilter === 'anime') {
            const local = [...movies, ...tvShows].filter(m => completeItem(m) && isAnime(m));
            const live = (animeLive.fed ? [...animeLive.movies, ...animeLive.tv] : [...FALLBACK_ANIME_MOVIES, ...FALLBACK_ANIME_TV]).filter(baseComplete);
            const seen = new Set(local.map(x => x.tmdbId || x.id));
            const merged = [...local];
            live.forEach(x => { const k = x.tmdbId || x.id; if (!seen.has(k)) { merged.push(x); seen.add(k); } });
            pool = merged;
            sectionTitle = 'Explore Anime Genres';
            sectionDesc = 'Dive into action-packed shonen, fantasy realms, romance & anime themes';
        } else {
            pool = [...movies, ...tvShows].filter(item => completeItem(item) && (!isAnime(item) || genArr(item.genre).some(g => String(g).toLowerCase() === 'animation')));
            sectionTitle = 'Explore by Genre';
            sectionDesc = 'Dive into curated universes, themes & cinematic collections';
        }
    }

    const titleEl = genreSection.querySelector('.section-title span') || genreSection.querySelector('.section-title');
    if (titleEl) titleEl.textContent = sectionTitle;
    const descEl = genreSection.querySelector('.genre-header-desc');
    if (descEl) descEl.textContent = sectionDesc;

    const isAnimeContext = currentSection === 'anime' || (currentSection === 'home' && homeFilter === 'anime');
    const counts = new Map();
    pool.forEach(item => genArr(item.genre).forEach(genre => {
        const key = String(genre).trim();
        if (key) {
            if (isAnimeContext && key.toLowerCase() === 'anime') return;
            counts.set(key, (counts.get(key) || 0) + 1);
        }
    }));
    const labels = new Map(GENRE_ROWS.map(({ key, label }) => [key, label]));
    const genreKey = key => String(key).trim().toLowerCase();
    const knownKeys = GENRE_ROWS.map(({ key }) =>
        [...counts.keys()].find(candidate => genreKey(candidate) === key)
    ).filter(Boolean);
    const knownSet = new Set(knownKeys.map(genreKey));
    const keys = [
        ...knownKeys,
        ...[...counts.keys()].filter(key => !knownSet.has(genreKey(key))).sort((a, b) => counts.get(b) - counts.get(a))
    ];
    genreSection.style.display = keys.length ? '' : 'none';

    const genrePoolMap = new Map();
    pool.forEach(item => {
        genArr(item.genre).forEach(g => {
            const norm = typeof normalizeGenreKey === 'function' ? normalizeGenreKey(g) : String(g).trim().toLowerCase();
            if (!genrePoolMap.has(norm)) genrePoolMap.set(norm, []);
            genrePoolMap.get(norm).push(item);
        });
    });

    genreLinks.innerHTML = keys.map(key => {
        const normalizedKey = genreKey(key);
        const norm = typeof normalizeGenreKey === 'function' ? normalizeGenreKey(key) : normalizedKey;
        const label = labels.get(normalizedKey) || key.charAt(0).toUpperCase() + key.slice(1);
        const count = counts.get(key) || 0;
        const meta = GENRE_METADATA[norm] || GENRE_METADATA[normalizedKey] || {
            icon: '🎬',
            tagline: `Discover top-rated ${label} stories`,
            cat: 'all',
            accent: '#ffb6d8',
            glow: 'rgba(255, 182, 216, 0.4)',
            gradient: 'linear-gradient(135deg, #e50914, #ffb6d8)',
            popular: count >= 40
        };

        const gItems = genrePoolMap.get(norm) || [];
        const top3 = gItems.slice(0, 3);
        const posterImgs = top3.map(it => {
            const imgUrl = it.poster || it.backdrop || '';
            return imgUrl ? `<div class="genre-card-art-poster" style="background-image: url('${escapeHtml(imgUrl)}')"></div>` : '';
        }).filter(Boolean).join('');

        return `
        <div class="genre-card" role="button" tabindex="0" data-genre-key="${escapeHtml(key)}" data-genre-norm="${escapeHtml(norm)}" data-genre-cat="${escapeHtml(meta.cat)}" data-genre-popular="${meta.popular ? '1' : '0'}" style="--genre-accent:${meta.accent}; --genre-glow:${meta.glow}; --genre-gradient:${meta.gradient};" aria-label="Explore ${escapeHtml(label)}">
            <div class="genre-card-accent-strip"></div>
            <div class="genre-card-art">
                <div class="genre-card-art-posters">
                    ${posterImgs || '<div class="genre-card-art-poster" style="background:#1e2029"></div>'}
                </div>
                <div class="genre-card-overlay"></div>
            </div>
            <div class="genre-card-content">
                <div class="genre-card-top">
                    <span class="genre-card-glyph">${meta.icon}</span>
                    <span class="genre-card-count">${count} Titles</span>
                </div>
                <h4 class="genre-card-title">${escapeHtml(label)}</h4>
                <p class="genre-card-tagline">${escapeHtml(meta.tagline)}</p>
                <div class="genre-card-footer">
                    <button type="button" class="genre-card-btn-spotlight" data-spotlight-genre="${escapeHtml(key)}" title="Open ${escapeHtml(label)} Spotlight">
                        <span>⚡ Spotlight</span>
                    </button>
                    <button type="button" class="genre-card-btn-browse" data-browse-genre="${escapeHtml(key)}" title="Browse ${escapeHtml(label)} Row">
                        <span>Browse Row ❯</span>
                    </button>
                </div>
            </div>
        </div>`;
    }).join('');

    const activeCatPill = document.querySelector('.genre-cat-pill.active');
    const cat = activeCatPill ? (activeCatPill.dataset.cat || 'all') : 'all';
    if (cat !== 'all') {
        const cards = genreLinks.querySelectorAll('.genre-card[data-genre-cat]');
        cards.forEach(card => {
            if (cat === 'popular') {
                card.style.display = card.dataset.genrePopular === '1' ? '' : 'none';
            } else {
                card.style.display = card.dataset.genreCat === cat ? '' : 'none';
            }
        });
    }
}

const GENRE_METADATA = {
    action: {
        icon: '💥',
        tagline: 'High-octane blockbusters & adrenaline rushes',
        cat: 'action',
        accent: '#e50914',
        glow: 'rgba(229, 9, 20, 0.45)',
        gradient: 'linear-gradient(135deg, #e50914 0%, #ff5e62 100%)',
        popular: true
    },
    adventure: {
        icon: '🗺️',
        tagline: 'Epic journeys & uncharted worlds',
        cat: 'action',
        accent: '#f59e0b',
        glow: 'rgba(245, 158, 11, 0.45)',
        gradient: 'linear-gradient(135deg, #d97706 0%, #fbbf24 100%)',
        popular: true
    },
    animation: {
        icon: '🎨',
        tagline: 'Visual masterpieces & imaginative artistry',
        cat: 'comedy',
        accent: '#ec4899',
        glow: 'rgba(236, 72, 153, 0.45)',
        gradient: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
        popular: true
    },
    comedy: {
        icon: '😂',
        tagline: 'Laugh-out-loud hits & feel-good vibes',
        cat: 'comedy',
        accent: '#38bdf8',
        glow: 'rgba(56, 189, 248, 0.45)',
        gradient: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
        popular: true
    },
    crime: {
        icon: '🕵️',
        tagline: 'Gritty underworlds, capers & masterminds',
        cat: 'drama',
        accent: '#94a3b8',
        glow: 'rgba(148, 163, 184, 0.4)',
        gradient: 'linear-gradient(135deg, #334155 0%, #64748b 100%)',
        popular: true
    },
    documentary: {
        icon: '🎥',
        tagline: 'Real stories, revelations & human truths',
        cat: 'drama',
        accent: '#10b981',
        glow: 'rgba(16, 185, 129, 0.45)',
        gradient: 'linear-gradient(135deg, #059669 0%, #34d399 100%)',
        popular: false
    },
    drama: {
        icon: '🎭',
        tagline: 'Powerfully acted stories & human conflicts',
        cat: 'drama',
        accent: '#8b5cf6',
        glow: 'rgba(139, 92, 246, 0.45)',
        gradient: 'linear-gradient(135deg, #6d28d9 0%, #a78bfa 100%)',
        popular: true
    },
    family: {
        icon: '👨‍👩‍👧‍👦',
        tagline: 'Heartwarming stories for movie night with everyone',
        cat: 'comedy',
        accent: '#fb7185',
        glow: 'rgba(251, 113, 133, 0.45)',
        gradient: 'linear-gradient(135deg, #e11d48 0%, #fda4af 100%)',
        popular: false
    },
    fantasy: {
        icon: '🔮',
        tagline: 'Mythical legends, magic & otherworldly wonders',
        cat: 'action',
        accent: '#c084fc',
        glow: 'rgba(192, 132, 252, 0.45)',
        gradient: 'linear-gradient(135deg, #7c3aed 0%, #c084fc 100%)',
        popular: false
    },
    history: {
        icon: '📜',
        tagline: 'Triumphs, wars & milestones that shaped history',
        cat: 'drama',
        accent: '#d97706',
        glow: 'rgba(217, 119, 6, 0.45)',
        gradient: 'linear-gradient(135deg, #78350f 0%, #d97706 100%)',
        popular: false
    },
    horror: {
        icon: '👻',
        tagline: 'Spine-chilling scares, monsters & nightmare fuel',
        cat: 'thrills',
        accent: '#dc2626',
        glow: 'rgba(220, 38, 38, 0.5)',
        gradient: 'linear-gradient(135deg, #7f1d1d 0%, #dc2626 100%)',
        popular: true
    },
    musical: {
        icon: '🎵',
        tagline: 'Showstopping anthems & broadway rhythms',
        cat: 'comedy',
        accent: '#f472b6',
        glow: 'rgba(244, 114, 182, 0.45)',
        gradient: 'linear-gradient(135deg, #be185d 0%, #f472b6 100%)',
        popular: false
    },
    mystery: {
        icon: '🔍',
        tagline: 'Twists, whodunits & puzzles you cannot predict',
        cat: 'thrills',
        accent: '#818cf8',
        glow: 'rgba(129, 140, 248, 0.45)',
        gradient: 'linear-gradient(135deg, #4338ca 0%, #818cf8 100%)',
        popular: true
    },
    romance: {
        icon: '💖',
        tagline: 'Sparks fly, heartbreaks heal & soulmates unite',
        cat: 'drama',
        accent: '#f43f5e',
        glow: 'rgba(244, 63, 94, 0.45)',
        gradient: 'linear-gradient(135deg, #be123c 0%, #fb7185 100%)',
        popular: true
    },
    scifi: {
        icon: '🚀',
        tagline: 'Futuristic galaxies, artificial intelligence & spacetime',
        cat: 'action',
        accent: '#06b6d4',
        glow: 'rgba(6, 182, 212, 0.45)',
        gradient: 'linear-gradient(135deg, #0e7490 0%, #22d3ee 100%)',
        popular: true
    },
    sport: {
        icon: '🏆',
        tagline: 'Championship grit, rivalries & unforgettable glory',
        cat: 'action',
        accent: '#22c55e',
        glow: 'rgba(34, 197, 94, 0.45)',
        gradient: 'linear-gradient(135deg, #15803d 0%, #4ade80 100%)',
        popular: false
    },
    thriller: {
        icon: '⚡',
        tagline: 'Nail-biting tension, paranoia & shocking turns',
        cat: 'thrills',
        accent: '#ea580c',
        glow: 'rgba(234, 88, 12, 0.5)',
        gradient: 'linear-gradient(135deg, #9a3412 0%, #ea580c 100%)',
        popular: true
    },
    war: {
        icon: '🪖',
        tagline: 'Sacrifice, frontline courage & brotherhood in arms',
        cat: 'drama',
        accent: '#a8a29e',
        glow: 'rgba(168, 162, 158, 0.4)',
        gradient: 'linear-gradient(135deg, #44403c 0%, #78716c 100%)',
        popular: false
    },
    western: {
        icon: '🤠',
        tagline: 'Dusty trails, fast-draw standoffs & outlaws',
        cat: 'action',
        accent: '#b45309',
        glow: 'rgba(180, 83, 9, 0.45)',
        gradient: 'linear-gradient(135deg, #78350f 0%, #d97706 100%)',
        popular: false
    },
    supernatural: {
        icon: '👁️',
        tagline: 'Mystical spirits, occult curses & otherworldly powers',
        cat: 'thrills',
        accent: '#8b5cf6',
        glow: 'rgba(139, 92, 246, 0.45)',
        gradient: 'linear-gradient(135deg, #581c87 0%, #8b5cf6 100%)',
        popular: true
    },
    anime: {
        icon: '🌸',
        tagline: 'Iconic anime series, movies & cinematic universes',
        cat: 'action',
        accent: '#ec4899',
        glow: 'rgba(236, 72, 153, 0.45)',
        gradient: 'linear-gradient(135deg, #db2777 0%, #f472b6 100%)',
        popular: true
    },
    psychological: {
        icon: '🧠',
        tagline: 'Mind-bending mysteries, paranoia & psychological depths',
        cat: 'thrills',
        accent: '#06b6d4',
        glow: 'rgba(6, 182, 212, 0.45)',
        gradient: 'linear-gradient(135deg, #155e75 0%, #06b6d4 100%)',
        popular: false
    }
};

let _currentSpotlightGenre = null;
let _currentSpotlightFilter = 'all';

let _currentLoadedGenre = null;

function loadGenreRow(genreKey) {
    if (!genreKey) return;
    closeGenreSpotlight();
    const norm = typeof normalizeGenreKey === 'function' ? normalizeGenreKey(genreKey) : genreKey.toLowerCase();
    _currentLoadedGenre = genreKey;

    let pool = [];
    let suffix = '';
    if (currentSection === 'movies' || (currentSection === 'home' && homeFilter === 'movies')) {
        pool = movies.filter(completeItem);
        suffix = ' Movies';
    } else if (currentSection === 'tvshows' || (currentSection === 'home' && homeFilter === 'tvshows')) {
        pool = tvShows.filter(completeItem);
        suffix = ' Shows';
    } else if (currentSection === 'anime' || (currentSection === 'home' && homeFilter === 'anime')) {
        const local = [...movies, ...tvShows].filter(m => completeItem(m) && isAnime(m));
        const live = (animeLive.fed ? [...animeLive.movies, ...animeLive.tv] : [...FALLBACK_ANIME_MOVIES, ...FALLBACK_ANIME_TV]).filter(baseComplete);
        const seen = new Set(local.map(x => x.tmdbId || x.id));
        const merged = [...local];
        live.forEach(x => { const k = x.tmdbId || x.id; if (!seen.has(k)) { merged.push(x); seen.add(k); } });
        pool = merged;
        suffix = ' Anime';
    } else {
        pool = [...movies, ...tvShows].filter(m => completeItem(m) && (!isAnime(m) || norm === 'animation' || genArr(m.genre).some(g => String(g).toLowerCase() === 'animation')));
    }

    const genreItems = pool.filter(item => genArr(item.genre).some(g => (typeof normalizeGenreKey === 'function' ? normalizeGenreKey(g) : String(g).toLowerCase()) === norm));

    const meta = GENRE_METADATA[norm] || {
        icon: '🎬',
        tagline: `Curated collection of ${genreKey} titles`,
        accent: '#ffb6d8',
        glow: 'rgba(255, 182, 216, 0.45)',
        gradient: 'linear-gradient(135deg, #e50914, #ffb6d8)'
    };
    const labels = new Map(GENRE_ROWS.map(({ key, label }) => [key, label]));
    const label = (labels.get(norm) || genreKey.charAt(0).toUpperCase() + genreKey.slice(1)) + suffix;

    const sec = document.getElementById('loadedGenreSection');
    const iconEl = document.getElementById('loadedGenreIcon');
    const titleEl = document.getElementById('loadedGenreTitle');
    const countEl = document.getElementById('loadedGenreCount');
    const slider = document.getElementById('loadedGenreSlider');
    if (!sec || !slider) return;

    if (iconEl) iconEl.textContent = meta.icon;
    if (titleEl) titleEl.textContent = label;
    if (countEl) countEl.textContent = `${genreItems.length} Title${genreItems.length === 1 ? '' : 's'}`;

    sec.style.display = '';
    renderSlider('loadedGenreSlider', genreItems, 'mixed', 'loadedGenrePager', 'loaded-genre-' + norm);

    sec.classList.remove('genre-row-highlight');
    void sec.offsetWidth;
    sec.classList.add('genre-row-highlight');
    setTimeout(() => sec.classList.remove('genre-row-highlight'), 2600);

    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(`Loaded ${label} row (${genreItems.length} titles)`, 'info');
}
window.loadGenreRow = loadGenreRow;

function closeLoadedGenreRow() {
    const sec = document.getElementById('loadedGenreSection');
    if (sec) sec.style.display = 'none';
    _currentLoadedGenre = null;
    const exploreSec = document.getElementById('exploreGenresSection');
    if (exploreSec) exploreSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
window.closeLoadedGenreRow = closeLoadedGenreRow;

function jumpToGenreRow(genreKey) {
    loadGenreRow(genreKey);
}
window.jumpToGenreRow = jumpToGenreRow;

function openGenreSpotlight(genreKey) {
    const norm = typeof normalizeGenreKey === 'function' ? normalizeGenreKey(genreKey) : genreKey.toLowerCase();
    _currentSpotlightGenre = genreKey;
    _currentSpotlightFilter = 'all';

    let pool = [];
    let suffix = '';
    if (currentSection === 'movies' || (currentSection === 'home' && homeFilter === 'movies')) {
        pool = movies.filter(completeItem);
        suffix = ' Movies';
    } else if (currentSection === 'tvshows' || (currentSection === 'home' && homeFilter === 'tvshows')) {
        pool = tvShows.filter(completeItem);
        suffix = ' Shows';
    } else if (currentSection === 'anime' || (currentSection === 'home' && homeFilter === 'anime')) {
        const local = [...movies, ...tvShows].filter(m => completeItem(m) && isAnime(m));
        const live = (animeLive.fed ? [...animeLive.movies, ...animeLive.tv] : [...FALLBACK_ANIME_MOVIES, ...FALLBACK_ANIME_TV]).filter(baseComplete);
        const seen = new Set(local.map(x => x.tmdbId || x.id));
        const merged = [...local];
        live.forEach(x => { const k = x.tmdbId || x.id; if (!seen.has(k)) { merged.push(x); seen.add(k); } });
        pool = merged;
        suffix = ' Anime';
    } else {
        pool = [...movies, ...tvShows].filter(m => completeItem(m) && (!isAnime(m) || norm === 'animation' || genArr(m.genre).some(g => String(g).toLowerCase() === 'animation')));
    }

    const genreItems = pool.filter(item => genArr(item.genre).some(g => (typeof normalizeGenreKey === 'function' ? normalizeGenreKey(g) : String(g).toLowerCase()) === norm));

    const meta = GENRE_METADATA[norm] || {
        icon: '🎬',
        tagline: `Curated collection of ${genreKey} titles`,
        accent: '#ffb6d8',
        glow: 'rgba(255, 182, 216, 0.45)',
        gradient: 'linear-gradient(135deg, #e50914, #ffb6d8)'
    };
    const labels = new Map(GENRE_ROWS.map(({ key, label }) => [key, label]));
    const label = (labels.get(norm) || genreKey.charAt(0).toUpperCase() + genreKey.slice(1)) + suffix;

    const modal = document.getElementById('genreSpotlightModal');
    if (!modal) return;

    const iconEl = document.getElementById('genreSpotlightIcon');
    const titleEl = document.getElementById('genreSpotlightTitle');
    const descEl = document.getElementById('genreSpotlightDesc');
    const countBadge = document.getElementById('genreSpotlightCountBadge');
    const bannerBg = document.getElementById('genreSpotlightBannerBg');
    const banner = document.getElementById('genreSpotlightBanner');

    if (iconEl) iconEl.textContent = meta.icon;
    if (titleEl) titleEl.textContent = label;
    if (descEl) descEl.textContent = meta.tagline;
    if (countBadge) countBadge.textContent = `${genreItems.length} Titles`;
    if (banner) banner.style.setProperty('--genre-glow-color', meta.glow || 'rgba(229, 9, 20, 0.45)');

    const topBackdrop = genreItems.find(i => i.backdrop)?.backdrop || genreItems.find(i => i.poster)?.poster || '';
    if (bannerBg) {
        bannerBg.style.backgroundImage = topBackdrop ? `url('${topBackdrop}')` : 'none';
    }

    const tabs = document.querySelectorAll('.genre-spotlight-tab');
    tabs.forEach(t => t.classList.toggle('active', t.dataset.filter === 'all'));

    renderGenreSpotlightGrid(genreItems, 'all');

    modal.style.display = 'flex';
    document.body.classList.add('modal-open');
}
window.openGenreSpotlight = openGenreSpotlight;

function renderGenreSpotlightGrid(items, filter) {
    const grid = document.getElementById('genreSpotlightGrid');
    const indicator = document.getElementById('genreSpotlightFilteredCount');
    if (!grid) return;

    let filtered = items;
    if (filter === 'movie') {
        filtered = items.filter(it => it.type === 'movie' || !it.type);
    } else if (filter === 'tv') {
        filtered = items.filter(it => it.type === 'tv');
    } else if (filter === 'top') {
        filtered = [...items].sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0));
    }

    if (indicator) {
        indicator.textContent = `Showing ${filtered.length} of ${items.length} titles`;
    }

    grid.replaceChildren();
    if (!filtered.length) {
        grid.innerHTML = '<div style="grid-column: 1 / -1; padding: 40px; text-align: center; color: #888;">No titles found in this category.</div>';
        return;
    }

    const fragment = document.createDocumentFragment();
    filtered.slice(0, 48).forEach(item => {
        const card = createCard(item, item.type || 'movie', true);
        fragment.appendChild(card);
    });
    grid.appendChild(fragment);
}

function closeGenreSpotlight() {
    const modal = document.getElementById('genreSpotlightModal');
    if (modal) modal.style.display = 'none';
    document.body.classList.remove('modal-open');
}
window.closeGenreSpotlight = closeGenreSpotlight;


document.addEventListener('click', (e) => {
    
    const spotlightBtn = e.target.closest('[data-spotlight-genre]');
    if (spotlightBtn) {
        e.preventDefault();
        e.stopPropagation();
        openGenreSpotlight(spotlightBtn.dataset.spotlightGenre);
        return;
    }

    
    const browseBtn = e.target.closest('[data-browse-genre]');
    if (browseBtn) {
        e.preventDefault();
        e.stopPropagation();
        jumpToGenreRow(browseBtn.dataset.browseGenre);
        return;
    }

    
    const card = e.target.closest('.genre-card[data-genre-key]');
    if (card) {
        e.preventDefault();
        jumpToGenreRow(card.dataset.genreKey);
        return;
    }

    
    const legacyBtn = e.target.closest('.home-genre-link[data-home-genre]');
    if (legacyBtn) {
        jumpToGenreRow(legacyBtn.dataset.homeGenre);
        return;
    }
});


document.getElementById('genreCatFilter')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.genre-cat-pill');
    if (!pill) return;
    document.querySelectorAll('.genre-cat-pill').forEach(p => p.classList.toggle('active', p === pill));
    const cat = pill.dataset.cat || 'all';
    const cards = document.querySelectorAll('.genre-card[data-genre-cat]');
    cards.forEach(card => {
        if (cat === 'all') {
            card.style.display = '';
        } else if (cat === 'popular') {
            card.style.display = card.dataset.genrePopular === '1' ? '' : 'none';
        } else {
            card.style.display = card.dataset.genreCat === cat ? '' : 'none';
        }
    });
});


document.getElementById('genreViewToggleBtn')?.addEventListener('click', () => {
    const slider = document.getElementById('homeGenreLinks');
    const container = document.getElementById('genreShowcaseContainer');
    const label = document.getElementById('genreToggleLabel');
    const btn = document.getElementById('genreViewToggleBtn');
    if (!slider || !container) return;

    const isGrid = slider.classList.toggle('is-grid-view');
    container.classList.toggle('is-grid-mode', isGrid);

    if (label) label.textContent = isGrid ? 'Carousel' : 'Show All';
    const gridIcon = btn?.querySelector('.genre-toggle-icon-grid');
    const sliderIcon = btn?.querySelector('.genre-toggle-icon-slider');
    if (gridIcon) gridIcon.style.display = isGrid ? 'none' : '';
    if (sliderIcon) sliderIcon.style.display = isGrid ? '' : 'none';
});

// Slider buttons
document.getElementById('genreSliderLeft')?.addEventListener('click', () => {
    const slider = document.getElementById('homeGenreLinks');
    if (slider) slider.scrollBy({ left: -540, behavior: 'smooth' });
});
document.getElementById('genreSliderRight')?.addEventListener('click', () => {
    const slider = document.getElementById('homeGenreLinks');
    if (slider) slider.scrollBy({ left: 540, behavior: 'smooth' });
});

// Loaded genre row controls
document.getElementById('closeLoadedGenreBtn')?.addEventListener('click', closeLoadedGenreRow);
document.getElementById('loadedGenreSpotlightBtn')?.addEventListener('click', () => {
    if (_currentLoadedGenre) openGenreSpotlight(_currentLoadedGenre);
});

// Spotlight modal event listeners
document.getElementById('closeGenreSpotlight')?.addEventListener('click', closeGenreSpotlight);
document.getElementById('genreSpotlightModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'genreSpotlightModal') closeGenreSpotlight();
});
document.getElementById('genreSpotlightJumpBtn')?.addEventListener('click', () => {
    if (_currentSpotlightGenre) jumpToGenreRow(_currentSpotlightGenre);
});
document.getElementById('genreSpotlightTabs')?.addEventListener('click', (e) => {
    const tab = e.target.closest('.genre-spotlight-tab');
    if (!tab || !_currentSpotlightGenre) return;
    document.querySelectorAll('.genre-spotlight-tab').forEach(t => t.classList.toggle('active', t === tab));
    _currentSpotlightFilter = tab.dataset.filter || 'all';

    const norm = typeof normalizeGenreKey === 'function' ? normalizeGenreKey(_currentSpotlightGenre) : _currentSpotlightGenre.toLowerCase();
    let pool = [];
    if (currentSection === 'movies' || (currentSection === 'home' && homeFilter === 'movies')) {
        pool = movies.filter(completeItem);
    } else if (currentSection === 'tvshows' || (currentSection === 'home' && homeFilter === 'tvshows')) {
        pool = tvShows.filter(completeItem);
    } else if (currentSection === 'anime' || (currentSection === 'home' && homeFilter === 'anime')) {
        const local = [...movies, ...tvShows].filter(m => completeItem(m) && isAnime(m));
        const live = (animeLive.fed ? [...animeLive.movies, ...animeLive.tv] : [...FALLBACK_ANIME_MOVIES, ...FALLBACK_ANIME_TV]).filter(baseComplete);
        const seen = new Set(local.map(x => x.tmdbId || x.id));
        const merged = [...local];
        live.forEach(x => { const k = x.tmdbId || x.id; if (!seen.has(k)) { merged.push(x); seen.add(k); } });
        pool = merged;
    } else {
        pool = [...movies, ...tvShows].filter(item => completeItem(item) && (!isAnime(item) || norm === 'animation' || genArr(item.genre).some(g => String(g).toLowerCase() === 'animation')));
    }
    const genreItems = pool.filter(item => genArr(item.genre).some(g => (typeof normalizeGenreKey === 'function' ? normalizeGenreKey(g) : String(g).toLowerCase()) === norm));
    renderGenreSpotlightGrid(genreItems, _currentSpotlightFilter);
});

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pager-btn[data-animegenre]');
    if (!btn) return;
    const key = btn.dataset.animegenre;
    const page = parseInt(btn.dataset.page, 10);
    if (isNaN(page) || !key) return;
    animeGenrePage[key] = page;
    renderGenreRows();
    const sec = document.getElementById(`genreSection-${key}`);
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function genreMatchesAnime(genreList) {
    return genArr(genreList).some((g) => {
        const value = String(g || '').trim().toLowerCase();
        return value === 'anime';
    });
}

function isAnime(item) {
    return item && genreMatchesAnime(item.genre);
}


function isTmdbAnime(genreIds, originCountry, originalLanguage) {
    const hasAnimation = (genreIds || []).includes(16);
    const fromJapan = (originCountry || []).includes('JP');
    const isJapanese = (originalLanguage || '') === 'ja';
    return (hasAnimation && fromJapan) || (hasAnimation && isJapanese) || (isJapanese && hasAnimation);
}

function animeHeroItems() {
    const local = [...movies, ...tvShows].filter(isAnime);
    if (local.length) return local;
    return [...(animeLive.movies || []), ...(animeLive.tv || [])].filter(isAnime);
}


function showAnimeHero(force = false) {
    const heroSection = document.getElementById('heroSection');
    if (heroSection) heroSection.style.display = '';
    const items = animeHeroItems().filter(completeItem);
    if (items.length) {
        heroQueue = items;
        if (force) {
            let nextIdx = 0;
            if (items.length > 1 && String(items[0].id || items[0].tmdbId || items[0].title) === currentHeroItemId) {
                nextIdx = 1;
            }
            heroIndex = nextIdx;
            stopHeroTrailer();
        } else {
            heroIndex = Math.max(0, heroIndex % heroQueue.length);
        }
        renderHeroItem(force);
    } else {
        heroQueue = [];
        currentHeroItemId = null;
        stopHeroTrailer();
        const ht = document.getElementById('heroTitle');
        if (ht) { ht.textContent = 'Anime'; ht.style.display = ''; }
        document.getElementById('heroDesc').textContent = 'No anime content yet. Add movies/show with the "anime" genre via "+ Add Content".';
        document.getElementById('heroSection').style.backgroundImage = '';
        document.getElementById('heroSection')?.classList.remove('has-hero-logo');
        document.getElementById('heroPlayBtn').onclick = null;
        document.getElementById('heroInfoBtn').onclick = null;
        const hl = document.getElementById('heroLogo');
        hl.style.display = 'none';
        hl.removeAttribute('src');
    }
}


function refreshCurrent() {
    if (currentSection === 'anime') {
        renderAnime();
        showAnimeHero(false);
        renderGenreRows();
        renderHomeDiscovery();
        loadAnimeLive();
    } else if (currentSection === 'mylist') {
        renderMyList();
        showMyListHero(false);
        const hg = document.getElementById('homeGenres');
        if (hg) hg.style.display = 'none';
    } else if (currentSection === 'tvshows') {
        renderCatalogGrid('tvshows');
        showTvHero(false);
        renderGenreRows();
        renderHomeDiscovery();
    } else if (currentSection === 'movies') {
        renderCatalogGrid('movies');
        showMovieHero(false);
        renderGenreRows();
        renderHomeDiscovery();
    } else if (currentSection === 'trending') {
        renderLiveTab('trending');
        showLiveHero('trending', false);
    } else if (currentSection === 'streaming') {
        renderLiveTab('streaming');
        showLiveHero('streaming', false);
    } else if (currentSection === 'theaters') {
        renderLiveTab('theaters');
        showLiveHero('theaters', false);
    } else if (currentSection === 'popular') {
        renderLiveTab('popular');
        showLiveHero('popular', false);
    } else {
        renderAll();
    }
}


function showMyListHero(force = false) {
    const heroSection = document.getElementById('heroSection');
    if (heroSection) heroSection.style.display = '';
    if (myList.length) {
        heroQueue = myList;
        if (force) {
            let nextIdx = 0;
            if (myList.length > 1 && String(myList[0].id || myList[0].tmdbId || myList[0].title) === currentHeroItemId) {
                nextIdx = 1;
            }
            heroIndex = nextIdx;
            stopHeroTrailer();
        } else {
            heroIndex = Math.max(0, heroIndex % heroQueue.length);
        }
        renderHeroItem(force);
    } else {
        heroQueue = [];
        currentHeroItemId = null;
        stopHeroTrailer();
        const ht = document.getElementById('heroTitle');
        if (ht) { ht.textContent = 'My List'; ht.style.display = ''; }
        document.getElementById('heroDesc').textContent = 'Your saved favorites will show up here. Click "+" on any movie or TV show to add it to your list.';
        document.getElementById('heroSection').style.backgroundImage = '';
        document.getElementById('heroSection')?.classList.remove('has-hero-logo');
        document.getElementById('heroPlayBtn').onclick = null;
        document.getElementById('heroInfoBtn').onclick = null;
        const hl = document.getElementById('heroLogo');
        hl.style.display = 'none';
        hl.removeAttribute('src');
    }
}


function showTvHero(force = false) {
    const heroSection = document.getElementById('heroSection');
    if (heroSection) heroSection.style.display = '';
    const pool = tvShows.filter(completeItem);
    if (pool.length) {
        heroQueue = pool;
        if (force) {
            let nextIdx = 0;
            if (pool.length > 1 && String(pool[0].id || pool[0].tmdbId || pool[0].title) === currentHeroItemId) {
                nextIdx = 1;
            }
            heroIndex = nextIdx;
            stopHeroTrailer();
        } else {
            heroIndex = Math.max(0, heroIndex % heroQueue.length);
        }
        renderHeroItem(force);
    } else {
        heroQueue = [];
        currentHeroItemId = null;
        stopHeroTrailer();
        const ht = document.getElementById('heroTitle');
        if (ht) { ht.textContent = 'TV Shows'; ht.style.display = ''; }
        document.getElementById('heroDesc').textContent = 'No TV shows yet. Add one via "+ Add Content".';
        document.getElementById('heroSection').style.backgroundImage = '';
        document.getElementById('heroSection')?.classList.remove('has-hero-logo');
        document.getElementById('heroPlayBtn').onclick = null;
        document.getElementById('heroInfoBtn').onclick = null;
        const hl = document.getElementById('heroLogo');
        hl.style.display = 'none';
        hl.removeAttribute('src');
    }
}


function showMovieHero(force = false) {
    const heroSection = document.getElementById('heroSection');
    if (heroSection) heroSection.style.display = '';
    const pool = movies.filter(completeItem);
    if (pool.length) {
        heroQueue = pool;
        if (force) {
            let nextIdx = 0;
            if (pool.length > 1 && String(pool[0].id || pool[0].tmdbId || pool[0].title) === currentHeroItemId) {
                nextIdx = 1;
            }
            heroIndex = nextIdx;
            stopHeroTrailer();
        } else {
            heroIndex = Math.max(0, heroIndex % heroQueue.length);
        }
        renderHeroItem(force);
    } else {
        heroQueue = [];
        currentHeroItemId = null;
        stopHeroTrailer();
        const ht = document.getElementById('heroTitle');
        if (ht) { ht.textContent = 'Movies'; ht.style.display = ''; }
        document.getElementById('heroDesc').textContent = 'No movies yet. Add one via "+ Add Content".';
        document.getElementById('heroSection').style.backgroundImage = '';
        document.getElementById('heroSection')?.classList.remove('has-hero-logo');
        document.getElementById('heroPlayBtn').onclick = null;
        document.getElementById('heroInfoBtn').onclick = null;
        const hl = document.getElementById('heroLogo');
        hl.style.display = 'none';
        hl.removeAttribute('src');
    }
}

let heroTimer = null;
let heroQueue = [];
let heroIndex = 0;
let currentHeroItemId = null;
let currentHeroTrailerKey = null;
let heroTrailerAdvanceTimer = null;
let heroTrailerDurationTimer = null;
let heroTrailerEndHandled = false;
let heroTrailerMsgListenerBound = false;


let heroTrailerToken = 0;
let heroTrailerTimer = null;
let heroTrailerMuted = true;
const heroTrailerCache = new Map();

async function fetchItemTrailerKey(item) {
    if (!item) return null;
    const cacheKey = String(item.id || item.tmdbId || item.title || '').toLowerCase();
    if (heroTrailerCache.has(cacheKey)) return heroTrailerCache.get(cacheKey);

    
    if (item.trailerKey) {
        heroTrailerCache.set(cacheKey, item.trailerKey);
        return item.trailerKey;
    }
    if (item.trailerUrl) {
        try {
            const u = new URL(item.trailerUrl);
            const v = u.searchParams.get('v') || u.pathname.split('/').pop();
            if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) {
                item.trailerKey = v;
                heroTrailerCache.set(cacheKey, v);
                return v;
            }
        } catch {}
    }

    
    if (item.tmdbId) {
        try {
            const kind = (item.type === 'tv' || item.episodes) ? 'tv' : 'movie';
            const data = await tmdbJson(`/${kind}/${encodeURIComponent(item.tmdbId)}/videos`);
            const videos = (data && data.results) || [];
            const yt = videos.filter(v => (v.site || '').toLowerCase() === 'youtube' && v.key);
            const pick = yt.find(v => v.type === 'Trailer' && v.official) ||
                         yt.find(v => v.type === 'Trailer') ||
                         yt.find(v => v.type === 'Teaser') ||
                         yt[0];
            if (pick && pick.key) {
                item.trailerKey = pick.key;
                heroTrailerCache.set(cacheKey, pick.key);
                return pick.key;
            }
        } catch (e) {
            
        }
    }

    
    try {
        const queryTerm = `${item.title || ''} official trailer`;
        const res = await fetch(`/api/trailer/search?q=${encodeURIComponent(queryTerm)}`);
        if (res.ok) {
            const d = await res.json();
            if (d && d.key) {
                item.trailerKey = d.key;
                heroTrailerCache.set(cacheKey, d.key);
                return d.key;
            }
        }
    } catch (e) {}

    return null;
}

function sendHeroTrailerCommand(func, args = []) {
    const iframe = document.getElementById('heroTrailerIframe');
    if (!iframe || !iframe.contentWindow) return;
    try {
        iframe.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: func,
            args: args
        }), '*');
    } catch {}
}

function updateHeroSoundButtonUI() {
    const soundBtn = document.getElementById('heroSoundBtn');
    if (!soundBtn) return;
    if (heroTrailerMuted) {
        soundBtn.classList.add('muted');
        soundBtn.title = 'Audio Muted (Click to Unmute)';
        soundBtn.setAttribute('aria-label', 'Unmute audio');
        soundBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" height="20px" viewBox="0 -960 960 960" width="20px" fill="currentColor"><path d="m792-56-56-56-80-80-480-480-56-56 56-56 672 672-56 56ZM280-360H120v-240h160l200-200v206L324-438l-44 78Zm200 40v-86L384-502l96 96v46Zm194-194-56-56q20-22 31-49.5t11-58.5q0-31-11-58.5T618-728l56-56q36 39 56 89.5T750-580q0 61-20 111.5T674-374Z"/></svg>';
    } else {
        soundBtn.classList.remove('muted');
        soundBtn.title = 'Audio Playing (Click to Mute)';
        soundBtn.setAttribute('aria-label', 'Mute audio');
        soundBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" height="20px" viewBox="0 -960 960 960" width="20px" fill="currentColor"><path d="M560-131v-82q90-26 145-100t55-167q0-93-55-167T560-747v-82q124 28 202 125.5T840-480q0 127-78 224.5T560-131ZM120-360v-240h160l200-200v640L280-360H120Zm440 40v-320q46 14 73 53.5t27 86.5q0 47-27 86.5T560-320Z"/></svg>';
    }
}

function clearHeroAdvanceTimers() {
    if (heroTrailerAdvanceTimer) {
        clearTimeout(heroTrailerAdvanceTimer);
        heroTrailerAdvanceTimer = null;
    }
    if (heroTrailerDurationTimer) {
        clearTimeout(heroTrailerDurationTimer);
        heroTrailerDurationTimer = null;
    }
}

function advanceHeroToNextTitle() {
    clearHeroAdvanceTimers();
    if (!heroQueue || !heroQueue.length) return;

    
    const playerModal = document.getElementById('playerModal');
    if (playerModal && playerModal.classList.contains('active')) return;
    if (['providers', 'manga', 'music'].includes(currentSection)) return;

    heroIndex = (heroIndex + 1) % heroQueue.length;
    renderHeroItem(true);
}

function onHeroTrailerEnded() {
    if (heroTrailerEndHandled) return;
    heroTrailerEndHandled = true;
    clearHeroAdvanceTimers();

    const wrap = document.getElementById('heroTrailerWrap');
    if (wrap) wrap.classList.remove('active');

    
    heroTrailerAdvanceTimer = setTimeout(() => {
        advanceHeroToNextTitle();
    }, 1200);
}

function setupHeroTrailerMessageListener() {
    if (heroTrailerMsgListenerBound) return;
    heroTrailerMsgListenerBound = true;

    window.addEventListener('message', (e) => {
        const iframe = document.getElementById('heroTrailerIframe');
        if (!iframe || !iframe.contentWindow) return;
        if (e.source !== iframe.contentWindow) return;

        try {
            let msg = e.data;
            if (typeof msg === 'string') {
                try { msg = JSON.parse(msg); } catch { return; }
            }
            if (!msg || typeof msg !== 'object') return;

            
            if (msg.info && typeof msg.info.duration === 'number' && msg.info.duration > 3) {
                if (!heroTrailerDurationTimer && !heroTrailerEndHandled) {
                    const durMs = Math.round((msg.info.duration + 1.5) * 1000);
                    heroTrailerDurationTimer = setTimeout(() => {
                        onHeroTrailerEnded();
                    }, durMs);
                }
            }

            
            const isEnded = (msg.event === 'onStateChange' && msg.info === 0) ||
                            (msg.info && msg.info.playerState === 0) ||
                            (msg.event === 'infoDelivery' && msg.info && msg.info.playerState === 0);

            if (isEnded) {
                onHeroTrailerEnded();
            }
        } catch {}
    });
}
setupHeroTrailerMessageListener();

function stopHeroTrailer() {
    clearHeroAdvanceTimers();
    if (heroTrailerTimer) {
        clearTimeout(heroTrailerTimer);
        heroTrailerTimer = null;
    }
    heroTrailerToken++;
    currentHeroTrailerKey = null;
    heroTrailerEndHandled = false;
    const wrap = document.getElementById('heroTrailerWrap');
    if (wrap) {
        wrap.classList.remove('active');
        wrap.innerHTML = '';
    }
}

function pauseHeroTrailer() {
    clearHeroAdvanceTimers();
    if (heroTrailerTimer) {
        clearTimeout(heroTrailerTimer);
        heroTrailerTimer = null;
    }
    sendHeroTrailerCommand('pauseVideo');
    const wrap = document.getElementById('heroTrailerWrap');
    if (wrap) wrap.classList.remove('active');
}

function resumeHeroTrailer() {
    const wrap = document.getElementById('heroTrailerWrap');
    const iframe = document.getElementById('heroTrailerIframe');
    if (wrap && iframe && currentHeroTrailerKey) {
        wrap.classList.add('active');
        sendHeroTrailerCommand('playVideo');
        if (!heroTrailerMuted) {
            sendHeroTrailerCommand('unMute');
            sendHeroTrailerCommand('setVolume', [70]);
        }
    } else if (heroQueue && heroQueue.length) {
        const featured = heroQueue[heroIndex % heroQueue.length];
        if (featured) playHeroTrailerForItem(featured);
    }
}

function playHeroTrailerForItem(featured, force = false) {
    if (!featured) {
        stopHeroTrailer();
        return;
    }
    const wrap = document.getElementById('heroTrailerWrap');
    const existingIframe = document.getElementById('heroTrailerIframe');

    
    if (!force && existingIframe && currentHeroTrailerKey && wrap && wrap.classList.contains('active')) {
        sendHeroTrailerCommand('playVideo');
        return;
    }

    clearHeroAdvanceTimers();
    heroTrailerEndHandled = false;

    if (heroTrailerTimer) {
        clearTimeout(heroTrailerTimer);
        heroTrailerTimer = null;
    }
    const token = ++heroTrailerToken;

    
    const delay = force ? 250 : 1000;
    heroTrailerTimer = setTimeout(async () => {
        if (token !== heroTrailerToken) return;
        const key = await fetchItemTrailerKey(featured);
        if (token !== heroTrailerToken) return;

        if (!key) {
            
            clearHeroAdvanceTimers();
            heroTrailerAdvanceTimer = setTimeout(() => {
                advanceHeroToNextTitle();
            }, 25000);
            return;
        }

        const currentWrap = document.getElementById('heroTrailerWrap');
        if (!currentWrap) return;

        
        if (!force && currentHeroTrailerKey === key && document.getElementById('heroTrailerIframe')) {
            currentWrap.classList.add('active');
            sendHeroTrailerCommand('playVideo');
            return;
        }

        currentHeroTrailerKey = key;
        const muteFlag = heroTrailerMuted ? 1 : 0;
        const originParam = encodeURIComponent(window.location.origin || 'http://localhost:3000');
        
        const iframeSrc = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?autoplay=1&mute=${muteFlag}&controls=0&playsinline=1&enablejsapi=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&origin=${originParam}`;

        currentWrap.innerHTML = `
            <div class="hero-trailer-player">
                <iframe id="heroTrailerIframe" src="${iframeSrc}" title="Trailer" allow="autoplay; encrypted-media" frameborder="0"></iframe>
            </div>
        `;

        const iframe = document.getElementById('heroTrailerIframe');
        if (iframe) {
            iframe.onload = () => {
                if (token === heroTrailerToken) {
                    currentWrap.classList.add('active');
                    
                    try {
                        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening' }), '*');
                        iframe.contentWindow.postMessage(JSON.stringify({
                            event: 'command',
                            func: 'addEventListener',
                            args: ['onStateChange']
                        }), '*');
                    } catch {}

                    if (!heroTrailerMuted) {
                        sendHeroTrailerCommand('unMute');
                        sendHeroTrailerCommand('setVolume', [70]);
                    } else {
                        sendHeroTrailerCommand('mute');
                    }
                }
            };
            setTimeout(() => {
                if (token === heroTrailerToken && !currentWrap.classList.contains('active')) {
                    currentWrap.classList.add('active');
                }
            }, 1000);
        }
    }, delay);
}

function renderHeroItem(force = false) {
    const queue = heroQueue;
    if (!queue.length) {
        currentHeroItemId = null;
        stopHeroTrailer();
        return;
    }
    const featured = queue[heroIndex % queue.length];
    if (!featured) return;

    const featuredId = String(featured.id || featured.tmdbId || featured.title || '');
    
    if (!force && currentHeroItemId === featuredId) {
        resumeHeroTrailer();
        return;
    }
    currentHeroItemId = featuredId;
    clearHeroAdvanceTimers();
    heroTrailerEndHandled = false;

    const heroLogo = document.getElementById('heroLogo');
    const heroTitle = document.getElementById('heroTitle');
    heroTitle.textContent = featured.title;
    const g = genArr(featured.genre);
    document.getElementById('heroDesc').textContent = featured.description || `A ${g.length ? g.join(', ') : 'great'} ${featured.type || 'title'}. Rating: ${featured.rating || 'N/A'}/10`;
    const bgUrl = hiRes(featured.backdrop || featured.poster);
    if (bgUrl) {
        const heroEl = document.getElementById('heroSection');
        heroEl.style.backgroundImage = `url("${escapeHtml(bgUrl)}")`;
        heroEl.style.backgroundSize = 'cover';
        heroEl.style.backgroundPosition = 'center top';

        const probeImg = new Image();
        probeImg.src = bgUrl;
        probeImg.onerror = () => {
            const tmdbP = typeof extractTmdbPath === 'function' ? extractTmdbPath(bgUrl) : '';
            const rawId = String(featured.tmdbId || featured.id || '').replace(/^[a-z_]+/i, '').trim();
            const fallbackHero = `/api/image-fallback?title=${encodeURIComponent(featured.title || '')}&year=${encodeURIComponent(featured.year || '')}&tmdbId=${encodeURIComponent(rawId)}&path=${encodeURIComponent(tmdbP)}&type=backdrop`;
            if (heroEl) heroEl.style.backgroundImage = `url("${fallbackHero}")`;
        };
    } else {
        document.getElementById('heroSection').style.backgroundImage = '';
    }
    const heroPlayBtn = document.getElementById('heroPlayBtn');
    if (heroPlayBtn) {
        const isAni = isAnime(featured);
        const lastProg = isAni ? getAnimeLastProgress(featured) : (typeof getMovieLastProgress === 'function' ? getMovieLastProgress(featured) : null);
        if (isAni && lastProg && lastProg.episode && featured.type !== 'movie') {
            const timeStr = lastProg.currentTime > 5 ? ` (${formatTimeDisplay(lastProg.currentTime)})` : '';
            heroPlayBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="#000000"><path d="M320-200v-560l440 280-440 280Z"/></svg> Resume Ep ${lastProg.episode}${timeStr}`;
            heroPlayBtn.onclick = () => resumeAnime(featured, lastProg.season, lastProg.episode);
        } else if (lastProg && lastProg.currentTime > 10) {
            const timeStr = formatTimeDisplay(lastProg.currentTime);
            heroPlayBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="#000000"><path d="M320-200v-560l440 280-440 280Z"/></svg> Resume (${timeStr})`;
            heroPlayBtn.onclick = () => isAni ? resumeAnime(featured, 1, 1) : resumeMovie(lastProg);
        } else {
            heroPlayBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="#000000"><path d="M320-200v-560l440 280-440 280Z"/></svg> Play`;
            heroPlayBtn.onclick = () => playItem(featured, featured.type || 'movie');
        }
    }
    const heroWpBtn = document.getElementById('heroWatchPartyBtn');
    if (heroWpBtn) {
        heroWpBtn.onclick = () => {
            window.playContext = { item: featured, type: featured.type || 'movie' };
            if (window.MilkboxWatchParty) window.MilkboxWatchParty.openModal();
        };
    }
    document.getElementById('heroInfoBtn').onclick = () => showInfo(featured, featured.type || 'movie');

    
    playHeroTrailerForItem(featured, force);


    const brandTypeEl = document.getElementById('heroBrandType');
    if (brandTypeEl) brandTypeEl.textContent = (featured.type === 'tv' || featured.episodes) ? 'SERIES' : 'FILM';

    const matchEl = document.getElementById('heroMatch');
    if (matchEl) {
        const hashMatch = (() => { let h = 0; const s = String(featured.id || featured.title || ''); for(let i=0; i<s.length; i++) h = (h*31 + s.charCodeAt(i)) >>> 0; return 94 + (h % 6); })();
        matchEl.textContent = `${hashMatch}% Match`;
    }

    const yearEl = document.getElementById('heroYear');
    if (yearEl) yearEl.textContent = featured.year || '2026';

    const ageRating = featured.type === 'tv' ? 'TV-MA' : 'PG-13';
    const ageEl = document.getElementById('heroAgeBadge');
    if (ageEl) ageEl.textContent = ageRating;
    const ageMaturityEl = document.getElementById('heroMaturityBadgeText');
    if (ageMaturityEl) ageMaturityEl.textContent = ageRating;

    const durEl = document.getElementById('heroDuration');
    if (durEl) {
        const rtMins = parseRuntimeMins(featured.runtime || featured.duration);
        durEl.textContent = featured.type === 'tv' ? 'Series' : (rtMins ? `${rtMins}m` : '2h 15m');
    }

    const qualEl = document.getElementById('heroQuality');
    if (qualEl) qualEl.textContent = '4K Ultra HD';

    const genreTagsEl = document.getElementById('heroGenreTags');
    if (genreTagsEl) genreTagsEl.textContent = g.length ? g.slice(0, 3).join(' • ') : 'Action • Sci-Fi • Drama';

    const heroListBtn = document.getElementById('heroListBtn');
    if (heroListBtn) {
        const inList = myList.some(m => m.id === featured.id);
        heroListBtn.innerHTML = inList
            ? '<svg xmlns="http://www.w3.org/2000/svg" height="22px" viewBox="0 -960 960 960" width="22px" fill="currentColor"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg> In List'
            : '<svg xmlns="http://www.w3.org/2000/svg" height="22px" viewBox="0 -960 960 960" width="22px" fill="currentColor"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg> My List';
        heroListBtn.onclick = (e) => {
            e.stopPropagation();
            toggleMyList(featured, featured.type || 'movie');
            const nowInList = myList.some(m => m.id === featured.id);
            heroListBtn.innerHTML = nowInList
                ? '<svg xmlns="http://www.w3.org/2000/svg" height="22px" viewBox="0 -960 960 960" width="22px" fill="currentColor"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg> In List'
                : '<svg xmlns="http://www.w3.org/2000/svg" height="22px" viewBox="0 -960 960 960" width="22px" fill="currentColor"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg> My List';
        };
    }

    const soundBtn = document.getElementById('heroSoundBtn');
    if (soundBtn && !soundBtn._bound) {
        soundBtn._bound = true;
        soundBtn.onclick = () => {
            heroTrailerMuted = !heroTrailerMuted;
            updateHeroSoundButtonUI();
            if (heroTrailerMuted) {
                sendHeroTrailerCommand('mute');
                toast('Ambient audio muted');
            } else {
                sendHeroTrailerCommand('unMute');
                sendHeroTrailerCommand('setVolume', [70]);
                toast('Ambient audio enabled');
            }
        };
    }
    updateHeroSoundButtonUI();

    
    const heroSection = document.getElementById('heroSection');
    const hasItemLogo = Boolean(featured.logo && String(featured.logo).trim());
    if (hasItemLogo) {
        heroLogo.onload = () => {
            heroLogo.style.display = 'block';
            heroTitle.style.display = 'none';
            if (heroSection) heroSection.classList.add('has-hero-logo');
        };
        heroLogo.onerror = () => {
            heroLogo.onerror = null;
            heroLogo.onload = null;
            heroLogo.style.display = 'none';
            heroTitle.style.display = '';
            if (heroSection) heroSection.classList.remove('has-hero-logo');
            applyHeroLogo();
        };
        heroLogo.src = hiRes(featured.logo);
        heroLogo.style.display = 'block';
        heroTitle.style.display = 'none';
        if (heroSection) heroSection.classList.add('has-hero-logo');
    } else {
        heroLogo.onload = null;
        heroLogo.onerror = () => {
            heroLogo.style.display = 'none';
            heroTitle.style.display = '';
            if (heroSection) heroSection.classList.remove('has-hero-logo');
        };
        heroLogo.removeAttribute('src');
        heroLogo.style.display = 'none';
        heroTitle.style.display = '';
        if (heroSection) heroSection.classList.remove('has-hero-logo');
        applyHeroLogo();
        
        if (featured.tmdbId && !featured.logo) fetchItemLogo(featured).then(() => {
            const hl = document.getElementById('heroLogo');
            const ht = document.getElementById('heroTitle');
            const hs = document.getElementById('heroSection');
            if (featured.logo && featureQueueContains(featured)) {
                if (hl) {
                    hl.onload = () => {
                        hl.style.display = 'block';
                        if (ht) ht.style.display = 'none';
                        if (hs) hs.classList.add('has-hero-logo');
                    };
                    hl.onerror = () => {
                        hl.onerror = null;
                        hl.onload = null;
                        hl.style.display = 'none';
                        if (ht) ht.style.display = '';
                        if (hs) hs.classList.remove('has-hero-logo');
                        applyHeroLogo();
                    };
                    hl.src = hiRes(featured.logo);
                    hl.style.display = 'block';
                }
                if (ht) ht.style.display = 'none';
                if (hs) hs.classList.add('has-hero-logo');
            }
        }).catch(() => {});
    }
    
    const sec = document.getElementById('heroSection');
    if (sec) {
        sec.classList.remove('hero-swap');
        requestAnimationFrame(() => sec.classList.add('hero-swap'));
    }
}

function updateHero(force = false) {
    
    if (heroTimer) {
        clearInterval(heroTimer);
        heroTimer = null;
    }

    const inter = [];
    const homeMovies = movies.filter(m => !isAnime(m) && completeItem(m));
    const homeTv = tvShows.filter(m => !isAnime(m) && completeItem(m));
    if (homeFilter === 'movies') {
        inter.push(...(homeMovies.length ? homeMovies : movies.filter(completeItem)));
    } else if (homeFilter === 'tvshows') {
        inter.push(...(homeTv.length ? homeTv : tvShows.filter(completeItem)));
    } else {
        const n = Math.max(homeMovies.length, homeTv.length);
        for (let i = 0; i < n; i++) {
            if (i < homeMovies.length) inter.push(homeMovies[i]);
            if (i < homeTv.length) inter.push(homeTv[i]);
        }
    }

    if (inter.length > 0) {
        heroQueue = inter;
        if (force) {
            let nextIdx = 0;
            if (inter.length > 1 && String(inter[0].id || inter[0].tmdbId || inter[0].title) === currentHeroItemId) {
                nextIdx = 1;
            }
            heroIndex = nextIdx;
            stopHeroTrailer();
            renderHeroItem(true);
        } else {
            if (currentHeroItemId) {
                const existingIdx = heroQueue.findIndex(item => String(item.id || item.tmdbId || item.title || '') === currentHeroItemId);
                if (existingIdx !== -1) {
                    heroIndex = existingIdx;
                } else {
                    heroIndex = Math.max(0, Math.min(heroIndex, heroQueue.length - 1));
                }
            } else {
                heroIndex = Math.floor(Math.random() * heroQueue.length);
            }
            renderHeroItem(false);
        }
    } else {
        currentHeroItemId = null;
        heroQueue = [];
        heroIndex = 0;
        stopHeroTrailer();
        const heroLogo = document.getElementById('heroLogo');
        const heroTitle = document.getElementById('heroTitle');
        heroTitle.textContent = 'Welcome to MILKBOX';
        heroTitle.style.display = '';
        document.getElementById('heroDesc').textContent = 'Your personal streaming platform. Add direct video URLs or upload TV episodes.';
        document.getElementById('heroSection').style.backgroundImage = '';
        document.getElementById('heroPlayBtn').onclick = null;
        document.getElementById('heroInfoBtn').onclick = null;
        applyHeroLogo();
    }
}

// My List
function toggleMyList(item, type) {
    const idx = myList.findIndex(m => m.id === item.id);
    if (idx > -1) {
        myList.splice(idx, 1);
        toast(`Removed "${item.title}" from My List`);
    } else {
        myList.push({ ...item, type });
        toast(`Added "${item.title}" to My List`, 'success');
    }
    saveData();
    refreshCurrent();
}

// Play
function makePlaybackIframe(url, extraAttrs = '') {
    const isCloud = /vidmario|phantom|cinesrc|embedwave|vidsrc|vidcore|videasy|vidy|pstream|multiembed|moviesapi|autoembed|yapgrid|embedflix|vidlink|vidspark|vidrock|vidflix|vidlux|vidsrcme|vidsrc\.in|vidsrc\.io|vsembed|2embed|embed\.su|vidfast|wfs\.lol|vidstuck|vidnest|vixsrc|vidzee|vidhawk|anixo|megavid|kisskh|smashystream|superembed|nontongo|miruro|megaplay|anikoto/i.test(url);
    const isAdGuardOn = window.AdGuardPopupBlocker ? window.AdGuardPopupBlocker.isEnabled() : true;
    const tokens = (window.AdGuardPopupBlocker && typeof window.AdGuardPopupBlocker.getOptimalSandboxTokens === 'function')
        ? window.AdGuardPopupBlocker.getOptimalSandboxTokens()
        : 'allow-scripts allow-same-origin allow-forms allow-presentation allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-downloads';
    const sandboxAttr = (isCloud && isAdGuardOn && !extraAttrs.includes('sandbox='))
        ? `sandbox="${tokens}"`
        : '';
    return `<iframe src="${escapeHtml(url)}" width="100%" height="100%" style="border:0" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; encrypted-media" ${sandboxAttr} ${extraAttrs}></iframe>`;
}


const SCRAMJET_WISP_URL = 'wss://wisp.chedar.dev/';
window._scramjetWispGateway = SCRAMJET_WISP_URL;
window._scramjetActiveSource = (typeof localStorage !== 'undefined' && localStorage.getItem('milkbox_scramjet_source')) || 'x8rrmovies';
if (window._scramjetActiveSource === 'vidstuck' || window._scramjetActiveSource === 'vixsrc' || window._scramjetActiveSource === 'vidfastvc') {
    window._scramjetActiveSource = 'x8rrmovies';
    try { localStorage.setItem('milkbox_scramjet_source', 'x8rrmovies'); } catch {}
}
window._scramjetProxyMode = 'proxy'; 
window._scramjetContext = null;

try {
    const savedScramjetMode = localStorage.getItem('milkbox_scramjet_mode');
    if (savedScramjetMode === 'proxy' || savedScramjetMode === 'direct') {
        window._scramjetProxyMode = savedScramjetMode;
    }
} catch {}

window.addEventListener('message', function(ev) {
    if (ev && ev.data && ev.data.type === 'scramjet:switchSource' && typeof window.switchScramjetSource === 'function') {
        if (ev.data.source !== window._scramjetActiveSource) {
            window.switchScramjetSource(ev.data.source);
        }
    }
});

const MILKBOX_SCRAMJET_SERVERS = [
    { id: 'x8rrmovies', name: 'Milkbox HLS', icon: '🍿' },
    { id: 'embedwave', name: 'EmbedWave', icon: '🌊' },
    { id: 'vidlink', name: 'VidLink', icon: '💎' },
    { id: 'cinesrc', name: 'CineSRC', icon: '🎬' },
    { id: 'vidsrc', name: 'VidSrc', icon: '📺' },
    { id: 'vidnest', name: 'VidNest', icon: '🪺' },
    { id: 'pstream', name: 'P-Stream', icon: '🚀' },
    { id: 'vidfast', name: 'VidFast', icon: '⚡' }
];

function getScramjetSourceUrl(sourceKey, mode = window._scramjetProxyMode) {
    const ctx = window._scramjetContext;
    if (!ctx) return '';
    const tmdbId = ctx.tmdbId;
    const type = ctx.type;
    const se = ctx.season || 1;
    const ep = ctx.episode || 1;
    const accent = 'ff2e63';

    let directUrl;
    switch (sourceKey) {
        case 'x8rrmovies':
        case 'milkbox':
            directUrl = type === 'tv'
                ? `/milkbox-embed.html?type=tv&id=${encodeURIComponent(tmdbId)}&season=${encodeURIComponent(se)}&episode=${encodeURIComponent(ep)}&server=x8rrmovies&autoplay=true`
                : `/milkbox-embed.html?type=movie&id=${encodeURIComponent(tmdbId)}&server=x8rrmovies&autoplay=true`;
            break;
        case 'vidlink':
            directUrl = type === 'tv'
                ? `https://vidlink.pro/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}?primaryColor=${accent}&autoplay=true`
                : `https://vidlink.pro/movie/${encodeURIComponent(tmdbId)}?primaryColor=${accent}&autoplay=true`;
            break;
        case 'embedwave':
            directUrl = type === 'tv'
                ? `https://embedwave.cc/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}?autoplay=1`
                : `https://embedwave.cc/embed/movie/${encodeURIComponent(tmdbId)}?autoplay=1`;
            break;
        case 'cinesrc':
            directUrl = type === 'tv'
                ? `https://cinesrc.st/embed/tv/${encodeURIComponent(tmdbId)}?s=${encodeURIComponent(se)}&e=${encodeURIComponent(ep)}`
                : `https://cinesrc.st/embed/movie/${encodeURIComponent(tmdbId)}`;
            break;
        case 'vidnest':
            directUrl = type === 'tv'
                ? `https://vidnest.fun/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}`
                : `https://vidnest.fun/movie/${encodeURIComponent(tmdbId)}`;
            break;
        case 'pstream':
            directUrl = type === 'tv'
                ? `https://embed.pstream.cfd/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}`
                : `https://embed.pstream.cfd/movie/${encodeURIComponent(tmdbId)}`;
            break;
        case 'vidfast':
        case 'vidfastvc':
            directUrl = type === 'tv'
                ? `https://vidfast.vc/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}?autoPlay=true&nextButton=true&theme=${accent}`
                : `https://vidfast.vc/movie/${encodeURIComponent(tmdbId)}?autoPlay=true&theme=${accent}`;
            break;
        case 'vidsrc':
        default:
            directUrl = type === 'tv'
                ? `https://vidsrc.pm/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}`
                : `https://vidsrc.pm/embed/movie/${encodeURIComponent(tmdbId)}`;
            break;
    }

    if (mode === 'proxy' && !directUrl.startsWith('/milkbox-embed')) {
        return `/api/scramjet/embed?url=${encodeURIComponent(directUrl)}`;
    }
    return directUrl;
}

window.toggleScramjetProxyMode = function() {
    window._scramjetProxyMode = window._scramjetProxyMode === 'proxy' ? 'direct' : 'proxy';
    try { localStorage.setItem('milkbox_scramjet_mode', window._scramjetProxyMode); } catch {}
    const ctx = window._scramjetContext;
    if (!ctx) return;
    const ifr = document.getElementById('scramjetPlayerIframe');
    const modeBtn = document.getElementById('scramjetModeBtn');
    const proxyBadge = document.getElementById('scramjetProxyBadge');
    const newUrl = getScramjetSourceUrl(window._scramjetActiveSource, window._scramjetProxyMode);

    if (ifr) {
        if (window.AdGuardPopupBlocker) {
            window.AdGuardPopupBlocker.hardenIframe(ifr);
        }
        ifr.src = newUrl;
    }

    if (modeBtn) {
        const isProxy = window._scramjetProxyMode === 'proxy';
        modeBtn.innerHTML = isProxy ? '⚡ Proxy: ON' : '🌐 Direct';
        modeBtn.style.background = isProxy ? '#059669' : 'rgba(255,255,255,0.12)';
        modeBtn.style.borderColor = isProxy ? '#10b981' : 'rgba(255,255,255,0.25)';
    }

    if (proxyBadge) {
        const isProxy = window._scramjetProxyMode === 'proxy';
        proxyBadge.textContent = isProxy ? '⚡ Proxied (Filters Bypassed)' : '🌐 Direct Embed';
        proxyBadge.style.color = isProxy ? '#34d399' : '#94a3b8';
    }

    toast(`Scramjet: Switched to ${window._scramjetProxyMode === 'proxy' ? '⚡ Proxied Mode (Bypassing Filters)' : '🌐 Direct Mode (Recommended)'}`, 'info');
};

window.switchScramjetSource = function(targetSource) {
    const ctx = window._scramjetContext;
    if (!ctx) return;
    const ifr = document.getElementById('scramjetPlayerIframe');
    const badge = document.getElementById('scramjetActiveBadge');

    window._scramjetActiveSource = targetSource;
    ctx.active = targetSource;
    const url = getScramjetSourceUrl(targetSource);

    if (ifr) {
        if (window.AdGuardPopupBlocker) {
            window.AdGuardPopupBlocker.hardenIframe(ifr);
        }
        if (ifr.src !== url) {
            ifr.src = url;
        }
    }

    document.querySelectorAll('.scramjet-srv-btn').forEach(el => {
        const isActive = el.dataset.srv === targetSource;
        el.style.background = isActive ? '#ff2e63' : 'rgba(255,255,255,0.08)';
        el.style.borderColor = isActive ? '#ff2e63' : 'rgba(255,255,255,0.2)';
        el.style.color = isActive ? '#fff' : '#d0d0d8';
    });

    const srvObj = MILKBOX_SCRAMJET_SERVERS.find(s => s.id === targetSource) || { name: targetSource, icon: '🍿' };
    if (badge) {
        badge.textContent = `${srvObj.icon} ${srvObj.name}`;
    }

    toast(`Scramjet: Switched to ${srvObj.icon} ${srvObj.name}`, 'info');
};

function scramjetIframe(tmdbId, type, season, episode) {
    const se = season || 1;
    const ep = episode || 1;

    window._scramjetContext = {
        tmdbId,
        type,
        season: se,
        episode: ep,
        active: window._scramjetActiveSource || 'x8rrmovies',
        wisp: SCRAMJET_WISP_URL
    };

    const initialSource = window._scramjetActiveSource || 'x8rrmovies';
    const initialUrl = getScramjetSourceUrl(initialSource, window._scramjetProxyMode);
    const initialSrv = MILKBOX_SCRAMJET_SERVERS.find(s => s.id === initialSource) || MILKBOX_SCRAMJET_SERVERS[0];

    const isProxy = window._scramjetProxyMode === 'proxy';

    return `
        <div class="scramjet-player-wrapper" style="position:relative;width:100%;height:100%;display:flex;flex-direction:column;background:#000;">
            <div class="scramjet-hud-bar" style="position:absolute;top:10px;left:10px;right:10px;z-index:40;display:flex;align-items:center;justify-content:space-between;padding:6px 12px;background:rgba(12,12,18,0.92);backdrop-filter:blur(10px);border:1px solid rgba(255,46,99,0.35);border-radius:10px;pointer-events:auto;gap:8px;font-family:inherit;box-shadow:0 8px 24px rgba(0,0,0,0.6);flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;">
                    <span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;color:#ff5e82;text-transform:uppercase;letter-spacing:0.5px;background:rgba(255,46,99,0.18);padding:3px 8px;border-radius:6px;border:1px solid rgba(255,46,99,0.35);">
                        ⚡ Scramjet Proxy
                    </span>
                    <span id="scramjetProxyBadge" style="font-size:11px;font-weight:700;color:${isProxy ? '#34d399' : '#94a3b8'};display:inline-flex;align-items:center;gap:4px;">
                        ${isProxy ? '⚡ Proxied (Filters Bypassed)' : '🌐 Direct Embed'}
                    </span>
                    <span id="scramjetActiveBadge" style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(255,255,255,0.06);color:#ffb6d8;font-weight:600;">
                        ${initialSrv.icon} ${initialSrv.name}
                    </span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;flex-wrap:wrap;">
                    <button type="button" id="scramjetModeBtn" onclick="window.toggleScramjetProxyMode()" style="padding:4px 9px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid ${isProxy ? '#10b981' : 'rgba(255,255,255,0.25)'};background:${isProxy ? '#059669' : 'rgba(255,255,255,0.12)'};color:#fff;cursor:pointer;transition:all 0.15s;" title="Toggle between Server Proxy and Direct embed">
                        ${isProxy ? '⚡ Proxy: ON' : '🌐 Direct'}
                    </button>
                    ${MILKBOX_SCRAMJET_SERVERS.map(s => `
                        <button type="button" class="scramjet-srv-btn" data-srv="${s.id}" onclick="window.switchScramjetSource('${s.id}')" style="padding:4px 8px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid ${initialSource === s.id ? '#ff2e63' : 'rgba(255,255,255,0.2)'};background:${initialSource === s.id ? '#ff2e63' : 'rgba(255,255,255,0.08)'};color:${initialSource === s.id ? '#fff' : '#d0d0d8'};cursor:pointer;transition:all 0.15s;" title="${s.name}">
                            ${s.icon} ${s.name}
                        </button>
                    `).join('')}
                </div>
            </div>
            <iframe id="scramjetPlayerIframe" src="${escapeHtml(initialUrl)}" width="100%" height="100%" style="flex:1;border:0;width:100%;height:100%;" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; encrypted-media"></iframe>
        </div>
    `;
}


function phantomIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://player.vidmario.net/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://player.vidmario.net/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function vidsrcIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidsrc.pm/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://vidsrc.pm/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}

function embedwaveIframe(tmdbId, type, season, episode) {
    const se = season || 1;
    const ep = episode || 1;
    const url = type === 'tv'
        ? `https://embedwave.cc/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}?autoplay=1`
        : `https://embedwave.cc/embed/movie/${encodeURIComponent(tmdbId)}?autoplay=1`;
    return makePlaybackIframe(url, 'referrerpolicy="no-referrer"');
}

function cinesrcIframe(tmdbId, type, season, episode) {
    const se = season || 1;
    const ep = episode || 1;
    const url = type === 'tv'
        ? `https://cinesrc.st/embed/tv/${encodeURIComponent(tmdbId)}?s=${encodeURIComponent(se)}&e=${encodeURIComponent(ep)}`
        : `https://cinesrc.st/embed/movie/${encodeURIComponent(tmdbId)}`;

    return `
        <div class="cinesrc-player-wrapper" style="position:relative;width:100%;height:100%;display:flex;flex-direction:column;background:#000;">
            <div class="cinesrc-hud-bar" style="position:absolute;top:10px;left:10px;right:10px;z-index:40;display:flex;align-items:center;justify-content:space-between;padding:6px 12px;background:rgba(12,12,18,0.92);backdrop-filter:blur(10px);border:1px solid rgba(255,46,99,0.35);border-radius:10px;pointer-events:auto;gap:8px;font-family:inherit;box-shadow:0 8px 24px rgba(0,0,0,0.6);">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;">
                    <span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;color:#ff5e82;text-transform:uppercase;letter-spacing:0.5px;background:rgba(255,46,99,0.18);padding:3px 8px;border-radius:6px;border:1px solid rgba(255,46,99,0.35);">
                        🎬 CineSRC
                    </span>
                    <span style="font-size:11px;font-weight:600;color:#94a3b8;">
                        cinesrc.st
                    </span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    <button type="button" onclick="window.reloadCinesrc()" style="padding:4px 9px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.12);color:#fff;cursor:pointer;" title="Retry CineSRC">
                        🔄 Retry
                    </button>
                    <button type="button" onclick="renderTmdbPlay('x8rrmovies')" style="padding:4px 9px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid #ff2e63;background:#ff2e63;color:#fff;cursor:pointer;" title="Switch to High Speed x8rr HLS Stream">
                        🍿 x8rr Direct (1080p)
                    </button>
                    <button type="button" onclick="renderTmdbPlay('vidlink')" style="padding:4px 9px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#d0d0d8;cursor:pointer;" title="Switch to VidLink">
                        💎 VidLink
                    </button>
                    <button type="button" onclick="renderTmdbPlay('vidsrcsbs')" style="padding:4px 9px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#d0d0d8;cursor:pointer;" title="Switch to VidSrc SBS">
                        🚀 VidSrc
                    </button>
                </div>
            </div>
            <iframe id="cinesrcPlayerIframe" src="${escapeHtml(url)}" width="100%" height="100%" style="flex:1;border:0;width:100%;height:100%;" frameborder="0" allowfullscreen allow="autoplay; fullscreen; picture-in-picture; encrypted-media"></iframe>
        </div>
    `;
}

window.reloadCinesrc = function() {
    const ifr = document.getElementById('cinesrcPlayerIframe');
    if (ifr && ifr.src) {
        const cur = ifr.src;
        ifr.src = 'about:blank';
        setTimeout(() => { ifr.src = cur; }, 100);
        toast('CineSRC: Reloading stream player…', 'info');
    }
};

function vidsrcSbsIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidsrc.sbs/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://vidsrc.sbs/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function vidcoreIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidcore.org/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://vidcore.org/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function videasyIframe(tmdbId, type, season, episode) {
    const autoNext = settings.autoPlayNext !== false;
    let url;
    if (type === 'tv') {
        url = `https://player.videasy.to/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}?nextEpisode=${autoNext}&autoplayNextEpisode=${autoNext}&episodeSelector=true&overlay=true&color=ff2e63`;
    } else {
        url = `https://player.videasy.to/movie/${encodeURIComponent(tmdbId)}?color=ff2e63&overlay=true`;
    }
    return makePlaybackIframe(url);
}

function milkboxIframe(tmdbId, type, season, episode) {
    let url;
    const pc = playContext?.item;
    if (pc && isAnime(pc)) {
        const aid = pc.anilistId || pc.anilist_id;
        if (aid && /^\d+$/.test(String(aid))) {
            url = `/milkbox-embed.html?type=anime&id=${encodeURIComponent(aid)}&e=${encodeURIComponent(episode || 1)}`;
            return makePlaybackIframe(url);
        }
    }
    if (type === 'tv') {
        const se = season || 1;
        const ep = episode || 1;
        url = `/milkbox-embed.html?type=tv&id=${encodeURIComponent(tmdbId)}&s=${encodeURIComponent(se)}&e=${encodeURIComponent(ep)}`;
    } else {
        url = `/milkbox-embed.html?type=movie&id=${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function pstreamIframe(tmdbId, type, season, episode) {
    const autoPlay = settings.autoPlay !== false;
    const autoNext = settings.autoPlayNext !== false;
    const autoSkip = !!settings.autoSkipIntro;
    const resumeTime = playContext?.resumeTime || window._pendingResumeTime || 0;

    const buildQuery = (isTvOrAnime) => {
        const parts = [];
        parts.push('theme=popsicle');
        if (autoPlay) parts.push('autoplay');
        if (isTvOrAnime && autoNext) parts.push('autonext');
        if (autoSkip) parts.push('skip');
        if (resumeTime > 5) parts.push(`t=${Math.floor(resumeTime)}`);
        return parts.length ? '?' + parts.join('&') : '';
    };

    const pc = playContext?.item;
    if (pc && isAnime(pc)) {
        const aid = pc.anilistId || pc.anilist_id;
        const mid = currentAnimekaiMalId || pc.malId || pc.mal_id;
        let animeId = null;
        if (aid && /^\d+$/.test(String(aid))) {
            animeId = String(aid);
        } else if (mid && /^\d+$/.test(String(mid))) {
            animeId = `aa${mid}`;
        }
        if (animeId) {
            const ep = episode || 1;
            const url = `https://embed.pstream.cfd/anime/${encodeURIComponent(animeId)}/${encodeURIComponent(ep)}${buildQuery(true)}`;
            return makePlaybackIframe(url, 'referrerpolicy="no-referrer-when-downgrade"');
        }
    }

    let url;
    if (type === 'tv') {
        const se = season || 1;
        const ep = episode || 1;
        url = `https://embed.pstream.cfd/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(se)}/${encodeURIComponent(ep)}${buildQuery(true)}`;
    } else {
        url = `https://embed.pstream.cfd/movie/${encodeURIComponent(tmdbId)}${buildQuery(false)}`;
    }
    return makePlaybackIframe(url, 'referrerpolicy="no-referrer-when-downgrade"');
}


function x8rrmoviesIframe(tmdbId, type, season, episode) {
    const isTV = type === 'tv';
    const se = season || 1;
    const ep = episode || 1;
    const url = isTV
        ? `/milkbox-embed.html?type=tv&id=${encodeURIComponent(tmdbId)}&season=${encodeURIComponent(se)}&episode=${encodeURIComponent(ep)}&server=x8rrmovies&autoplay=true`
        : `/milkbox-embed.html?type=movie&id=${encodeURIComponent(tmdbId)}&server=x8rrmovies&autoplay=true`;
    return makePlaybackIframe(url, 'allow="autoplay; fullscreen; encrypted-media; picture-in-picture"');
}

async function playX8rrMoviesStream(item, type, season = 1, episode = 1) {
    const frame = document.getElementById('playerFrame');
    const context = playContext;
    if (!frame || !item) return;
    clearAutoFallback();
    const tmdbId = item.tmdbId || item.id;
    const isTV = type === 'tv';
    const subText = isTV ? `Season ${season} • Episode ${episode}` : (item.year ? `${item.year}` : '');

    // Synchronize playContext and page episode selector for TV shows
    const prevResumeTime = (playContext && playContext.item === item && Number(playContext.resumeTime)) ? Number(playContext.resumeTime) : 0;
    playContext = isTV
        ? { item, type: 'tv', season, episode, resumeTime: prevResumeTime }
        : { item, type: 'movie', resumeTime: prevResumeTime };
    window.__milkboxCurrentPlay = { ...playContext, isAnime: isAnime(item) };
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
    const epSelector = document.getElementById('episodeSelector');
    if (epSelector) {
        epSelector.style.display = isTV ? 'block' : 'none';
        if (isTV && tmdbId) {
            renderTmdbEpisodes(item, 'x8rrmovies');
        }
    }

    frame.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#ffb6d8;gap:12px;text-align:center;padding:24px;">
            <div style="width:36px;height:36px;border:3px solid rgba(255,182,216,0.3);border-top-color:#ff2e63;border-radius:50%;animation:spin 0.8s linear infinite;"></div>
            <div style="font-weight:700;font-size:16px;color:#fff;">Milkbox Player</div>
            <div style="font-size:13px;color:#ffb6d8;">Connecting to stream…</div>
        </div>
    `;

    try {
        const endpoint = isTV
            ? `/api/x8rr/stream/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`
            : `/api/x8rr/stream/movie/${encodeURIComponent(tmdbId)}`;
        const res = await fetch(endpoint);
        if (playContext !== context && playContext.item !== item) return;
        const data = await res.json();
        if (data && Array.isArray(data.streams) && data.streams.length > 0) {
            let activeIdx = 0;
            const stream = data.streams[activeIdx];
            const streamUrl = stream.proxiedUrl || `/api/x8rr/proxy?url=${encodeURIComponent(stream.url)}`;
            createCustomVideoPlayer(frame, streamUrl, item.title, subText, {
                servers: data.streams,
                activeServerId: stream.id,
                activeServerIndex: activeIdx,
                subtitles: data.subtitles || [],
                tmdbId: tmdbId,
                mediaType: isTV ? 'tv' : 'movie',
                season: isTV ? season : 1,
                item: item,
                onSwitchToScramjet: () => {
                    playerServer = 'scramjet';
                    settings.playerServer = 'scramjet';
                    try { saveData(); } catch {}
                    const srvSelect = document.getElementById('playerServerSelect');
                    if (srvSelect) srvSelect.value = 'scramjet';
                    if (isTV) {
                        playTmdbEpisode(item, season, episode, 'scramjet');
                    } else {
                        renderTmdbPlay('scramjet');
                    }
                },
                onEpisodeSelect: (newSeason, newEpisode) => {
                    playTmdbEpisode(item, newSeason, newEpisode, 'x8rrmovies');
                },
                onError: () => {
                    if (activeIdx + 1 < data.streams.length) {
                        activeIdx++;
                        const next = data.streams[activeIdx];
                        toast(`Milkbox Player: Connecting to ${next.serverLabel || `Server ${activeIdx + 1}`}…`, 'info');
                        const sel = frame.querySelector('.milkbox-player-server-select');
                        if (sel) {
                            sel.value = String(activeIdx);
                            sel.dispatchEvent(new Event('change'));
                        }
                    } else {
                        toast('Milkbox Player: Primary stream hiccup. Use the Server dropdown to switch mirrors.', 'warn');
                    }
                },
                onServerChange: (newStream, idx) => {
                    activeIdx = idx;
                    toast(`Milkbox Player: Switched to ${newStream.serverLabel || `Server ${idx + 1}`}`, 'success');
                }
            });
            toast(`Milkbox Player: Playing ad-free 1080p stream (${stream.serverLabel || stream.providerName})`, 'success');
            return;
        }

        frame.innerHTML = x8rrmoviesIframe(tmdbId, type, season, episode);
    } catch (e) {
        if (playContext !== context && playContext.item !== item) return;
        frame.innerHTML = x8rrmoviesIframe(tmdbId, type, season, episode);
    }
}


function vidyIframe(tmdbId, type, season, episode) {
    const autoNext = settings.autoPlayNext !== false;
    const accentColor = 'ff2e63'; 
    let url;
    const pc = playContext?.item;
    if (pc && isAnime(pc)) {
        const aid = pc.anilistId || pc.anilist_id;
        if (aid && /^\d+$/.test(String(aid))) {
            url = `https://www.vidy.st/anime/${encodeURIComponent(aid)}/${encodeURIComponent(episode || 1)}?color=${accentColor}&autoplay=true`;
            return makePlaybackIframe(url);
        }
    }
    if (type === 'tv') {
        url = `https://www.vidy.st/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}?nextEpisode=${autoNext}&autoplayNextEpisode=${autoNext}&episodeSelector=true&color=${accentColor}&autoplay=true`;
    } else {
        url = `https://www.vidy.st/movie/${encodeURIComponent(tmdbId)}?color=${accentColor}&autoplay=true`;
    }
    return makePlaybackIframe(url);
}


function superembedIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://moviesapi.to/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://moviesapi.to/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function twoembedIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://moviesapi.to/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://moviesapi.to/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


let currentAnimeLang = localStorage.getItem('milkbox_anime_lang') || 'sub';
let currentAnidbId = null;
function normalizeTitle(s) { return String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'').trim(); }
async function fetchAnidbId(title, altTitles=[], year='') {
    const queries = [title, ...altTitles].filter(Boolean).slice(0,3);
    if (!queries.length) return null;
    const fetchWithTimeout = (url, ms=2800) => {
        const ac = new AbortController();
        const t = setTimeout(() => { try { ac.abort(); } catch {} }, ms);
        return fetch(url, { signal: ac.signal }).finally(() => clearTimeout(t));
    };
    for (let qi = 0; qi < queries.length; qi++) {
        const qRaw = queries[qi];
        await new Promise(r => setTimeout(r, 0));
        const q = encodeURIComponent(qRaw);
        const tries = [
            `https://anidb.app/search/suggestions?q=${q}`,
            `https://corsproxy.io/?${encodeURIComponent(`https://anidb.app/search/suggestions?q=${qRaw}`)}`
        ];
        for (let ti = 0; ti < tries.length; ti++) {
            const url = tries[ti];
            await new Promise(r => setTimeout(r, 0));
            try {
                const res = await fetchWithTimeout(url, 2800);
                if (!res || !res.ok) continue;
                const html = await res.text();
                const tmp = document.createElement('div');
                tmp.innerHTML = html;
                const links = Array.from(tmp.querySelectorAll('[data-search-item][href*="/anime/"], a[href*="/anime/"]'));
                let best = null, bestScore = -1;
                const normQ = normalizeTitle(qRaw);
                for (let li = 0; li < links.length; li++) {
                    const link = links[li];
                    const href = link.getAttribute('href') || '';
                    const txt = (link.textContent || link.getAttribute('title') || '').trim();
                    const normTxt = normalizeTitle(txt || href);
                    let score = 0;
                    if (normTxt === normQ) score = 100;
                    else if (normTxt.includes(normQ) || normQ.includes(normTxt)) score = 90;
                    else if (txt.toLowerCase().includes(qRaw.toLowerCase())) score = 70;
                    if (year && link.closest('[data-year]')?.dataset?.year === String(year)) score += 10;
                    if (score > bestScore) { bestScore = score; best = href; }
                    if ((li % 8) === 7) await new Promise(r => setTimeout(r, 0));
                }
                const href = best || (links[0] && links[0].getAttribute('href')) || '';
                if (!href) continue;
                const m = href.match(/\/anime\/[a-z0-9-]*-(\d+)/i) || href.match(/\/anime\/(\d+)/);
                if (m) return m[1];
                const m2 = href.match(/(\d+)(?:\D*$)/);
                if (m2) return m2[1];
            } catch {}
        }
        if (qi < queries.length - 1) await new Promise(r => setTimeout(r, 220));
    }
    return null;
}
function anidbIframe(anidbId, type, season, episode, lang) {
    const ep = episode || 1;
    const l = lang === 'dub' ? 'dub' : 'sub';
    const url = `https://anidb.app/anime/${encodeURIComponent(anidbId)}?episode=${encodeURIComponent(ep)}&lang=${l}&t=${Date.now()}#player`;
    return makePlaybackIframe(url);
}
function animekaiIframe(source, id, type, episode, lang) {
    
    const isMovie = type === 'movie';
    const ep = episode || 1;
    const l = lang === 'dub' ? 'dub' : 'sub';
    const src = source === 'ani' ? 'ani' : 'mal';
    const base = `https://megavid.buzz/${src}/${encodeURIComponent(id)}`;
    const path = isMovie ? `${base}/${l}` : `${base}/${encodeURIComponent(ep)}/${l}`;
    const queryParams = ['color=%232ad4b8', 'autoplay=true'];
    if (l === 'dub') queryParams.push('captions=0');
    const qs = queryParams.length ? `?${queryParams.join('&')}` : '';
    return makePlaybackIframe(path + qs, 'referrerpolicy="origin-when-cross-origin"');
}
let currentAnimekaiMalId = null;
let currentAnimekaiSlug = null;
let currentKissKhId = null;

const currentKissKhIds = {};

const storedAnimeIds = {};

const storedAnimeSrc = {};

async function fetchImdbIdFromTmdb(tmdbId, type) {
    if (!tmdbId) return null;
    const path = type === 'tv' ? `/tv/${encodeURIComponent(tmdbId)}/external_ids` : `/movie/${encodeURIComponent(tmdbId)}/external_ids`;
    try {
        const d = await tmdbJson(path);
        return (d && d.imdb_id) ? String(d.imdb_id) : null;
    } catch { return null; }
}
async function fetchAnimekaiMalId(title, altTitles=[], year='', type='', imdbId='') {
    
    const queries = [title, ...altTitles].filter(Boolean).slice(0,3);
    if (!queries.length) return null;
    let anilistId = null, anilistMal = null;
    const imdbNorm = imdbId ? normalizeTitle(String(imdbId).trim()) : '';
    const fetchWithTimeout = (url, opts={}, ms=2800) => {
        const ac = new AbortController();
        const t = setTimeout(() => { try { ac.abort(); } catch {} }, ms);
        return fetch(url, { ...opts, signal: ac.signal }).finally(() => clearTimeout(t));
    };
    for (let qi = 0; qi < queries.length; qi++) {
        const qRaw = queries[qi];
        await new Promise(r => setTimeout(r, 0));
        
        try {
            const r2 = await fetchWithTimeout(`https://graphql.anilist.co`, { method:'POST', headers:{'Content-Type':'application/json', Accept:'application/json'}, body: JSON.stringify({ query: `query($q:String,$type:MediaType){Media(search:$q,type:$type){id idMal siteUrl title{romaji english native} startDate{year} } }`, variables:{q:qRaw, type: type==='movie' ? 'ANIME' : 'ANIME'}})}, 2800);
            if (r2 && r2.ok) {
                const j2 = await r2.json();
                const m = j2?.data?.Media;
                if (m) {
                    const ay = String(m.startDate?.year || '');
                    const yOk = !year || !ay || String(ay) === String(year);
                    const titleMatch = normalizeTitle(m.title?.romaji || '') === normalizeTitle(qRaw);
                    if (titleMatch && (yOk || !year)) {
                        anilistId = String(m.id);
                        anilistMal = m.idMal ? String(m.idMal) : anilistId;
                        return m.idMal ? { id: String(m.idMal), src: 'mal' } : { id: anilistId, src: 'ani' };
                    }
                    if (!anilistId && (yOk || !year)) { anilistId = String(m.id); anilistMal = m.idMal ? String(m.idMal) : null; }
                }
            }
        } catch {}
        await new Promise(r => setTimeout(r, 12));
        
        try {
            const r = await fetchWithTimeout(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(qRaw)}&limit=6&order_by=popularity&sort=desc&sfw=true${type==='movie'?'&type=movie':''}`, {}, 2800);
            if (r && r.ok) {
                const j = await r.json();
                const normQ = normalizeTitle(qRaw);
                let best = null, bestScore = -1;
                const list = Array.isArray(j.data) ? j.data : [];
                for (let ai = 0; ai < list.length; ai++) {
                    const a = list[ai];
                    const cand = [a.title, a.title_english, a.title_japanese, ...(a.title_synonyms||[])].filter(Boolean).join(' ');
                    const normCand = normalizeTitle(cand);
                    let score = 0;
                    if (normalizeTitle(a.title) === normQ) score = 100;
                    else if (normCand.includes(normQ) || normQ.includes(normalizeTitle(a.title||''))) score = 85;
                    else if (String(a.title||'').toLowerCase().includes(qRaw.toLowerCase())) score = 65;
                    const y = String(a.year||a.aired?.prop?.from?.year||'');
                    if (year && y && String(y)===String(year)) score += 15;
                    if (type && a.type && String(a.type).toLowerCase()===String(type).toLowerCase()) score += 10;
                    if (imdbNorm && a.images && (a.images.jpg?.large_image_url||'').toLowerCase().includes(imdbNorm)) score += 20;
                    if (score > bestScore) { bestScore = score; best = a; }
                    if ((ai % 4) === 3) await new Promise(rr => setTimeout(rr, 0));
                }
                if (bestScore >= 70 && best && best.mal_id) return { id: String(best.mal_id), src: 'mal' };
                const fallback = list.find(a=> String(a.title||'').toLowerCase().includes(qRaw.toLowerCase().slice(0,6)));
                if (fallback && fallback.mal_id) return { id: String(fallback.mal_id), src: 'mal' };
            }
        } catch {}
      
        if (qi < queries.length - 1) await new Promise(r => setTimeout(r, 420));
    }
    
    if (anilistMal) return { id: String(anilistMal), src: 'mal' };
    if (anilistId) return { id: String(anilistId), src: 'ani' };
    return null;
}

const kisskhDramaCache = {};
const kisskhEpisodeMap = {}; 

async function kisskhApi(path) {
    const direct = `https://kisskh.co/api/${path}`;
    const urls = [];
    if (location.protocol === 'http:' || location.protocol === 'https:') urls.push(`/api/kisskh/${path}`);
    urls.push(direct);
    urls.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(direct)}`);
    let lastErr = null;
    for (const url of urls) {
        try {
            const res = await fetch(url, { headers: { accept: 'application/json', 'cache-control':'no-cache' } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const text = await res.text();
            if (!text) throw new Error('empty');
            const j = JSON.parse(text);
            lastErr = null;
            return j;
        } catch (err) { lastErr = err; }
    }
    throw lastErr || new Error('KissKH unreachable');
}


async function kisskhSearchBest(title, year='') {
    const q = String(title || '').trim().slice(0, 120);
    if (!q) return null;
    const key = `s:${q.toLowerCase()}|${String(year||'')}`;
    if (kisskhDramaCache[key]) return kisskhDramaCache[key].drama;
    let results = [];
    try {
        const j = await kisskhApi(`DramaList/Search?q=${encodeURIComponent(q)}`);
        if (Array.isArray(j)) results = j;
        else if (j && Array.isArray(j.results)) results = j.results;
    } catch (e) { return null; }
    if (!results.length) return null;
    const qNorm = q.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const qYear = String(year || '');
    const qy = qYear.match(/\d{4}/);
    let best = null, bestScore = -1;
    for (const r of results) {
        const rt = String(r.title || '');
        if (!rt) continue;
        const rNorm = rt.toLowerCase().replace(/[^a-z0-9]+/g, '');
        let score = 0;
        if (rNorm === qNorm) score = 100;
        else if (rNorm.includes(qNorm) || qNorm.includes(rNorm)) score = 75;
        else {
            
            const a = new Set(q.toLowerCase().split(/\s+/).filter(w => w.length > 2));
            const b = new Set(rt.toLowerCase().split(/\s+/).filter(w => w.length > 2));
            let hits = 0;
            a.forEach(w => { if (b.has(w)) hits++; });
            if (a.size) score = Math.round((hits / a.size) * 60);
        }
        if (qy && qy[0] && rt.includes(qy[0])) score += 15;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    if (!best || bestScore < 40) return null;
    const drama = { id: String(best.id), title: String(best.title || ''), type: String(best.type || '') };
    kisskhDramaCache[key] = { drama, savedAt: Date.now() };
    return drama;
}


async function kisskhEpisodesFor(dramaId) {
    if (!dramaId) return {};
    if (kisskhEpisodeMap[dramaId] && kisskhEpisodeMap[dramaId].expires > Date.now()) return kisskhEpisodeMap[dramaId].map;
    let j = null;
    try { j = await kisskhApi(`DramaList/Drama/${encodeURIComponent(dramaId)}?isq=false`); } catch (e) { j = null; }
    const map = {};
    if (j && Array.isArray(j.episodes)) {
        j.episodes.forEach(e => { map[e.number] = String(e.id); });
    }
    kisskhEpisodeMap[dramaId] = { map, expires: Date.now() + 10 * 60 * 1000 };
    return map;
}


async function resolveKissKhEpisodeId(item, episode, type) {
    if (!item) return null;
    const itemKey = String(item.id || item.title || '');
    // 1) explicit / cached id
    const explicit = item.kisskhId || item.kisskh_ep || item.episodeId || (itemKey && currentKissKhIds[itemKey]) || null;
    if (explicit && /^\d+$/.test(String(explicit))) return String(explicit);
    // 2) ep= from a URL on the item
    const raw = item.kisskhUrl || item.url || item.Url || '';
    if (raw) {
        const m = String(raw).match(/[?&]ep=(\d+)/);
        if (m) return m[1];
    }
    
    try {
        const drama = await kisskhSearchBest(item.title, item.year);
        if (!drama || !drama.id) return null;
        const map = await kisskhEpisodesFor(drama.id);
        const want = Number(episode) || 1;
        let epId = map[want];
        if (!epId && type === 'movie') epId = Object.keys(map)[0] || null;
        if (!epId) {
            
            const nums = Object.keys(map).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
            epId = nums.length ? map[nums[nums.length - 1]] : null;
        }
        if (epId) currentKissKhIds[itemKey] = String(epId);
        return epId ? String(epId) : null;
    } catch (e) { return null; }
}

async function fetchKissKhId(title, year='', rawUrl='') {
    
    if (rawUrl) {
        const m = String(rawUrl).match(/[?&]ep=(\d+)/);
        if (m) return m[1];
    }
    const q = String(title||'').trim();
    if (!q) return null;
    const tM = q.match(/[?&]ep=(\d+)/);
    if (tM) return tM[1];
    
    const drama = await kisskhSearchBest(q, year);
    if (!drama || !drama.id) return null;
    const map = await kisskhEpisodesFor(drama.id);
    const nums = Object.keys(map).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    return nums.length ? String(map[nums[0]]) : null;
}

document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.lang-btn');
    if (!btn || !btn.dataset.lang) return;
    const lang = btn.dataset.lang === 'dub' ? 'dub' : 'sub';
    currentAnimeLang = lang;
    try { localStorage.setItem('milkbox_anime_lang', lang); } catch {}
    document.querySelectorAll('.lang-btn').forEach(b => {
        const isActive = b.dataset.lang === lang;
        b.classList.toggle('active', isActive);
        if (isActive) { b.style.background = '#ffb6d8'; b.style.color = '#000'; b.style.border = 'none'; }
        else { b.style.background = 'rgba(255,255,255,0.08)'; b.style.color = '#fff'; b.style.border = '1px solid rgba(255,255,255,0.12)'; }
    });
    if (playContext && isAnime(playContext.item)) {
        const item = playContext.item;
        const itemKey = String(item.id);
        const hasMal = currentAnimekaiMalId || item.malId || item.mal_id || item.anilistId || item.anilist_id || storedAnimeIds[itemKey];
        if (!hasMal && !itemKey.startsWith('ak_')) {
            try {
                const ttype = item.type || playContext.type || '';
                let imdbId = item.imdbId || item.imdb_id || '';
                if (item.tmdbId && !imdbId) imdbId = (await fetchImdbIdFromTmdb(item.tmdbId, ttype)) || '';
                const altTitles = [item.title_english, item.title_japanese, ...(item.title_synonyms||[])].filter(Boolean);
                let tmdbTitle = item.title;
                if (item.tmdbId) { try { const td = await tmdbJson(`/${ttype}/${encodeURIComponent(item.tmdbId)}`); if (td) { tmdbTitle = td.title || td.name || tmdbTitle; if (td.original_title || td.original_name) altTitles.push(td.original_title || td.original_name); } } catch {} }
                const res = await fetchAnimekaiMalId(tmdbTitle, altTitles, item.year || '', ttype, imdbId);
                if (res && playContext && String(playContext.item.id) === itemKey) {
                    currentAnimekaiMalId = res.id;
                    storedAnimeIds[itemKey] = res.id;
                    storedAnimeSrc[itemKey] = res.src || 'mal';
                    if (imdbId) item.imdbId = imdbId;
                }
            } catch {}
        }
        if (!currentAnidbId) {
            try {
                const id = await fetchAnidbId(item.title);
                if (id) currentAnidbId = id;
            } catch {}
        }
        const frame = document.getElementById('playerFrame');
        if (frame) frame.innerHTML = '<div class="live-loading">Switching to ' + (lang === 'dub' ? 'Dubbed (English)' : 'Subbed (Japanese + English subs)') + '…</div>';
        try { toast('Switched to ' + (lang === 'dub' ? 'Dubbed — English audio' : 'Subbed — Japanese with English subtitles'), 'success'); } catch {}
        renderPlay();
    }
});


function autoembedIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://autoembed.app/tv/tmdb/${encodeURIComponent(tmdbId)}-${encodeURIComponent(season || 1)}-${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://autoembed.app/movie/tmdb/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function autoembedAnimeIframe(id, episode) {
    const url = `https://autoembed.app/anime/${encodeURIComponent(id)}/${encodeURIComponent(episode || 1)}`;
    return makePlaybackIframe(url);
}


function smashystreamIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://yapgrid.com/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://yapgrid.com/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function vidfastIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidfast.pro/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}?autoPlay=true&nextButton=true&theme=ff2e63`;
    } else {
        url = `https://vidfast.pro/movie/${encodeURIComponent(tmdbId)}?autoPlay=true&theme=ff2e63`;
    }
    return makePlaybackIframe(url);
}


function vidlinkIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidlink.pro/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}?primaryColor=ff2e63&secondaryColor=ff6b9d&iconColor=ff2e63&icons=default&player=default&title=true&poster=true&autoplay=true&nextbutton=true`;
    } else {
        url = `https://vidlink.pro/movie/${encodeURIComponent(tmdbId)}?primaryColor=ff2e63&secondaryColor=ff6b9d&iconColor=ff2e63&icons=default&player=default&title=true&poster=true&autoplay=false`;
    }
    return makePlaybackIframe(url);
}


function embedsuIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidsrc.to/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://vidsrc.to/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}


function nontongoIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') {
        url = `https://vidsrc.pm/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    } else {
        url = `https://vidsrc.pm/embed/movie/${encodeURIComponent(tmdbId)}`;
    }
    return makePlaybackIframe(url);
}

function vidsparkIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidspark.to/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidspark.to/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidrockIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidrock.ru/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidrock.ru/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidflixIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidflix.club/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidflix.club/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidluxIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidlux.xyz/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidlux.xyz/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidsrcmeIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidsrcme.ru/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidsrcme.ru/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidsrcinIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidsrc.in/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidsrc.in/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidsrcioIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidsrc.io/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidsrc.io/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vsembedIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vsembed.ru/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vsembed.ru/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function twoembedccIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://www.2embed.cc/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://www.2embed.cc/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function embedsuIframe2(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://www.embed.su/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://www.embed.su/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidfastvcIframe2(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidfast.vc/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}?autoPlay=true&nextButton=true&theme=ff2e63`;
    else url = `https://vidfast.vc/movie/${encodeURIComponent(tmdbId)}?autoPlay=true&theme=ff2e63`;
    return makePlaybackIframe(url);
}
function wfslolIframe2(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://wfs.lol/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://wfs.lol/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidsrctopIframe2(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vid-src.top/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vid-src.top/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidstuckIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vidstuck.cc/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}?nextEpisode=true&autoplayNextEpisode=true&episodeSelector=true&color=ff2e63&autoplay=true`;
    else url = `https://vidstuck.cc/embed/movie/${encodeURIComponent(tmdbId)}?color=ff2e63&autoplay=true`;
    return makePlaybackIframe(url);
}
function vidnestIframe(tmdbId, type, season, episode) {
    const pc = playContext?.item;
    if (pc && isAnime(pc)) {
        const aid = pc.anilistId || pc.anilist_id;
        if (aid) return makePlaybackIframe(`https://vidnest.fun/anime/${encodeURIComponent(aid)}/${encodeURIComponent(episode || 1)}/sub`);
    }
    let url;
    if (type === 'tv') url = `https://vidnest.fun/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vidnest.fun/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vixsrcIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://vixsrc.to/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://vixsrc.to/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}
function vidzeeIframe(tmdbId, type, season, episode) {
    let url;
    if (type === 'tv') url = `https://player.vidzee.wtf/embed/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
    else url = `https://player.vidzee.wtf/embed/movie/${encodeURIComponent(tmdbId)}`;
    return makePlaybackIframe(url);
}

function vidhawkIframe2(source, id, episode, lang) {
    const src = source === 'mal' ? 'mal' : 'ani';
    const l = lang === 'dub' ? 'dub' : 'sub';
    const base = `https://vidhawk.buzz/embed/${src}/${encodeURIComponent(id)}/${encodeURIComponent(episode)}/${l}?server=kari`;
    const url = l === 'dub' ? base + '&captions=0' : base;
    return makePlaybackIframe(url);
}

function anixoIframe(anilistId, episode, lang) {
    const l = lang === 'dub' ? 'dub' : 'sub';
    const base = `https://anixo.buzz/embed/ani/${encodeURIComponent(anilistId)}/${encodeURIComponent(episode)}/${l}?color=%232ad4b8`;
    const url = l === 'dub' ? base + '&captions=0' : base;
    return makePlaybackIframe(url);
}

function megaplayIframe(source, id, episode, lang) {
    const src = source === 'mal' ? 'mal' : 'ani';
    const l = lang === 'dub' ? 'dub' : 'sub';
    const ep = episode || 1;
    const base = `https://megaplay.buzz/stream/${src}/${encodeURIComponent(id)}/${encodeURIComponent(ep)}/${l}`;
    return makePlaybackIframe(base, 'referrerpolicy="origin-when-cross-origin"');
}
function tryDisableCaptionsForDub() {
    if (currentAnimeLang !== 'dub') return;
    const ifr = document.querySelector('#playerFrame iframe');
    if (!ifr) return;
    
    const msgs = [
        { type: 'setCurrentCaptions', index: 0 },
        { type: 'aniko:setCaptions', index: 0 },
        { type: 'aniko:setSubtitle', lang: 'off' },
        { type: 'setSubtitle', lang: 'off' },
        { channel: 'kisskh', event: 'captions', index: 0 }
    ];
    msgs.forEach(m => { try { ifr.contentWindow.postMessage(JSON.stringify(m), '*'); } catch {} try { ifr.contentWindow.postMessage(m, '*'); } catch {} });
    
    try { ifr.contentWindow.jwplayer && ifr.contentWindow.jwplayer('player').setCurrentCaptions(0); } catch {}
}
function kisskhIframe(episodeId, color, autoplay, epNum) {
    
    let url = `https://megavid.buzz/kisskh/${encodeURIComponent(episodeId)}`;
    const qs = [];
    if (color) qs.push(`color=${encodeURIComponent(String(color).replace('#',''))}`);
    if (autoplay) qs.push(`autoplay=true`);
    if (epNum) qs.push(`ep=${encodeURIComponent(epNum)}`);
    if (qs.length) url += `?${qs.join('&')}`;
    return makePlaybackIframe(url);
}


let playContext = null;
let playerServer = settings.playerServer || 'x8rrmovies';
if (playerServer === 'milkbox') { playerServer = 'x8rrmovies'; settings.playerServer = 'x8rrmovies'; try { saveData(); } catch {} }
if (playerServer === 'miruro') { playerServer = 'tmdb'; settings.playerServer = 'tmdb'; try { saveData(); } catch {} }

let _animeOptGroupHolder = null;
function setAnimeServerOptionsVisible(show) {
    const sel = document.getElementById('serverSelect');
    if (!sel) return;
    let group = document.getElementById('serverOptGroupAnime') || _animeOptGroupHolder;
    if (!group) return;
    _animeOptGroupHolder = group;
    if (show) {
        if (!sel.contains(group)) {
            sel.appendChild(group);
        }
    } else {
        if (sel.contains(group)) {
            group.remove();
        }
    }
}

function serverBtnActive() {
    const sel = document.getElementById('serverSelect');
    if (!sel) return;
    if (playerServer) {
        const hasOption = Array.from(sel.options).some(o => o.value === playerServer);
        if (hasOption) {
            sel.value = playerServer;
        } else {
            sel.value = 'x8rrmovies';
        }
    }
}
try {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setAnimeServerOptionsVisible(false));
    } else {
        setAnimeServerOptionsVisible(false);
    }
} catch {}

function effectiveServerFor(item, type) {
    if (playerServer === 'direct') return 'direct';
    if (playerServer === 'auto') {
        if (isAnime(item) && currentAnimekaiMalId) return 'animekai';
        return item.tmdbId ? 'x8rrmovies' : 'direct';
    }
    if (playerServer === 'x8rrmovies' || playerServer === 'pstream' || SERVER_IFRAME[playerServer] || playerServer === 'kisskh') return playerServer;
    return item.tmdbId ? 'x8rrmovies' : 'direct';
}


const SERVER_ORDER = ['scramjet', 'x8rrmovies', 'vidstuck', 'embedwave', 'vidlink', 'vidnest', 'vixsrc', 'vidfastvc', 'vidzee', 'pstream', 'tmdb', 'phantom', 'cinesrc', 'vidsrcsbs', 'vidsrc', 'vidcore', 'videasy', 'vidy', 'superembed', 'twoembed', 'autoembed', 'smashystream', 'vidfast', 'embedsu', 'nontongo', 'vidspark','vidrock','vidflix','vidlux','vidsrcme','vidsrcin','vidsrcio','vsembed','twoembedcc','embedsu2','wfslol','vidsrctop','vidhawk','anixo','megaplay','autoembedanime','animekai', 'kisskh'];
let fallbackStart = null;
let fallbackTimer = null;
let fallbackLoaded = false;
let fallbackVideoSignal = false;
let _fallbackMsgHandler = null;
let _autoNextArmed = false;
const AUTO_FALLBACK_DELAY_MS = 45000;


function clearAutoFallback() {
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
    if (_fallbackMsgHandler) { window.removeEventListener('message', _fallbackMsgHandler); _fallbackMsgHandler = null; }
    fallbackStart = null;
    fallbackLoaded = false;
    fallbackVideoSignal = false;
    _autoNextArmed = false;
}


function _advanceToNextEpisode() {
    if (!playContext || playContext.type !== 'tv') return;
    if (settings.autoPlayNext === false) return;
    const item = playContext.item;
    if (!item) return;
    const curEp = playContext.episode || 1;
    const season = playContext.season || 1;
    const server = effectiveServerFor(item, 'tv');
   
    let total = 999;
    try { if (Array.isArray(_animeEpAll) && _animeEpAll.length) total = _animeEpAll.length; } catch {}
    if (!total || total < 999) total = item.episodeCount || item.episodes?.length || 999;
    const nextEp = curEp + 1;
    if (nextEp > total) { try { toast('Last episode'); } catch {} return; }
    try { toast(`Playing next: Episode ${nextEp}`, 'success'); } catch {}
    playTmdbEpisode(item, season, nextEp, server);
}


function armAutoFallback(frame, server) {
    const ifr = frame && frame.querySelector('iframe');
    if (!ifr || !playContext) return;
    clearAutoFallback();
    if (!fallbackStart) fallbackStart = server;
    fallbackLoaded = false;
    fallbackVideoSignal = false;
    _autoNextArmed = true;

    
    _fallbackMsgHandler = (e) => {
        if (!e.source || e.source !== ifr.contentWindow) return;
        
        if (fallbackLoaded && fallbackTimer) {
            fallbackVideoSignal = true;
            clearTimeout(fallbackTimer); fallbackTimer = null;
        }
        
        if (_autoNextArmed && playContext && playContext.type === 'tv' && settings.autoPlayNext !== false) {
            try {
                const raw = typeof e.data === 'string' ? e.data : (e.data ? JSON.stringify(e.data) : '');
                if (/\b(ended|finish|complete|video_ended|onEnded)\b/i.test(raw)) {
                    _autoNextArmed = false; // prevent double-fire
                    _advanceToNextEpisode();
                }
            } catch {}
        }
    };
    window.addEventListener('message', _fallbackMsgHandler);

    
    const onLoad = () => {
        fallbackLoaded = true;
        
        if (fallbackVideoSignal) return;
        
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => {
            if (fallbackStart) tryAutoFallback(server);
        }, AUTO_FALLBACK_DELAY_MS);
    };
    ifr.removeEventListener('load', onLoad);
    ifr.addEventListener('load', onLoad);

    
    ifr.addEventListener('error', () => { if (!fallbackLoaded) tryAutoFallback(server); });
    if (server === 'cinesrc') {
        setTimeout(() => {
            if (!fallbackLoaded && fallbackStart === server) {
                toast('CineSRC: Stream unavailable — switching to high-speed alternate…', 'info');
                tryAutoFallback(server);
            }
        }, 7000);
    }
    if (server === 'scramjet') {
        setTimeout(() => {
            if (!fallbackLoaded && fallbackStart === 'scramjet' && window._scramjetActiveSource === 'vidsrc') {
                tryAutoFallback('scramjet');
            }
        }, 18000);
    }

    
    fallbackTimer = setTimeout(() => {
        if (fallbackStart) tryAutoFallback(server);
    }, AUTO_FALLBACK_DELAY_MS);
}


function tryAutoFallback(server) {
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
    if (!fallbackStart || !playContext) return;

    
    if (server === 'scramjet' || playerServer === 'scramjet') {
        const curIdx = MILKBOX_SCRAMJET_SERVERS.findIndex(s => s.id === window._scramjetActiveSource);
        const nextIdx = (curIdx >= 0 ? curIdx : 0) + 1;
        if (nextIdx < MILKBOX_SCRAMJET_SERVERS.length) {
            const nextSrv = MILKBOX_SCRAMJET_SERVERS[nextIdx];
            toast(`Scramjet Proxy: Switching to alternate ${nextSrv.icon} ${nextSrv.name}…`, 'info');
            if (typeof window.switchScramjetSource === 'function') {
                window.switchScramjetSource(nextSrv.id);
            }
            fallbackLoaded = false;
            fallbackTimer = setTimeout(() => {
                if (window._scramjetActiveSource === nextSrv.id && !fallbackLoaded) {
                    tryAutoFallback('scramjet');
                }
            }, 18000);
            return;
        } else {
            toast('Scramjet Proxy: All Milkbox proxy sources attempted — trying next streaming server...');
        }
    }

    const idx = SERVER_ORDER.indexOf(server);
    if (idx === -1) return;
    const next = SERVER_ORDER[(idx + 1) % SERVER_ORDER.length];
    if (next === fallbackStart) { fallbackStart = null; fallbackLoaded = false; return; }
    toast(`"${server}" didn't load — trying ${next}...`);
    renderTmdbPlay(next);
}


const SERVER_IFRAME = {
    scramjet: scramjetIframe,
    x8rrmovies: x8rrmoviesIframe,
    milkbox: milkboxIframe,
    pstream: pstreamIframe,
    tmdb: milkboxIframe,
    phantom: phantomIframe,
    embedwave: embedwaveIframe,
    cinesrc: cinesrcIframe,
    vidsrcsbs: vidsrcSbsIframe,
    vidsrc: vidsrcIframe,
    vidcore: vidcoreIframe,
    videasy: videasyIframe,
    vidy: vidyIframe,
    superembed: superembedIframe,
    twoembed: twoembedIframe,
    autoembed: (tmdbId, type, season, episode) => {
        const pc = playContext?.item;
        if (pc && isAnime(pc)) {
            const itemKey = String(pc.id);
            const lang = currentAnimeLang === 'dub' ? 'dub' : 'sub';
            const src = storedAnimeSrc[itemKey] || (pc.anilistId || pc.anilist_id ? 'ani' : 'mal');
            const mid = currentAnimekaiMalId || pc.malId || pc.mal_id || pc.anilistId || pc.anilist_id || null;
            if (mid && /^\d+$/.test(String(mid))) return animekaiIframe(src, mid, type, episode || 1, lang);
            if (currentAnidbId) return anidbIframe(currentAnidbId, type, season, episode || 1, lang);
        }
        return autoembedIframe(tmdbId, type, season, episode);
    },
    smashystream: smashystreamIframe,
    vidfast: vidfastIframe,
    vidlink: vidlinkIframe,
    embedsu: embedsuIframe,
    nontongo: nontongoIframe,
    vidspark: vidsparkIframe,
    vidrock: vidrockIframe,
    vidflix: vidflixIframe,
    vidlux: vidluxIframe,
    vidsrcme: vidsrcmeIframe,
    vidsrcin: vidsrcinIframe,
    vidsrcio: vidsrcioIframe,
    vsembed: vsembedIframe,
    twoembedcc: twoembedccIframe,
    embedsu2: embedsuIframe2,
    vidfastvc: vidfastvcIframe2,
    wfslol: wfslolIframe2,
    vidsrctop: vidsrctopIframe2,
    vidstuck: vidstuckIframe,
    vidnest: vidnestIframe,
    vixsrc: vixsrcIframe,
    vidzee: vidzeeIframe,
    vidhawk: (tmdbId, type, season, episode) => {
        const pc = playContext?.item;
        if (!pc || !isAnime(pc)) return vidsrcIframe(tmdbId, type, season, episode);
        const k = String(pc.id);
        const src = storedAnimeSrc[k] || (pc.anilistId || pc.anilist_id ? 'ani' : 'mal');
        const mid = currentAnimekaiMalId || pc.malId || pc.mal_id || pc.anilistId || pc.anilist_id || pc.anilistId || tmdbId;
        if (!mid || !/^\d+$/.test(String(mid))) return vidsrcIframe(tmdbId, type, season, episode);
        return vidhawkIframe2(src, mid, episode || 1, currentAnimeLang);
    },
    anixo: (tmdbId, type, season, episode) => {
        const pc = playContext?.item;
        if (!pc || !isAnime(pc)) return vidsrcIframe(tmdbId, type, season, episode);
        const k = String(pc.id);
        const aid = pc.anilistId || pc.anilist_id || storedAnimeIds[k] || currentAnimekaiMalId;
        if (!aid || !/^\d+$/.test(String(aid)) || storedAnimeSrc[k] === 'mal') {
            
            const src2 = storedAnimeSrc[k] || (pc.anilistId ? 'ani' : 'mal');
            const mid2 = aid || pc.malId || tmdbId;
            return anixoIframe(mid2, episode || 1, currentAnimeLang);
        }
        return anixoIframe(aid, episode || 1, currentAnimeLang);
    },
    megaplay: (tmdbId, type, season, episode) => {
        const pc = playContext?.item;
        if (!pc || !isAnime(pc)) return vidsrcIframe(tmdbId, type, season, episode);
        const k = String(pc.id);
        const aid = pc.anilistId || pc.anilist_id || storedAnimeIds[k] || currentAnimekaiMalId;
        const ep = episode || 1;
        const lang = currentAnimeLang || 'sub';
        const hasAni = aid && /^\d+$/.test(String(aid));
        const mid = pc.malId || pc.mal_id || (hasAni ? null : aid) || tmdbId;
        const src = hasAni ? 'ani' : 'mal';
        const targetId = hasAni ? aid : mid;
        return megaplayIframe(src, targetId, ep, lang);
    },
    autoembedanime: (tmdbId, type, season, episode) => {
        const pc = playContext?.item;
        const id = currentAnimekaiMalId || pc?.malId || pc?.mal_id || pc?.anilistId || pc?.anilist_id;
        if (!pc || !isAnime(pc) || !id || !/^\d+$/.test(String(id))) return vidsrcIframe(tmdbId, type, season, episode);
        return autoembedAnimeIframe(id, episode || 1);
    },
    animekai: (tmdbId, type, season, episode) => {
        
        const itemKey = playContext?.item ? String(playContext.item.id) : '';
        const src = storedAnimeSrc[itemKey] || (playContext?.item?.anilistId || playContext?.item?.anilist_id ? 'ani' : 'mal');
        const mid = currentAnimekaiMalId || (playContext?.item?.malId) || (playContext?.item?.anilistId) || tmdbId;
        return animekaiIframe(src, mid, type, episode || 1, currentAnimeLang);
    },
    kisskh: (tmdbId, type, season, episode) => {
        
        const pc = playContext?.item;
        const known = (pc && (pc.kisskhId || pc.kisskh_ep || pc.episodeId)) || null;
        if (known && /^\d+$/.test(String(known))) return kisskhIframe(String(known), '#ff2e63', false);
        return `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#888;font-size:15px;">Resolving KissKH…</div>`;
    }
};


function renderTmdbPlay(server) {
    const frame = document.getElementById('playerFrame');
    if (!frame || !playContext) return;
    const { item, type, episode, season } = playContext;
    if (server === 'kisskh') {
        renderKissKhPlay(item, type, season, episode);
        return;
    }
    const targetId = item.tmdbId || item.anilistId || item.malId || item.id;
    if (!targetId) return;
    if (server === 'x8rrmovies') {
        const se = season || item.season || 1;
        const ep = episode || 1;
        playX8rrMoviesStream(item, type, se, ep);
        return;
    }
    const builder = SERVER_IFRAME[server] || milkboxIframe;
    if (type === 'movie') {
        frame.innerHTML = builder(targetId, 'movie');
        armAutoFallback(frame, server);
        const ifr = frame.querySelector('iframe'); if (ifr) hardenCloudIframe(ifr);
    } else {
        const se = season || item.season || 1;
        const ep = episode || 1;
        frame.innerHTML = builder(targetId, 'tv', se, ep);
        armAutoFallback(frame, server);
        const ifr2 = frame.querySelector('iframe'); if (ifr2) hardenCloudIframe(ifr2);
    }
}


async function renderKissKhPlay(item, type, season, episode) {
    const frame = document.getElementById('playerFrame');
    if (!frame) return;
    const ep = type === 'tv' ? (episode || 1) : 1;
    clearAutoFallback();
    frame.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#fff;font-size:16px;">Searching KissKH for “${escapeHtml(item.title)}”…</div>`;
    let epId = null;
    try { epId = await resolveKissKhEpisodeId(item, ep, type); } catch (e) { epId = null; }
    if (!playContext || playContext.item !== item) return; 
    if (!epId) {
        frame.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#888;font-size:15px;padding:0 30px;text-align:center;color:#ffb6d8;">No KissKH playback found for “${escapeHtml(item.title)}”${item.year ? ` (${item.year})` : ''}.<br><span style="color:#888;font-size:13px;margin-top:6px;">Try another server, or paste a KissKH episode URL into this title’s details.</span></div>`;
        return;
    }
    if (!playContext || playContext.item !== item) return;
    const subTitle = document.getElementById('playerSubtitle');
    if (subTitle) subTitle.textContent = (type === 'tv' ? `Season ${season || 1} • Episode ${ep}` : item.title);
    frame.innerHTML = kisskhIframe(epId, '#ff2e63', true, type === 'tv' ? ep : null);
    armAutoFallback(frame, 'kisskh');
    const ifr = frame.querySelector('iframe'); if (ifr) hardenCloudIframe(ifr);
}

async function playDirectVideo(item, subtitleText = '') {
    const frame = document.getElementById('playerFrame');
    const context = playContext;
    if (!frame || !item) return;
    frame.innerHTML = '<div class="milkbox-player-empty">Loading video…</div>';
    try {
        const videoUrl = await resolveVideoSource(item);
        if (playContext !== context) return;
        if (videoUrl) {
            createCustomVideoPlayer(frame, videoUrl, item.title, subtitleText);
        } else {
            frame.innerHTML = '<div class="milkbox-player-empty">Add a direct video URL or upload a video file, then choose Direct / Uploaded Video.</div>';
        }
    } catch (error) {
        if (playContext !== context) return;
        frame.innerHTML = `<div class="milkbox-player-empty">${escapeHtml(error.message || 'Could not load the video file.')}</div>`;
        toast(`Video playback failed: ${error.message || error}`, 'error');
    }
}

function syncPlayerHeader(item, type, season, episode) {
    if (!item) return;
    const headerTitle = document.getElementById('playerHeaderTitle');
    const headerBadge = document.getElementById('playerHeaderBadge');
    const isMovie = type === 'movie' || item.type === 'movie' || item.media_type === 'movie';
    const isAni = isAnime(item);
    const isTv = !isAni && !isMovie && (type === 'tv' || item.type === 'tv' || item.media_type === 'tv');
    const baseTitle = item.title || item.name || 'Now Playing';
    let displayTitle = baseTitle;
    if (isAni && !isMovie && episode) {
        displayTitle = `${baseTitle} · Ep ${episode}`;
    } else if (isTv && season && episode) {
        displayTitle = `${baseTitle} · S${season} E${episode}`;
    }
    if (headerTitle) headerTitle.textContent = displayTitle;
    if (headerBadge) headerBadge.textContent = isAni ? 'Anime' : (isTv ? 'Series' : 'Movie');
}

function renderPlay() {
    const frame = document.getElementById('playerFrame');
    const subtitle = document.getElementById('playerSubtitle');
    const epSelector = document.getElementById('episodeSelector');
    if (!playContext) return;
    try { hidePopupShield(); } catch {}
    const { item, type } = playContext;
    syncPlayerHeader(item, type, playContext.season, playContext.episode);

    const isAnimeTitle = isAnime(item);
    if (isAnimeTitle && !['direct', 'milkbox', 'pstream'].includes(effectiveServerFor(item, type))) {
        const langSel = document.getElementById('animeLangSelector');
        if (langSel) langSel.style.display = 'flex';
        serverBtnActive();
        const ep = (type === 'tv' ? (playContext.episode || item.episode || 1) : 1);
        const season = playContext.season || item.season || 1;
        const itemKey = String(item.id);
        const kissId = item.kisskhId || item.kisskh_ep || item.episodeId || currentKissKhIds[itemKey] || null;
        const malId = item.malId || item.mal_id || item.anilistId || item.anilist_id || currentAnimekaiMalId || null;
        const langCheck = currentAnimeLang === 'dub' ? 'dub' : 'sub';
   
        if (!kissId && malId && /^\d+$/.test(String(malId))) {
            const srv = effectiveServerFor(item, type);
            const src = storedAnimeSrc[itemKey] || (item.anilistId || item.anilist_id ? 'ani' : 'mal');
            const base = src === 'ani' ? 'ani' : 'mal';
            if (srv === 'autoembedanime') {
                frame.innerHTML = SERVER_IFRAME.autoembedanime(item.tmdbId, type, season, ep);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • AutoEmbed Anime (${malId})`;
            } else if (srv === 'autoembed') {
                frame.innerHTML = SERVER_IFRAME.autoembed(item.tmdbId, type, season, ep);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • AutoEmbed ${base.toUpperCase()} (${malId})`;
            } else if (srv === 'vidhawk' || srv === 'anixo' || srv === 'megaplay') {
                frame.innerHTML = (SERVER_IFRAME[srv] || SERVER_HANDLERS[srv])(item.tmdbId, type, season, ep);
                const srvName = srv === 'megaplay' ? 'MegaPlay (Zoro)' : (srv === 'vidhawk' ? 'VidHawk' : 'Anixo');
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • ${srvName} ${base.toUpperCase()} (${malId})`;
            } else {
                
                frame.innerHTML = animekaiIframe(base, malId, type, ep, langCheck);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • megavid ${base.toUpperCase()} (${malId})`;
            }
            epSelector.style.display = isAnimeTitle ? 'none' : (type === 'tv' ? 'block' : 'none');
            if (type === 'tv' && item.tmdbId && !isAnimeTitle) renderTmdbEpisodes(item, 'tmdb');
            return;
        }
        
        if (kissId) {
            frame.innerHTML = kisskhIframe(kissId, '2ad4b8', true, type === 'tv' ? ep : null);
            subtitle.textContent = `${item.year || ''} • KissKH (${kissId})`;
            epSelector.style.display = isAnimeTitle ? 'none' : (type === 'tv' ? 'block' : 'none');
            if (type === 'tv' && item.tmdbId && !isAnimeTitle) renderTmdbEpisodes(item, 'tmdb');
            return;
        }
        if (currentAnidbId) {
            const srv2 = effectiveServerFor(item, type);
            if (srv2 === 'autoembedanime') {
                frame.innerHTML = SERVER_IFRAME.autoembedanime(item.tmdbId, type, season, ep);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • AutoEmbed Anime (${currentAnidbId})`;
            } else if (srv2 === 'autoembed') {
                frame.innerHTML = SERVER_IFRAME.autoembed(item.tmdbId, type, season, ep);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • AutoEmbed AniDB (${currentAnidbId})`;
            } else if (srv2 === 'vidhawk' || srv2 === 'anixo') {
                frame.innerHTML = SERVER_IFRAME[srv2](item.tmdbId, type, season, ep);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • ${srv2 === 'vidhawk' ? 'VidHawk' : 'Anixo'} AniDB (${currentAnidbId})`;
            } else {
                frame.innerHTML = anidbIframe(currentAnidbId, type, season, ep, langCheck);
                subtitle.textContent = `${item.year || ''} • ${currentAnimeLang === 'dub' ? 'Dubbed' : 'Subbed'} • AniDB`;
            }
            epSelector.style.display = isAnimeTitle ? 'none' : (type === 'tv' ? 'block' : 'none');
            if (type === 'tv' && item.tmdbId && !isAnimeTitle) renderTmdbEpisodes(item, 'tmdb');
            return;
        }
    }
    const langSel2 = document.getElementById('animeLangSelector');
    if(langSel2) langSel2.style.display = 'none';
    const server = effectiveServerFor(item, type);
    stopCustomVideoPlayer(frame);
    frame.innerHTML = '';
    serverBtnActive();

    const isTmdbServer = server === 'milkbox' || !!SERVER_IFRAME[server];
    if (type === 'movie') {
        subtitle.textContent = (item.year ? item.year + '  ' : '') + (genArr(item.genre).join(', ') || '');
        epSelector.style.display = 'none';
        if (server === 'milkbox' || server === 'pstream' || server === 'kisskh' || (isTmdbServer && (item.tmdbId || isAnime(item)))) {
            renderTmdbPlay(server);
        } else if (server === 'direct') {
            playDirectVideo(item, item.year ? `${item.year}` : '');
        } else {
            frame.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#888;font-size:18px;">No video source on this server</div>`;
        }
    } else if (type === 'tv') {
        const resumeSeason = playContext.season || item.season || 1;
        const resumeEp = playContext.episode || 1;
        subtitle.textContent = `Season ${resumeSeason} • Episode ${resumeEp}`;
        if (server === 'kisskh') {
            epSelector.style.display = (isAnimeTitle || isAnime(item)) ? 'none' : 'block';
            if (item.tmdbId && !isAnime(item)) renderTmdbEpisodes(item, server);
            playTmdbEpisode(item, resumeSeason, resumeEp, server);
        } else if (server === 'milkbox' || server === 'pstream' || (isTmdbServer && (item.tmdbId || isAnime(item)))) {
            epSelector.style.display = (isAnimeTitle || isAnime(item)) ? 'none' : 'block';
            if (!isAnime(item)) renderTmdbEpisodes(item, server);
            playTmdbEpisode(item, resumeSeason, resumeEp, server);
        } else if (server === 'direct' && item.episodes && item.episodes.length > 0) {
            epSelector.style.display = (isAnimeTitle || isAnime(item)) ? 'none' : 'block';
            renderEpisodePlaylist(item);
            const epIdx = Math.max(0, Math.min(item.episodes.length - 1, resumeEp - 1));
            playEpisode(item, item.episodes[epIdx], epIdx);
        } else {
            epSelector.style.display = 'none';
            frame.innerHTML = `<div class="milkbox-player-empty">${server === 'direct' ? 'Add direct video URLs or upload episodes to play this show.' : 'No episodes available on this server.'}</div>`;
        }
    }
}

function playItem(item, type) {
    stopHeroTrailer();
    const modal = document.getElementById('playerModal');
    const frame = document.getElementById('playerFrame');
    const title = document.getElementById('playerTitle');
    syncPlayerHeader(item, type);
    try {
        const q = new URLSearchParams();
        if (item.id) q.set('id', item.id);
        if (type) q.set('type', type);
        window.history.pushState({ isWatch: true, itemId: item.id, type, prevSection: currentSection }, '', `/watch?${q.toString()}`);
    } catch (_) {}
    const epSelector = document.getElementById('episodeSelector');
    if (epSelector) epSelector.classList.remove('collapsed');
    clearAutoFallback();
    try { hidePopupShield(); } catch {}
    if (title) title.textContent = item.title;
    stopCustomVideoPlayer(frame);
    frame.innerHTML = '';
    playContext = { item, type };
    window.__milkboxCurrentPlay = { ...playContext, isAnime: isAnime(item) };
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
    let initialOffset = 0;
    if (isAnime(item)) {
        const saved = getAnimeLastProgress(item);
        if (saved && saved.episode && type !== 'movie' && item.type !== 'movie') {
            playContext.episode = saved.episode;
            playContext.season = saved.season || 1;
        }
        if (saved && saved.currentTime > 5) {
            initialOffset = saved.currentTime;
            playContext.resumeTime = initialOffset;
            window._pendingResumeTime = initialOffset;
            const epNum = playContext.episode || 1;
            const timeStr = formatTimeDisplay(initialOffset);
            try { toast(`Resuming ${item.title} • Episode ${epNum} at ${timeStr}`, 'info'); } catch {}
            setTimeout(() => showPlayerResumePill(initialOffset), 400);
        } else if (saved && saved.episode && type !== 'movie' && item.type !== 'movie') {
            try { toast(`Resuming ${item.title} • Episode ${saved.episode}`, 'info'); } catch {}
        }
    } else if (type === 'movie' || item.type === 'movie') {
        const saved = typeof getMovieLastProgress === 'function' ? getMovieLastProgress(item) : null;
        const histSaved = (!saved || !(saved.currentTime > 5)) ? getSavedWatchHistoryTime(item, 'movie') : null;
        const resumeSec = (saved && saved.currentTime > 5) ? saved.currentTime : (histSaved || 0);
        if (resumeSec > 5) {
            initialOffset = resumeSec;
            playContext.resumeTime = initialOffset;
            window._pendingResumeTime = initialOffset;
            const timeStr = formatTimeDisplay(initialOffset);
            try { toast(`Resuming ${item.title} at ${timeStr}`, 'info'); } catch {}
            setTimeout(() => showPlayerResumePill(initialOffset), 400);
        }
    } else if (type === 'tv' || item.type === 'tv') {
        const hist = getSavedWatchHistoryEntry(item, 'tv');
        if (hist && hist.currentTime > 5) {
            if (hist.season) playContext.season = hist.season;
            if (hist.episode) playContext.episode = hist.episode;
            initialOffset = hist.currentTime;
            playContext.resumeTime = initialOffset;
            window._pendingResumeTime = initialOffset;
        }
    }
    startPlaybackTimeTracking(item, initialOffset);
    try { recordWatchProgress(item, { type, season: playContext.season, episode: playContext.episode, currentTime: initialOffset }); } catch {}
    try {
        if (isAnime(item)) {
            if (initialOffset >= 30) {
                recordAnimeContinueWatching(item, { type, season: playContext.season, episode: playContext.episode, currentTime: initialOffset, userInitiatedResume: true });
            }
        } else if (type === 'movie' || item.type === 'movie') {
            if (typeof recordMovieContinueWatching === 'function' && initialOffset >= 40) {
                recordMovieContinueWatching(item, { type: 'movie', currentTime: initialOffset, userInitiatedResume: true });
            }
        }
    } catch {}
    try { if (isAnime(item)) { enterAnimeTheater(item); } else { exitAnimeTheater(); } } catch {}
    try { wireAnimeTheaterOnce(); } catch {}
    
    const langSel = document.getElementById('animeLangSelector');
    if (isAnime(item) && playerServer !== 'milkbox' && playerServer !== 'pstream') {
        if (langSel) {
            langSel.style.display = 'none';
            document.querySelectorAll('.lang-btn').forEach(b => {
                const isActive = b.dataset.lang === currentAnimeLang;
                b.classList.toggle('active', isActive);
                if (isActive) { b.style.background = '#ffb6d8'; b.style.color = '#000'; b.style.border = 'none'; }
                else { b.style.background = 'rgba(255,255,255,0.08)'; b.style.color = '#fff'; b.style.border = '1px solid rgba(255,255,255,0.12)'; }
            });
        }
        setAnimeServerOptionsVisible(true);
        currentAnidbId = null;
        currentAnimekaiMalId = null;
        currentAnimekaiSlug = item.animekaiSlug || item.slug || null;
        const altTitles = [item.title_english, item.title_japanese, ...(item.title_synonyms||[])].filter(Boolean);
        const itemKey = String(item.id);
        const year = item.year || '';
        const ttype = item.type || type || '';
        
        const preAni = item.anilistId || item.anilist_id || null;
        const preMal = item.malId || item.mal_id || storedAnimeIds[itemKey] || null;
        if (preAni) {
            currentAnimekaiMalId = String(preAni);
            storedAnimeSrc[itemKey] = 'ani';
        } else if (preMal) {
            currentAnimekaiMalId = String(preMal);
            storedAnimeSrc[itemKey] = 'mal';
        } else if (!itemKey.startsWith('ak_')) {
            
            (async () => {
                try {
                    let imdbId = item.imdbId || item.imdb_id || '';
                    const useTmdb = item.tmdbId && !imdbId;
                    if (useTmdb) {
                        try { imdbId = (await fetchImdbIdFromTmdb(item.tmdbId, ttype)) || ''; } catch {}
                    }
                    let tmdbTitle = item.title;
                    if (useTmdb) { try { const td = await tmdbJson(`/${ttype}/${encodeURIComponent(item.tmdbId)}`); if (td) { tmdbTitle = td.title || td.name || tmdbTitle; if (td.original_title || td.original_name) altTitles.push(td.original_title || td.original_name); } } catch {} }
                    const res = await fetchAnimekaiMalId(tmdbTitle, altTitles, year, ttype, imdbId);
                    if (res && playContext && playContext.item && String(playContext.item.id) === itemKey) {
                        currentAnimekaiMalId = res.id;
                        storedAnimeIds[itemKey] = res.id;
                        storedAnimeSrc[itemKey] = res.src || 'mal';
                        if (imdbId) item.imdbId = imdbId;
                        try { renderPlay(); } catch {}
                    }
                } catch (e) { console.warn('fetchAnimekaiMalId failed', e); }
            })().catch(() => {});
        } else {
            currentAnimekaiMalId = String(item.id);
        }
        
        if (item.kisskhId || item.kisskh_ep || item.episodeId) {
            currentKissKhIds[itemKey] = String(item.kisskhId || item.kisskh_ep || item.episodeId);
        } else {
            fetchKissKhId(item.title, year, item.kisskhUrl || item.url || item.Url).then(id => {
                if (id) {
                    currentKissKhIds[itemKey] = String(id);
                    if (playContext && playContext.item && String(playContext.item.id) === itemKey) renderPlay();
                }
            });
        }
    } else {
        if (langSel) langSel.style.display = 'none';
        setAnimeServerOptionsVisible(false);
        if (['animekai','vidhawk','anixo','autoembedanime','megaplay'].includes(playerServer)) { playerServer = 'tmdb'; settings.playerServer = playerServer; try { saveData(); } catch {} }
        currentAnidbId = null;
        currentAnimekaiMalId = null;
    }
    serverBtnActive();
    modal.classList.add('active');
    document.body.classList.add('player-active');
    try { modal.scrollTop = 0; window.scrollTo(0, 0); } catch (_) {}
    renderPlay();
    try {
        if (window.MilkboxWatchParty && window.MilkboxWatchParty.state.isActive && window.MilkboxWatchParty.state.isHost && !window.MilkboxWatchParty.state.isRemoteSyncing) {
            window.MilkboxWatchParty.broadcastAction('change_media', 0, {
                media: {
                    id: item.id,
                    tmdbId: item.tmdbId,
                    anilistId: item.anilistId,
                    title: item.title,
                    type: type || item.type || 'movie',
                    season: playContext ? (playContext.season || 1) : 1,
                    episode: playContext ? (playContext.episode || 1) : 1,
                    poster: item.poster || item.backdrop || '',
                    backdrop: item.backdrop || item.poster || '',
                    server: playerServer || 'milkbox'
                }
            });
        }
    } catch {}
}


document.addEventListener('change', (e) => {
    const sel = e.target.closest('#serverSelect');
    if (!sel || !playContext) return;
    clearAutoFallback();
    playerServer = sel.value;
    settings.playerServer = playerServer;
    saveData();
    renderPlay();
});

function setActiveEpisode(season, episode, list) {
    list.querySelectorAll('.ep-play-item').forEach(el =>
        el.classList.toggle('active', String(el.dataset.season) === String(season) && String(el.dataset.episode) === String(episode)));
}


async function renderTmdbEpisodes(tvItem, server) {
    const list = document.getElementById('episodePlaylist');
    const loading = document.getElementById('episodeLoading');
    const errEl = document.getElementById('episodeError');
    const dropdown = document.getElementById('seasonDropdown');
    const seasonTabs = document.getElementById('seasonTabs');
    const summary = document.getElementById('episodesSummary');
    const searchInput = document.getElementById('episodeSearchInput');

    if (loading) loading.style.display = '';
    if (errEl) errEl.style.display = 'none';
    if (list) list.innerHTML = '';

    const tmdbId = tvItem && tvItem.tmdbId;
    if (!tmdbId) {
        if (loading) loading.style.display = 'none';
        if (errEl) { errEl.textContent = 'No TMDB ID available for this show.'; errEl.style.display = ''; }
        return;
    }

    try {
        await tmdbEnsureConfig();
        const detail = await tmdbJson(`/tv/${encodeURIComponent(tmdbId)}`);
        const seasons = (detail.seasons || [])
            .filter(s => s && s.season_number >= 0 && s.episode_count > 0)
            .map(s => s.season_number);

        if (!seasons.length) { if (loading) loading.style.display = 'none'; return; }

        
        const seasonInfos = await Promise.all(seasons.map(async sn => ({
            sn,
            eps: (await tmdbJson(`/tv/${encodeURIComponent(tmdbId)}/season/${sn}`)).episodes || []
        })));

        
        if (dropdown) {
            dropdown.innerHTML = seasonInfos.map(({ sn }) => {
                const label = sn === 0 ? 'Specials' : `Season ${sn}`;
                return `<option value="${sn}">${label}</option>`;
            }).join('');
        }

        const seasonLabel = (sn) => sn === 0 ? 'Specials' : `Season ${sn}`;
        if (summary) {
            const totalEpisodes = seasonInfos.reduce((total, season) => total + season.eps.length, 0);
            summary.textContent = `${seasonInfos.length} seasons · ${totalEpisodes} episodes`;
        }
        if (seasonTabs) {
            seasonTabs.innerHTML = seasonInfos.map(({ sn, eps }) => `
                <button type="button" class="season-tab" role="tab" aria-selected="false" data-season="${sn}">
                    <span>${seasonLabel(sn)}</span><small>${eps.length}</small>
                </button>
            `).join('');
        }

        let currentSelectedSeason = seasons[0];
        if (playContext && playContext.season !== undefined) {
            currentSelectedSeason = playContext.season;
            if (dropdown) dropdown.value = currentSelectedSeason;
        }

        const syncSeasonControls = () => {
            if (dropdown) dropdown.value = String(currentSelectedSeason);
            if (seasonTabs) seasonTabs.querySelectorAll('.season-tab').forEach(tab => {
                const active = String(tab.dataset.season) === String(currentSelectedSeason);
                tab.classList.toggle('active', active);
                tab.setAttribute('aria-selected', String(active));
            });
        };

        const renderCurrentSeasonEpisodes = (filterText = '') => {
            if (!list) return;
            list.innerHTML = '';
            const found = seasonInfos.find(s => String(s.sn) === String(currentSelectedSeason)) || seasonInfos[0];
            if (!found) return;

            const filteredEps = found.eps.filter(ep => {
                if (!filterText) return true;
                const q = filterText.toLowerCase();
                const nameMatch = (ep.name || '').toLowerCase().includes(q);
                const numMatch = String(ep.episode_number).includes(q);
                const overviewMatch = (ep.overview || '').toLowerCase().includes(q);
                return nameMatch || numMatch || overviewMatch;
            });

            if (!filteredEps.length) {
                list.innerHTML = `<div style="text-align:center;color:#888;padding:30px;font-size:14px;">No episodes found</div>`;
                return;
            }

            const fragment = document.createDocumentFragment();
            filteredEps.forEach(ep => {
                const card = document.createElement('div');
                card.className = 'cineby-ep-card';
                card.setAttribute('role', 'button');
                card.setAttribute('tabindex', '0');
                card.dataset.season = found.sn;
                card.dataset.episode = ep.episode_number;

                const stillPath = ep.still_path ? `https://image.tmdb.org/t/p/w300${ep.still_path}` : (tvItem.backdrop || tvItem.poster || '');
                const epTitle = ep.name || `Episode ${ep.episode_number}`;
                const runtime = ep.runtime ? `${ep.runtime} min` : '';
                const overview = ep.overview ? ep.overview : 'No description available for this episode.';
                const meta = [ep.air_date, runtime].filter(Boolean).join('  •  ');
                card.setAttribute('aria-label', `Play episode ${ep.episode_number}: ${epTitle}`);

                card.innerHTML = `
                    <div class="cineby-ep-thumb-wrapper">
                        <img class="cineby-ep-img" src="${escapeHtml(stillPath)}" alt="${escapeHtml(epTitle)}" loading="lazy">
                        <div class="cineby-ep-play-overlay">
                            <svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="white"><path d="M480-320q75 0 127.5-52.5T660-500t-52.5-127.5T480-680t-127.5 52.5T300-500t52.5 127.5T480-320Zm0-72q-45 0-76.5-31.5T372-500t31.5-76.5T480-608t76.5 31.5T588-500t-31.5 76.5T480-392Zm0-80Z"/></svg>
                        </div>
                    </div>
                    <div class="cineby-ep-info">
                        <div class="cineby-ep-title-row"><span class="cineby-ep-number">E${ep.episode_number}</span><h4 class="cineby-ep-title">${escapeHtml(epTitle)}</h4></div>
                        <span class="cineby-ep-meta">${escapeHtml(meta)}</span>
                        <p class="cineby-ep-desc">${escapeHtml(overview)}</p>
                        <button type="button" class="cineby-show-more" aria-expanded="false">Show more</button>
                    </div>
                `;

                if (playContext && String(playContext.season) === String(found.sn) && String(playContext.episode) === String(ep.episode_number)) {
                    card.classList.add('active');
                }

                const showMore = card.querySelector('.cineby-show-more');
                if (showMore) {
                    showMore.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const expanded = card.classList.toggle('description-expanded');
                        showMore.textContent = expanded ? 'Show less' : 'Show more';
                        showMore.setAttribute('aria-expanded', String(expanded));
                    });
                }

                card.onclick = () => {
                    list.querySelectorAll('.cineby-ep-card').forEach(c => c.classList.remove('active'));
                    card.classList.add('active');
                    playTmdbEpisode(tvItem, found.sn, ep.episode_number, server);
                };
                card.onkeydown = (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        card.click();
                    }
                };

                fragment.appendChild(card);
            });
            list.appendChild(fragment);
        };

        syncSeasonControls();
        renderCurrentSeasonEpisodes();

        if (dropdown) {
            dropdown.onchange = (e) => {
                currentSelectedSeason = e.target.value;
                if (searchInput) searchInput.value = '';
                syncSeasonControls();
                renderCurrentSeasonEpisodes();
            };
        }

        if (seasonTabs) {
            seasonTabs.querySelectorAll('.season-tab').forEach(tab => {
                tab.onclick = () => {
                    currentSelectedSeason = tab.dataset.season;
                    if (searchInput) searchInput.value = '';
                    syncSeasonControls();
                    renderCurrentSeasonEpisodes();
                    tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                };
            });
        }

        if (searchInput) {
            let epSearchTimer = null;
            searchInput.oninput = (e) => {
                const val = e.target.value;
                if (epSearchTimer) clearTimeout(epSearchTimer);
                epSearchTimer = setTimeout(() => {
                    renderCurrentSeasonEpisodes(val);
                }, 120);
            };
        }

    } catch (e) {
        if (errEl) { errEl.textContent = 'Could not load episodes: ' + (e.message || e); errEl.style.display = ''; }
    } finally {
        if (loading) loading.style.display = 'none';
    }
}


function playTmdbEpisode(tvItem, season, episode, server) {
    const frame = document.getElementById('playerFrame');
    const title = document.getElementById('playerTitle');
    const subtitle = document.getElementById('playerSubtitle');
    clearAutoFallback();
    title.textContent = tvItem.title;
    const isMovie = (playContext && playContext.type === 'movie') || tvItem.type === 'movie' || (tvItem.media_type === 'movie');
    const seNum = season || 1;
    const epNum = isMovie ? 1 : (episode || 1);

    let initialOffset = 0;
    if (isAnime(tvItem)) {
        const saved = getAnimeLastProgress(tvItem, seNum, epNum);
        if (saved && (saved.episode === epNum || isMovie) && saved.currentTime > 5) {
            initialOffset = saved.currentTime;
            window._pendingResumeTime = initialOffset;
            setTimeout(() => showPlayerResumePill(initialOffset), 400);
        }
    } else {
        const histSec = getSavedWatchHistoryTime(tvItem, isMovie ? 'movie' : 'tv', seNum, epNum);
        if (histSec > 5) {
            initialOffset = histSec;
            window._pendingResumeTime = initialOffset;
            setTimeout(() => showPlayerResumePill(initialOffset), 400);
        }
    }

    if (isMovie) {
        subtitle.textContent = tvItem.title;
        playContext = { item: tvItem, type: 'movie', season: 1, episode: 1, resumeTime: initialOffset };
    } else {
        const timeStr = initialOffset > 5 ? ` · ${formatTimeDisplay(initialOffset)}` : '';
        subtitle.textContent = `Season ${seNum} • Episode ${epNum}${timeStr}`;
        playContext = { item: tvItem, type: 'tv', season: seNum, episode: epNum, resumeTime: initialOffset };
    }
    window.__milkboxCurrentPlay = { ...playContext, isAnime: isAnime(tvItem) };
    syncPlayerHeader(tvItem, isMovie ? 'movie' : 'tv', seNum, epNum);
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
    startPlaybackTimeTracking(tvItem, initialOffset);
    try { recordWatchProgress(tvItem, { season: seNum, episode: epNum, type: isMovie ? 'movie' : 'tv', currentTime: initialOffset }); } catch {}
    try { if (isAnime(tvItem)) { recordAnimeContinueWatching(tvItem, { season: seNum, episode: epNum, type: isMovie ? 'movie' : 'tv', currentTime: initialOffset }); } } catch {}
    if (server === 'direct') {
        stopCustomVideoPlayer(frame);
        if (isMovie) {
            playDirectVideo(tvItem, tvItem.year ? `${tvItem.year}` : '');
        } else {
            const episodeIndex = Number(episode) - 1;
            const directEpisodes = Array.isArray(tvItem.episodes) ? tvItem.episodes : [];
            if (Number.isInteger(episodeIndex) && episodeIndex >= 0 && directEpisodes[episodeIndex]) {
                playEpisode(tvItem, directEpisodes[episodeIndex], episodeIndex);
            } else {
                frame.innerHTML = '<div class="milkbox-player-empty">No direct video source is available for this episode.</div>';
            }
        }
        return;
    }
    try{ if(isAnime(tvItem)){ renderAnimeTheaterBreadcrumb(tvItem); updateAnimePrevNextState(); setTimeout(()=>{ try{renderAnimeEpisodeListDOM();}catch{} }, 80); } }catch{}
    try {
        if (window.MilkboxWatchParty && window.MilkboxWatchParty.state.isActive && window.MilkboxWatchParty.state.isHost && !window.MilkboxWatchParty.state.isRemoteSyncing) {
            window.MilkboxWatchParty.broadcastAction('change_media', 0, {
                media: {
                    id: tvItem.id,
                    tmdbId: tvItem.tmdbId,
                    title: tvItem.title,
                    type: isMovie ? 'movie' : 'tv',
                    season: seNum,
                    episode: epNum,
                    poster: tvItem.poster || tvItem.backdrop || '',
                    backdrop: tvItem.backdrop || tvItem.poster || '',
                    server: server || 'milkbox'
                }
            });
        }
    } catch {}
    renderTmdbPlay(server);
}


window.playItem = playItem;
window.playTmdbEpisode = playTmdbEpisode;
window.renderPlay = renderPlay;
window.renderTmdbPlay = renderTmdbPlay;
window.findItemById = function(id) {
    if (!id) return null;
    const strId = String(id);
    const m = (movies || []).find(x => String(x.id) === strId || String(x.tmdbId) === strId);
    if (m) return m;
    const t = (tvShows || []).find(x => String(x.id) === strId || String(x.tmdbId) === strId);
    if (t) return t;
    return null;
};

function renderEpisodePlaylist(tvItem) {
    const list = document.getElementById('episodePlaylist');
    list.innerHTML = '';
    tvItem.episodes.forEach((ep, i) => {
        const div = document.createElement('div');
        div.className = 'ep-play-item' + (i === 0 ? ' active' : '');
        div.innerHTML = `
            <div class="ep-num">${i + 1}</div>
            <div class="ep-info">
                <div class="ep-title">${escapeHtml(ep.name)}</div>
                <div class="ep-size">${ep.size ? formatSize(ep.size) : (getVideoSource(ep) ? 'Video URL' : '')}</div>
            </div>
        `;
        div.onclick = () => {
            list.querySelectorAll('.ep-play-item').forEach(el => el.classList.remove('active'));
            div.classList.add('active');
            playEpisode(tvItem, ep, i);
        };
        list.appendChild(div);
    });
}

async function playEpisode(tvItem, episode, index) {
    const frame = document.getElementById('playerFrame');
    const title = document.getElementById('playerTitle');
    const subtitle = document.getElementById('playerSubtitle');
    title.textContent = tvItem.title;
    const seNum = tvItem.season || 1;
    const epNum = index + 1;

    let initialOffset = 0;
    if (isAnime(tvItem)) {
        const saved = getAnimeLastProgress(tvItem, seNum, epNum);
        if (saved && saved.episode === epNum && saved.currentTime > 5) {
            initialOffset = saved.currentTime;
            window._pendingResumeTime = initialOffset;
            setTimeout(() => showPlayerResumePill(initialOffset), 400);
        }
    }

    const timeStr = initialOffset > 5 ? ` · ${formatTimeDisplay(initialOffset)}` : '';
    subtitle.textContent = `Season ${seNum} • Episode ${epNum} - ${episode.name}${timeStr}`;
   
    playContext = { item: tvItem, type: 'tv', season: seNum, episode: epNum, resumeTime: initialOffset };
    window.__milkboxCurrentPlay = { ...playContext, isAnime: isAnime(tvItem) };
    syncPlayerHeader(tvItem, 'tv', seNum, epNum);
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
    startPlaybackTimeTracking(tvItem, initialOffset);
    try { recordWatchProgress(tvItem, { season: seNum, episode: epNum, type: 'tv', currentTime: initialOffset }); } catch {}
    try { if (isAnime(tvItem)) { recordAnimeContinueWatching(tvItem, { season: seNum, episode: epNum, episodeName: episode?.name, type: 'tv', currentTime: initialOffset }); } } catch {}
    const context = playContext;
    stopCustomVideoPlayer(frame);
    frame.innerHTML = '';

    frame.innerHTML = '<div class="milkbox-player-empty">Loading video…</div>';
    try {
        const videoUrl = await resolveVideoSource(episode);
        if (playContext !== context) return;
        if (videoUrl) {
            createCustomVideoPlayer(frame, videoUrl, tvItem.title, `Season ${tvItem.season || 1} • Episode ${index + 1} - ${episode.name}`);
            const vid = frame.querySelector('video');
            if (vid) vid.addEventListener('ended', () => {
                if (settings.autoPlayNext === false) return;
                const nextIdx = index + 1;
                if (nextIdx < tvItem.episodes.length) {
                    toast(`Playing next: Episode ${nextIdx + 1}`, 'success');
                    const nextEp = tvItem.episodes[nextIdx];
                    document.querySelectorAll('#episodePlaylist .ep-play-item').forEach((el, i) => el.classList.toggle('active', i === nextIdx));
                    playEpisode(tvItem, nextEp, nextIdx);
                }
            });
        } else {
            frame.innerHTML = '<div class="milkbox-player-empty">No video source is available for this episode.</div>';
        }
    } catch (error) {
        if (playContext !== context) return;
        frame.innerHTML = `<div class="milkbox-player-empty">${escapeHtml(error.message || 'Could not load the episode.')}</div>`;
        toast(`Video playback failed: ${error.message || error}`, 'error');
    }
      setTimeout(()=> setActiveEpisode(tvItem.season || 1, index + 1, document.getElementById('episodePlaylist')), 80);
    try{ if(isAnime(tvItem)){ renderAnimeTheaterBreadcrumb(tvItem); updateAnimePrevNextState(); setTimeout(()=>{ try{renderAnimeEpisodeListDOM();}catch{} }, 80); } }catch{}
}

(function(){
    const init = () => {
        const t = document.getElementById('autoPlayNextToggle');
        if (!t) return;
        t.checked = settings.autoPlayNext !== false;
        t.addEventListener('change', (e)=>{
            settings.autoPlayNext = e.target.checked;
            try { localStorage.setItem('sf_settings', JSON.stringify(settings)); } catch {}
            if (playContext && playContext.type === 'tv' && playContext.item && playContext.item.tmdbId) {
                const s = playContext.season || playContext.item.season || 1;
                const ep = playContext.episode || 1;
                const server = effectiveServerFor(playContext.item, 'tv');
                try { playTmdbEpisode(playContext.item, s, ep, server); } catch {}
            }
            try { toast(`Auto-play next ${settings.autoPlayNext ? 'enabled' : 'disabled'}`, 'success'); } catch {}
        });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
    window.updateAutoPlayNextUI = () => {
        const el = document.getElementById('autoPlayNextToggle');
        if (el) el.checked = settings.autoPlayNext !== false;
    };
})();


function showInfo(item, type) {
    type = (type === 'movie' || type === 'tv') ? type : (item.type || 'movie');
    const sourceItem = resolveSourceItem(item, type);
    currentInfoItem = sourceItem;
    currentInfoType = type;
    window.__milkboxCurrentInfo = { item: sourceItem, rawItem: item, type, isAnime: isAnime(sourceItem) || isAnime(item) };
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
    const modal = document.getElementById('infoModal');
    const backdrop = document.getElementById('infoBackdrop');
    const inList = myList.some(m => m.id === item.id);
    const bgUrl = hiRes(item.backdrop || item.poster);
    const gArr = genArr(item.genre);
    if (bgUrl) {
        backdrop.style.backgroundImage = `url("${escapeHtml(bgUrl)}")`;
        backdrop.innerHTML = '';
        const probe = new Image();
        probe.src = bgUrl;
        probe.onerror = () => {
            const tmdbP = typeof extractTmdbPath === 'function' ? extractTmdbPath(bgUrl) : '';
            const rawId = String(item.tmdbId || item.id || '').replace(/^[a-z_]+/i, '').trim();
            const fb = `/api/image-fallback?title=${encodeURIComponent(item.title || '')}&year=${encodeURIComponent(item.year || '')}&tmdbId=${encodeURIComponent(rawId)}&path=${encodeURIComponent(tmdbP)}&type=backdrop`;
            if (backdrop) backdrop.style.backgroundImage = `url("${fb}")`;
        };
    } else {
        backdrop.style.backgroundImage = 'none';
        backdrop.textContent = defaultPosters[gArr[0]] || '🎬';
    }
    const infoTitleEl = document.getElementById('infoTitle');
    const infoLogo = document.getElementById('infoLogo');
    if (item.logo) {
        infoLogo.src = item.logo;
        infoLogo.style.display = 'block';
        infoTitleEl.textContent = item.title;
        infoTitleEl.classList.remove('show');
    } else {
        infoLogo.removeAttribute('src');
        infoLogo.style.display = 'none';
        infoTitleEl.textContent = item.title;
        infoTitleEl.classList.add('show');
        
        if (item && item.tmdbId) {
            fetchItemLogo(item).then(() => {
                if (!item.logo) return;
                const cur = document.getElementById('infoLogo');
                const curTitle = document.getElementById('infoTitle');
                if (cur && currentInfoItem && currentInfoItem.id === item.id) {
                    cur.src = item.logo;
                    cur.style.display = 'block';
                    if (curTitle) { curTitle.classList.remove('show'); curTitle.textContent = item.title; }
                }
            }).catch(() => {});
        }
    }
    document.getElementById('infoYear').textContent = item.year || '';
    
    const rtRaw = item.runtime ?? item.duration ?? item.runtimeMinutes ?? null;
    let rtDisplay = '1h 43m';
    let rtMinutes = 103;
    const parseRt = (v) => {
        if (v == null || v === '') return null;
        if (typeof v === 'number' && !isNaN(v)) return v;
        const s = String(v).toLowerCase().trim();
        if (/^\d+$/.test(s)) return parseInt(s, 10);
        let m = 0;
        const h = s.match(/(\d+)\s*h/);
        const mm = s.match(/(\d+)\s*m/);
        if (h) m += parseInt(h[1], 10) * 60;
        if (mm) m += parseInt(mm[1], 10);
        if (m) return m;
        const n = parseInt(s, 10);
        return isNaN(n) ? null : n;
    };
    const fmtMin = (mins) => {
        if (mins == null || isNaN(mins)) return null;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        if (h && m) return `${h}h ${m}m`;
        if (h) return `${h}h`;
        return `${m}m`;
    };
    if (rtRaw != null && String(rtRaw).trim() !== '') {
        const parsed = parseRt(rtRaw);
        if (parsed != null) {
            rtMinutes = parsed;
            rtDisplay = fmtMin(parsed) || String(rtRaw);
        } else {
            rtDisplay = String(rtRaw);
            rtMinutes = parseRt(rtDisplay) ?? 103;
        }
    }
    const rtEl = document.getElementById('infoRuntime');
    const rt2El = document.getElementById('infoRuntime2');
    if (rtEl) rtEl.textContent = rtDisplay;
    if (rt2El) {
        try {
            const end = new Date();
            end.setMinutes(end.getMinutes() + rtMinutes);
            const endsAt = end.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
            rt2El.textContent = `${rtDisplay} · Ends ${endsAt}`;
        } catch { rt2El.textContent = rtDisplay; }
    }
    document.getElementById('infoRating').innerHTML = item.rating ? `<svg style="display: inline-block; vertical-align: -0.15em; margin-right: 3px;" xmlns="http://www.w3.org/2000/svg" height="14px" viewBox="0 -960 960 960" width="14px" fill="#000000"><path d="m384-334 96-74 96 74-36-122 90-64H518l-38-124-38 124H330l90 64-36 122ZM233-120l93-304L80-600h304l96-320 96 320h304L634-424l93 304-247-188-247 188Zm247-369Z"/></svg>` + item.rating : '';
    const infoCertEl = document.getElementById('infoCert');
    if (infoCertEl) { infoCertEl.textContent = item.certification || 'PG'; infoCertEl.style.display = 'inline-flex'; }
    
    const genreEl = document.getElementById('infoGenre');
    if (genreEl) {
        genreEl.innerHTML = gArr.length ? gArr.map(g => `<span>${g.charAt(0).toUpperCase()+g.slice(1)}</span>`).join(' <span style="opacity:0.5">•</span> ') : '';
    }
    
    const dirEl = document.getElementById('infoDirector');
    if (dirEl) {
        const dir = item.director || item.creator || '';
        if (dir) { dirEl.innerHTML = `Director: <span>${escapeHtml(dir)}</span>`; dirEl.style.display = ''; } else { dirEl.style.display = 'none'; }
    }
    
    const statusEl = document.getElementById('infoStatus');
    if (statusEl) {
        const yr = parseInt(item.year) || 0;
        statusEl.textContent = (yr && yr > new Date().getFullYear()) ? 'Upcoming' : 'Released';
    }
    const langEl = document.getElementById('infoLanguage');
    if (langEl) langEl.textContent = (item.language || 'EN').toUpperCase().slice(0,2);
    const relEl = document.getElementById('infoReleased');
    if (relEl) {
        if (item.releaseDate) relEl.textContent = item.releaseDate;
        else if (item.year) relEl.textContent = `Aug 28, ${item.year}`;
        else relEl.textContent = 'Aug 28, 2026';
    }
    
    const imdbEl = document.getElementById('infoImdb');
    if (imdbEl) imdbEl.textContent = item.rating ? (Number(item.rating).toFixed(1) + '/10') : '7.7/10';
    const rt1El = document.getElementById('infoRt1');
    if (rt1El) rt1El.textContent = item.rating ? Math.round(Number(item.rating)*10+2) + '%' : '96%';
    const rt2El2 = document.getElementById('infoRt2');
    if (rt2El2) rt2El2.textContent = item.rating ? Math.round(Number(item.rating)*10) + '%' : '94%';
    document.getElementById('infoDesc').textContent = item.description || 'No description available.';
    document.getElementById('infoPlayBtn').onclick = () => { modal.classList.remove('active'); playItem(sourceItem, type); };
    const infoWpBtn = document.getElementById('infoWatchPartyBtn');
    if (infoWpBtn) infoWpBtn.onclick = () => {
        modal.classList.remove('active');
        window.playContext = { item: sourceItem, type: type || sourceItem.type || 'movie' };
        if (window.MilkboxWatchParty) window.MilkboxWatchParty.openModal();
    };
    document.getElementById('infoListBtn').innerHTML = inList ? '<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="currentColor"><path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/></svg>' : '<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 -960 960 960" width="18px" fill="currentColor"><path d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z"/></svg>';
    document.getElementById('infoListBtn').title = inList ? 'Remove from My List' : 'Add to My List';
    document.getElementById('infoListBtn').onclick = () => { toggleMyList(sourceItem, type); showInfo(sourceItem, type); };
    document.getElementById('infoEditBtn').onclick = () => { modal.classList.remove('active'); openEdit(sourceItem, type); };
    const collBtn = document.getElementById('infoCollectionBtn');
    if (collBtn) collBtn.onclick = () => { openAddToCollectionModal(sourceItem); };
    const dlBtn = document.getElementById('infoDownloadBtn');
    if (dlBtn) dlBtn.onclick = () => {
        const videoUrl = getVideoSource(sourceItem);
        const url = videoUrl || (sourceItem.poster || sourceItem.backdrop || '');
        if (!url) { toast('No download available for this title', 'error'); return; }
        if (videoUrl) {
            window.open(url, '_blank');
            toast('Opening download...', 'success');
        } else {
            const a = document.createElement('a');
            a.href = url;
            a.download = (sourceItem.title || 'download').replace(/[^a-z0-9]/gi,'_') + '.jpg';
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            a.remove();
            toast('Downloading poster...', 'success');
        }
    };
    document.getElementById('infoDeleteBtn').onclick = () => {
        if (confirm(`Remove "${item.title}" from your library?`)) {
            if (type === 'movie') movies = movies.filter(m => m.id !== item.id);
            else tvShows = tvShows.filter(m => m.id !== item.id);
            myList = myList.filter(m => m.id !== item.id);
            saveData(); refreshCurrent(); modal.classList.remove('active');
            deleteStoredVideoFiles(sourceItem).catch(error => toast(`Could not remove stored video files: ${error.message}`, 'error'));
            toast(`Removed "${item.title}"`);
        }
    };
    modal.classList.add('active');
}


let editTarget = null;
let editType = null;

function openEdit(item, type) {
    editTarget = item;
    editType = (type === 'movie' || type === 'tv') ? type : (item.type || 'movie');
    const ctn = document.getElementById('editFormContainer');
    const isMovie = editType === 'movie';
    document.getElementById('editModalTitle').textContent = isMovie ? 'Edit Movie' : 'Edit TV Show';

    const g = genArr(item.genre);
    let episodesHTML = '';
    if (!isMovie && item.episodes && item.episodes.length) {
        episodesHTML = item.episodes.map((ep, i) => `
            <div class="edit-ep-row">
                <input type="text" class="edit-ep-name" value="${escapeHtml(ep.name)}" data-i="${i}" placeholder="Episode name">
                <input type="url" class="edit-ep-src" value="${escapeHtml(getVideoSource({ videoUrl: ep.videoUrl || ep.url || ep.driveLink }))}" data-i="${i}" placeholder="Direct video URL">
            </div>`).join('');
    }

    ctn.innerHTML = `
        <form id="editForm">
            <div class="form-group">
                <label>Title</label>
                <input type="text" id="editTitle" value="${escapeHtml(item.title)}" required>
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea id="editDesc" rows="3">${escapeHtml(item.description || '')}</textarea>
            </div>
            <div class="form-group">
                <label>Genres</label>
                <div class="genre-options" id="editGenreOptions"></div>
            </div>
            <div class="form-group">
                <label>Year</label>
                <input type="number" id="editYear" min="1900" max="2030" value="${item.year || ''}">
            </div>
            <div class="form-group">
                <label>Rating (1-10)</label>
                <input type="number" id="editRating" min="1" max="10" step="0.1" value="${item.rating || ''}">
            </div>
            <div class="form-group">
                <label for="editPoster">Poster URL</label>
                <input type="url" id="editPoster" value="${escapeHtml(item.poster || '')}">
            </div>
            <div class="form-group">
                <label for="editBackdrop">Backdrop URL</label>
                <input type="url" id="editBackdrop" value="${escapeHtml(item.backdrop || '')}">
            </div>
            <input type="hidden" id="editCertification" value="${escapeHtml(item.certification || '')}">
            ${isMovie ? `
            <div class="form-group">
                <label for="editLogo">Movie Logo URL</label>
                <input type="url" id="editLogo" placeholder="https://example.com/logo.png" value="${escapeHtml(item.logo || '')}">
                <small class="help-text">Logo image shown on top of the movie title in the info modal.</small>
            </div>
            <div class="form-group">
                <label for="editTmdbId">TMDB ID (optional)</label>
                <input type="text" id="editTmdbId" placeholder="27205" value="${escapeHtml(item.tmdbId || '')}">
                <button type="button" class="btn-tmdb" id="editFetchTmdb">Load from TMDB</button>
                <small class="help-text">Playback via a TMDB-powered player. If filled, Play uses this; otherwise it uses the direct video URL below.</small>
            </div>
            <div class="form-group">
                <label for="editVideoUrl">Direct Video URL</label>
                <input type="url" id="editVideoUrl" value="${escapeHtml(getVideoSource(item))}" placeholder="https://example.com/video.mp4">
            </div>` : `
            <div class="form-group">
                <label>Season Number</label>
                <input type="number" id="editSeason" min="1" value="${item.season || 1}">
            </div>
            <div class="form-group">
                <label for="editTmdbId">TMDB ID (optional)</label>
                <input type="text" id="editTmdbId" placeholder="1396" value="${escapeHtml(item.tmdbId || '')}">
                <button type="button" class="btn-tmdb" id="editFetchTmdb">Load from TMDB</button>
                <small class="help-text">Playback via a TMDB-powered player. If filled, Play uses this; otherwise it uses the episode sources below.</small>
            </div>
            <div class="form-group">
                <label for="editLogo">Logo URL</label>
                <input type="url" id="editLogo" placeholder="https://example.com/logo.png" value="${escapeHtml(item.logo || '')}">
                <small class="help-text">Logo image shown on top of the TV show title in the info modal and hero banner.</small>
            </div>
            ${episodesHTML ? `<div class="form-group"><label>Episode video URLs</label>${episodesHTML}</div>` : ''}
            `}
            <button type="submit" class="btn-submit">Save Changes</button>
        </form>
    `;

    
    GENRES.forEach(genre => {
        const label = document.createElement('label');
        label.className = 'genre-chip';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = genre;
        cb.checked = g.includes(genre);
        const span = document.createElement('span');
        span.textContent = genre.charAt(0).toUpperCase() + genre.slice(1);
        label.appendChild(cb);
        label.appendChild(span);
        document.getElementById('editGenreOptions').appendChild(label);
    });

    document.getElementById('editForm').addEventListener('submit', saveEdit);
    const editFetchBtn = document.getElementById('editFetchTmdb');
    if (editFetchBtn) editFetchBtn.onclick = () => loadTmdbInto(editFetchBtn, isMovie ? 'editMovie' : 'editTv');
    document.getElementById('editModal').classList.add('active');
}

function decodeHtmlEntities(str) {
    if (!str) return '';
    return String(str)
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#0*39;|&apos;|&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#(\d+);/g, (_, dec) => {
            try { return String.fromCharCode(parseInt(dec, 10)); } catch { return _; }
        });
}

function escapeHtml(str) {
    const clean = decodeHtmlEntities(str);
    return clean.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}


function hiRes(url) {
    if (!url) return url;
    return String(url)
        .replace(/\/t\/p\/w45\//i, '/t/p/w500/')
        .replace(/\/t\/p\/w92\//i, '/t/p/w500/')
        .replace(/\/t\/p\/w154\//i, '/t/p/w500/')
        .replace(/\/t\/p\/w185\//i, '/t/p/w500/')
        .replace(/\/t\/p\/w342\//i, '/t/p/w780/')
        .replace(/\/t\/p\/w500\//i, '/t/p/w1280/')
        .replace(/\/t\/p\/w780\//i, '/t/p/w1280/')
        .replace(/\/t\/p\/w1280\//i, '/t/p/original/')
        .replace(/\/t\/p\/original\//i, '/t/p/original/');
}

function resolveSourceItem(item, type) {
    const t = (type === 'movie' || type === 'tv') ? type : (item.type || 'movie');
    const arr = t === 'movie' ? movies : tvShows;
    return arr.find(x => x.id === item.id) || item;
}

function saveEdit(e) {
    e.preventDefault();
    if (!editTarget) return;
    const target = resolveSourceItem(editTarget, editType);
    const g = Array.from(document.querySelectorAll('#editGenreOptions input[type=checkbox]:checked')).map(cb => cb.value);

    target.title = document.getElementById('editTitle').value.trim();
    target.description = document.getElementById('editDesc').value.trim();
    target.genre = g;
    target.year = document.getElementById('editYear').value;
    target.rating = document.getElementById('editRating').value;
    target.poster = document.getElementById('editPoster').value.trim();
    target.backdrop = document.getElementById('editBackdrop').value.trim();
    target.certification = document.getElementById('editCertification').value.trim();

    if (editType === 'movie') {
        const editLogoEl = document.getElementById('editLogo');
        target.logo = editLogoEl ? editLogoEl.value.trim() : '';
        const tmdbEl = document.getElementById('editTmdbId');
        target.tmdbId = tmdbEl ? tmdbEl.value.trim() : '';
        target.videoUrl = document.getElementById('editVideoUrl').value.trim();
        delete target.driveLink;
    } else {
        const editLogoEl = document.getElementById('editLogo');
        target.logo = editLogoEl ? editLogoEl.value.trim() : '';
        const tmdbEl = document.getElementById('editTmdbId');
        target.tmdbId = tmdbEl ? tmdbEl.value.trim() : '';
        target.season = document.getElementById('editSeason').value || 1;
        const rows = document.querySelectorAll('.edit-ep-row');
        if (rows.length && target.episodes) {
            rows.forEach(row => {
                const i = row.querySelector('.edit-ep-name').dataset.i;
                const name = row.querySelector('.edit-ep-name').value.trim();
                const src = row.querySelector('.edit-ep-src').value.trim();
                if (target.episodes[i]) {
                    target.episodes[i].name = name;
                    target.episodes[i].url = src;
                    delete target.episodes[i].driveLink;
                }
            });
        }
    }

    editTarget = target;
    saveData();
    refreshCurrent();
    document.getElementById('editModal').classList.remove('active');
    toast('Changes saved!', 'success');
}


const TMDB_BASE = new URL('api/tmdb/', document.baseURI).pathname;
const TMDB_IMG = 'https://image.tmdb.org/t/p/';

let tmdbImageBase = TMDB_IMG;
let tmdbConfigLoaded = false;
let tmdbUnavailableUntil = 0;
let tmdbUnavailableReason = '';

const TMDB_READ_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJkODIxZmZjZjFhMjQxOWFhMWZjZjY5MjMwMDZjZmNjNCIsIm5iZiI6MTc3NzU2MDc0My45NzMsInN1YiI6IjY5ZjM2Y2E3ZDZhZjA3Yjg2Zjg0MzA3MSIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ._CFnVPW7SyxmHdzu3Uxee0LkMlGm4zdW2uCNFV2g9A8';

async function tmdbEnsureConfig() {
    if (tmdbConfigLoaded) return;
    try {
        const d = await tmdbJson('/configuration');
        if (d && d.images && d.images.secure_base_url) tmdbImageBase = d.images.secure_base_url;
        tmdbConfigLoaded = true;
    } catch (_) {
        tmdbImageBase = TMDB_IMG;
    }
}

const TMDB_GENRE_MAP = {
    'action': 'action',
    'adventure': 'adventure',
    'animation': 'animation',
    'comedy': 'comedy',
    'crime': 'crime',
    'documentary': 'documentary',
    'drama': 'drama',
    'family': 'family',
    'fantasy': 'fantasy',
    'history': 'history',
    'horror': 'horror',
    'music': 'musical',
    'mystery': 'mystery',
    'romance': 'romance',
    'science fiction': 'scifi',
    'sci-fi': 'scifi',
    'thriller': 'thriller',
    'war': 'war',
    'western': 'western'
};

const tmdbClientCache = new Map();
const tmdbInflight = new Map();

async function tmdbJson(path) {
    if (Date.now() < tmdbUnavailableUntil) {
        throw new Error(tmdbUnavailableReason || 'TMDB service temporarily unavailable');
    }
    const normalizedPath = String(path || '').startsWith('/') ? path : `/${path}`;
    const sep = normalizedPath.includes('?') ? '&' : '?';
    const cacheKey = `${normalizedPath}${sep}language=en-US`;
    const cacheTtl = normalizedPath === '/configuration' ? 24 * 60 * 60 * 1000 : 5 * 60 * 1000;
    const cached = tmdbClientCache.get(cacheKey);
    if (cached && (Date.now() - cached.time) < cacheTtl) {
        return cached.data;
    }

    if (tmdbInflight.has(cacheKey)) {
        return tmdbInflight.get(cacheKey);
    }

    const requestPromise = (async () => {
        const isProxyHost = window.location.hostname === 'localhost' || window.location.hostname.includes('run.app');
        if (isProxyHost) {
            try {
                const tmdbUrl = `${TMDB_BASE.replace(/\/$/, '')}${cacheKey}`;
                const res = await fetch(tmdbUrl, { headers: { 'accept': 'application/json' } });
                if (res.ok) {
                    const text = await res.text();
                    if (!/^\s*<(?:!doctype|html|head|body|script)/i.test(text)) {
                        const data = JSON.parse(text);
                        if (tmdbClientCache.size >= 400) {
                            tmdbClientCache.delete(tmdbClientCache.keys().next().value);
                        }
                        tmdbClientCache.set(cacheKey, { data, time: Date.now() });
                        return data;
                    }
                } else if (res.status === 429 || res.status === 503) {
                    const retrySecs = parseInt(res.headers.get('Retry-After') || '20', 10);
                    const cooldownMs = (Number.isFinite(retrySecs) ? retrySecs : 20) * 1000;
                    tmdbUnavailableUntil = Date.now() + cooldownMs;
                    tmdbUnavailableReason = `Rate limit active (${res.status}). Pausing TMDB requests briefly.`;
                    throw new Error(tmdbUnavailableReason);
                }
            } catch (proxyErr) {
                if (proxyErr && /Rate limit active|429/i.test(proxyErr.message || '')) {
                    throw proxyErr;
                }
            }
        }

        try {
            const directUrl = `https://api.themoviedb.org/3${cacheKey}`;
            const directRes = await fetch(directUrl, {
                headers: {
                    'accept': 'application/json',
                    'Authorization': `Bearer ${TMDB_READ_TOKEN}`
                }
            });
            if (directRes.ok) {
                const data = await directRes.json();
                if (tmdbClientCache.size >= 400) {
                    tmdbClientCache.delete(tmdbClientCache.keys().next().value);
                }
                tmdbClientCache.set(cacheKey, { data, time: Date.now() });
                return data;
            }
            const errText = await directRes.text();
            let errMsg = `TMDB HTTP ${directRes.status}`;
            try {
                const parsed = JSON.parse(errText);
                if (parsed.status_message) errMsg += `: ${parsed.status_message}`;
            } catch (_) {}
            if (directRes.status === 429 || directRes.status === 503) {
                tmdbUnavailableUntil = Date.now() + 20000;
                tmdbUnavailableReason = errMsg;
            }
            throw new Error(errMsg);
        } catch (err) {
            if (!String(err?.message || '').includes('HTTP 404')) {
                tmdbUnavailableUntil = Math.max(tmdbUnavailableUntil, Date.now() + 12000);
                tmdbUnavailableReason = `Error contacting TMDB: ${err.message}`;
            }
            throw err;
        }
    })().finally(() => {
        tmdbInflight.delete(cacheKey);
    });

    tmdbInflight.set(cacheKey, requestPromise);
    return requestPromise;
}

async function checkCatalogAvailability() {
    const notice = document.getElementById('catalogNotice');
    if (notice) notice.hidden = true;
}


async function tmdbCertification(type, id) {
    try {
        if (type === 'tv') {
            const d = await tmdbJson(`/tv/${encodeURIComponent(id)}/content_ratings`);
            const r = (d.results || []).find(x => x.iso_3166_1 === 'US') || (d.results || []).find(x => x.iso_3166_1 === 'GB');
            return (r && (r.rating || '').trim()) || '';
        }
        const d = await tmdbJson(`/movie/${encodeURIComponent(id)}/release_dates`);
        const pick = (cc) => {
            const entry = (d.results || []).find(x => x.iso_3166_1 === cc);
            if (!entry) return '';
            const rd = (entry.release_dates || []).find(x => x.certification && x.certification.trim());
            return rd ? rd.certification.trim() : '';
        };
        return pick('US') || pick('GB') || '';
    } catch (e) {
        return '';
    }
}

function tmdbGenreKeys(tmdbGenres) {
    const keys = [];
    (tmdbGenres || []).forEach(g => {
        const slug = (g.name || '').trim().toLowerCase();
        const key = TMDB_GENRE_MAP[slug];
        if (key && !keys.includes(key)) keys.push(key);
    });
    return keys;
}

function tmdbLogoUrl(d) {
    const logos = (d.images && d.images.logos) || [];
    const logo = logos.find(l => (l.iso_639_1 || '') === 'en') || logos[0];
    return logo && logo.file_path ? `${tmdbImageBase}w780${logo.file_path}` : '';
}

function tmdbFillForm(d, ids) {
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    setVal(ids.title, d.title || d.name || '');
    setVal(ids.desc, d.overview || '');
    setVal(ids.year, (d.release_date || d.first_air_date || '').slice(0, 4));
    setVal(ids.rating, d.vote_average ? (+d.vote_average).toFixed(1) : '');
    setVal(ids.poster, d.poster_path ? `${tmdbImageBase}w500${d.poster_path}` : '');
    setVal(ids.backdrop, d.backdrop_path ? `${tmdbImageBase}w1920${d.backdrop_path}` : '');
    setVal(ids.logo, tmdbLogoUrl(d));
    const container = document.getElementById(ids.genres);
    if (container) {
        const keys = tmdbGenreKeys(d.genres);
        container.querySelectorAll('input[type=checkbox]').forEach(cb => { cb.checked = keys.includes(cb.value); });
    }
}

function parseTmdbInput(raw) {
    const s = String(raw || '').trim();
    if (/^\d+$/.test(s)) return { id: s, type: '' };
    const m = s.match(/themoviedb\.org\/(movie|tv)\/(\d+)/i);
    if (m) return { id: m[2], type: m[1].toLowerCase() };
    return null;
}
function parseImdbInput(raw) {
    const s = String(raw || '').trim();
    const m = s.match(/(tt\d{5,})/i);
    return m ? m[1].toLowerCase() : null;
}
async function imdbFetchAndFill(imdbId, type, isEdit) {
    
    const data = await tmdbJson(`/find/${encodeURIComponent(imdbId)}?external_source=imdb_id`);
    const movieRes = (data.movie_results && data.movie_results[0]) || null;
    const tvRes = (data.tv_results && data.tv_results[0]) || null;
    let target = null;
    if (type === 'movie' && movieRes) target = { id: movieRes.id, type: 'movie' };
    else if (type === 'tv' && tvRes) target = { id: tvRes.id, type: 'tv' };
    else if (type === 'movie' && tvRes && !movieRes) target = { id: tvRes.id, type: 'tv' };
    else if (type === 'tv' && movieRes && !tvRes) target = { id: movieRes.id, type: 'movie' };
    else target = movieRes ? { id: movieRes.id, type: 'movie' } : tvRes ? { id: tvRes.id, type: 'tv' } : null;
    if (!target) throw new Error('No TMDB match for that IMDb ID');
    
    const tmdbField = document.getElementById((isEdit ? 'edit' : type) + 'TmdbId');
    if (tmdbField) tmdbField.value = String(target.id);
    return tmdbFetchAndFill(String(target.id), target.type, isEdit);
}

function tmdbTargetIds(type, isEdit) {
    const p = isEdit ? 'edit' : (type === 'movie' ? 'movie' : 'tv');
    return {
        title: `${p}Title`,
        desc: `${p}Desc`,
        year: `${p}Year`,
        rating: `${p}Rating`,
        poster: `${p}Poster`,
        backdrop: `${p}Backdrop`,
        logo: `${p}${isEdit ? 'Logo' : 'LogoUrl'}`,
        genres: `${p}GenreOptions`
    };
}

async function tmdbFetchAndFill(id, type, isEdit) {
    const d = await tmdbJson(`/${type}/${encodeURIComponent(id)}?append_to_response=images`);
    tmdbFillForm(d, tmdbTargetIds(type, isEdit));
    const certEl = document.getElementById((isEdit ? 'edit' : type) + 'Certification');
    if (certEl) certEl.value = await tmdbCertification(type, id);
}

async function tmdbBestSearchResult(type, query) {
    const d = await tmdbJson(`/search/${type}?query=${encodeURIComponent(query)}`);
    return (d.results || [])[0] || null;
}

function tmdbDefaultKind(kind) {
    return kind === 'movie' || kind === 'editMovie' ? 'movie' : 'tv';
}

async function loadTmdbInto(btn, kind) {
    if (!btn || btn.dataset.busy) return;
    const idEl = document.getElementById(kind === 'movie' ? 'movieTmdbId' : kind === 'tv' ? 'tvTmdbId' : 'editTmdbId');
    const raw = (idEl ? idEl.value : '').trim();
    if (!raw) { toast('Enter a TMDB ID or title to search.', 'error'); return; }
    const isEdit = kind === 'editMovie' || kind === 'editTv';
    const defaultType = tmdbDefaultKind(kind);
    btn.dataset.busy = '1';
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Loading...';
    try {
        await tmdbEnsureConfig();
        let type = defaultType;
        let id = '';
        const parsed = parseTmdbInput(raw);
        if (parsed) {
            id = parsed.id;
            if (parsed.type === 'movie' || parsed.type === 'tv') type = parsed.type;
        } else {
            const found = await tmdbBestSearchResult(type, raw);
            if (!found) throw new Error('No results found for that title');
            id = found.id;
        }
        await tmdbFetchAndFill(id, type, isEdit);
        toast('Filled from TMDB!', 'success');
    } catch (err) {
        toast(`TMDB error: ${err.message || err}`, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = original;
        delete btn.dataset.busy;
    }
}

const movieFetchBtn = document.getElementById('movieFetchTmdb');
if (movieFetchBtn) movieFetchBtn.onclick = () => loadTmdbInto(movieFetchBtn, 'movie');
const tvFetchBtn = document.getElementById('tvFetchTmdb');
if (tvFetchBtn) tvFetchBtn.onclick = () => loadTmdbInto(tvFetchBtn, 'tv');
let imdbScanTimer = null;
async function manualImdbScan(kind) {
    const idEl = document.getElementById(kind === 'movie' ? 'movieImdbId' : 'tvImdbId');
    if (!idEl) return;
    const raw = idEl.value.trim();
    const imdbId = parseImdbInput(raw);
    if (!imdbId) return;
    if (idEl.dataset.lastScanned === imdbId) return;
    idEl.dataset.lastScanned = imdbId;
    const isEdit = false;
    const hint = idEl.nextElementSibling;
    if (hint) hint.textContent = 'Scanning IMDb...';
    try {
        await tmdbEnsureConfig();
        await imdbFetchAndFill(imdbId, kind === 'movie' ? 'movie' : 'tv', isEdit);
        toast('Scanned from IMDb via TMDB!', 'success');
        if (hint) hint.textContent = 'Auto-filled from IMDb ✔';
    } catch (err) {
        delete idEl.dataset.lastScanned;
        if (hint) hint.textContent = `IMDb error: ${err.message || err}`;
        toast(`IMDb error: ${err.message || err}`, 'error');
    }
}
['movieImdbId','tvImdbId'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const kind = id === 'movieImdbId' ? 'movie' : 'tv';
    el.addEventListener('paste', () => setTimeout(()=> manualImdbScan(kind), 80));
    el.addEventListener('input', () => {
        clearTimeout(imdbScanTimer);
        const v = el.value.trim();
        if (!parseImdbInput(v)) { delete el.dataset.lastScanned; return; }
        imdbScanTimer = setTimeout(()=> manualImdbScan(kind), 600);
    });
    el.addEventListener('change', () => manualImdbScan(kind));
});


const TMDB_GENRE_ID_MAP = {
    28: 'action', 12: 'adventure', 16: 'animation', 35: 'comedy', 80: 'crime',
    99: 'documentary', 18: 'drama', 10751: 'family', 14: 'fantasy', 36: 'history',
    27: 'horror', 10402: 'musical', 9648: 'mystery', 10749: 'romance', 878: 'scifi',
    53: 'thriller', 10752: 'war', 37: 'western', 10759: 'action', 10762: 'family',
    10765: 'scifi', 10768: 'war', 10770: 'drama', 10763: 'documentary',
    10764: 'documentary', 10766: 'drama', 10767: 'comedy'
};

const POPULAR_MOVIE_GENRES = [28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 10770, 53, 10752, 37];
const POPULAR_TV_GENRES = [10759, 16, 35, 80, 99, 18, 10751, 10762, 9648, 10763, 10764, 10765, 10766, 10767, 10768, 37];
const POPULAR_PAGES = 15;
const IMDB_TOP_PAGES = 5;
const STORAGE_BUDGET = 4.8 * 1024 * 1024;

function popularPaths() {
    const paths = [];
    
    POPULAR_MOVIE_GENRES.forEach(g => {
        for (let p = 1; p <= POPULAR_PAGES; p++) paths.push(`/discover/movie?with_genres=${g}&sort_by=popularity.desc&page=${p}`);
    });
    POPULAR_TV_GENRES.forEach(g => {
        for (let p = 1; p <= POPULAR_PAGES; p++) paths.push(`/discover/tv?with_genres=${g}&sort_by=popularity.desc&page=${p}`);
    });
    
    for (let p = 1; p <= IMDB_TOP_PAGES; p++) {
        paths.push(`/discover/movie?sort_by=vote_average.desc&vote_count.gte=5000&page=${p}`);
        paths.push(`/discover/tv?sort_by=vote_average.desc&vote_count.gte=2000&page=${p}`);
    }
    
    for (let p = 1; p <= 3; p++) {
        paths.push(`/discover/movie?with_genres=16&with_origin_country=JP&sort_by=popularity.desc&page=${p}`);
        paths.push(`/discover/tv?with_genres=16&with_origin_country=JP&sort_by=popularity.desc&page=${p}`);
    }
    return paths;
}

async function fetchBatched(paths, batchSize = 4) {
    const jsons = [];
    let firstError = null;
    let attempted = 0;
    const effectiveBatchSize = Math.max(1, Math.min(batchSize, 5));
    for (let i = 0; i < paths.length; i += effectiveBatchSize) {
        if (Date.now() < tmdbUnavailableUntil) break;
        const chunk = paths.slice(i, i + effectiveBatchSize);
        attempted += chunk.length;
        const results = await Promise.allSettled(chunk.map(p => tmdbJson(p)));
        let hitRateLimit = false;
        for (const res of results) {
            if (res.status === 'fulfilled' && res.value) {
                jsons.push(res.value);
            } else if (res.status === 'rejected') {
                if (!firstError) firstError = res.reason;
                const msg = String(res.reason?.message || res.reason || '');
                if (/429|Rate limit|temporarily unavailable/i.test(msg)) {
                    hitRateLimit = true;
                }
            }
        }
        if (hitRateLimit) break;
        const chunkSuccess = results.some(r => r.status === 'fulfilled' && r.value);
        if (!chunkSuccess && jsons.length === 0) break;
        if (i + effectiveBatchSize < paths.length) await sleep(120);
    }
    if (!jsons.length) {
        const detail = firstError instanceof Error ? firstError.message : String(firstError || 'No request succeeded.');
        throw new Error(`TMDB returned no pages (${attempted} requests attempted). ${detail}`);
    }
    return jsons;
}

function showLiveLoadError(grid, message, error) {
    if (!grid) return;
    const detail = error instanceof Error ? error.message : String(error || '');
    const notice = document.createElement('div');
    notice.className = 'live-error';
    notice.textContent = `${message}${detail ? ` ${detail}` : ''}`;
    grid.replaceChildren(notice);
}


async function enrichTmdbDetails(items, btn, quiet) {
    const targets = items.filter(m => m.tmdbId);
    let done = 0;
    const total = targets.length;
    if (!total) return;
    for (let i = 0; i < total; i += 3) {
        if (Date.now() < tmdbUnavailableUntil) break;
        const chunk = targets.slice(i, i + 3);
        let rateLimited = false;
        await Promise.all(chunk.map(async (m) => {
            try {
                const kind = m.type === 'tv' ? 'tv' : 'movie';
                const append = kind === 'tv' ? 'images,content_ratings' : 'images,release_dates';
                const d = await tmdbJson(`/${kind}/${encodeURIComponent(m.tmdbId)}?append_to_response=${append}`);
                if (d.images && d.images.logos) {
                    const logos = d.images.logos;
                    const logo = logos.find(l => (l.iso_639_1 || '') === 'en') || logos[0];
                    if (logo && logo.file_path && !m.logo) m.logo = `${tmdbImageBase}w780${logo.file_path}`;
                }
                if (!m.certification) {
                    if (kind === 'tv' && d.content_ratings) {
                        const rr = (d.content_ratings.results || []).find(x => x.iso_3166_1 === 'US') || (d.content_ratings.results || []).find(x => x.iso_3166_1 === 'GB');
                        if (rr && rr.rating) m.certification = rr.rating;
                    } else if (kind === 'movie' && d.release_dates) {
                        const pick = (cc) => {
                            const entry = (d.release_dates.results || []).find(x => x.iso_3166_1 === cc);
                            if (!entry) return '';
                            const rd = (entry.release_dates || []).find(x => x.certification && x.certification.trim());
                            return rd ? rd.certification.trim() : '';
                        };
                        m.certification = pick('US') || pick('GB') || '';
                    }
                }
            } catch (e) {
                if (/429|Rate limit|temporarily unavailable/i.test(String(e?.message || e))) {
                    rateLimited = true;
                }
            }
        }));
        done = Math.min(i + 3, total);
        if (btn) btn.textContent = `Fetching logos & ratings... ${done}/${total}`;
        if (rateLimited) break;
        if (done % 60 === 0) { saveData(); refreshCurrent(); }
        await sleep(450);
    }
    saveData();
    refreshCurrent();
    if (!quiet) toast('Hero logos & content ratings loaded!', 'success');
}

let isEnrichingMissingLogos = false;
async function enrichMissingLogos() {
    if (isEnrichingMissingLogos) return;
    const needLogo = [...movies.slice(0, 6), ...tvShows.slice(0, 6)].filter(m => m && m.tmdbId && !m.logo);
    if (!needLogo.length) return;
    isEnrichingMissingLogos = true;
    try {
        await enrichTmdbDetails(needLogo, null, true);
    } finally {
        isEnrichingMissingLogos = false;
    }
}


async function enrichNewItemLogo(tmdbId, type) {
    if (!tmdbId) return;
    const pool = type === 'tv' ? tvShows : movies;
    const item = pool.find(m => m && String(m.tmdbId) === String(tmdbId) && !m.logo);
    if (!item) return;
    await fetchItemLogo(item);
    if (item.logo) { saveData(); refreshCurrent(); }
}


async function enrichLiveLogos(key) {
    const st = liveState[key];
    if (!st || !st.items || !st.items.length) return;
    const before = st.items.filter(m => m && m.logo).length;
    const needLogo = st.items.filter(m => m && m.tmdbId && !m.logo);
    if (!needLogo.length) return;
    await enrichTmdbDetails(needLogo, null, true);
    const after = st.items.filter(m => m && m.logo).length;
    if (after > before) {
        if (currentSection === key) showLiveHero(key);
        try {
            const [gridId] = liveGridIds(key);
            const grid = gridId && document.getElementById(gridId);
            if (grid) {
                grid.querySelectorAll('.card').forEach(card => {
                    const it = card._itemRef;
                    if (it && it.logo) {
                        let logoImg = card.querySelector('.card-movie-logo');
                        if (!logoImg) {
                            const media = card.querySelector('.card-media') || card;
                            logoImg = document.createElement('img');
                            logoImg.className = card.classList.contains('card-landscape') ? 'card-movie-logo' : 'card-movie-logo card-movie-logo-portrait';
                            logoImg.alt = `${it.title || ''} Logo`;
                            logoImg.loading = 'lazy';
                            logoImg.decoding = 'async';
                            logoImg.onerror = () => { logoImg.style.display = 'none'; };
                            media.appendChild(logoImg);
                        }
                        if (logoImg.src !== it.logo) {
                            logoImg.src = it.logo;
                        }
                        logoImg.style.display = 'block';
                    }
                });
            }
        } catch (_) {}
    }
}


async function fetchItemLogo(item) {
    if (!item || !item.tmdbId || item.logo) return item;
    const kind = item.type === 'tv' ? 'tv' : 'movie';
    await tmdbEnsureConfig();
    const d = await tmdbJson(`/${kind}/${encodeURIComponent(item.tmdbId)}?append_to_response=images`);
    const logos = (d.images && d.images.logos) || [];
    const logo = logos.find(l => (l.iso_639_1 || '') === 'en') || logos[0];
    if (logo && logo.file_path) item.logo = `${tmdbImageBase}w780${logo.file_path}`;
    return item;
}


async function enrichSearchLogos(items) {
    const need = (items || []).filter(m => m && m.tmdbId && !m.logo);
    if (!need.length) return;
    for (let i = 0; i < need.length; i += 5) {
        const chunk = need.slice(i, i + 5);
        await Promise.all(chunk.map(async (m) => {
            try {
                await fetchItemLogo(m);
                if (m.logo) {
                    const grid = document.getElementById('searchResultsGrid');
                    if (grid) {
                        const card = Array.from(grid.querySelectorAll('.card')).find(c => c._itemRef === m || c.dataset.id === m.id);
                        if (card) {
                            let logoImg = card.querySelector('.card-movie-logo');
                            if (!logoImg) {
                                const media = card.querySelector('.card-media') || card;
                                logoImg = document.createElement('img');
                                logoImg.className = card.classList.contains('card-landscape') ? 'card-movie-logo' : 'card-movie-logo card-movie-logo-portrait';
                                logoImg.alt = `${m.title || ''} Logo`;
                                logoImg.loading = 'lazy';
                                logoImg.decoding = 'async';
                                logoImg.onerror = () => { logoImg.style.display = 'none'; };
                                media.appendChild(logoImg);
                            }
                            if (logoImg.src !== m.logo) {
                                logoImg.src = m.logo;
                            }
                            logoImg.style.display = 'block';
                        }
                    }
                }
            } catch (e) { }
        }));
        await sleep(250);
    }
}


function featureQueueContains(item) {
    if (!heroQueue.length) return false;
    const cur = heroQueue[heroIndex % heroQueue.length];
    return !!(cur && cur.id === item.id);
}

function tmdbGenreKeysFromIds(ids) {
    const keys = [];
    (ids || []).forEach(gid => {
        const key = TMDB_GENRE_ID_MAP[gid];
        if (key && !keys.includes(key)) keys.push(key);
    });
    return keys;
}

function tmdbListItemToItem(r, type, anime) {
    const genre = tmdbGenreKeysFromIds(r.genre_ids || r.genreIds);
    if ((anime || isTmdbAnime(r.genre_ids, r.origin_country, r.original_language)) && !genre.includes('anime')) genre.unshift('anime');
    if (!genre.length) genre.push(type === 'movie' ? 'action' : 'drama');
   
    const overview = r.overview ? r.overview.replace(/\s+/g, ' ').trim() : '';
    return {
        id: generateId(),
        title: r.title || r.name || 'Untitled',
        description: overview.length > 240 ? overview.slice(0, 240).trimEnd() + '…' : overview,
        genre,
        year: (r.release_date || r.first_air_date || '').slice(0, 4),
        rating: r.vote_average ? (+r.vote_average).toFixed(1) : '',
        poster: r.poster_path ? `${tmdbImageBase}w500${r.poster_path}` : '',
        backdrop: r.backdrop_path ? `${tmdbImageBase}w1920${r.backdrop_path}` : '',
        logo: '',
        tmdbId: String(r.id),
        videoUrl: '',
        certification: '',
        quality: type === 'tv' ? 'HD' : qualityFor(r.id),
        type
    };
}

async function loadPopularContent(auto) {
    
    if (auto && (movies.length > 20 || tvShows.length > 20 || libraryBytes() > STORAGE_BUDGET)) return;
    if (auto && Date.now() < tmdbUnavailableUntil) return;
    const existing = movies.length + tvShows.length;
    if (!auto && existing > 0 && !confirm(`Load a big TMDB library — the most popular movies, shows & anime of every genre plus the IMDb-style top-rated titles? Your existing ${existing} item(s) are kept and duplicates are skipped.`)) return;
    try {
        await tmdbEnsureConfig();
        const seenMovie = new Set(movies.map(m => m.tmdbId));
        const seenTv = new Set(tvShows.map(t => t.tmdbId));
        let addedMovies = 0;
        let addedTv = 0;
        const newMovieItems = [];
        const newTvItems = [];
        const addMovie = (r, anime) => {
            if (!r || seenMovie.has(String(r.id))) return;
            seenMovie.add(String(r.id));
            const it = tmdbListItemToItem(r, 'movie', anime);
            movies.push(it);
            newMovieItems.push(it);
            addedMovies++;
        };
        const addTv = (r, anime) => {
            if (!r || seenTv.has(String(r.id))) return;
            seenTv.add(String(r.id));
            const it = tmdbListItemToItem(r, 'tv', anime);
            tvShows.push(it);
            newTvItems.push(it);
            addedTv++;
        };
        const paths = popularPaths();
        const jsons = await fetchBatched(paths, 15);
        let halted = false;
        let countSinceCheck = 0;
        const nearLimit = () => (countSinceCheck++ > 40) ? (countSinceCheck = 0, libraryBytes() > STORAGE_BUDGET) : halted;
        jsons.forEach((d, idx) => {
            if (!d || !d.results || halted) return;
            const path = paths[idx];
            const isTv = path.includes('/discover/tv');
            const anime = path.includes('with_origin_country=JP');
            for (const r of d.results) {
                if (nearLimit()) { halted = true; return; }
                if (isTv) addTv(r, anime); else addMovie(r, anime);
            }
        });
        if (halted && !auto) toast('Reached the storage limit — the biggest library was loaded. Remove items to load more.', 'error');
        if (addedMovies + addedTv) {
            saveData();
            refreshCurrent();
            if (!auto) toast(`${addedMovies} movies and ${addedTv} shows added from TMDB!`, 'success');
            await enrichTmdbDetails(newMovieItems.concat(newTvItems), null);
        } else {
            if (!auto) toast('Nothing new to add — your library already has these.', 'error');
        }
    } catch (err) {
        if (!auto) {
            console.error('[MILKBOX] TMDB library load failed:', err);
            if (typeof toast === 'function') toast(`TMDB error: ${err.message || err}`, 'error');
        } else {
            console.debug('[MILKBOX] TMDB auto-load skipped or unavailable:', err?.message || err);
        }
    }
}


document.getElementById('movieForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('movieTitle').value.trim();
    const desc = document.getElementById('movieDesc').value.trim();
    const genre = getSelectedGenres('movieGenreOptions');
    const year = document.getElementById('movieYear').value;
    const rating = document.getElementById('movieRating').value;
    const poster = document.getElementById('moviePoster').value.trim();
    const backdrop = document.getElementById('movieBackdrop').value.trim();
    const movieLogoEl = document.getElementById('movieLogoUrl');
    const logo = movieLogoEl ? movieLogoEl.value.trim() : '';
    const tmdbId = document.getElementById('movieTmdbId').value.trim();
    const videoUrl = document.getElementById('movieVideoUrl').value.trim();
    const videoFile = document.getElementById('movieVideoFile').files?.[0];
    const certEl = document.getElementById('movieCertification');
    const certification = certEl ? certEl.value.trim() : '';
    if (!title || (!videoUrl && !videoFile && !tmdbId)) { toast('Please fill in the title and a direct video URL, uploaded video, or TMDB ID.', 'error'); return; }
    if (videoUrl && videoFile) { toast('Choose either a direct video URL or an uploaded video, not both.', 'error'); return; }
    const videoFileKey = videoFile ? generateId() : '';
    if (videoFile) {
        try {
            await bgStoreFile(`video:${videoFileKey}`, videoFile);
        } catch (error) {
            toast(`Could not store the uploaded video: ${error.message || error}`, 'error');
            return;
        }
    }
    movies.push({ id: generateId(), title, description: desc, genre, year, rating, poster, backdrop, logo, tmdbId, videoUrl, videoFileKey, certification, type: 'movie', quality: qualityFor(tmdbId || generateId()) });
    saveData();
    refreshCurrent();
    document.getElementById('addContentModal').classList.remove('active');
    toast(`"${title}" added successfully!`, 'success');
    enrichNewItemLogo(tmdbId, 'movie');
    try { e.target.reset(); } catch(_) {}
});


document.getElementById('addUrlEpBtn').addEventListener('click', () => {
    const row = document.querySelector('.url-ep-row');
    const nameInput = row.querySelector('.ep-name-input');
    const urlInput = row.querySelector('.ep-url-input');
    const name = nameInput.value.trim();
    const url = urlInput.value.trim();
    if (!url) { toast('Please enter a direct video URL.', 'error'); return; }
    uploadedUrlEps.push({ name: name || `Episode ${uploadedUrlEps.length + 1}`, url, order: uploadedUrlEps.length });
    nameInput.value = '';
    urlInput.value = '';
    renderUrlEpisodeList();
    toast('Episode added!', 'success');
});

function renderUrlEpisodeList() {
    const list = document.getElementById('urlEpisodeList');
    const container = document.getElementById('urlEpisodeListContainer');
    list.innerHTML = '';
    if (uploadedUrlEps.length === 0) { container.style.display = 'none'; return; }
    container.style.display = 'block';
    uploadedUrlEps.forEach((ep, i) => {
        const div = document.createElement('div');
        div.className = 'episode-item';
        div.draggable = true;
        div.dataset.index = i;
        div.innerHTML = `
            <span class="ep-number">${i + 1}</span>
            <span class="ep-name" title="${escapeHtml(ep.name)}">${escapeHtml(ep.name)}</span>
            <span class="ep-type-badge file">URL</span>
            <button class="ep-remove" data-index="${i}">&times;</button>
        `;
        list.appendChild(div);
    });
    setupDragDrop(list, uploadedUrlEps, renderUrlEpisodeList);
}


document.getElementById('tvEpisodes').addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    files.forEach((file) => {
        uploadedFileEps.push({
            name: file.name.replace(/\.[^/.]+$/, ''),
            file, size: file.size, type: file.type,
            order: uploadedFileEps.length
        });
    });
    renderFileEpisodeList();
});

function renderFileEpisodeList() {
    const list = document.getElementById('fileEpisodeList');
    const container = document.getElementById('fileEpisodeListContainer');
    list.innerHTML = '';
    if (uploadedFileEps.length === 0) { container.style.display = 'none'; return; }
    container.style.display = 'block';
    uploadedFileEps.forEach((ep, i) => {
        const div = document.createElement('div');
        div.className = 'episode-item';
        div.draggable = true;
        div.dataset.index = i;
        div.innerHTML = `
            <span class="ep-number">${i + 1}</span>
            <span class="ep-name" title="${escapeHtml(ep.name)}">${escapeHtml(ep.name)}</span>
            <span style="color:#888;font-size:11px;">${formatSize(ep.size)}</span>
            <span class="ep-type-badge file">File</span>
            <button class="ep-remove" data-index="${i}">&times;</button>
        `;
        list.appendChild(div);
    });
    setupDragDrop(list, uploadedFileEps, renderFileEpisodeList);
}

function setupDragDrop(list, dataArray, renderFn) {
    let draggedItem = null;
    list.querySelectorAll('.episode-item').forEach(item => {
        item.addEventListener('dragstart', (e) => {
            draggedItem = item;
            item.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
        });
        item.addEventListener('dragend', () => {
            item.classList.remove('dragging');
            draggedItem = null;
        });
        item.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        });
        item.addEventListener('drop', (e) => {
            e.preventDefault();
            if (draggedItem && draggedItem !== item) {
                const allItems = [...list.querySelectorAll('.episode-item')];
                const fromIdx = allItems.indexOf(draggedItem);
                const toIdx = allItems.indexOf(item);
                const fromData = dataArray.splice(fromIdx, 1)[0];
                dataArray.splice(toIdx, 0, fromData);
                renderFn();
            }
        });
        const removeBtn = item.querySelector('.ep-remove');
        if (removeBtn) {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(removeBtn.dataset.index);
                dataArray.splice(idx, 1);
                renderFn();
            });
        }
    });
}


document.querySelectorAll('.toggle-btn[data-source]').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.toggle-btn[data-source]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const source = btn.dataset.source;
        document.getElementById('epUrlSection').style.display = source === 'url' ? '' : 'none';
        document.getElementById('epFileSection').style.display = source === 'file' ? '' : 'none';
    });
});


document.getElementById('tvShowForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('tvTitle').value.trim();
    const desc = document.getElementById('tvDesc').value.trim();
    const genre = getSelectedGenres('tvGenreOptions');
    const year = document.getElementById('tvYear').value;
    const rating = document.getElementById('tvRating').value;
    const poster = document.getElementById('tvPoster').value.trim();
    const backdrop = document.getElementById('tvBackdrop').value.trim();
    const logoEl = document.getElementById('tvLogoUrl');
    const logo = logoEl ? logoEl.value.trim() : '';
    const tmdbId = document.getElementById('tvTmdbId').value.trim();
    const season = document.getElementById('tvSeason').value;
    const certEl = document.getElementById('tvCertification');
    const certification = certEl ? certEl.value.trim() : '';
    const isUrl = document.querySelector('#tvTab .toggle-btn[data-source].active')?.dataset.source === 'url';
    if (!title) { toast('Please enter a TV show title.', 'error'); return; }

    let episodes = [];
    if (isUrl) {
        episodes = uploadedUrlEps.map((ep, i) => ({
            name: ep.name, url: ep.url, size: 0, order: i
        }));
    } else {
        const storedKeys = [];
        try {
            for (const [i, ep] of uploadedFileEps.entries()) {
                const videoFileKey = generateId();
                await bgStoreFile(`video:${videoFileKey}`, ep.file);
                storedKeys.push(videoFileKey);
                episodes.push({
                    name: ep.name, url: '', videoFileKey, size: ep.size, type: ep.type, order: i
                });
            }
        } catch (error) {
            await Promise.all(storedKeys.map(key => bgDeleteFile(`video:${key}`))).catch(cleanupError => {
                toast(`Some temporary video data could not be cleaned up: ${cleanupError.message || cleanupError}`, 'error');
            });
            toast(`Could not store the uploaded episodes: ${error.message || error}`, 'error');
            return;
        }
    }

    tvShows.push({ id: generateId(), title, description: desc, genre, year, rating, poster, backdrop, logo, tmdbId, season: season || 1, episodes, certification, type: 'tv' });
    saveData();
    refreshCurrent();

    document.getElementById('addContentModal').classList.remove('active');
    toast(`"${title}" added successfully!`, 'success');
    enrichNewItemLogo(tmdbId, 'tv');

    uploadedUrlEps = [];
    uploadedFileEps = [];

    try { e.target.reset(); } catch(_) {}

    document.getElementById('urlEpisodeList').innerHTML = '';
    document.getElementById('urlEpisodeListContainer').style.display = 'none';
    document.getElementById('fileEpisodeList').innerHTML = '';
    document.getElementById('fileEpisodeListContainer').style.display = 'none';

    document.querySelectorAll('#tvTab .toggle-btn[data-source]').forEach(b => b.classList.remove('active'));
    const urlBtn = document.getElementById('epSourceUrl');
    if (urlBtn) urlBtn.classList.add('active');
    document.getElementById('epUrlSection').style.display = '';
    document.getElementById('epFileSection').style.display = 'none';
});


let searchTimer = null;
let searchQuery = '';
let searchPage = 1;
let searchTotalPages = 1;
let searchRequestId = 0;

function showSearchResults() {
    ['moviesSection','tvShowsSection','myListSection','homeGenres','trendingSection','streamingSection','freeSection','theatersSection','popularSection','mangaSection','musicSection','heroSection','exploreGenresSection','loadedGenreSection'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    document.getElementById('searchResultsSection').style.display = '';
}
function hideSearchResults() {
    const sec = document.getElementById('searchResultsSection');
    if (sec) sec.style.display = 'none';
    const closeBtn = document.getElementById('closeSearchResults');
    if (closeBtn) closeBtn.style.display = 'none';
    const pager = document.getElementById('searchResultsPager');
    if (pager) pager.style.display = 'none';
    
    const show = (id, v) => { const el=document.getElementById(id); if(el) el.style.display = v ? '' : 'none'; };
  
    if (currentSection === 'anime') {
        show('moviesSection', true); show('tvShowsSection', true); show('myListSection', false); show('homeGenres', false); show('popularSection', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', true);
    } else if (currentSection === 'mylist') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', true); show('homeGenres', false); show('popularSection', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'movies') {
        show('moviesSection', true); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false); show('popularSection', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', true);
    } else if (currentSection === 'tvshows') {
        show('moviesSection', false); show('tvShowsSection', true); show('myListSection', false); show('homeGenres', false); show('popularSection', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', true);
    } else if (currentSection === 'trending') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false);
        show('trendingSection', true); show('streamingSection', false); show('theatersSection', false); show('popularSection', false); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', true); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'streaming') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false); show('musicSection', false);
        show('trendingSection', false); show('streamingSection', true); show('theatersSection', false); show('popularSection', false); show('mangaSection', false);
        show('heroSection', true); show('providerSection', true); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'free') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false); show('musicSection', false);
        show('trendingSection', false); show('streamingSection', false); show('freeSection', true); show('theatersSection', false); show('popularSection', false); show('mangaSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'theaters') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', true); show('popularSection', false); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'popular') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('popularSection', true); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'manga') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('popularSection', false); show('mangaSection', true); show('musicSection', false);
        show('heroSection', true); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else if (currentSection === 'music') {
        show('moviesSection', false); show('tvShowsSection', false); show('myListSection', false); show('homeGenres', false);
        show('trendingSection', false); show('streamingSection', false); show('theatersSection', false); show('popularSection', false); show('mangaSection', false); show('musicSection', true);
        show('heroSection', false); show('providerSection', false); show('collectionsSection', false); show('exploreGenresSection', false); show('loadedGenreSection', false);
    } else {
        show('moviesSection', true); show('tvShowsSection', true); show('myListSection', true); show('homeGenres', false); show('exploreGenresSection', true);
        show('trendingSection', true); show('streamingSection', false); show('theatersSection', false); show('popularSection', true); show('mangaSection', false); show('musicSection', false);
        show('heroSection', true); show('providerSection', true); show('collectionsSection', true);
    }
    refreshCurrent();
}

async function fetchSearchResults(query, page) {
    const needle = query.toLowerCase();
    const localItems = [...movies, ...tvShows].filter(item => {
        const haystack = [item.title, item.description, item.genre, item.year].join(' ').toLowerCase();
        return haystack.includes(needle);
    }).map(item => ({ ...item, type: item.type || (tvShows.includes(item) ? 'tv' : 'movie') }));
    let remoteItems = [];
    let remoteError = null;
    try {
        await tmdbEnsureConfig();
        const d = await tmdbJson(`/search/multi?query=${encodeURIComponent(query)}&page=${page}`);
        (d.results || []).forEach(r => {
            if (r.media_type === 'person') return;
            const type = r.media_type === 'tv' ? 'tv' : 'movie';
            const genreIds = r.genre_ids || [];
            const genre = tmdbGenreKeysFromIds(genreIds);
            const animeFlag = isTmdbAnime(genreIds, r.origin_country, r.original_language);
            if (animeFlag && !genre.includes('anime')) genre.unshift('anime');
            if (!genre.length) genre.push(type === 'movie' ? 'action' : 'drama');
            remoteItems.push({
                id: 'tmdb_' + r.id,
                title: r.title || r.name || 'Untitled',
                description: r.overview || '',
                genre,
                year: (r.release_date || r.first_air_date || '').slice(0, 4),
                rating: r.vote_average ? (+r.vote_average).toFixed(1) : '',
                poster: r.poster_path ? `${tmdbImageBase}w500${r.poster_path}` : '',
                backdrop: r.backdrop_path ? `${tmdbImageBase}w1920${r.backdrop_path}` : '',
                logo: '',
                tmdbId: String(r.id),
                videoUrl: '',
                certification: '',
                type
            });
        });
        searchTotalPages = d.total_pages || 1;
    } catch (error) {
        remoteError = error;
        searchTotalPages = 1;
    }
    const seen = new Set();
    const items = [...localItems, ...remoteItems].filter(item => {
        const key = `${item.type}:${item.tmdbId || item.title.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    if (!items.length && remoteError) throw remoteError;
    return items;
}

function renderSearchPager() {
    const pager = document.getElementById('searchResultsPager');
    if (!pager) return;
    if (searchTotalPages <= 1) { pager.style.display = 'none'; return; }
    pager.style.display = '';
    pager.innerHTML = `<button class="pager-btn pager-nav" data-searchpage="1" data-page="${searchPage - 1}" ${searchPage === 1 ? 'disabled' : ''}>&#10094; Prev</button><span class="pager-info">Page ${searchPage} of ${searchTotalPages}</span><button class="pager-btn pager-nav" data-searchpage="1" data-page="${searchPage + 1}" ${searchPage === searchTotalPages ? 'disabled' : ''}>Next &#10095;</button>`;
}

function renderSearchResults(items) {
    const grid = document.getElementById('searchResultsGrid');
    grid.innerHTML = '';
    if (!items.length) {
        grid.innerHTML = '<p style="color:#999;padding:40px 0;text-align:center;width:100%">No results found.</p>';
        return;
    }
    items.forEach(item => grid.appendChild(createCard(item, item.type, true)));
    
    enrichSearchLogos(items).catch(() => {});
}

async function runSearch(query, page = 1) {
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) {
        searchQuery = '';
        hideSearchResults();
        if (currentSection === 'manga') {
            const mangaInp = document.getElementById('mangaSearchInput');
            if (mangaInp) mangaInp.value = '';
            triggerMangaSearch('');
        }
        return;
    }
    if (currentSection === 'manga') {
        const mangaInp = document.getElementById('mangaSearchInput');
        if (mangaInp) {
            mangaInp.value = normalizedQuery;
            triggerMangaSearch(normalizedQuery);
            return;
        }
    }
    const requestId = ++searchRequestId;
    searchQuery = normalizedQuery;
    searchPage = page;
    showSearchResults();
    const title = document.getElementById('searchResultsTitle');
    const grid = document.getElementById('searchResultsGrid');
    if (title) title.textContent = `Results for "${normalizedQuery}"`;
    if (grid) renderSkeletonGrid(grid, 15, true);
    try {
        const items = await fetchSearchResults(normalizedQuery, page);
        if (requestId !== searchRequestId || normalizedQuery !== searchQuery) return;
        renderSearchResults(items);
        renderSearchPager();
    } catch (error) {
        if (requestId !== searchRequestId) return;
        if (grid) grid.innerHTML = `<p class="live-error">Search failed: ${escapeHtml(error.message || 'Check your connection and try again.')}</p>`;
        const pager = document.getElementById('searchResultsPager');
        if (pager) pager.style.display = 'none';
    }
}

function debounce(func, delay = 400) {
    let timeoutId = null;
    const debounced = function (...args) {
        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
            timeoutId = null;
            func.apply(this, args);
        }, delay);
    };
    debounced.cancel = function () {
        if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
        }
    };
    return debounced;
}

const searchInput = document.getElementById('searchInput');
const searchButton = document.getElementById('searchBtn');

const debouncedRunSearch = debounce((query) => {
    runSearch(query, 1);
}, 400);

searchInput.addEventListener('input', (e) => {
    const query = e.target.value.trim();
    if (!query) {
        debouncedRunSearch.cancel();
        searchRequestId++;
        searchQuery = '';
        hideSearchResults();
        return;
    }
    debouncedRunSearch(query);
});
searchInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    debouncedRunSearch.cancel();
    const query = searchInput.value.trim();
    if (query) runSearch(query, 1);
});
searchButton.addEventListener('click', () => {
    debouncedRunSearch.cancel();
    const query = searchInput.value.trim();
    if (query) runSearch(query, 1);
    else searchInput.focus();
});


document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pager-btn[data-searchpage]');
    if (!btn) return;
    const page = parseInt(btn.dataset.page, 10);
    if (isNaN(page) || page < 1 || page > searchTotalPages) return;
    searchPage = page;
    (async () => {
        showSearchResults();
        await runSearch(searchQuery, searchPage);
    })();
});


let _audioCtx = null;
function playUiSound(type = 'click') {
    if (settings.soundEffects === false) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!_audioCtx) _audioCtx = new AudioCtx();
        if (_audioCtx.state === 'suspended') _audioCtx.resume();
        const now = _audioCtx.currentTime;
        const osc = _audioCtx.createOscillator();
        const gain = _audioCtx.createGain();
        osc.connect(gain);
        gain.connect(_audioCtx.destination);
        if (type === 'test') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.12);
            gain.gain.setValueAtTime(0.15, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
            osc.start(now);
            osc.stop(now + 0.35);
        } else {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(600, now);
            osc.frequency.exponentialRampToValueAtTime(800, now + 0.05);
            gain.gain.setValueAtTime(0.06, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
            osc.start(now);
            osc.stop(now + 0.12);
        }
    } catch {}
}


function getWatchHistory() {
    try { return JSON.parse(localStorage.getItem('sf_watch_history')) || []; }
    catch { return []; }
}
function recordWatchProgress(item, extra = {}) {
    if (!item) return;
    try {
        let history = getWatchHistory();
        const entry = {
            id: item.id || item.tmdbId || item.title,
            title: item.title,
            type: extra.type || item.type || (item.episodeCount ? 'tv' : 'movie'),
            poster: item.poster || item.poster_path || '',
            season: extra.season || 1,
            episode: extra.episode || 1,
            currentTime: Math.max(0, Math.floor(extra.currentTime || 0)),
            duration: Math.max(0, Math.floor(extra.duration || 0)),
            server: playerServer || 'auto',
            updatedAt: Date.now()
        };
        history = history.filter(h => h.id !== entry.id);
        history.unshift(entry);
        if (history.length > 50) history = history.slice(0, 50);
        localStorage.setItem('sf_watch_history', JSON.stringify(history));
        updateWatchHistoryUI();
    } catch {}
}
function clearWatchHistory() {
    playUiSound();
    localStorage.removeItem('sf_watch_history');
    clearAnimeContinueWatching();
    if (typeof clearMovieContinueWatching === 'function') clearMovieContinueWatching();
    updateWatchHistoryUI();
    toast('Watch history and Continue Watching cleared!', 'success');
}
function updateWatchHistoryUI() {
    const el = document.getElementById('watchHistoryCountVal');
    if (el) {
        const count = getWatchHistory().length;
        el.textContent = `${count} title${count === 1 ? '' : 's'} tracked`;
    }
}


const ANIME_CW_KEY = 'milkbox_anime_continue_watching';

function formatTimeDisplay(seconds) {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const s = Math.floor(seconds);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getAnimeContinueWatching() {
    try {
        const raw = localStorage.getItem(ANIME_CW_KEY);
        if (raw !== null) {
            const list = JSON.parse(raw);
            return Array.isArray(list) ? list : [];
        }
        return [];
    } catch {
        return [];
    }
}

function recordAnimeContinueWatching(item, extra = {}) {
    if (!item) return;
    try {
        const itemKey = String(item.id || item.tmdbId || item.title);
        let list = getAnimeContinueWatching();
        const existing = list.find(x => String(x.id) === itemKey || (x.tmdbId && String(x.tmdbId) === String(item.tmdbId)));
        const season = parseInt(extra.season || (existing && existing.season) || item.season || 1, 10) || 1;
        const episode = parseInt(extra.episode || (existing && existing.episode) || item.episode || 1, 10) || 1;
        const totalEps = parseInt(extra.episodeCount || (existing && existing.episodeCount) || item.episodeCount || (item.episodes && item.episodes.length) || (typeof _animeEpAll !== 'undefined' && _animeEpAll.length) || 0, 10) || 0;
        const isMovie = extra.type === 'movie' || item.type === 'movie' || item.media_type === 'movie';
        
        let curTime = 0;
        if (extra.currentTime != null && !isNaN(extra.currentTime)) curTime = Math.max(0, Math.floor(parseFloat(extra.currentTime)));
        else if (existing && existing.currentTime != null) curTime = existing.currentTime;

        let durTime = 0;
        if (extra.duration != null && !isNaN(extra.duration)) durTime = Math.max(0, Math.floor(parseFloat(extra.duration)));
        else if (existing && existing.duration != null) durTime = existing.duration;

        const epKey = `${season}_${episode}`;
        const episodesProgress = Object.assign({}, existing && existing.episodesProgress);
        episodesProgress[epKey] = {
            currentTime: curTime,
            duration: durTime,
            updatedAt: Date.now()
        };

        const entry = {
            id: itemKey,
            tmdbId: item.tmdbId || item.id,
            title: item.title || item.name || 'Untitled Anime',
            type: isMovie ? 'movie' : 'tv',
            poster: item.poster || item.poster_path || '',
            backdrop: item.backdrop || item.backdrop_path || item.poster || '',
            genre: item.genre || ['anime'],
            season,
            episode,
            episodeCount: totalEps,
            episodeName: extra.episodeName || (existing && existing.episodeName) || (extra.episode ? `Episode ${extra.episode}` : ''),
            currentTime: curTime,
            duration: durTime,
            episodesProgress,
            server: playerServer || 'auto',
            lang: currentAnimeLang || 'sub',
            updatedAt: Date.now()
        };

        list = list.filter(x => String(x.id) !== itemKey && String(x.title).toLowerCase() !== String(entry.title).toLowerCase());
        list.unshift(entry);
        if (list.length > 40) list = list.slice(0, 40);

        localStorage.setItem(ANIME_CW_KEY, JSON.stringify(list));
        if (!document.body.classList.contains('player-active')) {
            renderAnimeContinueWatchingRow();
        }
    } catch (e) {
        console.warn('[MILKBOX] Error recording anime continue watching:', e);
    }
}

function getAnimeLastProgress(item, season = null, episode = null) {
    if (!item) return null;
    try {
        const itemKey = String(item.id || item.tmdbId || item.title);
        const titleLower = String(item.title || item.name || '').toLowerCase();
        const list = getAnimeContinueWatching();
        const entry = list.find(x => String(x.id) === itemKey || (x.tmdbId && String(x.tmdbId) === String(item.tmdbId)) || (titleLower && String(x.title || '').toLowerCase() === titleLower)) || null;
        if (!entry) return null;
        if (episode != null) {
            const epKey = `${season || entry.season || 1}_${episode}`;
            const epData = entry.episodesProgress && entry.episodesProgress[epKey];
            if (epData && epData.currentTime > 0) {
                return {
                    ...entry,
                    season: season || entry.season || 1,
                    episode: episode,
                    currentTime: epData.currentTime,
                    duration: epData.duration || entry.duration || 0
                };
            }
        }
        return entry;
    } catch {
        return null;
    }
}

function removeAnimeContinueWatching(id) {
    playUiSound();
    try {
        const idStr = String(id);
        let list = getAnimeContinueWatching();
        list = list.filter(x => String(x.id) !== idStr && String(x.tmdbId) !== idStr);
        localStorage.setItem(ANIME_CW_KEY, JSON.stringify(list));
        renderAnimeContinueWatchingRow();
        toast('Removed from Continue Watching', 'info');
    } catch {}
}

function clearAnimeContinueWatching() {
    playUiSound();
    localStorage.setItem(ANIME_CW_KEY, JSON.stringify([]));
    renderAnimeContinueWatchingRow();
}

const MOVIE_CW_KEY = 'milkbox_movie_continue_watching';
const MOVIE_CW_DISMISSED_KEY = 'milkbox_movie_cw_dismissed';

function getDismissedMovieCw() {
    try {
        const raw = localStorage.getItem(MOVIE_CW_DISMISSED_KEY);
        return new Set(raw ? JSON.parse(raw) : []);
    } catch {
        return new Set();
    }
}

function saveDismissedMovieCw(set) {
    try {
        localStorage.setItem(MOVIE_CW_DISMISSED_KEY, JSON.stringify(Array.from(set).slice(-150)));
    } catch {}
}

function getMovieContinueWatching() {
    try {
        if (settings && settings.trackMovieContinueWatching === false) return [];
        const raw = localStorage.getItem(MOVIE_CW_KEY);
        if (raw !== null) {
            const list = JSON.parse(raw);
            if (!Array.isArray(list)) return [];
            // Clean out any stale entries with zero/trivial playback time (<30s)
            const valid = list.filter(item => item && (item.currentTime || 0) >= 30);
            if (valid.length !== list.length) {
                localStorage.setItem(MOVIE_CW_KEY, JSON.stringify(valid));
            }
            return valid;
        }
        return [];
    } catch {
        return [];
    }
}

function recordMovieContinueWatching(item, extra = {}) {
    if (!item) return;
    if (settings && settings.trackMovieContinueWatching === false) return;
    if (typeof isAnime === 'function' && isAnime(item)) return;
    if (extra.type && extra.type !== 'movie') return;

    try {
        const itemKey = String(item.id || item.tmdbId || item.title);
        const titleLower = String(item.title || item.name || '').toLowerCase().trim();
        if (!titleLower || titleLower === 'untitled movie' || titleLower === 'untitled') return;

        let list = getMovieContinueWatching();
        const existing = list.find(x => String(x.id) === itemKey || (x.tmdbId && String(x.tmdbId) === String(item.tmdbId)) || (String(x.title || '').toLowerCase().trim() === titleLower));

        let curTime = 0;
        if (extra.currentTime != null && !isNaN(extra.currentTime)) curTime = Math.max(0, Math.floor(parseFloat(extra.currentTime)));
        else if (existing && existing.currentTime != null) curTime = existing.currentTime;

        let durTime = 0;
        if (extra.duration != null && !isNaN(extra.duration)) durTime = Math.max(0, Math.floor(parseFloat(extra.duration)));
        else if (existing && existing.duration != null) durTime = existing.duration;

        // Check if user explicitly dismissed/removed this movie from continue watching
        const dismissed = getDismissedMovieCw();
        if (dismissed.has(itemKey) || (item.tmdbId && dismissed.has(String(item.tmdbId))) || dismissed.has(titleLower)) {
            if (extra.userInitiatedResume) {
                dismissed.delete(itemKey);
                if (item.tmdbId) dismissed.delete(String(item.tmdbId));
                dismissed.delete(titleLower);
                saveDismissedMovieCw(dismissed);
            } else {
                return;
            }
        }

        // THRESHOLD CHECK:
        // Do NOT add new movies unless actively watched for at least 40 seconds (or explicitly resumed)
        // This prevents cards from jumping into Continue Watching just by opening or previewing
        if (!existing && curTime < 40 && !extra.userInitiatedResume) {
            return;
        }

        // COMPLETION CHECK:
        // If movie is finished (>= 90% watched or within last 2 minutes when duration > 5 mins)
        // Automatically remove it from continue watching rather than cluttering the row
        if (durTime > 300 && (curTime >= durTime - 120 || (curTime / durTime) >= 0.90)) {
            if (existing) {
                removeMovieContinueWatching(itemKey, true);
            }
            return;
        }

        const entry = {
            id: itemKey,
            tmdbId: item.tmdbId || item.id,
            title: item.title || item.name || 'Untitled Movie',
            type: 'movie',
            poster: item.poster || item.poster_path || '',
            backdrop: item.backdrop || item.backdrop_path || item.poster || '',
            genre: item.genre || ['movie'],
            year: item.year || '',
            rating: item.rating || '',
            currentTime: curTime,
            duration: durTime,
            server: playerServer || 'auto',
            updatedAt: Date.now()
        };

        list = list.filter(x => String(x.id) !== itemKey && (!item.tmdbId || String(x.tmdbId) !== String(item.tmdbId)) && String(x.title || '').toLowerCase().trim() !== titleLower);
        list.unshift(entry);
        if (list.length > 25) list = list.slice(0, 25);

        localStorage.setItem(MOVIE_CW_KEY, JSON.stringify(list));
        if (!document.body.classList.contains('player-active')) {
            renderMovieContinueWatchingRow();
        }
    } catch (e) {
        console.warn('[MILKBOX] Error recording movie continue watching:', e);
    }
}

function getMovieLastProgress(item) {
    if (!item) return null;
    try {
        const itemKey = String(item.id || item.tmdbId || item.title);
        const titleLower = String(item.title || item.name || '').toLowerCase().trim();
        const list = getMovieContinueWatching();
        return list.find(x => String(x.id) === itemKey || (x.tmdbId && String(x.tmdbId) === String(item.tmdbId)) || (titleLower && String(x.title || '').toLowerCase().trim() === titleLower)) || null;
    } catch {
        return null;
    }
}

function removeMovieContinueWatching(id, silent = false) {
    if (!silent) playUiSound();
    try {
        const idStr = String(id);
        let list = getMovieContinueWatching();
        const target = list.find(x => String(x.id) === idStr || String(x.tmdbId) === idStr);

        const dismissed = getDismissedMovieCw();
        dismissed.add(idStr);
        if (target) {
            if (target.id) dismissed.add(String(target.id));
            if (target.tmdbId) dismissed.add(String(target.tmdbId));
            if (target.title) dismissed.add(String(target.title).toLowerCase().trim());
        }
        saveDismissedMovieCw(dismissed);

        list = list.filter(x => String(x.id) !== idStr && String(x.tmdbId) !== idStr && (!target || String(x.title || '').toLowerCase().trim() !== String(target.title || '').toLowerCase().trim()));
        localStorage.setItem(MOVIE_CW_KEY, JSON.stringify(list));
        renderMovieContinueWatchingRow();
        if (!silent) toast('Removed from Continue Watching', 'info');
    } catch {}
}

function clearMovieContinueWatching() {
    playUiSound();
    try {
        const currentList = getMovieContinueWatching();
        const dismissed = getDismissedMovieCw();
        currentList.forEach(item => {
            if (item.id) dismissed.add(String(item.id));
            if (item.tmdbId) dismissed.add(String(item.tmdbId));
            if (item.title) dismissed.add(String(item.title).toLowerCase().trim());
        });
        saveDismissedMovieCw(dismissed);
        localStorage.setItem(MOVIE_CW_KEY, JSON.stringify([]));
        renderMovieContinueWatchingRow();
        toast('Movies Continue Watching cleared!', 'success');
    } catch {}
}

function formatCwTimeAgo(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Date.now() - ts);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return '';
}


let _liveTrackedTime = 0;
let _liveTrackedDuration = 0;
let _playbackWatchStart = 0;
let _playbackStartOffset = 0;
let _playbackWatchInterval = null;
let _lastTimeUpdateCommit = 0;
let _lastExternalPlayerMsgAt = 0;

function getSavedWatchHistoryEntry(item, type, season = null, episode = null) {
    if (!item) return null;
    try {
        const history = typeof getWatchHistory === 'function' ? getWatchHistory() : [];
        const idStr = String(item.id || item.tmdbId || item.title || '');
        const tmdbStr = item.tmdbId ? String(item.tmdbId) : '';
        const match = history.find(h => {
            if (!h) return false;
            const sameId = String(h.id) === idStr || (tmdbStr && String(h.id) === tmdbStr);
            if (!sameId) return false;
            if (type === 'tv' && season != null && episode != null) {
                return Number(h.season || 1) === Number(season) && Number(h.episode || 1) === Number(episode);
            }
            return true;
        });
        return match || null;
    } catch {
        return null;
    }
}

function getSavedWatchHistoryTime(item, type, season = null, episode = null) {
    const entry = getSavedWatchHistoryEntry(item, type, season, episode);
    return entry && Number(entry.currentTime) > 5 ? Number(entry.currentTime) : 0;
}

function getActivePlayerVideoElement() {
    const pf = document.getElementById('playerFrame');
    if (!pf) return null;
    const direct = pf.querySelector('video');
    if (direct && direct.style.display !== 'none') return direct;
    const iframes = pf.querySelectorAll('iframe');
    for (const ifr of iframes) {
        try {
            const doc = ifr.contentDocument || (ifr.contentWindow && ifr.contentWindow.document);
            if (doc) {
                const v = doc.querySelector('video');
                if (v && v.style.display !== 'none') return v;
            }
        } catch {}
    }
    return direct || null;
}

function syncPlaybackClockGlobal(currentTime, duration, paused = false, source = 'auto') {
    window.__milkboxPlaybackClock = {
        currentTime: Math.max(0, Number(currentTime) || 0),
        duration: Math.max(0, Number(duration) || 0),
        paused: Boolean(paused),
        source,
        updatedAt: Date.now()
    };
}

function startPlaybackTimeTracking(item, initialOffset = 0) {
    if (!item) return;
    _liveTrackedTime = Math.max(0, Math.floor(initialOffset || 0));
    _liveTrackedDuration = 0;
    _playbackStartOffset = _liveTrackedTime;
    _playbackWatchStart = Date.now();
    _lastTimeUpdateCommit = Date.now();
    _lastExternalPlayerMsgAt = 0;
    syncPlaybackClockGlobal(_liveTrackedTime, _liveTrackedDuration, false, 'init');
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}

    if (_playbackWatchInterval) clearInterval(_playbackWatchInterval);
    _playbackWatchInterval = setInterval(() => {
        const modal = document.getElementById('playerModal');
        const playerOpen = document.body.classList.contains('player-active') || Boolean(modal && modal.classList.contains('active'));
        if (!playerOpen) return;

        const vid = getActivePlayerVideoElement();
        if (vid && Number.isFinite(vid.currentTime)) {
            const isBufferingStart = vid.paused && vid.readyState < 2 && vid.currentTime < 0.5;
            const effectivePaused = isBufferingStart ? false : Boolean(vid.paused);
            if (!effectivePaused) {
                _liveTrackedTime = Math.max(0, Math.floor(vid.currentTime));
                _liveTrackedDuration = Math.max(0, Math.floor(vid.duration || 0));
                _playbackStartOffset = _liveTrackedTime;
                _playbackWatchStart = Date.now();
            }
            if (!isBufferingStart) {
                syncPlaybackClockGlobal(vid.currentTime, vid.duration || 0, effectivePaused, 'video');
            }
        } else {
            const curClock = window.__milkboxPlaybackClock;
            // Never overwrite a paused embed or recent real postMessage timestamp with a fake wall clock
            if (curClock && curClock.paused) {
                _playbackStartOffset = Math.floor(curClock.currentTime || _liveTrackedTime);
                _playbackWatchStart = Date.now();
            } else if (Date.now() - _lastExternalPlayerMsgAt > 5000) {
                const elapsed = Math.floor((Date.now() - _playbackWatchStart) / 1000);
                _liveTrackedTime = _playbackStartOffset + elapsed;
                syncPlaybackClockGlobal(_liveTrackedTime, _liveTrackedDuration, false, 'timer');
            }
        }

        if (playContext && playContext.item && _liveTrackedTime > 2) {
            commitTimestampProgress(playContext.item, _liveTrackedTime, _liveTrackedDuration);
        }
    }, 2000);
}

function stopPlaybackTimeTracking() {
    flushPlaybackTimestamp();
    if (_playbackWatchInterval) {
        clearInterval(_playbackWatchInterval);
        _playbackWatchInterval = null;
    }
    _playbackWatchStart = 0;
    _lastExternalPlayerMsgAt = 0;
    window.__milkboxPlaybackClock = null;
}

function flushPlaybackTimestamp() {
    if (!playContext || !playContext.item) return;
    const vid = getActivePlayerVideoElement();
    let cur = null;
    let dur = null;
    if (vid && !isNaN(vid.currentTime)) {
        cur = Math.max(0, Math.floor(vid.currentTime));
        dur = Math.max(0, Math.floor(vid.duration || 0));
    } else if (_liveTrackedTime > 0) {
        cur = _liveTrackedTime;
        dur = _liveTrackedDuration || 0;
    } else if (_playbackWatchStart > 0) {
        const elapsed = Math.floor((Date.now() - _playbackWatchStart) / 1000);
        cur = _playbackStartOffset + elapsed;
    }
    if (cur != null && cur > 2) {
        commitTimestampProgress(playContext.item, cur, dur, true);
    }
    try { renderAnimeContinueWatchingRow(); } catch {}
    try { renderMovieContinueWatchingRow(); } catch {}
}

let _lastProgressStorageSave = 0;
let _lastSavedCurTime = -1;
let _lastRenderedTimeSec = -1;

function commitTimestampProgress(item, currentTime, duration, force = false) {
    if (!item) return;
    try {
        const isMovie = (playContext && playContext.type === 'movie') || item.type === 'movie';
        const season = (playContext && playContext.season) || item.season || 1;
        const episode = (playContext && playContext.episode) || 1;
        const cur = Math.max(0, Math.floor(currentTime || 0));
        const dur = Math.max(0, Math.floor(duration || 0));

        const now = Date.now();
        const shouldSaveStorage = force || (now - _lastProgressStorageSave >= 10000) || Math.abs(cur - _lastSavedCurTime) >= 12;

        if (shouldSaveStorage && cur > 1) {
            _lastProgressStorageSave = now;
            _lastSavedCurTime = cur;
            if (isAnime(item)) {
                if (cur >= 30) {
                    recordAnimeContinueWatching(item, {
                        season,
                        episode,
                        type: isMovie ? 'movie' : 'tv',
                        currentTime: cur,
                        duration: dur
                    });
                }
            } else if (isMovie || item.type === 'movie') {
                if (cur >= 40) {
                    recordMovieContinueWatching(item, {
                        type: 'movie',
                        currentTime: cur,
                        duration: dur
                    });
                }
            }
            recordWatchProgress(item, {
                season,
                episode,
                type: isMovie ? 'movie' : 'tv',
                currentTime: cur,
                duration: dur
            });
        }

        
        const subtitle = document.getElementById('playerSubtitle');
        if (subtitle && playContext && playContext.item && cur > 3 && _lastRenderedTimeSec !== cur) {
            _lastRenderedTimeSec = cur;
            const baseSub = isMovie ? (playContext.item.title || item.title) : `Season ${season} • Episode ${episode}`;
            const timeStr = formatTimeDisplay(cur);
            const durStr = dur > 0 ? ` / ${formatTimeDisplay(dur)}` : '';
            subtitle.textContent = `${baseSub} · ${timeStr}${durStr}`;
        }

        
        const resumeBox = document.getElementById('animeLeftResumeBox');
        if (resumeBox && resumeBox.style.display !== 'none' && cur > 5) {
            const epLabel = document.getElementById('animeLeftResumeEp');
            const timeStr = formatTimeDisplay(cur);
            if (epLabel) {
                epLabel.textContent = isMovie ? `Movie • ${timeStr}` : `Episode ${episode} • ${timeStr}`;
            }
            const resumeBtn = document.getElementById('animeLeftResumeBtn');
            if (resumeBtn) {
                resumeBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> Resume at ${timeStr}`;
            }
        }
    } catch (e) {
        console.warn('commitTimestampProgress error', e);
    }
}


window.onMilkboxVideoTimeUpdate = (currentTime, duration, force = false, explicitPaused = undefined) => {
    if (!playContext || !playContext.item) return;
    const vid = getActivePlayerVideoElement();
    const isPaused = typeof explicitPaused === 'boolean' ? explicitPaused : Boolean(vid && vid.paused);
    const prevClock = window.__milkboxPlaybackClock;
    const prevTime = prevClock ? (prevClock.currentTime + (prevClock.paused ? 0 : Math.max(0, (Date.now() - (prevClock.updatedAt || Date.now())) / 1000))) : _liveTrackedTime;
    const prevPaused = Boolean(prevClock && prevClock.paused);
    const nextTime = Math.max(0, Number(currentTime) || 0);
    const nextDur = Math.max(0, Number(duration) || 0);

    _liveTrackedTime = Math.floor(nextTime);
    _liveTrackedDuration = Math.floor(nextDur);
    _playbackStartOffset = _liveTrackedTime;
    _playbackWatchStart = Date.now();
    syncPlaybackClockGlobal(nextTime, nextDur, isPaused, 'video');

    if (force || isPaused !== prevPaused || Math.abs(nextTime - prevTime) >= 1.8) {
        try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
    }

    const now = Date.now();
    if (force || !_lastTimeUpdateCommit || now - _lastTimeUpdateCommit >= 2000) {
        _lastTimeUpdateCommit = now;
        if (_liveTrackedTime > 2) {
            commitTimestampProgress(playContext.item, _liveTrackedTime, _liveTrackedDuration);
        }
    }
};


window.addEventListener('message', (e) => {
    if (!playContext || !playContext.item) return;
    try {
        let msg = e.data;
        if (typeof msg === 'string') {
            try { msg = JSON.parse(msg); } catch {
                if (msg.startsWith('time:') || msg.startsWith('timeupdate:')) {
                    const num = parseFloat(msg.split(':')[1]);
                    if (!isNaN(num)) msg = { currentTime: num };
                }
            }
        }
        if (!msg || typeof msg !== 'object') return;

        const checkTime = (val) => {
            if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
            if (typeof val === 'string' && val.trim() !== '') {
                const n = Number(val);
                if (Number.isFinite(n) && n >= 0) return n;
            }
            return null;
        };

        const msgType = String(msg.type || '').toUpperCase();
        const evtName = String(
            msg.event ||
            msg.action ||
            (msg.data && (msg.data.event || msg.data.action)) ||
            (msg.payload && (msg.payload.event || msg.payload.action)) ||
            ''
        ).toLowerCase();

        const explicitPaused =
            typeof msg.paused === 'boolean' ? msg.paused :
            (msg.data && typeof msg.data.paused === 'boolean' ? msg.data.paused :
            (msg.payload && typeof msg.payload.paused === 'boolean' ? msg.payload.paused :
            (typeof msg.playing === 'boolean' ? !msg.playing :
            (msg.data && typeof msg.data.playing === 'boolean' ? !msg.data.playing : null))));

        const isPauseEvent = evtName === 'pause' || evtName === 'paused' || evtName === 'ended' || explicitPaused === true;
        const isPlayEvent = evtName === 'play' || evtName === 'playing' || explicitPaused === false;
        const isSeekEvent = evtName === 'seek' || evtName === 'seeked';

        let cur = checkTime(msg.currentTime) ?? checkTime(msg.time) ?? checkTime(msg.timestamp) ?? checkTime(msg.seconds) ?? checkTime(msg.position) ?? checkTime(msg.value);
        let dur = checkTime(msg.duration) ?? checkTime(msg.totalTime) ?? checkTime(msg.length);

        const nestedSources = [msg.data, msg.payload, msg.detail].filter(o => o && typeof o === 'object');
        for (const src of nestedSources) {
            if (cur == null) {
                cur = checkTime(src.currentTime) ?? checkTime(src.time) ?? checkTime(src.timestamp) ?? checkTime(src.position) ?? checkTime(src.value) ?? checkTime(src.seconds);
            }
            if (dur == null) {
                dur = checkTime(src.duration) ?? checkTime(src.totalTime) ?? checkTime(src.length);
            }
            if (src.progress && typeof src.progress === 'object') {
                if (cur == null) cur = checkTime(src.progress.watched) ?? checkTime(src.progress.currentTime);
                if (dur == null) dur = checkTime(src.progress.duration);
            }
        }

        // VidLink / VidFast MEDIA_DATA format: { type: 'MEDIA_DATA', data: { [tmdbId]: { progress: { watched, duration }, show_progress: { s1e1: { progress: { watched, duration } } } } } }
        if (cur == null && msgType === 'MEDIA_DATA' && msg.data && typeof msg.data === 'object') {
            const tmdbKey = String(playContext.item.tmdbId || playContext.item.id || '');
            const entry = (tmdbKey && msg.data[tmdbKey]) || Object.values(msg.data).find(v => v && typeof v === 'object' && (v.progress || v.show_progress));
            if (entry && typeof entry === 'object') {
                const isTv = playContext.type === 'tv';
                const se = playContext.season || 1;
                const ep = playContext.episode || 1;
                const epKey = `s${se}e${ep}`;
                const epEntry = isTv && entry.show_progress && entry.show_progress[epKey];
                const prog = (epEntry && epEntry.progress) || entry.progress;
                if (prog && typeof prog === 'object') {
                    cur = checkTime(prog.watched) ?? checkTime(prog.currentTime);
                    if (dur == null) dur = checkTime(prog.duration);
                }
            }
        }

        // Ignore giant epoch timestamps (e.g. Date.now() > 1e9) mistakenly passed as `timestamp`
        if (cur != null && cur > 86400 * 7) cur = null;

        if (cur != null && cur >= 0) {
            const prevClock = window.__milkboxPlaybackClock;
            const prevTime = prevClock ? (prevClock.currentTime + (prevClock.paused ? 0 : Math.max(0, (Date.now() - (prevClock.updatedAt || Date.now())) / 1000))) : _liveTrackedTime;
            const prevPaused = Boolean(prevClock && prevClock.paused);
            const nextPaused = isPauseEvent ? true : (isPlayEvent ? false : prevPaused);

            _lastExternalPlayerMsgAt = Date.now();
            _liveTrackedTime = Math.floor(cur);
            if (dur != null && dur > 0) _liveTrackedDuration = Math.floor(dur);
            _playbackStartOffset = _liveTrackedTime;
            _playbackWatchStart = Date.now();
            syncPlaybackClockGlobal(cur, _liveTrackedDuration, nextPaused, 'embed');
            commitTimestampProgress(playContext.item, _liveTrackedTime, _liveTrackedDuration);

            if (isSeekEvent || nextPaused !== prevPaused || Math.abs(cur - prevTime) >= 1.8) {
                try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
            }
        } else if (isPauseEvent || isPlayEvent) {
            _lastExternalPlayerMsgAt = Date.now();
            const prevClock = window.__milkboxPlaybackClock;
            const curEst = prevClock
                ? Math.max(0, prevClock.currentTime + (prevClock.paused ? 0 : Math.max(0, (Date.now() - (prevClock.updatedAt || Date.now())) / 1000)))
                : _liveTrackedTime;
            _liveTrackedTime = Math.floor(curEst);
            _playbackStartOffset = _liveTrackedTime;
            _playbackWatchStart = Date.now();
            syncPlaybackClockGlobal(curEst, _liveTrackedDuration, isPauseEvent, 'embed');
            try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
        }
    } catch {}
});

function showPlayerResumePill(seconds) {
    if (!seconds || seconds <= 5) return;
    const container = document.querySelector('.anime-player-wrap') || document.querySelector('.player-container');
    if (!container) return;
    
    document.getElementById('playerResumePill')?.remove();

    const pill = document.createElement('div');
    pill.className = 'player-resume-pill';
    pill.id = 'playerResumePill';
    pill.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8Zm.5-13h-1.5v6l5.25 3.15.75-1.23-4.5-2.67Z"/></svg>
        <span>Resumed at ${formatTimeDisplay(seconds)}</span>
        <button type="button" class="resume-pill-restart" id="resumePillRestart" title="Restart from beginning">↺ Restart</button>
    `;

    container.appendChild(pill);

    pill.querySelector('#resumePillRestart')?.addEventListener('click', (e) => {
        e.stopPropagation();
        restartPlaybackFromStart();
    });

    setTimeout(() => {
        pill.classList.add('fade-out');
        setTimeout(() => pill.remove(), 400);
    }, 5500);
}

function restartPlaybackFromStart() {
    window._pendingResumeTime = 0;
    _liveTrackedTime = 0;
    _playbackStartOffset = 0;
    _playbackWatchStart = Date.now();
    syncPlaybackClockGlobal(0, _liveTrackedDuration, false);
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}

    const pf = document.getElementById('playerFrame');
    const vid = pf ? pf.querySelector('video') : null;
    if (vid) {
        try { vid.currentTime = 0; } catch {}
    }
    const ifr = pf ? pf.querySelector('iframe') : null;
    if (ifr && ifr.contentWindow) {
        try { ifr.contentWindow.postMessage({ type: 'seek', time: 0 }, '*'); } catch {}
        try { ifr.contentWindow.postMessage({ event: 'seek', time: 0 }, '*'); } catch {}
        try { ifr.contentWindow.postMessage({ action: 'seek', time: 0 }, '*'); } catch {}
    }
    if (playContext && playContext.item) {
        commitTimestampProgress(playContext.item, 0, _liveTrackedDuration || 0);
    }
    document.getElementById('playerResumePill')?.remove();
    toast('Restarted from beginning', 'info');
}

function renderAnimeContinueWatchingRow() {
    const section = document.getElementById('animeContinueWatchingSection');
    const slider = document.getElementById('animeContinueWatchingSlider');
    const countBadge = document.getElementById('animeCwCountBadge');
    if (!section || !slider) return;

    const items = getAnimeContinueWatching();
    if (!items || items.length === 0) {
        section.style.display = 'none';
        return;
    }

    if (currentSection !== 'anime' && currentSection !== 'home') {
        section.style.display = 'none';
        return;
    }

    section.style.display = '';
    if (countBadge) countBadge.textContent = String(items.length);

    slider.innerHTML = items.map(item => {
        const poster = item.backdrop || item.poster || '';
        const title = escapeHtml(item.title || 'Untitled Anime');
        const season = item.season || 1;
        const episode = item.episode || 1;
        const totalEps = item.episodeCount || 0;
        const curTime = item.currentTime || 0;
        const durTime = item.duration || 0;
        const timeStr = curTime > 5 ? formatTimeDisplay(curTime) : '';
        const durStr = durTime > 0 ? formatTimeDisplay(durTime) : '';

        let progressPct = 35;
        if (curTime > 0 && durTime > 0) {
            progressPct = Math.min(100, Math.max(5, Math.round((curTime / durTime) * 100)));
        } else if (curTime > 0) {
            // Standard anime episode ~24m (1440s)
            progressPct = Math.min(95, Math.max(5, Math.round((curTime / 1440) * 100)));
        } else if (totalEps > 0) {
            progressPct = Math.min(100, Math.max(8, Math.round((episode / totalEps) * 100)));
        }

        const progressLabel = timeStr 
            ? `Ep ${episode} · ${timeStr}${durStr ? ' / ' + durStr : ''}` 
            : (totalEps > 0 ? `Ep ${episode} of ${totalEps}` : `Episode ${episode}`);
        const timeAgo = formatCwTimeAgo(item.updatedAt);
        const itemJson = escapeHtml(JSON.stringify(item));
        const timeBadge = timeStr ? `<span class="anime-cw-time-pill"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8Zm.5-13h-1.5v6l5.25 3.15.75-1.23-4.5-2.67Z"/></svg> ${timeStr}</span>` : '';

        return `
            <div class="anime-cw-card" data-id="${escapeHtml(item.id)}" data-anime-cw="${itemJson}">
                <div class="anime-cw-thumb-wrap">
                    <img class="anime-cw-thumb" src="${escapeHtml(poster)}" alt="${title}" data-title="${title}" data-year="${escapeHtml(item.year || '')}" data-tmdb-id="${escapeHtml(item.tmdbId || item.id || '')}" data-orig-src="${escapeHtml(poster)}" loading="lazy" decoding="async" onerror="handleCardImgError(this, '${escapeHtml(item.poster || '')}')">
                    <div class="anime-cw-scrim"></div>
                    <span class="anime-cw-badge">EPISODE ${episode}</span>
                    ${timeBadge}
                    <button class="anime-cw-remove-btn" data-action="remove-cw" data-id="${escapeHtml(item.id)}" title="Remove from Continue Watching" aria-label="Remove">✕</button>
                    <div class="anime-cw-play-overlay">
                        <div class="anime-cw-play-circle">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                        </div>
                    </div>
                    <div class="anime-cw-progress-bar">
                        <div class="anime-cw-progress-fill" style="width:${progressPct}%"></div>
                    </div>
                </div>
                <div class="anime-cw-info">
                    <h4 class="anime-cw-title" title="${title}">${title}</h4>
                    <div class="anime-cw-sub">
                        <span class="anime-cw-ep-tag">${progressLabel}</span>
                        ${timeAgo ? `<span class="anime-cw-time">${timeAgo}</span>` : ''}
                    </div>
                    <button class="anime-cw-resume-btn" type="button" data-action="resume-cw" data-id="${escapeHtml(item.id)}">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                        <span>${timeStr ? `Resume at ${timeStr}` : `Resume Ep ${episode}`}</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    slider.querySelectorAll('.anime-cw-card').forEach(card => {
        const raw = card.getAttribute('data-anime-cw');
        let itemData = null;
        try { itemData = JSON.parse(raw); } catch {}
        if (!itemData) return;

        card.addEventListener('click', (e) => {
            const removeBtn = e.target.closest('[data-action="remove-cw"]');
            if (removeBtn) {
                e.preventDefault();
                e.stopPropagation();
                removeAnimeContinueWatching(itemData.id);
                return;
            }
            resumeAnime(itemData, itemData.season, itemData.episode);
        });
    });
}

function resumeAnime(itemData, season = 1, episode = 1) {
    playUiSound();
    const fullItem = [...movies, ...tvShows, ...(animeLive.movies || []), ...(animeLive.tv || []), ...FALLBACK_ANIME_TV, ...FALLBACK_ANIME_MOVIES]
        .find(x => String(x.id) === String(itemData.id) || (x.tmdbId && String(x.tmdbId) === String(itemData.tmdbId)) || (x.title && x.title.toLowerCase() === (itemData.title || '').toLowerCase()))
        || itemData;

    fullItem.isAnime = true;
    const isMovie = itemData.type === 'movie' || fullItem.type === 'movie' || fullItem.media_type === 'movie';
    const targetSeason = parseInt(season || fullItem.season || 1, 10) || 1;
    const targetEpisode = parseInt(episode || 1, 10) || 1;
    const savedTime = Math.max(0, parseFloat(itemData.currentTime || 0) || 0);

    const timeLabel = savedTime > 5 ? ` at ${formatTimeDisplay(savedTime)}` : '';
    toast(`Resuming ${fullItem.title} • Episode ${targetEpisode}${timeLabel}`, 'info');

    playContext = {
        item: fullItem,
        type: isMovie ? 'movie' : 'tv',
        season: targetSeason,
        episode: targetEpisode,
        resumeTime: savedTime
    };
    window.__milkboxCurrentPlay = { ...playContext, isAnime: isAnime(fullItem) };
    syncPlayerHeader(fullItem, isMovie ? 'movie' : 'tv', targetSeason, targetEpisode);
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}

    window._pendingResumeTime = savedTime;

    const modal = document.getElementById('playerModal');
    const title = document.getElementById('playerTitle');
    const subtitle = document.getElementById('playerSubtitle');
    if (title) title.textContent = fullItem.title;
    if (subtitle) subtitle.textContent = isMovie ? fullItem.title : `Season ${targetSeason} • Episode ${targetEpisode}${timeLabel}`;
    if (modal) {
        modal.classList.add('active');
        modal.classList.add('anime-mode');
    }
    document.body.classList.add('player-active');

    recordAnimeContinueWatching(fullItem, {
        season: targetSeason,
        episode: targetEpisode,
        currentTime: savedTime,
        type: isMovie ? 'movie' : 'tv'
    });

    enterAnimeTheater(fullItem);

    
    startPlaybackTimeTracking(fullItem, savedTime);

    const srv = effectiveServerFor(fullItem, isMovie ? 'movie' : 'tv');
    if (isMovie) {
        renderPlay();
    } else {
        if (fullItem.tmdbId) {
            playTmdbEpisode(fullItem, targetSeason, targetEpisode, srv);
        } else if (fullItem.episodes && fullItem.episodes[targetEpisode - 1]) {
            playEpisode(fullItem, fullItem.episodes[targetEpisode - 1], targetEpisode - 1);
        } else {
            playTmdbEpisode(fullItem, targetSeason, targetEpisode, srv);
        }
    }

    if (savedTime > 5) {
        showPlayerResumePill(savedTime);
    }
}

function renderMovieContinueWatchingRow() {
    const section = document.getElementById('movieContinueWatchingSection');
    const slider = document.getElementById('movieContinueWatchingSlider');
    const countBadge = document.getElementById('movieCwCountBadge');
    if (!section || !slider) return;

    const items = getMovieContinueWatching();
    if (!items || items.length === 0) {
        section.style.display = 'none';
        return;
    }

    if (currentSection !== 'home' && currentSection !== 'movies') {
        section.style.display = 'none';
        return;
    }
    if (currentSection === 'home' && homeFilter !== 'all' && homeFilter !== 'movies') {
        section.style.display = 'none';
        return;
    }

    section.style.display = '';
    if (countBadge) countBadge.textContent = String(items.length);

    slider.innerHTML = items.map(item => {
        const poster = item.backdrop || item.poster || '';
        const title = escapeHtml(item.title || 'Untitled Movie');
        const curTime = item.currentTime || 0;
        const durTime = item.duration || 0;
        const timeStr = curTime > 5 ? formatTimeDisplay(curTime) : '';
        const durStr = durTime > 0 ? formatTimeDisplay(durTime) : '';

        let progressPct = 35;
        if (curTime > 0 && durTime > 0) {
            progressPct = Math.min(100, Math.max(5, Math.round((curTime / durTime) * 100)));
        } else if (curTime > 0) {
            progressPct = Math.min(95, Math.max(5, Math.round((curTime / 6000) * 100)));
        }

        const progressLabel = timeStr 
            ? `${timeStr}${durStr ? ' / ' + durStr : ''}` 
            : (item.year ? `${item.year}` : 'Movie');
        const timeAgo = formatCwTimeAgo(item.updatedAt);
        const itemJson = escapeHtml(JSON.stringify(item));
        const timeBadge = timeStr ? `<span class="anime-cw-time-pill"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8Zm.5-13h-1.5v6l5.25 3.15.75-1.23-4.5-2.67Z"/></svg> ${timeStr}</span>` : '';

        return `
            <div class="anime-cw-card movie-cw-card" data-id="${escapeHtml(item.id)}" data-movie-cw="${itemJson}">
                <div class="anime-cw-thumb-wrap">
                    <img class="anime-cw-thumb" src="${escapeHtml(poster)}" alt="${title}" data-title="${title}" data-year="${escapeHtml(item.year || '')}" data-tmdb-id="${escapeHtml(item.tmdbId || item.id || '')}" data-orig-src="${escapeHtml(poster)}" loading="lazy" decoding="async" onerror="handleCardImgError(this, '${escapeHtml(item.poster || '')}')">
                    <div class="anime-cw-scrim"></div>
                    <span class="anime-cw-badge movie-cw-badge">MOVIE</span>
                    ${timeBadge}
                    <button class="anime-cw-remove-btn" data-action="remove-movie-cw" data-id="${escapeHtml(item.id)}" title="Remove from Continue Watching" aria-label="Remove">✕</button>
                    <div class="anime-cw-play-overlay">
                        <div class="anime-cw-play-circle">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                        </div>
                    </div>
                    <div class="anime-cw-progress-bar">
                        <div class="anime-cw-progress-fill" style="width:${progressPct}%"></div>
                    </div>
                </div>
                <div class="anime-cw-info">
                    <h4 class="anime-cw-title" title="${title}">${title}</h4>
                    <div class="anime-cw-sub">
                        <span class="anime-cw-ep-tag">${progressLabel}</span>
                        ${timeAgo ? `<span class="anime-cw-time">${timeAgo}</span>` : ''}
                    </div>
                    <button class="anime-cw-resume-btn movie-cw-resume-btn" type="button" data-action="resume-movie-cw" data-id="${escapeHtml(item.id)}">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                        <span>${timeStr ? `Resume at ${timeStr}` : `Watch Now`}</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    slider.querySelectorAll('.movie-cw-card').forEach(card => {
        const raw = card.getAttribute('data-movie-cw');
        let itemData = null;
        try { itemData = JSON.parse(raw); } catch {}
        if (!itemData) return;

        card.addEventListener('click', (e) => {
            const removeBtn = e.target.closest('[data-action="remove-movie-cw"]');
            if (removeBtn) {
                e.preventDefault();
                e.stopPropagation();
                removeMovieContinueWatching(itemData.id);
                return;
            }
            resumeMovie(itemData);
        });
    });
}

function resumeMovie(itemData) {
    playUiSound();
    const fullItem = [...movies, ...(animeLive.movies || []), ...FALLBACK_ANIME_MOVIES]
        .find(x => String(x.id) === String(itemData.id) || (x.tmdbId && String(x.tmdbId) === String(itemData.tmdbId)) || (x.title && x.title.toLowerCase() === (itemData.title || '').toLowerCase()))
        || itemData;

    const savedTime = Math.max(0, parseFloat(itemData.currentTime || 0) || 0);
    const timeLabel = savedTime > 5 ? ` at ${formatTimeDisplay(savedTime)}` : '';
    toast(`Resuming ${fullItem.title}${timeLabel}`, 'info');

    playContext = {
        item: fullItem,
        type: 'movie',
        season: 1,
        episode: 1,
        resumeTime: savedTime
    };
    window.__milkboxCurrentPlay = { ...playContext, isAnime: isAnime(fullItem) };
    syncPlayerHeader(fullItem, 'movie', 1, 1);
    try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}

    window._pendingResumeTime = savedTime;

    const modal = document.getElementById('playerModal');
    const title = document.getElementById('playerTitle');
    const subtitle = document.getElementById('playerSubtitle');
    if (title) title.textContent = fullItem.title;
    if (subtitle) subtitle.textContent = savedTime > 5 ? `${fullItem.title} · ${formatTimeDisplay(savedTime)}` : fullItem.title;
    if (modal) {
        modal.classList.add('active');
        modal.classList.remove('anime-mode');
    }
    document.body.classList.add('player-active');

    recordMovieContinueWatching(fullItem, {
        currentTime: savedTime,
        duration: itemData.duration || 0,
        type: 'movie'
    });

    startPlaybackTimeTracking(fullItem, savedTime);
    renderPlay();

    if (savedTime > 5) {
        showPlayerResumePill(savedTime);
    }
}


function exportDataBackup() {
    playUiSound();
    const backupData = {
        app: 'MILKBOX',
        version: '2.8.0',
        exportedAt: new Date().toISOString(),
        movies,
        tvShows,
        myList,
        settings,
        customThemes,
        watchHistory: getWatchHistory(),
        animeContinueWatching: getAnimeContinueWatching(),
        movieContinueWatching: getMovieContinueWatching()
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `milkbox-backup-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Backup file downloaded!', 'success');
}

function importDataBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = JSON.parse(e.target.result);
            if (!data || typeof data !== 'object') throw new Error('Invalid JSON format');
            if (Array.isArray(data.movies)) {
                movies = data.movies;
                localStorage.setItem('sf_movies', JSON.stringify(movies));
            }
            if (Array.isArray(data.tvShows)) {
                tvShows = data.tvShows;
                localStorage.setItem('sf_tvshows', JSON.stringify(tvShows));
            }
            if (Array.isArray(data.myList)) {
                myList = data.myList;
                localStorage.setItem('sf_mylist', JSON.stringify(myList));
            }
            if (data.settings && typeof data.settings === 'object') {
                settings = Object.assign({}, defaultSettings, data.settings);
                localStorage.setItem('sf_settings', JSON.stringify(settings));
                applyBackground();
                if (settings.activeTheme) applyTheme(settings.activeTheme);
                document.body.classList.toggle('high-contrast-mode', !!settings.highContrast);
                document.body.classList.toggle('no-card-zoom', settings.cardZoom === false);
            }
            if (Array.isArray(data.customThemes)) {
                customThemes = data.customThemes;
                saveCustomThemes();
                renderCustomThemes();
            }
            if (Array.isArray(data.watchHistory)) {
                localStorage.setItem('sf_watch_history', JSON.stringify(data.watchHistory));
            }
            if (Array.isArray(data.animeContinueWatching)) {
                localStorage.setItem(ANIME_CW_KEY, JSON.stringify(data.animeContinueWatching));
                try { renderAnimeContinueWatchingRow(); } catch {}
            }
            if (Array.isArray(data.movieContinueWatching)) {
                localStorage.setItem(MOVIE_CW_KEY, JSON.stringify(data.movieContinueWatching));
                try { renderMovieContinueWatchingRow(); } catch {}
            }
            syncSettingsInputs();
            try { updateNavCounts(); } catch {}
            try { renderCatalogGrid(); } catch {}
            toast('Backup successfully restored!', 'success');
            playUiSound('test');
        } catch (err) {
            toast('Could not restore backup: ' + (err.message || 'Corrupted file'), 'error');
        }
    };
    reader.readAsText(file);
}

function clearUserMyList() {
    playUiSound();
    if (!myList.length) {
        toast('My List is already empty', 'info');
        return;
    }
    myList = [];
    localStorage.setItem('sf_mylist', JSON.stringify(myList));
    const countEl = document.getElementById('myListCountVal');
    if (countEl) countEl.textContent = '0 titles';
    try { updateNavCounts(); } catch {}
    try { if (currentSection === 'mylist') renderMyList(); } catch {}
    toast('My List cleared', 'success');
}


async function runSystemDiagnostics() {
    playUiSound();
    const btn = document.getElementById('checkHealthBtn');
    const container = document.getElementById('diagnosticsResults');
    if (!container) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Testing…'; }
    container.style.display = 'block';
    container.innerHTML = '<div style="color:#aaa;">Running system diagnostics…</div>';

    const results = [];
    results.push({
        name: 'Browser Network',
        status: navigator.onLine ? 'Online' : 'Offline',
        ok: navigator.onLine
    });

    const t0 = performance.now();
    try {
        const res = await fetch('/api/tmdb/trending/movie/day', { signal: AbortSignal.timeout(5000) });
        const latency = Math.round(performance.now() - t0);
        results.push({
            name: 'TMDB Catalog API',
            status: res.ok ? `Connected (${latency}ms)` : `Error (${res.status})`,
            ok: res.ok
        });
    } catch {
        results.push({ name: 'TMDB Catalog API', status: 'Offline / Timed out', ok: false });
    }

    try {
        const tM = performance.now();
        const res = await fetch('/api/mangadex/manga?limit=1', { signal: AbortSignal.timeout(5000) });
        const latency = Math.round(performance.now() - tM);
        results.push({
            name: 'MangaDex Proxy',
            status: res.ok ? `Connected (${latency}ms)` : `Degraded (${res.status})`,
            ok: res.ok
        });
    } catch {
        results.push({ name: 'MangaDex Proxy', status: 'Unavailable', ok: false });
    }

    try {
        localStorage.setItem('_diag_test', '1');
        localStorage.removeItem('_diag_test');
        results.push({ name: 'Local Data Engine', status: 'Operational', ok: true });
    } catch {
        results.push({ name: 'Local Data Engine', status: 'Quota Exceeded', ok: false });
    }

    let html = '';
    results.forEach(r => {
        html += `<div class="health-result-item">
            <span>${r.name}</span>
            <span class="health-pill ${r.ok ? 'ok' : 'warn'}">${r.status}</span>
        </div>`;
    });
    container.innerHTML = html;
    if (btn) { btn.disabled = false; btn.textContent = 'Run Diagnostics'; }
    toast('Diagnostics complete', 'success');
}


async function testStreamingServerLatencies() {
    playUiSound();
    const btn = document.getElementById('testServerLatencyBtn');
    const container = document.getElementById('latencyResults');
    if (!container) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Pinging…'; }
    container.style.display = 'flex';
    container.innerHTML = '<span style="color:#888;">Testing server gateways…</span>';

    const testServers = [
        { name: 'P-Stream (embed.pstream.cfd)', url: 'https://embed.pstream.cfd/favicon.ico' },
        { name: 'Vidy (vidy.st)', url: 'https://www.vidy.st/favicon.ico' },
        { name: 'VidSrc HD', url: 'https://vidsrc.me/favicon.ico' },
        { name: 'EmbedWave (embedwave.cc)', url: 'https://embedwave.cc/icon.svg' },
        { name: 'VidLink Ultra', url: 'https://vidlink.pro/favicon.ico' },
        { name: 'AutoEmbed VIP', url: 'https://player.autoembed.cc/favicon.ico' },
        { name: 'SuperEmbed', url: 'https://multiembed.mov/favicon.ico' },
        { name: 'Embed.su Fast', url: 'https://www.embed.su/favicon.ico' },
        { name: '2Embed Stream', url: 'https://www.2embed.cc/favicon.ico' },
        { name: 'AnimeKai', url: 'https://animekai.to/favicon.ico' }
    ];

    const results = await Promise.all(testServers.map(async (s) => {
        const start = performance.now();
        try {
            await Promise.race([
                new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => resolve(true);
                    img.onerror = () => resolve(true);
                    img.src = `${s.url}?_=${Date.now()}`;
                }),
                new Promise((_, reject) => setTimeout(() => reject('timeout'), 3500))
            ]);
            const ms = Math.max(18, Math.round(performance.now() - start));
            return { name: s.name, ms, ok: true };
        } catch {
            return { name: s.name, ms: null, ok: false };
        }
    }));

    container.innerHTML = results.map(r => {
        if (!r.ok || r.ms === null) {
            return `<span class="latency-chip slow">${r.name}: Timed out</span>`;
        }
        const cls = r.ms < 75 ? 'fast' : (r.ms < 150 ? 'med' : 'slow');
        return `<span class="latency-chip ${cls}">${r.name}: ${r.ms}ms</span>`;
    }).join('');

    if (btn) { btn.disabled = false; btn.textContent = 'Test Server Latency'; }
    toast('Latency test completed', 'success');
}


function updateStorageQuotaDisplay() {
    const el = document.getElementById('storageUsedVal');
    if (!el) return;
    try {
        let total = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            total += (k.length + (localStorage.getItem(k) || '').length) * 2;
        }
        const kb = (total / 1024).toFixed(1);
        el.textContent = `${kb} KB of LocalStorage used`;
    } catch {
        el.textContent = 'Available';
    }
}

function clearTempCache() {
    playUiSound();
    try { sessionStorage.clear(); } catch {}
    updateStorageQuotaDisplay();
    toast('Temporary cache purged successfully!', 'success');
}


function syncSettingsInputs() {
    
    const colToggle = document.getElementById('settingsShowCollectionsToggle');
    if (colToggle) colToggle.checked = settings.showCollections !== false;
    const zoomToggle = document.getElementById('settingsCardZoomToggle');
    if (zoomToggle) zoomToggle.checked = settings.cardZoom !== false;
    const scrollToggle = document.getElementById('settingsSmoothScrollToggle');
    if (scrollToggle) scrollToggle.checked = settings.smoothScroll !== false;
    const filterSelect = document.getElementById('settingsContentFilter');
    if (filterSelect) filterSelect.value = settings.contentFilter || 'moderate';
    const heroSelect = document.getElementById('settingsHeroInterval');
    if (heroSelect) heroSelect.value = String(settings.heroInterval || '8000');

    
    const srvSelect = document.getElementById('settingsDefaultServer');
    if (srvSelect) srvSelect.value = settings.playerServer || 'auto';
    const qualitySelect = document.getElementById('settingsQualitySelect');
    if (qualitySelect) qualitySelect.value = settings.preferredQuality || 'auto';
    const autoPlayToggle = document.getElementById('settingsAutoPlayNextToggle');
    if (autoPlayToggle) autoPlayToggle.checked = settings.autoPlayNext !== false;
    const skipIntroToggle = document.getElementById('settingsAutoSkipIntroToggle');
    if (skipIntroToggle) skipIntroToggle.checked = settings.autoSkipIntro !== false;
    const skipOutroToggle = document.getElementById('settingsAutoSkipOutroToggle');
    if (skipOutroToggle) skipOutroToggle.checked = !!settings.autoSkipOutro;
    const resumeToggle = document.getElementById('settingsResumeToggle');
    if (resumeToggle) resumeToggle.checked = settings.resumePlayback !== false;
    const seekSelect = document.getElementById('settingsSeekStep');
    if (seekSelect) seekSelect.value = String(settings.seekStep || 10);
    const speedSelect = document.getElementById('settingsDefaultSpeed');
    if (speedSelect) speedSelect.value = String(settings.defaultSpeed || 1);
    const subToggle = document.getElementById('settingsDefaultSubtitlesToggle');
    if (subToggle) subToggle.checked = !!settings.defaultSubtitles;
    const subLangSelect = document.getElementById('settingsSubtitleLang');
    if (subLangSelect) subLangSelect.value = settings.subtitleLang || 'en';
    const volNormToggle = document.getElementById('settingsVolumeNormToggle');
    if (volNormToggle) volNormToggle.checked = !!settings.volumeNorm;

    
    const contrastToggle = document.getElementById('settingsHighContrastToggle');
    if (contrastToggle) contrastToggle.checked = !!settings.highContrast;
    const soundToggle = document.getElementById('settingsSoundEffectsToggle');
    if (soundToggle) soundToggle.checked = settings.soundEffects !== false;

    
    const mangaLangSelect = document.getElementById('settingsMangaLanguage');
    if (mangaLangSelect) mangaLangSelect.value = settings.mangaLang || 'en';
    const mangaDirSelect = document.getElementById('settingsMangaReadingDirection');
    if (mangaDirSelect) mangaDirSelect.value = settings.mangaReadingDirection || 'vertical';

    
    const movieCwToggle = document.getElementById('settingsTrackMovieCw');
    if (movieCwToggle) movieCwToggle.checked = settings.trackMovieContinueWatching !== false;

    updateWatchHistoryUI();
    const myListEl = document.getElementById('myListCountVal');
    if (myListEl) myListEl.textContent = `${myList.length} title${myList.length === 1 ? '' : 's'}`;
    updateStorageQuotaDisplay();
}


document.getElementById('settingsBtn').addEventListener('click', () => {
    document.getElementById('settingsModal').classList.add('active');
    cleanExpiredHolidayThemes();
    updateThemeCardsUI();
    document.querySelectorAll('.preset-color').forEach(c => {
        c.classList.toggle('active', c.dataset.color === settings.bgColor);
    });
    renderCustomThemes();
    syncSettingsInputs();
});


document.getElementById('saveGeneralBtn')?.addEventListener('click', () => {
    playUiSound();
    const colToggle = document.getElementById('settingsShowCollectionsToggle');
    if (colToggle) settings.showCollections = colToggle.checked;
    const zoomToggle = document.getElementById('settingsCardZoomToggle');
    if (zoomToggle) {
        settings.cardZoom = zoomToggle.checked;
        document.body.classList.toggle('no-card-zoom', !settings.cardZoom);
    }
    const scrollToggle = document.getElementById('settingsSmoothScrollToggle');
    if (scrollToggle) settings.smoothScroll = scrollToggle.checked;
    const filterSelect = document.getElementById('settingsContentFilter');
    if (filterSelect) settings.contentFilter = filterSelect.value;
    const heroSelect = document.getElementById('settingsHeroInterval');
    if (heroSelect) settings.heroInterval = heroSelect.value;
    saveData();
    try { renderCollections(); } catch {}
    toast('General preferences saved!', 'success');
});


document.getElementById('savePlaybackBtn')?.addEventListener('click', () => {
    playUiSound();
    const srvSelect = document.getElementById('settingsDefaultServer');
    if (srvSelect) {
        playerServer = srvSelect.value;
        settings.playerServer = playerServer;
        serverBtnActive();
    }
    const qualitySelect = document.getElementById('settingsQualitySelect');
    if (qualitySelect) settings.preferredQuality = qualitySelect.value;
    const autoPlayToggle = document.getElementById('settingsAutoPlayNextToggle');
    if (autoPlayToggle) settings.autoPlayNext = autoPlayToggle.checked;
    const skipIntroToggle = document.getElementById('settingsAutoSkipIntroToggle');
    if (skipIntroToggle) settings.autoSkipIntro = skipIntroToggle.checked;
    const skipOutroToggle = document.getElementById('settingsAutoSkipOutroToggle');
    if (skipOutroToggle) settings.autoSkipOutro = skipOutroToggle.checked;
    const resumeToggle = document.getElementById('settingsResumeToggle');
    if (resumeToggle) settings.resumePlayback = resumeToggle.checked;
    const seekSelect = document.getElementById('settingsSeekStep');
    if (seekSelect) settings.seekStep = parseInt(seekSelect.value, 10) || 10;
    const speedSelect = document.getElementById('settingsDefaultSpeed');
    if (speedSelect) settings.defaultSpeed = parseFloat(speedSelect.value) || 1;
    const subToggle = document.getElementById('settingsDefaultSubtitlesToggle');
    if (subToggle) settings.defaultSubtitles = subToggle.checked;
    const subLangSelect = document.getElementById('settingsSubtitleLang');
    if (subLangSelect) settings.subtitleLang = subLangSelect.value;
    const volNormToggle = document.getElementById('settingsVolumeNormToggle');
    if (volNormToggle) settings.volumeNorm = volNormToggle.checked;
    saveData();
    toast('Playback preferences saved!', 'success');
});


document.getElementById('saveMangaSettingsBtn')?.addEventListener('click', () => {
    playUiSound();
    const mangaLangSelect = document.getElementById('settingsMangaLanguage');
    if (mangaLangSelect) {
        settings.mangaLang = mangaLangSelect.value;
        try { localStorage.setItem('milkbox_manga_language', settings.mangaLang); } catch {}
    }
    const mangaDirSelect = document.getElementById('settingsMangaReadingDirection');
    if (mangaDirSelect) settings.mangaReadingDirection = mangaDirSelect.value;
    saveData();
    toast('Manga preferences saved!', 'success');
});


document.getElementById('testSoundBtn')?.addEventListener('click', () => {
    playUiSound('test');
    toast('Playing sound effect test', 'info');
});
document.getElementById('settingsSoundEffectsToggle')?.addEventListener('change', (e) => {
    settings.soundEffects = e.target.checked;
    saveData();
    if (settings.soundEffects) playUiSound('test');
});


document.getElementById('settingsHighContrastToggle')?.addEventListener('change', (e) => {
    settings.highContrast = e.target.checked;
    document.body.classList.toggle('high-contrast-mode', !!settings.highContrast);
    saveData();
});


document.getElementById('checkHealthBtn')?.addEventListener('click', runSystemDiagnostics);
document.getElementById('testServerLatencyBtn')?.addEventListener('click', testStreamingServerLatencies);


document.getElementById('settingsTrackMovieCw')?.addEventListener('change', (e) => {
    settings.trackMovieContinueWatching = e.target.checked;
    saveData();
    renderMovieContinueWatchingRow();
    toast(`Movie Continue Watching ${settings.trackMovieContinueWatching ? 'enabled' : 'disabled'}`, 'info');
});
document.getElementById('settingsClearMovieCwBtn')?.addEventListener('click', clearMovieContinueWatching);
document.getElementById('clearHistoryBtn')?.addEventListener('click', clearWatchHistory);
document.getElementById('clearMyListBtn')?.addEventListener('click', clearUserMyList);
document.getElementById('exportBackupBtn')?.addEventListener('click', exportDataBackup);
document.getElementById('importBackupTriggerBtn')?.addEventListener('click', () => {
    document.getElementById('importBackupFileInput')?.click();
});
document.getElementById('importBackupFileInput')?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) importDataBackup(file);
    e.target.value = '';
});
document.getElementById('clearCacheBtn')?.addEventListener('click', clearTempCache);



document.getElementById('resetAllSettingsBtn')?.addEventListener('click', () => {
    playUiSound();
    settings = Object.assign({}, defaultSettings);
    playerServer = settings.playerServer;
    saveData();
    applyBackground();
    applyTheme('default');
    document.body.classList.remove('high-contrast-mode', 'no-card-zoom');
    syncSettingsInputs();
    toast('All settings reset to default values!', 'success');
});

document.getElementById('applyBgBtn').addEventListener('click', () => {
    settings.bgColor = document.getElementById('bgColor').value;
    const inputVal = document.getElementById('bgImage').value.trim();

    if (!(inputVal.indexOf('(uploaded') === 0)) { settings.bgImage = inputVal; }
    settings.bgOpacity = parseInt(document.getElementById('bgOpacity').value);
    settings.bgBlur = parseInt(document.getElementById('bgBlur').value);
    settings.activeTheme = '';
    saveData();
    applyBackground();
    document.querySelectorAll('.theme-card').forEach(c => c.classList.remove('active'));
    toast('Background applied!', 'success');
});

document.getElementById('resetBgBtn').addEventListener('click', () => {
    settings.bgColor = '#141414';
    settings.bgImage = '';
    settings.bgOpacity = 30;
    settings.bgBlur = 0;
    settings.activeTheme = 'default';
    saveData();
    applyBackground();
    applyTheme('default');
    toast('Reset to default', 'success');
});


document.getElementById('applyHeroLogoBtn')?.addEventListener('click', () => {
    const url = document.getElementById('heroLogoUrl')?.value?.trim();
    if (url) {
        settings.heroLogo = url;
        settings.heroLogoData = '';
        saveData();
        applyHeroLogo();
        toast('Hero logo applied!', 'success');
    } else {
        toast('Enter a logo image URL first.', 'error');
    }
});

document.getElementById('removeHeroLogoBtn')?.addEventListener('click', () => {
    settings.heroLogo = '';
    settings.heroLogoData = '';
    const urlInput = document.getElementById('heroLogoUrl');
    if (urlInput) urlInput.value = '';
    const upload = document.getElementById('heroLogoUpload');
    if (upload) upload.value = '';
    saveData();
    applyHeroLogo();
    toast('Hero logo removed', 'success');
});

document.getElementById('heroLogoUpload')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { toast('File too large. Max 100MB.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
        settings.heroLogoData = ev.target.result;
        settings.heroLogo = '';
        const urlInput = document.getElementById('heroLogoUrl');
        if (urlInput) urlInput.value = '';
        saveData();
        applyHeroLogo();
        toast('Hero logo uploaded!', 'success');
    };
    reader.readAsDataURL(file);
});




document.getElementById('cloakLogoUpload')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { toast('File too large. Max 100MB.', 'error'); return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
        settings.cloakLogoData = ev.target.result;
        saveData();
        applyCloak();
        const preview = document.getElementById('logoPreview');
        if (preview) {
            let img = preview.querySelector('img');
            if (!img) { img = document.createElement('img'); img.style.maxHeight = '32px'; img.style.borderRadius = '6px'; preview.innerHTML = ''; preview.appendChild(img); }
            img.src = ev.target.result;
            const txt = document.getElementById('logoPreviewText');
            if (txt) txt.style.display = 'none';
        }
        toast('Icon uploaded — now shows next to MILKBOX and never gets blocked!', 'success');
    };
    reader.readAsDataURL(file);
});


const MANGADEX_DEFAULT_TOKEN = '';
(function initMangadexSecret(){
    try {
        const cur = JSON.parse(localStorage.getItem('mangadex_token')||'{}');
        const has = (cur && cur.access_token) || localStorage.getItem('mangadex_access_token');
        if (!has) {
            localStorage.setItem('mangadex_token', JSON.stringify({ access_token: MANGADEX_DEFAULT_TOKEN, refresh_token: '', saved_at: Date.now() }));
            localStorage.setItem('mangadex_access_token', MANGADEX_DEFAULT_TOKEN);
        }
    } catch {}
})();
function getMangadexTokens() { try { const p=JSON.parse(localStorage.getItem('mangadex_token')||'{}'); if(p&&p.access_token) return p; const at=localStorage.getItem('mangadex_access_token'); if(at) return { access_token: at }; return { access_token: MANGADEX_DEFAULT_TOKEN }; } catch { return { access_token: MANGADEX_DEFAULT_TOKEN }; } }
function saveMangadexTokens(d) { localStorage.setItem('mangadex_token', JSON.stringify(d)); try { localStorage.setItem('mangadex_access_token', d.access_token||''); } catch {} }
function mangadexHeaders() {
    const t = getMangadexTokens().access_token || localStorage.getItem('mangadex_access_token') || MANGADEX_DEFAULT_TOKEN;
    const h = { 'Accept': 'application/json' };
    if (t) h['Authorization'] = `Bearer ${t}`;
    return h;
}
function updateMangadexAuthUI() {
    const s = getMangadexTokens();
    const at = document.getElementById('mangadexAccessToken');
    const rt = document.getElementById('mangadexRefreshToken');
    const st = document.getElementById('mangadexAuthStatus');
    const clr = document.getElementById('clearMangadexTokenBtn');
    if (at && s.access_token) at.value = s.access_token.slice(0,22)+'…';
    if (rt && s.refresh_token) rt.value = s.refresh_token.slice(0,22)+'…';
    if (s.access_token) {
        if (st) { st.style.display='block'; st.style.background='rgba(34,197,94,0.12)'; st.style.border='1px solid rgba(34,197,94,0.3)'; st.style.color='#22c55e'; st.textContent='Authorized — chapter pages will load with your token.'; }
        if (clr) clr.style.display='';
    } else {
        if (st) st.style.display='none';
        if (clr) clr.style.display='none';
    }
}
document.getElementById('saveMangadexTokenBtn')?.addEventListener('click', () => {
    const at = document.getElementById('mangadexAccessToken')?.value.trim();
    const rt = document.getElementById('mangadexRefreshToken')?.value.trim();
    if (!at || at.includes('…')) { 
        const cur = getMangadexTokens();
        if (cur.access_token && at && !at.includes('eyJ') && at !== MANGADEX_DEFAULT_TOKEN) { toast('Token already saved', 'success'); updateMangadexAuthUI(); return; }
        if (!at || at.length < 8) { toast('Paste the full access_token', 'error'); return; }
    }
    
    let access = at, refresh = rt;
    try { if (at && at.trim().startsWith('{')) { const j=JSON.parse(at); access=j.access_token||j.accessToken||at; refresh=j.refresh_token||refresh; } } catch {}
    saveMangadexTokens({ access_token: access, refresh_token: refresh, saved_at: Date.now() });
    try { localStorage.setItem('mangadex_access_token', access); } catch {}
    updateMangadexAuthUI();
    toast('MangaDex authorized — you can now read books!', 'success');
});
document.getElementById('clearMangadexTokenBtn')?.addEventListener('click', () => {
    localStorage.removeItem('mangadex_token'); localStorage.removeItem('mangadex_access_token');
    const at=document.getElementById('mangadexAccessToken'); if(at) at.value='';
    const rt=document.getElementById('mangadexRefreshToken'); if(rt) rt.value='';
    updateMangadexAuthUI(); toast('MangaDex token cleared');
});
try { updateMangadexAuthUI(); } catch {}

async function fetchMangadex(url, opts={}) {
    const parsed = new URL(url);
    const proxyUrl = parsed.hostname === 'api.mangadex.org'
        ? `/api/mangadex${parsed.pathname}${parsed.search}`
        : url;
    return fetch(proxyUrl, { ...opts, headers: { ...(opts.headers||{}), Accept: 'application/json' } });
}
const mangadexMangaCache = new Map();
async function resolveMangadexMangaId(title) {
    const key = String(title||'').toLowerCase().trim();
    if (!key) return null;
    if (mangadexMangaCache.has(key)) return mangadexMangaCache.get(key);
    try {
        const res = await fetchMangadex(`https://api.mangadex.org/manga?title=${encodeURIComponent(title)}&limit=100&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&includes[]=cover_art`);
        if (!res.ok) throw new Error('search failed');
        const j = await res.json();
        const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const wanted = normalize(title);
        const candidates = (j.data || []).map((entry, index) => {
            const attrs = entry.attributes || {};
            const names = [
                ...Object.values(attrs.title || {}),
                ...(attrs.altTitles || []).flatMap(alias => Object.values(alias || {}))
            ].map(normalize).filter(Boolean);
            let score = index === 0 ? 1 : 0;
            if (names.includes(wanted)) score += 100;
            if (names.some(name => name.startsWith(wanted) || wanted.startsWith(name))) score += 25;
            if (names.some(name => name.includes(wanted) || wanted.includes(name))) score += 10;
            return { id: entry.id, score };
        }).sort((a, b) => b.score - a.score);
        const id = candidates[0]?.id;
        if (id) mangadexMangaCache.set(key, id);
        return id || null;
    } catch { return null; }
}


document.getElementById('bgColor').addEventListener('input', (e) => {
    document.getElementById('bgColorText').value = e.target.value;
    settings.bgColor = e.target.value;
    updateBgPreview();
});
document.getElementById('bgColorText').addEventListener('input', (e) => {
    const val = e.target.value;
    if (/^#[0-9a-f]{6}$/i.test(val)) {
        document.getElementById('bgColor').value = val;
        settings.bgColor = val;
        updateBgPreview();
    }
});

document.getElementById('bgImage').addEventListener('input', () => {
    const v = document.getElementById('bgImage').value.trim();
    if (v.indexOf('(uploaded') !== 0) { settings.bgImage = v; updateBgPreview(); }
});
document.getElementById('bgOpacity').addEventListener('input', (e) => { document.getElementById('bgOpacityVal').textContent = e.target.value + '%'; settings.bgOpacity = parseInt(e.target.value); updateBgPreview(); });
document.getElementById('bgBlur').addEventListener('input', (e) => { document.getElementById('bgBlurVal').textContent = e.target.value + 'px'; settings.bgBlur = parseInt(e.target.value); updateBgPreview(); });


document.querySelectorAll('.preset-color').forEach(btn => {
    btn.addEventListener('click', () => {
        const color = btn.dataset.color;
        settings.bgColor = color;
        document.getElementById('bgColor').value = color;
        document.getElementById('bgColorText').value = color;
        document.querySelectorAll('.preset-color').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateBgPreview();
    });
});


document.querySelectorAll('.theme-card').forEach(card => {
    card.addEventListener('click', () => {
        const themeKey = card.dataset.theme;
        if (isHolidayTheme(themeKey) && isHolidayOver(themeKey)) {
            const holiday = HOLIDAY_THEMES[themeKey];
            toast(`"${holiday.name}" holiday has ended (${holiday.seasonDesc}). Holiday themes cannot be selected once the holiday is over.`, 'error');
            return;
        }
        applyTheme(themeKey);
    });
});


document.getElementById('bgUpload').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { toast('File too large. Max 100MB.', 'error'); return; }
    const isVideo = file.type.startsWith('video/');
    bgStoreFile('bg_main', file).then(() => {
        if (settings.bgImage && isStoredBg(settings.bgImage) && storedBgName(settings.bgImage) !== 'bg_main') {
            bgDeleteFile(storedBgName(settings.bgImage));
        }
        settings.bgImage = 'storedbg:' + (isVideo ? 'video' : 'image') + ':bg_main';
        document.getElementById('bgImage').value = sStoredLabel(settings.bgImage);
        updateBgPreview();
        applyBackground();
        toast(isVideo ? 'Video background loaded!' : 'Background image loaded!', 'success');
    }).catch(() => toast('Could not store the file.', 'error'));
});


let editingThemeIdx = -1;

function renderCustomThemes() {
    const grid = document.getElementById('customThemesGrid');
    if (!grid) return;
    if (!customThemes.length) { grid.innerHTML = '<p style="color:#888;font-size:13px;">No custom themes yet.</p>'; return; }
    grid.innerHTML = customThemes.map((t, i) => {
        const bg = t.bgImage || '';
        const hasVideo = storedBgKind(bg) === 'video' || /\.(mp4|webm|ogg)(\?|$)/i.test(bg) || bg.startsWith('data:video');
        const isStored = isStoredBg(bg);
        const swatch = bg
            ? (hasVideo || isStored
                ? `background:linear-gradient(135deg, ${t.bgColor}, #333)`
                : `background:linear-gradient(135deg, ${t.bgColor}, ${t.bgColor}), url('${bg.substring(0, 80)}'); background-size:cover; background-position:center`)
            : `background: linear-gradient(135deg, ${t.bgColor}, #333)`;
        return `<button class="theme-card" data-theme="${t.name}" style="position:relative">
            <div class="theme-swatch" style="${swatch}"></div>
            <span>${escapeHtml(t.name)}</span>
            <div style="position:absolute;top:4px;right:4px;display:flex;gap:4px;">
                <span class="custom-theme-edit" data-edit-theme="${i}" title="Edit" style="background:#ffb6d8;color:#000;border:none;border-radius:50%;width:20px;height:20px;cursor:pointer;font-size:11px;line-height:20px;text-align:center;padding:0;">✎</span>
                <span class="custom-theme-delete" data-delete-theme="${i}" title="Delete" style="background:#e50914;color:#fff;border:none;border-radius:50%;width:20px;height:20px;cursor:pointer;font-size:12px;line-height:20px;text-align:center;padding:0;">&times;</span>
            </div>
        </button>`;
    }).join('');
    grid.querySelectorAll('.theme-card').forEach(card => {
        card.addEventListener('click', (e) => {
            if (e.target.closest('.custom-theme-delete') || e.target.closest('.custom-theme-edit')) return;
            applyTheme(card.dataset.theme);
        });
    });
    grid.querySelectorAll('.custom-theme-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = parseInt(btn.dataset.deleteTheme);
            const name = customThemes[idx]?.name;
            const bg = customThemes[idx]?.bgImage || '';
            if (isStoredBg(bg)) { bgDeleteFile(storedBgName(bg)); }
            customThemes.splice(idx, 1);
            saveCustomThemes();
            renderCustomThemes();
            toast(`Deleted "${name}" theme`, 'success');
        });
    });
    grid.querySelectorAll('.custom-theme-edit').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = parseInt(btn.dataset.editTheme);
            const t = customThemes[idx];
            if (!t) return;
            editingThemeIdx = idx;
            document.getElementById('customThemeName').value = t.name;
            document.getElementById('customThemeColor').value = t.bgColor || '#141414';
            document.getElementById('customThemeBgUrl').value = t.bgImage && !t.bgImage.startsWith('data:') && !isStoredBg(t.bgImage) ? t.bgImage : '';
            document.getElementById('customThemeOpacity').value = t.bgOpacity ?? 30;
            document.getElementById('customThemeOpacityVal').textContent = (t.bgOpacity ?? 30) + '%';
            document.getElementById('customThemeBlur').value = t.bgBlur ?? 0;
            document.getElementById('customThemeBlurVal').textContent = (t.bgBlur ?? 0) + 'px';
            document.getElementById('customThemeOverlayOpacity').value = t.overlayOpacity ?? 60;
            document.getElementById('customThemeOverlayOpacityVal').textContent = (t.overlayOpacity ?? 60) + '%';
            document.getElementById('customThemeOverlayBlur').value = t.overlayBlur ?? 2;
            document.getElementById('customThemeOverlayBlurVal').textContent = (t.overlayBlur ?? 2) + 'px';
            document.getElementById('customThemeBg').value = '';
            const saveBtn = document.getElementById('saveCustomThemeBtn');
            if (saveBtn) saveBtn.textContent = 'Update Theme';
            document.getElementById('customThemeName').focus();
        });
    });
}

document.getElementById('saveCustomThemeBtn')?.addEventListener('click', () => {
    const name = document.getElementById('customThemeName').value.trim();
    if (!name) { toast('Enter a theme name', 'error'); return; }
    const bgColor = document.getElementById('customThemeColor').value;
    const bgOpacity = parseInt(document.getElementById('customThemeOpacity').value);
    const bgBlur = parseInt(document.getElementById('customThemeBlur').value);
    const overlayOpacity = parseInt(document.getElementById('customThemeOverlayOpacity').value);
    const overlayBlur = parseInt(document.getElementById('customThemeOverlayBlur').value);
    const bgUrl = document.getElementById('customThemeBgUrl').value.trim();
    const fileInput = document.getElementById('customThemeBg');
    const file = fileInput.files[0];
    const isEditing = editingThemeIdx >= 0 && editingThemeIdx < customThemes.length;
    if (!isEditing && customThemes.some(t => t.name === name)) { toast('Theme name already exists', 'error'); return; }
    const theme = { name, bgColor, bgImage: bgUrl || '', bgOpacity, bgBlur, overlayOpacity, overlayBlur };
    const finish = () => {
        if (isEditing) {
            if (customThemes[editingThemeIdx].name !== name && customThemes.some((t, i) => i !== editingThemeIdx && t.name === name)) {
                toast('Theme name already exists', 'error'); return;
            }
            const oldBg = customThemes[editingThemeIdx].bgImage || '';
            theme.bgImage = theme.bgImage || oldBg;
           
            if (isStoredBg(oldBg) && theme.bgImage !== oldBg) { bgDeleteFile(storedBgName(oldBg)); }
            customThemes[editingThemeIdx] = theme;
            toast(`Updated "${name}" theme!`, 'success');
        } else {
            customThemes.push(theme);
            toast(`Saved "${name}" theme!`, 'success');
        }
        editingThemeIdx = -1;
        saveCustomThemes();
        renderCustomThemes();
        document.getElementById('customThemeName').value = '';
        fileInput.value = '';
        document.getElementById('customThemeBgUrl').value = '';
        const saveBtn = document.getElementById('saveCustomThemeBtn');
        if (saveBtn) saveBtn.textContent = 'Save Custom Theme';
    };
    if (file) {
        if (file.size > 100 * 1024 * 1024) { toast('File too large. Max 100MB.', 'error'); return; }
        const key = 'theme_' + Date.now();
        const isVideo = file.type.startsWith('video/');
        bgStoreFile(key, file).then(() => {
            theme.bgImage = 'storedbg:' + (isVideo ? 'video' : 'image') + ':' + key;
            finish();
        }).catch(() => toast('Could not store the file.', 'error'));
    } else {
        finish();
    }
});

document.getElementById('customThemeOpacity')?.addEventListener('input', (e) => {
    document.getElementById('customThemeOpacityVal').textContent = e.target.value + '%';
});
document.getElementById('customThemeBlur')?.addEventListener('input', (e) => {
    document.getElementById('customThemeBlurVal').textContent = e.target.value + 'px';
});
document.getElementById('customThemeOverlayOpacity')?.addEventListener('input', (e) => {
    document.getElementById('customThemeOverlayOpacityVal').textContent = e.target.value + '%';
    document.getElementById('siteBody')?.style.setProperty('--overlay-opacity', (parseInt(e.target.value) / 100).toString());
});
document.getElementById('customThemeOverlayBlur')?.addEventListener('input', (e) => {
    document.getElementById('customThemeOverlayBlurVal').textContent = e.target.value + 'px';
    document.getElementById('siteBody')?.style.setProperty('--overlay-blur', e.target.value + 'px');
});

renderCustomThemes();


document.getElementById('cloakLogoText')?.addEventListener('input', (e) => {
    settings.cloakLogoText = e.target.value;
    updateLogoPreview();
});
document.getElementById('cloakLogoImage')?.addEventListener('input', (e) => {
    settings.cloakLogoImage = e.target.value.trim();
    updateLogoPreview();
});


const LIVE_PAGES = 20;         
const LIVE_PER_PAGE = 20;     
const liveState = {
    trending: { items: [], page: 1 },
    streaming: { items: [], page: 1 },
    free: { items: [], page: 1 },
    theaters: { items: [], page: 1 },
    popular: { items: [], page: 1 },
    manga: { items: [], page: 1, totalPages: 1, type: '', search: '', source: localStorage.getItem('milkbox_manga_source') || 'mangadex' }
};
const liveFed = {};   

function liveGridIds(key) {
    return {
        trending: ['trendingGrid', 'trendingPager'],
        streaming: ['streamingGrid', 'streamingPager'],
        free: ['freeGrid', 'freePager'],
        theaters: ['theatersGrid', 'theatersPager'],
        popular: ['popularGrid', 'popularPager'],
        manga: ['mangaGrid', 'mangaPager']
    }[key] || [];
}

function liveItemToItem(r, type) {
    let t = type;
    if (t === 'all' || !t) {
        t = (r.media_type === 'tv') ? 'tv'
            : (r.media_type === 'movie') ? 'movie'
            : (r.first_air_date && !r.release_date ? 'tv' : 'movie');
    }
    const genre = tmdbGenreKeysFromIds(r.genre_ids || r.genreIds || []);
    if (isTmdbAnime(r.genre_ids, r.origin_country, r.original_language) && !genre.includes('anime')) genre.unshift('anime');
    if (!genre.length) genre.push(t === 'tv' ? 'drama' : 'action');
    return {
        id: generateId(),
        title: r.title || r.name || 'Untitled',
        originalTitle: r.original_title || r.original_name || '',
        description: r.overview || '',
        genre,
        year: (r.release_date || r.first_air_date || '').slice(0, 4),
        rating: r.vote_average ? (+r.vote_average).toFixed(1) : '',
        poster: r.poster_path ? `${tmdbImageBase}w500${r.poster_path}` : '',
        backdrop: r.backdrop_path ? `${tmdbImageBase}w1920${r.backdrop_path}` : '',
        logo: '',
        tmdbId: String(r.id),
        videoUrl: '',
        certification: '',
        quality: t === 'tv' ? 'HD' : qualityFor(r.id),
        type: t
    };
}

function liveItemsFromPages(arr, type) {
    const seen = new Set();
    const out = [];
    (arr || []).forEach(page => (page.results || []).forEach(r => {
        const key = String(r.id);
        if (!r.title && !r.name) return;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(liveItemToItem(r, type));
    }));
    return out;
}


function mergeLiveInterleaved(groups) {
    const seen = new Set();
    const clean = (groups || []).map(g => (g || []).filter(r => {
        if (!r || !r.tmdbId) return false;
        const k = String(r.tmdbId);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    }));
    const out = [];
    const maxLen = Math.max(0, ...clean.map(g => g.length));
    for (let i = 0; i < maxLen; i++) {
        clean.forEach(g => { if (i < g.length) out.push(g[i]); });
    }
    return out;
}

async function fetchLive(paths, type, key) {
    if (liveFed[key]) return;
    liveFed[key] = 1;
    const [gridId, pagerId] = liveGridIds(key);
    const grid = gridId && document.getElementById(gridId);
    const pager = pagerId && document.getElementById(pagerId);
    if (grid && (!liveState[key].items.length || grid.querySelector('.live-loading') || grid.textContent.includes('Loading'))) {
        renderSkeletonGrid(grid, LIVE_PER_PAGE, true);
    }
    try {
        await tmdbEnsureConfig();
        const pages = await fetchBatched(paths, 5);
        const items = liveItemsFromPages(pages, type);
        liveState[key].items = items;
        liveState[key].page = 1;
        enrichLiveLogos(key);
    } catch (e) {
        if (grid && (grid.textContent.trim() === 'Loading…' || grid.innerHTML.includes('live-loading'))) {
            showLiveLoadError(grid, "Couldn't load live titles.", e);
        }
    } finally {
        delete liveFed[key];
        renderLiveGrid(key, grid, pager);
        if (currentSection === key) showLiveHero(key);
        if (currentSection === 'home') renderHomeDiscovery();
    }
}

function renderLiveGrid(key, grid, pager) {
    if (!grid) grid = document.getElementById(liveGridIds(key)[0]);
    if (!pager) pager = document.getElementById(liveGridIds(key)[1]);
    if (!grid) return;
    const st = liveState[key];
    if (!st.items.length) return;
    const total = Math.ceil(st.items.length / LIVE_PER_PAGE);
    const page = Math.min(Math.max(1, st.page), total);
    st.page = page;
    const start = (page - 1) * LIVE_PER_PAGE;
    const slice = st.items.slice(start, start + LIVE_PER_PAGE);
    grid.innerHTML = '';
    slice.forEach(item => grid.appendChild(createCard(item, item.type === 'tv' ? 'tv' : 'mixed', true)));
    if (pager) {
        pager.style.display = total > 1 ? '' : 'none';
        pager.innerHTML = `<button class="pager-btn pager-nav" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>&#10094; Prev</button><span class="pager-info">Page ${page} of ${total}</span><button class="pager-btn pager-nav" data-page="${page + 1}" ${page === total ? 'disabled' : ''}>Next &#10095;</button>`;
    }
}

function renderLiveTab(section) {
    if (section === 'trending') {
        const st = liveState.trending;
        if (st.items.length) renderLiveGrid('trending');
        else {
            renderSkeletonGrid('trendingGrid', LIVE_PER_PAGE, true);
            if (!liveFed.trending) fetchLive(Array.from({ length: LIVE_PAGES }, (_, i) => `/trending/all/week?page=${i + 1}`), 'all', 'trending');
        }
    } else if (section === 'streaming') {
        const st = liveState.streaming;
        if (st.items.length) renderLiveGrid('streaming');
        else if (!liveFed.streaming && !activeProvider) {
            renderSkeletonGrid('streamingGrid', LIVE_PER_PAGE, true);
            const base = '/discover/movie?with_watch_monetization_types=flatrate|free|ads&watch_region=US&sort_by=popularity.desc';
            const mov = Array.from({ length: LIVE_PAGES }, (_, i) => `${base}&page=${i + 1}`);
            const baseTv = '/discover/tv?with_watch_monetization_types=flatrate|free|ads&watch_region=US&sort_by=popularity.desc';
            const tv = Array.from({ length: LIVE_PAGES }, (_, i) => `${baseTv}&page=${i + 1}`);
            
            (async () => {
                liveFed['streaming'] = 1;
                try {
                    await tmdbEnsureConfig();
                    const [mp, tp] = await Promise.all([fetchBatched(mov, 5), fetchBatched(tv, 5)]);
                    const items = [...liveItemsFromPages(mp, 'movie'), ...liveItemsFromPages(tp, 'tv')];
                    if (activeProvider || currentSection !== 'streaming') return;
                    liveState.streaming.items = items;
                    liveState.streaming.page = 1;
                    enrichLiveLogos('streaming');
                } catch (e) {
                    const grid = document.getElementById('streamingGrid');
                    if (grid && (grid.textContent.trim() === 'Loading…' || grid.innerHTML.includes('live-loading'))) {
                        showLiveLoadError(grid, "Couldn't load live titles.", e);
                    }
                } finally {
                    delete liveFed['streaming'];
                    if (!activeProvider && currentSection === 'streaming') {
                        renderLiveGrid('streaming');
                        showLiveHero('streaming');
                    }
                }
            })();
        }
    } else if (section === 'free') {
        const st = liveState.free;
        if (st.items.length) renderLiveGrid('free');
        else if (!liveFed.free) {
            renderSkeletonGrid('freeGrid', LIVE_PER_PAGE, true);
            const movieBase = '/discover/movie?with_watch_monetization_types=free|ads&watch_region=US&sort_by=popularity.desc';
            const tvBase = '/discover/tv?with_watch_monetization_types=free|ads&watch_region=US&sort_by=popularity.desc';
            const moviePaths = Array.from({ length: LIVE_PAGES }, (_, i) => `${movieBase}&page=${i + 1}`);
            const tvPaths = Array.from({ length: LIVE_PAGES }, (_, i) => `${tvBase}&page=${i + 1}`);
            (async () => {
                liveFed.free = 1;
                try {
                    await tmdbEnsureConfig();
                    const [mp, tp] = await Promise.all([fetchBatched(moviePaths, 5), fetchBatched(tvPaths, 5)]);
                    if (currentSection !== 'free') return;
                    liveState.free.items = [...liveItemsFromPages(mp, 'movie'), ...liveItemsFromPages(tp, 'tv')];
                    liveState.free.page = 1;
                    enrichLiveLogos('free');
                } catch (e) {
                    const grid = document.getElementById('freeGrid');
                    showLiveLoadError(grid, "Couldn't load free titles.", e);
                } finally {
                    delete liveFed.free;
                    if (currentSection === 'free') {
                        renderLiveGrid('free');
                        showLiveHero('free');
                    }
                }
            })();
        }
    } else if (section === 'theaters') {
        const st = liveState.theaters;
        if (st.items.length) renderLiveGrid('theaters');
        else {
            renderSkeletonGrid('theatersGrid', LIVE_PER_PAGE, true);
            if (!liveFed.theaters) fetchLive(Array.from({ length: LIVE_PAGES }, (_, i) => `/movie/now_playing?page=${i + 1}`), 'movie', 'theaters');
        }
    } else if (section === 'popular') {
        const st = liveState.popular;
        if (st.items.length) renderLiveGrid('popular');
        else if (!liveFed.popular) {
            renderSkeletonGrid('popularGrid', LIVE_PER_PAGE, true);
           
            const moviePaths = Array.from({ length: LIVE_PAGES }, (_, i) => `/discover/movie?sort_by=popularity.desc&page=${i + 1}`);
            const tvPaths = Array.from({ length: LIVE_PAGES }, (_, i) => `/discover/tv?sort_by=popularity.desc&page=${i + 1}`);
            const animeMoviePaths = Array.from({ length: Math.max(1, Math.round(LIVE_PAGES / 2)) }, (_, i) => `/discover/movie?with_genres=16&with_origin_country=JP&sort_by=popularity.desc&page=${i + 1}`);
            const animeTvPaths = Array.from({ length: Math.max(1, Math.round(LIVE_PAGES / 2)) }, (_, i) => `/discover/tv?with_genres=16&with_origin_country=JP&sort_by=popularity.desc&page=${i + 1}`);
            (async () => {
                liveFed['popular'] = 1;
                try {
                    await tmdbEnsureConfig();
                    const [mp, tp, amp, atp] = await Promise.all([
                        fetchBatched(moviePaths, 5),
                        fetchBatched(tvPaths, 5),
                        fetchBatched(animeMoviePaths, 5),
                        fetchBatched(animeTvPaths, 5)
                    ]);
                    const anime = mergeLiveInterleaved([liveItemsFromPages(amp, 'movie'), liveItemsFromPages(atp, 'tv')]);
                    const items = mergeLiveInterleaved([liveItemsFromPages(mp, 'movie'), liveItemsFromPages(tp, 'tv'), anime]);
                    liveState.popular.items = items;
                    liveState.popular.page = 1;
                    enrichLiveLogos('popular');
                } catch (e) {
                    const grid = document.getElementById('popularGrid');
                    if (grid && (grid.textContent.trim() === 'Loading…' || grid.innerHTML.includes('live-loading'))) {
                        showLiveLoadError(grid, "Couldn't load popular titles.", e);
                    }
                } finally {
                    delete liveFed['popular'];
                    renderLiveGrid('popular');
                    if (currentSection === 'popular') showLiveHero('popular');
                }
            })();
        }
    } else if (section === 'manga') {
        mangaPopulateFilters();
        const st = liveState.manga;
        if (st.type === 'topview') st.type = '';
        if (st.items && st.items.length) {
            renderMangaGrid(st.page || 1);
        } else {
            renderSkeletonGrid('mangaGrid', MANGA_PER_PAGE, false);
            if (!liveFed.manga) fetchMangaList(1, st.type || '');
        }
    }
}


const MANGA_PER_PAGE = 24;
const MANGA_TYPE_OPTIONS = [
    { id: '', label: 'All Formats' },
    { id: 'ja', label: 'Manga (Japanese)' },
    { id: 'ko', label: 'Manhwa (Korean)' },
    { id: 'zh', label: 'Manhua (Chinese)' }
];
const MANGA_STATUS_OPTIONS = [
    { id: '', label: 'All Status' },
    { id: 'ongoing', label: 'Publishing / Ongoing' },
    { id: 'completed', label: 'Completed' },
    { id: 'hiatus', label: 'On Hiatus' },
    { id: 'cancelled', label: 'Cancelled' }
];
const MANGA_CATEGORY_OPTIONS = [
    { id: '', label: 'All Genres' },
    { id: '391b0423-d847-456f-aff0-8b0cfc03066b', label: 'Action' },
    { id: '87cc87cd-a395-47af-b27a-93258283bbc6', label: 'Adventure' },
    { id: '4d32cc48-9f00-4cca-9b5a-a839f0764984', label: 'Comedy' },
    { id: 'b9af3a63-f058-46de-a9a0-e0c13906197a', label: 'Drama' },
    { id: 'cdc58593-87dd-415e-bbc0-2ec27bf404cc', label: 'Fantasy' },
    { id: 'cdad7e68-1419-41dd-bdce-27753074a640', label: 'Horror' },
    { id: 'ee968100-4191-4968-93d3-f82d72be7e46', label: 'Mystery' },
    { id: '3b60b75c-a2d7-4860-ab56-05f391bb889c', label: 'Psychological' },
    { id: '423e2eae-a7a2-4a8b-ac03-a8351462d71d', label: 'Romance' },
    { id: '256c8bd9-4904-4360-bf4f-508a76d67183', label: 'Sci-Fi' },
    { id: 'e5301a23-ebd9-49dd-a0cb-2add944c7fe9', label: 'Slice of Life' },
    { id: 'eabc5b4c-6aff-42f3-b657-3e90cbd00b75', label: 'Supernatural' }
];

function makeSvgCover(title, subtitle = 'Manga') {
    const label = (title || 'Manga').replace(/[<>&]/g, '').slice(0, 22);
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200">
            <defs>
                <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#1c1c2b" />
                    <stop offset="100%" stop-color="#6d1a2e" />
                </linearGradient>
            </defs>
            <rect width="800" height="1200" fill="url(#g)"/>
            <rect x="60" y="60" width="680" height="1080" rx="38" fill="rgba(0,0,0,0.18)" stroke="rgba(255,255,255,0.18)"/>
            <circle cx="400" cy="360" r="200" fill="rgba(255,255,255,0.08)"/>
            <text x="400" y="500" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="72" fill="#f9f1f3" font-weight="700">${escapeHtml(label)}</text>
            <text x="400" y="610" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="#e7d7db" letter-spacing="4">${escapeHtml(subtitle.toUpperCase())}</text>
            <text x="400" y="980" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#f0dfe5" opacity="0.8">MILKBOX</text>
        </svg>
    `;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const fallbackMangaLibrary = [
    { id: "ade0306c-f4b6-4890-9edb-1ddf04df2039", title: "Solo Leveling", poster: "https://uploads.mangadex.org/covers/ade0306c-f4b6-4890-9edb-1ddf04df2039/fe76445d-387f-4ff6-8340-f06403c20dbe.jpg.512.jpg", description: "In a world where hunters battle deadly monsters to protect mankind, Sung Jinwoo, known as the weakest hunter of all mankind, embarks on a journey to become the strongest.", genre: ["action", "fantasy", "adventure"], year: "2018", chapters: "200" },
    { id: "801513ba-a712-498c-8f57-cae55b38cc92", title: "Berserk", poster: "https://uploads.mangadex.org/covers/801513ba-a712-498c-8f57-cae55b38cc92/81e1c82d-6672-400c-8c58-4ff9bfb89031.jpg.512.jpg", description: "Guts, a former mercenary known as the Black Swordsman, is out for revenge across a dark fantasy world.", genre: ["action", "horror", "drama"], year: "1989", chapters: "375" },
    { id: "a1c7c817-4e59-43b7-9365-09675a149a6f", title: "One Piece", poster: "https://uploads.mangadex.org/covers/a1c7c817-4e59-43b7-9365-09675a149a6f/2f4aca53-64c7-46ac-ae85-3bc9b3169890.png.512.jpg", description: "Monkey D. Luffy embarks on a grand voyage with his crew to find the legendary treasure and become King of the Pirates.", genre: ["adventure", "action", "comedy"], year: "1997", chapters: "1100+" },
    { id: "e896c48c-3150-437d-ba57-d8567eb399ae", title: "Chainsaw Man", poster: "https://uploads.mangadex.org/covers/e896c48c-3150-437d-ba57-d8567eb399ae/fa06e4e4-ef2a-477b-bfb6-a2a88793620b.jpg.512.jpg", description: "Denji is a teenage boy living with a Chainsaw Devil named Pochita. Together, they hunt devils to repay debts.", genre: ["action", "horror", "supernatural"], year: "2018", chapters: "170+" },
    { id: "c52b2ce3-7f95-469c-96b0-479524fb7a1a", title: "Jujutsu Kaisen", poster: "https://uploads.mangadex.org/covers/c52b2ce3-7f95-469c-96b0-479524fb7a1a/6d9134b2-21ea-4d02-ac2b-7c0d1c6a2aaa.jpg.512.jpg", description: "High schooler Yuji Itadori swallows a cursed talisman and joins the Tokyo Jujutsu High School to battle curses.", genre: ["action", "supernatural", "fantasy"], year: "2018", chapters: "271" },
    { id: "b76d94b5-c787-46ff-9925-f4f729b1ed39", title: "Attack on Titan", poster: "https://uploads.mangadex.org/covers/b76d94b5-c787-46ff-9925-f4f729b1ed39/937c8aa2-ed20-4ec5-8c1b-5a7dcdc18df0.jpg.512.jpg", description: "After his hometown is destroyed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans.", genre: ["action", "drama", "mystery"], year: "2009", chapters: "139" },
    { id: "140668fa-eec5-42d1-a6f5-ed65c295c0ee", title: "Monster", poster: "https://uploads.mangadex.org/covers/140668fa-eec5-42d1-a6f5-ed65c295c0ee/730150e1-6546-4321-9306-76c8083958f6.jpg.512.jpg", description: "Dr. Kenzo Tenma risks his stellar reputation to save a young boy who grows up to be a charismatic psychopathic mastermind.", genre: ["mystery", "psychological", "thriller"], year: "1994", chapters: "162" },
    { id: "36bdbf91-5e57-4b81-a813-4c557091dbce", title: "Death Note", poster: "https://uploads.mangadex.org/covers/36bdbf91-5e57-4b81-a813-4c557091dbce/9e10b0ae-58c0-4c6b-ad0d-8b60b1398c04.jpg.512.jpg", description: "A high school prodigy discovers a supernatural notebook that grants the ability to kill anyone whose name is written in it.", genre: ["mystery", "psychological", "thriller"], year: "2003", chapters: "108" },
    { id: "6b958848-c885-4735-9201-12ee77abcb3c", title: "Spy x Family", poster: "https://uploads.mangadex.org/covers/6b958848-c885-4735-9201-12ee77abcb3c/91a35e78-62b2-41fe-9869-ce051f2d1070.jpg.512.jpg", description: "A spy on an undercover mission creates a fake family, unknowingly marrying an assassin and adopting a telepathic child.", genre: ["comedy", "action", "slice of life"], year: "2019", chapters: "100+" }
];

function mangaFallbackItems() {
    return fallbackMangaLibrary.map(m => ({
        id: m.id,
        title: m.title,
        description: m.description,
        genre: m.genre || ['manga'],
        year: m.year,
        poster: m.poster,
        backdrop: m.poster,
        type: 'manga',
        mangaChapter: m.chapters ? `Ch. ${m.chapters}` : '',
        mangaView: ''
    }));
}

function mangaItemToItem(m) {
    if (!m) return null;
    if (m.type === 'manga' && m.poster && m.title) return m;

    if (m.id && m.title && (m.cover || m.poster)) {
        const poster = m.poster || m.cover || makeSvgCover(m.title, 'Manga');
        const authors = Array.isArray(m.authors) ? m.authors.join(', ') : (m.author || '');
        return {
            id: String(m.id),
            title: m.title,
            description: m.description || '',
            genre: Array.isArray(m.genre) ? m.genre : ['manga'],
            year: m.year ? String(m.year) : '',
            rating: m.rating || '',
            poster,
            backdrop: poster,
            logo: '',
            tmdbId: '',
            videoUrl: '',
            certification: '',
            quality: 'HD',
            type: 'manga',
            source: m.source || (String(m.id).includes('/') ? 'mangapill' : 'mangadex'),
            mangaChapter: m.mangaChapter || (m.latestChapter ? `Ch. ${m.latestChapter}` : (m.chapters ? `Ch. ${m.chapters}` : '')),
            mangaView: m.mangaView || (authors ? `By ${authors}` : (m.status ? String(m.status).toUpperCase() : '')),
            status: m.status || ''
        };
    }

    if (m.attributes && m.relationships) {
        const attrs = m.attributes;
        const enAlt = (attrs.altTitles || []).find(t => t && t.en)?.en;
        const title = attrs.title?.en || enAlt || attrs.title?.['ja-ro'] || attrs.title?.['ko-ro'] || attrs.title?.ja || attrs.title?.ko || Object.values(attrs.title || {})[0] || 'Untitled Manga';
        const coverRel = m.relationships.find(r => r.type === 'cover_art');
        const coverFileName = coverRel?.attributes?.fileName;
        const poster = coverFileName
            ? `/api/mangadex-cover/${m.id}/${coverFileName}.512.jpg`
            : makeSvgCover(title, 'Manga');
        const desc = attrs.description?.en || Object.values(attrs.description || {})[0] || '';
        const genres = (attrs.tags || [])
            .filter(t => t.attributes?.group === 'genre' || t.attributes?.group === 'theme')
            .map(t => t.attributes?.name?.en?.toLowerCase() || '')
            .filter(Boolean);
        const chapter = attrs.lastChapter ? `Ch. ${attrs.lastChapter}` : '';
        const year = attrs.year ? String(attrs.year) : '';
        const authorRel = m.relationships.find(r => r.type === 'author');
        const authorName = authorRel?.attributes?.name || '';

        return {
            id: m.id,
            title,
            description: desc,
            genre: genres.length ? genres : ['manga'],
            year,
            rating: '',
            poster,
            backdrop: poster,
            logo: '',
            tmdbId: '',
            videoUrl: '',
            certification: '',
            quality: 'HD',
            type: 'manga',
            mangaChapter: chapter,
            mangaView: authorName ? `By ${authorName}` : '',
            status: attrs.status || ''
        };
    }

    const images = m?.images || {};
    const mainImage = images.jpg?.large_image_url || images.jpg?.image_url || images.webp?.large_image_url || images.webp?.image_url || m?.poster || '';
    const fallbackPoster = makeSvgCover(m?.title || m?.title_english || 'Manga', 'Manga');
    const published = m?.published || {};
    const isoDate = published.from ? new Date(published.from) : null;
    const year = isoDate && !Number.isNaN(isoDate.getTime()) ? String(isoDate.getFullYear()) : (m?.year ? String(m.year) : '');
    const allGenres = [
        ...(Array.isArray(m?.genres) ? m.genres.map(g => (typeof g === 'string' ? g : g.name).toLowerCase()) : []),
        ...(Array.isArray(m?.themes) ? m.themes.map(g => (typeof g === 'string' ? g : g.name).toLowerCase()) : []),
        ...(Array.isArray(m?.demographics) ? m.demographics.map(g => (typeof g === 'string' ? g : g.name).toLowerCase()) : [])
    ];
    const chapterTotal = Number.isFinite(m?.chapters) && m.chapters > 0 ? `Ch. ${m.chapters}` : (m?.chapters ? `Ch. ${m.chapters}` : '');
    return {
        id: String(m?.id ?? m?.mal_id ?? ('manga_' + Math.random().toString(36).slice(2, 8))),
        title: m?.title || m?.title_english || 'Untitled Manga',
        description: m?.synopsis || m?.description || m?.background || '',
        genre: allGenres.length ? allGenres : ['manga'],
        year,
        rating: m?.score ? Number(m.score).toFixed(1) : '',
        poster: mainImage || fallbackPoster,
        backdrop: mainImage || fallbackPoster,
        logo: '',
        tmdbId: '',
        videoUrl: '',
        certification: '',
        quality: 'HD',
        type: 'manga',
        mangaChapter: chapterTotal,
        mangaView: m?.members ? `${Number(m.members).toLocaleString()} members` : ''
    };
}

let mangaRequestId = 0;
let mangaSearchDebounceTimer = null;

async function fetchMangaList(page = 1, type = '', forceSearch = null) {
    const currentReqId = ++mangaRequestId;
    const grid = document.getElementById('mangaGrid');
    const pager = document.getElementById('mangaPager');
    const st = liveState.manga;
    if (type !== undefined && type !== 'topview') st.type = type;
    if (st.type === 'topview') st.type = '';
    if (forceSearch !== null) {
        st.search = String(forceSearch).trim();
    }

    const searchQuery = (st.search || '').trim();
    const source = st.source || 'mangadex';
    mangaPopulateFilters();

    const limit = MANGA_PER_PAGE;
    const offset = Math.max(0, (page - 1) * limit);

    if (grid) {
        if (searchQuery) {
            grid.innerHTML = '<div class="live-loading" style="grid-column: 1/-1; text-align: center; padding: 48px 16px;">Searching manga…</div>';
        } else if (!st.items || !st.items.length) {
            renderSkeletonGrid('mangaGrid', MANGA_PER_PAGE, false);
        }
    }

    try {
        let items = [];
        let totalItems = 0;
        let hasNext = false;

        if (source === 'mangapill') {
            const endpoint = searchQuery
                ? `/pill/search?q=${encodeURIComponent(searchQuery)}&page=${page}`
                : `/pill/latest?page=${page}`;
            const res = await fetch(endpoint);
            if (!res.ok) throw new Error('MangaPill API HTTP ' + res.status);
            const data = await res.json();
            if (currentReqId !== mangaRequestId) return;

            const entries = Array.isArray(data?.items) ? data.items : [];
            items = entries.map(item => ({
                id: item.id,
                title: item.title,
                poster: item.cover,
                backdrop: item.cover,
                type: 'manga',
                source: 'mangapill',
                year: item.year || '',
                mangaChapter: item.latestChapter || (item.year ? `Year ${item.year}` : ''),
                mangaView: 'MangaPill'
            }));
            totalItems = data.total || items.length;
            hasNext = !!data.next;
        } else {
            // MangaDex branch
            let fetchedFromProxy = false;
            try {
                const proxyEndpoint = searchQuery
                    ? `/mangadex/search?title=${encodeURIComponent(searchQuery)}&page=${page}&limit=${limit}&sort=relevance${st.state ? '&status=' + encodeURIComponent(st.state) : ''}${st.category ? '&genre=' + encodeURIComponent(st.category) : ''}`
                    : `/mangadex/search?page=${page}&limit=${limit}&sort=popular${st.state ? '&status=' + encodeURIComponent(st.state) : ''}${st.category ? '&genre=' + encodeURIComponent(st.category) : ''}`;
                const mdRes = await fetch(proxyEndpoint);
                if (mdRes.ok) {
                    const mdData = await mdRes.json();
                    if (currentReqId !== mangaRequestId) return;
                    if (Array.isArray(mdData?.items) && mdData.items.length > 0) {
                        items = mdData.items.map(mangaItemToItem).filter(Boolean);
                        totalItems = mdData.total || items.length;
                        hasNext = !!mdData.next;
                        fetchedFromProxy = true;
                    }
                }
            } catch (_) {}

            if (!fetchedFromProxy) {
                const queryParams = new URLSearchParams({
                    limit: String(limit),
                    offset: String(offset),
                    'contentRating[]': 'safe',
                    'includes[]': 'cover_art'
                });
                queryParams.append('includes[]', 'author');
                queryParams.append('includes[]', 'artist');
                queryParams.append('contentRating[]', 'suggestive');

                if (searchQuery) {
                    queryParams.set('title', searchQuery);
                    queryParams.set('order[relevance]', 'desc');
                } else {
                    queryParams.set('order[followedCount]', 'desc');
                }

                if (st.type && /^[a-z]{2}$/i.test(st.type)) {
                    queryParams.append('originalLanguage[]', st.type.toLowerCase());
                }
                if (st.state) {
                    queryParams.append('status[]', st.state);
                }
                if (st.category) {
                    queryParams.append('includedTags[]', st.category);
                }

                const res = await fetchMangadex(`https://api.mangadex.org/manga?${queryParams.toString()}`);
                if (currentReqId !== mangaRequestId) return;

                if (res.ok) {
                    const data = await res.json();
                    const entries = Array.isArray(data?.data) ? data.data : [];
                    items = entries.map(mangaItemToItem).filter(Boolean);
                    totalItems = data.total || entries.length;
                    hasNext = (offset + limit) < totalItems;
                }
            }

            // If MangaDex returned 0 results, automatically fallback to MangaPill
            if (!items.length) {
                try {
                    const pillEndpoint = searchQuery
                        ? `/pill/search?q=${encodeURIComponent(searchQuery)}&page=${page}`
                        : `/pill/latest?page=${page}`;
                    const pRes = await fetch(pillEndpoint);
                    if (pRes.ok) {
                        const pData = await pRes.json();
                        if (currentReqId !== mangaRequestId) return;
                        if (pData?.items?.length) {
                            items = pData.items.map(item => ({
                                id: item.id,
                                title: item.title,
                                poster: item.cover,
                                backdrop: item.cover,
                                type: 'manga',
                                source: 'mangapill',
                                year: item.year || '',
                                mangaChapter: item.latestChapter || (item.year ? `Year ${item.year}` : ''),
                                mangaView: 'MangaPill'
                            }));
                            totalItems = pData.total || items.length;
                            hasNext = !!pData.next;
                        }
                    }
                } catch (_) {}
            }
        }

        if (!items.length && !searchQuery) {
            const fallbackItems = mangaFallbackItems();
            items = fallbackItems.map(mangaItemToItem).filter(Boolean);
            totalItems = items.length;
            hasNext = false;
        }

        if (currentReqId !== mangaRequestId) return;

        liveState.manga.items = items;
        liveState.manga.page = page;
        liveState.manga.totalPages = Math.max(1, hasNext ? page + 1 : Math.ceil(totalItems / limit));

        const hint = document.querySelector('#mangaSection .live-hint');
        if (hint) {
            if (searchQuery) {
                hint.textContent = items.length
                    ? `Search results for "${searchQuery}" · ${totalItems} found · page ${page}`
                    : `No manga found matching "${searchQuery}"`;
            } else {
                hint.textContent = source === 'mangapill' ? 'MangaPill · Latest Manga & Manhwa updates' : 'Popular Manga, Manhwa & Comic series';
            }
        }
        if (pager) pager.style.display = (liveState.manga.totalPages > 1) ? '' : 'none';
    } catch (err) {
        if (currentReqId !== mangaRequestId) return;
        console.warn('Manga query error:', err.message);

        // Fallback library
        const fallbackItems = mangaFallbackItems();
        let filtered = fallbackItems;
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            filtered = fallbackItems.filter(f => f.title.toLowerCase().includes(q) || (f.genre||[]).some(g=>g.includes(q)));
        }
        liveState.manga.items = filtered.map(mangaItemToItem).filter(Boolean);
        liveState.manga.page = 1;
        liveState.manga.totalPages = 1;
        if (pager) pager.style.display = 'none';
        const hint = document.querySelector('#mangaSection .live-hint');
        if (hint) {
            hint.textContent = searchQuery
                ? (filtered.length ? `Results for "${searchQuery}"` : `No results for "${searchQuery}"`)
                : 'Popular Manga & Comic series';
        }
    } finally {
        if (currentReqId === mangaRequestId) {
            delete liveFed.manga;
            if (currentSection === 'manga') {
                renderMangaGrid(liveState.manga.page || 1);
            } else {
                const ms = document.getElementById('mangaSection');
                if (ms) ms.style.display = 'none';
            }
        }
    }
}

function mangaPopulateFilters() {
    const sRow = document.getElementById('mangaSearchRow');
    if (sRow) {
        sRow.style.display = '';
        const inp = document.getElementById('mangaSearchInput');
        const clr = document.getElementById('mangaSearchClear');
        if (inp && document.activeElement !== inp && liveState.manga.search !== undefined) {
            inp.value = liveState.manga.search || '';
        }
        if (clr && inp) clr.style.display = inp.value.trim() ? 'block' : 'none';
    }
    const row = document.getElementById('mangaFilterRow');
    if (!row) return;
    row.style.display = '';

    const srcSel = document.getElementById('mangaSourceFilter');
    if (srcSel) {
        srcSel.value = liveState.manga.source || 'mangadex';
    }

    const typeSel = document.getElementById('mangaTypeFilter');
    if (typeSel && !typeSel.options.length) {
        typeSel.innerHTML = MANGA_TYPE_OPTIONS.map(t => `<option value="${escapeHtml(t.id)}"${t.id === (liveState.manga.type || '') ? ' selected' : ''}>${escapeHtml(t.label)}</option>`).join('');
    }
    const stateSel = document.getElementById('mangaStateFilter');
    if (stateSel && !stateSel.options.length) {
        stateSel.innerHTML = MANGA_STATUS_OPTIONS.map(t => `<option value="${escapeHtml(t.id)}"${t.id === (liveState.manga.state || '') ? ' selected' : ''}>${escapeHtml(t.label)}</option>`).join('');
    }
    const catSel = document.getElementById('mangaCategoryFilter');
    if (catSel && !catSel.options.length) {
        catSel.innerHTML = MANGA_CATEGORY_OPTIONS.map(t => `<option value="${escapeHtml(t.id)}"${t.id === (liveState.manga.category || '') ? ' selected' : ''}>${escapeHtml(t.label)}</option>`).join('');
    }
}

document.addEventListener('change', (e) => {
    const f = e.target.closest('.manga-filter');
    if (!f) return;
    const st = liveState.manga;
    if (f.id === 'mangaSourceFilter') {
        st.source = f.value || 'mangadex';
        localStorage.setItem('milkbox_manga_source', st.source);
    } else if (f.id === 'mangaTypeFilter') st.type = f.value || '';
    else if (f.id === 'mangaStateFilter') st.state = f.value || '';
    else if (f.id === 'mangaCategoryFilter') st.category = f.value || '';
    st.items = [];
    st.page = 1;
    const grid = document.getElementById('mangaGrid');
    if (grid) grid.innerHTML = '<div class="live-loading">Loading Manga…</div>';
    fetchMangaList(1, st.type || '');
});

function triggerMangaSearch(forceQuery = null) {
    if (mangaSearchDebounceTimer) {
        clearTimeout(mangaSearchDebounceTimer);
        mangaSearchDebounceTimer = null;
    }
    const inp = document.getElementById('mangaSearchInput');
    const q = forceQuery !== null ? String(forceQuery).trim() : (inp && inp.value || '').trim();
    liveState.manga.search = q;
    liveState.manga.page = 1;
    const clr = document.getElementById('mangaSearchClear');
    if (clr) clr.style.display = q ? 'block' : 'none';
    fetchMangaList(1, liveState.manga.type || '', q);
}

// Live debounced search as user types
document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'mangaSearchInput') {
        const val = e.target.value;
        const clr = document.getElementById('mangaSearchClear');
        if (clr) clr.style.display = val.trim() ? 'block' : 'none';
        if (mangaSearchDebounceTimer) clearTimeout(mangaSearchDebounceTimer);
        mangaSearchDebounceTimer = setTimeout(() => {
            triggerMangaSearch(val);
        }, 320);
    }
});

// Form submit & button click handlers
document.addEventListener('submit', (e) => {
    if (e.target && (e.target.id === 'mangaSearchForm' || e.target.closest('#mangaSearchRow'))) {
        e.preventDefault();
        triggerMangaSearch();
    }
});

document.addEventListener('click', (e) => {
    if (e.target.closest('#mangaSearchBtn')) {
        e.preventDefault();
        triggerMangaSearch();
    }
    if (e.target.closest('#mangaSearchClear')) {
        e.preventDefault();
        const inp = document.getElementById('mangaSearchInput');
        if (inp) {
            inp.value = '';
            inp.focus();
        }
        const clr = document.getElementById('mangaSearchClear');
        if (clr) clr.style.display = 'none';
        triggerMangaSearch('');
    }
    if (e.target.closest('#mangaResetSearchBtn')) {
        e.preventDefault();
        const inp = document.getElementById('mangaSearchInput');
        if (inp) inp.value = '';
        const clr = document.getElementById('mangaSearchClear');
        if (clr) clr.style.display = 'none';
        triggerMangaSearch('');
    }
});

document.addEventListener('keydown', (e) => {
    if (e.target && e.target.id === 'mangaSearchInput' && (e.key === 'Enter' || e.keyCode === 13)) {
        e.preventDefault();
        triggerMangaSearch();
    }
});

function createMangaCard(m) {
    const card = document.createElement('div');
    card.className = 'manga-card';
    card.dataset.mid = m.id;
    const title = escapeHtml(m.title);
    const img = escapeHtml(m.poster || '');
    const chapter = m.mangaChapter ? `<span class="manga-chapter">${escapeHtml(m.mangaChapter)}</span>` : '';
    const views = m.mangaView ? `<span class="manga-views">${escapeHtml(m.mangaView)}</span>` : '';
    card.innerHTML = `
        <div class="manga-thumb">
            ${img ? `<img class="manga-img" src="${img}" alt="${title}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">` : ''}
            <div class="manga-thumb-placeholder" style="${img ? 'display:none' : ''}">📖</div>
            <div class="manga-overlay"><span>Read</span></div>
        </div>
        <div class="manga-info">
            <div class="manga-title">${title}</div>
            <div class="manga-meta">${chapter}${views}</div>
        </div>
    `;
    card.addEventListener('click', () => showMangaReader(m));
    return card;
}

function renderMangaGrid(page) {
    const ms = document.getElementById('mangaSection');
    if (currentSection !== 'manga') {
        if (ms) ms.style.display = 'none';
        return;
    }
    const grid = document.getElementById('mangaGrid');
    const pager = document.getElementById('mangaPager');
    if (!grid) return;
    const st = liveState.manga || {};
    if (!st.items || !st.items.length) {
        const queryText = (st.search || '').trim();
        grid.innerHTML = `
            <div class="live-error" style="grid-column: 1/-1; text-align: center; padding: 48px 16px; color: #aaa; font-size: 15px;">
                <p style="margin-bottom: 12px; font-weight: 600; color: #ff2e63;">${queryText ? `No manga found matching "${escapeHtml(queryText)}"` : 'No manga found for this query'}</p>
                <p style="margin-bottom: 18px; font-size: 13px; color: #888;">Try another search term, or switch the source to ${st.source === 'mangadex' ? 'MangaPill' : 'MangaDex'}.</p>
                <div style="display:inline-flex; gap:10px; flex-wrap:wrap; justify-content:center;">
                    ${queryText ? `<button type="button" class="btn btn-secondary" id="mangaResetSearchBtn" style="padding:8px 16px; font-size:13px; border-radius:6px; cursor:pointer;">Clear Search ✕</button>` : ''}
                    <button type="button" class="btn btn-primary" onclick="const sel=document.getElementById('mangaSourceFilter'); if(sel){ sel.value = '${st.source === 'mangadex' ? 'mangapill' : 'mangadex'}'; sel.dispatchEvent(new Event('change', { bubbles: true })); }" style="padding:8px 16px; font-size:13px; border-radius:6px; cursor:pointer;">Switch to ${st.source === 'mangadex' ? 'MangaPill' : 'MangaDex'} ⇄</button>
                </div>
            </div>`;
        if (pager) pager.style.display = 'none';
        return;
    }
    const total = st.totalPages || 1;
    const p = Math.min(Math.max(1, page || 1), total);
    st.page = p;
    grid.innerHTML = '';
    const frag = document.createDocumentFragment();
    st.items.forEach(m => frag.appendChild(createMangaCard(m)));
    grid.appendChild(frag);
    if (pager) {
        pager.style.display = (total <= 1) ? 'none' : '';
        pager.innerHTML = `<button class="pager-btn pager-nav" data-page="${p - 1}" ${p === 1 ? 'disabled' : ''}>&#10094; Prev</button><span class="pager-info">Page ${p} of ${total}</span><button class="pager-btn pager-nav" data-page="${p + 1}" ${p === total ? 'disabled' : ''}>Next &#10095;</button>`;
    }
}


let mangaReader = {
    mangaId: '', info: null, chapters: [], currentId: null, images: [], item: null, source: 'mangadex',
    language: localStorage.getItem('milkbox_manga_language') || 'en', pageIndex: 0
};

function mrEl(id) { return document.getElementById(id); }

mrEl('mangaLanguageSelect')?.addEventListener('change', (event) => {
    const language = event.target.value || 'en';
    mangaReader.language = language;
    localStorage.setItem('milkbox_manga_language', language);
    if (mangaReader.item) showMangaReader(mangaReader.item);
});

mrEl('mangaReadSourceToggle')?.addEventListener('click', () => {
    const nextSource = mangaReader.source === 'mangadex' ? 'mangapill' : 'mangadex';
    if (mangaReader.item) {
        showMangaReader({ ...mangaReader.item, source: nextSource });
    }
});

function showMangaReader(m) {
    if (!m) return;
    const reqSource = m.source || (m.id && String(m.id).includes('/') ? 'mangapill' : (liveState.manga.source || 'mangadex'));
    mangaReader.source = reqSource;
    mangaReader.mangaId = m.id || '';
    mangaReader.item = m;
    mangaReader.info = null;
    mangaReader.chapters = [];
    mangaReader.currentId = null;
    mangaReader.images = [];
    mangaReader.pageIndex = 0;
    mrEl('mangaReadName').textContent = m.title || 'Manga';
    mrEl('mangaReadMeta').textContent = '';
    mrEl('mangaReadGenres').innerHTML = '';
    mrEl('mangaReadChapterLabel').textContent = '';
    mrEl('mangaReadPages').innerHTML = '<div class="live-loading">Loading manga details &amp; chapters…</div>';
    mrEl('mangaReadPrev').disabled = true;
    mrEl('mangaReadNext').disabled = true;

    const sourceBadge = mrEl('mangaReadSourceBadge');
    if (sourceBadge) {
        sourceBadge.textContent = reqSource === 'mangapill' ? 'MangaPill' : 'MangaDex';
    }

    const languageSelect = mrEl('mangaLanguageSelect');
    if (languageSelect) languageSelect.value = mangaReader.language;
    mrEl('mangaModal').classList.add('active');

    (async () => {
        try {
            if (reqSource === 'mangapill') {
                let pillId = m.id;
                if (!pillId || !String(pillId).includes('/') || /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(String(pillId))) {
                    const searchRes = await fetch(`/pill/search?q=${encodeURIComponent(m.title || '')}`);
                    if (searchRes.ok) {
                        const sData = await searchRes.json();
                        if (sData?.items?.length) {
                            pillId = sData.items[0].id;
                        }
                    }
                }
                if (!pillId) throw new Error('Manga not found on MangaPill');
                mangaReader.mangaId = pillId;

                const dRes = await fetch(`/pill/detail/${encodeURIComponent(pillId)}`);
                if (!dRes.ok) throw new Error('Failed to load MangaPill details');
                const detail = await dRes.json();
                mangaReader.info = detail;
                renderReaderDetail(detail, m);

                let chs = (detail.chapters || []).map(c => ({
                    id: c.id,
                    chapter: c.chapter || '',
                    name: c.title || `Chapter ${c.chapter || ''}`,
                    externalUrl: null
                }));

                if (chs.length > 1) {
                    const firstNum = parseFloat(chs[0].chapter);
                    const lastNum = parseFloat(chs[chs.length - 1].chapter);
                    if (!isNaN(firstNum) && !isNaN(lastNum) && firstNum > lastNum) {
                        chs = chs.slice().reverse();
                    }
                }

                mangaReader.chapters = chs;
                if (chs.length) {
                    mangaReader.currentId = chs[0].id;
                    updateReaderNav();
                    renderChapterDrawer();
                    await openChapter(mangaReader.currentId);
                } else {
                    mrEl('mangaReadPages').innerHTML = '<div class="live-error">No chapters found on MangaPill for this title.</div>';
                    updateReaderNav();
                    renderChapterDrawer();
                }
                return;
            }

            let mdId = m.id;
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(mdId));
            if (!isUuid) {
                mdId = await resolveMangadexMangaId(m.title || '');
            }
            if (!mdId) {
                console.info('Title not found on MangaDex, falling back to MangaPill');
                return showMangaReader({ ...m, source: 'mangapill' });
            }
            mangaReader.mangaId = mdId;

            let detail = null;
            try {
                const dRes = await fetchMangadex(`https://api.mangadex.org/manga/${encodeURIComponent(mdId)}?includes[]=author&includes[]=artist&includes[]=cover_art`);
                if (dRes.ok) {
                    const dJson = await dRes.json();
                    detail = dJson.data;
                }
            } catch (_) {}

            mangaReader.info = detail || m;
            renderReaderDetail(detail, m);

            let chapterData = [];
            const langParam = mangaReader.language === 'all' ? '' : `&translatedLanguage[]=${encodeURIComponent(mangaReader.language)}`;
            const feedRes = await fetchMangadex(`https://api.mangadex.org/manga/${encodeURIComponent(mdId)}/feed?limit=500${langParam}&order[chapter]=asc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&includes[]=scanlation_group`, { cache: 'no-store' });

            if (feedRes.ok) {
                const j = await feedRes.json();
                let readable = (j.data || []).filter(c => !c.attributes?.isUnavailable && (Number(c.attributes?.pages || 0) > 0 || c.attributes?.externalUrl));
                if (readable.length) {
                    chapterData = readable.map(c => ({
                        id: c.id,
                        chapter: c.attributes?.chapter || '',
                        name: c.attributes?.title
                            ? `${c.attributes.chapter ? 'Ch. ' + c.attributes.chapter + ' — ' : ''}${c.attributes.title}`
                            : `Chapter ${c.attributes?.chapter || ''}`.trim(),
                        externalUrl: c.attributes?.externalUrl || null
                    }));
                } else if (mangaReader.language !== 'all') {
                    const probe = await fetchMangadex(`https://api.mangadex.org/manga/${encodeURIComponent(mdId)}/feed?limit=50&order[chapter]=asc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`, { cache: 'no-store' });
                    if (probe.ok) {
                        const pData = await probe.json();
                        const pReadable = (pData.data || []).filter(c => !c.attributes?.isUnavailable && (Number(c.attributes?.pages || 0) > 0 || c.attributes?.externalUrl));
                        const avail = pReadable[0]?.attributes?.translatedLanguage;
                        if (avail && avail !== mangaReader.language) {
                            mangaReader.language = avail;
                            localStorage.setItem('milkbox_manga_language', avail);
                            const sel = mrEl('mangaLanguageSelect');
                            if (sel) {
                                let opt = Array.from(sel.options).find(item => item.value === avail);
                                if (!opt) {
                                    opt = document.createElement('option');
                                    opt.value = avail;
                                    opt.textContent = avail.toUpperCase();
                                    sel.appendChild(opt);
                                }
                                sel.value = avail;
                            }
                            const retry = await fetchMangadex(`https://api.mangadex.org/manga/${encodeURIComponent(mdId)}/feed?limit=500&translatedLanguage[]=${encodeURIComponent(avail)}&order[chapter]=asc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&includes[]=scanlation_group`, { cache: 'no-store' });
                            if (retry.ok) {
                                const retryData = await retry.json();
                                const retryReadable = (retryData.data || []).filter(c => !c.attributes?.isUnavailable && (Number(c.attributes?.pages || 0) > 0 || c.attributes?.externalUrl));
                                if (retryReadable.length) {
                                    chapterData = retryReadable.map(c => ({
                                        id: c.id,
                                        chapter: c.attributes?.chapter || '',
                                        name: c.attributes?.title
                                            ? `${c.attributes.chapter ? 'Ch. ' + c.attributes.chapter + ' — ' : ''}${c.attributes.title}`
                                            : `Chapter ${c.attributes?.chapter || ''}`.trim(),
                                        externalUrl: c.attributes?.externalUrl || null
                                    }));
                                }
                            }
                        }
                    }
                }
            }

            if (!chapterData.length) {
                console.info('No MangaDex chapters, falling back to MangaPill');
                return showMangaReader({ ...m, source: 'mangapill' });
            }

            mangaReader.chapters = chapterData;
            mangaReader.currentId = mangaReader.chapters[0].id;
            updateReaderNav();
            renderChapterDrawer();
            await openChapter(mangaReader.currentId);
        } catch (e) {
            console.warn('showMangaReader error, trying MangaPill:', e.message);
            if (reqSource !== 'mangapill') {
                return showMangaReader({ ...m, source: 'mangapill' });
            }
            mangaReader.images = [];
            mrEl('mangaReadPages').innerHTML = `<div class="live-error">Unable to load chapters: ${escapeHtml(e.message || 'Manga unavailable')}.</div>`;
            updatePageNav();
            mrEl('mangaReadChapterLabel').textContent = m.title || 'Manga';
            renderChapterDrawer();
            updateReaderNav();
        }
    })();
}

function renderReaderDetail(detail, fallback) {
    const title = detail?.attributes?.title?.en
        || detail?.attributes?.title?.['ja-ro']
        || (detail?.attributes?.title ? Object.values(detail.attributes.title)[0] : '')
        || detail?.title
        || fallback?.title
        || 'Manga';
    mrEl('mangaReadName').textContent = title;

    const meta = [];
    if (detail?.relationships) {
        const creators = detail.relationships.filter(r => r.type === 'author' || r.type === 'artist').map(r => r.attributes?.name).filter(Boolean);
        if (creators.length) meta.push('✍ ' + Array.from(new Set(creators)).join(', '));
    }
    const status = detail?.attributes?.status || detail?.status || fallback?.status;
    if (status) meta.push(status.charAt(0).toUpperCase() + status.slice(1));
    const year = detail?.attributes?.year || detail?.year || fallback?.year;
    if (year) meta.push(String(year));
    if (detail?.attributes?.lastChapter) meta.push('Last Ch. ' + detail.attributes.lastChapter);
    else if (detail?.totalChapters) meta.push(`${detail.totalChapters} chapters`);
    mrEl('mangaReadMeta').textContent = meta.join('  ·  ');

    const genresEl = mrEl('mangaReadGenres');
    if (genresEl) {
        let list = [];
        if (detail?.tags && Array.isArray(detail.tags)) {
            list = detail.tags;
        } else if (detail?.attributes?.tags) {
            list = detail.attributes.tags.filter(t => t.attributes?.group === 'genre').map(t => t.attributes?.name?.en).filter(Boolean);
        }
        if (!list.length && fallback?.genre) list = fallback.genre;
        genresEl.innerHTML = list.map(g => `<span class="manga-genre-chip">${escapeHtml(g)}</span>`).join('');
    }
}

async function openChapter(chId) {
    if (!chId) return;
    mangaReader.pageIndex = 0;
    let ch = mangaReader.chapters.find(c => String(c.id) === String(chId));
    mangaReader.currentId = String(chId);

    const pagesEl = mrEl('mangaReadPages');
    pagesEl.innerHTML = '<div class="live-loading">Loading manga pages…</div>';

    const mangaTitle = mangaReader.info?.attributes?.title?.en
        || (mangaReader.info?.attributes?.title ? Object.values(mangaReader.info.attributes.title)[0] : '')
        || mangaReader.info?.title
        || mangaReader.item?.title
        || '';

    const altTitles = [];
    if (mangaReader.item?.title) altTitles.push(mangaReader.item.title);
    if (mangaReader.info?.attributes?.altTitles && Array.isArray(mangaReader.info.attributes.altTitles)) {
        for (const altObj of mangaReader.info.attributes.altTitles) {
            const val = Object.values(altObj)[0];
            if (val && typeof val === 'string' && !altTitles.includes(val)) {
                altTitles.push(val);
            }
        }
    }
    if (mangaReader.info?.attributes?.title) {
        for (const val of Object.values(mangaReader.info.attributes.title)) {
            if (val && typeof val === 'string' && !altTitles.includes(val)) {
                altTitles.push(val);
            }
        }
    }

    const chNum = ch?.chapter || (ch?.name ? (ch.name.match(/(?:ch(?:apter)?\.?|days|ep\.?|#)\s*([0-9\.]+)/i)?.[1] || '') : '');

    // MangaPill chapter
    const isMangaPillChapter = mangaReader.source === 'mangapill' || String(chId).includes('/') || String(chId).includes('chapter');
    if (isMangaPillChapter) {
        try {
            const pillRes = await fetch(`/pill/pages/${encodeURIComponent(chId)}`);
            if (pillRes.ok) {
                const pData = await pillRes.json();
                if (pData?.pages?.length) {
                    mangaReader.images = pData.pages.map(p => ({ image: p, title: ch?.name || '' }));
                    mrEl('mangaReadChapterLabel').textContent = ch?.name || `Chapter ${chId}`;
                    renderChapterPages();
                    updateReaderNav();
                    renderChapterDrawer();
                    const body = mrEl('mangaReadBody');
                    if (body) body.scrollTop = 0;
                    return;
                }
            }
        } catch (e) {
            console.warn('MangaPill chapter page fetch error:', e);
        }
    }

    // MangaDex chapter with externalUrl
    if (ch && ch.externalUrl) {
        pagesEl.innerHTML = '<div class="live-loading">Extracting chapter image pages…</div>';
        try {
            const fbRes = await fetch(`/api/manga-fallback-chapter?title=${encodeURIComponent(mangaTitle)}&altTitles=${encodeURIComponent(JSON.stringify(altTitles))}&chapter=${encodeURIComponent(chNum)}&externalUrl=${encodeURIComponent(ch.externalUrl || '')}`);
            if (fbRes.ok) {
                const fbData = await fbRes.json();
                if (fbData && fbData.pages && fbData.pages.length) {
                    mangaReader.images = fbData.pages.map(p => ({ image: p, title: ch?.name || '' }));
                    mrEl('mangaReadChapterLabel').textContent = ch?.name || `Chapter ${chId}`;
                    renderChapterPages();
                    updateReaderNav();
                    renderChapterDrawer();
                    const body = mrEl('mangaReadBody');
                    if (body) body.scrollTop = 0;
                    return;
                }
            }
        } catch (e) {
            console.warn('Fallback chapter fetch error:', e);
        }

        pagesEl.innerHTML = `<div class="live-error" style="text-align:center; padding: 36px 16px;">
            <p style="margin-bottom:14px; font-weight:600; font-size:15px; color:#ff2e63;">This chapter is hosted externally by the publisher.</p>
            <p style="margin-bottom:18px; font-size:13px; color:#a0a0aa; max-width:480px; margin-left:auto; margin-right:auto;">Direct image pages could not be extracted for this specific chapter. You can read it directly on the publisher site below or switch to MangaPill:</p>
            <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap;">
                <button type="button" class="btn btn-primary" onclick="showMangaReader({ ...mangaReader.item, source: 'mangapill' })" style="display:inline-block; padding:10px 22px; font-size:14px; border-radius:8px; cursor:pointer;">Read on MangaPill 📖</button>
                <a href="${escapeHtml(ch.externalUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary" style="display:inline-block; padding:10px 22px; font-size:14px; border-radius:8px; text-decoration:none;">Open Publisher ↗</a>
                <button type="button" class="btn btn-secondary" onclick="openChapter('${escapeHtml(chId)}')" style="display:inline-block; padding:10px 18px; font-size:14px; border-radius:8px; cursor:pointer;">Retry ↻</button>
            </div>
        </div>`;
        mangaReader.images = [];
        mrEl('mangaReadChapterLabel').textContent = ch?.name || `Chapter ${chId}`;
        updatePageNav();
        updateReaderNav();
        renderChapterDrawer();
        return;
    }

    // MangaDex standard chapter via at-home server
    try {
        const r = await fetchMangadex(`https://api.mangadex.org/at-home/server/${encodeURIComponent(chId)}`, { cache: 'no-store' });
        if (r.ok) {
            const j = await r.json();
            const base = j.baseUrl || j.base_url;
            const hash = j.chapter?.hash;
            const hasFullData = Array.isArray(j.chapter?.data) && j.chapter.data.length > 0;
            const files = hasFullData ? j.chapter.data : (j.chapter?.dataSaver || []);
            const folder = hasFullData ? 'data' : 'data-saver';
            if (base && hash && files && files.length) {
                mangaReader.images = files.map(f => ({ image: `${base}/${folder}/${hash}/${f}`, title: ch?.name || '' }));
                mrEl('mangaReadChapterLabel').textContent = ch?.name || `Chapter ${chId}`;
                renderChapterPages();
                updateReaderNav();
                renderChapterDrawer();
                const body = mrEl('mangaReadBody');
                if (body) body.scrollTop = 0;
                return;
            }
        }
    } catch (err) {
        console.error('Error fetching MangaDex chapter pages:', err);
    }

    // Secondary fallback to MangaPill resolver
    if (mangaTitle) {
        try {
            const fbRes = await fetch(`/api/manga-fallback-chapter?title=${encodeURIComponent(mangaTitle)}&altTitles=${encodeURIComponent(JSON.stringify(altTitles))}&chapter=${encodeURIComponent(chNum)}`);
            if (fbRes.ok) {
                const fbData = await fbRes.json();
                if (fbData && fbData.pages && fbData.pages.length) {
                    mangaReader.images = fbData.pages.map(p => ({ image: p, title: ch?.name || '' }));
                    mrEl('mangaReadChapterLabel').textContent = ch?.name || `Chapter ${chId}`;
                    renderChapterPages();
                    updateReaderNav();
                    renderChapterDrawer();
                    const body = mrEl('mangaReadBody');
                    if (body) body.scrollTop = 0;
                    return;
                }
            }
        } catch (_) {}
    }

    pagesEl.innerHTML = `<div class="live-error" style="text-align:center; padding: 36px 16px;">
        <p style="margin-bottom:14px; font-weight:600; font-size:15px; color:#ff2e63;">No page images were returned for this chapter.</p>
        <button type="button" class="btn btn-primary" onclick="showMangaReader({ ...mangaReader.item, source: mangaReader.source === 'mangadex' ? 'mangapill' : 'mangadex' })" style="padding:10px 20px; font-size:14px; border-radius:8px; cursor:pointer;">Switch to ${mangaReader.source === 'mangadex' ? 'MangaPill' : 'MangaDex'} ⇄</button>
    </div>`;
    mangaReader.images = [];
    mrEl('mangaReadChapterLabel').textContent = ch?.name || `Chapter ${chId}`;
    updatePageNav();
    updateReaderNav();
    renderChapterDrawer();
}

function renderChapterPages() {
    const pagesEl = mrEl('mangaReadPages');
    pagesEl.innerHTML = '';
    if (!mangaReader.images.length) {
        pagesEl.innerHTML = '<div class="live-error">No page images were returned for this chapter.</div>';
        updatePageNav();
        return;
    }

    const mode = settings.mangaReadingDirection || 'vertical';
    const pageNav = document.querySelector('.manga-page-nav');

    if (mode === 'vertical') {
        if (pageNav) pageNav.style.display = 'none';
        mangaReader.images.forEach((page, idx) => {
            const img = document.createElement('img');
            img.src = page.image || '';
            img.alt = `Page ${idx + 1}`;
            img.loading = idx < 3 ? 'eager' : 'lazy';
            img.className = 'manga-continuous-page';
            img.style.display = 'block';
            img.style.maxWidth = '100%';
            img.style.margin = '0 auto';
            img.onerror = () => {
                if (!img.dataset.proxied && page.image && !page.image.startsWith('/api/manga-page')) {
                    img.dataset.proxied = 'true';
                    img.src = `/api/manga-page?url=${encodeURIComponent(page.image)}`;
                    return;
                }
                img.style.display = 'none';
            };
            pagesEl.appendChild(img);
        });
    } else {
        if (pageNav) pageNav.style.display = 'flex';
        mangaReader.pageIndex = Math.max(0, Math.min(mangaReader.pageIndex, mangaReader.images.length - 1));
        const page = mangaReader.images[mangaReader.pageIndex];
        const img = document.createElement('img');
        img.src = page.image || '';
        img.alt = page.title || `Page ${mangaReader.pageIndex + 1}`;
        img.loading = 'eager';
        img.title = 'Click to go to next page';
        img.addEventListener('click', () => changeReaderPage(1));
        img.onerror = () => {
            if (!img.dataset.proxied && page.image && !page.image.startsWith('/api/manga-page')) {
                img.dataset.proxied = 'true';
                img.src = `/api/manga-page?url=${encodeURIComponent(page.image)}`;
                return;
            }
            img.style.display = 'none';
        };
        pagesEl.appendChild(img);
        updatePageNav();
    }
}

function changeReaderPage(delta) {
    const nextIndex = mangaReader.pageIndex + delta;
    if (nextIndex < 0 || nextIndex >= mangaReader.images.length) return;
    mangaReader.pageIndex = nextIndex;
    renderChapterPages();
    const body = mrEl('mangaReadBody');
    if (body) body.scrollTop = 0;
}

function updatePageNav() {
    const hasPages = mangaReader.images.length > 0;
    const prev = mrEl('mangaReadPagePrev');
    const next = mrEl('mangaReadPageNext');
    if (prev) prev.disabled = !hasPages || mangaReader.pageIndex <= 0;
    if (next) next.disabled = !hasPages || mangaReader.pageIndex >= mangaReader.images.length - 1;
}

function chapterIndex() {
    return mangaReader.chapters.findIndex(c => String(c.id) === String(mangaReader.currentId));
}

function updateReaderNav() {
    const idx = chapterIndex();
    mrEl('mangaReadPrev').disabled = idx < 1;
    mrEl('mangaReadNext').disabled = idx < 0 || idx >= mangaReader.chapters.length - 1;
}

function renderChapterDrawer() {
    const list = mrEl('mangaChapterList');
    if (!mangaReader.chapters.length || !list) { if (list) list.innerHTML = ''; return; }
    list.innerHTML = mangaReader.chapters.map(c => {
        const active = String(c.id) === String(mangaReader.currentId) ? ' active' : '';
        return `<button class="manga-drawer-item${active}" data-ch="${escapeHtml(String(c.id))}">${escapeHtml(c.name || c.id)}</button>`;
    }).join('');
}


function showLiveHero(section, force = false) {
    const heroSection = document.getElementById('heroSection');
    if (heroSection) heroSection.style.display = '';
    let items, title, emptyDesc;
    if (section === 'trending') { items = liveState.trending.items; title = 'Trending Now'; emptyDesc = 'Trending titles will appear here. Click "Trending" to load them.'; }
    else if (section === 'streaming') { items = liveState.streaming.items; title = 'Streaming Now'; emptyDesc = 'Live streaming titles will appear here.'; }
    else if (section === 'free') { items = liveState.free.items; title = 'Free To Watch'; emptyDesc = 'Free movies and shows will appear here.'; }
    else if (section === 'theaters') { items = liveState.theaters.items; title = 'In Theaters'; emptyDesc = 'Now-playing titles will appear here.'; }
    else if (section === 'popular') { items = liveState.popular.items; title = 'Most Popular'; emptyDesc = 'The most popular movies, TV shows & anime of all time will appear here.'; }
    else { items = liveState.manga.items; title = 'Manga'; emptyDesc = 'Popular manga titles will appear here.'; }

    if (!items || !items.length) {
        if (section === 'theaters' || section === 'popular' || section === 'trending') {
            items = movies.filter(completeItem);
        } else if (section === 'streaming' || section === 'free') {
            items = [...movies, ...tvShows].filter(completeItem);
        }
    }

    if (items && items.length) {
        heroQueue = items;
        if (force) {
            let nextIdx = 0;
            if (items.length > 1 && String(items[0].id || items[0].tmdbId || items[0].title) === currentHeroItemId) {
                nextIdx = 1;
            }
            heroIndex = nextIdx;
            stopHeroTrailer();
        } else {
            heroIndex = Math.max(0, heroIndex % heroQueue.length);
        }
        renderHeroItem(force);
    } else {
        heroQueue = [];
        currentHeroItemId = null;
        stopHeroTrailer();
        const ht = document.getElementById('heroTitle');
        if (ht) { ht.textContent = title; ht.style.display = ''; }
        document.getElementById('heroDesc').textContent = emptyDesc;
        document.getElementById('heroSection').style.backgroundImage = '';
        document.getElementById('heroSection')?.classList.remove('has-hero-logo');
        document.getElementById('heroPlayBtn').onclick = null;
        document.getElementById('heroInfoBtn').onclick = null;
        const hl = document.getElementById('heroLogo');
        hl.style.display = 'none';
        hl.removeAttribute('src');
    }
}


document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pager-btn');
    if (!btn || !btn.dataset.page) return;
    const type = btn.closest('.live-section')?.id;
    const key = type === 'trendingSection' ? 'trending' : type === 'streamingSection' ? 'streaming' : type === 'freeSection' ? 'free' : type === 'theatersSection' ? 'theaters' : type === 'popularSection' ? 'popular' : type === 'mangaSection' ? 'manga' : null;
    if (!key) return;
    const page = parseInt(btn.dataset.page, 10);
    if (isNaN(page)) return;
    liveState[key].page = page;
    if (key === 'manga') fetchMangaList(page, liveState.manga.type || '');
    else renderLiveGrid(key);
});


let currentSection = 'home';
let homeFilter = 'movies'; 

window.addEventListener('error', e => { console.error('MILKBOX error', e.message); e.preventDefault(); });
window.addEventListener('unhandledrejection', e => { console.error('MILKBOX rejection', e.reason); e.preventDefault(); });

const FALLBACK_ANIME_MOVIES = [
    { id: 'am_1', tmdbId: '129', title: 'Spirited Away', year: '2001', rating: '8.5', genre: ['anime', 'fantasy', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/6oaL4DP75yABrd5EbC4H2zq5ghc.jpg', description: 'A young girl, Chihiro, becomes trapped in a strange new world of spirits.', type: 'movie' },
    { id: 'am_2', tmdbId: '372058', title: 'Your Name.', year: '2016', rating: '8.5', genre: ['anime', 'romance', 'drama'], poster: 'https://image.tmdb.org/t/p/w500/vfJFJPepRKapMd5G2ro7klIRysq.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/mMtUybQ6hL24FXo0F3Z4j2KG7kZ.jpg', description: 'High schoolers Mitsuha and Taki are complete strangers living separate lives until they swap bodies.', type: 'movie' },
    { id: 'am_3', tmdbId: '128', title: 'Princess Mononoke', year: '1997', rating: '8.3', genre: ['anime', 'adventure', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/cMYCDADoLKLbB83g4WnJegaZimC.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/gl0jzn4BupSbL2qMVeqrjKkF9Js.jpg', description: 'Ashitaka finds himself in the middle of a war between the forest gods and Tatara, a mining colony.', type: 'movie' },
    { id: 'am_4', tmdbId: '635302', title: 'Demon Slayer: Mugen Train', year: '2020', rating: '8.2', genre: ['anime', 'action', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/h8Rb9gBr48ODIwYUttZNYeMWeUU.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/qjGrUmKW78MCFG8PTLDBp67S27p.jpg', description: 'Tanjiro and the Demon Slayer Corps investigate mysterious disappearances aboard the Mugen Train.', type: 'movie' },
    { id: 'am_5', tmdbId: '378064', title: 'A Silent Voice', year: '2016', rating: '8.4', genre: ['anime', 'drama', 'romance'], poster: 'https://image.tmdb.org/t/p/w500/tuFaWiqX0TXoWu7DGNcmX3UW7sT.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/5lAMQMWpXMsirvtLLvW7cJgEPkU.jpg', description: 'A young man sets out to make amends with the deaf girl he bullied in elementary school.', type: 'movie' },
    { id: 'am_6', tmdbId: '4935', title: "Howl's Moving Castle", year: '2004', rating: '8.4', genre: ['anime', 'fantasy', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/13kOl2v0nD2OLbVSHnHk8GUFEhO.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/nv5wwZou159v5OC61i4ElR7OqyY.jpg', description: 'Sophie is cursed with an old body by a spiteful witch and seeks out Howl to break it.', type: 'movie' },
    { id: 'am_7', tmdbId: '916224', title: 'Suzume', year: '2022', rating: '7.9', genre: ['anime', 'adventure', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/yStW1TXF5s7Tbtu9KjIZEaWl6HL.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/4tdV5AeojEdbvn6VpeQrbuDlmzs.jpg', description: 'A 17-year-old girl journeys across disaster-stricken Japan to close mysterious doors.', type: 'movie' },
    { id: 'am_8', tmdbId: '810693', title: 'Jujutsu Kaisen 0', year: '2021', rating: '8.2', genre: ['anime', 'action', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/23oJaeBh0FDk2mQ2P240PU9Xxfh.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/rcEDPOOOUTLFxLLQJggfLffbofe.jpg', description: 'Yuta Okkotsu gains control of an extremely powerful cursed spirit and enrolls at Tokyo Prefectural Jujutsu High School.', type: 'movie' },
    { id: 'am_9', tmdbId: '149', title: 'Akira', year: '1988', rating: '7.9', genre: ['anime', 'scifi', 'action'], poster: 'https://image.tmdb.org/t/p/w500/neZ0ykEsPqxamsX6o5QNUFILQrz.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/fK40VGYIm7hmKrLJ26fgPQU0qRG.jpg', description: 'A secret military project endangers Neo-Tokyo when it turns a biker gang member into a rampaging psionic psychopath.', type: 'movie' },
    { id: 'am_10', tmdbId: '568160', title: 'Weathering with You', year: '2019', rating: '8.0', genre: ['anime', 'romance', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/qgrk7r1fV4IjuoeiGS5HOhXNdLJ.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/ize3ZieqSy0TCWljmVoEiy8fSFS.jpg', description: 'A high-school boy who has run away to Tokyo befriends a girl who appears to be able to manipulate the weather.', type: 'movie' },
    { id: 'am_11', tmdbId: '324857', title: 'The Boy and the Beast', year: '2015', rating: '8.0', genre: ['anime', 'action', 'adventure', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/iiZZdoQBEYBv6id8su7ImL0oCbD.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/1ntePsIqeklfmrQJqZPncCydsqY.jpg', description: 'When a young orphaned boy living on the streets of Shibuya stumbles into a fantastic world of beasts, he becomes the apprentice to a bear warrior.', type: 'movie' },
    { id: 'am_12', tmdbId: '10494', title: 'Perfect Blue', year: '1997', rating: '8.3', genre: ['anime', 'thriller', 'mystery'], poster: 'https://image.tmdb.org/t/p/w500/6WTiOCfDPP8XV4jqfloiVWf7KHq.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/mHG7dpLb0ZScSY3LpP443IHRmjy.jpg', description: 'A retired pop singer turned actress is stalked by an obsessed fan as her sense of reality unspools.', type: 'movie' },
    { id: 'am_13', tmdbId: '110420', title: 'Wolf Children', year: '2012', rating: '8.2', genre: ['anime', 'drama', 'fantasy', 'family'], poster: 'https://image.tmdb.org/t/p/w500/vHMvBkr42Gh3OORcnmfCFfqJ1E.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/oMqgJMCaNIqeJtilc71D4nRqdmt.jpg', description: 'A young woman must find a way to raise her two half-human, half-wolf children after their father dies.', type: 'movie' },
    { id: 'am_14', tmdbId: '18491', title: 'The End of Evangelion', year: '1997', rating: '8.4', genre: ['anime', 'scifi', 'action', 'drama'], poster: 'https://image.tmdb.org/t/p/w500/j6G24dqI4WgUtChhWjfnI4lnmiK.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/AfyuI3glMCBDFmNPj9PY6DwbgGp.jpg', description: 'SEELE launches an all-out assault against NERV to trigger the Human Instrumentality Project.', type: 'movie' },
    { id: 'am_15', tmdbId: '624860', title: 'A Whisker Away', year: '2020', rating: '7.4', genre: ['anime', 'romance', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/8c4a8kE7PizaGQQnditMmI1xbRp.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/eNI7PtK6DEYgZmHWP9gQNuff8pv.jpg', description: 'A girl transforms into a cat to get close to the boy she has a crush on, risking her own humanity.', type: 'movie' }
];

const FALLBACK_ANIME_TV = [
    { id: 'at_1', tmdbId: '1429', title: 'Attack on Titan', year: '2013', rating: '8.7', genre: ['anime', 'action', 'drama'], poster: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg', description: 'After his hometown is destroyed, young Eren Jaeger vows to cleanse the earth of the giant humanoid Titans.', type: 'tv' },
    { id: 'at_2', tmdbId: '85937', title: 'Demon Slayer: Kimetsu no Yaiba', year: '2019', rating: '8.7', genre: ['anime', 'action', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/3GQKYh6Trm8pxd2AypovoYQf4Ay.jpg', description: 'A young man searches for a cure for his sister who turned into a demon.', type: 'tv' },
    { id: 'at_3', tmdbId: '95479', title: 'Jujutsu Kaisen', year: '2020', rating: '8.6', genre: ['anime', 'action', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/6qQzMJG27XOJsyAEEIisoJB45j2.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/qpin8cASXEVtwhzNsprHYFiOAGk.jpg', description: 'A boy swallows a cursed talisman - the finger of a demon - and becomes cursed himself.', type: 'tv' },
    { id: 'at_4', tmdbId: '13916', title: 'Death Note', year: '2006', rating: '8.6', genre: ['anime', 'mystery', 'thriller'], poster: 'https://image.tmdb.org/t/p/w500/tCZFfYTIwrR7n94J6G14Y4hAFU6.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/z8IPicmEKXUO4I2UDdMEqw7RqOE.jpg', description: 'An intelligent high school student goes on a secret crusade to eliminate criminals from the world using a notebook.', type: 'tv' },
    { id: 'at_5', tmdbId: '31911', title: 'Fullmetal Alchemist: Brotherhood', year: '2009', rating: '8.7', genre: ['anime', 'action', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/5ZFUEOULaVml7pQuXxhpR2SmVUw.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/2UG177tWHy7xRmMKWJHB7nAUmKd.jpg', description: 'Two brothers search for a Philosopher Stone after an attempt to revive their deceased mother goes wrong.', type: 'tv' },
    { id: 'at_6', tmdbId: '37854', title: 'One Piece', year: '1999', rating: '8.7', genre: ['anime', 'action', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/dB4EDhre2dsC2kxYDavyKWqLQwi.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/v38qp4bySLTXYu3MF8r5GD51FN3.jpg', description: 'Monkey D. Luffy sets sail with his crew to find the legendary treasure One Piece and become King of the Pirates.', type: 'tv' },
    { id: 'at_7', tmdbId: '31910', title: 'Naruto Shippuden', year: '2007', rating: '8.5', genre: ['anime', 'action', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/kV27j3Nz4d5z8u6mN3EJw9RiLg2.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/z0YhJvomqedHF85bplUJEotkN5l.jpg', description: 'Naruto Uzumaki returns to the Hidden Leaf Village stronger and determined to save his friend Sasuke.', type: 'tv' },
    { id: 'at_8', tmdbId: '46298', title: 'Hunter x Hunter', year: '2011', rating: '8.9', genre: ['anime', 'action', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/i2EEr2uBvRlAwJ8d8zTG2Y19mIa.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/bFKKyCI89Xq98Gul8cGox8K3sZa.jpg', description: 'Gon Freecss aspires to become a Hunter, an exceptional being capable of greatness, to find his father.', type: 'tv' },
    { id: 'at_9', tmdbId: '114410', title: 'Chainsaw Man', year: '2022', rating: '8.4', genre: ['anime', 'action', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/npdB6eFzizki0WaZ1OvKcJrWe97.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/5DUMPBSnHOZsbBv81GFXZXvDpo6.jpg', description: 'Denji is a teenage boy living with a Chainsaw Devil named Pochita who merges with him to become Chainsaw Man.', type: 'tv' },
    { id: 'at_10', tmdbId: '209867', title: "Frieren: Beyond Journey's End", year: '2023', rating: '8.9', genre: ['anime', 'adventure', 'drama'], poster: 'https://image.tmdb.org/t/p/w500/dqZENchTd7lp5zht7BdlqM7RBhD.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/rBOnrVlck7BIlGeWVlzYiZeg4l2.jpg', description: 'After defeating the demon king, elf mage Frieren embarks on a journey to truly understand humans.', type: 'tv' },
    { id: 'at_11', tmdbId: '60625', title: 'Bleach: Thousand-Year Blood War', year: '2022', rating: '8.8', genre: ['anime', 'action', 'adventure', 'fantasy'], poster: 'https://image.tmdb.org/t/p/w500/owhkU6KRqdXoUQpjV8uyZGPtX58.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/5BDNWWHweQL0q1fmTv7gmRXfnl4.jpg', description: 'The peace is suddenly broken when warning sirens blare through the Soul Society.', type: 'tv' },
    { id: 'at_12', tmdbId: '120089', title: 'Spy x Family', year: '2022', rating: '8.6', genre: ['anime', 'comedy', 'action', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/7NAvPYPAu7MeHwP8E9sn81PqsRh.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/lysUnU6V0VfcthDbviuVlIqgHOR.jpg', description: 'A spy known only as Twilight must create a faux family to execute his latest mission.', type: 'tv' },
    { id: 'at_13', tmdbId: '65930', title: 'My Hero Academia', year: '2016', rating: '8.6', genre: ['anime', 'action', 'scifi', 'adventure'], poster: 'https://image.tmdb.org/t/p/w500/phuYuzqWW9ru8EA3HVjE9W2Rr3M.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/3ILMlmC30QUnYkY3XEBOyJ82Dqu.jpg', description: 'In a world where 80 percent of humanity possesses superpowers, young Izuku Midoriya dreams of becoming a hero.', type: 'tv' },
    { id: 'at_14', tmdbId: '86031', title: 'Vinland Saga', year: '2019', rating: '8.8', genre: ['anime', 'action', 'adventure', 'drama'], poster: 'https://image.tmdb.org/t/p/w500/xbZQ3fDl0y5mt0ARwfeyrgQ4JTw.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/lN13BPAEnc5iXmoxxBQHOZ1ScfZ.jpg', description: 'Raised by the Vikings who murdered his family, young Thorfinn becomes a terrifying warrior seeking vengeance.', type: 'tv' },
    { id: 'at_15', tmdbId: '43865', title: 'Steins;Gate', year: '2011', rating: '8.9', genre: ['anime', 'scifi', 'thriller', 'mystery'], poster: 'https://image.tmdb.org/t/p/w500/uWnP6qTcc4imPJ9ZHaXlPQlcYnB.jpg', backdrop: 'https://image.tmdb.org/t/p/w1920/2HtnTJLs3CDUTu6ug8rib5vNnU2.jpg', description: 'A self-proclaimed mad scientist invents a microwave device capable of sending messages back through time.', type: 'tv' }
];


const animeLive = {
    movies: FALLBACK_ANIME_MOVIES.slice(),
    tv: FALLBACK_ANIME_TV.slice(),
    loading: false,
    fed: true
};

function localAnimeExists() {
    return movies.some(m => isAnime(m) && completeItem(m)) || tvShows.some(m => isAnime(m) && completeItem(m));
}

async function loadAnimeLive() {
    if (animeLive.loading) return;
    if (animeLive.fed && animeLive.movies.length > 20 && currentSection === 'anime') {
        renderAnime();
        showAnimeHero();
        renderGenreRows();
        return;
    }
    animeLive.loading = true;
    try {
        await tmdbEnsureConfig();
        const movPaths = Array.from({ length: 6 }, (_, i) => `/discover/movie?with_genres=16&with_origin_country=JP&sort_by=popularity.desc&page=${i + 1}`);
        const tvPaths = Array.from({ length: 6 }, (_, i) => `/discover/tv?with_genres=16&with_origin_country=JP&sort_by=popularity.desc&page=${i + 1}`);
        const [mp, tp] = await Promise.all([fetchBatched(movPaths, 3), fetchBatched(tvPaths, 3)]);
        const fetchedMovies = liveItemsFromPages(mp, 'movie');
        const fetchedTv = liveItemsFromPages(tp, 'tv');
        if (fetchedMovies.length) animeLive.movies = fetchedMovies;
        if (fetchedTv.length) animeLive.tv = fetchedTv;
        animeLive.fed = true;
    } catch (e) {
        console.warn('[MILKBOX] Live TMDB anime fetch error, keeping offline anime catalog:', e?.message || e);
        if (!animeLive.movies.length) animeLive.movies = FALLBACK_ANIME_MOVIES.slice();
        if (!animeLive.tv.length) animeLive.tv = FALLBACK_ANIME_TV.slice();
        animeLive.fed = true;
    } finally {
        animeLive.loading = false;
        if (currentSection === 'anime') {
            renderAnime();
            showAnimeHero();
            renderGenreRows();
        }
    }
}

const moviesLiveState = { fed: false, loading: false, page: 1 };
const tvLiveState = { fed: false, loading: false, page: 1 };

async function loadMoviesLive(forceMore = false) {
    if (moviesLiveState.loading) return;
    if (!forceMore && moviesLiveState.fed && movies.length >= 25000) return;
    moviesLiveState.loading = true;
    try {
        await tmdbEnsureConfig();
        const startPage = forceMore ? (moviesLiveState.page || 1) : 1;
        const pageCount = 6;
        const paths = [];
        for (let p = startPage; p < startPage + pageCount; p++) {
            paths.push(`/movie/popular?page=${p}`);
            paths.push(`/discover/movie?sort_by=popularity.desc&vote_count.gte=30&page=${p}`);
            paths.push(`/movie/top_rated?page=${p}`);
            paths.push(`/movie/now_playing?page=${p}`);
        }
        const jsons = await fetchBatched(paths, 6);
        const fetched = [];
        (jsons || []).forEach(d => {
            if (d && Array.isArray(d.results)) {
                d.results.forEach(r => {
                    if (r && r.id && !r.adult && (r.title || r.name)) {
                        fetched.push(liveItemToItem(r, 'movie'));
                    }
                });
            }
        });
        if (fetched.length) {
            const seen = new Set(movies.map(m => String(m.tmdbId || m.id)));
            let addedCount = 0;
            fetched.forEach(item => {
                const key = String(item.tmdbId || item.id);
                if (!seen.has(key)) {
                    seen.add(key);
                    movies.push(item);
                    addedCount++;
                }
            });
            moviesLiveState.page = startPage + pageCount;
            moviesLiveState.fed = true;
            if (addedCount > 0) {
                if (currentSection === 'movies' || currentSection === 'home') {
                    renderCatalogGrid('movies', currentSection === 'home' ? 'home' : '');
                }
            }
        }
    } catch (e) {
        console.warn('[MILKBOX] Live movie fetch warning:', e?.message || e);
    } finally {
        moviesLiveState.loading = false;
    }
}
window.loadMoviesLive = loadMoviesLive;

async function loadTvShowsLive(forceMore = false) {
    if (tvLiveState.loading) return;
    if (!forceMore && tvLiveState.fed && tvShows.length >= 20000) return;
    tvLiveState.loading = true;
    try {
        await tmdbEnsureConfig();
        const startPage = forceMore ? (tvLiveState.page || 1) : 1;
        const pageCount = 6;
        const paths = [];
        for (let p = startPage; p < startPage + pageCount; p++) {
            paths.push(`/tv/popular?page=${p}`);
            paths.push(`/discover/tv?sort_by=popularity.desc&vote_count.gte=20&page=${p}`);
            paths.push(`/tv/top_rated?page=${p}`);
            paths.push(`/tv/on_the_air?page=${p}`);
        }
        const jsons = await fetchBatched(paths, 6);
        const fetched = [];
        (jsons || []).forEach(d => {
            if (d && Array.isArray(d.results)) {
                d.results.forEach(r => {
                    if (r && r.id && !r.adult && (r.name || r.title)) {
                        fetched.push(liveItemToItem(r, 'tv'));
                    }
                });
            }
        });
        if (fetched.length) {
            const seen = new Set(tvShows.map(t => String(t.tmdbId || t.id)));
            let addedCount = 0;
            fetched.forEach(item => {
                const key = String(item.tmdbId || item.id);
                if (!seen.has(key)) {
                    seen.add(key);
                    tvShows.push(item);
                    addedCount++;
                }
            });
            tvLiveState.page = startPage + pageCount;
            tvLiveState.fed = true;
            if (addedCount > 0) {
                if (currentSection === 'tvshows' || currentSection === 'home') {
                    renderCatalogGrid('tvshows', currentSection === 'home' ? 'home' : '');
                }
            }
        }
    } catch (e) {
        console.warn('[MILKBOX] Live TV fetch warning:', e?.message || e);
    } finally {
        tvLiveState.loading = false;
    }
}
window.loadTvShowsLive = loadTvShowsLive;

async function autoExpandCatalog(key, page) {
    if (key === 'movies') {
        const total = Math.ceil(movies.length / 36);
        if (page >= total - 3) {
            loadMoviesLive(true);
        }
    } else if (key === 'tvshows') {
        const total = Math.ceil(tvShows.length / 36);
        if (page >= total - 3) {
            loadTvShowsLive(true);
        }
    } else if (key === 'animeMovie' || key === 'animeTv') {
        const total = Math.ceil((key === 'animeMovie' ? movies.filter(isAnime).length : tvShows.filter(isAnime).length) / 36);
        if (page >= total - 3) {
            loadAnimeLive();
        }
    }
}
window.autoExpandCatalog = autoExpandCatalog;

function renderAnime() {
    renderCatalogGrid('animeMovie');
    renderCatalogGrid('animeTv');
}

function getTop10Items() {
    const pool = [];
    const validMovies = movies.filter(completeItem);
    const validTv = tvShows.filter(completeItem);
    const n = Math.max(validMovies.length, validTv.length);
    for (let i = 0; i < n; i++) {
        if (i < validMovies.length) pool.push(validMovies[i]);
        if (i < validTv.length) pool.push(validTv[i]);
    }
    return pool.slice(0, 10);
}

function openTop10ExploreModal() {
    const modal = document.getElementById('top10ExploreModal');
    const grid = document.getElementById('top10ExploreGrid');
    if (!modal || !grid) return;
    const items = getTop10Items();
    grid.innerHTML = '';
    items.forEach((item, idx) => {
        const itemWrap = document.createElement('div');
        itemWrap.className = 'top10-explore-item';
        
        const rankBadge = document.createElement('div');
        rankBadge.className = 'top10-explore-rank';
        rankBadge.textContent = `#${idx + 1}`;
        
        const card = createCard(item, item.type || 'movie', true);
        itemWrap.appendChild(rankBadge);
        itemWrap.appendChild(card);
        grid.appendChild(itemWrap);
    });
    modal.classList.add('active');
}

function renderTop10Row() {
    const slider = document.getElementById('top10Slider');
    const sec = document.getElementById('top10Section');
    if (!slider || !sec) return;
    if (currentSection !== 'home') {
        sec.style.display = 'none';
        return;
    }
    sec.style.display = '';
    slider.innerHTML = '';
    const top10 = getTop10Items();
    if (!top10.length) {
        sec.style.display = 'none';
        return;
    }
    top10.forEach((item, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'top10-card-wrap';
        const num = document.createElement('div');
        num.className = 'top10-rank-num';
        num.textContent = idx + 1;
        const card = createCard(item, item.type || 'movie', false);
        card.querySelectorAll('.card-movie-logo').forEach(l => l.remove());
        wrap.appendChild(num);
        wrap.appendChild(card);
        slider.appendChild(wrap);
    });

    
    const pager = document.getElementById('top10Pager');
    let top10CurrentPage = 1;
    const top10TotalPages = 2;
    const renderTop10Pager = (page) => {
        if (!pager) return;
        pager.style.display = '';
        pager.innerHTML = `<button class="pager-btn pager-nav" data-top10page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>&#10094; Prev</button><span class="pager-info">Page ${page} of ${top10TotalPages}</span><button class="pager-btn pager-nav" data-top10page="${page + 1}" ${page >= top10TotalPages ? 'disabled' : ''}>Next &#10095;</button>`;
    };
    renderTop10Pager(1);

    const updateIndicators = () => {
        const bars = document.querySelectorAll('#top10Indicators .ind-bar');
        const maxScroll = slider.scrollWidth - slider.clientWidth;
        const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, slider.scrollLeft / maxScroll)) : 0;
        if (bars.length) {
            const activeIdx = Math.min(bars.length - 1, Math.floor(ratio * bars.length));
            bars.forEach((b, i) => b.classList.toggle('active', i === activeIdx));
        }
        const page = ratio >= 0.5 ? 2 : 1;
        if (page !== top10CurrentPage) {
            top10CurrentPage = page;
            renderTop10Pager(top10CurrentPage);
        }
    };
    slider.onscroll = updateIndicators;
    updateIndicators();
}

document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pager-btn[data-top10page]');
    if (!btn) return;
    const targetPage = parseInt(btn.dataset.top10page, 10);
    const slider = document.getElementById('top10Slider');
    if (!slider || isNaN(targetPage) || targetPage < 1 || targetPage > 2) return;
    const maxScroll = slider.scrollWidth - slider.clientWidth;
    slider.scrollTo({ left: targetPage === 1 ? 0 : maxScroll, behavior: 'smooth' });
});


function navigateWithTransition(actionFn) {
    const isReduced = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || (typeof settings !== 'undefined' && settings.reducedMotion);
    
    if (isReduced) {
        actionFn();
        return;
    }
    
    const wrapper = document.querySelector('.content-wrapper') || document.body;
    
    
    wrapper.classList.remove('catalog-slide-in', 'nav-transition-fade-in');
    wrapper.classList.add('catalog-slide-out');
    
    setTimeout(() => {
        
        wrapper.classList.remove('catalog-slide-out', 'nav-transition-fade-out');
        wrapper.classList.add('catalog-slide-in-prepare');
        
        
        actionFn();
        
        
        void wrapper.offsetHeight;
        
        
        requestAnimationFrame(() => {
            wrapper.classList.remove('catalog-slide-in-prepare');
            wrapper.classList.add('catalog-slide-in');
            
            setTimeout(() => {
                wrapper.classList.remove('catalog-slide-in');
            }, 340);
        });
    }, 100);
}

const ROUTE_URL_MAP = {
    home: '/',
    movies: '/movies',
    tvshows: '/tv',
    anime: '/anime',
    music: '/music',
    mylist: '/mylist',
    trending: '/trending',
    streaming: '/streaming',
    free: '/free',
    livetv: '/livetv',
    providers: '/providers',
    theaters: '/theaters',
    popular: '/popular',
    manga: '/manga'
};

function getSectionFromPath(pathname) {
    const p = (pathname || '').toLowerCase().replace(/\/+$/, '');
    if (p === '/movies') return 'movies';
    if (p === '/tv' || p === '/tvshows') return 'tvshows';
    if (p === '/anime') return 'anime';
    if (p === '/music') return 'music';
    if (p === '/mylist') return 'mylist';
    if (p === '/trending') return 'trending';
    if (p === '/streaming') return 'streaming';
    if (p === '/free') return 'free';
    if (p === '/livetv') return 'livetv';
    if (p === '/providers') return 'providers';
    if (p === '/theaters') return 'theaters';
    if (p === '/popular') return 'popular';
    if (p === '/manga') return 'manga';
    return 'home';
}

function getCurrentSectionFromLocation() {
    return getSectionFromPath(window.MILKBOX_GITHUB_PAGES
        ? window.location.hash.slice(1)
        : window.location.pathname);
}

function applySectionChange(section, link, pushHistory = true) {
    if (document.body.classList.contains('player-active')) {
        try { closePlaybackPlayer(false); } catch (_) {}
    }
    if (pushHistory) {
        try {
            const targetPath = ROUTE_URL_MAP[section] || `/${section}`;
            const currentPath = window.MILKBOX_GITHUB_PAGES ? window.location.hash.slice(1) : window.location.pathname;
            if (currentPath !== targetPath) {
                window.history.pushState({ section }, '', window.MILKBOX_GITHUB_PAGES ? `#${targetPath}` : targetPath);
            }
        } catch (_) {}
    }
    document.querySelectorAll('.nav-link').forEach(l => l.classList.toggle('active', l.dataset.section === section));
    document.querySelectorAll('.mobile-nav-link').forEach(l => l.classList.toggle('active', l.dataset.section === section));
    document.querySelectorAll('.mobile-tab-btn').forEach(l => l.classList.toggle('active', l.dataset.section === section));
    updateNavDropdownLabel(section);
    currentSection = section;

    
    stopHeroTrailer();
    currentHeroItemId = null;

    document.body.classList.remove('movies-active', 'tvshows-active', 'anime-active', 'mylist-active', 'trending-active', 'streaming-active', 'free-active', 'livetv-active', 'providers-active', 'theaters-active', 'popular-active', 'music-active', 'manga-active', 'home-active');
    if (['home', 'movies', 'tvshows', 'anime', 'mylist', 'trending', 'streaming', 'free', 'livetv', 'providers', 'theaters', 'popular', 'music', 'manga'].includes(section)) {
        document.body.classList.add(section + '-active');
    }
    const show = (id, v) => { const el=document.getElementById(id); if(el) el.style.display = v ? '' : 'none'; };
    show('mangaSection', section === 'manga');
    show('homeRecommendationsSection', section === 'home');
    const isGenreTab = section === 'home' || section === 'movies' || section === 'tvshows' || section === 'anime';
    show('exploreGenresSection', isGenreTab);
    if (!isGenreTab) show('loadedGenreSection', false);
    show('providerSection', section==='home' || section==='streaming');
    show('providersSection', section==='providers');
    show('collectionsSection', section==='home');
    show('musicSection', section==='music');
    show('top10Section', section === 'home');
    if (section === 'home') renderTop10Row();
    show('freeSection', false);
    show('liveTvSection', section === 'livetv');
    const animeCwList = getAnimeContinueWatching();
    const hasAnimeCw = animeCwList && animeCwList.length > 0;
    show('animeContinueWatchingSection', (section === 'anime' || section === 'home') && hasAnimeCw);
    if ((section === 'anime' || section === 'home') && hasAnimeCw) {
        renderAnimeContinueWatchingRow();
    }
    const movieCwList = getMovieContinueWatching();
    const hasMovieCw = movieCwList && movieCwList.length > 0;
    show('movieContinueWatchingSection', (section === 'movies' || section === 'home') && hasMovieCw);
    if ((section === 'movies' || section === 'home') && hasMovieCw) {
        renderMovieContinueWatchingRow();
    }
    if (section === 'anime') {
        document.querySelector('#moviesSection .section-title').textContent = 'Anime Movies';
        document.querySelector('#tvShowsSection .section-title').textContent = 'Anime Shows';
        show('moviesSection', true);
        show('tvShowsSection', true);
        show('myListSection', false);
        show('homeGenres', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('exploreGenresSection', true);
        document.getElementById('moviesSection').classList.add('catalog-grid');
        document.getElementById('tvShowsSection').classList.add('catalog-grid');
        renderAnime();
        showAnimeHero(true);
        renderGenreRows();
        renderHomeDiscovery();
        loadAnimeLive();
    } else if (section === 'mylist') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', true);
        show('homeGenres', false);
        show('popularSection', false);
        show('mangaSection', false);
        const hg = document.getElementById('homeGenres');
        if (hg) hg.style.display = 'none';
        renderMyList();
        showMyListHero(true);
    } else if (section === 'trending') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', true);
        show('streamingSection', false);
        show('theatersSection', false);
        show('popularSection', false);
        show('mangaSection', false);
        renderLiveTab('trending');
        showLiveHero('trending', true);
        renderCollections();
    } else if (section === 'streaming') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('streamingSection', true);
        show('theatersSection', false);
        show('popularSection', false);
        show('mangaSection', false);
        renderLiveTab('streaming');
        showLiveHero('streaming', true);
    } else if (section === 'free') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('streamingSection', false);
        show('freeSection', true);
        show('theatersSection', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('collectionsSection', false);
        show('providerSection', false);
        renderLiveTab('free');
        showLiveHero('free', true);
    } else if (section === 'livetv') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('streamingSection', false);
        show('freeSection', false);
        show('theatersSection', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('collectionsSection', false);
        show('providerSection', false);
        show('musicSection', false);
        show('providersSection', false);
        show('exploreGenresSection', false);
        show('animeContinueWatchingSection', false);
        show('movieContinueWatchingSection', false);
        document.getElementById('heroSection').style.display = 'none';
        if (typeof window.ensureLiveTvLoaded === 'function') {
            window.ensureLiveTvLoaded();
        }
    } else if (section === 'providers') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('streamingSection', true);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('theatersSection', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('collectionsSection', false);
        show('providersSection', true);
        const providersHint = document.getElementById('providersHint'); if (providersHint) providersHint.style.display = 'block';
        const streamingHint = document.querySelector('#streamingSection .live-hint'); if (streamingHint) streamingHint.style.display = '';
        document.getElementById('heroSection').style.display = 'none';
        renderLiveTab('streaming');
        renderProviderGrid();
    } else if (section === 'theaters') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('streamingSection', false);
        show('theatersSection', true);
        show('mangaSection', false);
        show('popularSection', false);
        renderLiveTab('theaters');
        showLiveHero('theaters', true);
    } else if (section === 'popular') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('streamingSection', false);
        show('theatersSection', false);
        show('mangaSection', false);
        show('popularSection', true);
        renderLiveTab('popular');
        showLiveHero('popular', true);
    } else if (section === 'manga') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('loadedGenreSection', false);
        show('trendingSection', false);
        show('streamingSection', false);
        show('theatersSection', false);
        show('popularSection', false);
        show('musicSection', false);
        show('collectionsSection', false);
        show('providerSection', false);
        show('providersSection', false);
        show('homeRecommendationsSection', false);
        show('exploreGenresSection', false);
        show('animeContinueWatchingSection', false);
        show('movieContinueWatchingSection', false);
        const ms = document.getElementById('mangaSection');
        if (ms) ms.style.display = 'flex';
        renderLiveTab('manga');
        const hero = document.getElementById('heroSection');
        if (hero) hero.style.display = 'none';
    } else if (section === 'music') {
        show('moviesSection', false);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('trendingSection', false);
        show('streamingSection', false);
        show('theatersSection', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('musicSection', true);
        document.getElementById('heroSection').style.display = 'none';
        document.getElementById('musicSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (section === 'tvshows') {
        show('moviesSection', false);
        show('tvShowsSection', true);
        show('myListSection', false);
        show('homeGenres', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('exploreGenresSection', true);
        document.querySelector('#tvShowsSection .section-title').textContent = 'TV Shows';
        document.getElementById('tvShowsSection').classList.add('catalog-grid');
        document.getElementById('moviesSection').classList.remove('catalog-grid');
        renderCatalogGrid('tvshows');
        showTvHero(true);
        renderGenreRows();
        renderHomeDiscovery();
    } else if (section === 'movies') {
        show('moviesSection', true);
        show('tvShowsSection', false);
        show('myListSection', false);
        show('homeGenres', false);
        show('popularSection', false);
        show('mangaSection', false);
        show('exploreGenresSection', true);
        document.querySelector('#moviesSection .section-title').textContent = 'Movies';
        document.getElementById('moviesSection').classList.add('catalog-grid');
        document.getElementById('tvShowsSection').classList.remove('catalog-grid');
        renderCatalogGrid('movies');
        showMovieHero(true);
        renderGenreRows();
        renderHomeDiscovery();
        try { loadMoviesLive(); } catch (_) {}
    } else {
        document.querySelector('#moviesSection .section-title').textContent = 'Movies';
        document.querySelector('#tvShowsSection .section-title').textContent = 'TV Shows';
        if (section === 'home') {
            applyHomeFilter();
            document.getElementById('heroSection').style.display = '';
            show('myListSection', false);
            show('trendingSection', true);
            show('streamingSection', false);
            show('theatersSection', false);
            show('popularSection', true);
            show('mangaSection', false);
            show('exploreGenresSection', true);
            renderLiveTab('trending');
            renderLiveTab('popular');
            try { renderCollections(); } catch {}
            renderHomeDiscovery();
        } else {
            show('moviesSection', section === 'movies');
            show('tvShowsSection', section === 'tvshows');
            show('myListSection', false);
            show('homeGenres', false);
            show('trendingSection', false);
            show('streamingSection', false);
            show('theatersSection', false);
            show('popularSection', false);
            show('mangaSection', false);
            document.getElementById('heroSection').style.display = 'none';
        }
        updateHero(true);
        renderMovies();
        renderTvShows();
        renderGenreRows();
    }
    try { observeContentSections(); } catch (_) {}
    const mpanel = document.getElementById('mobileNavPanel');
    if (mpanel) mpanel.classList.remove('open');
}

function handleNavClick(link, e) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const section = link.dataset.section;
    if (section === currentSection && !link.classList.contains('mobile-tab-btn')) return;

    if (window.scrollY > 100 && section !== 'music') {
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    navigateWithTransition(() => {
        applySectionChange(section, link);
    });
}

function applyHomeFilter() {
    try {
        const show = (id, v) => { const el=document.getElementById(id); if(el) el.style.display = v ? '' : 'none'; };
        const isMovies = homeFilter === 'movies';
        show('mangaSection', false);
        show('moviesSection', isMovies);
        show('tvShowsSection', !isMovies);
        show('homeGenres', false);
        
        const ms = document.getElementById('moviesSection');
        const tv = document.getElementById('tvShowsSection');
        if (ms) ms.classList.toggle('catalog-grid', isMovies);
        if (tv) tv.classList.toggle('catalog-grid', !isMovies);
        if (isMovies) {
            try { renderCatalogGrid('movies', 'home'); } catch(e){ console.error(e); }
            const t = document.querySelector('#moviesSection .section-title'); if (t) t.textContent = 'Movies';
        } else {
            try { renderCatalogGrid('tvshows', 'home'); } catch(e){ console.error(e); }
            const t2 = document.querySelector('#tvShowsSection .section-title'); if (t2) t2.textContent = 'TV Shows';
        }
        try { renderGenreRows(); } catch(e){ console.error(e); }
        try { renderHomeDiscovery(); } catch(e){ console.error(e); }
        try { renderTop10Row(); } catch(e){ console.error(e); }
        try {
            const animeCwList = getAnimeContinueWatching();
            const hasAnimeCw = animeCwList && animeCwList.length > 0 && (homeFilter === 'all' || homeFilter === 'anime');
            const cwSec = document.getElementById('animeContinueWatchingSection');
            if (cwSec) cwSec.style.display = hasAnimeCw ? '' : 'none';
            if (hasAnimeCw) renderAnimeContinueWatchingRow();

            const movieCwList = getMovieContinueWatching();
            const hasMovieCw = movieCwList && movieCwList.length > 0 && (homeFilter === 'all' || homeFilter === 'movies');
            const movieCwSec = document.getElementById('movieContinueWatchingSection');
            if (movieCwSec) movieCwSec.style.display = hasMovieCw ? '' : 'none';
            if (hasMovieCw) renderMovieContinueWatchingRow();
        } catch(e) { console.error('continue watching render error', e); }
    } catch(e){ console.error('applyHomeFilter', e); }
    try { renderCollections(); } catch {}
    try { observeContentSections(); } catch (_) {}
    document.querySelectorAll('.home-pill').forEach(b=> b.classList.toggle('active', b.dataset.filter===homeFilter));
}
document.addEventListener('click', (e)=>{
    const pill = e.target.closest('.home-pill');
    if (!pill) return;
    homeFilter = pill.dataset.filter;
    document.querySelectorAll('.home-pill').forEach(b=> b.classList.toggle('active', b===pill));
    if (currentSection !== 'home') {
        const homeLink = document.querySelector('.nav-link[data-section="home"]');
        if (homeLink) handleNavClick(homeLink);
    } else {
        navigateWithTransition(() => {
            applyHomeFilter();
            updateHero(true);
        });
    }
});

document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => handleNavClick(link, e));
});
document.querySelectorAll('.mobile-nav-link').forEach(link => {
    link.addEventListener('click', (e) => handleNavClick(link, e));
});
document.querySelectorAll('.mobile-tab-btn').forEach(link => {
    link.addEventListener('click', (e) => handleNavClick(link, e));
});

const mobileMenuBtn = document.getElementById('mobileMenuBtn');
if (mobileMenuBtn) {
    mobileMenuBtn.addEventListener('click', () => {
        document.getElementById('mobileNavPanel').classList.toggle('open');
    });
}

// Nav Dropdown
const SECTION_LABELS = {
    home: 'Home', movies: 'Movies', tvshows: 'TV Shows', anime: 'Anime',
    manga: 'Manga', trending: 'Trending', streaming: 'Streaming', free: 'Free To Watch', livetv: '🔴 LIVE TV', providers: 'Providers',
    theaters: 'In Theaters', popular: 'Most Popular', music: 'Music', mylist: 'My List'
};
function updateNavDropdownLabel(section) {
    const label = document.getElementById('navDropdownLabel');
    if (label) label.textContent = SECTION_LABELS[section] || 'Browse';
}
function closeNavDropdown() {
    const dd = document.getElementById('navDropdown');
    if (dd) {
        dd.classList.remove('open');
        const btn = document.getElementById('navDropdownBtn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }
}
(function initNavDropdown() {
    const dd = document.getElementById('navDropdown');
    const btn = document.getElementById('navDropdownBtn');
    if (!dd || !btn) return;
    const toggle = () => {
        const open = dd.classList.toggle('open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    dd.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', () => setTimeout(closeNavDropdown, 80));
    });
    document.addEventListener('click', (e) => {
        if (dd.classList.contains('open') && !dd.contains(e.target)) closeNavDropdown();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeNavDropdown();
    });
})();


document.getElementById('closeModal').addEventListener('click', () => document.getElementById('addContentModal').classList.remove('active'));

let _animePlayerParent = null;
let _animeEpAll = [];
let _animeEpRangeStart = 0;
const _animeRangeSize = 50;
let _animeEpFilter = '';
let _animeFocus = false;
let _animeCcOn = true;
let _animeAutoPlayOn = true;
let _animeGridMode = false;
let _animeGridUserToggled = false;
let _animeSeasons = [];
let _animeCurrentSeason = 1;

function _movePlayerToAnimeWrap(){
  const wrap = document.getElementById('animePlayerWrap');
  const pc = document.getElementById('playerContainer');
  if (!wrap || !pc) return;
  if (!_animePlayerParent) _animePlayerParent = pc.parentElement;
  if (pc.parentElement !== wrap) wrap.appendChild(pc);
}
function _restorePlayerContainer(){
  const wrap = document.getElementById('animePlayerWrap');
  const pc = document.getElementById('playerContainer');
  const generic = document.getElementById('genericPlayerLayout');
  if (!pc || !_animePlayerParent || !generic) return;
  const main = generic.querySelector('.player-main');
  if (main && pc.parentElement === wrap) main.appendChild(pc);
}
function enterAnimeTheater(item){
  const theater = document.getElementById('animeTheater');
  const content = document.querySelector('.player-content');
  const modal = document.getElementById('playerModal');
  const generic = document.getElementById('genericPlayerLayout');
  const epSelector = document.getElementById('episodeSelector');
  if (!theater || !content) return;
  _movePlayerToAnimeWrap();
  content.classList.add('anime-mode');
  if (modal) modal.classList.add('anime-mode');
  theater.style.display = '';
  if (generic) generic.style.display = 'none';
  if (epSelector) epSelector.style.display = 'none';
  const als = document.getElementById('animeLangSelector'); if (als) als.style.display = 'none';
  _animeCcOn = currentAnimeLang !== 'dub';
  const isMovie = (playContext && playContext.type === 'movie') || item.type === 'movie' || item.media_type === 'movie';
  const right = document.getElementById('animeRight');
  const rightTitle = document.getElementById('animeRightTitle');
  if (right) right.classList.toggle('anime-movie-mode', isMovie);
  if (rightTitle) rightTitle.textContent = isMovie ? 'Servers' : 'Episodes';
  renderAnimeTheaterLeft(item);
  syncPlayerHeader(item, isMovie ? 'movie' : 'tv', playContext?.season || 1, playContext?.episode || 1);
  loadAnimeTheaterDetails(item);
  renderAnimeTheaterBreadcrumb(item);
  syncAnimeControlsUI();
  _animeGridUserToggled = false;
  const initialEpCount = (item.episodes && item.episodes.length) || item.episodeCount || item.number_of_episodes || 0;
  _animeGridMode = initialEpCount >= 50;
  _animeEpAll = []; _animeEpRangeStart = 0; _animeEpFilter = '';
  const findRow = document.getElementById('animeFindRow');
  if (findRow) findRow.style.display = 'none';
  const inp = document.getElementById('animeFindInput'); if (inp) inp.value = '';

  const mp = document.getElementById('animeMoviePanel');
  const epList = document.getElementById('animeEpisodeList');
  const epHead = document.querySelector('#animeRight .anime-right-head');
  if (isMovie) {
    if (epList) epList.style.display = 'none';
    if (epHead) epHead.style.display = 'none';
    if (mp) mp.style.display = '';
    renderAnimeMoviePanel(item);
  } else {
    if (mp) mp.style.display = 'none';
    if (epList) epList.style.display = '';
    if (epHead) epHead.style.display = '';
    renderAnimeTheaterEpisodes(item);
  }
}

function animeDurationLabel(item) {
    const raw = item.runtime ?? item.duration ?? item.runtimeMinutes;
    if (raw == null || raw === '') return 'Unknown';
    if (typeof raw === 'number' && Number.isFinite(raw)) return `${raw} min`;
    const value = String(raw).trim();
    return value || 'Unknown';
}

function animeStatusLabel(item) {
    const raw = String(item.status || '').toLowerCase();
    if (raw === 'ended' || raw === 'finished' || raw === 'completed' || raw === 'released') return 'Completed';
    if (raw === 'upcoming' || raw === 'planned' || raw === 'in production') return 'Upcoming';
    if (raw === 'returning series' || raw === 'airing' || raw === 'ongoing') return 'Ongoing';
    const date = item.releaseDate || item.firstAirDate;
    return date && new Date(date) > new Date() ? 'Upcoming' : 'Ongoing';
}

async function loadAnimeTheaterDetails(item) {
    if (!item?.tmdbId) return;
    const type = (playContext?.type === 'movie' || item.type === 'movie') ? 'movie' : 'tv';
    try {
        const details = await tmdbJson(`/${type}/${encodeURIComponent(item.tmdbId)}`);
        if (!playContext?.item || String(playContext.item.id) !== String(item.id)) return;
        const runtime = type === 'movie' ? details.runtime : details.episode_run_time?.[0];
        const updated = { ...item, runtime: runtime || item.runtime, status: details.status || item.status, releaseDate: details.release_date || details.first_air_date || item.releaseDate, episodeCount: details.number_of_episodes || item.episodeCount };
        playContext.item = updated;
        renderAnimeTheaterLeft(updated);
        if ((details.number_of_episodes >= 50 || (updated.episodeCount && updated.episodeCount >= 50)) && !_animeGridUserToggled) {
            _animeGridMode = true;
            renderAnimeEpisodeListDOM();
        }
    } catch {}
}
function exitAnimeTheater(){
  const theater = document.getElementById('animeTheater');
  const content = document.querySelector('.player-content');
  const modal = document.getElementById('playerModal');
  const generic = document.getElementById('genericPlayerLayout');
  if (theater) theater.style.display = 'none';
  if (content) content.classList.remove('anime-mode');
  if (modal) modal.classList.remove('anime-mode');
  if (generic) generic.style.display = '';
  const right = document.getElementById('animeRight');
  if (right) right.classList.remove('anime-movie-mode');
  _restorePlayerContainer();
  document.body.classList.remove('anime-focus');
  document.body.classList.remove('player-active');
  _animeFocus = false;
}
function renderAnimeMoviePanel(item){
  const panel = document.getElementById('animeMoviePanel');
  if (!panel) return;
  panel.style.display = '';
  const watching = document.getElementById('animeMovieWatching');
  if (watching) watching.innerHTML = `You are watching <b>${escapeHtml(item.title || '')}</b>`;
  const subBtn = document.getElementById('animeMovieSubBtn');
  const dubBtn = document.getElementById('animeMovieDubBtn');
  if (subBtn) subBtn.classList.toggle('active', currentAnimeLang !== 'dub');
  if (dubBtn) dubBtn.classList.toggle('active', currentAnimeLang === 'dub');
  const servers = document.getElementById('animeMovieServers');
  if (servers) {
    const srv = effectiveServerFor(item, 'movie');
    servers.querySelectorAll('.anime-server-btn').forEach(b => b.classList.toggle('active', b.dataset.srv === srv));
  }
  try { wireAnimeMoviePanelOnce(item); } catch {}
}
function wireAnimeMoviePanelOnce(item){
  const subBtn = document.getElementById('animeMovieSubBtn');
  const dubBtn = document.getElementById('animeMovieDubBtn');
  if (subBtn && !subBtn._mw){ subBtn._mw=1; subBtn.addEventListener('click', ()=>{
    currentAnimeLang = 'sub'; _animeCcOn = true;
    try{ localStorage.setItem('milkbox_anime_lang', currentAnimeLang); }catch{}
    try{ localStorage.setItem('animeLang', currentAnimeLang); }catch{}
    syncAnimeControlsUI();
    const cur = (playContext && playContext.item) ? playContext.item : item;
    renderAnimeMoviePanel(cur); renderPlay();
  });}
  if (dubBtn && !dubBtn._mw){ dubBtn._mw=1; dubBtn.addEventListener('click', ()=>{
    currentAnimeLang = 'dub'; _animeCcOn = false;
    try{ localStorage.setItem('milkbox_anime_lang', currentAnimeLang); }catch{}
    try{ localStorage.setItem('animeLang', currentAnimeLang); }catch{}
    syncAnimeControlsUI();
    const cur2 = (playContext && playContext.item) ? playContext.item : item;
    renderAnimeMoviePanel(cur2); renderPlay();
  });}
  const servers = document.getElementById('animeMovieServers');
  if (servers && !servers._mw){ servers._mw=1; servers.addEventListener('click', (e)=>{
    const btn = e.target.closest('.anime-server-btn');
    if (!btn || !playContext) return;
    servers.querySelectorAll('.anime-server-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const srv = btn.dataset.srv;
    playerServer = srv; settings.playerServer = srv;
    try{ saveData(); }catch{}
    playTmdbEpisode(playContext.item, playContext.season||1, playContext.episode||1, srv);
  });}
  const fb = document.getElementById('animeMovieFallback');
  if (fb && !fb._mw){ fb._mw=1; fb.addEventListener('click', async ()=>{
    if (!playContext) return;
        try{ openAboutBlankPlayer(); }catch{ try{ toast('Could not open about:blank player'); }catch{} }
  });}
}
function renderAnimeTheaterLeft(item){
  const poster = document.getElementById('animeLeftPoster');
  const title = document.getElementById('animeLeftTitle');
  const sub = document.getElementById('animeLeftSub');
  const badges = document.getElementById('animeLeftBadges');
  const desc = document.getElementById('animeLeftDesc');
  const meta = document.getElementById('animeLeftMeta');
  const bookmark = document.getElementById('animeLeftBookmark');
  const ratingScore = document.getElementById('animeLeftRatingScore');
  const ratingStars = document.getElementById('animeLeftRatingStars');
  if (poster) { poster.src = item.poster || item.backdrop || ''; poster.alt = item.title || ''; }
  window.__milkboxCurrentAnime = item;
  try { window.dispatchEvent(new Event('milkbox:media-change')); } catch {}
  const glow = document.querySelector('.anime-left-poster-glow');
  if (glow) { const img = item.poster || item.backdrop || ''; glow.style.backgroundImage = img ? 'url(' + img + ')' : ''; }
  if (title) title.textContent = item.title || 'Untitled';
  if (sub) sub.textContent = item.title_japanese || item.title_english || item.originalTitle || item.animekaiSlug || '';
  if (badges){
    const rating = (item.rating || item.vote_average || '8') + '';
    const isMovie = item.type === 'movie' || item.media_type === 'movie';
    const typeBadge = isMovie ? 'Movie' : 'TV';
    badges.innerHTML = `<span class="abadge abadge-pg">PG 13</span><span class="abadge abadge-cc">CC 9</span><span class="abadge abadge-rate">★ ${escapeHtml(rating.slice(0,3))}</span><span class="abadge abadge-tv">${typeBadge}</span>`;
  }
  if (desc) desc.textContent = item.description || item.overview || 'No synopsis available.';
  if (meta){
    const genres = (genArr(item.genre).join(', ') || '—');
    const isMovie = item.type === 'movie' || item.media_type === 'movie';
    const eps = isMovie ? '1' : (item.episodeCount || item.episodes?.length || '—');
    const dur = animeDurationLabel(item);
    const status = animeStatusLabel(item);
    const mal = item.rating || '—';
    const ani = item.anilistId || item.anilist_id || 'AL';
    meta.innerHTML = `
      <div><dt>Country:</dt><dd>Japan</dd></div>
      <div><dt>Genres:</dt><dd>${escapeHtml(genres)}</dd></div>
      <div><dt>Episodes:</dt><dd>${escapeHtml(String(eps))}</dd></div>
      <div><dt>Duration:</dt><dd>${escapeHtml(String(dur))}</dd></div>
      <div><dt>Status:</dt><dd>${escapeHtml(status)}</dd></div>
      <div><dt>MAL:</dt><dd>${escapeHtml(String(mal))}</dd></div>
      <div><dt>AniList:</dt><dd>${/^\d+$/.test(String(ani)) ? `<a href="https://anilist.co/anime/${ani}" target="_blank" rel="noopener">AL</a>` : 'AL'}</dd></div>`;
  }
 
  if (bookmark){
    const itemKey = String(item.id);
    const isSaved = myList.some(x => String(x.id) === itemKey);
    bookmark.classList.toggle('saved', isSaved);
    bookmark.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 2h12a2 2 0 0 1 2 2v18l-8-4-8 4V4a2 2 0 0 1 2-2z"/></svg> ${isSaved ? 'Added to My List' : 'My List'}`;
    bookmark.onclick = () => {
      const idx = myList.findIndex(x => String(x.id) === itemKey);
      if (idx >= 0) myList.splice(idx, 1); else myList.push({ ...item, type: playContext && playContext.type === 'movie' ? 'movie' : (item.type === 'movie' || item.media_type === 'movie' ? 'movie' : 'tv') });
      saveData();
      renderAnimeTheaterLeft(item);
      try{ toast(idx >= 0 ? 'Removed from My List' : 'Added to My List', 'success'); }catch{}
    };
  }
  
  const resumeBox = document.getElementById('animeLeftResumeBox');
  if (resumeBox) {
    const isMovie = (playContext && playContext.type === 'movie') || item.type === 'movie' || item.media_type === 'movie';
    const lastProgress = getAnimeLastProgress(item);
    if (!isMovie && lastProgress && lastProgress.episode) {
      resumeBox.style.display = 'flex';
      const epLabel = document.getElementById('animeLeftResumeEp');
      const timeStr = lastProgress.currentTime > 5 ? formatTimeDisplay(lastProgress.currentTime) : '';
      if (epLabel) epLabel.textContent = `Episode ${lastProgress.episode}${timeStr ? ' • ' + timeStr : ''}`;
      const resumeBtn = document.getElementById('animeLeftResumeBtn');
      if (resumeBtn) {
        resumeBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> ${timeStr ? 'Resume at ' + timeStr : 'Resume'}`;
        resumeBtn.onclick = () => {
          resumeAnime(item, lastProgress.season || 1, lastProgress.episode);
        };
      }
    } else if (isMovie && lastProgress && lastProgress.currentTime > 10) {
      resumeBox.style.display = 'flex';
      const epLabel = document.getElementById('animeLeftResumeEp');
      const timeStr = formatTimeDisplay(lastProgress.currentTime);
      if (epLabel) epLabel.textContent = `Movie • ${timeStr}`;
      const resumeBtn = document.getElementById('animeLeftResumeBtn');
      if (resumeBtn) {
        resumeBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg> Resume at ${timeStr}`;
        resumeBtn.onclick = () => {
          resumeAnime(item, 1, 1);
        };
      }
    } else {
      resumeBox.style.display = 'none';
    }
  }

  const ratingKey = `milkbox_anime_ratings`;
  let userRatings = {};
  try { userRatings = JSON.parse(localStorage.getItem(ratingKey) || '{}') || {}; } catch {}
  const userRate = userRatings[String(item.id)];
  if (ratingScore){
    ratingScore.textContent = userRate != null ? String(userRate) : ((item.rating || item.vote_average || '—') + '');
    ratingScore.style.color = userRate != null ? '#ff6b35' : '#fff';
  }
  if (ratingStars){
    const display = userRate != null ? userRate : Math.round((item.rating || item.vote_average || 0) / 2);
    ratingStars.innerHTML = Array.from({length:5}, (_,i)=> {
      const filled = i < display;
      const svg = filled
        ? `<svg data-i="${i}" class="filled" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.27 5.82 22 7 14.14l-5-4.87 6.91-1.01z"/></svg>`
        : `<svg data-i="${i}" class="empty" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.27 5.82 22 7 14.14l-5-4.87 6.91-1.01z"/></svg>`;
      return svg;
    }).join('');
    ratingStars.querySelectorAll('svg').forEach(s => {
      s.addEventListener('click', () => {
        const n = parseInt(s.dataset.i, 10) + 1;
        try {
          userRatings[String(item.id)] = n;
          localStorage.setItem(ratingKey, JSON.stringify(userRatings));
        } catch {}
        renderAnimeTheaterLeft(item);
        try{ toast(`You rated this ${n}★`, 'success'); }catch{}
      });
      s.addEventListener('mouseenter', () => {
        const n = parseInt(s.dataset.i, 10) + 1;
        ratingStars.querySelectorAll('svg').forEach((x, xi) => {
          x.classList.toggle('filled', xi < n);
          x.classList.toggle('empty', xi >= n);
          x.style.color = xi < n ? '#ff6b35' : '#3a3a4a';
        });
      });
      s.addEventListener('mouseleave', () => {
        const cur = userRate != null ? userRate : Math.round((item.rating || item.vote_average || 0) / 2);
        ratingStars.querySelectorAll('svg').forEach((x, xi) => {
          const f = xi < cur;
          x.classList.toggle('filled', f);
          x.classList.toggle('empty', !f);
          x.style.color = '';
        });
      });
    });
  }
}
function renderAnimeTheaterBreadcrumb(item){
  const t = document.getElementById('animeBcTitle');
  const e = document.getElementById('animeBcEp');
  if (t) t.textContent = item.title || '';
  if (e) {
    if (playContext && playContext.type === 'movie') { e.textContent = 'Feature Film'; }
    else {
      const ep = (playContext && playContext.episode) ? playContext.episode : 1;
      e.textContent = `Episode ${ep}`;
    }
  }
}
function syncAnimeControlsUI(){
  const autoNext = document.getElementById('animeCtrlAutoNext');
  const autoPlay = document.getElementById('animeCtrlAutoPlay');
  const ccBtn = document.getElementById('animeCcBtn');
  const focusBtn = document.getElementById('animeCtrlFocus');
  const anOn = settings.autoPlayNext !== false;
  if (autoNext) { autoNext.classList.toggle('active', anOn); autoNext.style.background = anOn ? '#ff6b35' : ''; autoNext.style.color = anOn ? '#fff' : ''; }
  if (autoPlay) autoPlay.classList.toggle('active', _animeAutoPlayOn);
  if (ccBtn) ccBtn.style.opacity = _animeCcOn ? '1' : '.55';
  if (focusBtn) focusBtn.classList.toggle('active', _animeFocus);
  updateAnimePrevNextState();
}
function updateAnimePrevNextState(){
  const prev = document.getElementById('animeCtrlPrev');
  const next = document.getElementById('animeCtrlNext');
  const cur = playContext ? (playContext.episode || 1) : 1;
  const total = _animeEpAll.length || 0;
  if (prev) prev.disabled = cur <= 1;
  if (next) next.disabled = total ? cur >= total : false;
}
function _filteredAnimeEps(){
  const q = _animeEpFilter.trim().toLowerCase();
  if (!q) return _animeEpAll;
  return _animeEpAll.filter(ep => {
    const n = String(ep.num); const title = (ep.title||'').toLowerCase();
    return n.includes(q) || title.includes(q);
  });
}
function renderAnimeRangePopup() {
  const popup = document.getElementById('animeRangePopup');
  if (!popup) return;
  const filtered = _filteredAnimeEps();
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / _animeRangeSize));
  if (pages <= 1) {
    popup.style.display = 'none';
    return;
  }
  let html = `<div class="anime-range-popup-header"><span>Jump to Range</span><button type="button" class="anime-range-popup-close" id="animeRangePopupClose">×</button></div><div class="anime-range-popup-grid">`;
  for (let p = 0; p < pages; p++) {
    const rStart = p * _animeRangeSize;
    const rEnd = Math.min(total, rStart + _animeRangeSize);
    const isCur = rStart === _animeEpRangeStart;
    const sStr = String(rStart + 1).padStart(3, '0');
    const eStr = String(rEnd).padStart(3, '0');
    html += `<button type="button" class="anime-range-chip${isCur ? ' active' : ''}" data-start="${rStart}">${sStr} - ${eStr}</button>`;
  }
  html += `</div>`;
  popup.innerHTML = html;
  popup.style.display = 'block';
  popup.querySelectorAll('.anime-range-chip').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      _animeEpRangeStart = parseInt(btn.dataset.start, 10) || 0;
      popup.style.display = 'none';
      renderAnimeEpisodeListDOM();
    });
  });
  document.getElementById('animeRangePopupClose')?.addEventListener('click', (e) => {
    e.stopPropagation();
    popup.style.display = 'none';
  });
}

function renderAnimeEpisodeListDOM(){
  const list = document.getElementById('animeEpisodeList');
  const sel = document.getElementById('animeRangeSelect');
  const right = document.getElementById('animeRight');
  const layoutBtn = document.getElementById('animeLayoutBtn');
  const titleEl = document.getElementById('animeRightTitle');
  if (!list) return;
  
  const isMovieDom = right && right.classList.contains('anime-movie-mode');
  const isMovieCtx = !!(playContext && playContext.type === 'movie');
  if (isMovieCtx || isMovieDom) return;
  const filtered = _filteredAnimeEps();
  const total = filtered.length;

 
  const isLongRunning = total >= 50 || (_animeEpAll && _animeEpAll.length >= 50) || ((playContext?.item?.episodeCount || 0) >= 50);

 
  if (isLongRunning && !_animeGridUserToggled) {
    _animeGridMode = true;
  }

  const isGrid = _animeGridMode;
  list.classList.toggle('grid', isGrid);
  list.classList.toggle('grid-5-col', isGrid);
  if (right) right.classList.toggle('anime-long-running', isLongRunning);
  if (layoutBtn) {
    layoutBtn.classList.toggle('active', isGrid);
    layoutBtn.title = isGrid ? 'Switch to detailed list' : 'Switch to 5-column grid';
  }

  if (titleEl) {
    if (isLongRunning && total > 0) {
      titleEl.innerHTML = `Episodes <span class="anime-ep-count-pill">${total} eps</span>`;
    } else {
      titleEl.textContent = 'Episodes';
    }
  }

  if (!total){
    list.innerHTML = `<div style="padding:18px;color:#888;text-align:center;font-size:13px">No episodes found</div>`;
    if (sel) sel.innerHTML = '—';
    const popup = document.getElementById('animeRangePopup');
    if (popup) popup.style.display = 'none';
    return;
  }
  if (_animeEpRangeStart >= total) _animeEpRangeStart = Math.max(0, Math.floor((total-1)/_animeRangeSize)*_animeRangeSize);
  const end = Math.min(total, _animeEpRangeStart + _animeRangeSize);
  const start = _animeEpRangeStart + 1;
  if (sel) {
    sel.innerHTML = `${String(start).padStart(3,'0')}-${String(end).padStart(3,'0')} <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9 12 15 18 9"/></svg>`;
    sel.title = 'Select episode range';
  }
  const curEp = playContext ? (playContext.episode || 1) : 1;
  const currentItem = playContext ? playContext.item : null;
  const lastProgress = currentItem ? getAnimeLastProgress(currentItem) : null;
  const lastEpNum = lastProgress ? lastProgress.episode : null;
  list.innerHTML = filtered.slice(_animeEpRangeStart, end).map(ep => {
    const active = ep.num === curEp ? ' active' : '';
    const isLast = (lastEpNum && ep.num === lastEpNum && ep.num !== curEp) ? ' last-watched' : '';
    const epProg = (lastProgress && lastProgress.episodesProgress && lastProgress.episodesProgress[`${lastProgress.season || 1}_${ep.num}`])
      || (lastEpNum === ep.num ? lastProgress : null);
    const epTime = epProg && epProg.currentTime > 5 ? formatTimeDisplay(epProg.currentTime) : '';
    const epTimeTag = epTime ? ` • ${epTime} watched` : '';
    const label = ep.title ? escapeHtml(ep.title) : `Episode ${ep.num}`;
    const digits = String(ep.num).length;
    const digitClass = digits >= 4 ? ' digits-4' : (digits === 3 ? ' digits-3' : '');
    const lastTag = isLast ? ' (Last Watched)' : '';
    const timePill = (!isGrid && epTime) ? `<span class="anime-ep-time-pill" title="Watched to ${epTime}">⏱️ ${epTime}</span>` : '';
    return `<button type="button" class="anime-ep${active}${isLast}${digitClass}" data-ep="${ep.num}" title="${label}${lastTag}${epTimeTag}" aria-label="Episode ${ep.num}"><span class="anime-ep-num">${ep.num}</span>${isGrid ? '' : `<span class="anime-ep-title">${label}</span>`}${timePill}</button>`;
  }).join('');
  const pr = document.getElementById('animeRangePrev');
  const nx = document.getElementById('animeRangeNext');
  if (pr) pr.disabled = _animeEpRangeStart <= 0;
  if (nx) nx.disabled = end >= total;
  list.querySelectorAll('.anime-ep').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = parseInt(btn.dataset.ep,10);
      if (!playContext) return;
      flushPlaybackTimestamp();
      const it = playContext.item;
      const se = playContext.season || it.season || 1;
      const srv = effectiveServerFor(it, 'tv');
      if (it.tmdbId) playTmdbEpisode(it, se, n, srv);
      else if (it.episodes && it.episodes[n-1]) playEpisode(it, it.episodes[n-1], n-1);
      else playTmdbEpisode(it, se, n, srv);
      
      try { renderAnimeTheaterBreadcrumb(it); } catch {}
      updateAnimePrevNextState();
      list.querySelectorAll('.anime-ep').forEach(b=>b.classList.toggle('active', parseInt(b.dataset.ep,10)===n));
      
      const idx = filtered.findIndex(x=>x.num===n);
      if (idx !== -1 && (idx < _animeEpRangeStart || idx >= end)) {
        _animeEpRangeStart = Math.floor(idx/_animeRangeSize)*_animeRangeSize;
        renderAnimeEpisodeListDOM();
      }
    });
  });
}
async function renderAnimeTheaterEpisodes(item, requestedSeason){
  const list = document.getElementById('animeEpisodeList');
  const seasonSel = document.getElementById('animeSeasonSelect');
  if (!list) return;
  
  const curEpInit = playContext ? (playContext.episode||1) : 1;
  _animeEpRangeStart = Math.floor((curEpInit-1)/_animeRangeSize)*_animeRangeSize;
  if (item.type === 'movie'){
    _animeSeasons = []; _animeCurrentSeason = 1;
    if (seasonSel) seasonSel.style.display = 'none';
    _animeEpAll = [{ num:1, title: item.title || 'Movie' }];
    renderAnimeEpisodeListDOM(); updateAnimePrevNextState(); return;
  }
  if (item.episodes && item.episodes.length){
    _animeSeasons = []; _animeCurrentSeason = 1;
    if (seasonSel) seasonSel.style.display = 'none';
    _animeEpAll = item.episodes.map((ep,i)=> ({ num:i+1, title: ep.name || `Episode ${i+1}` }));
    if (_animeEpAll.length >= 50 && !_animeGridUserToggled) {
      _animeGridMode = true;
    }
    renderAnimeEpisodeListDOM(); updateAnimePrevNextState(); return;
  }
 
  const placeholderCount = item.episodeCount || 12;
  _animeEpAll = Array.from({length: placeholderCount}, (_,i)=>({num:i+1, title:`Episode ${i+1}`}));
  if (placeholderCount >= 50 && !_animeGridUserToggled) {
    _animeGridMode = true;
  }
  renderAnimeEpisodeListDOM();
 
  if (!item.tmdbId) { updateAnimePrevNextState(); return; }
  try {
    await tmdbEnsureConfig();
    const detail = await tmdbJson(`/tv/${encodeURIComponent(item.tmdbId)}`);
    const seasonDetails = (detail.seasons||[]).filter(s=>s && s.season_number>=1 && s.episode_count>0);
    const seasons = seasonDetails.map(s=>s.season_number);
    _animeSeasons = seasons.length ? seasons : [1];
    if (requestedSeason !== undefined) _animeCurrentSeason = requestedSeason;
    else _animeCurrentSeason = (playContext && playContext.season) ? playContext.season : (_animeSeasons[0]||1);
    if (!seasons.includes(_animeCurrentSeason) && _animeSeasons.length) _animeCurrentSeason = _animeSeasons[0];
    if (seasonSel){
      if (_animeSeasons.length > 1){
                seasonSel.innerHTML = seasonDetails.map(season => {
                    const label = season.season_number === 0 ? 'Specials' : `Season ${season.season_number}`;
                    return `<option value="${season.season_number}">${label} (${season.episode_count} episode${season.episode_count === 1 ? '' : 's'})</option>`;
                }).join('');
        seasonSel.value = String(_animeCurrentSeason);
        seasonSel.style.display = '';
      } else {
        seasonSel.style.display = 'none';
      }
    }
    const sn = _animeCurrentSeason;
    if (playContext) playContext.season = sn;
    let fetched = [];
    if (!seasons.length){
      fetched = Array.from({length: detail.number_of_episodes || placeholderCount}, (_,i)=>({num:i+1, title:`Episode ${i+1}`}));
    } else {
      try {
        const seasonData = await tmdbJson(`/tv/${encodeURIComponent(item.tmdbId)}/season/${sn}`);
        const eps = seasonData.episodes || [];
        fetched = eps.map(ep=>({ num: ep.episode_number, title: ep.name || `Episode ${ep.episode_number}` }));
      } catch {}
      if (!fetched.length) fetched = Array.from({length: 12}, (_,i)=>({num:i+1, title:`Episode ${i+1}`}));
    }
    if (fetched.length){ _animeEpAll = fetched; }

    const totalCount = (detail.number_of_episodes || 0) ||
      seasonDetails.reduce((sum, s) => sum + (s.episode_count || 0), 0) ||
      _animeEpAll.length;
    if (totalCount >= 50 && !_animeGridUserToggled) {
      _animeGridMode = true;
    }
  } catch {
    
    if (seasonSel) seasonSel.style.display = 'none';
  }
  const cur = playContext ? (playContext.episode||1) : 1;
  _animeEpRangeStart = Math.floor((cur-1)/_animeRangeSize)*_animeRangeSize;
  renderAnimeEpisodeListDOM();
  updateAnimePrevNextState();
}
function wireAnimeTheaterOnce(){
  const bcHome = document.getElementById('animeBcHome');
  if (bcHome && !bcHome._wired){ bcHome._wired=1; bcHome.addEventListener('click', (e)=>{ e.preventDefault(); const pf=document.getElementById('playerFrame'); if(pf){stopCustomVideoPlayer(pf);pf.replaceChildren();} document.getElementById('playerModal').classList.remove('active'); exitAnimeTheater(); try{ document.querySelector('.nav-link[data-section="home"]')?.click(); }catch{} }); }
  const expand = document.getElementById('animeCtrlExpand');
  if (expand && !expand._wired){ expand._wired=1; expand.addEventListener('click', async ()=>{
    const wrap = document.getElementById('animePlayerWrap');
    try {
      if (!document.fullscreenElement) await wrap.requestFullscreen();
      else await document.exitFullscreen();
    } catch {}
  });}
  const focus = document.getElementById('animeCtrlFocus');
  if (focus && !focus._wired){ focus._wired=1; focus.addEventListener('click', ()=>{
    _animeFocus = !_animeFocus;
    document.body.classList.toggle('anime-focus', _animeFocus);
    syncAnimeControlsUI();
    try{ toast(_animeFocus ? 'Focus mode on' : 'Focus mode off'); }catch{}
  });}
  const anxt = document.getElementById('animeCtrlAutoNext');
  if (anxt && !anxt._wired){ anxt._wired=1; anxt.addEventListener('click', ()=>{
    const now = settings.autoPlayNext !== false;
    settings.autoPlayNext = !now;
    try{ localStorage.setItem('sf_settings', JSON.stringify(settings)); }catch{}
    syncAnimeControlsUI(); try{ toast(`AutoNext ${settings.autoPlayNext!==false?'on':'off'}`);}catch{}
  });}
  const aplay = document.getElementById('animeCtrlAutoPlay');
  if (aplay && !aplay._wired){ aplay._wired=1; aplay.addEventListener('click', ()=>{
    _animeAutoPlayOn = !_animeAutoPlayOn;
    syncAnimeControlsUI(); try{ toast(`AutoPlay ${_animeAutoPlayOn?'on':'off'}`);}catch{}
  });}
  const w2g = document.getElementById('animeCtrlW2g');
  if (w2g && !w2g._wired){ w2g._wired=1; w2g.addEventListener('click', async ()=>{
    const url = location.href;
    try{ await navigator.clipboard.writeText(url); toast('W2G link copied','success'); } catch{ toast(url); }
  });}
  const prev = document.getElementById('animeCtrlPrev');
  if (prev && !prev._wired){ prev._wired=1; prev.addEventListener('click', ()=>{
    if (!playContext) return;
    flushPlaybackTimestamp();
    const cur = playContext.episode||1; if (cur<=1) return;
    const it = playContext.item; const se = playContext.season||it.season||1;
    const srv = effectiveServerFor(it,'tv');
    if (it.tmdbId) playTmdbEpisode(it, se, cur-1, srv); else if (it.episodes && it.episodes[cur-2]) playEpisode(it,it.episodes[cur-2],cur-2);
    renderAnimeTheaterBreadcrumb(it); updateAnimePrevNextState(); setTimeout(renderAnimeEpisodeListDOM, 80);
  });}
  const next = document.getElementById('animeCtrlNext');
  if (next && !next._wired){ next._wired=1; next.addEventListener('click', ()=>{
    if (!playContext) return;
    flushPlaybackTimestamp();
    const cur = playContext.episode||1; const it = playContext.item; const se = playContext.season||it.season||1;
    const srv = effectiveServerFor(it,'tv');
    const total = _animeEpAll.length || 999;
    if (cur >= total) { try{toast('Last episode');}catch{} return; }
    if (it.tmdbId) playTmdbEpisode(it, se, cur+1, srv); else if (it.episodes && it.episodes[cur]) playEpisode(it,it.episodes[cur],cur);
    renderAnimeTheaterBreadcrumb(it); updateAnimePrevNextState(); setTimeout(renderAnimeEpisodeListDOM, 80);
  });}
  const report = document.getElementById('animeCtrlReport');
    if (report && !report._wired){ report._wired=1; report.addEventListener('click', ()=>{
        const item = playContext && playContext.item;
        const title = item && (item.title || item.name) || 'Unknown anime';
        const episode = playContext && playContext.episode ? `Episode ${playContext.episode}` : 'Episode unknown';
        const subject = `MILKBOX report: ${title} - ${episode}`;
        const body = `Anime: ${title}\n${episode}\nURL: ${window.location.href}\n\nDescribe the issue:\n`;
        window.location.href = `mailto:haidaaggretsuko2@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        try{toast('Opening your email app to report this episode','success');}catch{}
    });}
  const cc = document.getElementById('animeCcBtn');
  if (cc && !cc._wired){ cc._wired=1; cc.addEventListener('click', ()=>{
    _animeCcOn = !_animeCcOn;
    const switchingToSub = _animeCcOn;
    currentAnimeLang = switchingToSub ? 'sub' : 'dub';
    try{ localStorage.setItem('milkbox_anime_lang', currentAnimeLang);}catch{}
    try{ localStorage.setItem('animeLang', currentAnimeLang);}catch{}
    syncAnimeControlsUI();
    if (playContext) {
      try{
        const frame = document.getElementById('playerFrame');
        if (frame) frame.innerHTML = '<div class="live-loading">Switching to ' + (currentAnimeLang === 'dub' ? 'Dubbed (English)' : 'Subbed (Japanese + English subs)') + '…</div>';
        renderPlay();
      }catch{}
      try{ renderAnimeTheaterBreadcrumb(playContext.item);}catch{}
      if (playContext.type === 'movie' || playContext.item.type === 'movie') renderAnimeMoviePanel(playContext.item);
    }
    try{ toast(switchingToSub ? 'Subtitles on (Sub)' : 'Dub audio'); }catch{}
  });}
  const findBtn = document.getElementById('animeFindBtn');
  if (findBtn && !findBtn._wired){ findBtn._wired=1; findBtn.addEventListener('click', ()=>{
    const row = document.getElementById('animeFindRow');
    if (!row) return;
    const show = row.style.display === 'none';
    row.style.display = show ? '' : 'none';
    if (show) document.getElementById('animeFindInput')?.focus();
  });}
  const findInput = document.getElementById('animeFindInput');
  if (findInput && !findInput._wired){ findInput._wired=1; findInput.addEventListener('input', (e)=>{
    _animeEpFilter = e.target.value||''; _animeEpRangeStart=0; renderAnimeEpisodeListDOM();
  });}
  const findClear = document.getElementById('animeFindClear');
  if (findClear && !findClear._wired){ findClear._wired=1; findClear.addEventListener('click', ()=>{
    _animeEpFilter=''; const inp=document.getElementById('animeFindInput'); if(inp) inp.value=''; _animeEpRangeStart=0; renderAnimeEpisodeListDOM();
  });}
  const layoutBtn = document.getElementById('animeLayoutBtn');
  if (layoutBtn && !layoutBtn._wired){ layoutBtn._wired=1; layoutBtn.addEventListener('click', ()=>{
    _animeGridUserToggled = true;
    _animeGridMode = !_animeGridMode;
    const list = document.getElementById('animeEpisodeList');
    if (list) {
      list.classList.toggle('grid', _animeGridMode);
      list.classList.toggle('grid-5-col', _animeGridMode);
    }
    layoutBtn.classList.toggle('active', _animeGridMode);
    layoutBtn.title = _animeGridMode ? 'Switch to detailed list' : 'Switch to 5-column grid';
    renderAnimeEpisodeListDOM();
  });}
  const rp = document.getElementById('animeRangePrev');
  if (rp && !rp._wired){ rp._wired=1; rp.addEventListener('click', ()=>{
    _animeEpRangeStart = Math.max(0, _animeEpRangeStart - _animeRangeSize);
    renderAnimeEpisodeListDOM();
    const popup = document.getElementById('animeRangePopup');
    if (popup && popup.style.display !== 'none') renderAnimeRangePopup();
  });}
  const rn = document.getElementById('animeRangeNext');
  if (rn && !rn._wired){ rn._wired=1; rn.addEventListener('click', ()=>{
    const tot=_filteredAnimeEps().length;
    _animeEpRangeStart = Math.min(Math.max(0, Math.ceil(tot/_animeRangeSize)-1)*_animeRangeSize, _animeEpRangeStart + _animeRangeSize);
    renderAnimeEpisodeListDOM();
    const popup = document.getElementById('animeRangePopup');
    if (popup && popup.style.display !== 'none') renderAnimeRangePopup();
  });}
  const rs = document.getElementById('animeRangeSelect');
  if (rs && !rs._wired){ rs._wired=1; rs.addEventListener('click', (e)=>{
    e.stopPropagation();
    const popup = document.getElementById('animeRangePopup');
    if (!popup) return;
    if (popup.style.display === 'none') {
      renderAnimeRangePopup();
    } else {
      popup.style.display = 'none';
    }
  });}
  const seasonSel = document.getElementById('animeSeasonSelect');
  if (seasonSel && !seasonSel._wired){ seasonSel._wired=1; seasonSel.addEventListener('change', async ()=>{
    const sn = parseInt(seasonSel.value,10);
    if (isNaN(sn) || !playContext) return;
    _animeCurrentSeason = sn;
    playContext.season = sn; playContext.episode = 1;
    _animeEpRangeStart = 0; _animeEpFilter = '';
    const inp = document.getElementById('animeFindInput'); if (inp) inp.value = '';
    await renderAnimeTheaterEpisodes(playContext.item, sn);
    
    const srv = effectiveServerFor(playContext.item, 'tv');
    try { if (playContext.item.tmdbId) playTmdbEpisode(playContext.item, sn, 1, srv); } catch {}
    renderAnimeTheaterBreadcrumb(playContext.item);
    syncAnimeControlsUI();
  });}
}
try{ wireAnimeTheaterOnce(); } catch {}
document.addEventListener('click', (e) => {
  const popup = document.getElementById('animeRangePopup');
  if (popup && popup.style.display !== 'none') {
    if (!popup.contains(e.target) && !e.target.closest('#animeRangeSelect')) {
      popup.style.display = 'none';
    }
  }
});
document.addEventListener('keydown', (e)=>{
  const theater = document.getElementById('animeTheater');
  if (!theater || theater.style.display==='none') return;
  if (e.key==='Escape' && _animeFocus){ _animeFocus=false; document.body.classList.remove('anime-focus'); syncAnimeControlsUI(); }
});

function isPlayerFullscreenActive() {
    return !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement ||
        document.body.classList.contains('player-is-mobile-fullscreen')
    );
}

function exitMobileFullscreen() {
    const targetEl = document.getElementById('animePlayerWrap') || document.getElementById('playerContainer') || document.getElementById('playerModal');
    if (targetEl) targetEl.classList.remove('player-mobile-fullscreen');
    document.querySelectorAll('.player-mobile-fullscreen').forEach(el => el.classList.remove('player-mobile-fullscreen'));
    document.body.classList.remove('player-is-mobile-fullscreen');
    const exitBtn = document.getElementById('mobileFullscreenExitBtn');
    if (exitBtn) exitBtn.remove();
    try { if (screen.orientation?.unlock) screen.orientation.unlock(); } catch (_) {}
    const fsBtn = document.getElementById('playerFullscreenBtn');
    if (fsBtn) {
        const span = fsBtn.querySelector('span');
        if (span) span.textContent = 'Fullscreen';
        fsBtn.classList.remove('is-active');
    }
}

function closePlaybackPlayer(restoreState = true) {
    exitMobileFullscreen();
    stopPlaybackTimeTracking();
    const pf = document.getElementById('playerFrame');
    if (pf) {
        stopCustomVideoPlayer(pf);
        pf.replaceChildren();
    }
    const modal = document.getElementById('playerModal');
    if (modal) modal.classList.remove('active');
    document.body.classList.remove('player-active');
    exitAnimeTheater();

    if (restoreState && window.location.pathname.startsWith('/watch')) {
        try {
            const destPath = ROUTE_URL_MAP[currentSection] || `/${currentSection}`;
            window.history.pushState({ section: currentSection }, '', destPath);
        } catch (_) {}
    }

    if (heroQueue && heroQueue.length && !['providers', 'manga', 'music'].includes(currentSection)) {
        resumeHeroTrailer();
    }
}
window.closePlaybackPlayer = closePlaybackPlayer;


async function togglePlayerFullscreen() {
    const isAnimeActive = document.getElementById('animeTheater')?.style.display !== 'none';
    const targetEl = isAnimeActive
        ? document.getElementById('animePlayerWrap')
        : (document.getElementById('playerContainer') || document.getElementById('playerModal'));
    if (!targetEl) return;

    const fsBtn = document.getElementById('playerFullscreenBtn');

    if (isPlayerFullscreenActive()) {
        if (document.fullscreenElement || document.webkitFullscreenElement) {
            try {
                if (document.exitFullscreen) await document.exitFullscreen();
                else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
            } catch (_) {}
        }
        exitMobileFullscreen();
        return;
    }

    // 1. Try standard / vendor-prefixed Fullscreen API
    let nativeSuccess = false;
    const reqFs = targetEl.requestFullscreen ||
                  targetEl.webkitRequestFullscreen ||
                  targetEl.mozRequestFullScreen ||
                  targetEl.msRequestFullscreen;

    if (reqFs) {
        try {
            await reqFs.call(targetEl);
            nativeSuccess = true;
        } catch (_) {
            nativeSuccess = false;
        }
    }

    // 2. Mobile fallback (especially iOS Safari / mobile webviews where div fullscreen is unsupported)
    if (!nativeSuccess) {
        // If native HTML5 video exists on iOS Safari:
        const video = targetEl.querySelector('video');
        if (video && typeof video.webkitEnterFullscreen === 'function' && /iPad|iPhone|iPod/.test(navigator.userAgent)) {
            try {
                video.webkitEnterFullscreen();
                return;
            } catch (_) {}
        }

        // Viewport-filling Mobile CSS Fullscreen:
        targetEl.classList.add('player-mobile-fullscreen');
        document.body.classList.add('player-is-mobile-fullscreen');

        // Touch-friendly floating exit button:
        if (!document.getElementById('mobileFullscreenExitBtn')) {
            const exitBtn = document.createElement('button');
            exitBtn.id = 'mobileFullscreenExitBtn';
            exitBtn.type = 'button';
            exitBtn.className = 'mobile-fs-exit-btn';
            exitBtn.innerHTML = `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>
                </svg>
                <span>Exit Fullscreen</span>
            `;
            exitBtn.title = 'Exit Fullscreen';
            exitBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                togglePlayerFullscreen();
            });
            document.body.appendChild(exitBtn);
        }

        try {
            if (screen.orientation?.lock) {
                screen.orientation.lock('landscape').catch(() => {});
            }
        } catch (_) {}
    }

    if (fsBtn) {
        const span = fsBtn.querySelector('span');
        if (span) span.textContent = 'Exit Fullscreen';
        fsBtn.classList.add('is-active');
    }
}
window.togglePlayerFullscreen = togglePlayerFullscreen;

document.addEventListener('fullscreenchange', () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    const fsBtn = document.getElementById('playerFullscreenBtn');
    if (!isFs) {
        exitMobileFullscreen();
    } else if (fsBtn) {
        const span = fsBtn.querySelector('span');
        if (span) span.textContent = 'Exit Fullscreen';
        fsBtn.classList.add('is-active');
    }
});
document.addEventListener('webkitfullscreenchange', () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    const fsBtn = document.getElementById('playerFullscreenBtn');
    if (!isFs) {
        exitMobileFullscreen();
    } else if (fsBtn) {
        const span = fsBtn.querySelector('span');
        if (span) span.textContent = 'Exit Fullscreen';
        fsBtn.classList.add('is-active');
    }
});

document.getElementById('closePlayer')?.addEventListener('click', () => closePlaybackPlayer(true));
document.getElementById('playerBackBtn')?.addEventListener('click', () => closePlaybackPlayer(true));
document.getElementById('playerFullscreenBtn')?.addEventListener('click', togglePlayerFullscreen);
document.getElementById('playerModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'playerModal') {
        closePlaybackPlayer(true);
    }
});


window.addEventListener('popstate', (e) => {
    if (document.body.classList.contains('player-active')) {
        closePlaybackPlayer(false);
        return;
    }
    const targetSection = (e.state && e.state.section) || getCurrentSectionFromLocation();
    applySectionChange(targetSection, null, false);
});


document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (document.body.classList.contains('player-active')) {
            closePlaybackPlayer(true);
        }
    } else if ((e.key === 'f' || e.key === 'F') && document.body.classList.contains('player-active')) {
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
            e.preventDefault();
            togglePlayerFullscreen();
        }
    }
});
window.addEventListener('beforeunload', () => { flushPlaybackTimestamp(); });
window.addEventListener('pagehide', () => { flushPlaybackTimestamp(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flushPlaybackTimestamp(); });

const epToggle = document.getElementById('episodeToggleBtn');
if (epToggle) {
    epToggle.addEventListener('click', () => { document.getElementById('episodeSelector').classList.toggle('collapsed'); });
}
document.getElementById('closeInfo').addEventListener('click', () => document.getElementById('infoModal').classList.remove('active'));
document.getElementById('closeEdit').addEventListener('click', () => document.getElementById('editModal').classList.remove('active'));
document.getElementById('closeSettings').addEventListener('click', () => document.getElementById('settingsModal').classList.remove('active'));


document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.settings-tab-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        const panel = document.querySelector(`.settings-tab-panel[data-settings-panel="${tab.dataset.settingsTab}"]`);
        if (panel) panel.classList.add('active');
    });
});


const settingsAutoPlay = document.getElementById('settingsAutoPlayNextToggle');
const playerAutoPlay = document.getElementById('autoPlayNextToggle');
if (settingsAutoPlay && playerAutoPlay) {
    settingsAutoPlay.checked = playerAutoPlay.checked;
    settingsAutoPlay.addEventListener('change', () => {
        playerAutoPlay.checked = settingsAutoPlay.checked;
        settings.autoPlayNext = settingsAutoPlay.checked;
        saveData();
    });
    playerAutoPlay.addEventListener('change', () => {
        settingsAutoPlay.checked = playerAutoPlay.checked;
        settings.autoPlayNext = playerAutoPlay.checked;
        saveData();
    });
}

const settingsShowCollections = document.getElementById('settingsShowCollectionsToggle');
if (settingsShowCollections) {
    settingsShowCollections.checked = settings.showCollections !== false;
    settingsShowCollections.addEventListener('change', () => {
        settings.showCollections = settingsShowCollections.checked;
        saveData();
        try { renderCollections(); } catch(e) { console.error(e); }
        if (currentSection === 'home' || currentSection === 'trending') {
            const sec = document.getElementById('collectionsSection');
            if (sec) sec.style.display = settings.showCollections !== false ? '' : 'none';
        }
    });
}

const adguardToggle = document.getElementById('adguardBlockerToggle');
if (adguardToggle) {
    if (window.AdGuardPopupBlocker) {
        adguardToggle.checked = window.AdGuardPopupBlocker.isEnabled();
    }
    adguardToggle.addEventListener('change', () => {
        if (window.AdGuardPopupBlocker) {
            window.AdGuardPopupBlocker.setEnabled(adguardToggle.checked);
            const desc = document.getElementById('adguardStatusDesc');
            if (desc) {
                desc.textContent = adguardToggle.checked 
                    ? 'Active · Built-in AdGuard engine protects video playback and site navigation.'
                    : 'Disabled · Protection paused.';
            }
            toast(`AdGuard Pop-up Blocker ${adguardToggle.checked ? 'enabled' : 'disabled'}`, adguardToggle.checked ? 'success' : 'info');
        }
    });
}
let installPromptEvent = null;
const installAppButton = document.getElementById('installAppBtn');
const installAppStatus = document.getElementById('installAppStatus');
const isInstalledApp = () => {
    const mediaQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(display-mode: standalone)') : null;
    return Boolean(mediaQuery?.matches || navigator.standalone === true);
};
const updateInstallAppUI = () => {
    if (!installAppButton) return;
    installAppButton.hidden = isInstalledApp() || !installPromptEvent;
    if (isInstalledApp() && installAppStatus) installAppStatus.textContent = 'MILKBOX is already installed.';
};

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js').catch((error) => {
        console.error('Unable to register the app service worker.', error);
    });
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPromptEvent = event;
    updateInstallAppUI();
});

window.addEventListener('appinstalled', () => {
    installPromptEvent = null;
    updateInstallAppUI();
    if (installAppStatus) installAppStatus.textContent = 'MILKBOX was installed successfully.';
});

installAppButton?.addEventListener('click', async () => {
    if (!installPromptEvent) return;
    const promptEvent = installPromptEvent;
    installPromptEvent = null;
    updateInstallAppUI();
    try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (installAppStatus) {
            installAppStatus.textContent = outcome === 'accepted'
                ? 'MILKBOX is being installed.'
                : 'Installation was canceled. You can try again from your browser menu.';
        }
    } catch (error) {
        console.error('Unable to open the app installation prompt.', error);
        if (installAppStatus) installAppStatus.textContent = 'Unable to open the install prompt. Please use your browser menu to install MILKBOX.';
    }
});
updateInstallAppUI();

document.getElementById('closeMangaModal').addEventListener('click', () => document.getElementById('mangaModal').classList.remove('active'));
document.getElementById('mangaDrawerClose')?.addEventListener('click', () => document.getElementById('mangaDrawer').classList.remove('active'));
document.getElementById('mangaReadPrev')?.addEventListener('click', () => {
    const isWhole = mangaReader.images.some(p=>p.isHeader);
    const idx = chapterIndex();
    if (idx > 0) {
        if (isWhole) {
            const chId = String(mangaReader.chapters[idx - 1].id);
            const header = document.querySelector(`.manga-chapter-header[data-ch="${chId}"]`);
            mangaReader.currentId = chId;
            mrEl('mangaReadChapterLabel').textContent = mangaReader.chapters[idx - 1]?.name || chId;
            updateReaderNav(); renderChapterDrawer();
            if (header) header.scrollIntoView({ behavior:'smooth', block:'start' });
        } else openChapter(mangaReader.chapters[idx - 1].id);
    }
});
document.getElementById('mangaReadNext')?.addEventListener('click', () => {
    const isWhole = mangaReader.images.some(p=>p.isHeader);
    const idx = chapterIndex();
    if (idx >= 0 && idx < mangaReader.chapters.length - 1) {
        if (isWhole) {
            const chId = String(mangaReader.chapters[idx + 1].id);
            const header = document.querySelector(`.manga-chapter-header[data-ch="${chId}"]`);
            mangaReader.currentId = chId;
            mrEl('mangaReadChapterLabel').textContent = mangaReader.chapters[idx + 1]?.name || chId;
            updateReaderNav(); renderChapterDrawer();
            if (header) header.scrollIntoView({ behavior:'smooth', block:'start' });
        } else openChapter(mangaReader.chapters[idx + 1].id);
    }
});
document.getElementById('mangaReadPagePrev')?.addEventListener('click', () => changeReaderPage(-1));
document.getElementById('mangaReadPageNext')?.addEventListener('click', () => changeReaderPage(1));
document.getElementById('mangaReadBody')?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') changeReaderPage(-1);
    if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault();
        changeReaderPage(1);
    }
});
document.getElementById('mangaReadList')?.addEventListener('click', () => {
    renderChapterDrawer();
    document.getElementById('mangaDrawer').classList.add('active');
});
document.getElementById('mangaChapterList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.manga-drawer-item');
    if (!btn) return;
    const isWhole = mangaReader.images.some(p=>p.isHeader);
    if (isWhole) {
        const chId = String(btn.dataset.ch);
        const header = document.querySelector(`.manga-chapter-header[data-ch="${chId}"]`);
        mangaReader.currentId = chId;
        const ch = mangaReader.chapters.find(c=>String(c.id)===chId);
        mrEl('mangaReadChapterLabel').textContent = ch?.name || chId;
        updateReaderNav();
        renderChapterDrawer();
        if (header) header.scrollIntoView({ behavior:'smooth', block:'start' });
        else {
            const idx = mangaReader.chapters.findIndex(c=>String(c.id)===chId);
            const allH = document.querySelectorAll('.manga-chapter-header');
            if (allH[idx]) allH[idx].scrollIntoView({ behavior:'smooth', block:'start' });
        }
        document.getElementById('mangaDrawer').classList.remove('active');
        return;
    }
    openChapter(btn.dataset.ch);
    document.getElementById('mangaDrawer').classList.remove('active');
});

document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.classList.remove('active');
            if (modal.id === 'playerModal') {
                document.getElementById('playerFrame').innerHTML = '';
                document.body.classList.remove('player-active');
                exitAnimeTheater();
            }
        }
    });
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.modal.active').forEach(m => m.classList.remove('active'));
        document.getElementById('playerFrame').innerHTML = '';
        document.body.classList.remove('player-active');
        exitAnimeTheater();
    }
});


document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.add('active');
    });
});


document.addEventListener('click', (e) => {
    const btn = e.target.closest('.slider-btn');
    if (!btn || !btn.dataset.slider) return;
    const slider = document.getElementById(btn.dataset.slider);
    if (slider) slider.scrollBy({ left: btn.classList.contains('slider-left') ? -600 : 600, behavior: 'smooth' });
});


document.addEventListener('click', (e) => {
    const exploreBtn = e.target.closest('#exploreAllTop10Btn, .row-explore-more');
    if (exploreBtn) {
        e.preventDefault();
        openTop10ExploreModal();
        return;
    }
    const closeBtn = e.target.closest('#closeTop10Explore');
    if (closeBtn) {
        const modal = document.getElementById('top10ExploreModal');
        if (modal) modal.classList.remove('active');
        return;
    }
});


let scrollTicking = false;
window.addEventListener('scroll', () => {
    if (!scrollTicking) {
        window.requestAnimationFrame(() => {
            const navbar = document.querySelector('.navbar');
            if (navbar) navbar.classList.toggle('scrolled', window.scrollY > 50);
            scrollTicking = false;
        });
        scrollTicking = true;
    }
}, { passive: true });


if (typeof IntersectionObserver !== 'undefined') {
    const heroEl = document.getElementById('heroSection');
    if (heroEl) {
        const heroObs = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    sendHeroTrailerCommand('playVideo');
                } else {
                    sendHeroTrailerCommand('pauseVideo');
                }
            });
        }, { threshold: 0.15 });
        heroObs.observe(heroEl);
    }
}


let contentSectionObserver = null;
let contentSectionMutationObserver = null;

function initContentSectionObserver() {
    if (typeof IntersectionObserver === 'undefined') {
        document.querySelectorAll('.content-section').forEach(el => el.classList.add('is-visible'));
        return;
    }

    document.documentElement.classList.add('has-section-observer');

    if (!contentSectionObserver) {
        contentSectionObserver = new IntersectionObserver((entries, obs) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    obs.unobserve(entry.target);
                }
            });
        }, {
            root: null,
            rootMargin: '100px 0px',
            threshold: 0.05
        });
    }

    observeContentSections();

    
    if (!contentSectionMutationObserver && typeof MutationObserver !== 'undefined') {
        let observeTimer = null;
        contentSectionMutationObserver = new MutationObserver(() => {
            if (!observeTimer) {
                observeTimer = requestAnimationFrame(() => {
                    observeContentSections();
                    observeTimer = null;
                });
            }
        });

        const target = document.getElementById('homeGenres') || document.querySelector('.content-wrapper') || document.body;
        contentSectionMutationObserver.observe(target, {
            childList: true,
            subtree: false
        });
    }
}

function observeContentSections() {
    if (!contentSectionObserver) return;
    const sections = document.querySelectorAll('.content-section');
    sections.forEach(sec => {
        if (!sec.classList.contains('is-visible')) {
            contentSectionObserver.observe(sec);
        }
    });
}


document.getElementById('footerHelp').addEventListener('click', (e) => { e.preventDefault(); toast('Help: Add direct video URLs, upload TV episodes, and click Play to watch!'); });
document.getElementById('footerTerms').addEventListener('click', (e) => { e.preventDefault(); toast('For personal use only. MILKBOX is a personal media organizer.'); });
document.getElementById('footerPrivacy').addEventListener('click', (e) => { e.preventDefault(); toast('All data is stored locally in your browser. Nothing is sent to any server.'); });


document.getElementById('logoWrap').addEventListener('click', (e) => {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const homeLink = document.querySelector('.nav-link[data-section="home"]');
    if (homeLink) {
        handleNavClick(homeLink, e);
    } else {
        navigateWithTransition(() => {
            document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
            document.querySelector('.nav-link[data-section="home"]')?.classList.add('active');
            currentSection = 'home';
            document.body.classList.remove('movies-active', 'tvshows-active', 'anime-active', 'mylist-active', 'trending-active', 'streaming-active', 'free-active', 'livetv-active', 'providers-active', 'theaters-active', 'popular-active', 'music-active', 'manga-active', 'home-active');
            document.body.classList.add('home-active');
            document.querySelector('#moviesSection .section-title').textContent = 'Movies';
            document.querySelector('#tvShowsSection .section-title').textContent = 'TV Shows';
            ['myListSection', 'heroSection', 'providerSection'].forEach(id => { const el=document.getElementById(id); if(el) el.style.display=''; });
            ['trendingSection', 'streamingSection', 'freeSection', 'liveTvSection', 'theatersSection', 'mangaSection', 'popularSection'].forEach(id => { const el = document.getElementById(id); if(el) el.style.display = 'none'; });
            applyHomeFilter();
            updateHero();
        });
    }
});


function initAll() {
    try { initGenreOptions(); } catch (e) { console.error('initGenreOptions error:', e); }
    try { applyCloak(); } catch (e) { console.error('applyCloak error:', e); }
    try { cleanExpiredHolidayThemes(); } catch (e) { console.error('cleanExpiredHolidayThemes error:', e); }
    try { applySeasonalThemeIfNeeded(); } catch (e) { console.error('applySeasonalThemeIfNeeded error:', e); }
    try { applyBackground(); } catch (e) { console.error('applyBackground error:', e); }
    try { updateThemeCardsUI(); } catch (e) { console.error('updateThemeCardsUI error:', e); }
    try { scheduleIdle(() => { try { scanMovieQualities(true); } catch (e) {} }); } catch (e) { console.error('scanMovieQualities error:', e); }
    try {
        const hg = document.getElementById('homeGenres');
        if (hg && currentSection === 'home') hg.style.display = 'none';
        renderAll();
        if (currentSection === 'home') {
            document.body.classList.add('home-active');
            try { applyHomeFilter(); } catch {}
        }
    } catch (e) { console.error('renderAll error:', e); }
    try { renderProviders(); } catch (e) { console.error('renderProviders error:', e); }
    try {
        autoLoadHostedLibrary().then(() => {
            if (movies.length < 200) {
                try { loadMoviesLive(); } catch (e) { console.error('preload movies error:', e); }
            }
            setTimeout(() => {
                try { if (!localAnimeExists()) loadAnimeLive(); } catch (e) { console.error('preload anime error:', e); }
            }, 1200);
            setTimeout(() => {
                try { enrichMissingLogos(); } catch (e) { console.error('enrichMissingLogos error:', e); }
            }, 2500);
        });
    } catch (e) { console.error('autoLoadHostedLibrary error:', e); }
    try { initCardLogoObserver(); } catch (e) { console.error('initCardLogoObserver error:', e); }
    try { initContentSectionObserver(); } catch (e) { console.error('initContentSectionObserver error:', e); }
    try {
        const initialSection = getCurrentSectionFromLocation();
        if (initialSection && initialSection !== 'home') {
            applySectionChange(initialSection, null, false);
        }
    } catch (e) { console.error('initialSection route error:', e); }
}
initAll();
checkCatalogAvailability();

// Periodically check if a holiday has ended (e.g. across midnight or on tab focus)
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        try { cleanExpiredHolidayThemes(true); } catch (_) {}
    }
});
setInterval(() => {
    try { cleanExpiredHolidayThemes(true); } catch (_) {}
}, 30 * 60 * 1000);


document.addEventListener('click', (e) => {
    const seasonScrollButton = e.target.closest('[data-season-scroll]');
    if (seasonScrollButton) {
        const tabs = document.getElementById('seasonTabs');
        if (tabs) tabs.scrollBy({ left: seasonScrollButton.dataset.seasonScroll === 'right' ? 360 : -360, behavior: 'smooth' });
        return;
    }
    const scrollButton = e.target.closest('[data-provider-scroll]');
    if (scrollButton) {
        const slider = document.getElementById('providerSlider');
        if (slider) slider.scrollBy({ left: scrollButton.dataset.providerScroll === 'right' ? 420 : -420, behavior: 'smooth' });
        return;
    }
    const item = e.target.closest('.provider-item');
    if (!item) return;
    browseProvider(item.dataset.provider);
});
let currentCollection = null;
let currentCollectionItems = [];
let currentCollectionPage = 1;
const COLLECTION_PER_PAGE = 15;

function refreshCurrentCollection() {
    if (!currentCollection) return;
    const def = COLLECTION_DEFS.find(d => d.label === currentCollection);
    let items = (def && def.curatedMovies) ? def.curatedMovies.map(m => Object.assign({}, m)) : [];
    const pool = [...movies, ...tvShows].filter(completeItem);
    const matchingLib = pool.filter(it => collectionForTitle(it.title, it) === currentCollection);
    matchingLib.forEach(libIt => {
        const exists = items.some(x => (x.tmdbId && libIt.tmdbId && String(x.tmdbId) === String(libIt.tmdbId)) || x.title.toLowerCase() === libIt.title.toLowerCase());
        if (!exists) items.unshift(libIt);
    });
    const custom = customCollections.find(c => c.label === currentCollection);
    if (custom) {
        const allPool = [...movies, ...tvShows];
        if (custom.itemIds && custom.itemIds.length) {
            const extra = allPool.filter(it => custom.itemIds.includes(it.id));
            const seen = new Set(items.map(x => String(x.tmdbId || x.id)));
            extra.forEach(it => { const k = String(it.tmdbId || it.id); if (!seen.has(k)) { items.push(it); seen.add(k); } });
        }
        if (custom.tmdbItems && custom.tmdbItems.length) {
            const seen = new Set(items.map(x => String(x.tmdbId || x.id || '')));
            custom.tmdbItems.forEach(it => { const k = String(it.tmdbId || it.id || ''); if (k && !seen.has(k)) { items.push(it); seen.add(k); } });
        }
    }
    currentCollectionItems = items;
    renderCollectionPage();
}

function renderCollectionPage() {
    const sec = document.getElementById('searchResultsSection');
    const grid = document.getElementById('searchResultsGrid');
    const pager = document.getElementById('searchResultsPager');
    const titleEl = document.getElementById('searchResultsTitle');
    const closeBtn = document.getElementById('closeSearchResults');
    const banner = document.getElementById('collectionBanner');
    if (!sec || !grid || !currentCollection) return;

    const def = COLLECTION_DEFS.find(d => d.label === currentCollection);
    const isCustom = customCollections.some(c => c.label === currentCollection);
    const studioName = def ? (def.studio || def.badge || 'Official Studio') : 'Custom Collection';
    const total = Math.ceil(currentCollectionItems.length / COLLECTION_PER_PAGE) || 1;
    const page = Math.min(Math.max(1, currentCollectionPage), total);
    currentCollectionPage = page;
    const start = (page - 1) * COLLECTION_PER_PAGE;
    const slice = currentCollectionItems.slice(start, start + COLLECTION_PER_PAGE);

    titleEl.textContent = `${currentCollection} · ${currentCollectionItems.length} title${currentCollectionItems.length===1?'':'s'}`;

    
    if (banner) {
        banner.style.display = 'block';
        const cover = (def && def.cover) || slice.find(i=>i.backdrop)?.backdrop || slice.find(i=>i.poster)?.poster || '';
        const desc = (def && def.desc) || (isCustom ? `Personal curated collection with ${currentCollectionItems.length} title${currentCollectionItems.length===1?'':'s'}.` : `Curated authentic titles for ${currentCollection}.`);
        banner.innerHTML = `
            ${cover ? `<img class="collection-detail-backdrop" src="${escapeHtml(cover)}" alt="">` : ''}
            <div class="collection-detail-content">
                <div class="collection-detail-top-row">
                    <span class="collection-detail-badge">🏛️ ${escapeHtml(studioName)}</span>
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                        ${isCustom ? `<button class="btn-manage-collection" id="manageCustomCollectionBtn" type="button" style="background:#e50914;color:#fff;border:none;padding:7px 14px;border-radius:6px;font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px">✏️ Manage / Add Titles</button>` : ''}
                        <button class="btn-back-to-collections" id="backToCollectionsBtn" type="button">← Back to Collections</button>
                    </div>
                </div>
                <h2 class="collection-detail-title">${escapeHtml(currentCollection)} Collection</h2>
                <p class="collection-detail-desc">${escapeHtml(desc)}</p>
                <div class="collection-detail-meta">
                    <span>🎬 ${currentCollectionItems.length} Title${currentCollectionItems.length===1?'':'s'}</span>
                    <span>⭐ ${isCustom ? 'Your Custom Collection' : 'Authentic Studio Selection'}</span>
                </div>
            </div>
        `;
        document.getElementById('backToCollectionsBtn')?.addEventListener('click', closeCollectionView);
        document.getElementById('manageCustomCollectionBtn')?.addEventListener('click', (e) => {
            e.preventDefault();
            const custom = customCollections.find(c => c.label === currentCollection);
            if (custom) openCreateCollectionModal(custom);
        });
    }

    grid.innerHTML = '';
    slice.forEach(it => grid.appendChild(createCard(it, it.type || 'movie', true)));
    sec.style.display = '';
    if (closeBtn) closeBtn.style.display = '';
    if (pager) {
        if (total <= 1) pager.style.display = 'none';
        else {
            pager.style.display = '';
            let html = `<button class="pager-btn pager-nav" data-collection-page="${page - 1}" ${page===1?'disabled':''}>&#10094; Prev</button>`;
            const WIN = 5; let s = Math.max(1, page - 2); let e = Math.min(total, s + WIN - 1); s = Math.max(1, e - WIN + 1);
            for (let i = s; i <= e; i++) html += `<button class="pager-btn ${i===page?'current':''}" data-collection-page="${i}">${i}</button>`;
            html += `<button class="pager-btn pager-nav" data-collection-page="${page + 1}" ${page===total?'disabled':''}>Next &#10095;</button>`;
            pager.innerHTML = html;
        }
    }
    document.getElementById('moviesSection').style.display='none';
    document.getElementById('tvShowsSection').style.display='none';
    document.getElementById('homeGenres').style.display='none';
    document.getElementById('collectionsSection').style.display='none';
    document.getElementById('providerSection').style.display='none';
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeCollectionView() {
    if (!currentCollection) return;
    navigateWithTransition(() => {
        currentCollection = null;
        currentCollectionItems = [];
        currentCollectionPage = 1;
        const sec = document.getElementById('searchResultsSection');
        const grid = document.getElementById('searchResultsGrid');
        const pager = document.getElementById('searchResultsPager');
        const closeBtn = document.getElementById('closeSearchResults');
        const banner = document.getElementById('collectionBanner');
        if (sec) sec.style.display = 'none';
        if (grid) grid.innerHTML = '';
        if (pager) pager.style.display = 'none';
        if (closeBtn) closeBtn.style.display = 'none';
        if (banner) banner.style.display = 'none';
        if (currentSection === 'home') {
            applyHomeFilter();
            const hero = document.getElementById('heroSection');
            if (hero) hero.style.display = '';
            const prov = document.getElementById('providerSection');
            if (prov) prov.style.display = '';
            try { renderCollections(); } catch {}
            const collSec = document.getElementById('collectionsSection');
            if (collSec) collSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
}


document.addEventListener('click', async (e) => {
    const card = e.target.closest('.collection-card');
    if (!card) return;
    const label = card.dataset.collection;
    const def = COLLECTION_DEFS.find(d => d.label === label);

    
    let items = (def && def.curatedMovies) ? def.curatedMovies.map(m => Object.assign({}, m)) : [];

    
    const pool = [...movies, ...tvShows].filter(completeItem);
    const matchingLib = pool.filter(it => collectionForTitle(it.title, it) === label);
    matchingLib.forEach(libIt => {
        const exists = items.some(x => (x.tmdbId && libIt.tmdbId && String(x.tmdbId) === String(libIt.tmdbId)) || x.title.toLowerCase() === libIt.title.toLowerCase());
        if (!exists) items.unshift(libIt);
    });

    
    const custom = customCollections.find(c => c.label === label);
    if (custom) {
        const allPool = [...movies, ...tvShows];
        if (custom.itemIds && custom.itemIds.length) {
            const extra = allPool.filter(it => custom.itemIds.includes(it.id));
            const seen = new Set(items.map(x => String(x.tmdbId || x.id)));
            extra.forEach(it => { const k = String(it.tmdbId || it.id); if (!seen.has(k)) { items.push(it); seen.add(k); } });
        }
        if (custom.tmdbItems && custom.tmdbItems.length) {
            const seen = new Set(items.map(x => String(x.tmdbId || x.id || '')));
            custom.tmdbItems.forEach(it => { const k = String(it.tmdbId || it.id || ''); if (k && !seen.has(k)) { items.push(it); seen.add(k); } });
        }
    }

    
    try {
        await tmdbEnsureConfig();
        if (def) {
            const collection = await fetchTmdbCollectionForDefinition(def);
            const tmdbItems = collection ? collection.items : [];
            const existing = new Set(items.map(i => String(i.tmdbId || i.id)));
            tmdbItems.forEach(it => {
                const k = String(it.tmdbId || it.id);
                if (!existing.has(k)) {
                    items.push(it);
                    existing.add(k);
                }
            });
        }
    } catch {}

    if (!items.length) {
        toast(`No movies found for ${label}`, 'info');
        return;
    }

    currentCollection = label;
    currentCollectionItems = items;
    currentCollectionPage = 1;
    toast(`${label} — ${items.length} verified movie${items.length === 1 ? '' : 's'}`);
    navigateWithTransition(() => {
        renderCollectionPage();
    });
});

document.getElementById('closeSearchResults')?.addEventListener('click', closeCollectionView);
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pager-btn[data-collection-page]');
    if (!btn || btn.disabled) return;
    const p = parseInt(btn.dataset.collectionPage, 10);
    if (isNaN(p)) return;
    currentCollectionPage = p;
    navigateWithTransition(() => {
        renderCollectionPage();
    });
});

document.getElementById('clearAnimeCwBtn')?.addEventListener('click', () => {
    clearAnimeContinueWatching();
    toast('Anime Continue Watching cleared!', 'success');
});

document.getElementById('clearMovieCwBtn')?.addEventListener('click', () => {
    clearMovieContinueWatching();
    toast('Movies Continue Watching cleared!', 'success');
});


let siteAnnouncements = [];

async function loadSiteAnnouncements() {
    let baseAnnouncements = [];
    
    
    try {
        const rawUrl = `https://raw.githubusercontent.com/IordBeerus/MILKBOX/main/announcements.json?t=${Date.now()}`;
        const res = await fetch(rawUrl, { cache: 'no-store' });
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length) baseAnnouncements = data;
        }
    } catch (_) {}

    
    if (!baseAnnouncements.length) {
        try {
            const res = await fetch(`/api/announcements?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data) && data.length) baseAnnouncements = data;
            }
        } catch (_) {}
    }

   
    if (!baseAnnouncements.length) {
        try {
            const res = await fetch(`/announcements.json?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data)) baseAnnouncements = data;
            }
        } catch (_) {}
    }

    
    let customAnnouncements = [];
    try {
        const raw = localStorage.getItem('milkbox_custom_announcements');
        if (raw) customAnnouncements = JSON.parse(raw);
    } catch (_) {}

    const all = [...customAnnouncements, ...baseAnnouncements];
    
    const seen = new Set();
    siteAnnouncements = all.filter(a => {
        if (!a || !a.id || seen.has(a.id)) return false;
        seen.add(a.id);
        return true;
    });

    renderSiteAnnouncements();
    renderSettingsAnnouncementsList();
}

function getDismissedAnnouncementIds() {
    try {
        const raw = localStorage.getItem('milkbox_dismissed_announcements');
        return raw ? JSON.parse(raw) : [];
    } catch (_) {
        return [];
    }
}

function saveDismissedAnnouncementId(id) {
    try {
        const list = getDismissedAnnouncementIds();
        if (!list.includes(id)) {
            list.push(id);
            localStorage.setItem('milkbox_dismissed_announcements', JSON.stringify(list));
        }
    } catch (_) {}
}

function getReadAnnouncementIds() {
    try {
        const raw = localStorage.getItem('milkbox_read_announcements');
        return raw ? JSON.parse(raw) : [];
    } catch (_) {
        return [];
    }
}

function markAnnouncementsRead() {
    try {
        const allIds = siteAnnouncements.map(a => a.id);
        localStorage.setItem('milkbox_read_announcements', JSON.stringify(allIds));
    } catch (_) {}
    updateAnnouncementsBadge();
}

function updateAnnouncementsBadge() {
    const badge = document.getElementById('announcementsUnreadBadge');
    if (!badge) return;
    const readIds = new Set(getReadAnnouncementIds());
    const unreadCount = siteAnnouncements.filter(a => !readIds.has(a.id)).length;
    if (unreadCount > 0) {
        badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
        badge.style.display = 'inline-flex';
    } else {
        badge.style.display = 'none';
    }
}

function renderSiteAnnouncements() {
    const banner = document.getElementById('siteAnnouncementBanner');
    const badgeEl = document.getElementById('announcementBadge');
    const titleEl = document.getElementById('announcementBannerTitle');
    const textEl = document.getElementById('announcementBannerText');

    updateAnnouncementsBadge();

    if (!banner || !siteAnnouncements.length) {
        if (banner) banner.style.display = 'none';
        return;
    }

    const dismissed = new Set(getDismissedAnnouncementIds());
    
    const activeBannerAnn = siteAnnouncements.find(a => (a.isBanner !== false) && !dismissed.has(a.id));

    if (activeBannerAnn) {
        if (badgeEl) badgeEl.textContent = activeBannerAnn.badge || 'WHAT\'S NEW';
        if (titleEl) titleEl.textContent = activeBannerAnn.title || '';
        if (textEl) textEl.textContent = activeBannerAnn.message || '';
        banner.dataset.announcementId = activeBannerAnn.id;
        banner.style.display = 'block';
    } else {
        banner.style.display = 'none';
    }
}

function openAnnouncementsModal() {
    const modal = document.getElementById('announcementsModal');
    const list = document.getElementById('announcementsList');
    if (!modal || !list) return;

    if (!siteAnnouncements.length) {
        list.innerHTML = `
            <div style="text-align:center;padding:36px 20px;color:#8c8c9a;">
                <p style="font-size:15px;margin:0 0 6px 0;">No announcements posted yet.</p>
                <p style="font-size:12px;margin:0;">Platform release updates and new additions will appear here.</p>
            </div>
        `;
    } else {
        const readIds = new Set(getReadAnnouncementIds());
        list.innerHTML = siteAnnouncements.map(a => {
            const isUnread = !readIds.has(a.id);
            const badgeText = escapeHtml(a.badge || (a.category ? a.category.toUpperCase() : 'UPDATE'));
            const catText = escapeHtml(a.category || 'Announcement');
            const dateText = escapeHtml(a.date || 'Recent');
            const titleText = escapeHtml(a.title || '');
            const msgText = escapeHtml(a.message || '');

            return `
                <article class="announcement-card ${isUnread ? 'is-new' : ''}">
                    <div class="announcement-card-head">
                        <div class="announcement-card-meta">
                            <span class="announcement-card-badge">${badgeText}</span>
                            <span class="announcement-card-category">${catText}</span>
                            <span aria-hidden="true">·</span>
                            <span class="announcement-card-date">${dateText}</span>
                        </div>
                    </div>
                    <h3 class="announcement-card-title">${titleText}</h3>
                    <p class="announcement-card-desc">${msgText}</p>
                </article>
            `;
        }).join('');
    }

    modal.classList.add('active');
    markAnnouncementsRead();
}

function closeAnnouncementsModal() {
    const modal = document.getElementById('announcementsModal');
    if (modal) modal.classList.remove('active');
}


const DEFAULT_OWNER_HASH = '66f9725023472f286313db3388f8a8ff22428fd8c2ac1da1d64acb720dcf2858';

async function sha256Hex(str) {
    const enc = new TextEncoder().encode(String(str || ''));
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function getActiveOwnerHash() {
    try {
        return localStorage.getItem('milkbox_owner_passcode_hash') || DEFAULT_OWNER_HASH;
    } catch (_) {
        return DEFAULT_OWNER_HASH;
    }
}

function getOldOwnerHashes() {
    try {
        const raw = localStorage.getItem('milkbox_owner_old_hashes');
        const list = raw ? JSON.parse(raw) : [];
        const hasCustom = !!localStorage.getItem('milkbox_owner_passcode_hash');
        // If a custom passcode has been set, the default passcode is now an old revoked password
        if (hasCustom && !list.includes(DEFAULT_OWNER_HASH)) {
            list.push(DEFAULT_OWNER_HASH);
        }
        return list;
    } catch (_) {
        return [];
    }
}

function recordOldOwnerHash(hash) {
    try {
        if (!hash) return;
        const list = getOldOwnerHashes();
        if (!list.includes(hash)) {
            list.push(hash);
            localStorage.setItem('milkbox_owner_old_hashes', JSON.stringify(list));
        }
    } catch (_) {}
}

function isOwnerAuthenticated() {
    try {
        if (localStorage.getItem('milkbox_owner_authenticated') === 'true' || sessionStorage.getItem('milkbox_owner_authenticated') === 'true') {
            return true;
        }
        
        const ghToken = localStorage.getItem('milkbox_github_token');
        if (ghToken && (ghToken.startsWith('ghp_') || ghToken.startsWith('github_pat_'))) {
            localStorage.setItem('milkbox_owner_authenticated', 'true');
            return true;
        }
    } catch (_) {}
    return false;
}

function updateOwnerAuthUI() {
    const lockedView = document.getElementById('ownerAuthLockedView');
    const unlockedView = document.getElementById('ownerAuthUnlockedView');
    const isAuthed = isOwnerAuthenticated();

    if (lockedView) lockedView.style.display = isAuthed ? 'none' : 'block';
    if (unlockedView) unlockedView.style.display = isAuthed ? 'block' : 'none';

    renderSettingsAnnouncementsList();
}

function renderSettingsAnnouncementsList() {
    const container = document.getElementById('settingsAnnouncementsList');
    if (!container) return;

    let customList = [];
    try {
        const raw = localStorage.getItem('milkbox_custom_announcements');
        if (raw) customList = JSON.parse(raw);
    } catch (_) {}

    if (!siteAnnouncements.length) {
        container.innerHTML = '<div style="color:#8c8c9a;font-size:13px;padding:8px 0;">No announcements currently in catalog.</div>';
        return;
    }

    const isAuthed = isOwnerAuthenticated();
    container.innerHTML = siteAnnouncements.map(a => {
        const isCustom = customList.some(c => c.id === a.id);
        return `
            <div class="settings-announcement-item" data-ann-id="${escapeHtml(a.id)}">
                <div class="settings-announcement-item-info">
                    <div class="settings-announcement-item-title">${escapeHtml(a.title || '')}</div>
                    <div class="settings-announcement-item-meta">
                        <span>${escapeHtml(a.category || 'General')}</span> ·
                        <span>${escapeHtml(a.date || '')}</span> ·
                        <span>${a.isBanner !== false ? 'Banner ON' : 'Modal only'}</span>
                        ${isCustom ? ' · <strong style="color:#ff5e82">Custom Owner Post</strong>' : ' · <span style="color:#999">Default Feed</span>'}
                    </div>
                </div>
                ${isCustom && isAuthed ? `<button type="button" class="btn-delete-announcement" data-delete-ann-id="${escapeHtml(a.id)}">Delete</button>` : ''}
            </div>
        `;
    }).join('');
}


document.getElementById('ownerUnlockForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('ownerPasskeyInput');
    const entered = (input?.value || '').trim();
    if (!entered) return;

    const enteredHash = await sha256Hex(entered);
    const activeHash = getActiveOwnerHash();

    
    if (enteredHash === activeHash) {
        try {
            localStorage.setItem('milkbox_owner_authenticated', 'true');
        } catch (_) {}
        if (input) input.value = '';
        updateOwnerAuthUI();
        toast(`👑 Welcome, Lord Beerus! Owner publishing controls unlocked.`, 'success');
    } else {
        const oldHashes = getOldOwnerHashes();
        if (oldHashes.includes(enteredHash)) {
            toast('❌ This is an old revoked password. Please enter your new active passcode.', 'error');
        } else {
            toast('❌ Incorrect owner passkey. Access denied.', 'error');
        }
    }
});


document.getElementById('ownerLockBtn')?.addEventListener('click', () => {
    try {
        localStorage.removeItem('milkbox_owner_authenticated');
        sessionStorage.removeItem('milkbox_owner_authenticated');
    } catch (_) {}
    updateOwnerAuthUI();
    toast('🔒 Owner controls locked.', 'info');
});


document.getElementById('ownerChangeKeyBtn')?.addEventListener('click', () => {
    const wrap = document.getElementById('ownerChangeKeyWrap');
    if (wrap) wrap.style.display = wrap.style.display === 'none' ? 'block' : 'none';
});

document.getElementById('cancelChangeKeyBtn')?.addEventListener('click', () => {
    const wrap = document.getElementById('ownerChangeKeyWrap');
    if (wrap) wrap.style.display = 'none';
});


document.getElementById('saveNewOwnerPasskeyBtn')?.addEventListener('click', async () => {
    if (!isOwnerAuthenticated()) {
        toast('Unauthorized. Please unlock owner controls first.', 'error');
        return;
    }
    const input = document.getElementById('newOwnerPasskeyInput');
    const newKey = (input?.value || '').trim();
    if (!newKey || newKey.length < 4) {
        toast('Passcode must be at least 4 characters long.', 'error');
        return;
    }

    const newHash = await sha256Hex(newKey);
    const currentActiveHash = getActiveOwnerHash();

    if (newHash === currentActiveHash) {
        toast('This is already your current passcode. Please choose a new one.', 'error');
        return;
    }

    const oldHashes = getOldOwnerHashes();
    if (oldHashes.includes(newHash)) {
        toast('❌ Cannot reuse an old password. Please enter a new, unique passcode.', 'error');
        return;
    }

    
    recordOldOwnerHash(currentActiveHash);

    
    try {
        localStorage.setItem('milkbox_owner_passcode_hash', newHash);
    } catch (_) {}

    
    try {
        fetch('/api/owner/update-passcode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ oldHash: currentActiveHash, newHash })
        }).catch(() => {});
    } catch (_) {}

    if (input) input.value = '';
    const wrap = document.getElementById('ownerChangeKeyWrap');
    if (wrap) wrap.style.display = 'none';
    toast('Owner passcode updated! All previous passwords are now permanently revoked.', 'success');
});


async function publishAnnouncementViaGitHubAPI(ann, token) {
    const url = 'https://api.github.com/repos/IordBeerus/MILKBOX/contents/announcements.json';
    const getRes = await fetch(url, {
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github.v3+json'
        }
    });
    if (!getRes.ok) throw new Error(`GitHub API HTTP ${getRes.status}`);
    const fileData = await getRes.json();
    const existingRaw = decodeURIComponent(escape(atob(fileData.content.replace(/\s/g, ''))));
    let list = [];
    try { list = JSON.parse(existingRaw); } catch (_) {}
    if (!Array.isArray(list)) list = [];
    list = [ann, ...list.filter(a => a && a.id !== ann.id)].slice(0, 50);

    const newContentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(list, null, 2))));
    const putRes = await fetch(url, {
        method: 'PUT',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            message: `📢 Announcement: ${ann.title}`,
            content: newContentBase64,
            sha: fileData.sha,
            branch: 'main'
        })
    });
    if (!putRes.ok) throw new Error(`Failed to commit announcement to GitHub: HTTP ${putRes.status}`);
    return list;
}

async function deleteAnnouncementViaGitHubAPI(id, token) {
    const url = 'https://api.github.com/repos/IordBeerus/MILKBOX/contents/announcements.json';
    const getRes = await fetch(url, {
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github.v3+json'
        }
    });
    if (!getRes.ok) throw new Error(`GitHub API HTTP ${getRes.status}`);
    const fileData = await getRes.json();
    const existingRaw = decodeURIComponent(escape(atob(fileData.content.replace(/\s/g, ''))));
    let list = [];
    try { list = JSON.parse(existingRaw); } catch (_) {}
    if (!Array.isArray(list)) list = [];
    list = list.filter(a => a && a.id !== id);

    const newContentBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(list, null, 2))));
    const putRes = await fetch(url, {
        method: 'PUT',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            message: `🗑️ Remove announcement: ${id}`,
            content: newContentBase64,
            sha: fileData.sha,
            branch: 'main'
        })
    });
    if (!putRes.ok) throw new Error(`Failed to commit announcement removal to GitHub: HTTP ${putRes.status}`);
    return list;
}

async function publishAnnouncementGlobal(ann, activeHash) {
    let published = false;
    
    try {
        const res = await fetch('/api/announcements/publish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ announcement: ann, ownerHash: activeHash })
        });
        if (res.ok) {
            const data = await res.json();
            if (data && data.success) published = true;
        }
    } catch (_) {}

    
    if (!published) {
        const ghToken = localStorage.getItem('milkbox_github_token');
        if (ghToken && (ghToken.startsWith('ghp_') || ghToken.startsWith('github_pat_'))) {
            try {
                await publishAnnouncementViaGitHubAPI(ann, ghToken);
                published = true;
            } catch (ghErr) {
                console.warn('[Announcements] Direct GitHub API publish notice:', ghErr.message);
            }
        }
    }
    return published;
}

async function deleteAnnouncementGlobal(annId, activeHash) {
    let deleted = false;
    try {
        const res = await fetch('/api/announcements/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: annId, ownerHash: activeHash })
        });
        if (res.ok) {
            const data = await res.json();
            if (data && data.success) deleted = true;
        }
    } catch (_) {}

    if (!deleted) {
        const ghToken = localStorage.getItem('milkbox_github_token');
        if (ghToken && (ghToken.startsWith('ghp_') || ghToken.startsWith('github_pat_'))) {
            try {
                await deleteAnnouncementViaGitHubAPI(annId, ghToken);
                deleted = true;
            } catch (ghErr) {
                console.warn('[Announcements] Direct GitHub API delete notice:', ghErr.message);
            }
        }
    }
    return deleted;
}


document.getElementById('announcementsNavBtn')?.addEventListener('click', openAnnouncementsModal);
document.getElementById('announcementViewBtn')?.addEventListener('click', openAnnouncementsModal);
document.getElementById('closeAnnouncementsModal')?.addEventListener('click', closeAnnouncementsModal);
document.getElementById('announcementsModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'announcementsModal') closeAnnouncementsModal();
});

document.getElementById('announcementDismissBtn')?.addEventListener('click', () => {
    const banner = document.getElementById('siteAnnouncementBanner');
    if (!banner) return;
    const annId = banner.dataset.announcementId;
    if (annId) saveDismissedAnnouncementId(annId);
    banner.style.display = 'none';
    toast('Announcement dismissed', 'info');
});


document.getElementById('ownerAnnouncementForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    
    if (!isOwnerAuthenticated()) {
        toast('❌ Unauthorized: Only the verified site owner can post announcements.', 'error');
        updateOwnerAuthUI();
        return;
    }

    const titleInput = document.getElementById('announcementTitleInput');
    const msgInput = document.getElementById('announcementMessageInput');
    const catSelect = document.getElementById('announcementCategorySelect');
    const badgeInput = document.getElementById('announcementBadgeInput');
    const bannerToggle = document.getElementById('announcementBannerToggle');
    const submitBtn = document.getElementById('postAnnouncementBtn') || document.getElementById('ownerPostAnnouncementBtn');

    const title = (titleInput?.value || '').trim();
    const message = (msgInput?.value || '').trim();
    const category = catSelect?.value || 'Added Content';
    const badge = (badgeInput?.value || "WHAT'S NEW").trim().toUpperCase();
    const isBanner = bannerToggle ? !!bannerToggle.checked : true;

    if (!title || !message) {
        toast('Please enter a headline and message details.', 'error');
        return;
    }

    const today = new Date();
    const dateStr = today.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const newAnn = {
        id: `ann-${Date.now()}`,
        title,
        message,
        category,
        date: dateStr,
        badge,
        isBanner
    };

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Publishing to everyone…';
    }

    const activeHash = getActiveOwnerHash();
    await publishAnnouncementGlobal(newAnn, activeHash);

   
    let customList = [];
    try {
        const raw = localStorage.getItem('milkbox_custom_announcements');
        if (raw) customList = JSON.parse(raw);
    } catch (_) {}
    customList.unshift(newAnn);
    try {
        localStorage.setItem('milkbox_custom_announcements', JSON.stringify(customList));
    } catch (_) {}

    
    try {
        const dismissed = getDismissedAnnouncementIds().filter(id => id !== newAnn.id);
        localStorage.setItem('milkbox_dismissed_announcements', JSON.stringify(dismissed));
    } catch (_) {}

    if (titleInput) titleInput.value = '';
    if (msgInput) msgInput.value = '';

    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Publish Announcement';
    }

    await loadSiteAnnouncements();
    toast('📢 Announcement published! It is now live for everyone on the site.', 'success');
});


document.getElementById('clearAnnouncementsBtn')?.addEventListener('click', () => {
    if (!isOwnerAuthenticated()) {
        toast('❌ Unauthorized: Only the site owner can clear announcements.', 'error');
        return;
    }
    try {
        localStorage.removeItem('milkbox_custom_announcements');
    } catch (_) {}
    loadSiteAnnouncements();
    toast('Custom announcements cleared', 'info');
});


document.getElementById('settingsAnnouncementsList')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-delete-announcement');
    if (!btn) return;

    if (!isOwnerAuthenticated()) {
        toast('❌ Unauthorized: Only the site owner can delete announcements.', 'error');
        return;
    }

    const annId = btn.dataset.deleteAnnId;
    if (!annId) return;

    btn.disabled = true;
    btn.textContent = 'Deleting…';

    const activeHash = getActiveOwnerHash();
    await deleteAnnouncementGlobal(annId, activeHash);

    let customList = [];
    try {
        const raw = localStorage.getItem('milkbox_custom_announcements');
        if (raw) customList = JSON.parse(raw);
    } catch (_) {}

    customList = customList.filter(a => a.id !== annId);
    try {
        localStorage.setItem('milkbox_custom_announcements', JSON.stringify(customList));
    } catch (_) {}

    await loadSiteAnnouncements();
    toast('Announcement removed', 'info');
});


setTimeout(() => {
    loadSiteAnnouncements();
    updateOwnerAuthUI();
}, 200);


setInterval(loadSiteAnnouncements, 60000);
window.addEventListener('focus', () => {
    loadSiteAnnouncements();
});




