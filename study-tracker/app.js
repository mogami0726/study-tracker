const STORAGE_KEY = "study-tracker-records-v1";
const NOTIFY_SETTINGS_KEY = "study-tracker-notify-settings-v1";
const NOTIFY_STATE_KEY = "study-tracker-notify-state-v1";

const form = document.getElementById("study-form");
const dateInput = document.getElementById("date");
const subjectInput = document.getElementById("subject");
const minutesInput = document.getElementById("minutes");
const memoInput = document.getElementById("memo");
const recordsList = document.getElementById("records");
const totalHoursEl = document.getElementById("total-hours");
const last7DaysEl = document.getElementById("last7-days");
const streakDaysEl = document.getElementById("streak-days");
const clearAllBtn = document.getElementById("clear-all");
const enableNotificationBtn = document.getElementById("enable-notification");
const notificationStatusEl = document.getElementById("notification-status");
const reminderTimeInput = document.getElementById("reminder-time");
const dailyGoalInput = document.getElementById("daily-goal");

const RESOURCE_CONFIG = [
  {
    key: "exam-info",
    targetMinutes: 60,
    keywords: ["試験", "受験", "日程", "申し込み", "願書"],
  },
  {
    key: "law",
    targetMinutes: 360,
    keywords: ["法令", "消防法", "政令", "規則", "届出", "保安"],
  },
  {
    key: "official",
    targetMinutes: 90,
    keywords: ["消防庁", "通知", "制度", "行政", "総務省"],
  },
  {
    key: "video",
    targetMinutes: 240,
    keywords: ["動画", "youtube", "解説", "講義"],
  },
  {
    key: "past",
    targetMinutes: 480,
    keywords: ["過去問", "演習", "問題", "模試", "復習"],
  },
];

dateInput.valueAsDate = new Date();

let records = loadRecords();
let notifySettings = loadNotifySettings();
let notifyState = loadNotifyState();

applyNotifySettingsToUI();
renderNotificationStatus();
render();
startNotificationTimer();
registerServiceWorker();

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const date = dateInput.value;
  const subject = subjectInput.value.trim();
  const minutes = Number(minutesInput.value);
  const memo = memoInput.value.trim();

  if (!date || !subject || !Number.isFinite(minutes) || minutes <= 0) {
    return;
  }

  const item = {
    id: crypto.randomUUID(),
    date,
    subject,
    minutes,
    memo,
    createdAt: Date.now(),
  };

  records.push(item);
  records = sortRecords(records);
  saveRecords(records);
  form.reset();
  dateInput.valueAsDate = new Date();
  render();
});

clearAllBtn.addEventListener("click", () => {
  if (records.length === 0) return;
  const ok = window.confirm("本当に全ての記録を削除しますか？");
  if (!ok) return;
  records = [];
  saveRecords(records);
  render();
});

enableNotificationBtn.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    notificationStatusEl.textContent = "通知状態: このブラウザは通知に未対応です";
    return;
  }

  const permission = await Notification.requestPermission();
  renderNotificationStatus();
  if (permission === "granted") {
    showNotification("通知を有効化しました", "毎日の学習リマインドを開始します。");
  }
});

reminderTimeInput.addEventListener("change", () => {
  notifySettings.reminderTime = reminderTimeInput.value || "20:00";
  saveNotifySettings(notifySettings);
  renderNotificationStatus();
});

dailyGoalInput.addEventListener("change", () => {
  const goal = Number(dailyGoalInput.value);
  notifySettings.dailyGoalMinutes = Number.isFinite(goal) && goal > 0 ? goal : 60;
  dailyGoalInput.value = String(notifySettings.dailyGoalMinutes);
  saveNotifySettings(notifySettings);
});

function loadRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortRecords(parsed) : [];
  } catch {
    return [];
  }
}

function loadNotifySettings() {
  try {
    const raw = localStorage.getItem(NOTIFY_SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      reminderTime: parsed.reminderTime || "20:00",
      dailyGoalMinutes: Number.isFinite(parsed.dailyGoalMinutes) ? parsed.dailyGoalMinutes : 60,
    };
  } catch {
    return { reminderTime: "20:00", dailyGoalMinutes: 60 };
  }
}

function loadNotifyState() {
  try {
    const raw = localStorage.getItem(NOTIFY_STATE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      lastReminderDate: typeof parsed.lastReminderDate === "string" ? parsed.lastReminderDate : "",
      lastGoalDate: typeof parsed.lastGoalDate === "string" ? parsed.lastGoalDate : "",
    };
  } catch {
    return { lastReminderDate: "", lastGoalDate: "" };
  }
}

function saveRecords(next) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

function saveNotifySettings(next) {
  localStorage.setItem(NOTIFY_SETTINGS_KEY, JSON.stringify(next));
}

function saveNotifyState(next) {
  localStorage.setItem(NOTIFY_STATE_KEY, JSON.stringify(next));
}

function sortRecords(list) {
  return [...list].sort((a, b) => {
    if (a.date === b.date) return b.createdAt - a.createdAt;
    return a.date < b.date ? 1 : -1;
  });
}

function render() {
  renderStats();
  renderResourceProgress();
  renderList();
  checkGoalNotification();
}

function renderStats() {
  const totalMinutes = records.reduce((sum, item) => sum + item.minutes, 0);
  const totalHours = (totalMinutes / 60).toFixed(1);
  totalHoursEl.textContent = `${totalHours} 時間`;

  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  start.setHours(0, 0, 0, 0);

  const last7Minutes = records
    .filter((item) => new Date(item.date) >= start)
    .reduce((sum, item) => sum + item.minutes, 0);
  last7DaysEl.textContent = `${last7Minutes} 分`;

  streakDaysEl.textContent = `${calculateStreakDays(records)} 日`;
}

