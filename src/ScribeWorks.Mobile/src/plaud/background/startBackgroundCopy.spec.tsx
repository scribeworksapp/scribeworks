import { AppRegistry, Platform } from 'react-native';
import { getAppServices } from '../../services/appServices';
import { createServices } from '../../services/createServices';
import { registerBackgroundCopyTask } from './startBackgroundCopy';

const mockRegistries: unknown[] = [];

jest.mock('./androidBackgroundHost', () => ({ createAndroidBackgroundHost: () => ({}) }));
jest.mock('./backgroundCopyTask', () => ({
  createBackgroundCopyTask: (deps: { registry: unknown }) => async () => {
    mockRegistries.push(deps.registry);
  },
}));
jest.mock('../../services/createServices', () => {
  const actual = jest.requireActual('../../services/createServices');
  return { createServices: jest.fn(actual.createServices) };
});

describe('background copy task', () => {
  it('uses the app services, so it shares their engine turn, pipeline and head start runner', async () => {
    Platform.OS = 'android';
    const registered = jest.spyOn(AppRegistry, 'registerHeadlessTask');
    registerBackgroundCopyTask();
    const provider = registered.mock.calls[0]?.[1];
    if (!provider) throw new Error('The task was not registered');

    await provider()({});
    await provider()({});

    const app = getAppServices();
    expect(createServices).toHaveBeenCalledTimes(1);
    expect(mockRegistries).toHaveLength(2);
    expect(mockRegistries[0]).toBe(app.deviceSources);
    expect(mockRegistries[1]).toBe(app.deviceSources);
  });
});
