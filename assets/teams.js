let teamSection = "available";
let closedTeamsExpanded = false;
let teamFilters = {date: "", level: "", resort: ""};
let teamList = null;
let loadedTeamQuery = null;
let loadedTeamResort = null;
let teamRoomId = null;
let teamRoom = null;
let teamRevision = 0;
let teamReading = false;
let teamWriting = false;
let teamError = "";
let teamDraft = {text: ""};
let teamOrigin = "rooms";
let teamReadAttempt = null;
let teamInfoOpen = false;
let teamChatScroll = null;
let teamInviteToken = null;
let teamBackPage = null;
let teamInfoBackPage = null;
const teamMemberPlural = new Intl.PluralRules("ru");
let teamHintShown = false;
let teamHintTimer;

function dismissTeamHint() {
  clearTimeout(teamHintTimer);
  view.querySelector(".team-create-hint")?.remove();
}

document.addEventListener("pointerdown", event => {
  if (!event.target.closest(".team-create-hint")) dismissTeamHint();
}, {passive: true});

function renderTeamHint(heading) {
  if (teamHintShown || teamSection !== "available") return;
  teamHintShown = true;
  const hint = button("Нажми на +, чтобы создать свою команду.", "team-create-hint", dismissTeamHint);
  hint.setAttribute("aria-label", hint.textContent + " Скрыть подсказку");
  let start;
  hint.addEventListener("pointerdown", event => {
    start = {x: event.clientX, y: event.clientY};
    hint.setPointerCapture(event.pointerId);
    event.stopPropagation();
  });
  hint.addEventListener("pointermove", event => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) dismissTeamHint();
  });
  heading.append(hint);
  teamHintTimer = setTimeout(dismissTeamHint, 6500);
}

function teamRequest(route, params = {}) {
  return withDeadline(null, 8000, signal => requestAPI(route, {...params, signal}));
}

function renderRooms() {
  if (!settings.teams || previewMode) return renderDemoRooms();
  view.querySelector(".meetings-title")?.remove();
  const area = el("section", "team-content");
  area.id = "team-content";
  view.append(area);
  drawTeams();
  void refreshTeams();
}

function clearTeamSelection() {
  teamRoomId = null;
  teamRoom = null;
  teamError = "";
  teamDraft = {text: ""};
  teamOrigin = "rooms";
  teamReadAttempt = null;
  teamInfoOpen = false;
  teamChatScroll = null;
  teamInviteToken = null;
  teamBackPage = null;
  teamInfoBackPage = null;
  teamRevision++;
  teamReading = false;
}

function openTeam(id, origin = "rooms", data, inviteToken = null) {
  dismissTeamHint();
  if (teamRoomId !== id) {
    clearTeamSelection();
    if ((tab === "rooms" && origin === "rooms")
        || (tab === "meetings" && origin === "messages" && meetingSection === "groups")) {
      teamBackPage = captureBackPage();
    }
  }
  teamRoomId = id;
  teamOrigin = origin;
  teamInviteToken = inviteToken;
  if (tab !== "rooms") void openTab("rooms", data);
  else {
    window.scrollTo(0, 0);
    drawTeams();
    void refreshTeams();
  }
}

function openTeamList(section = teamSection) {
  dismissTeamHint();
  const origin = teamOrigin;
  if (section !== teamSection) closedTeamsExpanded = false;
  teamSection = section;
  clearTeamSelection();
  if (origin === "messages") return openTab("meetings", undefined, "groups");
  window.scrollTo(0, 0);
  drawTeams();
  void refreshTeams();
}

function openTeamSearch() {
  if (tab === "rooms" && teamRoomId) clearTeamSelection();
  teamSection = "available";
  window.scrollTo(0, 0);
  return openTab("rooms");
}

function teamSearchQuery() {
  const filters = {...teamFilters, resort: teamSearchResort()};
  return new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
}

async function refreshTeams() {
  if (!$("team-content") || teamWriting) return;
  const revision = ++teamRevision;
  teamReading = true;
  const query = teamSearchQuery();
  const resort = home.profile.resort;
  const route = teamRoomId ? "teams/" + teamRoomId + teamInviteQuery() : "teams?" + query;
  const currentList = loadedTeamQuery === query && loadedTeamResort === resort;
  const previous = teamRoomId ? teamRoom : currentList ? teamList : null;
  try {
    const data = await teamRequest(versionedRoute(route, previous?.version));
    if (revision !== teamRevision || tab !== "rooms") return;
    if (!teamRoomId && (query !== teamSearchQuery() || resort !== home.profile.resort)) return;
    if (data.unchanged && !teamError) {
      if (hasTeamChat(teamRoom) && !teamInfoOpen) updateTeamChat($("team-content"), teamRoom);
      return true;
    }
    if (data.unchanged) {
      teamError = "";
      drawTeams();
      return true;
    }
    const changed = Boolean(teamError) || JSON.stringify(data) !== JSON.stringify(previous);
    teamError = "";
    if (teamRoomId) teamRoom = data;
    else {
      teamList = data;
      loadedTeamQuery = query;
      loadedTeamResort = resort;
    }
    if (changed) drawTeams();
    else if (hasTeamChat(teamRoom) && !teamInfoOpen) updateTeamChat($("team-content"), teamRoom);
    return true;
  } catch (error) {
    if (revision !== teamRevision || tab !== "rooms") return;
    if (teamRoomId && error.status === 404) {
      toast(error.message);
      openTeamList();
      return;
    }
    if (teamError !== error.message) {
      teamError = error.message || "Не удалось обновить команды.";
      drawTeams();
    }
  } finally {
    if (revision === teamRevision) teamReading = false;
  }
}

