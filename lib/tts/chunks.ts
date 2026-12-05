/** Splits text at sentence ends (including the danda) into pieces of at most `max` characters. */
export function splitForSpeech(text: string, max: number): string[] {
  // A full stop must be followed by a space, so "1.20" stays whole.
  const sentences = text.split(/(?<=[।!?\n])\s*|(?<=\.)\s+/u).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };
  for (let sentence of sentences) {
    if (current.length + 1 + sentence.length > max) push();
    while (sentence.length > max) {
      const space = sentence.lastIndexOf(" ", max);
      const cut = space > 0 ? space : max;
      chunks.push(sentence.slice(0, cut).trim());
      sentence = sentence.slice(cut).trimStart();
    }
    current += current ? ` ${sentence}` : sentence;
  }
  push();
  return chunks;
}
