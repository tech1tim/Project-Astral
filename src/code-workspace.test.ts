import { describe, expect, it } from "vitest";
import { validatePath } from "./code-workspace";

describe("code workspace path validation", () => {
  it("accepts normal relative project paths", () => {
    expect(validatePath("src/main.ts").ok).toBe(true);
    expect(validatePath("docs/README.md").ok).toBe(true);
    expect(validatePath("package.json").ok).toBe(true);
  });

  it.each(["../outside.js", "src/../../outside.js", "/absolute/file.js", "src//main.js", "src\\main.js", "src/./main.js", "src/../main.js", "folder/"])(
    "rejects unsafe or malformed path %s",
    (path) => expect(validatePath(path).ok).toBe(false),
  );
});