async function openRiderSearch(event) {
  const control = event.currentTarget;
  control.disabled = true;
  try {
    if (!await refreshTeams() || !control.isConnected || teamList?.has_open_teams !== false) return;
    teamSearchBackPage = captureBackPage();
    await openTab("search");
  } finally {
    control.disabled = false;
  }
}

function teamInviteQuery() {
  return teamInviteToken ? "?invite=" + encodeURIComponent(teamInviteToken) : "";
}

async function openTeamInviteLink(data, token) {
  try {
    const room = await teamRequest("team-invites/" + token);
    openTeam(room.id, "messages", data, token);
  } catch (error) {
    await openTab("meetings", data, "groups");
    toast(error.message || "Не удалось открыть приглашение.");
  }
}

async function teamOperation(id, operation, payload = {}, onSuccess, onError = toast) {
  if (teamWriting) return;
  teamWriting = true;
  teamReading = false;
  teamRevision++;
  try {
    const route = id ? `teams/${id}/${operation}` : "teams";
    const data = await teamRequest(route, {method: "POST",
      headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
    onSuccess?.();
    teamError = "";
    if (tab !== "rooms" || (id && teamRoomId !== id)) return data;
    if (data.left) {
      teamWriting = false;
      openTeamList("mine");
      return data;
    }
    if (operation === "join") {
      home.team_invites = (home.team_invites || []).filter(invite => invite.id !== id);
      messageNoticesRevision++;
      updateMessageBadge();
    }
    teamRoom = data;
    teamRoomId = data.id;
    drawTeams();
    return data;
  } catch (error) {
    if (operation !== "seen") onError(error.message || "Не удалось сохранить изменение.");
  } finally {
    teamWriting = false;
  }
}

let lastTeamPoll = 0;
setInterval(() => {
  const delay = hasTeamChat(teamRoom) && !teamInfoOpen ? 2300 : 4900;
  if (tab === "rooms" && !document.hidden && !sheet.open && !teamReading && Date.now() - lastTeamPoll >= delay) {
    lastTeamPoll = Date.now();
    void refreshTeams();
  }
}, 2500);

function teamDate(value) {
  return formatDate(value).slice(0, 5);
}

function teamSearchResort() {
  const current = home.profile.resort;
  const group = resortGroup(current);
  if (!group || !Object.keys(group.zones).length) return "";
  const selected = teamFilters.resort;
  return resortGroup(selected) === group ? selected : current;
}

function teamLevel(level) {
  return options.level[level] || "Любой уровень";
}

function teamLevelSelect(value, anyLabel) {
  const select = el("select", "");
  select.append(new Option(anyLabel, ""),
    ...Object.entries(options.level).map(([id, label]) => new Option(label, id)));
  select.value = value;
  return select;
}

function drawTeams() {
  const area = $("team-content");
  if (!area) return;
  const room = teamRoom || teamChatPreview();
  const canChat = hasTeamChat(room);
  if (canChat && !teamInfoOpen && area.querySelector(".team-chat")?.dataset.team === teamRoomId) {
    updateTeamChat(area, room);
    return;
  }
  const info = area.querySelector(".team-info");
  if (teamRoom && (teamInfoOpen || !canChat) && info?.dataset.team === teamRoomId) {
    updateTeamInfo(info, teamRoom);
    return;
  }
  if (teamRoomId) {
    area.replaceChildren();
    syncChatViewport();
    return renderTeamDetail(area);
  }

  // Keep the heading attached while the list loads so the tip animates only once.
  let list = area.querySelector(":scope > .team-list-content");
  if (!list) {
    list = el("div", "team-list-content");
    area.replaceChildren(renderTeamHeading(), list);
  }
  syncChatViewport();
  const group = resortGroup(home.profile.resort);
  area.querySelector(".team-destination-name").textContent = group?.name || options.resort[home.profile.resort];
  renderTeamHint(area.firstElementChild);
  list.replaceChildren();
  renderTeamList(list, group);
}

function renderTeamHeading() {
  const heading = el("div", "team-heading");
  const headingText = el("div", "");
  headingText.append(el("h1", "meetings-title", "Поиск команд"));
  const resort = el("p", "team-destination");
  resort.append(icon("pin"), el("span", "team-destination-name"));
  headingText.append(resort);
  heading.append(headingText,
    button("Создать команду", "round-button team-create", showTeamBuilder, "plus"));
  return heading;
}

function renderTeamList(area, group) {
  const tabs = el("div", "filters team-tabs notice-filters");
  for (const [section, label] of [["available", "Поиск"], ["mine", "Мои команды"]]) {
    const control = button(label, "notice-filter", () => openTeamList(section));
    control.setAttribute("aria-pressed", String(teamSection === section));
    tabs.append(control);
  }
  area.append(tabs);
  if (teamSection === "available") {
    const filters = el("div", "team-filters");
    const date = el("select", "");
    date.append(new Option("Все даты", ""));
    if (teamList) {
      teamDates().forEach(({value, label}, index) =>
        date.append(new Option(index < 2 ? label : teamDate(value), value)));
    }
    date.value = teamFilters.date;
    const level = teamLevelSelect(teamFilters.level, "Уровень");
    const controls = [["date", "Дата", date], ["level", "Уровень", level]];
    const zones = Object.entries(group?.zones || {});
    if (zones.length) {
      const zone = el("select", "");
      zone.append(new Option("Все зоны", group.all), ...zones.map(([code, name]) => new Option(name, code)));
      zone.value = teamSearchResort();
      controls.push(["resort", "Зона катания", zone]);
    }
    for (const [key, label, select] of controls) {
      select.setAttribute("aria-label", label);
      const field = el("label", "team-filter");
      field.append(select, icon("chevronNext"));
      field.classList.toggle("active", select.selectedIndex > 0);
      filters.append(field);
      select.onchange = () => {
        field.classList.toggle("active", select.selectedIndex > 0);
        teamFilters[key] = select.value;
        drawTeams();
        void refreshTeams();
      };
    }
    area.append(filters);
  }
  if (teamError) {
    area.append(el("p", "sheet-caption", teamError), button("Повторить", "choice", refreshTeams));
    return;
  }
  if (!teamList || loadedTeamQuery !== teamSearchQuery() || loadedTeamResort !== home.profile.resort) {
    area.append(el("p", "sheet-caption", "Загружаем команды…"));
    return;
  }
  const rooms = teamList[teamSection];
  if (!rooms.length) {
    if (teamSection === "mine") {
      area.append(listEmpty("peak", "У тебя пока нет команд", "Найди компанию на склоне или собери свою.",
        "Найти команду", () => openTeamList("available")));
    } else if (teamList.has_open_teams === false) {
      area.append(listEmpty("peak", "Пока нет открытых команд", "Можно найти компанию среди райдеров.",
        "Поиск райдеров", openRiderSearch));
    } else {
      area.append(el("p", "sheet-caption", "Нет команд по этим фильтрам. Попробуй изменить условия поиска."));
    }
    return;
  }
  const open = room => openTeam(room.id);
  if (teamSection === "available") return renderTeamCards(area, rooms, teamList.first_date, open);

  const active = rooms.filter(room => room.state !== "closed").sort((a, b) => a.date.localeCompare(b.date));
  const closed = rooms.filter(room => room.state === "closed").sort((a, b) => b.date.localeCompare(a.date));
  renderTeamCards(area, active, teamList.first_date, open);
  if (closed.length) {
    const archive = closedGroupList(closed.length, closedTeamsExpanded, expanded => { closedTeamsExpanded = expanded; });
    renderTeamCards(archive, closed, teamList.first_date, open);
    area.append(archive);
  }
}

function renderTeamCards(area, rooms, today, onOpen) {
  const byDay = new Map();
  for (const room of rooms) {
    if (!byDay.has(room.date)) byDay.set(room.date, []);
    byDay.get(room.date).push(room);
  }
  for (const [date, entries] of byDay) {
    const day = new Date(date + "T12:00:00Z");
    const distance = (Date.parse(date) - Date.parse(today)) / 86400000;
    const weekday = day.toLocaleDateString("ru-RU", {timeZone: "UTC", weekday: "long"});
    const relative = ["Сегодня", "Завтра"][distance] || weekday[0].toUpperCase() + weekday.slice(1);
    const heading = el("h2", "list-label", relative);
    heading.append(el("span", "", day.toLocaleDateString("ru-RU", {timeZone: "UTC", day: "numeric", month: "long"})));
    area.append(heading);
    for (const room of entries) {
      const row = onOpen ? button("", "team-room-link", () => onOpen(room)) : el("article", "team-room-link");
      const summary = el("span", "team-summary");
      const copy = el("span", "team-copy");
      const group = resortGroup(room.resort);
      const zone = group?.zones[room.resort] || group?.name || options.resort[room.resort];
      const location = onOpen && teamSection === "mine" ? options.resort[room.resort] : zone;
      copy.append(el("strong", "", room.title), el("span", "", location));
      summary.append(groupAvatar(room), copy);
      if (onOpen) summary.append(icon("chevronNext"));
      const meta = el("span", "team-meta");
      const level = el("span", "team-skill", teamLevel(room.level));
      level.prepend(icon("level"));
      meta.append(level, roomAvailability(room));
      row.append(summary, meta);
      area.append(row);
    }
  }
}

function roomAvailability(room) {
  if (room.state === "closed") return el("span", "team-seats", "Закрыта");
  if (room.state === "chat") return el("span", "team-seats assembled", "Команда собрана");
  if (room.joined) {
    const status = teamSection === "mine" ? "Идёт набор" : "Ты в команде";
    return el("span", "team-seats assembled", `${status} · ${room.size}/${room.capacity}`);
  }
  const seats = el("span", "team-seats");
  const free = room.free_seats ?? room.capacity - room.size - (room.reserved_count || 0);
  const meter = el("span", "seat-meter");
  meter.setAttribute("aria-hidden", "true");
  for (let i = 0; i < room.capacity; i++) {
    const state = i < room.size ? "taken" : i < room.capacity - free ? "pending" : "";
    meter.append(el("i", state));
  }
  const noun = {one: "место", few: "места", many: "мест"}[teamMemberPlural.select(free)];
  const label = free ? `Ещё ${free} ${noun}` : "Мест нет";
  seats.append(meter, el("span", "", label));
  seats.title = `Участников ${room.size} из ${room.capacity} · Свободно ${free}`;
  seats.setAttribute("aria-label", seats.title);
  return seats;
}

async function showTeamBuilder() {
  if (!teamList || teamReading || teamError) {
    const loading = el("p", "sheet-caption", "Проверяем свободные даты…");
    showSheet("Создать команду", loading);
    await refreshTeams();
    if (!loading.isConnected || !sheet.open) return;
    if (!teamList || teamError) {
      loading.textContent = teamError || "Не удалось загрузить даты.";
      $("sheet-body").append(button("Повторить", "choice", () => {
        sheet.close();
        void showTeamBuilder();
      }));
      return;
    }
    sheet.close();
  }
  const profile = home.profile.resort;
  const group = resortGroup(profile);
  const zones = Object.entries(group?.zones || {});
  const dates = teamDates();
  const free = dates.filter(day => !day.busy);
  if (!free.length) {
    showSheet("Создать команду", el("p", "sheet-caption", "Ты уже состоишь в командах на все доступные даты."),
      button("Мои команды", "primary", () => {
        sheet.close();
        openTeamList("mine");
      }));
    return;
  }
  const selected = free.find(day => day.value === teamFilters.date) || free[0];
  const zone = [teamSearchResort(), profile].find(code => group?.zones[code]);
  const draft = {date: selected.value, resort: zones.length ? zone || "" : profile,
    capacity: 4, level: teamFilters.level || null};
  const form = el("form", "team-builder");
  const fields = el("div", "builder-scroll");
  const location = el("p", "builder-place", group?.name || options.resort[profile]);
  location.prepend(icon("pin"));
  fields.append(location);

  const days = el("div", "builder-days");
  for (const day of dates.slice(0, 2)) {
    const choice = button(day.label, "builder-day", () => {
      draft.date = day.value;
      update();
    });
    choice.dataset.date = day.value;
    choice.disabled = day.busy;
    choice.append(el("small", "", day.busy ? "В команде" : day.pretty));
    days.append(choice);
  }
  const more = el("label", "builder-day");
  const caption = el("span", "", "Другая дата");
  const otherDate = el("small", "");
  const calendar = el("select", "");
  calendar.setAttribute("aria-label", "Другая дата катания");
  const blank = new Option("Выбрать дату", "");
  blank.disabled = true;
  calendar.append(blank);
  for (const day of dates.slice(2)) {
    const option = new Option(day.label + ", " + day.pretty + (day.busy ? " · в команде" : ""), day.value);
    option.disabled = day.busy;
    calendar.append(option);
  }
  calendar.disabled = dates.slice(2).every(day => day.busy);
  calendar.onchange = () => {
    draft.date = calendar.value;
    update();
  };
  more.append(caption, otherDate, calendar);
  days.append(more);
  fields.append(days);

  const preferences = el("div", "builder-settings");
  if (zones.length) {
    const select = el("select", "");
    const placeholder = new Option("Выбрать", "");
    placeholder.disabled = true;
    select.append(placeholder, ...zones.map(([id, label]) => new Option(label, id)));
    select.value = draft.resort;
    select.onchange = () => {
      draft.resort = select.value;
      update();
    };
    preferences.append(builderSetting("Зона катания", "peak", select));
  }
  const level = teamLevelSelect(draft.level || "", "Любой");
  level.onchange = () => {
    draft.level = level.value || null;
    update();
  };
  preferences.append(builderSetting("Уровень", "level", level));
  fields.append(preferences);

  const sizes = el("div", "builder-sizes");
  sizes.setAttribute("role", "group");
  sizes.setAttribute("aria-label", "Размер команды вместе с тобой");
  for (let count = 2; count <= 6; count++) {
    sizes.append(button(String(count), "builder-size", () => {
      draft.capacity = count;
      update();
    }));
  }
  const heading = el("div", "builder-heading", "Участники");
  heading.append(el("small", "", "Включая тебя"));
  const name = el("input", "builder-name");
  name.maxLength = 48;
  name.enterKeyHint = "done";
  name.setAttribute("aria-label", "Название команды");
  name.placeholder = "Катаемся вместе";
  name.oninput = () => { error.textContent = ""; };
  const title = el("label", "builder-heading", "Название");
  title.htmlFor = name.id = "team-name";
  title.append(el("small", "", "Необязательно"));
  fields.append(heading, sizes, title, name);

  const error = el("p", "builder-error");
  error.setAttribute("role", "alert");
  const create = el("button", "primary", "Создать команду");
  create.type = "submit";
  function update() {
    error.textContent = "";
    for (const choice of days.querySelectorAll("button")) {
      choice.setAttribute("aria-pressed", String(choice.dataset.date === draft.date));
    }
    const other = dates.slice(2).find(day => day.value === draft.date);
    more.classList.toggle("selected", Boolean(other));
    calendar.value = other?.value || "";
    caption.textContent = other?.label || "Другая дата";
    otherDate.textContent = other?.pretty || "";
    if (!other) otherDate.append(icon("date"));
    for (const choice of sizes.children) {
      choice.setAttribute("aria-pressed", String(Number(choice.textContent) === draft.capacity));
    }
    create.disabled = !draft.resort;
    create.textContent = draft.resort ? "Создать команду" : "Выбери зону катания";
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (create.disabled || teamWriting) return;
    name.blur();
    error.textContent = "";
    create.disabled = true;
    fields.inert = true;
    create.textContent = "Создаём…";
    try {
      await teamOperation(null, null, {...draft, title: name.value.trim()}, () => {
        if (form.isConnected && sheet.open) sheet.close();
      }, message => { error.textContent = message; });
    } finally {
      fields.inert = false;
      create.disabled = false;
      create.textContent = "Создать команду";
    }
  };
  form.append(fields, error, create);
  update();
  showSheet("Создать команду", form);
}

function builderSetting(label, symbol, select) {
  const row = el("label", "builder-setting");
  select.setAttribute("aria-label", label);
  row.append(icon(symbol), el("span", "", label), select, icon("chevronNext"));
  return row;
}

function teamDates() {
  const dates = [];
  const busy = new Set(teamList.mine.filter(room => room.state !== "closed").map(room => room.date));
  const day = new Date(teamList.first_date + "T12:00:00Z");
  while (day.toISOString().slice(0, 10) <= teamList.last_date) {
    const value = day.toISOString().slice(0, 10);
    const label = ["Сегодня", "Завтра"][dates.length] || day.toLocaleDateString("ru-RU", {weekday: "long", timeZone: "UTC"});
    const pretty = day.toLocaleDateString("ru-RU", {day: "numeric", month: "short", timeZone: "UTC"});
    dates.push({value, label, pretty, busy: busy.has(value)});
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

function hasTeamChat(room) {
  return Boolean(room?.joined && room.state !== "closed");
}

function teamChatPreview() {
  if (!teamRoomId || teamInviteToken) return null;
  return home.group_dialogs?.find(room => room.id === teamRoomId)
    || teamList?.mine.find(room => room.id === teamRoomId);
}

function showTeamInfo(open) {
  if (open) {
    teamChatScroll = view.querySelector(".team-chat-log").scrollTop;
    teamInfoBackPage = captureBackPage();
  } else {
    teamInfoBackPage = null;
  }
  teamInfoOpen = open;
  drawTeams();
  if (open) window.scrollTo(0, 0);
  if (!open) teamChatScroll = null;
}

function renderTeamDetail(area) {
  const backLabel = teamOrigin === "messages" ? "К сообщениям" : "К командам";
  const back = () => openTeamList();
  const room = teamRoom || teamChatPreview();
  const infoHeader = () => chatHeader({title: "О команде", backLabel: "К переписке",
    backPage: teamInfoBackPage, back: () => showTeamInfo(false)});
  if (!teamRoom && (teamInfoOpen || !hasTeamChat(room))) {
    area.append(teamInfoOpen ? infoHeader() : chatHeader({title: "Команда", backLabel, back, backPage: teamBackPage}));
    area.append(el("p", "sheet-caption", teamError || "Загружаем комнату…"));
    if (teamError) area.append(button("Повторить", "choice", refreshTeams));
    return;
  }
  if (teamInfoOpen || !hasTeamChat(room)) {
    const header = hasTeamChat(room)
      ? infoHeader()
      : chatHeader({title: "О команде", backLabel, back, backPage: teamBackPage});
    const info = el("section", "team-info");
    info.dataset.team = room.id;
    area.append(header, info);
    updateTeamInfo(info, room);
    return;
  }
  const subtitle = teamChatSubtitle(room);
  area.append(chatHeader({title: room.title, subtitle, avatar: groupAvatar(room), backLabel, back, backPage: teamBackPage,
    openLabel: "Открыть информацию о команде · " + room.title, open: () => showTeamInfo(true)}));
  const chat = el("section", "team-chat");
  chat.dataset.team = room.id;
  const status = el("p", "sheet-caption team-chat-status");
  status.hidden = true;
  const finish = button("Завершить набор", "team-finish", () => {
    if (teamRoom?.id === room.id) finishTeamRecruiting(teamRoom);
  });
  finish.prepend(icon("check"));
  finish.hidden = true;
  const log = chatLog("Сообщения команды");
  const isCurrent = () => tab === "rooms" && teamRoomId === room.id;
  const outbox = chatOutbox(`teams/${room.id}/message`);
  chat.append(status, finish, el("div", "team-tip-area"), log,
    messageComposer("Сообщение команде", teamDraft, outbox, {
      ready: () => teamRoom?.id === room.id && hasTeamChat(teamRoom),
      apply(data) {
        if (!isCurrent() || teamWriting) return;
        teamRoom = data.message
          ? {...teamRoom, version: null,
            readableThrough: teamRoom.readableThrough ?? teamRoom.messages.at(-1)?.id ?? 0,
            messages: appendConfirmedMessage(teamRoom.messages, data.message)}
          : data;
        teamError = "";
        teamRevision++;
        teamReading = false;
      },
      redraw() {
        if (isCurrent()) drawTeams();
      },
    }));
  area.append(chat);
  syncChatViewport();
  updateTeamChat(area, room);
}

function teamChatSubtitle(room) {
  if (room.state === "open") {
    const status = room.reserved_count ? `Ждём ответа (${room.reserved_count})` : "Идёт набор";
    return `${room.size} из ${room.capacity} · ${status}`;
  }
  const noun = teamMemberPlural.select(room.size);
  return room.size + " " + ({one: "участник", few: "участника", many: "участников"}[noun] || "участника")
    + " · Набор завершён";
}

function updateTeamInfo(info, room) {
  const reserved = room.reserved_places || [];
  const signature = JSON.stringify([room.title, room.date, room.resort, room.level, room.capacity,
    room.state, room.members, room.size, room.can_join, room.invited, room.can_invite,
    room.reserved_count, room.reserved_for_you, reserved]);
  if (info.dataset.signature === signature) return;
  info.dataset.signature = signature;
  const overview = el("div", "team-overview");
  const group = resortGroup(room.resort);
  overview.dataset.resort = group?.all || "";
  const state = el("span", "team-state", {open: "Идёт набор", chat: "Набор завершён", closed: "Команда закрыта"}[room.state]);
  state.dataset.state = room.state;
  const location = el("p", "team-location", options.resort[room.resort] || group?.name);
  location.prepend(icon("pin"));
  const details = el("div", "team-trip-details");
  const date = new Date(room.date + "T12:00:00Z");
  const day = el("span", "", date.toLocaleDateString("ru-RU", {timeZone: "UTC", day: "numeric", month: "long"}));
  day.prepend(icon("date"));
  const skill = el("span", "", room.level ? teamLevel(room.level) + " уровень" : teamLevel(room.level));
  skill.prepend(icon("level"));
  details.append(day, skill);
  overview.append(state, el("h2", "team-room-title", room.title), location, details);
  const members = el("section", "team-roster");
  const rosterHeading = el("div", "team-roster-heading");
  const rosterTitle = el("h3", "sheet-section-title", "Участники");
  rosterTitle.append(el("span", "", `${room.size} из ${room.capacity}`));
  rosterHeading.append(rosterTitle);
  if (room.can_invite) {
    rosterHeading.append(button("Пригласить участников", "round-button team-invite-button",
      () => showTeamInviteOptions(room), "plus"));
  }
  members.append(rosterHeading);
  for (const member of room.members) {
    const name = el("span", "member-name", member.name);
    const item = button("", "team-member", () => {
      if (member.self) showRiderSheet(home.profile, true);
      else void showTeamMember(room, member);
    });
    item.append(portrait(member.self ? home.profile : {...member, invite_token: teamInviteToken}, true), name);
    if (member.self) name.append(el("small", "", " · Ты"));
    if (member.host) item.append(el("small", "member-host", "Создатель"));
    item.setAttribute("aria-label", "Анкета · " + member.name);
    item.append(icon("chevronNext"));
    members.append(item);
  }
  for (const place of reserved) {
    const row = el("div", "team-member team-reserved");
    const pending = el("span", "member-pending");
    pending.append(icon("clock"));
    const label = el("span", "member-name", place.name);
    label.append(el("small", "", "Запрос отправлен"));
    row.append(pending, label);
    if (place.can_cancel) {
      row.append(button("Отменить запрос · " + place.name, "round-button team-release",
        () => confirmReleaseTeamPlace(room, place), "pass"));
    }
    members.append(row);
  }
  if (!room.joined && room.reserved_count && !room.reserved_for_you) {
    members.append(el("p", "sheet-caption team-reservation-caption", "Запросов без ответа · " + room.reserved_count));
  }
  info.replaceChildren(overview, members);
  if (room.state === "closed") return;
  const actions = el("section", "team-room-actions");
  if (room.host && room.state === "open") {
    const start = button("Завершить набор", "primary", () => finishTeamRecruiting(room));
    start.disabled = room.size < 2;
    actions.append(start, button("Отменить комнату", "choice team-danger", () => confirmTeamExit(room, "cancel")));
  } else if (room.joined) {
    actions.append(button("Выйти из команды", "choice team-danger", () => confirmTeamExit(room, "leave")));
  } else {
    const join = button("Присоединиться", "primary", () => teamOperation(room.id, "join", {invite: teamInviteToken}));
    join.disabled = !room.can_join;
    if (room.invited) actions.append(el("p", "sheet-caption team-reserved-for-you", "Тебе отправили запрос на вступление."));
    actions.append(join);
    if (!room.can_join) {
      const reason = room.level && room.level !== home.profile.level
        ? "Для этой команды выбран другой уровень." : room.free_seats === 0 && !room.reserved_for_you
          ? "Свободных мест сейчас нет." : "На эту дату ты уже в команде.";
      actions.append(el("p", "sheet-caption", reason));
    }
    if (room.invited) actions.append(button("Отклонить приглашение", "choice", () => declineTeamInvitation(room)));
    else actions.append(el("p", "sheet-caption", "Вступи в команду, чтобы открыть чат."));
  }
  info.append(actions);
}

function showTeamInviteOptions(room) {
  const friends = button("Выбрать из друзей", "sheet-action", () => showTeamInviteFriends(room));
  const share = button("Поделиться ссылкой в Telegram", "sheet-action", async () => {
    share.disabled = true;
    try {
      const {link, title} = await teamRequest(`teams/${room.id}/invite-link`, messageRequest({}));
      if (share.isConnected) openTelegramShare(link, `Присоединяйся к команде «${title}» в Stoker!`);
    } catch (error) {
      toast(error.message || "Не удалось создать ссылку.");
    } finally {
      share.disabled = false;
    }
  });
  showSheet("Пригласить в команду", friends, share);
}

function showTeamInviteFriends(room) {
  const members = new Set([...room.members, ...(room.reserved_places || [])].map(member => member.public_id));
  const eligible = (home.friends || []).filter(person => !members.has(person.public_id)
    && (!room.level || room.level === person.level));
  const back = button("← Назад", "text-button picker-back", backSheet);
  const list = el("div", "friends-list");
  for (const person of eligible) {
    const row = button("", "friend-row", async () => {
      row.disabled = true;
      try {
        const {sent} = await teamRequest(`teams/${room.id}/invite-friend`, messageRequest({target: person.public_id}));
        const status = sent ? "Запрос отправлен" : "Запрос уже отправлялся";
        label.replaceChildren(el("strong", "", person.name), el("span", "", status));
        row.setAttribute("aria-label", status + " · " + person.name);
        if (teamRoomId === room.id) void refreshTeams();
      } catch (error) {
        row.disabled = false;
        toast(error.message || "Не удалось отправить приглашение.");
      }
    });
    const label = el("span", "meeting-text");
    label.append(el("strong", "", person.name));
    row.setAttribute("aria-label", "Пригласить · " + person.name);
    row.append(portrait(person, true), label, icon("plus"));
    list.append(row);
  }
  if (!eligible.length) list.append(el("p", "sheet-caption", "Среди друзей пока нет подходящих участников."));
  showSheet("Пригласить друга", back, list);
}

function confirmReleaseTeamPlace(room, place) {
  showSheet("Отменить запрос?", el("p", "sheet-caption", "После отмены место снова станет доступно."),
    button("Отменить запрос", "sheet-action danger", () =>
      teamOperation(room.id, "cancel-invite", {target: place.public_id}, () => sheet.close())));
}

function finishTeamRecruiting(room) {
  const warning = room.reserved_count ? " Запросы без ответа будут отменены." : "";
  showSheet("Завершить набор?", el("p", "sheet-caption",
    "Новые участники больше не смогут вступить. Все в команде получат уведомление." + warning),
    button("Завершить набор", "primary", () =>
      teamOperation(room.id, "start", {release_reservations: Boolean(room.reserved_count)}, () => sheet.close())));
}

async function declineTeamInvitation(room) {
  try {
    await teamRequest(`teams/${room.id}/decline-invite`, messageRequest({}));
    home.team_invites = (home.team_invites || []).filter(invite => invite.id !== room.id);
    messageNoticesRevision++;
    openTeamList();
  } catch (error) {
    toast(error.message || "Не удалось отклонить приглашение.");
  }
}

async function showTeamMember(room, member) {
  const pending = el("p", "sheet-caption", "Загружаем анкету…");
  showSheet("Профиль участника", pending);
  try {
    const person = await teamRequest(`teams/${room.id}/riders/${member.public_id}` + teamInviteQuery());
    if (!pending.isConnected || !sheet.open || teamRoomId !== room.id) return;
    showRiderSheet({...person, invite_token: teamInviteToken});
  } catch (error) {
    if (pending.isConnected && sheet.open) pending.textContent = error.message || "Не удалось открыть анкету.";
  }
}

function confirmTeamExit(room, operation) {
  const label = operation === "cancel" ? "Отменить комнату" : "Выйти из команды";
  showSheet(label + "?", button(label, "sheet-action danger", () =>
    teamOperation(room.id, operation, {}, () => sheet.close())));
}

function updateTeamChat(area, room) {
  const chat = area.querySelector(".team-chat");
  chat.classList.toggle("recruiting", room.state === "open");
  const subtitle = area.querySelector(".conversation-subtitle");
  const label = teamChatSubtitle(room);
  if (subtitle.textContent !== label) subtitle.textContent = label;
  const status = area.querySelector(".team-chat-status");
  const ready = Boolean(teamRoom);
  chat.querySelector(".team-finish").hidden = !(ready && room.host && room.state === "open" && room.size >= 2);
  status.textContent = teamError || (ready ? "" : "Загружаем чат…");
  status.hidden = !status.textContent;
  updateComposerSend(chat.querySelector("form"), ready);
  if (!ready) return;
  const tip = area.querySelector(".team-tip-area");
  if (room.travel_tip && !tip.childElementCount) {
    const box = el("aside", "team-travel-tip");
    const close = button("Скрыть подсказку", "round-button", () => teamOperation(room.id, "hide_tip"), "pass");
    box.append(icon("pin"), el("p", "", "Едете из одного района? Можно разделить стоимость такси или поехать на одной машине."), close);
    tip.append(box);
  } else if (!room.travel_tip) tip.replaceChildren();

  const log = area.querySelector(".team-chat-log");
  renderChatMessages(log, room.messages, "Договоритесь, где и во сколько встретитесь.",
    {scrollPosition: teamChatScroll, outbox: chatOutbox(`teams/${room.id}/message`),
      members: room.members, openSender: member => showTeamMember(room, member)});
  markTeamRead(room);
}

function markTeamRead(room) {
  if (!chatIsVisible() || teamInfoOpen) return;
  const through = room.readableThrough ?? room.messages.at(-1)?.id ?? 0;
  const joinsThrough = room.last_join_id || 0;
  if ((through > (room.read_through || 0) || joinsThrough > (room.join_read_through || 0)
      || (room.state === "chat" && !room.seen_chat))
      && !teamReadAttempt) {
    const attempt = {room: room.id};
    teamReadAttempt = attempt;
    void teamRequest(`teams/${room.id}/seen?compact=1`, messageRequest({through, joins_through: joinsThrough})).then(data => {
      if (teamRoom?.id !== attempt.room) return;
      messageNoticesRevision++;
      teamRoom.read_through = Math.max(teamRoom.read_through || 0, data.read_through || 0);
      teamRoom.join_read_through = Math.max(teamRoom.join_read_through || 0, data.join_read_through || 0);
      teamRoom.seen_chat ||= data.seen_chat;
      home.team_notices = (home.team_notices || []).filter(notice => notice.id !== room.id
        || (notice.kind === "join" ? notice.event_id > teamRoom.join_read_through : !data.seen_chat));
      const dialog = home.group_dialogs?.find(item => item.id === room.id);
      if (dialog && dialog.last_message_id <= data.read_through) {
        dialog.unread = false;
        dialog.unread_count = 0;
      }
      updateMessageBadge();
    }).catch(() => {}).finally(() => {
      if (teamReadAttempt === attempt) teamReadAttempt = null;
    });
  }
}
