import {
  loginInput as validateLogin,
  registrationInput as validateRegistration,
  type Registration,
} from '../../../domain/authentication.ts';

export function registrationBodyInput(value: unknown): Registration {
  return validateRegistration(value);
}

export function loginBodyInput(value: unknown, localCountryPhonePrefix?: string): { identifier: string; password: string } {
  return validateLogin(value, localCountryPhonePrefix);
}
