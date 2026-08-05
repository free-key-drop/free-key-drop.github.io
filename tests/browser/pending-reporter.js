// Minimal custom Playwright reporter: collects tests skipped via
// ownership.js's `pendingUnless()` and prints them as one distinct block
// at the end of the run, separate from pass/fail output. Never touches
// the exit code — Playwright's own pass/fail logic remains authoritative.

class PendingReporter {
  constructor() {
    this.pending = [];
  }

  onTestEnd(test, result) {
    if (result.status !== 'skipped') return;
    const annotations = [...(test.annotations || []), ...(result.annotations || [])];
    const ann = annotations.find((a) => a.type === 'skip' && /^PENDING/.test(a.description || ''));
    if (ann) {
      this.pending.push({ title: test.titlePath().slice(2).join(' › '), reason: ann.description });
    }
  }

  onEnd() {
    if (this.pending.length === 0) return;
    console.log(`\nPending (${this.pending.length}) — excluded from the exit code:`);
    for (const p of this.pending) {
      console.log(`  - ${p.title}\n      ${p.reason}`);
    }
  }
}

export default PendingReporter;
