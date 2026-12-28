import { describe, expect, it } from "vitest";
import { prepareTextForNaturalSpeech } from "@/lib/audio/speechSanitizer";

describe("Natural Speech Sanitizer", () => {
  it("converts rupee symbols and order codes into natural spoken phrasing", () => {
    const out = prepareTextForNaturalSpeech(
      "Sorry about order QC-4021, refunding ₹185 right away.",
      "english"
    );
    expect(out).toBe("Sorry about order Q C 40 21, refunding 185 rupees right away.");
  });

  it("uses rupaye for Hindi/Hinglish replies", () => {
    const out = prepareTextForNaturalSpeech("Order QC-4155 ke liye ₹50 credit.", "hinglish");
    expect(out).toBe("Order Q C 41 55 ke liye 50 rupaye credit.");
  });
});
