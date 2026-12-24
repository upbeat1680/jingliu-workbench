export const densities = ["compact", "standard", "comfortable"] as const;
export const themes = ["system", "light", "dark"] as const;
export const views = ["bracket", "both", "arc"] as const;
export type Density = typeof densities[number];
export type View = typeof views[number];
export type Preferences = {
  version: 1;
  theme: typeof themes[number];
  language: "zh" | "en";
  density: Density;
  indentWidth:number;
  font: number;
  spacing: number;
  widths: [number, number, number];
  visible: [boolean, boolean, boolean];
  sidebar: boolean;
  sidebarWidth: number;
  view: View;
};
export type Change = (patch: Partial<Preferences>) => void;

export const presets = {
  compact: { font: 16, spacing: 1.5, he: 20, el: 17 },
  standard: { font: 18, spacing: 1.6, he: 22, el: 19 },
  comfortable: { font: 20, spacing: 1.75, he: 25, el: 22 },
};

export function reading(density: Density) {
  const { font, spacing } = presets[density];
  return { density, font, spacing };
}

export const defaults: Preferences = {
  version: 1, indentWidth:0, theme: "system", language: "zh", ...reading("standard"),
  widths: [90, 105, 105], visible: [true, true, true],
  sidebar: true, sidebarWidth: 200, view: "both",
};

function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.find(option => option === value) ?? fallback;
}

function bounded(value: unknown, min: number, max: number, fallback: number, step = 1) {
  return typeof value === "number" && value >= min && value <= max &&
    Math.abs(value / step - Math.round(value / step)) < 1e-8 ? value : fallback;
}

export function validatePreferences(input: unknown): Preferences {
  if (!input || typeof input !== "object" || Array.isArray(input)) return defaults;
  const value = input as Record<string, unknown>;
  if (value.version !== 1) return defaults;
  const density = choice(value.density, densities, defaults.density);
  const { widths, visible } = value;
  const width = (i: number) => bounded(Array.isArray(widths) && widths.length === 3 ? widths[i] : null,
    50, 200, defaults.widths[i], 5);
  return {
    version: 1, density, indentWidth:bounded(value.indentWidth,24,84,0,2),
    language: value.language === "en" ? "en" : "zh",
    theme: choice(value.theme, themes, defaults.theme),
    view: choice(value.view, views, defaults.view),
    font: bounded(value.font, 14, 30, presets[density].font),
    spacing: bounded(value.spacing, 1.5, 2.3, presets[density].spacing, 0.05),
    sidebar: typeof value.sidebar === "boolean" ? value.sidebar : defaults.sidebar,
    sidebarWidth: bounded(value.sidebarWidth, 168, 300, 200),
    widths: [width(0), width(1), width(2)],
    visible: Array.isArray(visible) && visible.length === 3 &&
      visible.every(v => typeof v === "boolean") && visible.some(Boolean)
      ? [visible[0], visible[1], visible[2]] : defaults.visible,
  };
}
