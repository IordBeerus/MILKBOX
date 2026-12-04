/* MILKBOX Silent Background Discord Presence Auto-Sync (Zero UI, Zero Sign-In) */
(function (window, document) {
    'use strict';

    const LOCAL_BRIDGE_URL = 'http://127.0.0.1:6477';
    const DEFAULT_ICON_URL = 'https://raw.githubusercontent.com/IordBeerus/MILKBOX/main/SiteIcon.png';
    const SESSION_START_KEY = 'milkbox_discord_browsing_start_v1';

    const SECTION_LABELS = {
        home: 'On the home page',
        movies: 'Browsing Movies',
        tvshows: 'Browsing TV Shows',
        anime: 'Browsing Anime',
        manga: 'Browsing Manga',
        trending: 'Exploring Trending',
        streaming: 'Browsing Streaming',
        free: 'Browsing Free To Watch',
        livetv: 'Browsing Live TV Channels',
        providers: 'Browsing Providers',
        theaters: 'Checking In Theaters',
        popular: 'Browsing Most Popular',
        music: 'Browsing Music',
        mylist: 'Viewing My List'
    };

    let lastContextKey = '';
    let serverClockOffsetMs = 0;
    let activityStartedAt = getInitialBrowsingStart();
    let lastSignature = '';
    let lastPushAt = 0;
    let lastStateChangePushAt = 0;
    let retryAfter = 0;
    let cooldownConfirmTimer = null;

    function getSyncedNow() {
        return Date.now() + serverClockOffsetMs;
    }

    async function calibrateServerClock() {
        try {
            let bestRtt = Infinity;
            let bestOffset = null;
            for (let i = 0; i < 2; i++) {
                const t0 = Date.now();
                const res = await fetch('/api/time', { cache: 'no-store' });
                const t1 = Date.now();
                if (!res.ok) continue;
                const data = await res.json();
                if (data && Number.isFinite(Number(data.now))) {
                    const rtt = Math.max(0, t1 - t0);
                    const offset = (Number(data.now) + Math.round(rtt / 2)) - t1;
                    if (rtt < bestRtt) {
                        bestRtt = rtt;
                        bestOffset = offset;
                    }
                }
            }
            if (bestOffset !== null && Math.abs(bestOffset) < 24 * 60 * 60 * 1000) {
                const prevOffset = serverClockOffsetMs;
                serverClockOffsetMs = bestOffset;
                if (Math.abs(bestOffset - prevOffset) >= 1000) {
                    if (lastContextKey === 'browsing') {
                        activityStartedAt = getInitialBrowsingStart();
                    }
                    sync(false);
                }
            }
        } catch {}
    }

    function getInitialBrowsingStart() {
        const now = getSyncedNow();
        try {
            const raw = sessionStorage.getItem(SESSION_START_KEY);
            const parsed = Number(raw);
            if (Number.isFinite(parsed) && parsed > 1700000000000 && parsed <= now) {
                return parsed;
            }
            sessionStorage.setItem(SESSION_START_KEY, String(now));
            return now;
        } catch {
            return now;
        }
    }

    function getText(id) {
        const el = document.getElementById(id);
        return el ? String(el.textContent || '').trim() : '';
    }

    function isVisibleEl(id) {
        const el = document.getElementById(id);
        if (!el) return false;
        if (el.classList.contains('active') || el.classList.contains('open') || el.classList.contains('show')) {
            return true;
        }
        try {
            const style = window.getComputedStyle(el);
            return style && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
        } catch {
            return false;
        }
    }

    /**
     * Converts any MILKBOX poster/cover URL into a Discord-compatible public HTTPS image URL.
     * Discord Rich Presence can only fetch public https:// URLs (never relative /api/... or localhost).
     */
    function normalizeDiscordImageUrl(raw) {
        if (!raw || typeof raw !== 'string') return '';
        let str = raw.trim();
        if (!str) return '';

        // Strip CSS url("...") wrapper if pulled from backgroundImage
        const cssMatch = str.match(/^url\((['"]?)(.*?)\1\)$/i);
        if (cssMatch) str = cssMatch[2].trim();

        // Recover original TMDB path from /api/image-fallback?path=/xyz.jpg
        if (str.includes('/api/image-fallback')) {
            try {
                const u = new URL(str, window.location.origin);
                const tmdbPath = u.searchParams.get('path') || '';
                if (tmdbPath && tmdbPath.startsWith('/')) {
                    return `https://image.tmdb.org/t/p/w500${tmdbPath}`;
                }
            } catch {}
            return '';
        }

        // Handle bare TMDB relative path like /abc123.jpg
        if (/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(str)) {
            return `https://image.tmdb.org/t/p/w500${str}`;
        }

        // Upgrade http:// to https:// for known CDNs
        if (/^http:\/\//i.test(str)) {
            str = 'https://' + str.slice(7);
        }

        if (!/^https:\/\//i.test(str)) return '';
        try {
            const parsed = new URL(str);
            const h = parsed.hostname.toLowerCase();
            if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return '';
            // Prefer fast w500 sizing for TMDB posters so Discord loads them reliably
            if (h === 'image.tmdb.org' && /\/t\/p\/original\//.test(parsed.pathname)) {
                parsed.pathname = parsed.pathname.replace('/t/p/original/', '/t/p/w500/');
            }
            return parsed.toString().slice(0, 256);
        } catch {
            return '';
        }
    }

    function resolveItemPoster(item, extraCandidates = []) {
        const candidates = [];
        if (item && typeof item === 'object') {
            candidates.push(
                item.poster,
                item.poster_path,
                item.coverImage && (item.coverImage.extraLarge || item.coverImage.large || item.coverImage.medium || item.coverImage),
                item.cover,
                item.image,
                item.thumbnail,
                item.backdrop,
                item.backdrop_path
            );
        }
        for (const extra of extraCandidates) candidates.push(extra);

        for (const cand of candidates) {
            if (typeof cand !== 'string' || !cand.trim()) continue;
            const url = normalizeDiscordImageUrl(cand);
            if (url) return url;
        }
        return '';
    }

    function getWatchPartyStateText() {
        try {
            const wp = window.MilkboxWatchParty;
            if (wp && wp.state && wp.state.roomCode) {
                const count = Array.isArray(wp.state.participants) ? wp.state.participants.length : 1;
                return `Watch Party · ${count} watching`;
            }
        } catch {}
        return '';
    }

    function detectActiveSection() {
        const body = document.body;
        if (body && body.classList) {
            for (const cls of Array.from(body.classList)) {
                if (cls.endsWith('-active')) {
                    const sec = cls.slice(0, -'-active'.length);
                    if (SECTION_LABELS[sec]) return sec;
                }
            }
        }
        const activeLink = document.querySelector('.nav-link.active[data-section]');
        if (activeLink) {
            const sec = activeLink.getAttribute('data-section');
            if (sec && SECTION_LABELS[sec]) return sec;
        }
        return 'home';
    }

    function looksLikeAnime(item, explicitFlag) {
        if (explicitFlag) return true;
        if (!item || typeof item !== 'object') return false;
        if (item.anilistId || item.anilist_id || item.malId || item.animekaiSlug) return true;
        const g = Array.isArray(item.genre) ? item.genre.join(' ') : String(item.genre || '');
        return /anime/i.test(g);
    }

    function detectActivity() {
        const watchPartyText = getWatchPartyStateText();

        // 1. Live TV Player
        if (isVisibleEl('liveTvPlayerModal')) {
            const channelName = getText('liveTvPlayerTitle') || 'Live TV Channel';
            const category = getText('liveTvPlayerCategory') || 'Live TV';
            return {
                contextKey: `livetv:${channelName}`,
                type: 0,
                details: channelName,
                state: watchPartyText || `${category} · Live`,
                largeImage: DEFAULT_ICON_URL,
                largeImageText: channelName,
                smallImage: '',
                smallImageText: ''
            };
        }

        // 2. Movie / TV Show / Anime Player
        if (isVisibleEl('playerModal') || isVisibleEl('animeTheater')) {
            const ctx = window.__milkboxCurrentPlay || window.playContext || {};
            const item = ctx.item || (isVisibleEl('animeTheater') ? window.__milkboxCurrentAnime : null) || {};
            const animePosterEl = document.getElementById('animeLeftPoster');
            const animePosterSrc = animePosterEl ? animePosterEl.getAttribute('src') || animePosterEl.src || '' : '';

            const title = item.title || ctx.title || getText('animeLeftTitle') || getText('playerHeaderTitle') || 'Streaming';
            const subtitle = getText('playerSubtitle') || getText('animeBcEp') || '';
            const isMovie = ctx.type === 'movie' || item.type === 'movie' || item.media_type === 'movie';
            const isAnime = looksLikeAnime(item, ctx.isAnime || ctx.type === 'anime' || isVisibleEl('animeTheater'));
            const isTv = !isMovie && !isAnime && (ctx.type === 'tv' || item.type === 'tv' || item.media_type === 'tv');
            const epNum = !isMovie ? (ctx.episode || item.episode || '') : '';
            const seNum = !isMovie ? (ctx.season || item.season || '') : '';

            let stateLine = watchPartyText;
            if (!stateLine) {
                if (isMovie) {
                    stateLine = isAnime ? 'Watching Anime Movie' : 'Watching Movie';
                } else if (isAnime && epNum) {
                    stateLine = `Episode ${epNum}`;
                } else if (isAnime && subtitle && !/^season\s+1\b/i.test(subtitle)) {
                    stateLine = subtitle;
                } else if (isTv && seNum && epNum) {
                    stateLine = `Season ${seNum} · Episode ${epNum}`;
                } else if (subtitle && subtitle !== title) {
                    stateLine = subtitle;
                } else if (isAnime) {
                    stateLine = 'Watching Anime';
                } else if (isTv) {
                    stateLine = 'Watching TV Show';
                } else {
                    stateLine = 'Watching Movie';
                }
            }

            const poster = resolveItemPoster(item, [
                ctx.poster,
                ctx.backdrop,
                animePosterSrc
            ]);

            return {
                contextKey: `watch:${title}:${seNum}:${epNum}`,
                type: 0,
                details: title,
                state: stateLine,
                largeImage: poster || DEFAULT_ICON_URL,
                largeImageText: title,
                smallImage: poster ? DEFAULT_ICON_URL : '',
                smallImageText: poster ? 'MILKBOX' : ''
            };
        }

        // 3. Selected Movie / TV Show / Anime Info Modal
        if (isVisibleEl('infoModal')) {
            const infoState = window.__milkboxCurrentInfo || {};
            const item = infoState.item || infoState.rawItem || {};
            const rawItem = infoState.rawItem || {};
            const title = item.title || rawItem.title || getText('infoTitle');

            if (title) {
                const backdropEl = document.getElementById('infoBackdrop');
                const backdropBg = backdropEl && backdropEl.style ? backdropEl.style.backgroundImage : '';
                const isAnime = looksLikeAnime(item, infoState.isAnime) || looksLikeAnime(rawItem, false);
                const isTv = !isAnime && (infoState.type === 'tv' || item.type === 'tv');
                const typeLabel = isAnime ? 'Anime' : (isTv ? 'TV Show' : 'Movie');

                const poster = resolveItemPoster(item, [
                    rawItem.poster,
                    rawItem.poster_path,
                    rawItem.backdrop,
                    rawItem.backdrop_path,
                    backdropBg
                ]);

                return {
                    contextKey: `info:${title}`,
                    type: 0,
                    details: title,
                    state: watchPartyText || `Viewing ${typeLabel}`,
                    largeImage: poster || DEFAULT_ICON_URL,
                    largeImageText: title,
                    smallImage: poster ? DEFAULT_ICON_URL : '',
                    smallImageText: poster ? 'MILKBOX' : ''
                };
            }
        }

        // 4. Manga Reader
        if (isVisibleEl('mangaModal') || isVisibleEl('mangaReaderModal')) {
            const mangaTitle = getText('mangaReadName') || getText('mangaTitle') || 'Reading Manga';
            const chapter = getText('mangaReadChapterLabel') || 'Reading a chapter';
            const coverEl = document.getElementById('mangaCoverImg');
            const cover = coverEl && coverEl.src ? normalizeDiscordImageUrl(coverEl.src) : '';
            return {
                contextKey: `manga:${mangaTitle}:${chapter}`,
                type: 0,
                details: mangaTitle,
                state: chapter,
                largeImage: cover || DEFAULT_ICON_URL,
                largeImageText: mangaTitle,
                smallImage: cover ? DEFAULT_ICON_URL : '',
                smallImageText: cover ? 'MILKBOX' : ''
            };
        }

        // 5. Milkify Music Player
        try {
            const mp = window.musifyPlayer;
            if (mp && mp.isPlaying) {
                const track = Array.isArray(mp.tracks) && typeof mp.currentIndex === 'number'
                    ? mp.tracks[mp.currentIndex]
                    : null;
                const songTitle = (track && track.title) || getText('musifyNowTitle') || 'Playing Music';
                const artist = (track && track.artist) || getText('musifyNowArtist') || 'Milkify';
                const artEl = document.getElementById('musifyAlbumArt');
                const artCandidate = (track && (track.artwork || track.cover)) || (artEl && artEl.src) || '';
                const artUrl = normalizeDiscordImageUrl(artCandidate);
                return {
                    contextKey: `music:${songTitle}:${artist}`,
                    type: 0,
                    details: songTitle,
                    state: `by ${artist}`,
                    largeImage: artUrl || DEFAULT_ICON_URL,
                    largeImageText: songTitle,
                    smallImage: artUrl ? DEFAULT_ICON_URL : '',
                    smallImageText: artUrl ? 'MILKBOX' : ''
                };
            }
        } catch {}

        // 6. Default Browsing State
        const section = detectActiveSection();
        return {
            contextKey: 'browsing',
            type: 0,
            details: watchPartyText ? 'In a Watch Party' : 'Browsing',
            state: watchPartyText || SECTION_LABELS[section] || 'On the home page',
            largeImage: DEFAULT_ICON_URL,
            largeImageText: 'MILKBOX',
            smallImage: '',
            smallImageText: ''
        };
    }

    async function pushToDiscordBridge(payload) {
        const now = Date.now();
        if (now < retryAfter) return false;
        try {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;
            const res = await fetch(`${LOCAL_BRIDGE_URL}/presence`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller ? controller.signal : undefined
            });
            if (timer) clearTimeout(timer);
            if (!res.ok) throw new Error('Bridge error');
            return true;
        } catch {
            retryAfter = Date.now() + 8000;
            return false;
        }
    }

    function formatTimeShort(totalSec) {
        const s = Math.max(0, Math.floor(Number(totalSec) || 0));
        const hrs = Math.floor(s / 3600);
        const mins = Math.floor((s % 3600) / 60);
        const secs = s % 60;
        const pad = (n) => String(n).padStart(2, '0');
        return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
    }

    function findActiveVideoElement() {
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

    function getLiveMediaPlayback() {
        // 1. Direct <video> inside playerFrame OR same-origin /milkbox-embed.html iframe
        const vid = findActiveVideoElement();
        if (vid && Number.isFinite(vid.currentTime) && vid.currentTime >= 0) {
            const isInitialBuffering = vid.paused && vid.readyState < 2 && vid.currentTime < 0.5;
            return {
                currentTime: vid.currentTime,
                duration: Number.isFinite(vid.duration) ? vid.duration : 0,
                paused: isInitialBuffering ? false : Boolean(vid.paused)
            };
        }

        // 2. App playback clock (tracks resume offset, embed postMessages, and elapsed watch time)
        const clock = window.__milkboxPlaybackClock;
        if (clock && typeof clock === 'object' && Number.isFinite(clock.currentTime)) {
            const extra = clock.paused ? 0 : Math.max(0, (Date.now() - (clock.updatedAt || Date.now())) / 1000);
            return {
                currentTime: Math.max(0, clock.currentTime + extra),
                duration: Number.isFinite(clock.duration) ? clock.duration : 0,
                paused: Boolean(clock.paused)
            };
        }

        return null;
    }

    function sync(force = false) {
        const act = detectActivity();
        const localNow = Date.now();
        const now = getSyncedNow();
        let isPaused = false;
        let resolvedState = act.state;

        const isWatchingVideo = act.contextKey.startsWith('watch:');
        const isListeningMusic = act.contextKey.startsWith('music:');
        const contextChanged = act.contextKey !== lastContextKey;

        if (contextChanged) {
            if (act.contextKey === 'browsing') {
                activityStartedAt = getInitialBrowsingStart();
            } else if (isWatchingVideo) {
                const mediaClock = getLiveMediaPlayback();
                const resumeSec = mediaClock ? mediaClock.currentTime : Number((window.__milkboxCurrentPlay && window.__milkboxCurrentPlay.resumeTime) || 0);
                isPaused = Boolean(mediaClock && mediaClock.paused);
                activityStartedAt = Math.min(now, now - Math.floor(Math.max(0, resumeSec) * 1000));
                if (isPaused) {
                    resolvedState = resumeSec > 1 ? `Paused · ${formatTimeShort(resumeSec)}` : 'Paused';
                }
            } else if (isListeningMusic) {
                const audioEl = window.musifyPlayer && window.musifyPlayer.audio;
                const cur = audioEl && Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : 0;
                isPaused = Boolean(audioEl && audioEl.paused);
                activityStartedAt = Math.min(now, now - Math.floor(Math.max(0, cur) * 1000));
            } else {
                activityStartedAt = now;
            }
            lastContextKey = act.contextKey;
        } else if (isWatchingVideo) {
            const mediaClock = getLiveMediaPlayback();
            if (mediaClock) {
                isPaused = Boolean(mediaClock.paused);
                if (!isPaused) {
                    const targetStart = Math.min(now, now - Math.floor(Math.max(0, mediaClock.currentTime) * 1000));
                    // Re-anchor Discord's elapsed timer whenever playback jumps or drifts > 1.2s (seek, resume, buffer, clock calibration)
                    if (Math.abs(targetStart - activityStartedAt) > 1200) {
                        activityStartedAt = targetStart;
                    }
                } else {
                    resolvedState = mediaClock.currentTime > 1 ? `Paused · ${formatTimeShort(mediaClock.currentTime)}` : 'Paused';
                }
            }
        } else if (isListeningMusic) {
            const audioEl = window.musifyPlayer && window.musifyPlayer.audio;
            if (audioEl && Number.isFinite(audioEl.currentTime)) {
                isPaused = Boolean(audioEl.paused);
                if (!isPaused) {
                    const targetStart = Math.min(now, now - Math.floor(Math.max(0, audioEl.currentTime) * 1000));
                    if (Math.abs(targetStart - activityStartedAt) > 1200) {
                        activityStartedAt = targetStart;
                    }
                }
            }
        }

        const origin = window.location.origin;
        const buttons = (/^https:\/\//i.test(origin) && !/localhost|127\.0\.0\.1/i.test(origin))
            ? [{ label: 'Open MILKBOX', url: origin }]
            : [];

        const payload = {
            active: true,
            type: act.type,
            details: act.details,
            state: resolvedState,
            largeImage: act.largeImage,
            largeImageText: act.largeImageText,
            smallImage: act.smallImage,
            smallImageText: act.smallImageText,
            startTimestamp: isPaused ? null : activityStartedAt,
            buttons
        };

        try {
            window.__MILKBOX_DISCORD_PRESENCE__ = {
                ...payload,
                appName: 'MILKBOX',
                clockOffsetMs: serverClockOffsetMs,
                updatedAt: localNow
            };
            window.dispatchEvent(new CustomEvent('milkbox:presence', { detail: window.__MILKBOX_DISCORD_PRESENCE__ }));
        } catch {}

        const startBucket = payload.startTimestamp ? Math.floor(payload.startTimestamp / 1000) : 'paused';
        const sig = JSON.stringify([payload.details, payload.state, payload.largeImage, payload.smallImage, startBucket]);
        const changed = sig !== lastSignature;
        // 30s keepalive stays safely under the bridge's 45s idle timeout without colliding with Discord's 15s SET_ACTIVITY rate limit
        const heartbeatDue = (localNow - lastPushAt) >= 30000;
        if (!changed && !heartbeatDue && !(force && lastPushAt === 0)) return;

        if (localNow < retryAfter) return;
        const prevPushAt = lastPushAt;
        lastSignature = sig;
        lastPushAt = localNow;
        if (changed) {
            lastStateChangePushAt = localNow;
            // If this change occurred within Discord's 15s SET_ACTIVITY cooldown window, schedule one confirmation push right after cooldown
            if (prevPushAt > 0 && (localNow - prevPushAt) < 15500) {
                if (cooldownConfirmTimer) clearTimeout(cooldownConfirmTimer);
                const delay = Math.max(1500, 15800 - (localNow - prevPushAt));
                cooldownConfirmTimer = setTimeout(() => {
                    cooldownConfirmTimer = null;
                    lastPushAt = 0;
                    sync(true);
                }, delay);
            }
        }
        pushToDiscordBridge(payload).then((ok) => {
            if (!ok) {
                lastSignature = '';
            }
        });
    }

    function start() {
        calibrateServerClock().finally(() => sync(true));
        setInterval(calibrateServerClock, 10 * 60 * 1000);
        setInterval(() => sync(false), 1200);
        window.addEventListener('milkbox:media-change', () => {
            setTimeout(() => sync(false), 80);
        });

        window.addEventListener('beforeunload', () => {
            try {
                if (navigator.sendBeacon) {
                    navigator.sendBeacon(
                        `${LOCAL_BRIDGE_URL}/presence`,
                        new Blob([JSON.stringify({ active: false })], { type: 'application/json' })
                    );
                }
            } catch {}
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        setTimeout(start, 20);
    }
})(window, document);
