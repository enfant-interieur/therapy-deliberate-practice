import { useLayoutEffect, useState } from "react";
import { useFullscreen } from "../minigames/hooks/useFullscreen";

const landscape = "(orientation: landscape) and (max-height: 560px)";

// Keep the scene in its original React tree. Reparenting the canvas, player
// or preference providers during a full-screen transition can reset a take.
export function useStageScreen(stage: HTMLDivElement | null) {
  const native = useFullscreen(stage);
  const [windowed, setWindowed] = useState(false);
  const [compact, setCompact] = useState(false);
  const [failed, setFailed] = useState(false);
  const doc = stage?.ownerDocument as
    (Document & { webkitFullscreenElement?: Element | null }) | undefined;
  const fullElement = doc?.fullscreenElement ?? doc?.webkitFullscreenElement;
  const isNative = native.isFullscreen && !!stage && stage === fullElement;
  const expanded = windowed || isNative;

  useLayoutEffect(() => {
    if (!stage || !expanded) return;
    const query = matchMedia(landscape);
    const rotate = () => {
      stage.scrollTop = 0;
      setCompact(query.matches);
    };
    query.addEventListener("change", rotate);
    const button = stage.querySelector<HTMLButtonElement>(".patient-expand");
    // If available, the top layer avoids clipping by a transformed or
    // scrolling ancestor. Fixed positioning also works without popovers.
    const peers: HTMLElement[] = [];
    if (windowed) {
      if (typeof stage.showPopover === "function") {
        try {
          stage.setAttribute("popover", "manual");
          stage.showPopover();
        } catch {
          stage.removeAttribute("popover");
        }
      }
      let node: HTMLElement = stage;
      while (node !== document.body && node.parentElement) {
        for (const sibling of Array.from(node.parentElement.children)) {
          if (
            sibling !== node &&
            sibling instanceof HTMLElement &&
            !sibling.inert
          ) {
            sibling.inert = true;
            peers.push(sibling);
          }
        }
        node = node.parentElement;
      }
    }
    stage.scrollTop = 0;
    button?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (windowed && event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        setWindowed(false);
      }
    }
    document.addEventListener("keydown", escape);
    return () => {
      query.removeEventListener("change", rotate);
      document.removeEventListener("keydown", escape);
      if (windowed) {
        stage.removeAttribute("popover");
        for (const peer of peers) peer.inert = false;
        if (button?.isConnected) button.focus({ preventScroll: true });
      }
    };
  }, [expanded, windowed, stage]);

  async function toggle() {
    if (!stage) return;
    setFailed(false);
    if (windowed) {
      setWindowed(false);
    } else if (isNative) {
      try {
        await native.exit();
      } catch {
        setFailed(true);
      }
    } else {
      setCompact(matchMedia(landscape).matches);
      if (native.isSupported && doc?.fullscreenEnabled !== false) {
        try {
          await native.enter();
          return;
        } catch {
          // Some embedded browsers expose the API and reject the request.
        }
      }
      if (stage.isConnected) setWindowed(true);
    }
  }
  function toggleControls() {
    if (stage) stage.scrollTop = 0;
    setCompact((on) => !on);
  }
  return {
    expanded,
    windowed,
    compact: expanded && compact,
    toggle,
    toggleControls,
    failed,
  };
}
