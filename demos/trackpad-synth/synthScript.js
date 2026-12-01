const chords = [
  { name: "Cmaj7", key: "a", root: 48, intervals: [0, 4, 7, 11] },
  { name: "Dm7", key: "s", root: 50, intervals: [0, 3, 7, 10] },
  { name: "Em7", key: "d", root: 52, intervals: [0, 3, 7, 10] },
  { name: "Fmaj7", key: "f", root: 53, intervals: [0, 4, 7, 11] },
  { name: "G7", key: "g", root: 55, intervals: [0, 4, 7, 10] },
  { name: "Am7", key: "h", root: 57, intervals: [0, 3, 7, 10] },
  { name: "Bm7b5", key: "j", root: 59, intervals: [0, 3, 6, 10] },
];

const noteNames = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];
const stringElements = [];

let strumPad;
let padOverlay;
let startStrumming;
let padMessage;
let playStatus;
let chordHeading;
let chordNotes;
let waveform;
let cutoffValue;
let delayStatus;
let reverbControl;
let reverbValue;
let attackControl;
let attackValue;
let decayControl;
let decayValue;
let sustainControl;
let sustainValue;
let releaseControl;
let releaseValue;
let virtualPick;
let cutoffCursor;
let audioContext;
let lowpassFilter;
let delaySend;
let delayNode;
let delayFeedback;
let delayWet;
let dryGain;
let wetGain;
let convolver;
let selectedChord = chords[0];
let virtualX = 0;
let virtualY = 0;
let previousString = 0;
let pointerLocked = false;
let delayActive = false;

function midiNoteName(noteNumber) {
  const octave = Math.floor(noteNumber / 12) - 1;
  return `${noteNames[noteNumber % 12]}${octave}`;
}

function chordNoteNumbers(chord) {
  return chord.intervals.map((interval) => chord.root + interval);
}

