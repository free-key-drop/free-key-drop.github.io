// Lets a Tier 3 spec target a feature that doesn't exist yet without
// turning the suite red, and makes it blocking automatically once the
// owning change ships — see verification-harness plan.md, "Pending vs.
// failing." Ownership is declared per spec, never inferred: forgetting to
// call this makes a spec blocking by default, which is the safe direction
// to fail in.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

export function resolveOwnerStatus(changeId) {
  const changeMdPath = path.join(ROOT, 'context', 'changes', changeId, 'change.md');
  if (!fs.existsSync(changeMdPath)) {
    throw new Error(
      `verification-harness: spec declares owner "${changeId}" but context/changes/${changeId}/change.md does not exist — an unresolvable owner is a harness failure, not a pending spec`
    );
  }
  const content = fs.readFileSync(changeMdPath, 'utf8');
  const match = content.match(/^status:\s*(\S+)/m);
  if (!match) {
    throw new Error(
      `verification-harness: context/changes/${changeId}/change.md has no status: field — an unresolvable owner is a harness failure, not a pending spec`
    );
  }
  return match[1];
}

// A change is "shipped" once its feature work landed — `implemented` — and
// stays shipped through `impl_reviewed` (implemented, then reviewed; never
// a regression back to not-done). Anything else (planned, plan_reviewed,
// implementing) is still pending.
const SHIPPED_STATUSES = ['implemented', 'impl_reviewed'];

// Call as the first line of a test body: `pendingUnless(test, 'change-id')`.
// Skips (not fails) the test while its owner isn't shipped yet, which keeps
// it out of the exit code; once the owner reaches a shipped status the same
// spec runs for real and its failures become blocking.
export function pendingUnless(test, changeId) {
  const status = resolveOwnerStatus(changeId);
  test.skip(!SHIPPED_STATUSES.includes(status), `PENDING (owned by ${changeId}, status: ${status})`);
}
