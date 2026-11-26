
"use strict";

/* ==========================================
   NEXUS MUSIC STUDIO AI
   AUDIO ENGINE V1.0
========================================== */

const $ = id => document.getElementById(id);

const state = {
  context: null,
  buffer: null,
  source: null,
  gain: null,
  bass: null,
  treble: null,
  playing: false,
  startedAt: 0,
  offset: 0,
  start: 0,
  end: 0,
  animation: null,
  recorder: null,
  stream: null,
  chunks: [],
  recording: false,
  recordingUrl: null
};

const audioContext = () => {
  if (!state.context) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error("Web Audio API non disponible.");
    state.context = new AudioCtx();
  }
  return state.context;
};

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "00:00";
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") +
    ":" + String(s % 60).padStart(2, "0");
}

function getCurrentPosition() {
  if (!state.playing) return state.offset;
  const elapsed = audioContext().currentTime - state.startedAt;
  return Math.min(state.end, state.offset + elapsed *
    Number($("speed").value));
}

/* ==========================================
   AUDIO GRAPH
========================================== */

function createAudioGraph() {
  const ctx = audioContext();

  state.gain = ctx.createGain();
  state.bass = ctx.createBiquadFilter();
  state.treble = ctx.createBiquadFilter();

  state.bass.type = "lowshelf";
  state.bass.frequency.value = 180;

  state.treble.type = "highshelf";
  state.treble.frequency.value = 4500;

  state.gain.connect(state.bass);
  state.bass.connect(state.treble);
  state.treble.connect(ctx.destination);

  updateEffects();
}

function updateEffects() {
  if (!state.gain) return;

  state.gain.gain.value = Number($("volume").value) / 100;
  state.bass.gain.value = Number($("bass").value);
  state.treble.gain.value = Number($("treble").value);

  $("volumeValue").textContent = $("volume").value + "%";
  $("bassValue").textContent = $("bass").value + " dB";
  $("trebleValue").textContent = $("treble").value + " dB";
  $("speedValue").textContent =
    Number($("speed").value).toFixed(1) + "x";
}

/* ==========================================
   IMPORT AUDIO
========================================== */

$("audioFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("audio/")) {
    alert("Veuillez sélectionner un fichier audio.");
    return;
  }

  $("exportStatus").textContent = "Loading audio...";

  try {
    stopAudio();

    const ctx = audioContext();
    const data = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(data);

    state.buffer = decoded;
    state.start = 0;
    state.offset = 0;
    state.end = decoded.duration;

    $("fileName").textContent = file.name;
    $("fileDuration").textContent = formatTime(decoded.duration);
    $("fileInfo").classList.remove("hidden");
    $("waveEmpty").classList.add("hidden");

    $("startTrim").disabled = false;
    $("endTrim").disabled = false;
    $("playButton").disabled = false;
    $("stopButton").disabled = false;
    $("exportButton").disabled = false;

    $("startTrim").min = 0;
    $("startTrim").max = decoded.duration;
    $("startTrim").step = 0.01;
    $("startTrim").value = 0;

    $("endTrim").min = 0;
    $("endTrim").max = decoded.duration;
    $("endTrim").step = 0.01;
    $("endTrim").value = decoded.duration;

    $("startValue").textContent = "0.0 s";
    $("endValue").textContent = decoded.duration.toFixed(1) + " s";

    createAudioGraph();
    drawWaveform();

    $("totalTime").textContent = formatTime(decoded.duration);
    $("currentTime").textContent = "00:00";
    $("exportStatus").textContent = "Audio loaded successfully.";

  } catch (error) {
    console.error(error);
    alert("Impossible de décoder ce fichier audio.");
  }
});

/* ==========================================
   WAVEFORM VISUALIZATION
========================================== */

