export interface SystemPromptSectionEvent {
  systemPromptOptions?: {
    sections?: Record<string, string>;
  };
}

// Mutate the structured section map instead of returning a full systemPrompt:
// Pi diffs sections and patches only the changed ones, keeping prompt cache hits.
export function setSystemPromptSection(
  event: SystemPromptSectionEvent,
  key: string,
  content: string,
): void {
  const options = event.systemPromptOptions;
  if (!options) return;
  const sections = options.sections ?? {};
  sections[key] = content;
  options.sections = sections;
}
