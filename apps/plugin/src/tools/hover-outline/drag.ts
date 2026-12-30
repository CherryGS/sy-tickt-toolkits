export function draggable(element: HTMLElement, onRelease: () => void) {
  const header = element.querySelector("header")!;
  let drag: { id: number; x: number; y: number } | undefined;
  let position: { left: number; top: number } | undefined;

  function place() {
    if (!position) return false;
    const { width, height } = element.getBoundingClientRect();
    position.left = Math.max(0, Math.min(position.left, innerWidth - width));
    position.top = Math.max(0, Math.min(position.top, innerHeight - height));
    element.style.left = position.left + "px";
    element.style.top = position.top + "px";
    return true;
  }

  header.onpointerdown = event => {
    if (drag || event.button !== 0 || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest("button, select")) return;
    header.setPointerCapture(event.pointerId);
    event.preventDefault();
    const rect = element.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  header.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return;
    position = { left: event.clientX - drag.x, top: event.clientY - drag.y };
    place();
  };
  function release(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    drag = undefined;
    onRelease();
  }
  header.onpointerup = header.onpointercancel = header.onlostpointercapture = release;
  return { place, get dragging() { return !!drag; } };
}