function drawWaveform() {
  const canvas = $("waveform");
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  const width = rect.width;
  const height = rect.height;

  ctx.clearRect(0, 0, width, height);

  if (!state.buffer) return;

  const data = state.buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / width));
  const middle = height / 2;

  ctx.strokeStyle = "#27d9cf";
  ctx.lineWidth = 1.5;
  ctx.beginPath();

  for (let x = 0; x < width; x++) {
    const index = x * step;
    let min = 1;
    let max = -1;

    for (let j = 0; j < step && index + j < data.length; j++) {
      const value = data[index + j];
      min = Math.min(min, value);
      max = Math.max(max, value);
    }

    ctx.moveTo(x, middle - max * middle * 0.85);
    ctx.lineTo(x, middle - min * middle * 0.85);
  }

  ctx.stroke();

  const startX = state.start / state.buffer.duration * width;
  const endX = state.end / state.buffer.duration * width;

  ctx.fillStyle = "rgba(139,92,246,0.15)";
  ctx.fillRect(startX, 0, endX - startX, height);

  const position = getCurrentPosition();
  const playX = position / state.buffer.duration * width;

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playX, 0);
  ctx.lineTo(playX, height);
  ctx.stroke();
}

$("waveform").addEventListener("click", event => {
  if (!state.buffer) return;

  const rect = $("waveform").getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1,
    (event.clientX - rect.left) / rect.width
  ));

  const position = ratio * state.buffer.duration;

  if (position < state.start || position > state.end) return;

  const wasPlaying = state.playing;
  if (wasPlaying) stopAudio();

  state.offset = position;
  updateTime();

  if (wasPlaying) playAudio();
});

window.addEventListener("resize", () => {
  if (state.buffer) drawWaveform();
});

/* ==========================================
   PLAYBACK ENGINE
========================================== */

async function playAudio() {
  if (!state.buffer) return;

  try {
    const ctx = audioContext();
    await ctx.resume();

    if (state.offset < state.start || state.offset >= state.end) {
      state.offset = state.start;
    }

    const source = ctx.createBufferSource();
    source.buffer = state.buffer;
    source.playbackRate.value = Number($("speed").value);
    source.connect(state.gain);

    state.source = source;
    state.startedAt = ctx.currentTime;
    state.playing = true;

    source.onended = () => {
      if (state.source !== source) return;

      state.playing = false;
      state.source = null;
      state.offset = state.start;
      $("playButton").textContent = "▶";

      cancelAnimationFrame(state.animation);
      updateTime();
      drawWaveform();
    };

    source.start(0, state.offset, state.end - state.offset);

    $("playButton").textContent = "Ⅱ";
    updateTime();
    animatePlayback();

  } catch (error) {
    console.error(error);
    alert("Erreur de lecture audio.");
  }
}

function stopAudio() {
  if (state.source) {
    const oldSource = state.source;
    state.source = null;
    try { oldSource.stop(); } catch (_) {}
  }

  state.playing = false;
  state.offset = state.start;

  cancelAnimationFrame(state.animation);

  $("playButton").textContent = "▶";
  updateTime();
  drawWaveform();
}

function pauseAudio() {
  if (!state.playing) return;

  state.offset = getCurrentPosition();

  const oldSource = state.source;
  state.source = null;
  state.playing = false;

  try { oldSource.stop(); } catch (_) {}

  cancelAnimationFrame(state.animation);

  $("playButton").textContent = "▶";
  updateTime();
  drawWaveform();
}

function animatePlayback() {
  if (!state.playing) return;

  updateTime();
  drawWaveform();

  state.animation = requestAnimationFrame(animatePlayback);
}

function updateTime() {
  $("currentTime").textContent =
    formatTime(getCurrentPosition());
}

$("playButton").addEventListener("click", () => {
  if (state.playing) pauseAudio();
  else playAudio();
});

$("stopButton").addEventListener("click", stopAudio);

$("backButton").addEventListener("click", () => {
  seek(-5);
});

$("forwardButton").addEventListener("click", () => {
  seek(5);
});

function seek(amount) {
  if (!state.buffer) return;

  const position = Math.max(state.start,
    Math.min(state.end, getCurrentPosition() + amount));

  const wasPlaying = state.playing;
  if (wasPlaying) pauseAudio();

  state.offset = position;
  updateTime();
  drawWaveform();

  if (wasPlaying) playAudio();
}

/* ==========================================
   TRIMMING
========================================== */

$("startTrim").addEventListener("input", () => {
  let value = Number($("startTrim").value);

  if (value >= state.end) {
    value = Math.max(0, state.end - 0.01);
    $("startTrim").value = value;
  }

  state.start = value;
  state.offset = value;

  $("startValue").textContent = value.toFixed(1) + " s";

  if (state.playing) stopAudio();

  $("totalTime").textContent =
    formatTime(state.end - state.start);

  drawWaveform();
  updateTime();
});

