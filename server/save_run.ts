// A store's whole-file saves, counted through a run of failures (a full
// disk). The first failure of a run is logged with its error; the ones
// after it are retried quietly, since a flush timer would otherwise write
// the same error every few seconds into a log on the same full disk; and
// the save that works again says how many failed before it.

export class SaveRun {
  private failed = 0;

  constructor(
    private readonly what: string,
    private readonly log: (line: string, err?: unknown) => void = (line, err) =>
      err === undefined ? console.log(line) : console.error(line, err),
  ) {}

  // Runs the save; true when it reached disk.
  save(write: () => void): boolean {
    try {
      write();
    } catch (err) {
      if (this.failed === 0) this.log(`${this.what} persist failed`, err);
      this.failed += 1;
      return false;
    }
    if (this.failed > 0) {
      this.log(`${this.what} saved again after ${this.failed} failed save(s)`);
      this.failed = 0;
    }
    return true;
  }
}
