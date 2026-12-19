"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";

export function DestinyPrepEmbed() {
  const { resolvedTheme } = useTheme();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [initialSrc] = useState(() => {
    const isDark =
      typeof document !== "undefined" && document.documentElement.classList.contains("dark");
    return `/prep-app/index.html?embed=destinydots&theme=${isDark ? "dark" : "light"}&apiBase=/prep-api#/dashboard`;
  });

  useEffect(() => {
    const theme = resolvedTheme === "dark" ? "dark" : "light";
    iframeRef.current?.contentWindow?.postMessage(
      { type: "destiny-theme", theme },
      window.location.origin,
    );
  }, [resolvedTheme]);

  return (
    <div className="w-full bg-background overflow-hidden">
      <iframe
        ref={iframeRef}
        src={initialSrc}
        title="Interview Preparation Suite"
        allow="microphone; camera; clipboard-write"
        className="block w-full min-h-[calc(100dvh-64px)] sm:min-h-[calc(100vh-88px)] border-0 bg-background"
        onLoad={() => {
          const theme = resolvedTheme === "dark" ? "dark" : "light";
          iframeRef.current?.contentWindow?.postMessage(
            { type: "destiny-theme", theme },
            window.location.origin,
          );
        }}
      />
    </div>
  );
}