$("endTrim").addEventListener("input", () => {
  let value = Number($("endTrim").value);

  if (value <= state.start) {
    value = Math.min(state.buffer.duration, state.start + 0.01);
    $("endTrim").value = value;
  }

  state.end = value;

  if (state.offset > value) state.offset = state.start;

  $("endValue").textContent = value.toFixed(1) + " s";

  if (state.playing) stopAudio();

  $("totalTime").textContent =
    formatTime(state.end - state.start);

  drawWaveform();
  updateTime();
});

/* ==========================================
   SOUND EFFECTS
========================================== */

["volume", "bass", "treble"].forEach(id => {
  $(id).addEventListener("input", updateEffects);
});

$("speed").addEventListener("input", () => {
  updateEffects();

  if (state.source && state.playing) {
    state.source.playbackRate.value = Number($("speed").value);
  }
});

$("resetEffects").addEventListener("click", () => {
  $("volume").value = 100;
  $("bass").value = 0;
  $("treble").value = 0;
  $("speed").value = 1;
  updateEffects();

  if (state.source) {
    state.source.playbackRate.value = 1;
  }
});

/* ==========================================
   LOCAL AUDIO ANALYSIS
========================================== */

$("analyzeButton").addEventListener("click", () => {
  if (!state.buffer) {
    alert("Importez d'abord une chanson.");
    return;
  }

  const data = state.buffer.getChannelData(0);
  let peak = 0;
  let squareSum = 0;

  const sampleStep = Math.max(1, Math.floor(data.length / 100000));

  for (let i = 0; i < data.length; i += sampleStep) {
    const value = Math.abs(data[i]);
    peak = Math.max(peak, value);
    squareSum += value * value;
  }

  const count = Math.ceil(data.length / sampleStep);
  const rms = Math.sqrt(squareSum / count);

  const peakDb = 20 * Math.log10(Math.max(peak, 0.000001));
  const rmsDb = 20 * Math.log10(Math.max(rms, 0.000001));

  let advice = "Niveau sonore normal.";

  if (peak > 0.99) {
    advice = "Attention : le signal approche du clipping.";
  } else if (rms < 0.05) {
    advice = "Le son est relativement faible. Vérifiez le volume.";
  } else if (rms > 0.4) {
    advice = "Le niveau moyen est élevé. Surveillez la dynamique.";
  }

  $("analysisResult").innerHTML = `
    <strong>✦ NEXUS AUDIO ANALYSIS</strong><br>
    Durée : ${formatTime(state.buffer.duration)}<br>
    Fréquence : ${state.buffer.sampleRate} Hz<br>
    Canaux : ${state.buffer.numberOfChannels}<br>
    Niveau crête : ${peakDb.toFixed(1)} dBFS<br>
    Niveau RMS estimé : ${rmsDb.toFixed(1)} dBFS<br>
    Diagnostic : ${advice}<br>
    <small>Analyse locale indicative. Aucun BPM ni tonalité n'est encore certifié.</small>
  `;

  $("analysisResult").classList.remove("hidden");
});

/* ==========================================
   MICROPHONE RECORDING
========================================== */

$("recordButton").addEventListener("click", async () => {
  if (state.recording) {
    state.recorder.stop();
    return;
  }

  if (!navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      !window.MediaRecorder) {
    alert("L'enregistrement nécessite un navigateur compatible et HTTPS.");
    return;
  }

  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: true
    });

    state.chunks = [];

    const mimeType = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4"
    ].find(type => MediaRecorder.isTypeSupported(type));

    state.recorder = new MediaRecorder(
      state.stream,
      mimeType ? { mimeType } : undefined
    );

    state.recorder.ondataavailable = event => {
      if (event.data.size > 0) {
        state.chunks.push(event.data);
      }
    };

    state.recorder.onstop = () => {
      const blob = new Blob(state.chunks, {
        type: state.recorder.mimeType || "audio/webm"
      });

      if (state.recordingUrl) {
        URL.revokeObjectURL(state.recordingUrl);
      }

      state.recordingUrl = URL.createObjectURL(blob);

      $("recordedAudio").src = state.recordingUrl;
      $("recordedAudio").classList.remove("hidden");

      $("downloadRecording").href = state.recordingUrl;
      $("downloadRecording").download =
        state.recorder.mimeType.includes("mp4")
          ? "nexus-recording.m4a"
          : "nexus-recording.webm";

      $("downloadRecording").textContent =
        "↓ Download recording";

      $("downloadRecording").classList.remove("hidden");

      state.stream.getTracks().forEach(track => track.stop());
      state.stream = null;
      state.recording = false;

      $("recordButton").textContent = "● Start recording";
      $("recordStatus").textContent = "Recording completed";
    };

    state.recorder.start();
    state.recording = true;

    $("recordButton").textContent = "■ Stop recording";
    $("recordStatus").textContent = "Recording in progress...";

  } catch (error) {
    console.error(error);
    alert("Impossible d'accéder au microphone. Vérifiez les autorisations.");
  }
});

