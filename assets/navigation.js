let backSwipe = null;
let backSwipeSettling = false;
const reduceNavigationMotion = matchMedia("(prefers-reduced-motion: reduce)");
const backButtonPages = new WeakMap();

function cloneBackContent(source) {
  const content = source.cloneNode(true);
  content.removeAttribute("id");
  content.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  for (const video of content.querySelectorAll("video")) {
    video.removeAttribute("autoplay");
    video.removeAttribute("src");
    video.replaceChildren();
  }
  return content;
}

function captureBackPage(source = $("view")) {
  const content = cloneBackContent(source);
  content.classList.add("back-swipe-page");
  if (source.id === "view") content.classList.add("back-swipe-view");
  const bounds = source.getBoundingClientRect();
  const log = source.querySelector(".team-chat-log");
  if (log) {
    content.classList.add("back-swipe-chat");
    content.style.height = bounds.height + "px";
    content.style.paddingBottom = getComputedStyle(source).paddingBottom;
  }
  const top = bounds.top - document.querySelector(".topbar").getBoundingClientRect().bottom;
  return {content, top, scroll: window.scrollY, chatScroll: log?.scrollTop};
}

function swipeBackButton(control, previous) {
  control.setAttribute("data-swipe-back", "");
  backButtonPages.set(control, previous);
  return control;
}

function backSwipeTarget() {
  if (photoViewer.open) {
    const session = photoSession;
    if (photoScale > 1) return null;
    return {surface: photoViewer, back: () => photoViewer.close(),
      current: () => photoViewer.open && photoSession === session && photoScale === 1};
  }
  if (sheet.open) {
    const body = $("sheet-body");
    const content = body.firstElementChild;
    const back = sheet.querySelector(".picker-back");
    const sheetPage = sheetPages.at(-1);
    return {surface: sheetPage ? body : sheet, sheetPage, back: back ? () => back.click() : backSheet,
      current: () => sheet.open && !photoViewer.open && body.firstElementChild === content};
  }
  if (!$("registration").hidden && step > 0 && !submitting) {
    const currentStep = step;
    return {surface: $("registration"), back: goBack, previous: registrationBackPages[step],
      current: () => !$("registration").hidden && step === currentStep && !submitting && !sheet.open};
  }
  if ($("home").hidden) return null;
  const control = view.querySelector("[data-swipe-back]");
  const current = anchor => !$("home").hidden && !sheet.open && !photoViewer.open && anchor.isConnected;
  if (control) {
    return {surface: view, back: () => control.click(), previous: backButtonPages.get(control),
      current: () => current(control)};
  }
  if (tab === "profile" || (tab === "rooms" && !teamRoomId)) {
    const anchor = view.firstElementChild;
    return {surface: view, back: () => openTab("dashboard"), previous: dashboardBackPage,
      current: () => Boolean(anchor && current(anchor))};
  }
  return null;
}

function prepareBackSwipe(gesture) {
  const {surface, previous, sheetPage} = gesture;
  const box = surface.getBoundingClientRect();
  surface.setAttribute("data-back-swiping", "");
  if (surface === sheet || surface === photoViewer) return;
  const underlay = el("div", "back-swipe-underlay");
  const page = previous?.content.cloneNode(true) || el("div", "back-swipe-page");
  const shade = el("div", "back-swipe-shade");
  underlay.inert = true;
  underlay.setAttribute("aria-hidden", "true");
  if (sheetPage) {
    const sheetBox = sheet.getBoundingClientRect();
    underlay.classList.add("back-swipe-sheet");
    Object.assign(underlay.style, {top: (box.top - sheetBox.top + sheet.scrollTop - sheet.clientTop) + "px",
      left: (box.left - sheetBox.left - sheet.clientLeft) + "px", width: box.width + "px", height: box.height + "px"});
    page.style.top = (sheet.scrollTop - sheetPage.scroll) + "px";
    page.append(...sheetPage.children.map(cloneBackContent));
  } else {
    const headerBottom = document.querySelector(".topbar").getBoundingClientRect().bottom;
    const top = Math.max(box.top, headerBottom);
    const viewport = window.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    Object.assign(underlay.style, {top: top + "px", left: box.left + "px", width: box.width + "px",
      height: Math.max(0, bottom - top) + "px"});
    page.style.top = (headerBottom - top + (previous?.top || 0)) + "px";
    surface.style.setProperty("--back-swipe-height", Math.max(0, bottom - box.top) + "px");
  }
  underlay.append(page, shade);
  surface.before(underlay);
  const log = page.querySelector(".team-chat-log");
  if (log) log.scrollTop = previous.chatScroll;
  Object.assign(gesture, {underlay, page, shade});
}

