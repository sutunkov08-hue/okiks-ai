"use strict";

const micBtn = document.getElementById("micBtn");
const micBtnText = document.getElementById("micBtnText");
const statusEl = document.getElementById("status");
const logEl = document.getElementById("log");
const orb = document.getElementById("orb");
const pulse = document.getElementById("pulse");
const noticeEl = document.getElementById("notice");
const chatEl = document.getElementById("chat");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");

const isFirefox = /firefox/i.test(navigator.userAgent);
const isChromium = /chrome|chromium|crios|edg/i.test(navigator.userAgent);

if (isFirefox) {
  noticeEl.hidden = false;
  noticeEl.innerHTML =
    "🦊 Вы открыли сайт в <b>Firefox</b>. Firefox распознаёт речь <b>локально</b>, и при первом запуске предложит скачать модель (~785 МБ). " +
    "Нажмите <b>«Продолжить»</b> в окне браузера и дождитесь окончания загрузки. " +
    "Если появляется «Ошибка загрузки модели распознавания речи» — модель не докачалась: проверьте интернет, перезапустите Firefox и попробуйте снова, " +
    "или откройте сайт в <b>Chrome / Edge</b>, где распознавание работает сразу.";
}

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SpeechRec) {
  statusEl.textContent = "Ваш браузер не поддерживает распознавание речи. Откройте сайт в Chrome или Edge.";
  micBtn.disabled = true;
}

const ERROR_MESSAGES = {
  "not-allowed": "Доступ к микрофону запрещён. Нажмите на замочек в адресной строке и разрешите микрофон.",
  "service-not-allowed": "Браузер не дал сервису распознавания доступ к микрофону. Разрешите микрофон в настройках сайта.",
  "language-not-supported": isFirefox
    ? "Модель распознавания для русского языка не загрузилась. В окне Firefox нажмите «Продолжить» и дождитесь загрузки (~785 МБ), затем попробуйте снова. Либо откройте сайт в Chrome / Edge."
    : "Русский язык распознавания не поддерживается этим браузером. Откройте сайт в Chrome или Edge.",
  "network": "Проблема с сетью при обращении к распознаванию речи. Проверьте интернет и попробуйте снова.",
  "audio-capture": "Микрофон не найден. Подключите микрофон и разрешите доступ к нему.",
  "aborted": null
};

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

const JOKES = [
  "Почему программисты путают Хэллоуин и Рождество? Потому что 31 OCT равно 25 DEC.",
  "Сколько программистов нужно, чтобы вкрутить лампочку? Ни одного — это проблема на стороне железа.",
  "Заходит нейросеть в бар. Бармен: что будете? Нейросеть: вероятность 87 процентов, что пиво.",
  "Мой компьютер иногда храпит по ночам. Говорят, это вирусы спят.",
  "Как называется робот, который всё время шутит? ИИ-юморист."
];

const NOT_NAME_REPLIES = [
  "Я отзываюсь только на имя «Окикс». Напишите, например: Окикс, привет!",
  "Это не моё имя. Позовите меня: Окикс!",
  "Безымянных сообщений я не понимаю. Начните с «Окикс»!"
];

const FALLBACK_REPLIES = [
  "Я вас услышал, но пока умею немного: время, дата, шутка, помощь.",
  "Интересно! Но я простой ассистент. Напишите «Окикс, помощь» — покажу, что умею.",
  "Не понял запроса. Попробуйте: Окикс, время. Или Окикс, помощь."
];

let active = false;
let recognition = null;
let lastWakeTime = 0;
let speaking = false;
let awaitingCommand = false;
let pendingCommand = "";
let commandTimer = null;
let conversationUntil = 0;

const COMMAND_WAIT_MS = 3000;
const CONVERSATION_WINDOW_MS = 10000;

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

