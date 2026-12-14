:root {
    --bg: #121212;
    --card: #181818;
    --green: #1DB954;
    --text: #ffffff;
    --subtext: #b3b3b3;
    --error: #e91429;
}

body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background-color: var(--bg);
    color: var(--text);
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
    margin: 0;
    padding: 15px;
    box-sizing: border-box;
}

.container {
    background-color: var(--card);
    padding: 24px;
    border-radius: 16px;
    width: 100%;
    max-width: 420px;
    text-align: center;
    box-shadow: 0 10px 30px rgba(0,0,0,0.5);
}

h1 { margin-top: 0; font-size: 22px; }
p { color: var(--subtext); font-size: 14px; line-height: 1.4; }

.hint-box {
    background: #282828;
    padding: 12px;
    border-radius: 10px;
    font-size: 13px;
    color: #ddd;
    margin-bottom: 16px;
    border-left: 3px solid var(--green);
    text-align: left;
}

button {
    background-color: var(--green);
    color: #000;
    border: none;
    padding: 14px 20px;
    font-size: 16px;
    font-weight: bold;
    border-radius: 50px;
    cursor: pointer;
    width: 100%;
    margin: 6px 0;
    touch-action: manipulation;
}

button:active { transform: scale(0.98); }
button:disabled { background-color: #444; color: #888; cursor: not-allowed; }
button.secondary { background-color: #333; color: #fff; }

.stages {
    display: flex;
    justify-content: space-between;
    margin: 16px 0;
    gap: 6px;
}

.stage-box {
    flex: 1;
    padding: 8px 4px;
    background: #282828;
    border-radius: 8px;
    font-size: 12px;
    color: var(--subtext);
    border: 2px solid transparent;
}

.stage-box.active { border-color: var(--green); color: #fff; font-weight: bold; }
.stage-box.done { background: #1db95433; color: var(--green); }

.autocomplete-wrapper {
    position: relative;
    margin: 12px 0;
}

input[type="text"] {
    width: 100%;
    padding: 14px;
    margin: 0;
    border-radius: 10px;
    border: 1px solid #444;
    background: #282828;
    color: #fff;
    font-size: 16px;
    box-sizing: border-box;
}

input[type="text"]:focus { outline: none; border-color: var(--green); }

.suggestions-list {
    position: absolute;
    top: 100%;
    left: 0;
    right: 0;
    background: #282828;
    border: 1px solid #444;
    border-top: none;
    border-radius: 0 0 10px 10px;
    max-height: 210px;
    overflow-y: auto;
    z-index: 100;
    text-align: left;
    box-shadow: 0 8px 20px rgba(0,0,0,0.6);
}

.suggestion-item {
    padding: 10px 14px;
    border-bottom: 1px solid #333;
    cursor: pointer;
    font-size: 14px;
    line-height: 1.3;
}

.suggestion-item:last-child { border-bottom: none; }
.suggestion-item:hover, .suggestion-item:active { background-color: #383838; }
.suggestion-title { color: #fff; font-weight: bold; display: block; }
.suggestion-artist { color: var(--subtext); font-size: 12px; }

.result-card {
    margin-top: 16px;
    padding: 16px;
    background: #282828;
    border-radius: 12px;
    display: none;
}

.result-card img { width: 120px; height: 120px; border-radius: 8px; margin-bottom: 10px; }
.result-card h3 { margin: 5px 0; }
.result-card p { margin: 0 0 15px 0; }
.status-win { color: var(--green); font-weight: bold; font-size: 17px; }
.status-lose { color: var(--error); font-weight: bold; font-size: 17px; }
.hidden { display: none; }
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
    }).slice(0, 15);

    if (matches.length === 0) {
        suggestionsList.classList.add('hidden');
        return;
    }

    suggestionsList.innerHTML = '';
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

        suggestionsList.appendChild(item);
    });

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
            playTimeout = setTimeout(() => {
                pausePlayback();
            }, stageDurations[currentStage] + 250);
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

function nextRound() {
    pausePlayback();
    currentStage = 1;
    selectedTrackId = null;
    updateStagesUI();

    document.getElementById('result-card').style.display = 'none';
    document.getElementById('guess-area').style.display = 'block';
    guessInput.value = '';
    suggestionsList.classList.add('hidden');
    document.getElementById('skip-btn').disabled = false;
    document.getElementById('skip-btn').innerText = 'Не знаю (+2 сек)';

    const randomIndex = Math.floor(Math.random() * tracks.length);
    currentTrack = tracks[randomIndex];
}

function handleSkip() {
    if (currentStage < 3) {
        currentStage++;
        updateStagesUI();
        if (currentStage === 2) document.getElementById('skip-btn').innerText = 'Не знаю (+3 сек)';
        if (currentStage === 3) document.getElementById('skip-btn').innerText = 'Сдаться (показать ответ)';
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
    document.getElementById('play-btn').disabled = true;

    const statusEl = document.getElementById('result-status');
    statusEl.innerHTML = isWin
        ? '<span class="status-win">✅ Угадано на ' + currentStage + '-м этапе!</span>'
        : '<span class="status-lose">❌ Не угадано!</span>';

    document.getElementById('track-cover').src = currentTrack.album.images[0]?.url || '';
    document.getElementById('track-name').innerText = currentTrack.name;
    document.getElementById('track-artist').innerText = currentTrack.artists.map(a => a.name).join(', ');

    document.getElementById('result-card').style.display = 'block';
    playTrack(true);
}

function normalizeString(str) {
    return str.toLowerCase().replace(/[^a-zа-яё0-9\s]/gi, '').trim();
}

function updateStagesUI() {
    for (let i = 1; i <= 3; i++) {
        const el = document.getElementById('stage-' + i);
        el.className = 'stage-box';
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
guessInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') checkGuess();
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
                                  