function backSwipeLayers(gesture, x) {
  const remaining = 1 - x / gesture.width;
  const layers = [[gesture.surface, {transform: `translate3d(${x}px,0,0)`}]];
  if (gesture.underlay) {
    layers.push([gesture.page, {transform: `translate3d(${-28 * remaining}%,0,0)`}],
      [gesture.shade, {opacity: .32 * remaining}]);
  }
  return layers;
}

async function finishBackSwipe(gesture, back = false) {
  if (!gesture.locked) return;
  const {surface, previous} = gesture;
  backSwipeSettling = true;
  try {
    if (!reduceNavigationMotion.matches && gesture.current()) {
      const end = back ? gesture.width : 0;
      const frames = backSwipeLayers(gesture, end);
      const timing = {duration: back ? 250 : 300, easing: "cubic-bezier(.22,.75,.22,1)", fill: "forwards"};
      const animations = backSwipeLayers(gesture, gesture.offset).map(([node, from], index) =>
        node.animate([from, frames[index][1]], timing));
      await Promise.allSettled(animations.map(animation => animation.finished));
      animations.forEach(animation => animation.cancel());
    }
  } finally {
    gesture.underlay?.remove();
    surface.removeAttribute("data-back-swiping");
    surface.style.removeProperty("transform");
    surface.style.removeProperty("--back-swipe-height");
    backSwipeSettling = false;
  }
  if (back && gesture.current()) {
    gesture.back();
    if (previous) window.scrollTo(0, previous.scroll);
  }
}

function takeBackSwipe() {
  const gesture = backSwipe;
  backSwipe = null;
  document.removeEventListener("touchmove", trackBackSwipe);
  return gesture;
}

function trackBackSwipe(event) {
  const gesture = backSwipe;
  const touch = event.touches[0];
  if (event.touches.length !== 1 || touch.identifier !== gesture.id || !gesture.current()) {
    void finishBackSwipe(takeBackSwipe());
    return;
  }
  const dx = touch.clientX - gesture.x;
  const dy = Math.abs(touch.clientY - gesture.y);
  if (!gesture.locked) {
    if (dx < -10 || (dy > 12 && dy >= dx)) {
      takeBackSwipe();
      return;
    }
    if (dx < 10 || dx < dy * 1.4) return;
    gesture.locked = true;
    if (!reduceNavigationMotion.matches) prepareBackSwipe(gesture);
  }
  if (event.cancelable) event.preventDefault();
  const elapsed = event.timeStamp - gesture.time;
  if (elapsed > 0) gesture.velocity = (touch.clientX - gesture.sample) / elapsed;
  gesture.sample = touch.clientX;
  gesture.time = event.timeStamp;
  gesture.offset = Math.max(0, Math.min(gesture.width, dx));
  if (!reduceNavigationMotion.matches) {
    for (const [node, frame] of backSwipeLayers(gesture, gesture.offset)) Object.assign(node.style, frame);
  }
}

document.addEventListener("touchstart", event => {
  const interrupted = takeBackSwipe();
  if (interrupted?.locked) void finishBackSwipe(interrupted);
  const field = event.target.closest?.("input, textarea, select, video");
  if (backSwipeSettling || event.touches.length !== 1
      || (field && (field === document.activeElement || field.matches("select, video, input[type=range]")))) return;
  const target = backSwipeTarget();
  if (!target || !target.current()) return;
  const touch = event.touches[0];
  backSwipe = {...target, id: touch.identifier, x: touch.clientX, y: touch.clientY,
    width: target.surface.clientWidth, sample: touch.clientX, time: event.timeStamp,
    velocity: 0, offset: 0, locked: false};
  document.addEventListener("touchmove", trackBackSwipe, {passive: false});
}, {passive: true});

document.addEventListener("touchend", event => {
  const gesture = takeBackSwipe();
  if (!gesture?.locked) return;
  if (event.cancelable) event.preventDefault();
  const distance = Math.min(128, gesture.width * .32);
  const flick = gesture.offset >= 48 && gesture.velocity > .48 && event.timeStamp - gesture.time < 85;
  void finishBackSwipe(gesture, gesture.offset >= distance || flick);
}, {passive: false});

document.addEventListener("touchcancel", () => {
  const gesture = takeBackSwipe();
  if (gesture) void finishBackSwipe(gesture);
}, {passive: true});
