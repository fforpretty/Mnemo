/** Matches Rust `SourceType` (`#[serde(rename_all = "snake_case")]`). */
export type AiSourceType = "chapter" | "knowledge_entry";

/** Matches Rust `SourceReference`. */
export type AiSource = {
  source_type: AiSourceType;
  source_id: string;
  title: string;
};

export type AskAiAboutProjectInput = {
  projectId: string;
  question: string;
};

/** Matches Rust `AskProjectQuestionResult`. */
export type AskAiAboutProjectResult = {
  answer: string;
  sources: AiSource[];
};
