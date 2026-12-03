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
    let activityStartedAt = getInitialBrowsingStart();
    let lastSignature = '';
    let lastPushAt = 0;
    let retryAfter = 0;

    function getInitialBrowsingStart() {
        try {
            const raw = sessionStorage.getItem(SESSION_START_KEY);
            const parsed = Number(raw);
            if (Number.isFinite(parsed) && parsed > 1700000000000 && parsed <= Date.now()) {
                return parsed;
            }
            const now = Date.now();
            sessionStorage.setItem(SESSION_START_KEY, String(now));
            return now;
        } catch {
            return Date.now();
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

    function safeHttpsImage(url) {
        if (!url || typeof url !== 'string') return '';
        const trimmed = url.trim();
        if (!/^https:\/\//i.test(trimmed)) return '';
        if (/localhost|127\.0\.0\.1/i.test(trimmed)) return '';
        return trimmed.slice(0, 256);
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

    function detectActivity() {
        const watchPartyText = getWatchPartyStateText();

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

        if (isVisibleEl('playerModal') || isVisibleEl('animeTheater')) {
            const ctx = window.playContext || {};
            const title = ctx.title || getText('playerHeaderTitle') || getText('animeTheaterTitle') || 'Streaming';
            const subtitle = getText('playerSubtitle') || getText('animeTheaterEpisodeTitle') || '';
            const isAnime = ctx.type === 'anime' || isVisibleEl('animeTheater');
            const isTv = ctx.type === 'tv' || Boolean(ctx.season || ctx.episode);

            let stateLine = watchPartyText;
            if (!stateLine) {
                if (isAnime && ctx.episode) {
                    stateLine = `Episode ${ctx.episode}`;
                } else if (isTv && ctx.season && ctx.episode) {
                    stateLine = `Season ${ctx.season} · Episode ${ctx.episode}`;
                } else if (subtitle) {
                    stateLine = subtitle;
                } else if (isAnime) {
                    stateLine = 'Watching Anime';
                } else if (isTv) {
                    stateLine = 'Watching TV Show';
                } else {
                    stateLine = 'Watching Movie';
                }
            }

            let poster = '';
            const candidate = ctx.poster || ctx.backdrop || ctx.image || '';
            if (candidate) {
                poster = candidate.startsWith('/')
                    ? `https://image.tmdb.org/t/p/w500${candidate}`
                    : safeHttpsImage(candidate);
            }

            return {
                contextKey: `watch:${title}:${ctx.season || ''}:${ctx.episode || ''}`,
                type: 0,
                details: title,
                state: stateLine,
                largeImage: poster || DEFAULT_ICON_URL,
                largeImageText: title,
                smallImage: poster ? DEFAULT_ICON_URL : '',
                smallImageText: poster ? 'MILKBOX' : ''
            };
        }

        if (isVisibleEl('mangaModal') || isVisibleEl('mangaReaderModal')) {
            const mangaTitle = getText('mangaReadName') || getText('mangaTitle') || 'Reading Manga';
            const chapter = getText('mangaReadChapterLabel') || 'Reading a chapter';
            const coverEl = document.getElementById('mangaCoverImg');
            const cover = coverEl && coverEl.src ? safeHttpsImage(coverEl.src) : '';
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
                const artUrl = safeHttpsImage(artCandidate);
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

        if (isVisibleEl('infoModal')) {
            const infoTitle = getText('infoTitle');
            if (infoTitle) {
                const posterEl = document.getElementById('infoPoster');
                const poster = posterEl && posterEl.src ? safeHttpsImage(posterEl.src) : '';
                return {
                    contextKey: `info:${infoTitle}`,
                    type: 0,
                    details: infoTitle,
                    state: watchPartyText || 'Viewing details',
                    largeImage: poster || DEFAULT_ICON_URL,
                    largeImageText: infoTitle,
                    smallImage: poster ? DEFAULT_ICON_URL : '',
                    smallImageText: poster ? 'MILKBOX' : ''
                };
            }
        }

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
        if (now < retryAfter) return;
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
        } catch {
            retryAfter = Date.now() + 8000;
        }
    }

    function sync(force = false) {
        const act = detectActivity();
        if (act.contextKey !== lastContextKey) {
            activityStartedAt = act.contextKey === 'browsing' ? getInitialBrowsingStart() : Date.now();
            lastContextKey = act.contextKey;
        }

        const origin = window.location.origin;
        const buttons = (/^https:\/\//i.test(origin) && !/localhost|127\.0\.0\.1/i.test(origin))
            ? [{ label: 'Open MILKBOX', url: origin }]
            : [];

        const payload = {
            active: true,
            type: act.type,
            details: act.details,
            state: act.state,
            largeImage: act.largeImage,
            largeImageText: act.largeImageText,
            smallImage: act.smallImage,
            smallImageText: act.smallImageText,
            startTimestamp: activityStartedAt,
            buttons
        };

        try {
            window.__MILKBOX_DISCORD_PRESENCE__ = {
                ...payload,
                appName: 'MILKBOX',
                updatedAt: Date.now()
            };
            window.dispatchEvent(new CustomEvent('milkbox:presence', { detail: window.__MILKBOX_DISCORD_PRESENCE__ }));
        } catch {}

        const sig = JSON.stringify([payload.details, payload.state, payload.largeImage, payload.startTimestamp]);
        const now = Date.now();
        if (!force && sig === lastSignature && now - lastPushAt < 15000) return;

        lastSignature = sig;
        lastPushAt = now;
        pushToDiscordBridge(payload);
    }

    function start() {
        sync(true);
        setInterval(() => sync(false), 1500);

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