function selectChord(chord) {
  selectedChord = chord;
  chordHeading.textContent = chord.name;
  chordNotes.textContent = chordNoteNumbers(chord)
    .map(midiNoteName)
    .join(" · ");

  document.querySelectorAll(".chord-button").forEach((button) => {
    const selected = button.dataset.chord === chord.name;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  updateStringLabels();
}

function updateStringLabels() {
  const notes = chordNoteNumbers(selectedChord);
  stringElements.forEach((element, index) => {
    element.querySelector(".string-note").textContent = midiNoteName(
      notes[notes.length - index - 1],
    );
  });
}

function createReverbImpulse(context, duration = 2.4, decay = 2.7) {
  const sampleRate = context.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = context.createBuffer(2, length, sampleRate);

  for (let channel = 0; channel < 2; channel += 1) {
    const samples = impulse.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      const progress = index / length;
      samples[index] = (Math.random() * 2 - 1) * (1 - progress) ** decay;
    }
  }

  return impulse;
}

function getCutoffFrequency() {
  const width = Math.max(1, strumPad.clientWidth - 1);
  const position = virtualX / width;
  const minFrequency = 80;
  const maxFrequency = 12000;
  return minFrequency * (maxFrequency / minFrequency) ** position;
}

function formatCutoff(frequency) {
  if (frequency >= 1000) {
    return `${(frequency / 1000).toFixed(1).replace(".", ",")} kHz`;
  }

  return `${Math.round(frequency)} Hz`;
}

function updateCutoff(x) {
  const maxPosition = Math.max(1, strumPad.clientWidth - 1);
  virtualX = Math.max(0, Math.min(x, maxPosition));
  cutoffCursor.style.left = `${virtualX}px`;

  const frequency = getCutoffFrequency();
  cutoffValue.textContent = formatCutoff(frequency);
  if (lowpassFilter && audioContext) {
    lowpassFilter.frequency.setTargetAtTime(
      frequency,
      audioContext.currentTime,
      0.02,
    );
  }
}

function initializeAudio() {
  if (audioContext) {
    return;
  }

  const AudioContextConstructor =
    window.AudioContext || window.webkitAudioContext;
  if (!AudioContextConstructor) {
    throw new Error("Web Audio stöds inte i den här webbläsaren.");
  }

  audioContext = new AudioContextConstructor();
  const masterGain = audioContext.createGain();
  lowpassFilter = audioContext.createBiquadFilter();
  delaySend = audioContext.createGain();
  delayNode = audioContext.createDelay(1.5);
  delayFeedback = audioContext.createGain();
  delayWet = audioContext.createGain();
  dryGain = audioContext.createGain();
  wetGain = audioContext.createGain();
  convolver = audioContext.createConvolver();
  convolver.buffer = createReverbImpulse(audioContext);
  lowpassFilter.type = "lowpass";
  lowpassFilter.Q.value = 0.707;
  lowpassFilter.frequency.setValueAtTime(
    getCutoffFrequency(),
    audioContext.currentTime,
  );
  delayNode.delayTime.setValueAtTime(0.28, audioContext.currentTime);
  delaySend.gain.value = 0;
  delayFeedback.gain.value = 0;
  delayWet.gain.value = 0;
  masterGain.gain.value = 0.8;
  lowpassFilter.connect(dryGain);
  lowpassFilter.connect(wetGain);
  lowpassFilter.connect(delaySend);
  delaySend.connect(delayNode);
  delayNode.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayNode.connect(delayWet);
  delayWet.connect(masterGain);
  dryGain.connect(masterGain);
  wetGain.connect(convolver);
  convolver.connect(masterGain);
  masterGain.connect(audioContext.destination);
  updateReverb();
}

function updateReverb() {
  if (!audioContext || !dryGain || !wetGain) {
    return;
  }

  const wet = Number(reverbControl.value) / 100;
  const now = audioContext.currentTime;
  dryGain.gain.setTargetAtTime(Math.sqrt(1 - wet), now, 0.025);
  wetGain.gain.setTargetAtTime(Math.sqrt(wet), now, 0.025);
}

function setDelayEnabled(enabled) {
  if (delayActive === enabled) {
    return;
  }

  delayActive = enabled;
  delayStatus.textContent = enabled ? "På" : "Av";
  delayStatus.dataset.active = String(enabled);

  if (!audioContext || !delaySend || !delayFeedback || !delayWet) {
    return;
  }

  const now = audioContext.currentTime;
  delaySend.gain.setTargetAtTime(enabled ? 0.75 : 0, now, 0.015);
  delayFeedback.gain.setTargetAtTime(enabled ? 0.35 : 0, now, 0.015);
  delayWet.gain.setTargetAtTime(enabled ? 0.3 : 0, now, 0.015);
}

function handleDelayPress(event) {
  if (pointerLocked && event.button === 0) {
    setDelayEnabled(true);
  }
}

function handleDelayRelease(event) {
  if (event.button === 0) {
    setDelayEnabled(false);
  }
}

function formatSeconds(seconds) {
  if (seconds < 0.1) {
    return `${Math.round(seconds * 1000)} ms`;
  }

  return `${Number(seconds.toFixed(2)).toLocaleString("sv-SE")} s`;
}

function triggerString(stringIndex) {
  if (!audioContext) {
    return undefined;
  }

  if (audioContext.state === "suspended") {
    audioContext.resume().catch((error) => {
      playStatus.textContent = `Kunde inte starta ljudet: ${error.message}`;
      console.error("Could not resume audio", error);
    });
  }

  const noteNumber = chordNoteNumbers(selectedChord)[stringIndex];
  const oscillator = audioContext.createOscillator();
  const envelope = audioContext.createGain();
  const now = audioContext.currentTime;
  const amplitude = 0.22;
  const attack = Number(attackControl.value);
  const decay = Number(decayControl.value);
  const sustain = Number(sustainControl.value) / 100;
  const release = Number(releaseControl.value);
  const attackEnd = now + attack;
  const decayEnd = attackEnd + decay;
  const releaseEnd = decayEnd + release;

  oscillator.type = waveform.value;
  oscillator.frequency.setValueAtTime(440 * 2 ** ((noteNumber - 69) / 12), now);
  envelope.gain.setValueAtTime(0, now);
  if (attack > 0) {
    envelope.gain.linearRampToValueAtTime(amplitude, attackEnd);
  } else {
    envelope.gain.setValueAtTime(amplitude, attackEnd);
  }
  if (decay > 0) {
    envelope.gain.linearRampToValueAtTime(amplitude * sustain, decayEnd);
  } else {
    envelope.gain.setValueAtTime(amplitude * sustain, decayEnd);
  }
  envelope.gain.linearRampToValueAtTime(0, releaseEnd);
  oscillator.connect(envelope);
  envelope.connect(lowpassFilter);
  oscillator.start(now);
  oscillator.stop(releaseEnd + 0.02);
  oscillator.addEventListener("ended", () => {
    oscillator.disconnect();
    envelope.disconnect();
  });
}

function getStringAt(y) {
  const height = strumPad.clientHeight;
  return 3 - Math.min(3, Math.floor((y / height) * 4));
}

function updateVirtualPick() {
  virtualPick.style.top = `${virtualY}px`;
}

function strumTo(y) {
  const nextY = Math.max(0, Math.min(y, strumPad.clientHeight - 1));
  const nextString = getStringAt(nextY);

  if (nextString > previousString) {
    for (let index = previousString + 1; index <= nextString; index += 1) {
      triggerString(index);
    }
  } else if (nextString < previousString) {
    for (let index = previousString - 1; index >= nextString; index -= 1) {
      triggerString(index);
    }
  }

  virtualY = nextY;
  previousString = nextString;
  updateVirtualPick();
}

function startPointerLock() {
  if (!strumPad.requestPointerLock) {
    padMessage.textContent =
      "Pointer Lock stöds inte här. Öppna sidan i Chrome på localhost eller HTTPS.";
    return;
  }

  try {
    initializeAudio();
    const resumeAudio =
      audioContext.state === "suspended"
        ? audioContext.resume()
        : Promise.resolve();
    const lockPointer = strumPad.requestPointerLock();
    padMessage.textContent = "Startar strumläge…";
    Promise.all([resumeAudio, lockPointer]).catch((error) => {
      padMessage.textContent = `Kunde inte starta: ${error.message}`;
      playStatus.textContent = padMessage.textContent;
      console.error("Could not start trackpad mode", error);
    });
  } catch (error) {
    padMessage.textContent = `Kunde inte starta: ${error.message}`;
    playStatus.textContent = padMessage.textContent;
    console.error("Could not start trackpad mode", error);
  }
}

function handlePointerLockChange() {
  pointerLocked = document.pointerLockElement === strumPad;
  padOverlay.hidden = pointerLocked;

  if (pointerLocked) {
    virtualY = strumPad.clientHeight / 2;
    previousString = getStringAt(virtualY);
    updateVirtualPick();
    updateCutoff(virtualX);
    playStatus.textContent =
      "Strumläge aktivt. X ändrar cutoff, Y strummar. Esc avslutar.";
    return;
  }

  setDelayEnabled(false);
  playStatus.textContent = "Strumläge pausat. Starta igen för att spela.";
}

function handlePointerMove(event) {
  if (!pointerLocked) {
    return;
  }

  updateCutoff(virtualX + (event.movementX || 0));
  strumTo(virtualY + event.movementY);
}

function handleChordKey(event) {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  const target = event.target;
  if (target instanceof Element && target.closest("input, select, textarea")) {
    return;
  }

  const chord = chords.find((item) => item.key === event.key.toLowerCase());
  if (!chord) {
    return;
  }

  event.preventDefault();
  selectChord(chord);
}

function initialize() {
  strumPad = document.getElementById("strumPad");
  padOverlay = document.getElementById("padOverlay");
  startStrumming = document.getElementById("startStrumming");
  padMessage = document.getElementById("padMessage");
  playStatus = document.getElementById("playStatus");
  chordHeading = document.getElementById("chordHeading");
  chordNotes = document.getElementById("chordNotes");
  waveform = document.getElementById("waveform");
  cutoffValue = document.getElementById("cutoffValue");
  delayStatus = document.getElementById("delayStatus");
  reverbControl = document.getElementById("reverb");
  reverbValue = document.getElementById("reverbValue");
  attackControl = document.getElementById("attack");
  attackValue = document.getElementById("attackValue");
  decayControl = document.getElementById("decay");
  decayValue = document.getElementById("decayValue");
  sustainControl = document.getElementById("sustain");
  sustainValue = document.getElementById("sustainValue");
  releaseControl = document.getElementById("release");
  releaseValue = document.getElementById("releaseValue");
  virtualPick = document.getElementById("virtualPick");
  cutoffCursor = document.getElementById("cutoffCursor");
  stringElements.push(...document.querySelectorAll(".string-strip"));

  document.querySelectorAll(".chord-button").forEach((button) => {
    button.addEventListener("click", () => {
      const chord = chords.find((item) => item.name === button.dataset.chord);
      if (chord) {
        selectChord(chord);
      }
    });
  });
  startStrumming.addEventListener("click", startPointerLock);
  document.addEventListener("pointerlockchange", handlePointerLockChange);
  document.addEventListener("pointerlockerror", () => {
    pointerLocked = false;
    padOverlay.hidden = false;
    padMessage.textContent =
      "Pekarlåsning nekades. Klicka Starta strumming och tillåt helskärm/pekarlåsning.";
    playStatus.textContent = padMessage.textContent;
  });
  document.addEventListener("mousemove", handlePointerMove);
  document.addEventListener("mousedown", handleDelayPress);
  document.addEventListener("mouseup", handleDelayRelease);
  document.addEventListener("keydown", handleChordKey);
  window.addEventListener("blur", () => setDelayEnabled(false));
  reverbControl.addEventListener("input", () => {
    reverbValue.textContent = `${reverbControl.value}%`;
    updateReverb();
  });
  attackControl.addEventListener("input", () => {
    const milliseconds = Math.round(Number(attackControl.value) * 1000);
    attackValue.textContent = `${milliseconds} ms`;
  });
  decayControl.addEventListener("input", () => {
    const milliseconds = Math.round(Number(decayControl.value) * 1000);
    decayValue.textContent = `${milliseconds} ms`;
  });
  sustainControl.addEventListener("input", () => {
    sustainValue.textContent = `${sustainControl.value}%`;
  });
  releaseControl.addEventListener("input", () => {
    releaseValue.textContent = formatSeconds(Number(releaseControl.value));
  });

  selectChord(chords[0]);
  updateCutoff(strumPad.clientWidth / 2);
  updateVirtualPick();
}

document.addEventListener("DOMContentLoaded", initialize);
