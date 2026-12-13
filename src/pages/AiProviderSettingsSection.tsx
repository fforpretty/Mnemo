import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DialogBackdrop } from "../components/DialogBackdrop";
import { EmptyState } from "../components/EmptyState";
import {
  getLocale,
  useT,
  type MessageKey,
  type TParams,
} from "../i18n";
import {
  clearAiProviderApiKey,
  createAiProviderConfig,
  deleteAiProviderConfig,
  disableAiProviderConfig,
  enableAiProviderConfig,
  listAiProviderConfigs,
  setAiProviderApiKey,
  updateAiProviderConfig,
} from "../services/aiProviders";
import type { AiProviderConfig } from "../types/aiProvider";
import {
  clearApiKeyConfirmMessage,
  credentialStatusLabel,
  deleteProviderConfirmMessage,
  enabledStatusLabel,
  formatAiProviderError,
  isStaleLoadGeneration,
} from "./settingsAiProviders";

type ListStatus =
  | { kind: "loading" }
  | { kind: "ready"; configs: AiProviderConfig[] }
  | { kind: "error"; error: unknown };

type EditorMode =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; config: AiProviderConfig };

type KeyDialog =
  | { kind: "closed" }
  | { kind: "set"; config: AiProviderConfig };

type ConfirmDialogState =
  | { kind: "closed" }
  | { kind: "enableWithoutKey"; config: AiProviderConfig }
  | { kind: "clearKey"; config: AiProviderConfig }
  | { kind: "delete"; config: AiProviderConfig };

type ActionStatus =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "ok"; key: MessageKey; params?: TParams }
  | { kind: "error"; error: unknown };

