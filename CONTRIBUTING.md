# Contributing | 参与开发

Please use Chinese or English. Start with a small, reproducible case. If you see a layout problem, try a built-in example in a clean profile. Report the app version, operating system family, zoom, interface language and the first step that goes wrong. Keep names, full paths and personal study files out of issues and screenshots. See [SECURITY.md](SECURITY.md) for sensitive reports.

## Before sending a change

1. Follow [the local setup](README.md#run-locally). Keep changes to one behavior. Read [the module boundaries](AGENTS.md).
2. For a text edit, add a focused test for a split, undo and save/reopen. Check combining marks and right-to-left text. For a visual change, include a reproducible built-in example and a narrow-window check.
3. Run the four [verification commands](README.md#build-and-verify). State which checks actually ran. Mark untested platforms explicitly.
4. Check the diff and the author and committer identity in every outgoing commit. Use a GitHub-provided no-reply address if needed. Exclude personal projects, diagnostic archives, browser profiles and credentials.
5. Explain what changed, how to reproduce it and what remains unverified. Only contribute code you can license under GPL-3.0-only. Include provenance for separately licensed material.

请使用内置示例复现，说明版本、操作步骤、预期与实际结果。不要上传私人项目、原始日志、未裁剪的桌面截图或未获许可的译本。提交前核对作者与提交者邮箱。涉及项目格式、文本来源、许可、权限或新增依赖，先讨论范围与兼容性。
