export interface EventRedraws {
  redrawAfterRemoval(actorAccountId: string, groupId: string): Promise<void>;
}
