const photoViewer = $("photo-viewer");
const photoStage = $("photo-stage");
const photoFull = $("photo-full");
let photoSession = null;
let photoScale = 1;
let photoX = 0;
let photoY = 0;
let lastPhotoTap = 0;
const photoPointers = new Map();
let photoGesture = null;

function clampPhoto() {
  const width = photoStage.clientWidth;
  const height = photoStage.clientHeight;
  if (!photoFull.naturalWidth || !photoFull.naturalHeight) return;
  const fit = Math.min(width / photoFull.naturalWidth, height / photoFull.naturalHeight);
  const limitX = Math.max(0, (photoFull.naturalWidth * fit * photoScale - width) / 2);
  const limitY = Math.max(0, (photoFull.naturalHeight * fit * photoScale - height) / 2);
  photoX = Math.min(limitX, Math.max(-limitX, photoX));
  photoY = Math.min(limitY, Math.max(-limitY, photoY));
}

function drawPhoto() {
  clampPhoto();
  photoFull.style.transform = `translate(${photoX}px, ${photoY}px) scale(${photoScale})`;
  if (photoScale > 1.25) void loadPhotoDetail();
}

function photoPoint(event) {
  const bounds = photoStage.getBoundingClientRect();
  return {x: event.clientX - bounds.left - bounds.width / 2,
          y: event.clientY - bounds.top - bounds.height / 2};
}

function gestureGeometry() {
  const [first, second] = photoPointers.values();
  return second ? {x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
                   distance: Math.hypot(first.x - second.x, first.y - second.y)}
                : first ? {...first, distance: 0} : null;
}

function beginPhotoGesture() {
  const geometry = gestureGeometry();
  photoGesture = geometry && {...geometry, scale: photoScale, panX: photoX, panY: photoY,
    started: performance.now(), moved: false, multiple: photoPointers.size > 1};
}

function zoomPhoto(scale, point) {
  const next = Math.max(1, Math.min(4, scale));
  const factor = next / photoScale;
  photoX = point.x - (point.x - photoX) * factor;
  photoY = point.y - (point.y - photoY) * factor;
  photoScale = next;
  drawPhoto();
}

async function loadPhotoDetail() {
  const session = photoSession;
  if (!session || session.detailRequested || previewMode) return;
  session.detailRequested = true;
  const person = session.person;
  const query = new URLSearchParams({size: "detail", version: person.media_version || ""});
  try {
    const blob = await withDeadline(session.controller.signal, 30000, async signal => {
      const url = apiUrl("media/" + person.public_id + "?" + query);
      const response = await fetch(url, {
        signal, headers: apiHeaders(url, {Authorization: "tma " + initData}), cache: "no-store"
      });
      if (!response.ok) throw new Error("Фото недоступно");
      return response.blob();
    });
    if (photoSession !== session || session.controller.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    // Keep the displayed image until the detailed version has decoded.
    const detailed = new Image();
    detailed.src = url;
    try { await detailed.decode(); }
    catch { URL.revokeObjectURL(url); return; }
    if (photoSession !== session) { URL.revokeObjectURL(url); return; }
    session.detailUrl = url;
    photoFull.src = url;
  } catch { /* The optimized picture remains visible and can still be zoomed. */ }
}

function showPhoto(person, displayedUrl) {
  if (photoViewer.open || !displayedUrl) return;
  photoSession = {person, controller: new AbortController(), detailRequested: false, detailUrl: null};
  photoScale = 1;
  photoX = photoY = 0;
  lastPhotoTap = 0;
  photoPointers.clear();
  photoGesture = null;
  photoFull.alt = person.name;
  photoFull.src = displayedUrl;
  photoFull.style.transform = "";
  photoViewer.showModal();
  telegram?.BackButton?.show();
  const session = photoSession;
  // The card may still be showing its small preview.
  loadAsset(person).then(url => {
    if (photoSession === session && url && !session.detailUrl) photoFull.src = url;
  }).catch(() => {});
}

photoFull.addEventListener("load", drawPhoto);
$("photo-close").onclick = () => photoViewer.close();
photoViewer.addEventListener("close", () => {
  photoSession?.controller.abort();
  if (photoSession?.detailUrl) URL.revokeObjectURL(photoSession.detailUrl);
  photoSession = null;
  photoFull.removeAttribute("src");
  photoPointers.clear();
  photoGesture = null;
  telegram?.BackButton?.hide();
});

photoStage.addEventListener("pointerdown", event => {
  if (event.button !== 0 || photoPointers.size >= 2) return;
  photoStage.setPointerCapture(event.pointerId);
  photoPointers.set(event.pointerId, photoPoint(event));
  beginPhotoGesture();
});

photoStage.addEventListener("pointermove", event => {
  if (!photoPointers.has(event.pointerId) || !photoGesture) return;
  photoPointers.set(event.pointerId, photoPoint(event));
  const current = gestureGeometry();
  const start = photoGesture;
  if (Math.hypot(current.x - start.x, current.y - start.y) > 8 || photoPointers.size > 1) start.moved = true;
  if (photoPointers.size === 2 && start.distance > 0) {
    photoScale = Math.max(1, Math.min(4, start.scale * current.distance / start.distance));
    const factor = photoScale / start.scale;
    photoX = current.x - (start.x - start.panX) * factor;
    photoY = current.y - (start.y - start.panY) * factor;
  } else if (photoScale > 1) {
    photoX = start.panX + current.x - start.x;
    photoY = start.panY + current.y - start.y;
  }
  drawPhoto();
});

function endPhotoPointer(event) {
  if (!photoPointers.has(event.pointerId)) return;
  const tap = event.type === "pointerup" && photoGesture && !photoGesture.moved
    && !photoGesture.multiple && photoPointers.size === 1 && performance.now() - photoGesture.started < 300;
  const point = photoPoint(event);
  photoPointers.delete(event.pointerId);
  if (photoPointers.size) {
    beginPhotoGesture();
    photoGesture.multiple = true;
  } else {
    photoGesture = null;
    if (tap) {
      const now = performance.now();
      if (lastPhotoTap && now - lastPhotoTap < 320) {
        zoomPhoto(photoScale > 1 ? 1 : 2.5, point);
        lastPhotoTap = 0;
      } else lastPhotoTap = now;
    } else lastPhotoTap = 0;
  }
}

photoStage.addEventListener("pointerup", endPhotoPointer);
photoStage.addEventListener("pointercancel", endPhotoPointer);
photoStage.addEventListener("lostpointercapture", endPhotoPointer);
photoStage.addEventListener("wheel", event => {
  event.preventDefault();
  zoomPhoto(photoScale * Math.exp(-event.deltaY * .002), photoPoint(event));
}, {passive: false});
window.addEventListener("resize", () => { if (photoViewer.open) drawPhoto(); });

// Prevent the WebView itself from zooming; the photo viewer implements its own zoom.
for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(name, event => event.preventDefault(), {passive: false});
}
document.addEventListener("touchmove", event => {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}, {passive: false});
