export type Tone = "brand" | "ember" | "mint" | "rose" | "sky" | "violet";

type ToneStyle = {
  soft: string;
  solid: string;
  text: string;
  dot: string;
  border: string;
  bar: string;
};

export const toneStyles: Record<Tone, ToneStyle> = {
  brand: {
    soft: "bg-brand-soft text-brand",
    solid: "bg-brand text-white",
    text: "text-brand",
    dot: "bg-brand",
    border: "border-brand/20",
    bar: "bg-brand",
  },
  ember: {
    soft: "bg-ember-soft text-ember",
    solid: "bg-ember text-white",
    text: "text-ember",
    dot: "bg-ember",
    border: "border-ember/20",
    bar: "bg-ember",
  },
  mint: {
    soft: "bg-mint-soft text-mint",
    solid: "bg-mint text-white",
    text: "text-mint",
    dot: "bg-mint",
    border: "border-mint/20",
    bar: "bg-mint",
  },
  rose: {
    soft: "bg-rose-soft text-rose",
    solid: "bg-rose text-white",
    text: "text-rose",
    dot: "bg-rose",
    border: "border-rose/20",
    bar: "bg-rose",
  },
  sky: {
    soft: "bg-sky-soft text-sky",
    solid: "bg-sky text-white",
    text: "text-sky",
    dot: "bg-sky",
    border: "border-sky/20",
    bar: "bg-sky",
  },
  violet: {
    soft: "bg-violet-soft text-violet",
    solid: "bg-violet text-white",
    text: "text-violet",
    dot: "bg-violet",
    border: "border-violet/20",
    bar: "bg-violet",
  },
};
