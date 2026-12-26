import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { welcomeVideos } from "../supabase/functions/_shared/bot.ts";

describe("the cook's welcome video", () => {
  it("is linked from wherever the app is published", () => {
    expect(welcomeVideos(undefined).hinglish).toBe("https://bigcapllco24-spec.github.io/sorted/cook-hello-hi.mp4");
    expect(welcomeVideos("https://sorted.example/app").en).toBe("https://sorted.example/app/cook-hello-en.mp4");
  });

  // WhatsApp refuses, or Android won't play, a video that breaks any of these.
  it.each(Object.values(welcomeVideos("https://x/")))("%s is a file WhatsApp can play", (url) => {
    const file = readFileSync(new URL(`../apps/web/public/${url!.split("/").pop()}`, import.meta.url));
    expect(file.length).toBeLessThan(16 * 1024 * 1024);
    // H.264 Baseline (66) or Main (77), with no B-frames (those need a "ctts" table).
    expect([66, 77]).toContain(file[file.indexOf("avcC") + 5]);
    expect(file.indexOf("ctts")).toBe(-1);
    // One sound track, and the index before the pictures so it starts at once.
    expect(file.toString("latin1").split("mp4a").length - 1).toBe(1);
    expect(file.indexOf("moov")).toBeLessThan(file.indexOf("mdat"));
  });
});
