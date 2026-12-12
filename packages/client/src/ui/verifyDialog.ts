/**
 * "Verify this hand": checks a finished round in the browser, using the same
 * shared code the server dealt with.
 *
 * 1. SHA-256(seed) must equal the commitment shown before the round started.
 * 2. Replaying the seed must reproduce exactly what was dealt or spun.
 */
import { verifyCommitment } from '@chip-chums/shared';
import { h } from './dom';
import type { FairnessProof } from './tableKit';

export class VerifyDialog {
  private readonly el: HTMLElement;
  private readonly body = h('div', { className: 'verify-body' });

  constructor(parent: HTMLElement) {
    this.el = h(
      'div',
      {
        className: 'verify-backdrop',
        hidden: true,
        onclick: (e) => e.target === this.el && this.close(),
      },
      h(
        'div',
        { className: 'panel verify' },
        h('h2', {}, 'Verify this round'),
        this.body,
        h('button', { className: 'btn', onclick: () => this.close() }, 'Close'),
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  close(): void {
    this.el.hidden = true;
  }

  async show(proof: FairnessProof): Promise<void> {
    const line = (ok: boolean | null, text: string) =>
      h(
        'li',
        { className: ok === null ? '' : ok ? 'ok' : 'bad' },
        ok === null ? '⏳ ' : ok ? '✅ ' : '❌ ',
        text,
      );
    const hashLine = line(null, 'Checking the seed against the commitment…');
    const replayLines = h('ul', { className: 'verify-checks' });
    this.body.replaceChildren(
      h(
        'p',
        {},
        `Before this ${proof.game} round, the server published a commitment: the SHA-256 hash of a secret seed. `,
        'The seed decides every card or spin. Now that the round is over, the seed is revealed, ',
        'so you can check the server couldn’t have changed anything.',
      ),
      h(
        'div',
        { className: 'verify-field' },
        h('label', {}, 'Commitment (shown before the round)'),
        h('code', {}, proof.commitment),
      ),
      h(
        'div',
        { className: 'verify-field' },
        h('label', {}, 'Revealed seed'),
        h('code', {}, proof.seed),
      ),
      h('ul', { className: 'verify-checks' }, hashLine),
      replayLines,
    );
    this.el.hidden = false;

    const hashOk = await verifyCommitment(proof.seed, proof.commitment);
    hashLine.replaceWith(
      line(
        hashOk,
        hashOk
          ? 'SHA-256(seed) matches the commitment: the seed was locked in before the round'
          : 'SHA-256(seed) does NOT match the commitment',
      ),
    );
    const replay = proof.replay();
    replayLines.replaceChildren(...replay.details.map((d) => line(replay.ok, d)));
  }
}
