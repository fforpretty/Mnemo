import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../services/errors";
import { setLocaleState } from "../i18n";
import {
  defaultBackupFileName,
  formatDataOpError,
  formatRestoreSuccess,
  restoreConfirmMessage,
  shouldBlockNavigateDuringRestore,
} from "./settingsDataOps";

const SENSITIVE_MESSAGE =
  'VACUUM INTO failed: C:\\Users\\Writer\\AppData\\Local\\com.opalus.app\\' +
  ".opalus-restore-safety-123.tmp (os error 5) near \"UNIQUE\": syntax error";

const SENSITIVE_FRAGMENTS = [
  "C:\\Users\\Writer",
  "AppData",
  ".opalus-restore-safety",
  "VACUUM",
  "UNIQUE",
  "os error 5",
  "syntax error",
] as const;

function expectNoSensitiveLeak(text: string): void {
  for (const fragment of SENSITIVE_FRAGMENTS) {
    expect(text).not.toContain(fragment);
  }
  expect(text).not.toContain(SENSITIVE_MESSAGE);
}

beforeEach(() => {
  setLocaleState("en-US");
});

describe("defaultBackupFileName", () => {
  it("formats opalus-backup-YYYYMMDD-HHmmss.sqlite", () => {
    const date = new Date(2026, 2, 11, 14, 7, 9);
    expect(defaultBackupFileName(date)).toBe(
      "opalus-backup-20260311-140709.sqlite",
    );
  });
});

describe("formatDataOpError", () => {
  it("maps backup codes to fixed copy without backend message", () => {
    const cases: Array<{ code: string; mustInclude: string[] }> = [
      {
        code: "VALIDATION",
        mustInclude: ["Backup could not start", "does not already exist"],
      },
      {
        code: "IO",
        mustInclude: ["Backup failed", "could not be written"],
      },
      {
        code: "DATABASE",
        mustInclude: ["Backup failed", "current workspace was not changed"],
      },
      {
        code: "DATABASE_UNAVAILABLE",
        mustInclude: ["Backup is unavailable", "database is not ready"],
      },
    ];

    for (const { code, mustInclude } of cases) {
      const text = formatDataOpError(
        new AppError(code, SENSITIVE_MESSAGE),
        "backup",
      );
      for (const phrase of mustInclude) {
        expect(text).toContain(phrase);
      }
      expectNoSensitiveLeak(text);
      expect(text).not.toContain(`${code}:`);
    }
  });

  it("maps restore codes to fixed copy that distinguishes outcomes", () => {
    const validation = formatDataOpError(
      new AppError("RESTORE_VALIDATION_FAILED", SENSITIVE_MESSAGE),
      "restore",
    );
    expect(validation).toContain("not a valid or compatible OPALUS backup");
    expectNoSensitiveLeak(validation);

    const validationAlias = formatDataOpError(
      new AppError("VALIDATION", SENSITIVE_MESSAGE),
      "restore",
    );
    expect(validationAlias).toContain("not a valid or compatible OPALUS backup");
    expectNoSensitiveLeak(validationAlias);

    const aborted = formatDataOpError(
      new AppError("RESTORE_ABORTED", SENSITIVE_MESSAGE),
      "restore",
    );
    expect(aborted).toContain("did not finish");
    expect(aborted).toContain("was not replaced");
    expect(aborted).toContain("should still be usable");
    expectNoSensitiveLeak(aborted);

    const rolledBack = formatDataOpError(
      new AppError("RESTORE_ROLLED_BACK", SENSITIVE_MESSAGE),
      "restore",
    );
    expect(rolledBack).toContain("rolled back to your original database");
    expect(rolledBack).toContain("should be usable again");
    expectNoSensitiveLeak(rolledBack);

    const unavailable = formatDataOpError(
      new AppError("DATABASE_UNAVAILABLE", SENSITIVE_MESSAGE),
      "restore",
    );
    expect(unavailable).toContain("could not be recovered automatically");
    expect(unavailable).toContain("Do not close or repeatedly retry");
    expect(unavailable).toContain("contact support");
    expect(unavailable).toContain("Do not assume your data was restored safely");
    expectNoSensitiveLeak(unavailable);

    // Rolled back vs unavailable must be clearly distinct.
    expect(rolledBack).not.toEqual(unavailable);
    expect(rolledBack).not.toContain("could not be recovered automatically");
    expect(unavailable).not.toContain("rolled back to your original database");
    expect(unavailable).not.toContain("should be usable again");

    const io = formatDataOpError(new AppError("IO", SENSITIVE_MESSAGE), "restore");
    expect(io).toContain("file system error");
    expectNoSensitiveLeak(io);

    const database = formatDataOpError(
      new AppError("DATABASE", SENSITIVE_MESSAGE),
      "restore",
    );
    expect(database).toContain("database error");
    expectNoSensitiveLeak(database);
  });

  it("uses generic fallback for unrelated AppError codes (no code:message)", () => {
    const backup = formatDataOpError(
      new AppError("AI_HTTP", "provider returned 500"),
      "backup",
    );
    expect(backup).toBe("Something went wrong. Please try again.");
    expect(backup).not.toContain("AI_HTTP");
    expect(backup).not.toContain("provider returned");

    const restore = formatDataOpError(
      new AppError("NOT_FOUND", "project missing"),
      "restore",
    );
    expect(restore).toBe("Something went wrong. Please try again.");
    expect(restore).not.toContain("NOT_FOUND");
    expect(restore).not.toContain("project missing");
  });

  it("uses generic fallback for non-AppError values", () => {
    expect(formatDataOpError(new Error("dialog cancelled"), "backup")).toBe(
      "Something went wrong. Please try again.",
    );
  });

  it("returns zh-Hans copy when locale is zh-Hans", () => {
    const text = formatDataOpError(
      new AppError("VALIDATION", SENSITIVE_MESSAGE),
      "backup",
      "zh-Hans",
    );
    expect(text).toContain("无法开始备份");
    expectNoSensitiveLeak(text);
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

describe("restoreConfirmMessage", () => {
  it("warns about replace without leaking paths", () => {
    const message = restoreConfirmMessage("en-US");
    expect(message.toLowerCase()).toContain("replace");
    expect(message.toLowerCase()).toContain("backup");
    expect(message).not.toMatch(/[A-Za-z]:\\/);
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
