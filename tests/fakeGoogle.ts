import { ApiError, AuthRequiredError, type CalendarApi, type GEvent, type GEventBody } from '../src/agenda/googleApi';

/** Faux Google Agenda en mémoire, avec injection de pannes, pour tester la synchronisation. */
export class FakeGoogle implements CalendarApi {
  events = new Map<string, GEvent>();
  seq = 0;
  authOk = true;
  /** Exécute l'insertion puis simule une réponse perdue (coupure réseau). */
  loseNextInsertResponse = false;
  calls: string[] = [];

  private etag() {
    return `"e${++this.seq}"`;
  }
  private check() {
    if (!this.authOk) throw new AuthRequiredError();
  }
  async listCalendars() {
    this.check();
    return [{ id: 'primary@x', summary: 'Personnel', primary: true, accessRole: 'owner' as const, selected: true }];
  }
  async listEvents() {
    this.check();
    this.calls.push('list');
    return [...this.events.values()];
  }
  async getEvent(_c: string, id: string) {
    this.check();
    const e = this.events.get(id);
    if (!e) throw new ApiError(404, 'Not found');
    return e;
  }
  async insertEvent(_c: string, body: GEventBody) {
    this.check();
    this.calls.push('insert');
    const id = body.id ?? `srv${++this.seq}`;
    if (this.events.has(id)) throw new ApiError(409, 'The requested identifier already exists.');
    const ev = { ...body, id, etag: this.etag(), start: body.start!, end: body.end! } as GEvent;
    this.events.set(id, ev);
    if (this.loseNextInsertResponse) {
      this.loseNextInsertResponse = false;
      throw new TypeError('Failed to fetch');
    }
    return ev;
  }
  async patchEvent(_c: string, id: string, body: GEventBody, etag?: string) {
    this.check();
    this.calls.push('patch');
    const e = this.events.get(id);
    if (!e) throw new ApiError(404, 'Not found');
    if (etag && etag !== e.etag) throw new ApiError(412, 'Precondition Failed');
    const next = { ...e, ...body, id, etag: this.etag() } as GEvent;
    this.events.set(id, next);
    return next;
  }
  async deleteEvent(_c: string, id: string, etag?: string) {
    this.check();
    this.calls.push('delete');
    const e = this.events.get(id);
    if (!e) throw new ApiError(410, 'Gone');
    if (etag && etag !== e.etag) throw new ApiError(412, 'Precondition Failed');
    this.events.delete(id);
  }
  /** Modification faite ailleurs (téléphone, autre ordinateur). */
  remoteEdit(id: string, patch: Partial<GEvent>) {
    const e = this.events.get(id)!;
    this.events.set(id, { ...e, ...patch, etag: this.etag() });
  }
}
