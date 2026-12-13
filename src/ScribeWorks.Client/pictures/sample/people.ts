// The cast and the server around them. Every name and address here is made up; the server is scribe.example.com.
import type { AuthOptions } from '../../src/api/authOptionsTypes';
import type { DeviceSessions } from '../../src/api/deviceSessionsTypes';
import type { Me } from '../../src/api/meTypes';
import type { People } from '../../src/api/peopleTypes';
import type { SignUpSettings } from '../../src/api/signUpTypes';
import type { Storage } from '../../src/api/recordingsTypes';

export const SERVER = 'https://scribe.example.com';

export const ME: Me = {
  signedIn: true,
  name: 'Alex Morgan',
  email: 'alex@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin: true,
};

export const ME_SIGNED_OUT: Me = {
  signedIn: false,
  name: null,
  email: null,
  photoUrl: null,
  state: null,
  isAdmin: false,
};

export const AUTH_OPTIONS: AuthOptions = {
  google: true,
  signupMode: 'approval',
  allowedDomains: ['example.com'],
  mode: 'google',
  proxy: null,
  password: false,
};

export const SIGN_UP: SignUpSettings = {
  mode: 'approval',
  allowedDomains: ['example.com'],
  modeLocked: false,
  domainsLocked: false,
};

export const PEOPLE: People = {
  signup: { mode: 'approval', allowedDomains: ['example.com'] },
  counts: { all: 4, waiting: 1, invited: 0, admins: 1 },
  people: [
    {
      id: '5c0e2f7a-3b41-4a9d-8e16-0d7a52c1b001',
      name: 'Lena Fischer',
      email: 'lena@example.com',
      photoUrl: null,
      role: 'member',
      status: 'waiting',
      recordings: 0,
      joinedLabel: '5 Dec',
      isYou: false,
    },
    {
      id: '5c0e2f7a-3b41-4a9d-8e16-0d7a52c1b002',
      name: 'Alex Morgan',
      email: 'alex@example.com',
      photoUrl: null,
      role: 'admin',
      status: 'active',
      recordings: 12,
      joinedLabel: '1 Dec',
      isYou: true,
    },
    {
      id: '5c0e2f7a-3b41-4a9d-8e16-0d7a52c1b003',
      name: 'Priya Nair',
      email: 'priya@example.com',
      photoUrl: null,
      role: 'member',
      status: 'active',
      recordings: 7,
      joinedLabel: '1 Dec',
      isYou: false,
    },
    {
      id: '5c0e2f7a-3b41-4a9d-8e16-0d7a52c1b004',
      name: 'Sam Lee',
      email: 'sam@example.com',
      photoUrl: null,
      role: 'member',
      status: 'active',
      recordings: 3,
      joinedLabel: '2 Dec',
      isYou: false,
    },
  ],
  invites: [],
};

export const STORAGE: Storage = {
  audioLabel: '2.1 GB',
  recordings: 214,
  freeLabel: '212 GB free',
  retentionLabel: 'Audio is kept until its recording is deleted',
};

export const DEVICE_SESSIONS: DeviceSessions = {
  devices: [
    {
      id: '9a1d0c33-52e7-4b08-a6f4-7e2b1c0d5001',
      deviceName: 'Pixel 8',
      signedInLabel: '1 Dec, 08:02',
      lastUsedLabel: 'Fri 5 Dec 08:44',
      current: true,
      sources: ['Voice recorder', 'Phone mic', 'Files'],
      recordings: 187,
    },
    {
      id: '9a1d0c33-52e7-4b08-a6f4-7e2b1c0d5002',
      deviceName: 'iPhone 15',
      signedInLabel: '28 Nov, 19:20',
      lastUsedLabel: 'Sun 30 Nov',
      current: false,
      sources: ['Phone mic', 'Podcasts'],
      recordings: 27,
    },
  ],
};
