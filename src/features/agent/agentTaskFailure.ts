import type { MessageKey } from "../../i18n";

/** Map Agent task_failed journal codes to user-facing copy. */

export type AgentTaskFailureCopy =
  | { kind: "key"; key: MessageKey }
  | { kind: "protocolToolCalls" };

export function classifyAgentTaskFailure(
  code: string,
  message: string,
): AgentTaskFailureCopy {
  if (code === "AGENT_CANCELLED") {
    return { kind: "key", key: "agent.transcript.cancelled" };
  }
  if (code === "AGENT_BUDGET_EXCEEDED") {
    return { kind: "key", key: "agent.transcript.budgetExceeded" };
  }
  if (code === "AGENT_TOOLS_UNSUPPORTED") {
    return { kind: "key", key: "agent.transcript.toolsUnsupported" };
  }
  if (code === "AI_TIMEOUT") {
    return { kind: "key", key: "errors.askAi.timeout" };
  }
  if (code === "AI_HTTP") {
    return { kind: "key", key: "errors.askAi.http" };
  }
  if (code === "AI_RESPONSE_TOO_LARGE") {
    return { kind: "key", key: "errors.askAi.responseTooLarge" };
  }
  if (code === "CREDENTIAL_UNAVAILABLE") {
    return { kind: "key", key: "errors.askAi.credentialUnavailable" };
  }
  if (code === "CREDENTIAL_INVALID") {
    return { kind: "key", key: "errors.askAi.credentialInvalid" };
  }
  if (code === "CREDENTIAL_FAILED") {
    return { kind: "key", key: "errors.askAi.credentialFailed" };
  }
  if (code === "VALIDATION" && message.includes("API key")) {
    return { kind: "key", key: "errors.askAi.validation.noApiKey" };
  }
  if (code === "VALIDATION" && message.includes("provider")) {
    return { kind: "key", key: "errors.askAi.validation.noProvider" };
  }
  if (
    code === "AI_PROTOCOL" &&
    /tool_call|arguments|truncated|JSON/i.test(message)
  ) {
    return { kind: "protocolToolCalls" };
  }
  if (code === "AI_PROTOCOL") {
    return { kind: "key", key: "errors.askAi.protocol" };
  }
  return { kind: "key", key: "agent.transcript.failed" };
}
