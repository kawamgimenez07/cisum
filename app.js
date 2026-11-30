const genres = ["Todos", "Curtidas", "Traps", "Rap", "Funk", "MPB", "Sertanejo", "Rock", "Geek"];

const colorPresets = [
  { name: "Roxo cisum", brand: "#2d1c7f", accent: "#6d5dfc" },
  { name: "Vermelho", brand: "#7f1d1d", accent: "#f87171" },
  { name: "Esmeralda", brand: "#065f46", accent: "#34d399" },
  { name: "Rosa", brand: "#831843", accent: "#f472b6" },
];

const STORAGE_KEY = "cisum_player_state_v1";
const CROSSFADE_SECONDS = 2.5;

let tracks = [];
let currentTrack = null;
let currentGenre = "Todos";
let searchQuery = "";
let currentTrackUrl = null;
let isShuffle = false;
let isLoop = false;
let crossfadeEnabled = true;
let targetVolume = 1;
let themeBrand = "#2d1c7f";
let themeAccent = "#6d5dfc";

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

const customColorInput = document.getElementById("custom-color-input");
const colorPresetsEl = document.getElementById("color-presets");

const nowPlayingCard = document.getElementById("now-playing-card");
const coverImg = document.getElementById("cover-img");
const coverPlaceholder = document.getElementById("cover-placeholder");
const ambientTop = document.getElementById("ambient-top");
const ambientSide = document.getElementById("ambient-side");

const btnPlay = document.getElementById("btn-play");
const iconPlay = document.getElementById("icon-play");
const iconPause = document.getElementById("icon-pause");
const equalizer = document.getElementById("equalizer");
const progressBar = document.getElementById("progress-bar");
const currentTimeEl = document.getElementById("current-time");
const durationEl = document.getElementById("duration");
const btnShuffle = document.getElementById("btn-shuffle");
const btnLoop = document.getElementById("btn-loop");

const extraControlsWrap = document.createElement("div");
extraControlsWrap.className = "mt-4 pt-3.5 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400";

const btnLikeCurrent = document.createElement("button");
btnLikeCurrent.type = "button";
btnLikeCurrent.className = "px-3 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 transition flex items-center gap-1.5";
btnLikeCurrent.textContent = "♡ Curtir";

const volumeWrap = document.createElement("div");
volumeWrap.className = "flex items-center gap-2 bg-zinc-900/90 border border-zinc-800 rounded-xl px-2.5 py-1.5";

const volumeIcon = document.createElement("span");
volumeIcon.className = "text-[11px] text-zinc-400 select-none";
volumeIcon.textContent = "Vol";

const volumeSlider = document.createElement("input");
volumeSlider.type = "range";
volumeSlider.min = "0";
volumeSlider.max = "100";
volumeSlider.value = "100";
volumeSlider.title = "Volume";
volumeSlider.className = "w-16 rounded-full bg-zinc-800";

volumeWrap.append(volumeIcon, volumeSlider);

const btnCrossfadeToggle = document.createElement("button");
btnCrossfadeToggle.type = "button";
btnCrossfadeToggle.className = "px-2.5 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 transition";

const queueBadgeEl = document.createElement("span");
queueBadgeEl.className = "px-2.5 py-1.5 rounded-xl bg-zinc-950/90 border border-zinc-800 text-[11px] text-zinc-400";
queueBadgeEl.textContent = "Fila: vazia";

extraControlsWrap.append(btnLikeCurrent, volumeWrap, btnCrossfadeToggle, queueBadgeEl);
if (progressBar && progressBar.parentElement) {
  progressBar.parentElement.insertAdjacentElement("afterend", extraControlsWrap);
}

function hexToRgb(hex) {
  const clean = (hex || "").replace("#", "");
  if (clean.length !== 6) return { r: 45, g: 28, b: 127 };
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}

function deriveAccentFromHex(hex) {
  const { r, g, b } = hexToRgb(hex);
  const boost = 78;
  return rgbToHex(r + boost, g + boost, b + boost);
}

function applyThemeColors(brandHex, accentHex = null) {
  themeBrand = brandHex || "#2d1c7f";
  themeAccent = accentHex || deriveAccentFromHex(themeBrand);

  document.documentElement.style.setProperty("--cisum-brand", themeBrand);
  document.documentElement.style.setProperty("--cisum-accent", themeAccent);

  if (customColorInput) {
    customColorInput.value = themeBrand;
  }

  renderColorPresets();
  updateProgressVisual();
  updateVolumeVisual();
}

