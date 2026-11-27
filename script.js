"use strict";

const micBtn = document.getElementById("micBtn");
const micBtnText = document.getElementById("micBtnText");
const statusEl = document.getElementById("status");
const logEl = document.getElementById("log");
const orb = document.getElementById("orb");
const pulse = document.getElementById("pulse");

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SpeechRec) {
  statusEl.textContent = "Ваш браузер не поддерживает распознавание речи. Откройте сайт в Chrome или Edge.";
  micBtn.disabled = true;
}

const WAKE_WORDS = [
  "окикс", "окикса", "окиксе", "окиксом", "окиксе",
  "окис", "оксик", "оксы", "окис", "окик",
  "okiks", "okix", "hokix", "oquix", "oquiks", "okiкs"
];

const REPLIES = [
  "Я здесь! Слушаю.",
  "Окикс на связи!",
  "Да, я вас слышу!",
  "Привет! Окикс готов к работе.",
  "Слушаю внимательно!"
];

let active = false;
let recognition = null;
let lastWakeTime = 0;
let speaking = false;

function log(kind, text) {
  const li = document.createElement("li");
  li.className = kind;
  li.textContent = text;
  logEl.prepend(li);
  while (logEl.children.length > 40) logEl.lastChild.remove();
}

function normalize(text) {
  return text.toLowerCase().replace(/ё/g, "е").replace(/[^\wа-яa-z\s]/gi, " ");
}

function containsWakeWord(text) {
  const words = normalize(text).split(/\s+/).filter(Boolean);
  return words.some(w => WAKE_WORDS.some(k => w === k || (w.length > 3 && w.startsWith(k))));
}

function pickVoice() {
  const voices = speechSynthesis.getVoices();
  return (
    voices.find(v => /ru/i.test(v.lang) && /milena|alena|katya|irina|yuri/i.test(v.name)) ||
    voices.find(v => /^ru/i.test(v.lang)) ||
    null
  );
}

function speak(text, onDone) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voice = pickVoice();
  if (voice) u.voice = voice;
  u.lang = "ru-RU";
  u.rate = 1.05;
  u.pitch = 1.1;
  speaking = true;
  orb.classList.add("speaking");
  u.onend = () => {
    speaking = false;
    orb.classList.remove("speaking");
    if (onDone) onDone();
  };
  u.onerror = () => {
    speaking = false;
    orb.classList.remove("speaking");
    if (onDone) onDone();
  };
  speechSynthesis.speak(u);
}

function pauseListening() {
  if (recognition) {
    try { recognition.onend = null; recognition.stop(); } catch (e) {}
  }
}

function resumeListening() {
  if (!active || !recognition) return;
  try { recognition.start(); } catch (e) {}
}

function handleTranscript(text, isFinal) {
  if (speaking) return;
  if (!containsWakeWord(text)) {
    if (isFinal && text.trim()) log("ignore", `Проигнорировано: «${text.trim()}»`);
    return;
  }
  const now = Date.now();
  if (now - lastWakeTime < 2500) return;
  lastWakeTime = now;

  const reply = REPLIES[Math.floor(Math.random() * REPLIES.length)];
  log("wake", `🗣️ Вы: «${text.trim()}»`);
  log("reply", `🔊 Окикс: «${reply}»`);
  statusEl.textContent = "Окикс отозвался!";
  pulse.classList.add("active");
  setTimeout(() => pulse.classList.remove("active"), 1500);

  pauseListening();
  speak(reply, resumeListening);
}

function createRecognition() {
  const rec = new SpeechRec();
  rec.lang = "ru-RU";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 3;

  rec.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const alts = [];
      for (let j = 0; j < res.length; j++) alts.push(res[j].transcript);
      const heard = alts.join(" ");
      handleTranscript(heard, res.isFinal);
    }
  };

  rec.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      setActive(false);
      statusEl.textContent = "Доступ к микрофону запрещён. Разрешите его в настройках браузера.";
    } else if (event.error === "no-speech") {
      statusEl.textContent = "Слушаю… скажите «О́кикс»";
    }
  };

  rec.onend = () => {
    if (active && !speaking) {
      try { rec.start(); } catch (e) {}
    }
  };

  return rec;
}

function setActive(on) {
  active = on;
  micBtn.classList.toggle("on", on);
  micBtnText.textContent = on ? "Выключить Окикс" : "Включить Окикс";
  orb.classList.toggle("listening", on);

  if (on) {
    if (!recognition) recognition = createRecognition();
    try { recognition.start(); } catch (e) {}
    statusEl.textContent = "Слушаю… скажите «О́кикс»";
    log("wake", "✅ Окикс включён и слушает");
  } else {
    pauseListening();
    recognition = null;
    speechSynthesis.cancel();
    statusEl.textContent = "Окикс выключен. Нажмите кнопку, чтобы включить.";
    log("ignore", "⏸️ Окикс выключен");
  }
}

micBtn.addEventListener("click", () => setActive(!active));

speechSynthesis.onvoiceschanged = () => pickVoice();
