/**
 * Tiers (Fast, Better, Best; AiModelInfo.tiers): which run the same thing for a request and so show as
 * one choice, what each choice is called, and what a press stores. Pure, shared by the Generate bar and
 * its popover. Not an entry: tests import it directly.
 */
import type { AiModelInfo, AiTierInfo } from "./types.js";

/** Adjacent tiers that run the same thing: `from`–`to` (indexes into the tiers), its name, and why it can't run here. */
export interface TierGroup {
  readonly from: number;
  readonly to: number;
  readonly label: string;
  readonly why?: string;
  /** Catalog keys of `label` (the tier's own) and of `why` when it is this module's "Can't run here.". */
  readonly keys?: Readonly<Record<string, string>>;
}

/** The model a tier runs: another of the family (`tier.model`), else `model` itself; undefined when that one isn't offered. */
export function tierModel(family: readonly AiModelInfo[], model: AiModelInfo, tier: AiTierInfo): AiModelInfo | undefined {
  return tier.model ? family.find((m) => m.id === tier.model) : model;
}

/**
 * The tiers as choices for one request: `keys[i]` names what tier i runs (equal neighbors merge); null
 * when it can't run, with `why[i]` (it stays a choice of its own, disabled). One choice: the first tier's
 * name; two or more: the first is named by the cheapest tier, the last by the dearest, others by their own.
 */
export function tierGroups(tiers: readonly AiTierInfo[], keys: readonly (string | null)[], why: readonly (string | null | undefined)[] = []): TierGroup[] {
  const spans: Array<{ from: number; to: number; why?: string; own?: boolean }> = [];
  keys.forEach((k, i) => {
    const last = spans[spans.length - 1];
    if (k !== null && last && !last.why && keys[last.to] === k) last.to = i;
    else spans.push({ from: i, to: i, ...(k === null && { why: why[i] || "Can't run here.", own: !why[i] }) });
  });
  const n = spans.length;
  return spans.map(({ own, ...g }, i) => {
    const tier = (n > 1 && i === n - 1 ? tiers[tiers.length - 1] : i === 0 ? tiers[0] : tiers[g.from])!;
    const named = typeof tier.keys?.label === "string";
    return { ...g, label: tier.label, ...((named || own) && { keys: { ...(named && { label: tier.keys!.label! }), ...(own && { why: "aiCore.tier.cantRun" }) } }) };
  });
}

/** The choice holding tier `at` (-1: none). */
export function groupOf(groups: readonly TierGroup[], at: number): number {
  return groups.findIndex((g) => at >= g.from && at <= g.to);
}

/** The tier stored after a press on `g`: the stored one when inside it, else its cheapest (no silent price rise later). */
export function pressTier(g: TierGroup, stored: number): number {
  return stored >= g.from && stored <= g.to ? stored : g.from;
}
