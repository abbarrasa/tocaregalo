export class MemberRedrawPending extends Error {
  constructor(cause: unknown) {
    super('Membership removed; event redraw pending.', { cause });
    this.name = 'MemberRedrawPending';
  }
}
