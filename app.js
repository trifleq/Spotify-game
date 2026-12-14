const CLIENT_ID = 'f928580ef91f449886f35a3f6441c164';
const REDIRECT_URI = window.location.origin + window.location.pathname;
const SCOPES = 'user-library-read user-read-playback-state user-modify-playback-state';

const AUTH_HOST = 'https://' + ['accounts', 'spotify', 'com'].join('.');
const API_HOST = 'https://' + ['api', 'spotify', 'com'].join('.') + '/v1';

let accessToken = null;
let activeDeviceId = null;
let tracks = [];
let playedTrackIds = new Set();
let currentTrack = null;
let selectedTrackId = null;
let currentStage = 1;
let playTimeout = null;
let score = 0;

const MODES = {
    normal: {
        durations: { 1: 1000, 2: 3000, 3: 6000 },
        stageLabels: ['1 сек', '3 сек', '6 сек'],
        skipTexts: { 1: 'Не знаю (+2 сек)', 2: 'Не знаю (+3 сек)', 3: 'Сдаться (показать ответ)' }
    },
    expert: {
        durations: { 1: 500, 2: 2000, 3: 5000 },
        stageLabels: ['0.5 сек', '2 сек', '5 сек'],
        skipTexts: { 1: 'Не знаю (+1.5 сек)', 2: 'Не знаю (+3 сек)', 3: 'Сдаться (показать ответ)' }
    }
};
let currentMode = 'normal';

function setGameMode(mode) {
    currentMode = mode;
    ['mode-normal', 'mode-normal-game'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', mode === 'normal');
    });
    ['mode-expert', 'mode-expert-game'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', mode === 'expert');
    });
    updateStagesUI();
    const skipBtn = document.getElementById('skip-btn');
    if (skipBtn && !skipBtn.disabled) {
        skipBtn.innerText = MODES[currentMode].skipTexts[currentStage];
    }
}

async function redirectToSpotifyAuth() {
    const verifier = generateCodeVerifier(128);
    const challenge = await generateCodeChallenge(verifier);
    localStorage.setItem('verifier', verifier);

    const params = new URLSearchParams({
        client_id: CLIENT_ID,
        response_type: 'code',
        redirect_uri: REDIRECT_URI,
        scope: SCOPES,
        code_challenge_method: 'S256',
        code_challenge: challenge
    });

    window.location = AUTH_HOST + '/authorize?' + params.toString();
}

async function getAccessToken(code) {
    const verifier = localStorage.getItem('verifier');
    const params = new URLSearchParams({
        client_id: CLIENT_ID,
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier
    });

    const result = await fetch(AUTH_HOST + '/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params
    });
    const data = await result.json();
    return data.access_token;
}

function generateCodeVerifier(length) {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < length; i++) text += possible.charAt(Math.floor(Math.random() * possible.length));
    return text;
}

async function generateCodeChallenge(codeVerifier) {
    const data = new TextEncoder().encode(codeVerifier);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode.apply(null, [...new Uint8Array(digest)]))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function findActiveDevice() {
    const res = await fetch(API_HOST + '/me/player/devices', {
        headers: { 'Authorization': 'Bearer ' + accessToken }
    });
    const data = await res.json();
    if (!data.devices || data.devices.length === 0) return null;

    const active = data.devices.find(d => d.is_active);
    if (active) return active.id;

    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const preferredType = isMobile ? 'Smartphone' : 'Computer';
    const matched = data.devices.find(d => d.type === preferredType);

    return matched ? matched.id : data.devices[0].id;
}

async function fetchLikedTracks() {
    let url = API_HOST + '/me/tracks?limit=50&market=from_token';
    let fetched = [];

    while (url) {
        const res = await fetch(url, {
            headers: { 'Authorization': 'Bearer ' + accessToken }
        });
        const data = await res.json();
        if (!data.items) break;

        const valid = data.items
            .map(item => item.track)
            .filter(t => t && t.uri && !t.is_local && t.is_playable !== false && t.album && t.album.images.length > 0);

        fetched = fetched.concat(valid);
        url = data.next;
        const total = data.total ? ' из ' + data.total : '';
        document.getElementById('loading-status').innerText = 'Загружено доступных треков: ' + fetched.length + total;
    }

    if (fetched.length === 0) {
        alert('Не удалось загрузить треки. Проверь подписку или библиотеку.');
        return;
    }

    const uniqueMap = new Map();
    fetched.forEach(track => uniqueMap.set(track.id, track));
    tracks = Array.from(uniqueMap.values());

    playedTrackIds.clear();
    document.getElementById('total-tracks').innerText = tracks.length;
    showScreen('game-screen');
    setGameMode(currentMode);
    nextRound();
}
const guessInput = document.getElementById('guess-input');
const suggestionsList = document.getElementById('suggestions-list');

