import { getAppServices } from './appServices';

describe('appServices', () => {
  it('appServices_IsSingleton', () => {
    expect(getAppServices()).toBe(getAppServices());
    expect(getAppServices().pipeline).toBe(getAppServices().pipeline);
  });
});
