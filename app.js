const genres = ["Todos", "Curtidas", "Traps", "Rap", "Funk", "MPB", "Sertanejo", "Rock"];

const STORAGE_KEY = "cisum_player_state_v1";
const CROSSFADE_SECONDS = 2.5;
const TARGET_VOLUME = 1;

let tracks = [];
let currentTrack = null;
let currentGenre = "Todos";
let searchQuery = "";
let currentTrackUrl = null;
let isShuffle = false;
let isLoop = false;

let likedIds = new Set();
let queue = [];
let savedLastSession = null;
let isCrossfading = false;
let crossfadeFrameId = null;

const audio = document.getElementById("audio-player");
const fadeAudio = new Audio();
fadeAudio.preload = "auto";

const titleEl = document.getElementById("track-title");
const genreEl = document.getElementById("track-genre");
const countEl = document.getElementById("track-count");
const playlistEl = document.getElementById("playlist");
const filtersEl = document.getElementById("genre-filters");
const searchInput = document.getElementById("search-input");

const btnPlay = document.getElementById("btn-play");
const iconPlay = document.getElementById("icon-play");
const iconPause = document.getElementById("icon-pause");
const equalizer = document.getElementById("equalizer");
const progressBar = document.getElementById("progress-bar");
const currentTimeEl = document.getElementById("current-time");
const durationEl = document.getElementById("duration");
const btnShuffle = document.getElementById("btn-shuffle");
const btnLoop = document.getElementById("btn-loop");

// Controles extras injetados discretamente sem exigir alteração no HTML
const extraControlsWrap = document.createElement("div");
extraControlsWrap.className = "mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400";

const btnLikeCurrent = document.createElement("button");
btnLikeCurrent.type = "button";
btnLikeCurrent.className = "px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition flex items-center gap-1.5";
btnLikeCurrent.textContent = "♡ Curtir";

const btnCrossfadeToggle = document.createElement("button");
btnCrossfadeToggle.type = "button";
btnCrossfadeToggle.className = "px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition";

const queueBadgeEl = document.createElement("span");
queueBadgeEl.className = "px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-400";
queueBadgeEl.textContent = "Fila: 0";

extraControlsWrap.append(btnLikeCurrent, btnCrossfadeToggle, queueBadgeEl);
if (progressBar && progressBar.parentElement) {
  progressBar.parentElement.insertAdjacentElement("afterend", extraControlsWrap);
}

let crossfadeEnabled = true;

function getTrackId(track) {
  if (!track) return "";
  return track.id || track.url || track.driveUrl || `${track.title}__${track.genre}`;
}

function cleanTitle(raw) {
  return (raw || "")
    .replace(/\s*\[[a-zA-Z0-9_-]{8,}\]\s*/g, "")
    .replace(/\s*\((Clipe Oficial|Video Clipe|Videoclipe Oficial|Official Video|Official Audio|Visualizer|Lyric Video Oficial)\)/gi, "")
    .trim();
}

function formatTime(sec) {
  if (!Number.isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function toStreamUrl(track) {
  if (!track) return "";
  if (track.url) return track.url;
  const rawUrl = track.driveUrl || "";
  const match =
    rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
    rawUrl.match(/id=([a-zA-Z0-9_-]+)/);
  if (!match) return rawUrl;
  return `https://drive.usercontent.google.com/download?id=${match[1]}&export=download`;
}

// --- PERSISTÊNCIA (localStorage) ---
function loadStateFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);

    if (Array.isArray(data.likedIds)) likedIds = new Set(data.likedIds);
    if (Array.isArray(data.queueIds)) {
      queue = data.queueIds
        .map((id) => tracks.find((t) => getTrackId(t) === id))
        .filter(Boolean);
    }
    if (typeof data.isShuffle === "boolean") isShuffle = data.isShuffle;
    if (typeof data.isLoop === "boolean") {
      isLoop = data.isLoop;
      audio.loop = isLoop;
    }
    if (typeof data.crossfadeEnabled === "boolean") {
      crossfadeEnabled = data.crossfadeEnabled;
    }
    if (data.lastSession && data.lastSession.trackId) {
      savedLastSession = data.lastSession;
    }
  } catch (err) {
    console.warn("Erro ao ler localStorage:", err);
  }
}

