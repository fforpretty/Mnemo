import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RestoreReport } from "../types/commands";
import { AppError } from "./errors";

const invoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

import { restoreDatabase } from "./restore";

describe("restoreDatabase invoke contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("invokes restore_database with candidatePath", async () => {
    const report: RestoreReport = {
      applied_prefix_len: 4,
      known_migration_count: 6,
    };
    invoke.mockResolvedValue(report);

    const result = await restoreDatabase("C:\\candidates\\old.sqlite");

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("restore_database", {
      candidatePath: "C:\\candidates\\old.sqlite",
    });
    expect(result).toEqual({
      applied_prefix_len: 4,
      known_migration_count: 6,
    });
    expect(result).not.toHaveProperty("staging_path");
    expect(result).not.toHaveProperty("safety_path");
  });

  it("returns RestoreReport fields without remapping", async () => {
    const report = {
      applied_prefix_len: 2,
      known_migration_count: 6,
    };
    invoke.mockResolvedValue(report);

    const result = await restoreDatabase("/tmp/cand.sqlite");
    expect(result).toBe(report);
    expect(result.applied_prefix_len).toBe(2);
    expect(result.known_migration_count).toBe(6);
  });

  it("propagates invoke rejection as AppError without swallowing", async () => {
    invoke.mockRejectedValue({
      code: "RESTORE_VALIDATION_FAILED",
      message: "candidate failed validation",
    });

    const err = await restoreDatabase("/tmp/bad.sqlite").catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("RESTORE_VALIDATION_FAILED");
    expect(err.message).toBe("candidate failed validation");
  });
});
