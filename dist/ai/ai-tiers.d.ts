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
export declare function tierModel(family: readonly AiModelInfo[], model: AiModelInfo, tier: AiTierInfo): AiModelInfo | undefined;
/**
 * The tiers as choices for one request: `keys[i]` names what tier i runs (equal neighbors merge); null
 * when it can't run, with `why[i]` (it stays a choice of its own, disabled). One choice: the first tier's
 * name; two or more: the first is named by the cheapest tier, the last by the dearest, others by their own.
 */
export declare function tierGroups(tiers: readonly AiTierInfo[], keys: readonly (string | null)[], why?: readonly (string | null | undefined)[]): TierGroup[];
/** The choice holding tier `at` (-1: none). */
export declare function groupOf(groups: readonly TierGroup[], at: number): number;
/** The tier stored after a press on `g`: the stored one when inside it, else its cheapest (no silent price rise later). */
export declare function pressTier(g: TierGroup, stored: number): number;
