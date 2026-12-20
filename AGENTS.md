# Agents

Every agent working in this repository, whatever tool runs it, is bound by `CLAUDE.md`:
read it first. Its invariants and conventions are the project's, not one tool's.

The procedures live as skills under `.claude/skills/` (`.claude/skills/README.md` lists
them). Read the skill a task falls under before starting the task.

A champion's 3D body is always made and reworked through `.claude/skills/champion-body/`
(`SKILL.md`, then `reference.md` and `pitfalls.md`): its stages in order, each stage's
gate passed, by a number or a picture, before the next one starts. That covers the mesh,
the skeleton, the skin, the clips, what the champion holds, its cloth and its spells'
shapes. A body that fails a gate goes back to the stage that made the defect.
