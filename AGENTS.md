# Project recovery

Preserve existing release and contributor instructions. Work on a separate branch. Keep source, editable artwork required to build, tests, lockfiles and migrations under version control. Exclude credentials, client material, local state and generated builds. Document external assets and their verified recovery path in .github/RECOVERY.md. Run bash .github/verify.sh in a clean checkout before handoff and report any untested platforms. Never publish or migrate live data during a recovery check.
