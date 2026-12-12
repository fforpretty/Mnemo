import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../components/DialogBackdrop";
import { EmptyState } from "../components/EmptyState";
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
  CLEAR_API_KEY_CONFIRM_MESSAGE,
  DELETE_PROVIDER_CONFIRM_MESSAGE,
  credentialStatusLabel,
  enabledStatusLabel,
  formatAiProviderError,
  isStaleLoadGeneration,
} from "./settingsAiProviders";

type ListStatus =
  | { kind: "loading" }
  | { kind: "ready"; configs: AiProviderConfig[] }
  | { kind: "error"; message: string };

type EditorMode =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; config: AiProviderConfig };

type KeyDialog =
  | { kind: "closed" }
  | { kind: "set"; config: AiProviderConfig };

type ConfirmDialogState =
  | { kind: "closed" }
  | {
      kind: "open";
      title: string;
      message: string;
      confirmLabel: string;
      onConfirm: () => void | Promise<void>;
    };

type ActionStatus =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "ok"; message: string }
  | { kind: "error"; message: string };

export function AiProviderSettingsSection() {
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
      setList({ kind: "error", message: formatAiProviderError(error) });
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
      setAction({ kind: "error", message: formatAiProviderError(error) });
      throw error;
    } finally {
      busyRef.current = false;
    }
  }

  function openConfirm(options: {
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void | Promise<void>;
  }) {
    setConfirmDialog({
      kind: "open",
      title: options.title,
      message: options.message,
      confirmLabel: options.confirmLabel,
      onConfirm: options.onConfirm,
    });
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
        setAction({ kind: "ok", message: `Enabled “${config.display_name}”.` });
      });

    if (!config.has_credential) {
      openConfirm({
        title: "Enable without API key",
        message:
          "This provider has no saved API key. Enable it anyway? AI requests will fail until a key is set.",
        confirmLabel: "Enable",
        onConfirm: () => void enable(),
      });
      return;
    }
    void enable();
  }

  async function handleDisable(config: AiProviderConfig) {
    try {
      await runExclusive(async () => {
        await disableAiProviderConfig(config.id);
        await reload();
        setAction({ kind: "ok", message: `Disabled “${config.display_name}”.` });
      });
    } catch {
      // Surfaced in action status.
    }
  }

  function handleClearKey(config: AiProviderConfig) {
    openConfirm({
      title: "Clear API key",
      message: CLEAR_API_KEY_CONFIRM_MESSAGE,
      confirmLabel: "Clear key",
      onConfirm: () =>
        void runConfirmedExclusive(async () => {
          await clearAiProviderApiKey(config.id);
          await reload();
          setAction({ kind: "ok", message: "API key cleared." });
        }),
    });
  }

  function handleDelete(config: AiProviderConfig) {
    openConfirm({
      title: "Delete AI provider",
      message: DELETE_PROVIDER_CONFIRM_MESSAGE,
      confirmLabel: "Delete",
      onConfirm: () =>
        void runConfirmedExclusive(async () => {
          await deleteAiProviderConfig(config.id);
          await reload();
          setAction({
            kind: "ok",
            message: `Deleted “${config.display_name}”.`,
          });
        }),
    });
  }

  const busy = action.kind === "busy";

  return (
    <div className="ai-provider-settings">
      <p className="settings-note">
        Configure OpenAI-compatible providers for project Q&amp;A. API keys are
        stored in the system credential store, never in the local database or
        this UI.
      </p>

      <div className="settings-actions">
        <button
          type="button"
          disabled={busy || list.kind === "loading"}
          onClick={() => setEditor({ kind: "create" })}
        >
          Add provider
        </button>
        <button
          type="button"
          disabled={busy || list.kind === "loading"}
          onClick={() => void reload()}
        >
          Refresh
        </button>
      </div>

      <ActionStatusView status={action} />

      {list.kind === "loading" ? (
        <p className="status">Loading providers…</p>
      ) : null}
      {list.kind === "error" ? (
        <p className="status status--error">{list.message}</p>
      ) : null}
      {list.kind === "ready" && list.configs.length === 0 ? (
        <EmptyState
          title="No AI providers yet"
          description="Add a provider with a base URL and model, then save an API key."
        />
      ) : null}
      {list.kind === "ready" && list.configs.length > 0 ? (
        <ul className="ai-provider-list">
          {list.configs.map((config) => (
            <li key={config.id} className="ai-provider-list__item">
              <div className="ai-provider-list__main">
                <p className="ai-provider-list__name">{config.display_name}</p>
                <p className="ai-provider-list__meta">
                  {config.base_url}
                  <span aria-hidden="true"> · </span>
                  {config.model}
                </p>
                <p className="ai-provider-list__flags">
                  {enabledStatusLabel(config)}
                  <span aria-hidden="true"> · </span>
                  {credentialStatusLabel(config)}
                </p>
              </div>
              <div className="ai-provider-list__actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditor({ kind: "edit", config })}
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setKeyDialog({ kind: "set", config })}
                >
                  Set API key
                </button>
                <button
                  type="button"
                  disabled={busy || !config.has_credential}
                  onClick={() => void handleClearKey(config)}
                >
                  Clear key
                </button>
                {config.enabled ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDisable(config)}
                  >
                    Disable
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleEnable(config)}
                  >
                    Enable
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(config)}
                >
                  Delete
                </button>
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
                  setAction({ kind: "ok", message: "Provider created." });
                } else if (editor.kind === "edit") {
                  await updateAiProviderConfig({
                    id: editor.config.id,
                    ...values,
                  });
                  setAction({ kind: "ok", message: "Provider updated." });
                }
                setEditor({ kind: "closed" });
                await reload();
              });
            } catch (error) {
              // Keep the form open; show the message inside the dialog, not only below.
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
                setAction({ kind: "ok", message: "API key saved." });
              });
            } catch (error) {
              setAction({ kind: "idle" });
              throw error;
            }
          }}
        />
      ) : null}

      {confirmDialog.kind === "open" ? (
        <ConfirmDialog
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          busy={busy}
          onCancel={() => setConfirmDialog({ kind: "closed" })}
          onConfirm={() => void confirmDialog.onConfirm()}
        />
      ) : null}
    </div>
  );
}

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();

  return (
    <DialogBackdrop
      onClose={busy ? () => undefined : onCancel}
      escapeDismissible={!busy}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {title}
        </h2>
        <p className="settings-note">{message}</p>
        <div className="dialog__actions">
          <button type="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </DialogBackdrop>
  );
}

