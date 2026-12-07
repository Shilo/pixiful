/*!
 * Layer blend modes, ported from Aseprite's document library (src/doc/blend_funcs.cpp,
 * the "new blend" method it uses for display).
 * Copyright (c) 2019-2025 Igara Studio S.A. Copyright (c) 2001-2017 David Capello.
 * Released under the MIT license (see THIRD_PARTY_NOTICES.md).
 *
 * Loaded on demand: only documents with a non-normal layer blend mode need it.
 */
import type { Color } from "./color.js";
import { type BlendFunction, type BlendMode } from "./document.js";
/** Aseprite's normal (source-over) blender, in integer math. `opacity` is 0..255. */
export declare function blendNormal(backdrop: Color, src: Color, opacity: number): Color;
export declare const BLEND_FUNCTIONS: Readonly<Record<BlendMode, BlendFunction>>;
