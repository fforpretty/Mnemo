import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "./errors";

const invoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

import { backupDatabase } from "./backup";

describe("backupDatabase invoke contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("invokes backup_database with destinationPath", async () => {
    invoke.mockResolvedValue(undefined);

    await backupDatabase("D:\\backups\\opalus.sqlite");

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("backup_database", {
      destinationPath: "D:\\backups\\opalus.sqlite",
    });
  });

  it("completes when invoke resolves", async () => {
    invoke.mockResolvedValue(undefined);
    await expect(backupDatabase("/tmp/out.sqlite")).resolves.toBeUndefined();
  });

  it("propagates invoke rejection as AppError without swallowing", async () => {
    invoke.mockRejectedValue({
      code: "VALIDATION",
      message: "backup destination already exists",
    });

    const err = await backupDatabase("/tmp/exists.sqlite").catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("VALIDATION");
    expect(err.message).toBe("backup destination already exists");
  });
});