function addChatMsg(kind, text) {
  const div = document.createElement("div");
  div.className = `msg ${kind}`;
  div.textContent = text;
  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function stripWakeWord(text) {
  const words = text.split(/\s+/);
  const idx = words.findIndex(w => containsWakeWord(w));
  if (idx !== -1) words.splice(idx, 1);
  return words.join(" ").replace(/^[,,.:;!?\s]+/, "").trim();
}

function answerCommand(cmd) {
  const c = normalize(cmd);
  const now = new Date();

  if (!c) {
    return REPLIES[Math.floor(Math.random() * REPLIES.length)];
  }
  if (/привет|здравствуй|хай|добрый день|добрый вечер|доброе утро/.test(c)) {
    return `Привет! Рад вас видеть. Сейчас ${now.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}.`;
  }
  if (/как дела|как ты|как жизнь/.test(c)) {
    return "У меня всё отлично, микросхемы в порядке! А у вас как?";
  }
  if (/время|который час|сколько времени/.test(c)) {
    return `Сейчас ${now.toLocaleTimeString("ru-RU")}.`;
  }
  if (/дата|какое (сегодня )?число|какой (сегодня )?день/.test(c)) {
    return `Сегодня ${now.toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`;
  }
  if (/шутк|анекдот|смешн/.test(c)) {
    return JOKES[Math.floor(Math.random() * JOKES.length)];
  }
  if (/кто ты|как тебя зовут|расскажи о себе/.test(c)) {
    return "Я Окикс, голосовой ассистент. Ударение на первый слог: О́кикс! Умею отвечать на приветствия, говорить время, дату и шутить.";
  }
  if (/помощь|помоги|что ты умеешь|команды/.test(c)) {
    return "Я понимаю: привет, как дела, время, дата, шутка, кто ты, спасибо, пока. Не забывайте начинать с имени «Окикс»!";
  }
  if (/спасибо|благодар/.test(c)) {
    return "Всегда пожалуйста!";
  }
  if (/пока|до свидания|прощай|спать/.test(c)) {
    return "До встречи! Буду ждать вашего «Окикс»!";
  }
  if (/погода/.test(c)) {
    return "Погоду без интернета я не узнаю, но за окном наверняка отлично!";
  }
  return FALLBACK_REPLIES[Math.floor(Math.random() * FALLBACK_REPLIES.length)];
}

function handleChatMessage(raw) {
  const text = raw.trim();
  if (!text) return;
  addChatMsg("user", text);

  let reply;
  if (!containsWakeWord(text)) {
    reply = NOT_NAME_REPLIES[Math.floor(Math.random() * NOT_NAME_REPLIES.length)];
    addChatMsg("okiks", reply);
    return;
  }

  reply = answerCommand(stripWakeWord(text));
  addChatMsg("okiks", reply);
  log("reply", `⌨️ Окикс: «${reply}»`);

  pauseListening();
  speak(reply, resumeListening);
}

chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  handleChatMessage(chatInput.value);
  chatInput.value = "";
});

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
  const trimmed = text.trim();
  if (!trimmed) return;
  const now = Date.now();
  const inConversation = now < conversationUntil;

  if (awaitingCommand) {
    if (isFinal) {
      const cmd = stripWakeWord(trimmed);
      if (cmd) pendingCommand += " " + cmd;
      resetCommandTimer();
    }
    return;
  }

  if (containsWakeWord(text)) {
    if (now - lastWakeTime < 2500) return;
    lastWakeTime = now;
    awaitingCommand = true;
    pendingCommand = stripWakeWord(trimmed);
    log("wake", `🗣️ Вы: «${trimmed}»`);
    statusEl.textContent = "Слушаю вашу команду… (3 секунды)";
    pulse.classList.add("active");
    resetCommandTimer();
    return;
  }

  if (inConversation && isFinal) {
    const reply = answerCommand(trimmed);
    log("wake", `🗣️ Вы (без имени): «${trimmed}»`);
    log("reply", `🔊 Окикс: «${reply}»`);
    statusEl.textContent = "Окикс отозвался! Ещё 10 секунд можно говорить без имени.";
    conversationUntil = Date.now() + CONVERSATION_WINDOW_MS;
    pauseListening();
    speak(reply, resumeListening);
    return;
  }

  if (isFinal) log("ignore", `Проигнорировано: «${trimmed}»`);
}

function resetCommandTimer() {
  clearTimeout(commandTimer);
  commandTimer = setTimeout(finishCommandWait, COMMAND_WAIT_MS);
}

function finishCommandWait() {
  awaitingCommand = false;
  if (!active) return;
  const cmd = pendingCommand.trim();
  pendingCommand = "";

  let reply;
  if (cmd) {
    reply = answerCommand(cmd);
  } else {
    reply = REPLIES[Math.floor(Math.random() * REPLIES.length)];
  }

  log("reply", `🔊 Окикс: «${reply}»`);
  statusEl.textContent = "Окикс отозвался! Ещё 10 секунд можно говорить без имени.";
  conversationUntil = Date.now() + CONVERSATION_WINDOW_MS;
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
    if (event.error === "no-speech") {
      statusEl.textContent = "Слушаю… скажите «О́кикс»";
      return;
    }
    const msg = ERROR_MESSAGES[event.error];
    if (msg) {
      statusEl.textContent = msg;
      noticeEl.hidden = false;
      noticeEl.textContent = msg;
    }
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      setActive(false);
    }
  };

  rec.onend = () => {
    if (active && !speaking) {
      setTimeout(() => {
        if (active && !speaking) {
          try { rec.start(); } catch (e) {}
        }
      }, 250);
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
    clearTimeout(commandTimer);
    awaitingCommand = false;
    pendingCommand = "";
    conversationUntil = 0;
    pauseListening();
    recognition = null;
    speechSynthesis.cancel();
    statusEl.textContent = "Окикс выключен. Нажмите кнопку, чтобы включить.";
    log("ignore", "⏸️ Окикс выключен");
  }
}

micBtn.addEventListener("click", () => setActive(!active));

speechSynthesis.onvoiceschanged = () => pickVoice();
