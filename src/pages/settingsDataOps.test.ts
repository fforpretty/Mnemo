import { describe, expect, it } from "vitest";
import { AppError } from "../services/errors";
import {
  defaultBackupFileName,
  formatDataOpError,
  formatRestoreSuccess,
  shouldBlockNavigateDuringRestore,
} from "./settingsDataOps";

describe("defaultBackupFileName", () => {
  it("formats mnemo-backup-YYYYMMDD-HHmmss.sqlite", () => {
    const date = new Date(2026, 2, 11, 14, 7, 9);
    expect(defaultBackupFileName(date)).toBe(
      "mnemo-backup-20260311-140709.sqlite",
    );
  });
});

describe("formatDataOpError", () => {
  it("maps restore-specific codes to distinct messages", () => {
    expect(
      formatDataOpError(new AppError("RESTORE_VALIDATION_FAILED", "bad candidate")),
    ).toContain("Candidate database validation failed");
    expect(
      formatDataOpError(new AppError("RESTORE_ABORTED", "closed failed")),
    ).toContain("Restore was aborted");
    expect(
      formatDataOpError(new AppError("RESTORE_ROLLED_BACK", "open failed")),
    ).toContain("original database was rolled back");
    expect(
      formatDataOpError(new AppError("DATABASE_UNAVAILABLE", "none")),
    ).toContain("currently unavailable");
  });

  it("keeps code:message for generic AppErrors", () => {
    expect(formatDataOpError(new AppError("VALIDATION", "exists"))).toBe(
      "VALIDATION: exists",
    );
    expect(formatDataOpError(new AppError("IO", "disk"))).toBe("IO: disk");
    expect(formatDataOpError(new AppError("DATABASE", "vacuum"))).toBe(
      "DATABASE: vacuum",
    );
  });
});

describe("formatRestoreSuccess", () => {
  it("includes migration counts without paths", () => {
    const message = formatRestoreSuccess({
      applied_prefix_len: 3,
      known_migration_count: 5,
    });
    expect(message).toContain("3");
    expect(message).toContain("5");
    expect(message.toLowerCase()).not.toContain("staging");
    expect(message.toLowerCase()).not.toContain("sqlite");
  });
});

describe("shouldBlockNavigateDuringRestore", () => {
  it("blocks leaving the active page while restore is busy", () => {
    expect(
      shouldBlockNavigateDuringRestore(true, "writing", "settings"),
    ).toBe(true);
    expect(
      shouldBlockNavigateDuringRestore(true, "settings", "settings"),
    ).toBe(false);
    expect(
      shouldBlockNavigateDuringRestore(false, "writing", "settings"),
    ).toBe(false);
  });
});
