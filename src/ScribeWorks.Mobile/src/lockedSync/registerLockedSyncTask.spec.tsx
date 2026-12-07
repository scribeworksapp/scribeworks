import { AppRegistry, Platform } from 'react-native';
import { getAppServices } from '../services/appServices';
import { runLockedSyncTask } from './headless';
import { LOCKED_SYNC_TASK, registerLockedSyncTask } from './registerLockedSyncTask';

jest.mock('./headless', () => ({ runLockedSyncTask: jest.fn(async () => undefined) }));

describe('registerLockedSyncTask', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
    jest.restoreAllMocks();
  });

  it('headlessTask_RegisteredOnAndroidOnly', async () => {
    const register = jest.spyOn(AppRegistry, 'registerHeadlessTask').mockImplementation(() => {});

    Platform.OS = 'ios';
    registerLockedSyncTask();
    expect(register).not.toHaveBeenCalled();

    Platform.OS = 'android';
    registerLockedSyncTask();
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0][0]).toBe(LOCKED_SYNC_TASK);
    expect(LOCKED_SYNC_TASK).toBe('ScribeWorksLockedSync');

    const provider = register.mock.calls[0][1];
    await provider()({});
    expect(runLockedSyncTask).toHaveBeenCalledWith(getAppServices());
  });
});
