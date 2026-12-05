import type { IncomePeriod, LandUnit } from "@/lib/domain/options";
import type { StateName } from "@/lib/domain/states";

/**
 * Income → INR per year. Daily wages return null on purpose: the number of days worked is
 * unknown, so any yearly figure would be invented. The app asks for yearly income instead.
 */
export function toAnnualIncome(amount: number, period: IncomePeriod): number | null {
  if (!Number.isFinite(amount) || amount < 0) return null;
  if (period === "day") return null;
  return Math.round(period === "month" ? amount * 12 : amount);
}

const ACRES_PER_HECTARE = 2.47105;

/**
 * Commonly used acres-per-bigha by state. A bigha varies even between districts, so every
 * conversion through this table is approximate and is reported with reduced confidence.
 * States not listed have no widely used bigha and are left unconverted.
 */
const ACRES_PER_BIGHA: Partial<Record<StateName, number>> = {
  "Uttar Pradesh": 0.625,
  Bihar: 0.625,
  Jharkhand: 0.625,
  Rajasthan: 0.4,
  Gujarat: 0.4,
  "Madhya Pradesh": 0.275,
  "West Bengal": 0.33,
  Assam: 0.33,
  Tripura: 0.33,
  Punjab: 0.21,
  Haryana: 0.21,
  "Himachal Pradesh": 0.2,
  Uttarakhand: 0.2,
};
const KATHA_PER_BIGHA: Partial<Record<StateName, number>> = { Bihar: 20, Jharkhand: 20, "West Bengal": 20, Assam: 5 };

const FIXED_UNITS: Partial<Record<LandUnit, number>> = {
  acre: 1,
  hectare: ACRES_PER_HECTARE,
  guntha: 1 / 40,
  cent: 1 / 100,
  kanal: 1 / 8,
  marla: 1 / 160,
};

export interface LandConversion {
  acres: number | null;
  approximate: boolean;
  note: string | null;
}

const round = (n: number) => Math.round(n * 100) / 100;

function acresPerLocalUnit(unit: LandUnit, state: StateName): number | null {
  const bigha = ACRES_PER_BIGHA[state];
  if (bigha === undefined) return null;
  if (unit === "bigha") return bigha;
  if (unit === "biswa") return bigha / 20;
  const kathas = KATHA_PER_BIGHA[state];
  return unit === "katha" && kathas ? bigha / kathas : null;
}

export function toAcres(amount: number, unit: LandUnit, state: StateName | null): LandConversion {
  if (!Number.isFinite(amount) || amount < 0) return { acres: null, approximate: false, note: null };
  if (amount === 0) return { acres: 0, approximate: false, note: null };

  const fixed = FIXED_UNITS[unit];
  if (fixed !== undefined) {
    return { acres: round(amount * fixed), approximate: false, note: unit === "acre" ? null : `${amount} ${unit}` };
  }

  const perUnit = state && acresPerLocalUnit(unit, state);
  if (!perUnit) return { acres: null, approximate: true, note: `${amount} ${unit}` };
  return { acres: round(amount * perUnit), approximate: true, note: `${amount} ${unit} (${state})` };
}
