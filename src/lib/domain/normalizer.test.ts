import { describe, expect, it } from "vitest";
import { normalizeIndicUtterance } from "@/lib/domain/normalizer";

describe("Pan-India Indic Spoken-Numeral Normalizer", () => {
  it("normalizes Devanagari spoken digits for QC-4021", () => {
    const res = normalizeIndicUtterance(
      "Bhaiya mera order क्यू सी चार शून्य दो एक deliver hua, mango missing hai"
    );
    expect(res.detectedOrderId).toBe("QC-4021");
    expect(res.normalizedText).toContain("QC-4021");
  });

  it("normalizes Devanagari numerals like ४१५५", () => {
    const res = normalizeIndicUtterance("मेरा ऑर्डर क्यू सी ४१५५ लेट आया है");
    expect(res.detectedOrderId).toBe("QC-4155");
    expect(res.detectedLanguage).toBe("hindi");
  });

  it("normalizes Telugu, Bengali, Tamil, Gujarati, Malayalam, and Odia numerals", () => {
    expect(normalizeIndicUtterance("Anna order QC-౪౨౧౦ raledhu").detectedOrderId).toBe("QC-4210");
    expect(normalizeIndicUtterance("Dada order QC-৪২৩৪ broken").detectedOrderId).toBe("QC-4234");
    expect(normalizeIndicUtterance("Order QC-௪௦௨௧ missing").detectedOrderId).toBe("QC-4021");
    expect(normalizeIndicUtterance("Order QC-૪૦૦૩ broken").detectedOrderId).toBe("QC-4003");
    expect(normalizeIndicUtterance("Order QC-൪൧൫൫ late").detectedOrderId).toBe("QC-4155");
    expect(normalizeIndicUtterance("Bhaina order QC-୪୦୦୩ phutigala").detectedOrderId).toBe(
      "QC-4003"
    );
  });
});