function renderColorPresets() {
  if (!colorPresetsEl) return;
  colorPresetsEl.innerHTML = "";

  colorPresets.forEach((preset) => {
    const isSelected = preset.brand.toLowerCase() === themeBrand.toLowerCase();
    const dot = document.createElement("button");
    dot.type = "button";
    dot.title = preset.name;
    dot.style.backgroundColor = preset.accent;
    dot.className = isSelected
      ? "w-4 h-4 rounded-full ring-2 ring-white scale-110 transition"
      : "w-3.5 h-3.5 rounded-full opacity-75 hover:opacity-100 transition";
    dot.onclick = () => {
      applyThemeColors(preset.brand, preset.accent);
      saveStateToStorage();
    };
    colorPresetsEl.appendChild(dot);
  });
}

if (customColorInput) {
  customColorInput.addEventListener("input", (e) => {
    applyThemeColors(e.target.value, null);
    saveStateToStorage();
  });
}

function getTrackId(track) {
  if (!track) return "";
  return track.id || track.url || track.driveUrl || `${track.title}__${track.genre}`;
}

function cleanTitle(raw) {
  return (raw || "")
    .replace(/\s*\[[a-zA-Z0-9_-]{8,}\]\s*/g, "")
    .replace(/\s*\((Clipe Oficial\vert{}Video Clipe\vert{}Videoclipe Oficial\vert{}Official Video\vert{}Official Audio\vert{}Visualizer\vert{}Lyric Video Oficial)\)/gi, "")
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

function updateCoverVisual(track) {
  if (!coverImg || !coverPlaceholder) return;
  if (track && track.cover) {
    coverImg.src = track.cover;
    coverImg.classList.remove("hidden");
    coverPlaceholder.classList.add("hidden");
    coverImg.onerror = () => {
      coverImg.classList.add("hidden");
      coverPlaceholder.classList.remove("hidden");
    };
  } else {
    coverImg.removeAttribute("src");
    coverImg.classList.add("hidden");
    coverPlaceholder.classList.remove("hidden");
  }
}

function updateAmbientVisual(isPlaying) {
  if (ambientTop) {
    ambientTop.classList.toggle("opacity-100", isPlaying);
    ambientTop.classList.toggle("opacity-65", !isPlaying);
  }
  if (ambientSide) {
    ambientSide.classList.toggle("opacity-90", isPlaying);
    ambientSide.classList.toggle("opacity-40", !isPlaying);
  }
  if (nowPlayingCard) {
    nowPlayingCard.classList.toggle("border-brand-light/40", isPlaying);
    nowPlayingCard.classList.toggle("border-zinc-800/80", !isPlaying);
  }
}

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
    if (typeof data.volume === "number" && data.volume >= 0 && data.volume <= 1) {
      targetVolume = data.volume;
    }
    if (typeof data.themeBrand === "string" && data.themeBrand.startsWith("#")) {
      themeBrand = data.themeBrand;
      themeAccent =
        typeof data.themeAccent === "string" && data.themeAccent.startsWith("#")
          ? data.themeAccent
          : deriveAccentFromHex(themeBrand);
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
      volume: targetVolume,
      themeBrand,
      themeAccent,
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

function updateVolumeVisual() {
  const pct = Math.round(targetVolume * 100);
  volumeSlider.value = pct;
  volumeSlider.style.background = `linear-gradient(to right, ${themeAccent} ${pct}%, #27272a ${pct}%)`;
  if (!isCrossfading) {
    audio.volume = targetVolume;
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

  updateVolumeVisual();
  updateLikeButtonUI();
  updateQueueBadgeUI();
}

function updateLikeButtonUI() {
  if (!currentTrack) {
    btnLikeCurrent.textContent = "♡ Curtir";
    btnLikeCurrent.classList.remove("text-brand-light", "border-brand/60", "bg-brand/15");
    return;
  }
  const liked = likedIds.has(getTrackId(currentTrack));
  btnLikeCurrent.textContent = liked ? "♥ Curtida" : "♡ Curtir";
  btnLikeCurrent.classList.toggle("text-brand-light", liked);
  btnLikeCurrent.classList.toggle("border-brand/60", liked);
  btnLikeCurrent.classList.toggle("bg-brand/15", liked);
}

function updateQueueBadgeUI() {
  queueBadgeEl.textContent = queue.length ? `Na fila: ${queue.length}` : "Fila: vazia";
  queueBadgeEl.classList.toggle("text-brand-light", queue.length > 0);
  queueBadgeEl.classList.toggle("border-brand/40", queue.length > 0);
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

function getFilteredTracks() {
  return tracks.filter((t) => {
    const matchesGenre =
      currentGenre === "Todos" ||
      (currentGenre === "Curtidas"
        ? likedIds.has(getTrackId(t))
        : (t.genre || "").toLowerCase() === currentGenre.toLowerCase());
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
  updateAmbientVisual(isPlaying);
  if ("mediaSession" in navigator) {
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }
}

function updateProgressVisual() {
  const pct = (progressBar.value / (progressBar.max || 100)) * 100;
  progressBar.style.background = `linear-gradient(to right, ${themeAccent} ${pct}%, #27272a ${pct}%)`;
}

function renderFilters() {
  filtersEl.innerHTML = "";
  genres.forEach((genre) => {
    const active = genre === currentGenre;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = active
      ? "px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap bg-brand text-white border border-brand-light shadow-md shadow-brand/30 transition"
      : "px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap bg-zinc-950/90 text-zinc-400 border border-zinc-800/90 hover:border-zinc-700 hover:text-zinc-200 transition";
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
    const emptyMsg = !tracks.length
      ? "Nenhuma música carregada no musicas.json."
      : "Nenhuma música encontrada.";
    playlistEl.innerHTML = `
      <li class="glass-panel rounded-2xl border border-zinc-900 p-6 text-center text-sm text-zinc-500">
        ${emptyMsg}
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
      ? "group flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-brand/25 border border-brand-light/70 shadow-lg shadow-brand/15 cursor-pointer transition"
      : "glass-panel group flex items-center justify-between gap-3 p-3.5 rounded-2xl hover:bg-zinc-900/90 border border-zinc-800/70 hover:border-zinc-700 cursor-pointer transition";

    li.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <span class="w-6 text-center text-xs font-mono ${isCurrent ? "text-brand-light font-bold" : "text-zinc-500 group-hover:text-zinc-300"}">
          ${isCurrent ? "▶" : idx + 1}
        </span>
        <span class="text-sm font-medium truncate ${isCurrent ? "text-white" : "text-zinc-200"}">
          ${displayTitle}
        </span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button type="button" data-action="like" title="Curtir" class="px-2 py-1 rounded-lg text-xs border ${isLiked ? "text-brand-light border-brand/60 bg-brand/15" : "text-zinc-500 border-zinc-800 hover:text-zinc-200"} transition">
          ${isLiked ? "♥" : "♡"}
        </button>
        <button type="button" data-action="queue" title="Tocar a seguir" class="px-2 py-1 rounded-lg text-[11px] bg-zinc-900/90 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 transition">
          + Fila
        </button>
        <span class="text-[11px] font-medium px-2 py-1 rounded-lg bg-zinc-900/80 text-zinc-400 border border-zinc-800/80">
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

function cancelCrossfade() {
  isCrossfading = false;
  if (crossfadeFrameId) {
    cancelAnimationFrame(crossfadeFrameId);
    crossfadeFrameId = null;
  }
  fadeAudio.pause();
  fadeAudio.currentTime = 0;
  audio.volume = targetVolume;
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
  updateCoverVisual(track);

  audio.src = streamUrl;
  audio.volume = targetVolume;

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

        audio.volume = Math.max(0, targetVolume * (1 - t));
        fadeAudio.volume = Math.min(targetVolume, targetVolume * t);

        if (t < 1 && !audio.paused) {
          crossfadeFrameId = requestAnimationFrame(step);
        } else {
          const wasPaused = audio.paused;
          audio.pause();
          currentTrack = nextTrack;
          currentTrackUrl = nextUrl;
          titleEl.textContent = cleanTitle(nextTrack.title);
          genreEl.textContent = nextTrack.genre;
          updateCoverVisual(nextTrack);

          const resumeTime = fadeAudio.currentTime;
          audio.src = nextUrl;
          audio.volume = targetVolume;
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
      isCrossfading = false;
      audio.volume = targetVolume;
      playTrack(nextTrack);
    });
}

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

volumeSlider.addEventListener("input", () => {
  targetVolume = Number(volumeSlider.value) / 100;
  updateVolumeVisual();
  saveStateToStorage();
});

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
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = await res.json();
    if (!Array.isArray(parsed)) throw new Error("JSON inválido");
    tracks = parsed;

    loadStateFromStorage();
    applyThemeColors(themeBrand, themeAccent);

    if (savedLastSession && savedLastSession.trackId) {
      const lastTrack = tracks.find((t) => getTrackId(t) === savedLastSession.trackId);
      if (lastTrack) {
        currentTrack = lastTrack;
        currentTrackUrl = toStreamUrl(lastTrack);
        updateCoverVisual(lastTrack);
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
    loadStateFromStorage();
    applyThemeColors(themeBrand, themeAccent);
    titleEl.textContent = `Falha no musicas.json (${err.message})`;
    updateProgressVisual();
    syncToggleButtonsUI();
    renderFilters();
    renderPlaylist();
    console.error(err);
  }
}

loadTracks();
