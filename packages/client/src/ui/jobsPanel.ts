/**
 * The job board: every job, what it pays, and a button to start (or switch
 * to) it. While you're working, a button to clock off. The server checks
 * you're at the board.
 */
import { JOBS, JOB_BOARDS, JOB_IDS, type JobId, type JobView } from '@chip-chums/shared';
import { h } from './dom';

export class JobsPanel {
  readonly el: HTMLElement;
  private readonly list = h('div', { className: 'bar-menu' });
  private readonly shift = h('div', { className: 'jobs-shift' });

  constructor(
    parent: HTMLElement,
    private readonly start: (job: JobId) => void,
    private readonly quit: () => void,
  ) {
    this.el = h(
      'div',
      { className: 'panel cashier bar jobs', hidden: true },
      h(
        'div',
        { className: 'cashier-head' },
        h('h2', {}, '📌 Job Board'),
        h('button', { className: 'btn small', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div',
        { className: 'cashier-speech' },
        'Help wanted! Pick a job, and switch whenever you like.',
      ),
      this.shift,
      this.list,
      h(
        'p',
        { className: 'cashier-note' },
        'Jobs pay cash · trade it for chips at the cashier · play money only',
      ),
    );
    parent.append(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Which board you're at (its station id): it only offers its own jobs. */
  private board = JOB_BOARDS.valet.station;

  show(job: JobView | null, board: string): void {
    this.board = board;
    this.el.hidden = false;
    this.update(job);
  }

  update(job: JobView | null): void {
    this.shift.replaceChildren(
      ...(job
        ? [
            h(
              'span',
              {},
              `${JOBS[job.job].emoji} On shift as ${JOBS[job.job].name} · ${job.done} done · 💵 ${job.earned} earned`,
            ),
            h('button', { className: 'btn small', onclick: () => this.quit() }, 'Clock off'),
          ]
        : [h('span', {}, 'Not working right now.')]),
    );
    this.list.replaceChildren(
      ...JOB_IDS.filter((id) => JOB_BOARDS[id].station === this.board).map((id) => {
        const info = JOBS[id];
        const working = job?.job === id;
        return h(
          'button',
          { className: 'bar-item', disabled: working, onclick: () => this.start(id) },
          h('span', { className: 'bar-emoji' }, info.emoji),
          h(
            'span',
            { className: 'bar-name' },
            info.name,
            h('small', {}, info.blurb),
            h('small', {}, info.pay),
          ),
          h('span', { className: 'cash' }, working ? 'Working' : job ? 'Switch' : 'Start'),
        );
      }),
    );
  }

  close(): void {
    this.el.hidden = true;
  }
}