guessInput.addEventListener('input', () => {
    selectedTrackId = null;
    const query = guessInput.value.trim().toLowerCase();

    if (!query) {
        suggestionsList.classList.add('hidden');
        suggestionsList.innerHTML = '';
        return;
    }

    const matches = tracks.filter(t => {
        const trackName = t.name.toLowerCase();
        const artists = t.artists.map(a => a.name.toLowerCase()).join(' ');
        return trackName.includes(query) || artists.includes(query);
    }).sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(query) || a.artists.some(ar => ar.name.toLowerCase().startsWith(query));
        const bStarts = b.name.toLowerCase().startsWith(query) || b.artists.some(ar => ar.name.toLowerCase().startsWith(query));
        if (aStarts && !bStarts) return -1;
        if (!aStarts && bStarts) return 1;
        return a.name.localeCompare(b.name);
    });

    if (matches.length === 0) {
        suggestionsList.classList.add('hidden');
        return;
    }

    suggestionsList.innerHTML = '';
    const fragment = document.createDocumentFragment();

    matches.forEach(track => {
        const artistNames = track.artists.map(a => a.name).join(', ');
        const item = document.createElement('div');
        item.className = 'suggestion-item';
        item.innerHTML = '<span class="suggestion-title">' + track.name + '</span>' +
                         '<span class="suggestion-artist">' + artistNames + '</span>';

        item.addEventListener('click', () => {
            guessInput.value = track.name + ' — ' + artistNames;
            selectedTrackId = track.id;
            suggestionsList.classList.add('hidden');
        });

        fragment.appendChild(item);
    });

    suggestionsList.appendChild(fragment);
    suggestionsList.classList.remove('hidden');
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('.autocomplete-wrapper')) {
        suggestionsList.classList.add('hidden');
    }
});

async function playTrack(keepPlaying = false) {
    clearTimeout(playTimeout);
    const playBtn = document.getElementById('play-btn');
    playBtn.disabled = true;
    playBtn.innerText = '⏳ Подключение к Spotify...';

    activeDeviceId = await findActiveDevice();
    if (!activeDeviceId) {
        alert('Устройство не найдено! Открой приложение Spotify, включи любую песню на секунду, поставь на паузу и нажми «Слушать» снова.');
        playBtn.disabled = false;
        playBtn.innerText = '▶ Слушать с начала';
        return;
    }

    const res = await fetch(API_HOST + '/me/player/play?device_id=' + activeDeviceId, {
        method: 'PUT',
        body: JSON.stringify({
            uris: [currentTrack.uri],
            position_ms: 0
        }),
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + accessToken
        }
    });

    if (res.status === 204 || res.status === 200) {
        if (!keepPlaying) {
            playBtn.innerText = '🔊 Играет...';
            const duration = MODES[currentMode].durations[currentStage];
            playTimeout = setTimeout(() => {
                pausePlayback();
            }, duration + 250);
        }
    } else {
        alert('Ошибка запуска. Убедись, что Spotify открыт и активна подписка Premium.');
        playBtn.disabled = false;
        playBtn.innerText = '▶ Слушать с начала';
    }
}

async function pausePlayback() {
    clearTimeout(playTimeout);
    if (activeDeviceId) {
        await fetch(API_HOST + '/me/player/pause?device_id=' + activeDeviceId, {
            method: 'PUT',
            headers: { 'Authorization': 'Bearer ' + accessToken }
        });
    }
    const playBtn = document.getElementById('play-btn');
    playBtn.disabled = false;
    playBtn.innerText = '▶ Слушать с начала';
}

async function nextRound() {
    await pausePlayback();

    let availableTracks = tracks.filter(t => !playedTrackIds.has(t.id));

    if (availableTracks.length === 0) {
        alert('🎉 Поздравляю! Пройдены все ' + tracks.length + ' треков за сеанс! Начинаем новый круг.');
        playedTrackIds.clear();
        availableTracks = tracks;
    }

    currentStage = 1;
    selectedTrackId = null;
    updateStagesUI();

    document.getElementById('result-card').style.display = 'none';
    document.getElementById('guess-area').style.display = 'block';
    guessInput.value = '';
    suggestionsList.classList.add('hidden');
    document.getElementById('skip-btn').disabled = false;
    document.getElementById('skip-btn').innerText = MODES[currentMode].skipTexts[1];

    const randomIndex = Math.floor(Math.random() * availableTracks.length);
    currentTrack = availableTracks[randomIndex];
    playedTrackIds.add(currentTrack.id);
}
function handleSkip() {
    if (currentStage < 3) {
        currentStage++;
        updateStagesUI();
        document.getElementById('skip-btn').innerText = MODES[currentMode].skipTexts[currentStage];
        playTrack(false);
    } else {
        endRound(false);
    }
}