export function AiProviderSettingsSection() {
  const t = useT();
  const [list, setList] = useState<ListStatus>({ kind: "loading" });
  const [editor, setEditor] = useState<EditorMode>({ kind: "closed" });
  const [keyDialog, setKeyDialog] = useState<KeyDialog>({ kind: "closed" });
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    kind: "closed",
  });
  const [action, setAction] = useState<ActionStatus>({ kind: "idle" });
  const loadGenerationRef = useRef(0);
  const busyRef = useRef(false);

  async function reload() {
    const generation = ++loadGenerationRef.current;
    setList({ kind: "loading" });
    try {
      const configs = await listAiProviderConfigs();
      if (isStaleLoadGeneration(generation, loadGenerationRef.current)) {
        return;
      }
      setList({ kind: "ready", configs });
    } catch (error) {
      if (isStaleLoadGeneration(generation, loadGenerationRef.current)) {
        return;
      }
      setList({ kind: "error", error });
    }
  }

  useEffect(() => {
    void reload();
    return () => {
      loadGenerationRef.current += 1;
    };
  }, []);

  async function runExclusive(work: () => Promise<void>) {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setAction({ kind: "busy" });
    try {
      await work();
    } catch (error) {
      setAction({ kind: "error", error });
      throw error;
    } finally {
      busyRef.current = false;
    }
  }

  async function runConfirmedExclusive(work: () => Promise<void>) {
    setConfirmDialog({ kind: "closed" });
    try {
      await runExclusive(work);
    } catch {
      // Surfaced in action status.
    }
  }

  function handleEnable(config: AiProviderConfig) {
    const enable = () =>
      runConfirmedExclusive(async () => {
        await enableAiProviderConfig(config.id);
        await reload();
        setAction({
          kind: "ok",
          key: "settings.ai.enabledNamed",
          params: { name: config.display_name },
        });
      });

    if (!config.has_credential) {
      setConfirmDialog({ kind: "enableWithoutKey", config });
      return;
    }
    void enable();
  }

  async function handleDisable(config: AiProviderConfig) {
    try {
      await runExclusive(async () => {
        await disableAiProviderConfig(config.id);
        await reload();
        setAction({
          kind: "ok",
          key: "settings.ai.disabledNamed",
          params: { name: config.display_name },
        });
      });
    } catch {
      // Surfaced in action status.
    }
  }

  function handleClearKey(config: AiProviderConfig) {
    setConfirmDialog({ kind: "clearKey", config });
  }

  function handleDelete(config: AiProviderConfig) {
    setConfirmDialog({ kind: "delete", config });
  }

  const busy = action.kind === "busy";
  const locale = getLocale();

  let confirmTitle = "";
  let confirmMessage = "";
  let confirmLabel = "";
  let confirmAction: (() => void) | null = null;
  if (confirmDialog.kind === "enableWithoutKey") {
    const config = confirmDialog.config;
    confirmTitle = t("settings.ai.enableWithoutKeyTitle");
    confirmMessage = t("settings.ai.enableWithoutKeyMessage");
    confirmLabel = t("settings.ai.enable");
    confirmAction = () =>
      void runConfirmedExclusive(async () => {
        await enableAiProviderConfig(config.id);
        await reload();
        setAction({
          kind: "ok",
          key: "settings.ai.enabledNamed",
          params: { name: config.display_name },
        });
      });
  } else if (confirmDialog.kind === "clearKey") {
    const config = confirmDialog.config;
    confirmTitle = t("settings.ai.clearKeyTitle");
    confirmMessage = clearApiKeyConfirmMessage(locale);
    confirmLabel = t("settings.ai.clearKey");
    confirmAction = () =>
      void runConfirmedExclusive(async () => {
        await clearAiProviderApiKey(config.id);
        await reload();
        setAction({ kind: "ok", key: "settings.ai.keyCleared" });
      });
  } else if (confirmDialog.kind === "delete") {
    const config = confirmDialog.config;
    confirmTitle = t("settings.ai.deleteTitle");
    confirmMessage = deleteProviderConfirmMessage(locale);
    confirmLabel = t("common.delete");
    confirmAction = () =>
      void runConfirmedExclusive(async () => {
        await deleteAiProviderConfig(config.id);
        await reload();
        setAction({
          kind: "ok",
          key: "settings.ai.deletedNamed",
          params: { name: config.display_name },
        });
      });
  }

  return (
    <div className="ai-provider-settings">
      <p className="settings-note">{t("settings.ai.note")}</p>

      <div className="settings-actions">
        <button
          type="button"
          disabled={busy || list.kind === "loading"}
          onClick={() => setEditor({ kind: "create" })}
        >
          {t("settings.ai.addProvider")}
        </button>
        <button
          type="button"
          disabled={busy || list.kind === "loading"}
          onClick={() => void reload()}
        >
          {t("settings.ai.refresh")}
        </button>
      </div>

      <ActionStatusView status={action} />

      {list.kind === "loading" ? (
        <p className="status">{t("settings.ai.loading")}</p>
      ) : null}
      {list.kind === "error" ? (
        <p className="status status--error">
          {formatAiProviderError(list.error, locale)}
        </p>
      ) : null}
      {list.kind === "ready" && list.configs.length === 0 ? (
        <EmptyState
          title={t("settings.ai.empty.title")}
          description={t("settings.ai.empty.description")}
        />
      ) : null}
      {list.kind === "ready" && list.configs.length > 0 ? (
        <ul className="ai-provider-list">
          {list.configs.map((config) => (
            <li
              key={config.id}
              className="ai-provider-list__item"
              data-enabled={config.enabled ? "true" : "false"}
            >
              <div className="ai-provider-list__main">
                <div className="ai-provider-list__title-row">
                  <p className="ai-provider-list__name">{config.display_name}</p>
                  <span
                    className="status-chip"
                    data-status={config.enabled ? "enabled" : "disabled"}
                  >
                    {enabledStatusLabel(config, locale)}
                  </span>
                </div>
                <p className="ai-provider-list__meta">
                  {config.base_url}
                  <span aria-hidden="true"> · </span>
                  {config.model}
                </p>
                <div className="ai-provider-list__badges">
                  <span
                    className="ai-provider-list__badge"
                    data-kind={
                      config.has_credential ? "credential-ok" : "credential-missing"
                    }
                  >
                    {credentialStatusLabel(config, locale)}
                  </span>
                  {config.supports_tools ? (
                    <span
                      className="ai-provider-list__badge"
                      data-kind="tools"
                    >
                      {t("settings.ai.toolsBadge")}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="ai-provider-list__actions">
                <div className="ai-provider-list__action-group">
                  <button
                    type="button"
                    className="button--secondary button--sm"
                    disabled={busy}
                    onClick={() => setEditor({ kind: "edit", config })}
                  >
                    {t("common.edit")}
                  </button>
                  <button
                    type="button"
                    className="button--secondary button--sm"
                    disabled={busy}
                    onClick={() => setKeyDialog({ kind: "set", config })}
                  >
                    {t("settings.ai.setApiKey")}
                  </button>
                  <button
                    type="button"
                    className="button--ghost button--sm"
                    disabled={busy || !config.has_credential}
                    onClick={() => void handleClearKey(config)}
                  >
                    {t("settings.ai.clearKey")}
                  </button>
                </div>
                <div className="ai-provider-list__action-group">
                  {config.enabled ? (
                    <button
                      type="button"
                      className="button--secondary button--sm"
                      disabled={busy}
                      onClick={() => void handleDisable(config)}
                    >
                      {t("settings.ai.disable")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button--primary button--sm"
                      disabled={busy}
                      onClick={() => void handleEnable(config)}
                    >
                      {t("settings.ai.enable")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button--danger button--sm"
                    disabled={busy}
                    onClick={() => void handleDelete(config)}
                  >
                    {t("common.delete")}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {editor.kind !== "closed" ? (
        <ProviderFormDialog
          mode={editor.kind === "create" ? "create" : "edit"}
          initial={editor.kind === "edit" ? editor.config : null}
          busy={busy}
          onClose={() => setEditor({ kind: "closed" })}
          onSubmit={async (values) => {
            try {
              await runExclusive(async () => {
                if (editor.kind === "create") {
                  await createAiProviderConfig(values);
                  setAction({ kind: "ok", key: "settings.ai.created" });
                } else if (editor.kind === "edit") {
                  await updateAiProviderConfig({
                    id: editor.config.id,
                    ...values,
                  });
                  setAction({ kind: "ok", key: "settings.ai.updated" });
                }
                setEditor({ kind: "closed" });
                await reload();
              });
            } catch (error) {
              setAction({ kind: "idle" });
              throw error;
            }
          }}
        />
      ) : null}

      {keyDialog.kind === "set" ? (
        <ApiKeyDialog
          providerName={keyDialog.config.display_name}
          busy={busy}
          onClose={() => setKeyDialog({ kind: "closed" })}
          onSubmit={async (apiKey) => {
            const id = keyDialog.config.id;
            try {
              await runExclusive(async () => {
                await setAiProviderApiKey(id, apiKey);
                setKeyDialog({ kind: "closed" });
                await reload();
                setAction({ kind: "ok", key: "settings.ai.keySaved" });
              });
            } catch (error) {
              setAction({ kind: "idle" });
              throw error;
            }
          }}
        />
      ) : null}

      {confirmDialog.kind !== "closed" && confirmAction ? (
        <ConfirmDialog
          title={confirmTitle}
          message={confirmMessage}
          confirmLabel={confirmLabel}
          busy={busy}
          danger={confirmDialog.kind === "delete"}
          onCancel={() => setConfirmDialog({ kind: "closed" })}
          onConfirm={confirmAction}
        />
      ) : null}
    </div>
  );
}

function ActionStatusView({ status }: { status: ActionStatus }) {
  const t = useT();
  const locale = getLocale();

  if (status.kind === "idle" || status.kind === "ok") {
    return null;
  }
  if (status.kind === "busy") {
    return <p className="status">{t("settings.ai.working")}</p>;
  }
  return (
    <p className="status status--error">
      {formatAiProviderError(status.error, locale)}
    </p>
  );
}

function ProviderFormDialog({
  mode,
  initial,
  busy,
  onClose,
  onSubmit,
}: {
  mode: "create" | "edit";
  initial: AiProviderConfig | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (values: {
    display_name: string;
    base_url: string;
    model: string;
    supports_tools: boolean;
  }) => void | Promise<void>;
}) {
  const t = useT();
  const titleId = useId();
  const [displayName, setDisplayName] = useState(initial?.display_name ?? "");
  const [baseUrl, setBaseUrl] = useState(initial?.base_url ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
  const [supportsTools, setSupportsTools] = useState(
    initial?.supports_tools ?? false,
  );
  const [localError, setLocalError] = useState<
    { kind: "fieldsRequired" } | { kind: "invoke"; error: unknown } | null
  >(null);

  useEffect(() => {
    setDisplayName(initial?.display_name ?? "");
    setBaseUrl(initial?.base_url ?? "");
    setModel(initial?.model ?? "");
    setSupportsTools(initial?.supports_tools ?? false);
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = displayName.trim();
    const trimmedUrl = baseUrl.trim();
    const trimmedModel = model.trim();
    if (!trimmedName || !trimmedUrl || !trimmedModel) {
      setLocalError({ kind: "fieldsRequired" });
      return;
    }
    setLocalError(null);
    try {
      await onSubmit({
        display_name: trimmedName,
        base_url: trimmedUrl,
        model: trimmedModel,
        supports_tools: supportsTools,
      });
    } catch (error) {
      setLocalError({ kind: "invoke", error });
    }
  }

  let localErrorText: string | null = null;
  if (localError?.kind === "fieldsRequired") {
    localErrorText = t("settings.ai.fieldsRequired");
  } else if (localError?.kind === "invoke") {
    localErrorText = formatAiProviderError(localError.error, getLocale());
  }

  return (
    <DialogBackdrop
      onClose={busy ? () => undefined : onClose}
      escapeDismissible={!busy}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {mode === "create"
            ? t("settings.ai.createTitle")
            : t("settings.ai.editTitle")}
        </h2>
        <form
          className="dialog__form"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className="settings-field">
            <span>{t("settings.ai.displayName")}</span>
            <input
              autoFocus
              value={displayName}
              disabled={busy}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>{t("settings.ai.baseUrl")}</span>
            <input
              value={baseUrl}
              disabled={busy}
              placeholder={t("settings.ai.baseUrlPlaceholder")}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </label>
          <p className="settings-note">{t("settings.ai.baseUrlNote")}</p>
          <label className="settings-field">
            <span>{t("settings.ai.model")}</span>
            <input
              value={model}
              disabled={busy}
              placeholder={t("settings.ai.modelPlaceholder")}
              onChange={(event) => setModel(event.target.value)}
            />
          </label>
          <p className="settings-note">{t("settings.ai.modelNote")}</p>
          <label className="settings-field settings-field--checkbox">
            <input
              type="checkbox"
              checked={supportsTools}
              disabled={busy}
              onChange={(event) => setSupportsTools(event.target.checked)}
            />
            <span>{t("settings.ai.supportsTools")}</span>
          </label>
          <p className="settings-note">{t("settings.ai.supportsToolsNote")}</p>
          {mode === "edit" ? (
            <p className="settings-note">{t("settings.ai.editMetaNote")}</p>
          ) : (
            <p className="settings-note">{t("settings.ai.createMetaNote")}</p>
          )}
          {localErrorText ? (
            <p className="status status--error" role="alert">
              {localErrorText}
            </p>
          ) : null}
          <div className="dialog__actions">
            <button type="button" disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={busy}>
              {mode === "create" ? t("common.create") : t("common.save")}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}

function ApiKeyDialog({
  providerName,
  busy,
  onClose,
  onSubmit,
}: {
  providerName: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (apiKey: string) => void | Promise<void>;
}) {
  const t = useT();
  const titleId = useId();
  const [apiKey, setApiKey] = useState("");
  const [localError, setLocalError] = useState<
    { kind: "required" } | { kind: "invoke"; error: unknown } | null
  >(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setLocalError({ kind: "required" });
      return;
    }
    setLocalError(null);
    try {
      await onSubmit(trimmed);
      setApiKey("");
    } catch (error) {
      setLocalError({ kind: "invoke", error });
    }
  }

  let localErrorText: string | null = null;
  if (localError?.kind === "required") {
    localErrorText = t("settings.ai.apiKeyRequired");
  } else if (localError?.kind === "invoke") {
    localErrorText = formatAiProviderError(localError.error, getLocale());
  }

  return (
    <DialogBackdrop
      onClose={busy ? () => undefined : onClose}
      escapeDismissible={!busy}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {t("settings.ai.setApiKeyTitle", { name: providerName })}
        </h2>
        <form
          className="dialog__form"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className="settings-field">
            <span>{t("settings.ai.apiKey")}</span>
            <input
              autoFocus
              type="password"
              autoComplete="off"
              value={apiKey}
              disabled={busy}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          <p className="settings-note">{t("settings.ai.apiKeyNote")}</p>
          {localErrorText ? (
            <p className="status status--error" role="alert">
              {localErrorText}
            </p>
          ) : null}
          <div className="dialog__actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setApiKey("");
                onClose();
              }}
            >
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={busy}>
              {t("settings.ai.saveKey")}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
