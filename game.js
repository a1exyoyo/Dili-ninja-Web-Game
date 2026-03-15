// ============================================================
//  DILI NINJA — Vertical Platformer Game Engine
// ============================================================

// ── Firebase Config ──────────────────────────────────────────
const firebaseConfig = {
    apiKey: "AIzaSyBhj5iXbADFwTkpxZT7OSjVX854984Noec",
    authDomain: "dili-ninja.firebaseapp.com",
    projectId: "dili-ninja",
    storageBucket: "dili-ninja.firebasestorage.app",
    messagingSenderId: "581740611658",
    appId: "1:581740611658:web:f4567f9b2a1056d1563eb3"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

(function () {
    'use strict';

    // ── Canvas ────────────────────────────────────────────────
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    let W, H;

    function resize() {
        W = canvas.width = window.innerWidth;
        H = canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    // ── Constants ─────────────────────────────────────────────
    const GRAVITY = 1800;
    const JUMP_VELOCITY = -820;   // stronger jump → max height ≈ 187px
    const PLAYER_W = 50;
    const PLAYER_H = 50;
    const MOVE_SPEED = 520;
    const PLATFORM_H = 14;
    // Platform widths scale down on mobile so they don't fill the screen
    const IS_MOBILE = window.innerWidth < 600;
    const PLATFORM_W_NORMAL = IS_MOBILE ? 55 : 70;
    const PLATFORM_W_SMALL = IS_MOBILE ? 42 : 52;
    const INITIAL_PLATFORM_GAP = 40;
    const MAX_PLATFORM_GAP = 75;
    // Max jump height = 820²/3600 ≈ 187px → hard cap at 90 leaves huge safety margin
    const SAFE_MAX_GAP = 90;
    const PLATFORM_COUNT = 25;

    // ── State ─────────────────────────────────────────────────
    let state = 'menu'; // menu | playing | gameover
    let score = 0;
    let bestScore = parseInt(localStorage.getItem('doodleNinjaBest') || '0', 10);

    // ── Theme ─────────────────────────────────────────────────
    let isDarkTheme = localStorage.getItem('doodleNinjaTheme') !== 'light';
    const themeBtn = document.getElementById('themeBtn');

    function applyTheme() {
        if (isDarkTheme) {
            document.body.classList.remove('light-theme');
            themeBtn.textContent = '☀️';
        } else {
            document.body.classList.add('light-theme');
            themeBtn.textContent = '🌙';
        }
        localStorage.setItem('doodleNinjaTheme', isDarkTheme ? 'dark' : 'light');
    }
    applyTheme();

    function toggleTheme() {
        isDarkTheme = !isDarkTheme;
        applyTheme();
    }
    themeBtn.addEventListener('click', toggleTheme);
    themeBtn.addEventListener('focus', () => themeBtn.blur());

    // ── Player ────────────────────────────────────────────────
    const player = {
        x: 0, y: 0,
        vx: 0, vy: 0,
        w: PLAYER_W, h: PLAYER_H,
        facingRight: true,
        jumpPhase: 0,
        rocket: false,      // is rocket boost active?
        rocketTimer: 0,      // time remaining on rocket
        rocketTargetY: 0,    // target Y to fly to
    };

    // ── Camera ────────────────────────────────────────────────
    let cameraY = 0;
    let maxHeight = 0;

    // ══════════════════════════════════════════════════════════
    //  AUDIO SYSTEM (Web Audio API — procedural)
    // ══════════════════════════════════════════════════════════

    let audioCtx = null;
    let audioInitialized = false;

    // Gain nodes for crossfade
    let menuGain = null;
    let gameGain = null;
    let masterGain = null;
    let menuNodes = [];
    let gameNodes = [];

    // Mute state
    let isMuted = false;
    const muteBtn = document.getElementById('muteBtn');

    function toggleMute() {
        if (!audioInitialized) initAudio();
        isMuted = !isMuted;
        if (isMuted) {
            masterGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
            muteBtn.textContent = '🔇';
            muteBtn.style.opacity = '0.5';
        } else {
            masterGain.gain.setTargetAtTime(0.5, audioCtx.currentTime, 0.1);
            muteBtn.textContent = '🔊';
            muteBtn.style.opacity = '1';
        }
    }
    muteBtn.addEventListener('click', toggleMute);
    // Prevent focus so spacebar doesn't trigger mute
    muteBtn.addEventListener('focus', () => muteBtn.blur());

    function initAudio() {
        if (audioInitialized) return;
        try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            masterGain = audioCtx.createGain();
            masterGain.gain.value = 0.5;
            masterGain.connect(audioCtx.destination);

            menuGain = audioCtx.createGain();
            menuGain.gain.value = 0;
            menuGain.connect(masterGain);

            gameGain = audioCtx.createGain();
            gameGain.gain.value = 0;
            gameGain.connect(masterGain);

            startMenuMusic();
            startGameMusic();

            audioInitialized = true;
        } catch (e) {
            console.warn('Audio not available:', e);
        }
    }

    // Ensure audio starts on first user gesture
    function ensureAudio() {
        if (!audioInitialized) initAudio();
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    }

    // ── Note frequency helper ──
    function noteFreq(note, octave) {
        const notes = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
        const semitone = notes[note];
        return 440 * Math.pow(2, (semitone - 9) / 12 + (octave - 4));
    }

    // ── MENU MUSIC: Gentle plucked music-box melody (no sustained drones) ──
    function startMenuMusic() {
        if (!audioCtx) return;

        // Music-box melody — pentatonic arpeggios, varied rhythm
        const melodyPhrases = [
            // Phrase 1: ascending C major arpeggio
            { note: 'C', oct: 5, delay: 0 },
            { note: 'E', oct: 5, delay: 700 },
            { note: 'G', oct: 5, delay: 1300 },
            { note: 'A', oct: 5, delay: 2100 },
            // Phrase 2: gentle descent
            { note: 'G', oct: 5, delay: 3000 },
            { note: 'E', oct: 5, delay: 3600 },
            { note: 'D', oct: 5, delay: 4300 },
            // Phrase 3: lower register echo
            { note: 'C', oct: 5, delay: 5200 },
            { note: 'A', oct: 4, delay: 5900 },
            { note: 'C', oct: 5, delay: 6700 },
            { note: 'D', oct: 5, delay: 7400 },
            { note: 'E', oct: 5, delay: 8200 },
            // Phrase 4: resolve
            { note: 'G', oct: 5, delay: 9100 },
            { note: 'E', oct: 5, delay: 9700 },
            { note: 'C', oct: 5, delay: 10500 },
        ];
        const totalCycleMs = 12000;

        let noteIdx = 0;
        let cycleStart = Date.now();

        function scheduleNext() {
            if (!audioCtx) return;
            const elapsed = Date.now() - cycleStart;
            if (noteIdx >= melodyPhrases.length) {
                // Reset cycle
                noteIdx = 0;
                cycleStart = Date.now();
            }
            const entry = melodyPhrases[noteIdx];
            const waitTime = entry.delay - elapsed;

            const timerId = setTimeout(() => {
                if (!audioCtx || menuGain.gain.value < 0.01) {
                    // Still schedule next even when faded out
                    noteIdx++;
                    scheduleNext();
                    return;
                }
                playMenuNote(noteFreq(entry.note, entry.oct));
                noteIdx++;
                scheduleNext();
            }, Math.max(0, waitTime));
            menuNodes._melodyTimer = timerId;
        }
        scheduleNext();
    }

    function playMenuNote(freq) {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.value = freq;
        filter.type = 'lowpass';
        filter.frequency.value = 3000;
        filter.Q.value = 0.7;
        // Plucked envelope: fast attack, quick decay
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.06, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.015, t + 0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(menuGain);
        osc.start(t);
        osc.stop(t + 0.55);
    }

    // ── GAME MUSIC: Energetic bouncy melody + bass + percussion ──
    function startGameMusic() {
        if (!audioCtx) return;

        // Punchy bass line — clean sine
        const bassNotes = [
            noteFreq('C', 2), noteFreq('C', 2), noteFreq('E', 2),
            noteFreq('A', 1), noteFreq('A', 1), noteFreq('C', 2),
            noteFreq('F', 2), noteFreq('F', 2), noteFreq('A', 2),
            noteFreq('G', 2), noteFreq('G', 2), noteFreq('B', 2),
        ];
        let bassIndex = 0;
        const bassInterval = setInterval(() => {
            if (!audioCtx || gameGain.gain.value < 0.01) return;
            playGameBass(bassNotes[bassIndex]);
            bassIndex = (bassIndex + 1) % bassNotes.length;
        }, 300);
        gameNodes._bassInterval = bassInterval;

        // Fast lead melody — pentatonic, triangle wave
        const leadNotes = [
            noteFreq('C', 5), noteFreq('D', 5), noteFreq('E', 5), noteFreq('G', 5),
            noteFreq('A', 5), noteFreq('G', 5), noteFreq('E', 5), noteFreq('D', 5),
            noteFreq('E', 5), noteFreq('G', 5), noteFreq('A', 5), noteFreq('C', 6),
            noteFreq('A', 5), noteFreq('G', 5), noteFreq('E', 5), noteFreq('C', 5),
        ];
        let leadIndex = 0;
        const leadInterval = setInterval(() => {
            if (!audioCtx || gameGain.gain.value < 0.01) return;
            playGameLead(leadNotes[leadIndex]);
            leadIndex = (leadIndex + 1) % leadNotes.length;
        }, 200);
        gameNodes._leadInterval = leadInterval;

        // Crisp hi-hat
        let hatBeat = 0;
        const hatInterval = setInterval(() => {
            if (!audioCtx || gameGain.gain.value < 0.01) return;
            playGameHiHat(hatBeat % 4 === 0); // accent every 4th hit
            hatBeat++;
        }, 150);
        gameNodes._hatInterval = hatInterval;

        // Kick pulse
        const kickInterval = setInterval(() => {
            if (!audioCtx || gameGain.gain.value < 0.01) return;
            playGameKick();
        }, 500);
        gameNodes._kickInterval = kickInterval;
    }

    function playGameBass(freq) {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        osc.type = 'sine';
        osc.frequency.value = freq;
        filter.type = 'lowpass';
        filter.frequency.value = 300;

        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(gameGain);
        osc.start(t);
        osc.stop(t + 0.28);
    }

    function playGameLead(freq) {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.value = freq;
        filter.type = 'lowpass';
        filter.frequency.value = 4000;
        filter.Q.value = 1;

        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.05, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(gameGain);
        osc.start(t);
        osc.stop(t + 0.18);
    }

    function playGameHiHat(accent) {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const bufferSize = audioCtx.sampleRate * 0.03;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.1));
        }
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 8000;

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(accent ? 0.045 : 0.025, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);

        source.connect(filter);
        filter.connect(gain);
        gain.connect(gameGain);
        source.start(t);
    }

    function playGameKick() {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, t);
        osc.frequency.exponentialRampToValueAtTime(40, t + 0.08);

        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

        osc.connect(gain);
        gain.connect(gameGain);
        osc.start(t);
        osc.stop(t + 0.15);
    }

    // ── CROSSFADE ──
    function fadeToMenu() {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        gameGain.gain.linearRampToValueAtTime(0, t + 2.0);
        menuGain.gain.linearRampToValueAtTime(1, t + 2.0);
    }

    function fadeToGame() {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        menuGain.gain.linearRampToValueAtTime(0, t + 0.8);
        gameGain.gain.linearRampToValueAtTime(1, t + 0.8);
    }

    function startMenuFade() {
        if (!audioCtx) return;
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const t = audioCtx.currentTime;
        menuGain.gain.cancelScheduledValues(t);
        gameGain.gain.cancelScheduledValues(t);
        const curMenu = menuGain.gain.value;
        const curGame = gameGain.gain.value;
        menuGain.gain.setValueAtTime(curMenu, t);
        gameGain.gain.setValueAtTime(curGame, t);
        fadeToMenu();
    }

    function startGameFade() {
        if (!audioCtx) return;
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const t = audioCtx.currentTime;
        menuGain.gain.cancelScheduledValues(t);
        gameGain.gain.cancelScheduledValues(t);
        const curMenu = menuGain.gain.value;
        const curGame = gameGain.gain.value;
        menuGain.gain.setValueAtTime(curMenu, t);
        gameGain.gain.setValueAtTime(curGame, t);
        // Set a small nonzero start value so the interval checks don't block playback
        if (gameGain.gain.value < 0.01) gameGain.gain.setValueAtTime(0.02, t);
        fadeToGame();
    }

    // ── SFX: Platform landing sounds ──
    function playSplatSound() {
        // Squelchy plop for normal/moving platforms
        if (!audioCtx) return;
        const t = audioCtx.currentTime;

        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320, t);
        osc.frequency.exponentialRampToValueAtTime(80, t + 0.12);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.16);

        // Noise burst for splat texture
        const bufLen = audioCtx.sampleRate * 0.06;
        const buf = audioCtx.createBuffer(1, bufLen, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
            d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.2));
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const filt = audioCtx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 800;
        filt.Q.value = 1.5;
        const ng = audioCtx.createGain();
        ng.gain.setValueAtTime(0.1, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        src.connect(filt);
        filt.connect(ng);
        ng.connect(masterGain);
        src.start(t);
    }

    function playWoodCrackSound() {
        // Crispy wood crack for breakable/weak platforms
        if (!audioCtx) return;
        const t = audioCtx.currentTime;

        // Woody thud
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.exponentialRampToValueAtTime(60, t + 0.08);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.13);

        // Crack noise — sharper, snappier
        const bufLen = audioCtx.sampleRate * 0.08;
        const buf = audioCtx.createBuffer(1, bufLen, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) {
            d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.08));
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const filt = audioCtx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 2500;
        filt.Q.value = 3;
        const ng = audioCtx.createGain();
        ng.gain.setValueAtTime(0.15, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        src.connect(filt);
        filt.connect(ng);
        ng.connect(masterGain);
        src.start(t);

        // Secondary click
        const osc2 = audioCtx.createOscillator();
        const g2 = audioCtx.createGain();
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(3000, t);
        osc2.frequency.exponentialRampToValueAtTime(400, t + 0.03);
        g2.gain.setValueAtTime(0.06, t);
        g2.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        osc2.connect(g2);
        g2.connect(masterGain);
        osc2.start(t);
        osc2.stop(t + 0.05);
    }

    // ── Rocket Loop Sound ──
    let rocketLoopNode = null;
    let rocketGainNode = null;

    function playRocketLoop() {
        if (!audioCtx) return;
        if (rocketLoopNode) return; // already playing

        const t = audioCtx.currentTime;
        const bufferSize = audioCtx.sampleRate * 2; // 2 seconds of noise
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1);
        }

        rocketLoopNode = audioCtx.createBufferSource();
        rocketLoopNode.buffer = buffer;
        rocketLoopNode.loop = true;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 400;

        rocketGainNode = audioCtx.createGain();
        rocketGainNode.gain.setValueAtTime(0, t);
        rocketGainNode.gain.linearRampToValueAtTime(0.25, t + 0.2);

        rocketLoopNode.connect(filter);
        filter.connect(rocketGainNode);
        rocketGainNode.connect(masterGain);
        rocketLoopNode.start(t);
    }

    function stopRocketLoop() {
        if (!audioCtx || !rocketLoopNode) return;
        const t = audioCtx.currentTime;
        rocketGainNode.gain.cancelScheduledValues(t);
        rocketGainNode.gain.setValueAtTime(rocketGainNode.gain.value, t);
        rocketGainNode.gain.linearRampToValueAtTime(0, t + 0.3);
        rocketLoopNode.stop(t + 0.35);
        rocketLoopNode = null;
        rocketGainNode = null;
    }

    // ── Platforms ──────────────────────────────────────────────
    let platforms = [];

    // ── Particles ─────────────────────────────────────────────
    let particles = [];

    // ── Stars (background) ────────────────────────────────────
    let bgStars = [];
    function initBgStars() {
        bgStars = [];
        for (let i = 0; i < 100; i++) {
            bgStars.push({
                x: Math.random() * 2000,
                y: Math.random() * 10000,
                r: 0.5 + Math.random() * 1.8,
                brightness: 0.2 + Math.random() * 0.4,
            });
        }
    }
    initBgStars();

    // ── Input State ───────────────────────────────────────────
    const keys = { left: false, right: false };
    let tiltX = 0;
    let hasTilt = false;
    let touchSide = 0;  // -1 left, 0 none, 1 right

    // ── DOM Refs ──────────────────────────────────────────────
    const scoreHud = document.getElementById('scoreHud');
    const scoreValue = document.getElementById('scoreValue');
    const startScreen = document.getElementById('startScreen');
    const gameOverScreen = document.getElementById('gameOverScreen');
    const finalScoreEl = document.getElementById('finalScore');
    const bestScoreEl = document.getElementById('bestScore');
    const startBtn = document.getElementById('startBtn');
    const restartBtn = document.getElementById('restartBtn');
    const hudUsername = document.getElementById('hudUsername');
    const welcomeUser = document.getElementById('welcomeUser');

    // ── Username DOM Refs ────────────────────────────────────
    const usernameScreen = document.getElementById('usernameScreen');
    const usernameInput = document.getElementById('usernameInput');
    const usernameStatus = document.getElementById('usernameStatus');
    const usernameError = document.getElementById('usernameError');
    const usernameSubmitBtn = document.getElementById('usernameSubmitBtn');

    // ── Username State ───────────────────────────────────────
    let currentUsername = localStorage.getItem('doodleNinjaUsername') || '';
    let usernameValid = false;
    let usernameExists = false;  // whether the name already exists in Firestore
    let checkingUsername = false;
    let checkTimeout = null;

    // ── Username System ──────────────────────────────────────
    async function checkUsernameExists(name) {
        if (!name || name.length < 3) return false;
        try {
            const doc = await db.collection('usernames').doc(name.toLowerCase()).get();
            return doc.exists;
        } catch (e) {
            console.warn('Firestore check failed:', e);
            return false;
        }
    }

    async function registerUsername(name) {
        const key = name.toLowerCase();
        try {
            await db.collection('usernames').doc(key).set({
                displayName: name,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            return true;
        } catch (e) {
            console.warn('Firestore write failed:', e);
            return false;
        }
    }

    function validateUsername(name) {
        name = name.toLowerCase();
        if (name.length < 2) return 'At least 2 characters';
        if (name.length > 32) return 'Max 32 characters';
        if (!/^[a-z0-9_.]+$/.test(name)) return 'Only letters, numbers, underscores, periods';
        if (name.startsWith('.') || name.endsWith('.')) return 'Cannot start or end with a period';
        if (name.includes('..')) return 'No consecutive periods';
        return null;
    }

    function onUsernameInput() {
        const name = usernameInput.value.trim();
        const error = validateUsername(name);

        usernameInput.classList.remove('valid', 'taken');
        usernameStatus.classList.remove('show');
        usernameStatus.textContent = '';
        usernameSubmitBtn.disabled = true;
        usernameValid = false;
        usernameExists = false;

        if (error) {
            usernameError.textContent = name.length > 0 ? error : '';
            return;
        }
        usernameError.textContent = '';

        // Debounced check — does the name already exist?
        if (checkTimeout) clearTimeout(checkTimeout);
        usernameStatus.textContent = '⏳';
        usernameStatus.classList.add('show');
        checkingUsername = true;

        checkTimeout = setTimeout(async () => {
            const exists = await checkUsernameExists(name);
            checkingUsername = false;
            // Check if input still matches
            if (usernameInput.value.trim() !== name) return;

            usernameValid = true;
            usernameExists = exists;
            usernameInput.classList.add('valid');
            usernameStatus.textContent = '✓';
            usernameStatus.classList.add('show');
            usernameSubmitBtn.disabled = false;
            usernameError.textContent = exists ? 'Welcome back!' : 'New player — Welcome!';
            usernameError.style.color = exists ? '#6478ff' : '#38c960';
        }, 500);
    }

    async function onUsernameSubmit() {
        if (!usernameValid || checkingUsername) return;
        const name = usernameInput.value.trim();
        usernameSubmitBtn.disabled = true;
        usernameSubmitBtn.textContent = '...';

        if (!usernameExists) {
            // New user — register the name
            await registerUsername(name);
        }

        // Load best score from Firestore (for returning players or fresh start)
        try {
            const scoreDoc = await db.collection('bestScores').doc(name.toLowerCase()).get();
            if (scoreDoc.exists) {
                bestScore = scoreDoc.data().bestScore || 0;
                localStorage.setItem('doodleNinjaBest', bestScore.toString());
            }
        } catch (e) {
            console.warn('Failed to load best score:', e);
        }

        currentUsername = name;
        localStorage.setItem('doodleNinjaUsername', name);
        usernameError.style.color = '';
        showMenuWithUsername();
        usernameSubmitBtn.textContent = 'ENTER';
    }

    usernameInput.addEventListener('input', onUsernameInput);
    usernameSubmitBtn.addEventListener('click', onUsernameSubmit);
    usernameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !usernameSubmitBtn.disabled) onUsernameSubmit();
    });

    function showMenuWithUsername() {
        usernameScreen.classList.add('hidden');
        startScreen.classList.remove('hidden');
        welcomeUser.textContent = currentUsername;
        hudUsername.textContent = currentUsername;
    }

    // ── Startup: check username or show menu ──
    if (currentUsername) {
        // Already registered → go to menu
        startScreen.classList.remove('hidden');
        welcomeUser.textContent = currentUsername;
        hudUsername.textContent = currentUsername;
    } else {
        // First visit → show username screen
        startScreen.classList.add('hidden');
        usernameScreen.classList.remove('hidden');
    }

    // ── Character Preview ────────────────────────────────────
    const previewCanvas = document.getElementById('characterPreview');
    const pctx = previewCanvas ? previewCanvas.getContext('2d') : null;
    if (pctx) drawNinja(pctx, 80, 85, 60, true, 0);

    // ══════════════════════════════════════════════════════════
    //  DRAWING: NINJA CHARACTER
    // ══════════════════════════════════════════════════════════

    function drawNinja(c, cx, cy, size, facingRight, jumpStretch) {
        const bodyR = size * 0.44;
        const squashX = 1 + jumpStretch * 0.12;
        const squashY = 1 - jumpStretch * 0.08;

        c.save();
        c.translate(cx, cy);
        c.scale(facingRight ? squashX : -squashX, squashY);

        // Glow
        const glow = c.createRadialGradient(0, 0, bodyR * 0.3, 0, 0, bodyR * 1.5);
        glow.addColorStop(0, 'rgba(60, 80, 255, 0.2)');
        glow.addColorStop(1, 'rgba(60, 80, 255, 0)');
        c.fillStyle = glow;
        c.beginPath();
        c.arc(0, 0, bodyR * 1.5, 0, Math.PI * 2);
        c.fill();

        // Body
        const bodyGrad = c.createRadialGradient(-bodyR * 0.2, -bodyR * 0.2, bodyR * 0.1, 0, 0, bodyR);
        bodyGrad.addColorStop(0, '#3a4aff');
        bodyGrad.addColorStop(0.5, '#1a1a6a');
        bodyGrad.addColorStop(1, '#0a0a30');
        c.fillStyle = bodyGrad;
        c.beginPath();
        c.arc(0, 0, bodyR, 0, Math.PI * 2);
        c.fill();

        // Mask
        const maskH = bodyR * 0.4;
        const maskY = -bodyR * 0.08;
        c.fillStyle = '#4a5aff';
        c.beginPath();
        roundRect(c, -bodyR * 0.85, maskY - maskH / 2, bodyR * 1.7, maskH, maskH * 0.28);
        c.fill();

        // Eyes — white diamond shapes
        const eyeW = bodyR * 0.2;
        const eyeH = bodyR * 0.26;
        const eyeGap = bodyR * 0.17;
        c.fillStyle = '#fff';
        drawDiamond(c, -eyeGap - eyeW / 2, maskY, eyeW, eyeH);
        drawDiamond(c, eyeGap + eyeW / 2, maskY, eyeW, eyeH);

        // Smile
        c.strokeStyle = '#8090ff';
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(0, maskY + maskH * 0.65, bodyR * 0.16, 0.1 * Math.PI, 0.9 * Math.PI);
        c.stroke();

        // Arms
        const armLen = bodyR * 0.65;
        c.strokeStyle = '#4a5aff';
        c.lineWidth = bodyR * 0.13;
        c.lineCap = 'round';
        // Left
        c.beginPath();
        c.moveTo(-bodyR * 0.75, maskY + maskH * 0.15);
        c.lineTo(-bodyR * 0.75 - armLen * 0.7, maskY - armLen * 0.3);
        c.stroke();
        // Right
        c.beginPath();
        c.moveTo(bodyR * 0.75, maskY + maskH * 0.15);
        c.lineTo(bodyR * 0.75 + armLen * 0.7, maskY - armLen * 0.3);
        c.stroke();

        // Feet (small circles at bottom)
        c.fillStyle = '#3344cc';
        c.beginPath();
        c.arc(-bodyR * 0.25, bodyR * 0.85, bodyR * 0.16, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.arc(bodyR * 0.25, bodyR * 0.85, bodyR * 0.16, 0, Math.PI * 2);
        c.fill();

        c.restore();
    }

    function drawDiamond(c, cx, cy, w, h) {
        c.beginPath();
        c.moveTo(cx, cy - h / 2);
        c.lineTo(cx + w / 2, cy);
        c.lineTo(cx, cy + h / 2);
        c.lineTo(cx - w / 2, cy);
        c.closePath();
        c.fill();
    }

    function roundRect(c, x, y, w, h, r) {
        if (c.roundRect) {
            c.roundRect(x, y, w, h, r);
        } else {
            c.moveTo(x + r, y);
            c.lineTo(x + w - r, y);
            c.quadraticCurveTo(x + w, y, x + w, y + r);
            c.lineTo(x + w, y + h - r);
            c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            c.lineTo(x + r, y + h);
            c.quadraticCurveTo(x, y + h, x, y + h - r);
            c.lineTo(x, y + r);
            c.quadraticCurveTo(x, y, x + r, y);
            c.closePath();
        }
    }

    // Draw a rocket icon at relative position — bigger, tilted, animated
    function drawRocket(c, rx, ry) {
        const t = performance.now() * 0.003;
        const bob = Math.sin(t) * 3;        // gentle bobbing
        const pulse = 0.9 + 0.1 * Math.sin(t * 2); // glow pulse

        c.save();
        c.translate(rx + 10, ry + bob);
        c.rotate(0.25); // ~15° tilt to the right
        c.scale(1.5, 1.5); // bigger

        // Outer glow
        c.shadowColor = `rgba(255, 100, 30, ${0.4 * pulse})`;
        c.shadowBlur = 18 * pulse;

        // Rocket body
        const bodyGrad = c.createLinearGradient(0, 0, 16, 0);
        bodyGrad.addColorStop(0, '#ff3333');
        bodyGrad.addColorStop(0.4, '#ff5555');
        bodyGrad.addColorStop(1, '#bb1111');
        c.fillStyle = bodyGrad;
        c.beginPath();
        c.moveTo(8, -2);    // nose tip
        c.quadraticCurveTo(17, 5, 15, 26);
        c.lineTo(1, 26);
        c.quadraticCurveTo(-1, 5, 8, -2);
        c.fill();
        c.shadowBlur = 0;

        // Nose cone highlight
        c.fillStyle = 'rgba(255,180,180,0.25)';
        c.beginPath();
        c.moveTo(8, -1);
        c.quadraticCurveTo(12, 4, 10, 12);
        c.lineTo(6, 12);
        c.quadraticCurveTo(5, 4, 8, -1);
        c.fill();

        // Window
        c.fillStyle = '#88ccff';
        c.beginPath();
        c.arc(8, 11, 4, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.5)';
        c.lineWidth = 0.8;
        c.stroke();
        // Window shine
        c.fillStyle = 'rgba(255,255,255,0.4)';
        c.beginPath();
        c.arc(7, 10, 1.5, 0, Math.PI * 2);
        c.fill();

        // Fins
        c.fillStyle = '#cc1111';
        c.beginPath();
        c.moveTo(-1, 20); c.lineTo(-6, 30); c.lineTo(4, 26); c.fill();
        c.beginPath();
        c.moveTo(17, 20); c.lineTo(22, 30); c.lineTo(12, 26); c.fill();

        // Animated flame
        const f1 = Math.sin(t * 4) * 3;
        const f2 = Math.cos(t * 5) * 2;
        // Outer flame (orange)
        c.fillStyle = 'rgba(255, 130, 20, 0.9)';
        c.beginPath();
        c.moveTo(2, 26);
        c.quadraticCurveTo(4, 34 + f1, 8, 38 + f2);
        c.quadraticCurveTo(12, 34 - f1, 14, 26);
        c.fill();
        // Inner flame (yellow)
        c.fillStyle = 'rgba(255, 220, 60, 0.85)';
        c.beginPath();
        c.moveTo(4, 26);
        c.quadraticCurveTo(6, 31 + f2, 8, 33 + f1);
        c.quadraticCurveTo(10, 31 - f2, 12, 26);
        c.fill();
        // Core flame (white-hot)
        c.fillStyle = 'rgba(255, 255, 200, 0.6)';
        c.beginPath();
        c.moveTo(6, 26);
        c.quadraticCurveTo(8, 29 + f1 * 0.5, 10, 26);
        c.fill();

        c.restore();
    }

    // ══════════════════════════════════════════════════════════
    //  PLATFORMS
    // ══════════════════════════════════════════════════════════

    // Types: 'normal', 'moving', 'breakable', 'weak'
    function createPlatform(x, y, type) {
        const w = (type === 'breakable' || type === 'weak') ? PLATFORM_W_SMALL : PLATFORM_W_NORMAL;
        return {
            x, y, w,
            type,
            moveDir: type === 'moving' ? (Math.random() < 0.5 ? 1 : -1) : 0,
            moveSpeed: 180 + Math.random() * 140,
            moveRange: 80 + Math.random() * 60,
            moveOriginX: x,
            broken: false,
            breakPhase: 0,
            springPhase: 0,
            hits: 0,           // for 'weak': breaks after 2nd hit
            hasRocket: false,   // rocket boost item on this platform
        };
    }

    // On mobile, fewer platforms per row to avoid covering the whole screen
    function mobilePlatformCount(lowDifficulty) {
        if (!IS_MOBILE) {
            return lowDifficulty ? (Math.random() < 0.4 ? 3 : 2) : 2;
        }
        // Mobile: mostly 1, sometimes 2
        return Math.random() < 0.35 ? 2 : 1;
    }

    function generateInitialPlatforms() {
        platforms = [];
        // Base platform (wide, safe start)
        platforms.push(createPlatform(W / 2 - 50, H - 80, 'normal'));

        let lastY = H - 80;
        for (let i = 1; i < PLATFORM_COUNT; i++) {
            const gap = INITIAL_PLATFORM_GAP + Math.random() * 20;
            lastY -= gap;
            const count = mobilePlatformCount(true);
            const positions = generateSpreadX(count);
            for (let j = 0; j < count; j++) {
                const type = pickPlatformType(0);
                const plat = createPlatform(positions[j], lastY, type);
                maybeAddRocket(plat);
                platforms.push(plat);
            }
        }
    }

    // Generate N x-positions spread across the screen width
    function generateSpreadX(count) {
        const margin = 25;
        const usableW = W - margin * 2 - PLATFORM_W_NORMAL;
        const positions = [];
        // Divide screen into zones and pick a random x in each zone
        const zoneW = usableW / count;
        for (let i = 0; i < count; i++) {
            const zoneStart = margin + i * zoneW;
            const x = zoneStart + Math.random() * (zoneW - PLATFORM_W_NORMAL * 0.5);
            positions.push(Math.max(margin, Math.min(W - margin - PLATFORM_W_NORMAL, x)));
        }
        return positions;
    }

    function pickPlatformType(height) {
        const difficulty = Math.min(height / 15000, 1);
        const r = Math.random();
        if (r < 0.12 + difficulty * 0.15) return 'moving';
        if (r < 0.20 + difficulty * 0.18) return 'weak';
        if (r < 0.26 + difficulty * 0.22) return 'breakable';
        return 'normal';
    }

    // Place a rocket — enforce minimum distance between rockets
    const MIN_ROCKET_GAP_Y = 400; // minimum vertical distance between rockets
    function maybeAddRocket(platform) {
        if (platform.type !== 'normal' && platform.type !== 'moving') return;
        if (Math.random() >= 0.035) return; // ~3.5% chance (rarer)
        // Check distance to existing rockets
        for (const p of platforms) {
            if (p.hasRocket && Math.abs(p.y - platform.y) < MIN_ROCKET_GAP_Y) return;
        }
        platform.hasRocket = true;
    }

    function recyclePlatforms() {
        const topOfView = cameraY - 200;
        const bottomOfView = cameraY + H + 200;

        // Remove platforms that fell below camera
        for (let i = platforms.length - 1; i >= 0; i--) {
            if (platforms[i].y > bottomOfView) {
                platforms.splice(i, 1);
            }
        }

        // Find highest existing platform
        let highestY = Infinity;
        for (const p of platforms) {
            if (p.y < highestY) highestY = p.y;
        }

        while (highestY > topOfView) {
            const difficulty = Math.min(maxHeight / 8000, 1);
            const baseGap = INITIAL_PLATFORM_GAP + difficulty * (MAX_PLATFORM_GAP - INITIAL_PLATFORM_GAP);
            const gap = Math.min(baseGap + Math.random() * 15, SAFE_MAX_GAP);
            highestY -= gap;

            // Always at least 2 platforms per level — never a dead end
            // At low difficulty sometimes 3 for more variety
            let count;
            if (IS_MOBILE) {
                // Mobile: mostly 1, sometimes 2
                count = Math.random() < 0.35 ? 2 : 1;
            } else if (difficulty < 0.3) {
                count = Math.random() < 0.4 ? 3 : 2;
            } else if (difficulty < 0.7) {
                count = Math.random() < 0.25 ? 3 : 2;
            } else {
                count = 2;
            }

            const positions = generateSpreadX(count);
            let hasNormal = false;
            for (let j = 0; j < count; j++) {
                let type = pickPlatformType(maxHeight);
                // Guarantee at least one normal platform per level
                if (j === count - 1 && !hasNormal) type = 'normal';
                if (type === 'normal' || type === 'moving') hasNormal = true;
                const plat = createPlatform(positions[j], highestY, type);
                maybeAddRocket(plat);
                platforms.push(plat);
            }
        }
    }


    // ══════════════════════════════════════════════════════════
    //  GAME STATE MANAGEMENT
    // ══════════════════════════════════════════════════════════

    function resetGame() {
        score = 0;
        maxHeight = 0;
        player.x = W / 2 - PLAYER_W / 2;
        player.y = H - 150;
        player.vx = 0;
        player.vy = 0;
        player.facingRight = true;
        player.jumpPhase = 0;
        player.rocket = false;
        player.rocketTimer = 0;
        cameraY = 0;
        particles = [];
        generateInitialPlatforms();
    }

    function startGame() {
        ensureAudio();
        // Ensure AudioContext is running (browsers may suspend it)
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
        resetGame();
        state = 'playing';
        startScreen.classList.add('hidden');
        gameOverScreen.classList.add('hidden');
        leaderboardScreen.classList.add('hidden');
        scoreHud.classList.add('visible');
        startGameFade();
    }

    function gameOver() {
        state = 'gameover';
        stopRocketLoop();
        scoreHud.classList.remove('visible');
        if (score > bestScore) {
            bestScore = score;
            localStorage.setItem('doodleNinjaBest', bestScore.toString());
        }
        finalScoreEl.textContent = score;
        bestScoreEl.textContent = bestScore;
        gameOverScreen.classList.remove('hidden');
        startMenuFade();

        // Save score to Firestore
        if (currentUsername && score > 0) {
            saveScore(currentUsername, score);
        }
    }

    // ── Particles ─────────────────────────────────────────────
    function spawnJumpParticles(x, y, platformType) {
        const color = platformType === 'moving'
            ? 'rgba(68, 170, 255, 0.7)'
            : (platformType === 'weak' || platformType === 'breakable')
                ? 'rgba(180, 120, 50, 0.7)'
                : 'rgba(100, 200, 130, 0.7)';
        for (let i = 0; i < 6; i++) {
            particles.push({
                x: x + (Math.random() - 0.5) * 30,
                y: y,
                vx: (Math.random() - 0.5) * 100,
                vy: 30 + Math.random() * 80,
                life: 0.35 + Math.random() * 0.2,
                maxLife: 0.35 + Math.random() * 0.2,
                color: color,
                size: 2 + Math.random() * 3,
            });
        }
    }

    function spawnBreakParticles(x, y, w) {
        for (let i = 0; i < 10; i++) {
            particles.push({
                x: x + Math.random() * w,
                y: y,
                vx: (Math.random() - 0.5) * 150,
                vy: 50 + Math.random() * 200,
                life: 0.4 + Math.random() * 0.3,
                maxLife: 0.4 + Math.random() * 0.3,
                color: 'rgba(255, 160, 60, 0.8)',
                size: 2.5 + Math.random() * 3.5,
            });
        }
    }

    function spawnRocketFireParticle(x, y) {
        particles.push({
            x: x + (Math.random() - 0.5) * 16,
            y: y,
            vx: (Math.random() - 0.5) * 60,
            vy: 150 + Math.random() * 200,
            life: 0.25 + Math.random() * 0.2,
            maxLife: 0.3,
            color: Math.random() < 0.5 ? 'rgba(255, 100, 30, 0.9)' : 'rgba(255, 200, 50, 0.9)',
            size: 3 + Math.random() * 4,
        });
    }

    function activateRocket(platform) {
        player.rocket = true;
        // Rocket duration: random 100-250 score = 1000-2500 px height
        const boostPx = 1000 + Math.random() * 1500;
        const rocketSpeed = 1200; // px/s upward
        player.rocketTimer = boostPx / rocketSpeed;
        player.y = platform.y - player.h;
        player.vy = -rocketSpeed;
        playRocketLoop();
    }

    // ══════════════════════════════════════════════════════════
    //  UPDATE
    // ══════════════════════════════════════════════════════════

    let lastTime = performance.now();

    function update(dt) {
        if (state !== 'playing') return;

        // ── Horizontal movement ──
        let moveInput = 0;
        if (keys.left) moveInput -= 1;
        if (keys.right) moveInput += 1;
        if (touchSide !== 0) moveInput = touchSide;
        if (hasTilt) moveInput += tiltX * 2;

        player.vx = moveInput * MOVE_SPEED;
        player.x += player.vx * dt;

        // Screen wrap
        if (player.x + player.w < 0) player.x = W;
        if (player.x > W) player.x = -player.w;

        // Facing direction
        if (player.vx > 20) player.facingRight = true;
        if (player.vx < -20) player.facingRight = false;

        // ── Vertical movement (gravity) ──
        player.vy += GRAVITY * dt;
        player.y += player.vy * dt;

        // Jump phase for visual squash/stretch
        if (player.vy < -200) player.jumpPhase = Math.min(player.jumpPhase + dt * 6, 1);
        else if (player.vy > 200) player.jumpPhase = Math.max(player.jumpPhase - dt * 6, -0.5);
        else player.jumpPhase *= 0.9;

        // ── Platform collision (only when falling, not during rocket) ──
        if (player.vy > 0 && !player.rocket) {
            const playerBottom = player.y + player.h;
            const playerCenterX = player.x + player.w / 2;
            const visibleBottom = cameraY + H;

            for (const p of platforms) {
                if (p.broken) continue;
                if (p.y > visibleBottom) continue;
                if (playerBottom >= p.y && playerBottom <= p.y + PLATFORM_H + player.vy * dt + 5 &&
                    playerCenterX > p.x - 5 && playerCenterX < p.x + p.w + 5) {

                    if (p.type === 'breakable') {
                        // Instant break — but still bounce the player!
                        player.y = p.y - player.h;
                        player.vy = JUMP_VELOCITY;
                        p.broken = true;
                        spawnBreakParticles(p.x, p.y, p.w);
                        spawnJumpParticles(playerCenterX, p.y, p.type);
                        playWoodCrackSound();
                    } else if (p.type === 'weak') {
                        p.hits++;
                        if (p.hits >= 2) {
                            // Breaks on 2nd hit — still give a weaker bounce
                            player.y = p.y - player.h;
                            player.vy = JUMP_VELOCITY * 0.7;
                            p.broken = true;
                            spawnBreakParticles(p.x, p.y, p.w);
                            spawnJumpParticles(playerCenterX, p.y, p.type);
                            playWoodCrackSound();
                        } else {
                            // First hit — normal bounce
                            player.y = p.y - player.h;
                            player.vy = JUMP_VELOCITY;
                            p.springPhase = 1;
                            spawnJumpParticles(playerCenterX, p.y, p.type);
                            playWoodCrackSound();
                        }
                    } else {
                        // Normal or moving: check for rocket
                        if (p.hasRocket) {
                            p.hasRocket = false;
                            activateRocket(p);
                            playSplatSound();
                        } else {
                            player.y = p.y - player.h;
                            player.vy = JUMP_VELOCITY;
                            p.springPhase = 1;
                            spawnJumpParticles(playerCenterX, p.y, p.type);
                            playSplatSound();
                        }
                    }
                }
            }
        }

        // ── Rocket boost update ──
        if (player.rocket) {
            player.rocketTimer -= dt;
            // Fly upward fast
            player.vy = -1200;
            // Spawn fire particles
            if (Math.random() < 0.8) {
                spawnRocketFireParticle(player.x + player.w / 2, player.y + player.h);
            }
            if (player.rocketTimer <= 0) {
                player.rocket = false;
                player.vy = JUMP_VELOCITY * 0.5; // gentle upward after rocket ends
                stopRocketLoop();
            }
        }

        // ── Update camera ──
        const playerScreenY = player.y - cameraY;
        if (playerScreenY < H * 0.4) {
            cameraY = player.y - H * 0.4;
        }

        // ── Score (height-based) ──
        const currentHeight = Math.max(0, -player.y + H - 150);
        if (currentHeight > maxHeight) {
            maxHeight = currentHeight;
            score = Math.floor(maxHeight / 10);
            scoreValue.textContent = score;
        }

        // ── Recycle platforms ──
        recyclePlatforms();

        // ── Update moving platforms ──
        for (const p of platforms) {
            if (p.type === 'moving' && !p.broken) {
                p.x += p.moveDir * p.moveSpeed * dt;
                // Bounce within moveRange around origin, AND clamp to screen
                const lo = Math.max(10, p.moveOriginX - p.moveRange / 2);
                const hi = Math.min(W - 10 - p.w, p.moveOriginX + p.moveRange / 2);
                if (p.x <= lo) { p.moveDir = 1; p.x = lo; }
                if (p.x >= hi) { p.moveDir = -1; p.x = hi; }
            }
            // Spring animation decay
            if (p.springPhase > 0) {
                p.springPhase -= dt * 6;
                if (p.springPhase < 0) p.springPhase = 0;
            }
        }

        // ── Update particles ──
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.life <= 0) particles.splice(i, 1);
        }

        // ── Game over: fell below visible screen ──
        if (player.y - cameraY > H) {
            gameOver();
        }
    }

    // ══════════════════════════════════════════════════════════
    //  RENDER
    // ══════════════════════════════════════════════════════════

    function render() {
        ctx.clearRect(0, 0, W, H);

        // ── Sky gradient (theme-aware) ──
        const heightFactor = Math.min(maxHeight / 20000, 1);
        const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
        if (isDarkTheme) {
            if (heightFactor < 0.3) {
                skyGrad.addColorStop(0, '#050520');
                skyGrad.addColorStop(0.5, '#0a0a3a');
                skyGrad.addColorStop(1, '#0f1040');
            } else if (heightFactor < 0.7) {
                skyGrad.addColorStop(0, '#020018');
                skyGrad.addColorStop(0.5, '#060630');
                skyGrad.addColorStop(1, '#0c0c3a');
            } else {
                skyGrad.addColorStop(0, '#000010');
                skyGrad.addColorStop(0.5, '#030320');
                skyGrad.addColorStop(1, '#080835');
            }
        } else {
            // Light theme sky
            if (heightFactor < 0.3) {
                skyGrad.addColorStop(0, '#87CEEB');
                skyGrad.addColorStop(0.5, '#B0E0F6');
                skyGrad.addColorStop(1, '#E0F0FF');
            } else if (heightFactor < 0.7) {
                skyGrad.addColorStop(0, '#6BB8E0');
                skyGrad.addColorStop(0.5, '#95D0F0');
                skyGrad.addColorStop(1, '#CCE8FF');
            } else {
                skyGrad.addColorStop(0, '#4AA0D0');
                skyGrad.addColorStop(0.5, '#7AC0E8');
                skyGrad.addColorStop(1, '#B0D8F5');
            }
        }
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, W, H);

        // ── Stars (parallax) — dim in light theme ──
        const starAlphaMultiplier = isDarkTheme ? 1 : 0.15;
        for (const s of bgStars) {
            const sy = (s.y - cameraY * 0.15) % (H + 100);
            const sx = s.x % W;
            const flicker = (s.brightness + 0.15 * Math.sin(performance.now() * 0.0008 + s.x)) * starAlphaMultiplier;
            ctx.fillStyle = `rgba(180, 200, 255, ${flicker})`;
            ctx.beginPath();
            ctx.arc(sx, sy < 0 ? sy + H + 100 : sy, s.r, 0, Math.PI * 2);
            ctx.fill();
        }

        // ── Height markers ──
        drawHeightMarkers();

        // ── Platforms ──
        for (const p of platforms) {
            if (p.broken) continue;
            const px = p.x;
            const py = p.y - cameraY;
            if (py < -30 || py > H + 30) continue;

            const springOffset = p.springPhase * 4;

            ctx.save();
            ctx.translate(px, py + springOffset);

            if (p.type === 'normal') {
                const grad = ctx.createLinearGradient(0, 0, 0, PLATFORM_H);
                grad.addColorStop(0, '#3ddc84');
                grad.addColorStop(1, '#2aaa60');
                ctx.fillStyle = grad;
                ctx.shadowColor = 'rgba(61, 220, 132, 0.35)';
                ctx.shadowBlur = 12;
                ctx.beginPath();
                roundRect(ctx, 0, 0, p.w, PLATFORM_H, 7);
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.fillStyle = 'rgba(255,255,255,0.15)';
                ctx.beginPath();
                roundRect(ctx, 2, 1, p.w - 4, 4, 3);
                ctx.fill();
            } else if (p.type === 'moving') {
                const grad = ctx.createLinearGradient(0, 0, 0, PLATFORM_H);
                grad.addColorStop(0, '#44aaff');
                grad.addColorStop(1, '#2277cc');
                ctx.fillStyle = grad;
                ctx.shadowColor = 'rgba(68, 170, 255, 0.35)';
                ctx.shadowBlur = 12;
                ctx.beginPath();
                roundRect(ctx, 0, 0, p.w, PLATFORM_H, 7);
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.fillStyle = 'rgba(255,255,255,0.25)';
                ctx.font = '10px Outfit';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('◄►', p.w / 2, PLATFORM_H / 2 + 1);
            } else if (p.type === 'weak') {
                // Weak platform: wooden plank style
                const grad = ctx.createLinearGradient(0, 0, 0, PLATFORM_H);
                grad.addColorStop(0, '#d4923a');
                grad.addColorStop(0.3, '#c07828');
                grad.addColorStop(0.7, '#b06820');
                grad.addColorStop(1, '#a05818');
                ctx.fillStyle = grad;
                ctx.shadowColor = 'rgba(180, 120, 50, 0.3)';
                ctx.shadowBlur = 8;
                ctx.beginPath();
                roundRect(ctx, 0, 0, p.w, PLATFORM_H, 3);
                ctx.fill();
                ctx.shadowBlur = 0;
                // Wood grain lines
                ctx.strokeStyle = 'rgba(80,40,10,0.2)';
                ctx.lineWidth = 0.7;
                for (let gy = 3; gy < PLATFORM_H - 2; gy += 3) {
                    ctx.beginPath();
                    ctx.moveTo(2, gy);
                    for (let gx = 6; gx < p.w - 2; gx += 10) {
                        ctx.lineTo(gx, gy + (Math.sin(gx * 0.3 + gy) * 0.8));
                    }
                    ctx.stroke();
                }
                // Wood knot
                ctx.fillStyle = 'rgba(90,45,15,0.2)';
                ctx.beginPath();
                ctx.ellipse(p.w * 0.7, PLATFORM_H * 0.5, 3, 2.5, 0, 0, Math.PI * 2);
                ctx.fill();
                // Bark edge lines (top and bottom)
                ctx.strokeStyle = 'rgba(70,35,10,0.25)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(1, 1); ctx.lineTo(p.w - 1, 1);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(1, PLATFORM_H - 1); ctx.lineTo(p.w - 1, PLATFORM_H - 1);
                ctx.stroke();
                // If already hit once, show wood break damage
                if (p.hits >= 1) {
                    ctx.strokeStyle = 'rgba(50,20,0,0.55)';
                    ctx.lineWidth = 1.8;
                    // Main crack
                    ctx.beginPath();
                    ctx.moveTo(p.w * 0.15, 0);
                    ctx.lineTo(p.w * 0.25, PLATFORM_H * 0.3);
                    ctx.lineTo(p.w * 0.18, PLATFORM_H * 0.6);
                    ctx.lineTo(p.w * 0.22, PLATFORM_H);
                    ctx.stroke();
                    // Splinter crack
                    ctx.beginPath();
                    ctx.moveTo(p.w * 0.65, 0);
                    ctx.lineTo(p.w * 0.72, PLATFORM_H * 0.5);
                    ctx.lineTo(p.w * 0.68, PLATFORM_H);
                    ctx.stroke();
                    // Splinter chips
                    ctx.fillStyle = 'rgba(180,100,30,0.4)';
                    ctx.fillRect(p.w * 0.2, PLATFORM_H - 3, 4, 3);
                    ctx.fillRect(p.w * 0.6, 0, 3, 3);
                }
            } else if (p.type === 'breakable') {
                // Instant-break: damaged wooden plank with heavy cracks
                const grad = ctx.createLinearGradient(0, 0, 0, PLATFORM_H);
                grad.addColorStop(0, '#b05e22');
                grad.addColorStop(0.3, '#9a4c18');
                grad.addColorStop(0.7, '#884010');
                grad.addColorStop(1, '#76360c');
                ctx.fillStyle = grad;
                ctx.shadowColor = 'rgba(140, 80, 30, 0.25)';
                ctx.shadowBlur = 6;
                ctx.beginPath();
                roundRect(ctx, 0, 0, p.w, PLATFORM_H, 3);
                ctx.fill();
                ctx.shadowBlur = 0;
                // Wood grain lines
                ctx.strokeStyle = 'rgba(60,25,5,0.2)';
                ctx.lineWidth = 0.7;
                for (let gy = 3; gy < PLATFORM_H - 2; gy += 3) {
                    ctx.beginPath();
                    ctx.moveTo(2, gy);
                    for (let gx = 6; gx < p.w - 2; gx += 10) {
                        ctx.lineTo(gx, gy + (Math.sin(gx * 0.4 + gy) * 0.8));
                    }
                    ctx.stroke();
                }
                // Bark edges
                ctx.strokeStyle = 'rgba(50,20,5,0.25)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(1, 1); ctx.lineTo(p.w - 1, 1);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(1, PLATFORM_H - 1); ctx.lineTo(p.w - 1, PLATFORM_H - 1);
                ctx.stroke();
                // Heavy crack #1 — main split
                ctx.strokeStyle = 'rgba(40,12,0,0.6)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(p.w * 0.45, -1);
                ctx.lineTo(p.w * 0.40, PLATFORM_H * 0.25);
                ctx.lineTo(p.w * 0.52, PLATFORM_H * 0.5);
                ctx.lineTo(p.w * 0.42, PLATFORM_H * 0.75);
                ctx.lineTo(p.w * 0.48, PLATFORM_H + 1);
                ctx.stroke();
                // Heavy crack #2
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(p.w * 0.72, 0);
                ctx.lineTo(p.w * 0.78, PLATFORM_H * 0.4);
                ctx.lineTo(p.w * 0.70, PLATFORM_H);
                ctx.stroke();
                // Small crack #3
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(p.w * 0.18, 0);
                ctx.lineTo(p.w * 0.22, PLATFORM_H * 0.6);
                ctx.stroke();
                // Splinter chips
                ctx.fillStyle = 'rgba(150,75,20,0.35)';
                ctx.fillRect(p.w * 0.40, 0, 3, 3);
                ctx.fillRect(p.w * 0.50, PLATFORM_H - 3, 3, 3);
                ctx.fillRect(p.w * 0.70, 0, 2, 2);
            }

            // Draw rocket if present
            if (p.hasRocket) {
                drawRocket(ctx, p.w / 2 - 14, -50);
            }

            ctx.restore();
        }

        // ── Player ──
        if (state === 'playing' || state === 'gameover') {
            const drawX = player.x + player.w / 2;
            const drawY = player.y + player.h / 2 - cameraY;
            drawNinja(ctx, drawX, drawY, PLAYER_H, player.facingRight, player.jumpPhase);
        }

        // ── Particles ──
        for (const p of particles) {
            const alpha = p.life / p.maxLife;
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y - cameraY, p.size * alpha, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    function drawHeightMarkers() {
        const startY = Math.floor((cameraY) / 500) * 500;
        ctx.font = '12px Outfit';
        ctx.textAlign = 'left';

        for (let h = startY; h < cameraY + H; h += 500) {
            const screenY = h - cameraY;
            const heightVal = Math.floor(-h / 10 + (H - 150) / 10);
            if (heightVal <= 0) continue;
            ctx.strokeStyle = isDarkTheme ? 'rgba(100, 120, 255, 0.08)' : 'rgba(60, 80, 180, 0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, screenY);
            ctx.lineTo(W, screenY);
            ctx.stroke();
            ctx.fillStyle = isDarkTheme ? 'rgba(100, 120, 255, 0.15)' : 'rgba(40, 60, 150, 0.3)';
            ctx.fillText(heightVal + 'm', 8, screenY - 4);
        }
    }

    // ══════════════════════════════════════════════════════════
    //  GAME LOOP
    // ══════════════════════════════════════════════════════════

    function gameLoop(timestamp) {
        const dt = Math.min((timestamp - lastTime) / 1000, 0.04);
        lastTime = timestamp;
        update(dt);
        render();
        requestAnimationFrame(gameLoop);
    }

    lastTime = performance.now();
    requestAnimationFrame(gameLoop);

    // ══════════════════════════════════════════════════════════
    //  INPUT
    // ══════════════════════════════════════════════════════════

    // ── Keyboard ──
    document.addEventListener('keydown', (e) => {
        if (!currentUsername) return; // don't start game without username
        if (state === 'menu' && (e.code === 'Space' || e.code === 'Enter')) {
            startGame(); return;
        }
        if (state === 'gameover' && (e.code === 'Space' || e.code === 'Enter')) {
            startGame(); return;
        }
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
    });

    document.addEventListener('keyup', (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
        if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
    });

    // ── Touch (left/right halves of screen) ──
    document.addEventListener('touchstart', (e) => {
        if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
        if (!currentUsername) return; // don't start without username
        if (state === 'menu') { startGame(); return; }
        if (state === 'gameover') { startGame(); return; }
        const t = e.touches[0];
        touchSide = t.clientX < W / 2 ? -1 : 1;
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (state !== 'playing') return;
        const t = e.touches[0];
        touchSide = t.clientX < W / 2 ? -1 : 1;
    }, { passive: true });

    document.addEventListener('touchend', () => {
        touchSide = 0;
    }, { passive: true });

    // ── Device tilt (mobile accelerometer) ──
    if (window.DeviceOrientationEvent) {
        window.addEventListener('deviceorientation', (e) => {
            if (e.gamma !== null) {
                hasTilt = true;
                tiltX = Math.max(-1, Math.min(1, e.gamma / 30));
            }
        });
    }

    // ── Initialize audio on first interaction (menu music starts) ──
    function firstInteraction() {
        ensureAudio();
        if (state === 'menu' || state === 'gameover') {
            startMenuFade();
        }
        document.removeEventListener('click', firstInteraction);
        document.removeEventListener('touchstart', firstInteraction);
        document.removeEventListener('keydown', firstInteraction);
    }
    document.addEventListener('click', firstInteraction);
    document.addEventListener('touchstart', firstInteraction, { passive: true });
    document.addEventListener('keydown', firstInteraction);

    // ── Buttons ──
    startBtn.addEventListener('click', startGame);
    restartBtn.addEventListener('click', startGame);

    // ══════════════════════════════════════════════════════════
    //  LEADERBOARD SYSTEM
    // ══════════════════════════════════════════════════════════

    const leaderboardScreen = document.getElementById('leaderboardScreen');
    const leaderboardList = document.getElementById('leaderboardList');
    const playerRankSection = document.getElementById('playerRankSection');
    const playerRankRow = document.getElementById('playerRankRow');
    const leaderboardBackBtn = document.getElementById('leaderboardBackBtn');
    const leaderboardBtnStart = document.getElementById('leaderboardBtnStart');
    const leaderboardBtnGameOver = document.getElementById('leaderboardBtnGameOver');

    let leaderboardReturnTo = 'start'; // 'start' or 'gameover'

    // Save score to Firestore — only updates if new score > existing best
    async function saveScore(username, newScore) {
        const key = username.toLowerCase();
        try {
            const docRef = db.collection('bestScores').doc(key);
            const doc = await docRef.get();
            if (doc.exists) {
                const existing = doc.data().bestScore || 0;
                if (newScore > existing) {
                    await docRef.update({
                        bestScore: newScore,
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                }
            } else {
                await docRef.set({
                    username: username,
                    bestScore: newScore,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            }
        } catch (e) {
            console.warn('Failed to save score:', e);
        }
    }

    // Fetch top N players
    async function fetchLeaderboard(limit) {
        try {
            const snap = await db.collection('bestScores')
                .orderBy('bestScore', 'desc')
                .limit(limit || 5)
                .get();
            return snap.docs.map((doc, i) => ({
                rank: i + 1,
                username: doc.data().username,
                bestScore: doc.data().bestScore
            }));
        } catch (e) {
            console.warn('Failed to fetch leaderboard:', e);
            return [];
        }
    }

    // Fetch player's rank (count of players with higher score + 1)
    async function fetchPlayerRank(username) {
        const key = username.toLowerCase();
        try {
            const playerDoc = await db.collection('bestScores').doc(key).get();
            if (!playerDoc.exists) return null;
            const playerScore = playerDoc.data().bestScore || 0;

            // Count players with strictly higher score
            const higherSnap = await db.collection('bestScores')
                .where('bestScore', '>', playerScore)
                .get();
            return {
                rank: higherSnap.size + 1,
                username: playerDoc.data().username,
                bestScore: playerScore
            };
        } catch (e) {
            console.warn('Failed to fetch player rank:', e);
            return null;
        }
    }

    function createLeaderboardRow(rank, name, score) {
        const row = document.createElement('div');
        row.className = 'leaderboard-row';

        const rankEl = document.createElement('span');
        rankEl.className = 'lb-rank';
        if (rank === 1) rankEl.classList.add('gold');
        else if (rank === 2) rankEl.classList.add('silver');
        else if (rank === 3) rankEl.classList.add('bronze');
        rankEl.textContent = '#' + rank;

        const nameEl = document.createElement('span');
        nameEl.className = 'lb-name';
        nameEl.textContent = name;

        const scoreEl = document.createElement('span');
        scoreEl.className = 'lb-score';
        scoreEl.textContent = score.toLocaleString();

        row.appendChild(rankEl);
        row.appendChild(nameEl);
        row.appendChild(scoreEl);
        return row;
    }

    async function showLeaderboard(returnTo) {
        leaderboardReturnTo = returnTo || 'start';
        startScreen.classList.add('hidden');
        gameOverScreen.classList.add('hidden');
        leaderboardScreen.classList.remove('hidden');

        // Show loading
        leaderboardList.innerHTML = '<p class="leaderboard-loading">Loading...</p>';
        playerRankSection.classList.add('hidden');

        // Fetch data
        const [top5, playerInfo] = await Promise.all([
            fetchLeaderboard(5),
            currentUsername ? fetchPlayerRank(currentUsername) : Promise.resolve(null)
        ]);

        // Render top 5
        leaderboardList.innerHTML = '';
        if (top5.length === 0) {
            leaderboardList.innerHTML = '<p class="leaderboard-empty">No scores yet. Be the first!</p>';
        } else {
            top5.forEach(entry => {
                const row = createLeaderboardRow(entry.rank, entry.username, entry.bestScore);
                if (currentUsername && entry.username.toLowerCase() === currentUsername.toLowerCase()) {
                    row.classList.add('current-player');
                }
                leaderboardList.appendChild(row);
            });
        }

        // Render player rank if not already in top 5
        if (playerInfo) {
            const isInTop5 = top5.some(
                e => e.username.toLowerCase() === currentUsername.toLowerCase()
            );
            if (!isInTop5) {
                playerRankSection.classList.remove('hidden');
                playerRankRow.innerHTML = '';
                const row = createLeaderboardRow(playerInfo.rank, playerInfo.username, playerInfo.bestScore);
                row.classList.add('player-row');
                // Move children from row to playerRankRow
                while (row.firstChild) playerRankRow.appendChild(row.firstChild);
                playerRankRow.className = 'leaderboard-row player-row';
            } else {
                playerRankSection.classList.add('hidden');
            }
        } else {
            playerRankSection.classList.add('hidden');
        }
    }

    function hideLeaderboard() {
        leaderboardScreen.classList.add('hidden');
        if (leaderboardReturnTo === 'gameover') {
            gameOverScreen.classList.remove('hidden');
        } else {
            startScreen.classList.remove('hidden');
        }
    }

    // Wire up leaderboard buttons
    leaderboardBtnStart.addEventListener('click', () => showLeaderboard('start'));
    leaderboardBtnGameOver.addEventListener('click', () => showLeaderboard('gameover'));
    leaderboardBackBtn.addEventListener('click', hideLeaderboard);

    // Prevent focus on leaderboard buttons
    leaderboardBtnStart.addEventListener('focus', () => leaderboardBtnStart.blur());
    leaderboardBtnGameOver.addEventListener('focus', () => leaderboardBtnGameOver.blur());
    leaderboardBackBtn.addEventListener('focus', () => leaderboardBackBtn.blur());

})();
