/** Canonical (English) names of Indian states and union territories. */
export const STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
  "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
] as const;

export type StateName = (typeof STATES)[number];

export const STATE_LABELS_HI: Record<StateName, string> = {
  "Andhra Pradesh": "आंध्र प्रदेश", "Arunachal Pradesh": "अरुणाचल प्रदेश", Assam: "असम", Bihar: "बिहार",
  Chhattisgarh: "छत्तीसगढ़", Goa: "गोवा", Gujarat: "गुजरात", Haryana: "हरियाणा",
  "Himachal Pradesh": "हिमाचल प्रदेश", Jharkhand: "झारखंड", Karnataka: "कर्नाटक", Kerala: "केरल",
  "Madhya Pradesh": "मध्य प्रदेश", Maharashtra: "महाराष्ट्र", Manipur: "मणिपुर", Meghalaya: "मेघालय",
  Mizoram: "मिज़ोरम", Nagaland: "नागालैंड", Odisha: "ओडिशा", Punjab: "पंजाब", Rajasthan: "राजस्थान",
  Sikkim: "सिक्किम", "Tamil Nadu": "तमिलनाडु", Telangana: "तेलंगाना", Tripura: "त्रिपुरा",
  "Uttar Pradesh": "उत्तर प्रदेश", Uttarakhand: "उत्तराखंड", "West Bengal": "पश्चिम बंगाल",
  "Andaman and Nicobar Islands": "अंडमान और निकोबार", Chandigarh: "चंडीगढ़",
  "Dadra and Nagar Haveli and Daman and Diu": "दादरा नगर हवेली और दमन दीव", Delhi: "दिल्ली",
  "Jammu and Kashmir": "जम्मू और कश्मीर", Ladakh: "लद्दाख", Lakshadweep: "लक्षद्वीप", Puducherry: "पुडुचेरी",
};

/** Spoken aliases used by the offline extractor. Short codes are matched as whole words. */
export const STATE_ALIASES: Partial<Record<StateName, readonly string[]>> = {
  "Uttar Pradesh": ["up", "u.p.", "यूपी", "यू पी"],
  "Madhya Pradesh": ["mp", "m.p.", "एमपी", "एम पी"],
  Maharashtra: ["maharastra", "महाराष्ट्र"],
  Odisha: ["orissa", "उड़ीसा"],
  "West Bengal": ["bengal", "paschim bangal", "बंगाल"],
  "Tamil Nadu": ["tamilnadu"],
  Uttarakhand: ["uttaranchal"],
  Delhi: ["dilli", "new delhi"],
  Bihar: ["बिहार"],
  "Jammu and Kashmir": ["j&k", "kashmir", "कश्मीर"],
  Puducherry: ["pondicherry"],
  Chhattisgarh: ["chattisgarh"],
};
