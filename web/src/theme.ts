export const C = {
  paper: "#F2F0E8",
  surface: "#FBF9F2",
  ink: "#10151A",
  ink2: "#555B62",
  ink3: "#8B8F94",
  line: "#D9D6CC",
  primary: "#D93423",
  primary2: "#25E6D2",
  primarySoft: "#FCE8E2",
  accent: "#E33B27",
  accentSoft: "#FCE8E2",
  accentText: "#A32017",
  success: "#087858",
  successSoft: "#E3F5ED",
  successText: "#047857",
  violet: "#F24AA6",
  violetSoft: "#FCE5F1",
  cyan: "#25E6D2",
  cyanSoft: "#DDFAF5",
  pink: "#F24AA6",
  red: "#E33B27",
  amber: "#A86400",
  amberSoft: "#FFF0D2",
  wood: "#DDAE80",
  woodDark: "#A9763F",
  metal: "#D9D6CC",
  metalDark: "#8B8F94",
  glass: "#FBF9F2",
  stageBackdrop: "#10151A",
  brandBand: "#10151A",
} as const;

export const radius = { card: 4, control: 4, pill: 999 } as const;

export const grad = {
  primary: "#D93423",
  stage: "linear-gradient(rgba(37,230,210,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(37,230,210,.045) 1px, transparent 1px), #10151A",
  ambient: "#F2F0E8",
};

export const shadow = {
  card: "3px 3px 0 #D9D6CC",
  lift: "4px 4px 0 #10151A",
  pop: "5px 5px 0 #10151A",
};

export const ease = "cubic-bezier(.2,.8,.2,1)";