function ActionStatusView({ status }: { status: ActionStatus }) {
  if (status.kind === "idle") {
    return <p className="status">Provider actions idle.</p>;
  }
  if (status.kind === "busy") {
    return <p className="status">Working…</p>;
  }
  if (status.kind === "error") {
    return <p className="status status--error">{status.message}</p>;
  }
  return <p className="status status--ok">{status.message}</p>;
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
  }) => void | Promise<void>;
}) {
  const titleId = useId();
  const [displayName, setDisplayName] = useState(initial?.display_name ?? "");
  const [baseUrl, setBaseUrl] = useState(initial?.base_url ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(initial?.display_name ?? "");
    setBaseUrl(initial?.base_url ?? "");
    setModel(initial?.model ?? "");
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = displayName.trim();
    const trimmedUrl = baseUrl.trim();
    const trimmedModel = model.trim();
    if (!trimmedName || !trimmedUrl || !trimmedModel) {
      setLocalError("Display name, base URL, and model are required.");
      return;
    }
    setLocalError(null);
    try {
      await onSubmit({
        display_name: trimmedName,
        base_url: trimmedUrl,
        model: trimmedModel,
      });
    } catch (error) {
      setLocalError(formatAiProviderError(error));
    }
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
          {mode === "create" ? "Add AI provider" : "Edit AI provider"}
        </h2>
        <form
          className="dialog__form"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className="settings-field">
            <span>Display name</span>
            <input
              autoFocus
              value={displayName}
              disabled={busy}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Base URL</span>
            <input
              value={baseUrl}
              disabled={busy}
              placeholder="https://api.openai.com"
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </label>
          <p className="settings-note">
            Use the API root only (no <code>/v1</code> or{" "}
            <code>/chat/completions</code>). HTTPS required except loopback
            HTTP.
          </p>
          <label className="settings-field">
            <span>Model</span>
            <input
              value={model}
              disabled={busy}
              onChange={(event) => setModel(event.target.value)}
            />
          </label>
          {mode === "edit" ? (
            <p className="settings-note">
              Editing metadata does not change or reveal the saved API key.
            </p>
          ) : (
            <p className="settings-note">
              New providers start disabled. Set an API key after creating.
            </p>
          )}
          {localError ? (
            <p className="status status--error" role="alert">
              {localError}
            </p>
          ) : null}
          <div className="dialog__actions">
            <button type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={busy}>
              {mode === "create" ? "Create" : "Save"}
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
  const titleId = useId();
  const [apiKey, setApiKey] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setLocalError("API key is required.");
      return;
    }
    setLocalError(null);
    try {
      await onSubmit(trimmed);
      setApiKey("");
    } catch (error) {
      // Keep the typed value so the user can retry; show error in this dialog.
      setLocalError(formatAiProviderError(error));
    }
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
          Set API key — {providerName}
        </h2>
        <form
          className="dialog__form"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className="settings-field">
            <span>API key</span>
            <input
              autoFocus
              type="password"
              autoComplete="off"
              value={apiKey}
              disabled={busy}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          <p className="settings-note">
            The key is sent to the backend once and stored in the system
            credential store. It is never shown again in this app.
          </p>
          {localError ? (
            <p className="status status--error" role="alert">
              {localError}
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
              Cancel
            </button>
            <button type="submit" disabled={busy}>
              Save key
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
