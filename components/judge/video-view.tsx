"use client";

import { useEffect, useRef } from "react";
import { buttonClass, Notice } from "@/components/ui";
import { parseYouTubeId, safeHttpUrl } from "@/lib/links";

const PLAYER = "https://www.youtube-nocookie.com";

export function VideoView({ url, title, visible }: { url: string; title: string; visible: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const id = parseYouTubeId(url);

  // Switching to the code pauses the video at the same spot instead of talking over it.
  useEffect(() => {
    if (!visible) frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), PLAYER);
  }, [visible]);

  if (!id) {
    const link = safeHttpUrl(url);
    return (
      <Notice
        title="This video link can't be played here"
        action={link && <a href={link} target="_blank" rel="noreferrer" className={buttonClass("primary")}>Open in a new tab</a>}
      >
        It isn&apos;t a link to a single YouTube video.
      </Notice>
    );
  }
  return (
    <div className="flex size-full items-center justify-center p-5">
      <iframe
        ref={frame}
        src={`${PLAYER}/embed/${id}?enablejsapi=1&rel=0`}
        title={`${title} demo video`}
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; encrypted-media; fullscreen; gyroscope; picture-in-picture"
        allowFullScreen
        className="aspect-video max-h-full w-full rounded-md bg-ground animate-rise"
      />
    </div>
  );
}