function calculateStreakDays(list) {
  const uniqueDays = [...new Set(list.map((item) => item.date))].sort((a, b) =>
    a > b ? -1 : 1
  );
  if (uniqueDays.length === 0) return 0;

  const today = toDateOnly(new Date());
  const latest = toDateOnly(new Date(uniqueDays[0]));

  let index = 0;
  if (!isSameDate(latest, today)) {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (!isSameDate(latest, yesterday)) return 0;
  }

  let streak = 0;
  let cursor = latest;

  while (index < uniqueDays.length) {
    const current = toDateOnly(new Date(uniqueDays[index]));
    if (!isSameDate(current, cursor)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    index += 1;
  }

  return streak;
}

function isSameDate(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function toDateOnly(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function renderList() {
  if (records.length === 0) {
    recordsList.innerHTML = "<li>まだ記録がありません。</li>";
    return;
  }

  recordsList.innerHTML = "";

  for (const item of records) {
    const li = document.createElement("li");
    li.className = "record-item";
    li.innerHTML = `
      <div class="record-top">
        <span class="record-title">${escapeHtml(item.subject)}</span>
        <span>${item.minutes} 分</span>
      </div>
      <div class="record-meta">${item.date}</div>
      ${item.memo ? `<div>${escapeHtml(item.memo)}</div>` : ""}
      <div class="record-actions">
        <button data-id="${item.id}" type="button">削除</button>
      </div>
    `;
    recordsList.appendChild(li);
  }

  for (const button of recordsList.querySelectorAll("button[data-id]")) {
    button.addEventListener("click", () => {
      const id = button.getAttribute("data-id");
      records = records.filter((item) => item.id !== id);
      saveRecords(records);
      render();
    });
  }
}

function renderResourceProgress() {
  const minutesByResource = calculateResourceMinutes(records);

  for (const resource of RESOURCE_CONFIG) {
    const minutes = minutesByResource[resource.key] ?? 0;
    const ratio = Math.min(minutes / resource.targetMinutes, 1);
    const percent = Math.round(ratio * 100);

    const labelEl = document.getElementById(`progress-label-${resource.key}`);
    const minutesEl = document.getElementById(`progress-minutes-${resource.key}`);
    const barEl = document.getElementById(`progress-bar-${resource.key}`);

    if (!labelEl || !minutesEl || !barEl) continue;

    labelEl.textContent = `${percent}%`;
    minutesEl.textContent = `${minutes} / ${resource.targetMinutes} 分`;
    barEl.style.width = `${percent}%`;
  }
}

function applyNotifySettingsToUI() {
  reminderTimeInput.value = notifySettings.reminderTime;
  dailyGoalInput.value = String(notifySettings.dailyGoalMinutes);
}

function renderNotificationStatus() {
  if (!("Notification" in window)) {
    notificationStatusEl.textContent = "通知状態: このブラウザは通知に未対応です";
    return;
  }

  const statusMap = {
    granted: "許可済み",
    denied: "ブロック中",
    default: "未設定",
  };
  const permission = Notification.permission;
  notificationStatusEl.textContent = `通知状態: ${statusMap[permission] ?? permission} / 毎日 ${notifySettings.reminderTime}`;
}

function startNotificationTimer() {
  checkReminderNotification();
  setInterval(() => {
    checkReminderNotification();
    checkGoalNotification();
  }, 30000);
}

function checkReminderNotification() {
  if (!canNotify()) return;

  const now = new Date();
  const today = formatDateKey(now);
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  if (notifyState.lastReminderDate === today) return;
  if (hhmm !== notifySettings.reminderTime) return;

  showNotification("学習リマインド", "今日の勉強を始めましょう。記録も忘れずに。");
  notifyState.lastReminderDate = today;
  saveNotifyState(notifyState);
}

function checkGoalNotification() {
  if (!canNotify()) return;

  const today = formatDateKey(new Date());
  if (notifyState.lastGoalDate === today) return;

  const todayMinutes = records
    .filter((item) => item.date === today)
    .reduce((sum, item) => sum + item.minutes, 0);

  if (todayMinutes < notifySettings.dailyGoalMinutes) return;

  showNotification(
    "目標達成おめでとう",
    `本日の学習 ${todayMinutes} 分で目標 ${notifySettings.dailyGoalMinutes} 分を達成しました。`
  );
  notifyState.lastGoalDate = today;
  saveNotifyState(notifyState);
}

function canNotify() {
  return "Notification" in window && Notification.permission === "granted";
}

function showNotification(title, body) {
  try {
    new Notification(title, { body });
  } catch {
    // 権限変更やブラウザ制限時に例外が出ても、アプリ動作は継続する。
  }
}

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Service Worker 登録失敗時もアプリ動作は継続する。
    });
  });
}

function calculateResourceMinutes(list) {
  const result = Object.fromEntries(RESOURCE_CONFIG.map((item) => [item.key, 0]));

  for (const record of list) {
    const content = `${record.subject} ${record.memo}`.toLowerCase();
    const matched = RESOURCE_CONFIG.filter((resource) =>
      resource.keywords.some((keyword) => content.includes(keyword.toLowerCase()))
    );

    if (matched.length === 0) continue;

    // 同じ記録が複数項目に偏らないよう、ヒット項目で分配する。
    const distributedMinutes = Math.round(record.minutes / matched.length);
    for (const resource of matched) {
      result[resource.key] += distributedMinutes;
    }
  }

  return result;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
