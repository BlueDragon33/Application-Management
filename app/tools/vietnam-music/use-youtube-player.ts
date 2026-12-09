import { useEffect, useRef, useState } from "react";

type Player = {
  destroy(): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(time: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
};
type PlayerOptions = {
  videoId: string;
  width: string;
  height: string;
  playerVars: Record<string, number | string>;
  events: {
    onReady: () => void;
    onError: (event: { data: number }) => void;
    onStateChange: (event: { data: number }) => void;
  };
};
type YoutubeWindow = Window & { YT?: { Player?: new (element: HTMLElement, options: PlayerOptions) => Player } };

export function useYoutubePlayer(videoId: string | undefined, initialTime: number, attempt: number, onEnded: () => void) {
  const mount = useRef<HTMLDivElement>(null);
  const player = useRef<Player | null>(null);
  const [status, setStatus] = useState<"connecting" | "ready" | "unavailable">("connecting");

  useEffect(() => {
    const container = mount.current;
    if (!videoId || !container) return;
    const host: HTMLDivElement = container;
    const id = videoId;
    setStatus("connecting");
    let active = true;
    const windowWithYoutube = window as YoutubeWindow;
    const scriptUrl = "https://www.youtube.com/iframe_api";
    const script = document.querySelector<HTMLScriptElement>('script[src="' + scriptUrl + '"]') ?? document.createElement("script");
    function fail() {
      if (!active) return;
      clearInterval(poll);
      clearTimeout(deadline);
      if (!windowWithYoutube.YT?.Player) script.remove();
      setStatus("unavailable");
    }
    function initialize() {
      const Constructor = windowWithYoutube.YT?.Player;
      if (!active || !Constructor || player.current) return;
      clearInterval(poll);
      const target = document.createElement("div");
      host.replaceChildren(target);
      try {
        player.current = new Constructor(target, {
          videoId: id,
          width: "100%",
          height: "100%",
          playerVars: { origin: location.origin, playsinline: 1, autoplay: 1, rel: 0, start: Math.floor(initialTime) },
          events: {
            onReady: () => {
              if (!active) return;
              clearTimeout(deadline);
              setStatus("ready");
            },
            onError: fail,
            onStateChange: event => { if (active && event.data === 0) onEnded(); },
          },
        });
      } catch {
        fail();
      }
    }
    const poll = window.setInterval(initialize, 100);
    const deadline = window.setTimeout(fail, 15000);
    script.addEventListener("error", fail);
    if (!script.isConnected && !windowWithYoutube.YT?.Player) {
      script.src = scriptUrl;
      document.head.appendChild(script);
    }
    initialize();
    return () => {
      active = false;
      clearInterval(poll);
      clearTimeout(deadline);
      script.removeEventListener("error", fail);
      try { player.current?.destroy(); } catch {}
      player.current = null;
      host.replaceChildren();
    };
  }, [videoId, initialTime, attempt, onEnded]);

  return { mount, player, status };
}