function saveStateToStorage() {
  try {
    const payload = {
      likedIds: Array.from(likedIds),
      queueIds: queue.map((t) => getTrackId(t)),
      isShuffle,
      isLoop,
      crossfadeEnabled,
      lastSession: currentTrack
        ? {
            trackId: getTrackId(currentTrack),
            currentTime: Number.isFinite(audio.currentTime) ? Math.floor(audio.currentTime) : 0,
            genre: currentGenre,
          }
        : savedLastSession,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn("Erro ao salvar localStorage:", err);
  }
}

function syncToggleButtonsUI() {
  btnShuffle.classList.toggle("text-brand-light", isShuffle);
  btnShuffle.classList.toggle("bg-brand/20", isShuffle);
  btnShuffle.classList.toggle("text-zinc-400", !isShuffle);

  btnLoop.classList.toggle("text-brand-light", isLoop);
  btnLoop.classList.toggle("bg-brand/20", isLoop);
  btnLoop.classList.toggle("text-zinc-400", !isLoop);

  btnCrossfadeToggle.textContent = `Crossfade: ${crossfadeEnabled ? "ON" : "OFF"}`;
  btnCrossfadeToggle.classList.toggle("text-brand-light", crossfadeEnabled);
  btnCrossfadeToggle.classList.toggle("border-brand/50", crossfadeEnabled);

  updateLikeButtonUI();
  updateQueueBadgeUI();
}

function updateLikeButtonUI() {
  if (!currentTrack) {
    btnLikeCurrent.textContent = "♡ Curtir";
    btnLikeCurrent.classList.remove("text-brand-light", "border-brand/60");
    return;
  }
  const liked = likedIds.has(getTrackId(currentTrack));
  btnLikeCurrent.textContent = liked ? "♥ Curtida" : "♡ Curtir";
  btnLikeCurrent.classList.toggle("text-brand-light", liked);
  btnLikeCurrent.classList.toggle("border-brand/60", liked);
}

function updateQueueBadgeUI() {
  queueBadgeEl.textContent = queue.length ? `Na fila: ${queue.length}` : "Fila: vazia";
  queueBadgeEl.classList.toggle("text-brand-light", queue.length > 0);
}

function toggleLikeTrack(track) {
  if (!track) return;
  const id = getTrackId(track);
  if (likedIds.has(id)) {
    likedIds.delete(id);
  } else {
    likedIds.add(id);
  }
  saveStateToStorage();
  updateLikeButtonUI();
  renderPlaylist();
}

function addToQueue(track, e) {
  if (e) e.stopPropagation();
  if (!track) return;
  queue.push(track);
  saveStateToStorage();
  updateQueueBadgeUI();
}

// --- MEDIA SESSION API ---
function updateMediaSession() {
  if (!("mediaSession" in navigator) || !currentTrack) return;

  const clean = cleanTitle(currentTrack.title);
  const artwork = [];
  if (currentTrack.cover) {
    artwork.push({ src: currentTrack.cover, sizes: "512x512", type: "image/jpeg" });
  }

  navigator.mediaSession.metadata = new MediaMetadata({
    title: clean,
    artist: currentTrack.artist || currentTrack.genre || "cisum",
    album: currentTrack.genre || "cisum",
    artwork,
  });

  navigator.mediaSession.setActionHandler("play", () => {
    audio.play().catch(() => {});
  });
  navigator.mediaSession.setActionHandler("pause", () => {
    audio.pause();
  });
  navigator.mediaSession.setActionHandler("previoustrack", () => {
    document.getElementById("btn-prev").click();
  });
  navigator.mediaSession.setActionHandler("nexttrack", () => {
    document.getElementById("btn-next").click();
  });
  navigator.mediaSession.setActionHandler("seekto", (details) => {
    if (typeof details.seekTime === "number" && Number.isFinite(details.seekTime)) {
      audio.currentTime = details.seekTime;
      updateProgressVisual();
    }
  });
}

// --- FILTROS E PLAYLIST ---
function getFilteredTracks() {
  return tracks.filter((t) => {
    const matchesGenre =
      currentGenre === "Todos" ||
      (currentGenre === "Curtidas" ? likedIds.has(getTrackId(t)) : t.genre === currentGenre);
    const matchesSearch =
      !searchQuery ||
      cleanTitle(t.title).toLowerCase().includes(searchQuery.toLowerCase());
    return matchesGenre && matchesSearch;
  });
}

function updatePlayUI(isPlaying) {
  iconPlay.classList.toggle("hidden", isPlaying);
  iconPause.classList.toggle("hidden", !isPlaying);
  equalizer.classList.toggle("hidden", !isPlaying);
  equalizer.classList.toggle("flex", isPlaying);
  if ("mediaSession" in navigator) {
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }
}

function updateProgressVisual() {
  const pct = (progressBar.value / (progressBar.max || 100)) * 100;
  progressBar.style.background = `linear-gradient(to right, #6d5dfc ${pct}%, #27272a ${pct}%)`;
}

function renderFilters() {
  filtersEl.innerHTML = "";
  genres.forEach((genre) => {
    const active = genre === currentGenre;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = active
      ? "px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap bg-brand text-white border border-brand-light shadow-md shadow-brand/30 transition"
      : "px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap bg-zinc-950 text-zinc-400 border border-zinc-800 hover:border-zinc-700 hover:text-zinc-200 transition";
    btn.textContent = genre;
    btn.onclick = () => {
      currentGenre = genre;
      renderFilters();
      renderPlaylist();
      saveStateToStorage();
    };
    filtersEl.appendChild(btn);
  });
}

function renderPlaylist() {
  const list = getFilteredTracks();
  countEl.textContent = `${list.length} ${list.length === 1 ? "faixa" : "faixas"}`;
  playlistEl.innerHTML = "";

  if (!list.length) {
    playlistEl.innerHTML = `
      <li class="rounded-xl bg-zinc-950/60 border border-zinc-900 p-6 text-center text-sm text-zinc-500">
        Nenhuma música encontrada.
      </li>`;
    return;
  }

  list.forEach((track, idx) => {
    const streamUrl = toStreamUrl(track);
    const isCurrent = streamUrl === currentTrackUrl;
    const displayTitle = cleanTitle(track.title);
    const isLiked = likedIds.has(getTrackId(track));

    const li = document.createElement("li");
    li.className = isCurrent
      ? "group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-brand/25 border border-brand-light/70 cursor-pointer transition"
      : "group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-950/80 hover:bg-zinc-900/90 border border-zinc-900 hover:border-zinc-800 cursor-pointer transition";

    li.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <span class="w-6 text-center text-xs font-mono ${isCurrent ? "text-brand-light font-bold" : "text-zinc-600 group-hover:text-zinc-400"}">
          ${isCurrent ? "▶" : idx + 1}
        </span>
        <span class="text-sm font-medium truncate ${isCurrent ? "text-white" : "text-zinc-200"}">
          ${displayTitle}
        </span>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" data-action="like" title="Curtir" class="px-2 py-0.5 rounded-md text-xs border ${isLiked ? "text-brand-light border-brand/60 bg-brand/15" : "text-zinc-500 border-zinc-800 hover:text-zinc-200"} transition">
          ${isLiked ? "♥" : "♡"}
        </button>
        <button type="button" data-action="queue" title="Tocar a seguir" class="px-2 py-0.5 rounded-md text-[11px] bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 transition">
          + Fila
        </button>
        <span class="text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-900 text-zinc-400 border border-zinc-800">
          ${track.genre}
        </span>
      </div>
    `;

    li.querySelector('[data-action="like"]').onclick = (e) => {
      e.stopPropagation();
      toggleLikeTrack(track);
    };

    li.querySelector('[data-action="queue"]').onclick = (e) => {
      addToQueue(track, e);
    };

    li.onclick = () => playTrack(track);
    playlistEl.appendChild(li);
  });
}

// --- REPRODUÇÃO E CROSSFADE ---
function cancelCrossfade() {
  isCrossfading = false;
  if (crossfadeFrameId) {
    cancelAnimationFrame(crossfadeFrameId);
    crossfadeFrameId = null;
  }
  fadeAudio.pause();
  fadeAudio.currentTime = 0;
  audio.volume = TARGET_VOLUME;
}

function getNextTrackInSequence() {
  if (queue.length > 0) {
    const nextFromQueue = queue.shift();
    updateQueueBadgeUI();
    saveStateToStorage();
    return nextFromQueue;
  }

  const list = getFilteredTracks();
  if (!list.length) return null;

  if (isShuffle && list.length > 1) {
    let randIdx;
    const currIdx = list.findIndex((t) => toStreamUrl(t) === currentTrackUrl);
    do {
      randIdx = Math.floor(Math.random() * list.length);
    } while (randIdx === currIdx);
    return list[randIdx];
  }

  const idx = list.findIndex((t) => toStreamUrl(t) === currentTrackUrl);
  const nextIdx = idx >= list.length - 1 ? 0 : idx + 1;
  return list[nextIdx];
}

function playTrack(track, options = {}) {
  if (!track) return;
  cancelCrossfade();

  const streamUrl = toStreamUrl(track);
  currentTrack = track;
  currentTrackUrl = streamUrl;

  titleEl.textContent = cleanTitle(track.title);
  genreEl.textContent = track.genre;
  audio.src = streamUrl;
  audio.volume = TARGET_VOLUME;

  const startAt = typeof options.startAt === "number" && options.startAt > 0 ? options.startAt : 0;

  const applyStartAndPlay = () => {
    if (startAt > 0 && Number.isFinite(audio.duration) && startAt < audio.duration - 1) {
      audio.currentTime = startAt;
    }
    if (options.autoPlay === false) {
      updatePlayUI(false);
      return;
    }
    audio.play().then(() => updatePlayUI(true)).catch(() => updatePlayUI(false));
  };

  if (startAt > 0) {
    audio.addEventListener("loadedmetadata", applyStartAndPlay, { once: true });
    audio.load();
  } else {
    applyStartAndPlay();
  }

  updateLikeButtonUI();
  updateMediaSession();
  saveStateToStorage();
  renderPlaylist();
}

function startCrossfadeToNext() {
  if (isCrossfading || isLoop || !crossfadeEnabled) return;
  const nextTrack = getNextTrackInSequence();
  if (!nextTrack) return;

  const nextUrl = toStreamUrl(nextTrack);
  if (!nextUrl || nextUrl === currentTrackUrl) return;

  isCrossfading = true;
  fadeAudio.src = nextUrl;
  fadeAudio.currentTime = 0;
  fadeAudio.volume = 0;

  fadeAudio
    .play()
    .then(() => {
      const startTime = performance.now();
      const durationMs = CROSSFADE_SECONDS * 1000;

      const step = (now) => {
        if (!isCrossfading) return;
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);

        audio.volume = Math.max(0, TARGET_VOLUME * (1 - t));
        fadeAudio.volume = Math.min(TARGET_VOLUME, TARGET_VOLUME * t);

        if (t < 1 && !audio.paused) {
          crossfadeFrameId = requestAnimationFrame(step);
        } else {
          // Conclui a troca para o player principal sem perder o som
          const wasPaused = audio.paused;
          audio.pause();
          currentTrack = nextTrack;
          currentTrackUrl = nextUrl;
          titleEl.textContent = cleanTitle(nextTrack.title);
          genreEl.textContent = nextTrack.genre;

          const resumeTime = fadeAudio.currentTime;
          audio.src = nextUrl;
          audio.volume = TARGET_VOLUME;
          audio.currentTime = resumeTime;

          fadeAudio.pause();
          fadeAudio.currentTime = 0;
          fadeAudio.volume = 0;
          isCrossfading = false;

          if (!wasPaused) {
            audio.play().then(() => updatePlayUI(true)).catch(() => updatePlayUI(false));
          }
          updateLikeButtonUI();
          updateMediaSession();
          saveStateToStorage();
          renderPlaylist();
        }
      };

      crossfadeFrameId = requestAnimationFrame(step);
    })
    .catch(() => {
      // Fallback caso o navegador bloqueie o áudio secundário antes do 'ended'
      isCrossfading = false;
      audio.volume = TARGET_VOLUME;
      playTrack(nextTrack);
    });
}

// --- EVENTOS ---
btnPlay.onclick = () => {
  if (!audio.src) {
    if (savedLastSession && savedLastSession.trackId) {
      const lastTrack = tracks.find((t) => getTrackId(t) === savedLastSession.trackId);
      if (lastTrack) {
        playTrack(lastTrack, { startAt: savedLastSession.currentTime, autoPlay: true });
        return;
      }
    }
    const list = getFilteredTracks();
    if (list.length) playTrack(list[0]);
    return;
  }
  if (audio.paused) {
    audio.play();
  } else {
    cancelCrossfade();
    audio.pause();
  }
};

btnLikeCurrent.onclick = () => {
  if (currentTrack) toggleLikeTrack(currentTrack);
};

btnCrossfadeToggle.onclick = () => {
  crossfadeEnabled = !crossfadeEnabled;
  if (!crossfadeEnabled) cancelCrossfade();
  saveStateToStorage();
  syncToggleButtonsUI();
};

audio.addEventListener("play", () => {
  updatePlayUI(true);
  updateMediaSession();
});

audio.addEventListener("pause", () => {
  updatePlayUI(false);
  saveStateToStorage();
});

audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  progressBar.max = Math.floor(audio.duration);
  progressBar.value = Math.floor(audio.currentTime);
  currentTimeEl.textContent = formatTime(audio.currentTime);
  durationEl.textContent = formatTime(audio.duration);
  updateProgressVisual();

  const remaining = audio.duration - audio.currentTime;
  if (
    crossfadeEnabled &&
    !isLoop &&
    !isCrossfading &&
    !audio.paused &&
    audio.duration > CROSSFADE_SECONDS + 2 &&
    remaining <= CROSSFADE_SECONDS &&
    remaining > 0.15
  ) {
    startCrossfadeToNext();
  }

  if (Math.floor(audio.currentTime) % 3 === 0) {
    saveStateToStorage();
  }
});

progressBar.addEventListener("input", () => {
  cancelCrossfade();
  audio.currentTime = progressBar.value;
  updateProgressVisual();
  saveStateToStorage();
});

document.getElementById("btn-prev").onclick = () => {
  cancelCrossfade();
  const list = getFilteredTracks();
  if (!list.length) return;
  const idx = list.findIndex((t) => toStreamUrl(t) === currentTrackUrl);
  const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
  playTrack(list[prevIdx]);
};

document.getElementById("btn-next").onclick = () => {
  cancelCrossfade();
  const nextTrack = getNextTrackInSequence();
  if (nextTrack) playTrack(nextTrack);
};

btnShuffle.onclick = () => {
  isShuffle = !isShuffle;
  saveStateToStorage();
  syncToggleButtonsUI();
};

btnLoop.onclick = () => {
  isLoop = !isLoop;
  audio.loop = isLoop;
  if (isLoop) cancelCrossfade();
  saveStateToStorage();
  syncToggleButtonsUI();
};

audio.addEventListener("ended", () => {
  if (isCrossfading) return;
  if (!isLoop) {
    const nextTrack = getNextTrackInSequence();
    if (nextTrack) playTrack(nextTrack);
  }
});

searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value;
  renderPlaylist();
});

async function loadTracks() {
  try {
    titleEl.textContent = "Carregando músicas...";
    const res = await fetch("./musicas.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Falha ao carregar musicas.json");
    tracks = await res.json();

    loadStateFromStorage();

    if (savedLastSession && savedLastSession.trackId) {
      const lastTrack = tracks.find((t) => getTrackId(t) === savedLastSession.trackId);
      if (lastTrack) {
        currentTrack = lastTrack;
        currentTrackUrl = toStreamUrl(lastTrack);
        titleEl.textContent = `${cleanTitle(lastTrack.title)} (${formatTime(savedLastSession.currentTime)})`;
        genreEl.textContent = lastTrack.genre;
      } else {
        titleEl.textContent = "Toque em uma música";
      }
    } else {
      titleEl.textContent = "Toque em uma música";
    }

    updateProgressVisual();
    syncToggleButtonsUI();
    renderFilters();
    renderPlaylist();
  } catch (err) {
    titleEl.textContent = "Erro ao carregar musicas.json";
    console.error(err);
  }
}

loadTracks();
