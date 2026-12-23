type ResumeWithSuggestion = {
  suggestion?: Array<{ analysis?: unknown }> | { analysis?: unknown } | null;
};

/** Keep internal scoring evidence out of the public resume response. */
export function hideInternalExperienceEvaluation<T extends ResumeWithSuggestion>(
  resume: T,
): T {
  const sanitizeSuggestion = (suggestion: { analysis?: unknown }) => {
    if (!suggestion.analysis || typeof suggestion.analysis !== "object" || Array.isArray(suggestion.analysis)) {
      return suggestion;
    }
    const { internal_experience_evaluation: _internal, ...analysis } =
      suggestion.analysis as Record<string, unknown>;
    return { ...suggestion, analysis };
  };

  if (Array.isArray(resume.suggestion)) {
    return {
      ...resume,
      suggestion: resume.suggestion.map(sanitizeSuggestion),
    } as T;
  }
  if (resume.suggestion) {
    return {
      ...resume,
      suggestion: sanitizeSuggestion(resume.suggestion),
    } as T;
  }
  return resume;
}