/* ==========================================
   WAV EXPORT
========================================== */

function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;

  const output = new ArrayBuffer(
    44 + frames * channels * bytesPerSample
  );

  const view = new DataView(output);

  function writeString(offset, text) {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  }

  writeString(0, "RIFF");
  view.setUint32(4, 36 + frames * channels * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, frames * channels * 2, true);

  const channelData = [];

  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c));
  }

  let offset = 44;

  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      let sample = Math.max(-1, Math.min(1, channelData[c][i]));

      sample = sample < 0
        ? sample * 32768
        : sample * 32767;

      view.setInt16(offset, sample, true);
      offset += 2;
    }
  }

  return new Blob([output], { type: "audio/wav" });
}

$("exportButton").addEventListener("click", async () => {
  if (!state.buffer) return;

  const duration = state.end - state.start;

  if (duration <= 0) {
    alert("Sélection audio invalide.");
    return;
  }

  $("exportButton").disabled = true;
  $("exportStatus").textContent = "Rendering your audio...";

  try {
    const OfflineCtx = window.OfflineAudioContext ||
      window.webkitOfflineAudioContext;

    if (!OfflineCtx) {
      throw new Error("Offline audio rendering is not supported.");
    }

    const rate = state.buffer.sampleRate;
    const channels = state.buffer.numberOfChannels;
    const speed = Number($("speed").value);
    const outputLength = Math.ceil(duration / speed * rate);

    const offline = new OfflineCtx(
      channels,
      outputLength,
      rate
    );

    const source = offline.createBufferSource();
    source.buffer = state.buffer;
    source.playbackRate.value = speed;

    const gain = offline.createGain();
    gain.gain.value = Number($("volume").value) / 100;

    const bass = offline.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 180;
    bass.gain.value = Number($("bass").value);

    const treble = offline.createBiquadFilter();
    treble.type = "highshelf";
    treble.frequency.value = 4500;
    treble.gain.value = Number($("treble").value);

    source.connect(gain);
    gain.connect(bass);
    bass.connect(treble);
    treble.connect(offline.destination);

    source.start(0, state.start, duration);

    const rendered = await offline.startRendering();
    const wav = encodeWav(rendered);
    const url = URL.createObjectURL(wav);

    const link = document.createElement("a");
    link.href = url;
    link.download = "nexus-music-studio-mix.wav";
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 60000);

    $("exportStatus").textContent =
      "Your WAV file has been generated.";

  } catch (error) {
    console.error(error);
    $("exportStatus").textContent =
      "Export failed: " + error.message;
    alert("Erreur pendant l'exportation audio.");
  } finally {
    $("exportButton").disabled = false;
  }
});

/* ==========================================
   REMOVE AUDIO
========================================== */

$("removeAudio").addEventListener("click", () => {
  stopAudio();

  state.buffer = null;
  state.start = 0;
  state.end = 0;
  state.offset = 0;

  $("audioFile").value = "";
  $("fileInfo").classList.add("hidden");
  $("waveEmpty").classList.remove("hidden");

  $("startTrim").disabled = true;
  $("endTrim").disabled = true;
  $("playButton").disabled = true;
  $("stopButton").disabled = true;
  $("exportButton").disabled = true;

  $("analysisResult").classList.add("hidden");

  $("currentTime").textContent = "00:00";
  $("totalTime").textContent = "00:00";
  $("exportStatus").textContent = "Import a song to begin.";

  const ctx = $("waveform").getContext("2d");
  ctx.clearRect(0, 0,
    $("waveform").width,
    $("waveform").height
  );
});

/* ==========================================
   STARTUP
========================================== */

updateEffects();

console.log(
  "NEXUS MUSIC STUDIO AI - Audio Engine V1.0 initialized."
);
