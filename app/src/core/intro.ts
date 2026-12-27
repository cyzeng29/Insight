/** Turns the first launch's answers into the first journal entry, or nothing if only the name was given. */
export function introEntry(answers: { name: string; mind: string; reflect: string }): string | null {
  const [name, mind, reflect] = [answers.name, answers.mind, answers.reflect].map((answer) => answer.trim());
  if (!mind && !reflect) return null;
  return [
    name && `My name is ${name}.`,
    mind && `On my mind lately: ${mind}`,
    reflect && `I want to reflect more on: ${reflect}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