function checkGuess() {
    suggestionsList.classList.add('hidden');
    const rawValue = guessInput.value.trim();
    if (!rawValue) return;

    if (selectedTrackId && selectedTrackId === currentTrack.id) {
        score++;
        document.getElementById('score').innerText = score;
        endRound(true);
        return;
    }

    const onlyTitlePart = rawValue.split('—')[0];
    const userGuess = normalizeString(onlyTitlePart);
    const cleanTrackName = normalizeString(currentTrack.name.split('(')[0].split('-')[0]);

    if (userGuess === cleanTrackName || (cleanTrackName.length > 4 && cleanTrackName.includes(userGuess) && userGuess.length >= cleanTrackName.length * 0.7)) {
        score++;
        document.getElementById('score').innerText = score;
        endRound(true);
    } else {
        alert('❌ Неверно! Попробуй ещё раз или нажми «Не знаю».');
    }
}

function endRound(isWin) {
    clearTimeout(playTimeout);
    document.getElementById('guess-area').style.display = 'none';
    document.getElementById('skip-btn').disabled = true;

    const statusEl = document.getElementById('result-status');
    statusEl.innerHTML = isWin
        ? '<span class="status-win">✅ Угадано на ' + currentStage + '-м этапе!</span>'
        : '<span class="status-lose">❌ Не угадано!</span>';

    document.getElementById('track-cover').src = currentTrack.album.images[0]?.url || '';
    document.getElementById('track-name').innerText = currentTrack.name;
    document.getElementById('track-artist').innerText = currentTrack.artists.map(a => a.name).join(', ');

    document.getElementById('result-card').style.display = 'block';

    playTrack(true).then(() => {
        const playBtn = document.getElementById('play-btn');
        playBtn.disabled = true;
        playBtn.innerText = '🔊 Играет полный трек';
    });
}

function normalizeString(str) {
    return str.toLowerCase().replace(/[^a-zа-яё0-9\s]/gi, '').trim();
}

function updateStagesUI() {
    const labels = MODES[currentMode].stageLabels;
    for (let i = 1; i <= 3; i++) {
        const el = document.getElementById('stage-' + i);
        el.className = 'stage-box';
        el.innerText = labels[i - 1];
        if (i < currentStage) el.classList.add('done');
        if (i === currentStage) el.classList.add('active');
    }
}

function showScreen(id) {
    ['login-screen', 'loading-screen', 'game-screen'].forEach(s => {
        document.getElementById(s).classList.add('hidden');
    });
    document.getElementById(id).classList.remove('hidden');
}

document.getElementById('login-btn').addEventListener('click', redirectToSpotifyAuth);
document.getElementById('play-btn').addEventListener('click', () => playTrack(false));
document.getElementById('skip-btn').addEventListener('click', handleSkip);
document.getElementById('submit-btn').addEventListener('click', checkGuess);
document.getElementById('next-btn').addEventListener('click', nextRound);

['mode-normal', 'mode-normal-game'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => setGameMode('normal'));
});
['mode-expert', 'mode-expert-game'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => setGameMode('expert'));
});

guessInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') checkGuess();
});

const notifyModal = document.getElementById('notify-modal');
const notifyInstructions = document.getElementById('notify-instructions');

function openNotifyGuide() {
    const isAndroid = /Android/i.test(navigator.userAgent);
    const isWindows = /Windows/i.test(navigator.userAgent);

    if (isAndroid) {
        notifyInstructions.innerHTML =
            '<b>Для Android:</b><br>' +
            '1. Зажми иконку приложения <b>Spotify</b> на рабочем столе → нажми <b>ⓘ (О приложении)</b>.<br>' +
            '2. Зайди в <b>Уведомления</b> и выключи <b>«Показывать уведомления»</b>.<br>' +
            '3. Нажми зелёную кнопку ниже, чтобы быстро перейти в Spotify.';
    } else if (isWindows) {
        notifyInstructions.innerHTML =
            '<b>Для Windows:</b><br>' +
            '1. Нажми зелёную кнопку ниже, чтобы открыть программу <b>Spotify</b>.<br>' +
            '2. Нажми на свою аватарку сверху → <b>Настройки (Settings)</b>.<br>' +
            '3. В разделе <b>Отображение (Display)</b> выключи <b>«Отображать баннер рабочего стола при смене трека»</b>.';
    } else {
        notifyInstructions.innerHTML =
            'Отключи всплывающие уведомления и виджет плеера на экране блокировки в системных настройках приложения <b>Spotify</b>, чтобы название трека не появлялось при запуске отрывка.';
    }

    notifyModal.classList.remove('hidden');
}

document.getElementById('notify-btn-login').addEventListener('click', openNotifyGuide);
document.getElementById('notify-btn-game').addEventListener('click', openNotifyGuide);
document.getElementById('close-modal-btn').addEventListener('click', () => {
    notifyModal.classList.add('hidden');
});

window.onload = async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');

    if (code) {
        window.history.replaceState({}, document.title, REDIRECT_URI);
        showScreen('loading-screen');
        accessToken = await getAccessToken(code);
        if (accessToken) fetchLikedTracks();
    }
};
