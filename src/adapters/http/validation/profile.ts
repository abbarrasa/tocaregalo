import { profileUpdateInput, type ProfileUpdate } from '../../../domain/authentication.ts';

export function profileBodyInput(value: unknown): ProfileUpdate {
  return profileUpdateInput(value);
}
