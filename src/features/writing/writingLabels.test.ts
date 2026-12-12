import { beforeEach, describe, expect, it } from "vitest";
import { setLocaleState, t } from "../../i18n";
import { formatProjectStatus } from "../../types/project";
import {
  chapterDeleteConfirmMessage,
  chapterStatusLabel,
  editorSaveStatusLabel,
  leaveDialogCopy,
  volumeDeleteConfirmMessage,
} from "./writingLabels";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("writing save status labels", () => {
  it("maps save states in English and Chinese", () => {
    expect(editorSaveStatusLabel("clean", "en-US")).toBe("Saved");
    expect(editorSaveStatusLabel("dirty", "en-US")).toBe("Unsaved");
    expect(editorSaveStatusLabel("saving", "en-US")).toBe("Saving…");
    expect(editorSaveStatusLabel("error", "en-US")).toBe("Save failed");
    expect(editorSaveStatusLabel("idle", "en-US")).toBe("No chapter");

    expect(editorSaveStatusLabel("clean", "zh-Hans")).toBe("已保存");
    expect(editorSaveStatusLabel("dirty", "zh-Hans")).toBe("未保存");
    expect(editorSaveStatusLabel("saving", "zh-Hans")).toBe("保存中…");
    expect(editorSaveStatusLabel("error", "zh-Hans")).toBe("保存失败");
  });
});

describe("leave dialog copy", () => {
  it("localizes leave and quit prompts", () => {
    const leave = leaveDialogCopy("leave", "en-US");
    expect(leave.title).toBe("Unsaved changes");
    expect(leave.save).toBe("Save and leave");
    expect(leave.discard).toBe("Discard and leave");
    expect(leave.stay).toBe("Stay");

    const leaveZh = leaveDialogCopy("leave", "zh-Hans");
    expect(leaveZh.title).toBe("未保存的更改");
    expect(leaveZh.save).toBe("保存并离开");
    expect(leaveZh.discard).toBe("放弃更改");
    expect(leaveZh.stay).toBe("继续编辑");

    const quitZh = leaveDialogCopy("quit", "zh-Hans");
    expect(quitZh.save).toBe("保存并退出");
    expect(quitZh.discard).toBe("放弃并退出");
  });
});

describe("delete confirms and form labels", () => {
  it("keeps user titles in delete confirms", () => {
    const volume = volumeDeleteConfirmMessage("Act I", 3, false, "en-US");
    expect(volume).toContain("Act I");
    expect(volume).toContain("3");
    expect(volumeDeleteConfirmMessage("卷一", 2, true, "zh-Hans")).toContain(
      "卷一",
    );
    expect(chapterDeleteConfirmMessage("Intro", 1, false, "zh-Hans")).toContain(
      "Intro",
    );
  });

  it("localizes chapter/project status and validation keys", () => {
    expect(chapterStatusLabel("draft", "zh-Hans")).toBe("草稿");
    expect(formatProjectStatus("on_hold", "zh-Hans")).toBe("暂停");
    expect(t("writing.volume.titleRequired", "zh-Hans")).toBe(
      "请填写卷标题。",
    );
    expect(t("writing.chapter.titleRequired", "en-US")).toBe(
      "Chapter title is required.",
    );
  });
});

describe("runtime locale switch for writing chrome keys", () => {
  it("updates label helpers when locale argument changes without remounting logic", () => {
    expect(editorSaveStatusLabel("dirty", "en-US")).toBe("Unsaved");
    expect(editorSaveStatusLabel("dirty", "zh-Hans")).toBe("未保存");
    expect(t("writing.tree.newVolume", "en-US")).toBe("New volume");
    expect(t("writing.tree.newVolume", "zh-Hans")).toBe("新建卷");
  });
});
