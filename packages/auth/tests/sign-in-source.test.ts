import { expect, it } from 'bun:test';
import { signInSourceFrom } from '../src/sign-in-source';

const google = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
const login = {
  LOGIN_CLIENT_ID: 'app',
  LOGIN_CLIENT_SECRET: 'secret',
  LOGIN_URL: 'https://login.example.com',
};

it("uses the app's own registration at Google off seacloud", () => {
  expect(signInSourceFrom(google)).toEqual({
    google: { clientId: 'id', clientSecret: 'secret' },
    shared: false,
  });
});

it('uses the shared service on seacloud, whatever else is set', () => {
  expect(signInSourceFrom({ ...google, ...login })).toEqual({
    login,
    shared: true,
  });
});

it('names what is missing', () => {
  expect(() => signInSourceFrom({})).toThrow('GOOGLE_CLIENT_ID');
  expect(() =>
    signInSourceFrom({ ...google, LOGIN_URL: login.LOGIN_URL }),
  ).toThrow('LOGIN_CLIENT_SECRET');
});
